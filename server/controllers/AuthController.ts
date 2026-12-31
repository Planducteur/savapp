/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import fs from 'fs';
import { Express, Request, Response } from 'express';
import QRCode from 'qrcode';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { OIDC_SSO_CONFIG_PATH, SESSION_SECRET, validatePrefix, writeProtectedFile } from '../config/constants';
import {
  AuthenticatedActor,
  currentDbConfig,
  DbAdapter,
  ensureAllTables,
  ensureEnvFileStillExists,
  formatDbDiagnostic,
  openConnection,
  persistDbConfigToEnvFile,
  ph,
  qId,
  requireDbAuthIfUsersExist,
  requireRole,
  upsertConfigEntry,
  upsertUserRecord,
} from '../classes/DatabaseManager';
import {
  assertSafeOutboundUrl,
  buildOtpAuthUri,
  clearAuthCookies,
  createRateLimiter,
  decryptDbField,
  decryptSecret,
  encryptDbField,
  encryptSecret,
  extractAccessTokenFromRequest,
  extractClientIp,
  extractRefreshTokenFromRequest,
  generateBackupCodes,
  generateRefreshToken,
  generateTotpSecret,
  getAccessTokenTtlSeconds,
  getRefreshTokenTtlDays,
  hashPassword,
  hashSecretToken,
  isInstallLocked,
  issueAuthToken,
  issueCsrfToken,
  issueTwoFactorChallengeToken,
  needsPasswordRehash,
  parseRefreshTokenSid,
  pickAllowedFields,
  publicErrorMessage,
  requireCsrfToken,
  resolveCsrfSubject,
  revokeSessionIdInMemory,
  safeFetchOutbound,
  sanitizeSafeRedirectUrl,
  setAuthCookies,
  stripPrototypePollution,
  validatePasswordStrength,
  verifyAuthToken,
  verifyBackupCode,
  verifyPassword,
  verifyTotpCode,
  verifyTwoFactorChallengeToken,
  writeInstallLock,
} from '../classes/SecurityGuard';
import { logger } from '../classes/Logger';
import { sendTransactionalEmail } from './EmailController';

const authRateLimiter = createRateLimiter({
  name: 'auth_login',
  windowMs: 5 * 60 * 1000,
  maxRequests: 10,
  blockDurationMs: 5 * 60 * 1000,
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

interface StoredPasskeyCred {
  credentialId: string;
  userId: string;
  publicKeySpkiBase64: string;
  rpId: string;
  createdAt: string;
  // Signer counter for preventing replay of old authenticators
  counter: number;
}

interface OidcSsoConfig {
  enabled: boolean;
  providerName: string;
  issuer: string;
  clientId: string;
  clientSecretEnc: string;
  redirectUri: string;
  scopes: string;
}

interface PendingOidcFlow {
  codeVerifier: string;
  nonce: string;
  redirectAfter: string;
  exp: number;
}

interface PendingSsoExchange {
  userId: string;
  exp: number;
}

const issuedPasskeyChallenges = new Map<string, number>();
const pendingOidcFlows = new Map<string, PendingOidcFlow>();
const pendingSsoExchanges = new Map<string, PendingSsoExchange>();

function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(envUrl)) {
    return envUrl;
  }
  const trusted = Boolean(req.app?.get?.('trust proxy'));
  const proto =
    req.secure || (trusted && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https')
      ? 'https'
      : 'http';
  const host = String((trusted ? req.headers['x-forwarded-host'] : undefined) || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function loadOidcSsoConfig(): OidcSsoConfig {
  const envIssuer = (process.env.SSO_OIDC_ISSUER || '').trim();
  const envClientId = (process.env.SSO_OIDC_CLIENT_ID || '').trim();
  const envClientSecret = (process.env.SSO_OIDC_CLIENT_SECRET || '').trim();
  const envRedirect = (process.env.SSO_OIDC_REDIRECT_URI || '').trim();

  if (envIssuer && envClientId) {
    return {
      enabled: true,
      providerName: 'Enterprise OIDC SSO',
      issuer: envIssuer.replace(/\/+$/, ''),
      clientId: envClientId,
      clientSecretEnc: envClientSecret,
      redirectUri: envRedirect,
      scopes: 'openid email profile',
    };
  }

  try {
    if (fs.existsSync(OIDC_SSO_CONFIG_PATH)) {
      const raw = fs.readFileSync(OIDC_SSO_CONFIG_PATH, 'utf8');
      const envelope = JSON.parse(raw);
      let parsed: any = envelope;
      let needsMigration = true;
      if (envelope?.encrypted === true && typeof envelope.ciphertext === 'string') {
        const dec = decryptSecret(envelope.ciphertext);
        if (dec) {
          parsed = JSON.parse(dec);
          needsMigration = false;
        } else {
          parsed = {};
        }
      }
      const loaded: OidcSsoConfig = {
        enabled: Boolean(parsed.enabled && parsed.issuer && parsed.clientId),
        providerName: String(parsed.providerName || 'SSO OIDC'),
        issuer: String(parsed.issuer || '').replace(/\/+$/, ''),
        clientId: String(parsed.clientId || ''),
        clientSecretEnc: parsed.clientSecretEnc
          ? decryptDbField(String(parsed.clientSecretEnc))
          : String(parsed.clientSecret || ''),
        redirectUri: String(parsed.redirectUri || ''),
        scopes: String(parsed.scopes || 'openid email profile'),
      };
      if (needsMigration && (loaded.issuer || loaded.clientId || loaded.clientSecretEnc || (parsed as any).clientSecret)) {
        saveOidcSsoConfig(loaded);
      }
      return loaded;
    }
  } catch {
    // ignore corrupted config
  }

  return {
    enabled: false,
    providerName: 'SSO OIDC',
    issuer: '',
    clientId: '',
    clientSecretEnc: '',
    redirectUri: '',
    scopes: 'openid email profile',
  };
}

function saveOidcSsoConfig(cfg: OidcSsoConfig): boolean {
  try {
    const inner = {
      enabled: Boolean(cfg.enabled),
      providerName: cfg.providerName || 'SSO OIDC',
      issuer: cfg.issuer.replace(/\/+$/, ''),
      clientId: cfg.clientId,
      clientSecretEnc: cfg.clientSecretEnc || '',
      redirectUri: cfg.redirectUri || '',
      scopes: cfg.scopes || 'openid email profile',
      updatedAt: new Date().toISOString(),
    };
    const envelope = {
      encrypted: true,
      version: 1,
      ciphertext: encryptSecret(JSON.stringify(inner)),
      updatedAt: inner.updatedAt,
    };
    writeProtectedFile(OIDC_SSO_CONFIG_PATH, JSON.stringify(envelope, null, 2), 0o600);
    return true;
  } catch {
    return false;
  }
}

// In-memory challenges for the current process only. This function is legacy
// and remains for compatibility with non-DB flow; the authoritative passkey
// challenge store is persisted per-user in the SAV_PASSKEY_CREDS_JSON config row
// via readStoredPasskeys/writeStoredPasskeys helpers (see /passkey-login and
// /passkey-register handlers). Legacy clients still calling
// /api/v1/auth/passkey-challenge without a DB will receive a short-lived
// challenge that is rejected by verifyPasskeyChallenge if a DB is connected.
function issuePasskeyChallenge(): { challenge: string; challengeToken: string } {
  const now = Date.now();
  for (const [key, exp] of issuedPasskeyChallenges.entries()) {
    if (exp < now) issuedPasskeyChallenges.delete(key);
  }
  const nonce = crypto.randomBytes(32).toString('base64url');
  const jti = crypto.randomBytes(12).toString('base64url');
  const exp = now + 2 * 60 * 1000;
  issuedPasskeyChallenges.set(jti, exp);
  const payload = Buffer.from(JSON.stringify({ challenge: nonce, jti, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`pk:${payload}`).digest('base64url');
  return { challenge: nonce, challengeToken: `${payload}.${sig}` };
}

function verifyPasskeyChallenge(challengeToken: string): string | null {
  try {
    const [payload, sig] = String(challengeToken || '').split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`pk:${payload}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.challenge || !parsed?.jti || !parsed?.exp || Date.now() > parsed.exp) return null;
    if (!issuedPasskeyChallenges.delete(String(parsed.jti))) return null;
    return String(parsed.challenge);
  } catch {
    return null;
  }
}

// Persist a passkey challenge in the user's configuration row (server-side,
// survives restarts and is shared across instances). Returns the challenge value
// and the encoded challenge token. Caller must consume the entry on success.
async function persistPasskeyChallenge(
  db: DbAdapter,
  p: string,
  userId: string,
  challenge: string,
  exp: number
): Promise<boolean> {
  try {
    const existing = await readStoredPasskeys(db, p);
    // Only store the challenge for the user; the creds JSON is encrypted at rest
    // via encryptDbField already in writeStoredPasskeys. Here we re-use the config
    // entry to avoid a second schema table; the challenge is scoped to this user.
    await upsertConfigEntry(db, p, `SAV_PASSKEY_CHALLENGE_${userId}`, encryptDbField(JSON.stringify({ challenge, exp })));
    return true;
  } catch {
    return false;
  }
}

async function consumePasskeyChallenge(
  db: DbAdapter,
  p: string,
  userId: string,
  challengeToken: string
): Promise<string | null> {
  try {
    const raw = await readPasskeyChallenge(db, p, userId);
    if (!raw) return null;
    const [payload, sig] = String(challengeToken || '').split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`pk:${payload}`).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      !raw?.challenge ||
      Date.now() > Number(raw.exp || 0) ||
      !parsed?.challenge ||
      Date.now() > Number(parsed.exp || 0)
    ) {
      return null;
    }
    // Verify the stored challenge matches in constant time and consume it (one-time use).
    const storedBuf = Buffer.from(String(raw.challenge));
    const tokenBuf = Buffer.from(String(parsed.challenge));
    if (storedBuf.length !== tokenBuf.length || !crypto.timingSafeEqual(storedBuf, tokenBuf)) return null;
    await db.query(`DELETE FROM ${qId(db.engine, `${p}configuration`)} WHERE name = ${ph(db.engine, 1)}`, [
      `SAV_PASSKEY_CHALLENGE_${userId}`,
    ]);
    return String(parsed.challenge);
  } catch {
    return null;
  }
}

async function readPasskeyChallenge(db: DbAdapter, p: string, userId: string): Promise<any | null> {
  try {
    const rows = await db.query(
      `SELECT value FROM ${qId(db.engine, `${p}configuration`)} WHERE name = ${ph(db.engine, 1)} LIMIT 1`,
      [`SAV_PASSKEY_CHALLENGE_${userId}`]
    );
    if (!rows[0]?.value) return null;
    const decrypted = decryptDbField(String(rows[0].value));
    return JSON.parse(decrypted);
  } catch {
    return null;
  }
}

async function readStoredPasskeys(db: DbAdapter, p: string): Promise<StoredPasskeyCred[]> {
  try {
    const rows = await db.query(
      `SELECT value FROM ${qId(db.engine, `${p}configuration`)} WHERE name = ${ph(db.engine, 1)} LIMIT 1`,
      ['SAV_PASSKEY_CREDS_JSON']
    );
    const raw = rows[0]?.value;
    if (!raw) return [];
    const decrypted = decryptDbField(String(raw));
    const parsed = JSON.parse(decrypted);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function createPersistedSessionAndTokens(
  db: DbAdapter,
  p: string,
  req: Request,
  res: Response,
  user: { id: string; email: string; role: string }
): Promise<{ token: string; csrfToken: string; sid: string }> {
  const sid = `sid_${crypto.randomBytes(12).toString('hex')}`;
  const refreshToken = generateRefreshToken(sid);
  const refreshHash = hashSecretToken(refreshToken);
  const nowIso = new Date().toISOString();
  const refreshTtlDays = getRefreshTokenTtlDays();
  const expiresAtIso = new Date(Date.now() + refreshTtlDays * 86400 * 1000).toISOString();
  const ua = String(req.headers['user-agent'] || '').slice(0, 250);
  const ip = extractClientIp(req);

  try {
    await db.query(
      `INSERT INTO ${qId(db.engine, `${p}auth_sessions`)} (id_session, id_user, refresh_token_hash, prev_refresh_hash, user_agent, ip_address, expires_at, revoked_at, last_used_at, created_at)
       VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, ${ph(db.engine, 3)}, NULL, ${ph(db.engine, 4)}, ${ph(db.engine, 5)}, ${ph(db.engine, 6)}, NULL, ${ph(db.engine, 7)}, ${ph(db.engine, 8)})`,
      [sid, user.id, refreshHash, ua, ip, expiresAtIso, nowIso, nowIso]
    );
  } catch {
    await ensureAllTables(db, p);
    await db.query(
      `INSERT INTO ${qId(db.engine, `${p}auth_sessions`)} (id_session, id_user, refresh_token_hash, prev_refresh_hash, user_agent, ip_address, expires_at, revoked_at, last_used_at, created_at)
       VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, ${ph(db.engine, 3)}, NULL, ${ph(db.engine, 4)}, ${ph(db.engine, 5)}, ${ph(db.engine, 6)}, NULL, ${ph(db.engine, 7)}, ${ph(db.engine, 8)})`,
      [sid, user.id, refreshHash, ua, ip, expiresAtIso, nowIso, nowIso]
    );
  }

  const token = await issueAuthToken({ ...user, sid });
  const csrfToken = issueCsrfToken(`usr:${user.id}`);
  setAuthCookies(req, res, {
    accessToken: token,
    refreshToken,
    accessTtlSec: getAccessTokenTtlSeconds(),
    refreshTtlSec: refreshTtlDays * 86400,
  });

  return { token, csrfToken, sid };
}

function mapUserRowPublic(row: any) {
  const rawName = String(row.name || '').trim();
  const parts = rawName.split(/\s+/).filter(Boolean);
  const firstName = String(row.first_name ?? (parts[0] || '')).trim();
  const lastName = String(row.last_name ?? (parts.length > 1 ? parts.slice(1).join(' ') : '')).trim();
  return {
    id: row.id_user,
    firstName,
    lastName,
    name: [firstName, lastName].filter(Boolean).join(' ') || rawName,
    email: row.email,
    role: row.role,
    title: row.title || '',
    phone: row.phone || '',
    hasPasskey: Boolean(row.has_passkey),
    has2FA: Boolean(row.has_totp_2fa),
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: row.locked_until || undefined,
    createdAt: row.created_at || undefined,
  };
}

export function registerAuthRoutes(app: Express) {
  app.get('/api/v1/auth/csrf', async (req: Request, res: Response) => {
    const subject = await resolveCsrfSubject(req, res);
    const csrfToken = issueCsrfToken(subject);
    res.json({ success: true, csrfToken });
  });

  // --------------------------------------------------------------------------
  // Bootstrap Initial Admin
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/bootstrap', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, code: 'NO_DB', message: "Connectez-vous d'abord à une base de données." });
      return;
    }
    const tokenEarly = extractAccessTokenFromRequest(req);
    const callerEarly = tokenEarly ? await verifyAuthToken(tokenEarly) : null;
    if (isInstallLocked() && (!callerEarly || callerEarly.role !== 'admin')) {
      logger.security('SECURITY', 'INSTALL_LOCK_BLOCK', 'Tentative /auth/bootstrap bloquée par install.lock', {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({
        success: false,
        code: 'INSTALL_LOCKED',
        message: "L'installeur est verrouillé (/var/install.lock). Connectez-vous en administrateur pour gérer l'instance.",
      });
      return;
    }

    const { firstName, lastName, email, password, enablePasskey, shopInfo } = stripPrototypePollution(req.body || {});

    // Validation de la longueur des champs texte (protection contre les débordements)
    if (String(firstName || '').length > 200 || String(lastName || '').length > 200) {
      res.status(400).json({
        success: false,
        message: 'Le prénom et le nom ne doivent pas dépasser 200 caractères.',
      });
      return;
    }
    if (shopInfo && JSON.stringify(shopInfo).length > 20000) {
      res.status(400).json({
        success: false,
        message: 'Les informations de boutique (shopInfo) ne doivent pas dépasser 20000 caractères.',
      });
      return;
    }

    // Validation de la force du mot de passe (au lieu d'une simple vérification de longueur)
    const pwdCheck = validatePasswordStrength(String(password || ''));
    if (!email || !pwdCheck.valid) {
      res.status(400).json({
        success: false,
        message: pwdCheck.message || 'Email valide et mot de passe robuste obligatoires.',
      });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);

      const countRows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}users`)}`);
      const existingUsersCount = Number(countRows[0]?.cnt || 0);
      if (existingUsersCount > 0) {
        if (!callerEarly || callerEarly.role !== 'admin') {
          logger.security(
            'SECURITY',
            'BOOTSTRAP_BLOCKED',
            `Tentative non autorisée de réinitialisation admin via /auth/bootstrap (${String(email).trim()})`,
            { ip: extractClientIp(req), status: 'blocked' }
          );
          res.status(403).json({
            success: false,
            code: 'BOOTSTRAP_LOCKED',
            message: 'Un compte administrateur est déjà enregistré. Connectez-vous pour gérer les utilisateurs.',
          });
          return;
        }
      }

      const cleanFirstName = String(firstName || '').trim().slice(0, 64);
      const cleanLastName = String(lastName || '').trim().slice(0, 64);
      const adminUser = {
        id: `usr_admin_${Date.now()}`,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        name: [cleanFirstName, cleanLastName].filter(Boolean).join(' ').slice(0, 128) || String(email),
        email: String(email).trim().toLowerCase(),
        role: 'admin' as const,
        title: 'Directeur & Administrateur',
        hasPasskey: Boolean(enablePasskey),
        has2FA: false,
        createdAt: new Date().toISOString(),
      };

      const passwordHash = await hashPassword(String(password));

      // Écriture du lock d'installation AVANT la création de la session
      // pour éviter qu'une deuxième requête de bootstrap ne passe entre les deux opérations.
      writeInstallLock({
        dbEngine: currentDbConfig.engine,
        dbHost: currentDbConfig.host,
        dbPort: currentDbConfig.port,
        dbName: currentDbConfig.database,
        dbPrefix: currentDbConfig.prefix,
        lockedBy: adminUser.email,
      });

      await upsertUserRecord(db, p, {
        id: adminUser.id,
        firstName: adminUser.firstName,
        lastName: adminUser.lastName,
        name: adminUser.name,
        email: adminUser.email,
        passwordHash,
        role: 'admin',
        title: adminUser.title,
        phone: null,
        hasPasskey: adminUser.hasPasskey,
        has2FA: false,
        createdAt: adminUser.createdAt,
      });

      if (shopInfo) {
        await upsertConfigEntry(db, p, 'SAV_SHOP_INFO_JSON', JSON.stringify(shopInfo));
      }

      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, adminUser);
      persistDbConfigToEnvFile(currentDbConfig);
      logger.security('WARN', 'ADMIN_BOOTSTRAP', `Compte administrateur initial créé : ${adminUser.email}`, {
        actorId: adminUser.id,
        actorRole: 'admin',
        ip: extractClientIp(req),
        status: 'ok',
      });
      res.json({ success: true, user: adminUser, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Login avec Verrouillage de Compte (Account Lockout) + Gate 2FA TOTP
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/login', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      res.status(400).json({
        success: false,
        code: 'NO_DB',
        message: 'Aucune base de données connectée sur le serveur.',
      });
      return;
    }

    const { email, password } = stripPrototypePollution(req.body || {});
    if (!email || !password) {
      res.status(400).json({ success: false, message: 'Email et mot de passe requis.' });
      return;
    }

    const ip = extractClientIp(req);
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);

      const sql = `SELECT id_user, name, email, password_hash, role, title, phone, has_passkey, has_totp_2fa, failed_login_attempts, locked_until, totp_secret_enc FROM ${qId(
        db.engine,
        `${p}users`
      )} WHERE LOWER(email) = LOWER(${ph(db.engine, 1)}) LIMIT 1`;
      const rows = await db.query(sql, [String(email).trim()]);
      const row = rows[0];

      if (row?.locked_until) {
        const lockedMs = Date.parse(String(row.locked_until));
        if (Number.isFinite(lockedMs) && lockedMs > Date.now()) {
          const waitMin = Math.max(1, Math.ceil((lockedMs - Date.now()) / 60000));
          logger.security('SECURITY', 'LOGIN_LOCKED_ACCOUNT', `Tentative sur compte verrouillé (${row.email})`, {
            actorId: row.id_user,
            ip,
            status: 'blocked',
          });
          res.status(423).json({
            success: false,
            code: 'ACCOUNT_LOCKED',
            message: `Compte temporairement verrouillé suite à plusieurs échecs. Réessayez dans ${waitMin} min ou contactez un administrateur.`,
          });
          return;
        }
      }

      if (!row || !row.password_hash || !(await verifyPassword(String(password), row.password_hash))) {
        if (row?.id_user) {
          const attempts = Number(row.failed_login_attempts || 0) + 1;
          const shouldLock = attempts >= MAX_FAILED_ATTEMPTS;
          const lockedUntil = shouldLock ? new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString() : null;
          await db.query(
            `UPDATE ${qId(db.engine, `${p}users`)} SET failed_login_attempts = ${ph(db.engine, 1)}, locked_until = ${ph(
              db.engine,
              2
            )}, last_failed_login_at = ${ph(db.engine, 3)} WHERE id_user = ${ph(db.engine, 4)}`,
            [attempts, lockedUntil, new Date().toISOString(), row.id_user]
          );
          if (shouldLock) {
            logger.security('SECURITY', 'ACCOUNT_LOCKED', `Compte verrouillé (15 min) après ${attempts} échecs : ${row.email}`, {
              actorId: row.id_user,
              ip,
              status: 'blocked',
            });
          }
        }
        logger.security('WARN', 'LOGIN_FAILED', `Échec d'authentification pour ${String(email).trim()}`, {
          ip,
          status: 'blocked',
        });
        res.status(401).json({ success: false, message: 'Email ou mot de passe incorrect.' });
        return;
      }

      // Reset lockout counters on valid password
      await db.query(
        `UPDATE ${qId(db.engine, `${p}users`)} SET failed_login_attempts = 0, locked_until = NULL WHERE id_user = ${ph(db.engine, 1)}`,
        [row.id_user]
      );

      // Transparent migration of legacy scrypt hashes to Argon2id on login
      if (needsPasswordRehash(row.password_hash)) {
        try {
          const argonHash = await hashPassword(String(password));
          await db.query(
            `UPDATE ${qId(db.engine, `${p}users`)} SET password_hash = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
            [argonHash, row.id_user]
          );
        } catch {
          // non-fatal
        }
      }

      // If TOTP 2FA is enabled on account, require 2FA challenge before issuing session
      if (Boolean(row.has_totp_2fa) && Boolean(row.totp_secret_enc)) {
        const challengeToken = issueTwoFactorChallengeToken({ userId: String(row.id_user), method: 'password' });
        res.json({
          success: true,
          requires2FA: true,
          challengeToken,
          emailMasked: String(row.email).replace(/(^.).+(@.*$)/, '$1***$2'),
        });
        return;
      }

      const user = mapUserRowPublic(row);
      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, user);
      logger.info('LOGIN_SUCCESS', `Connexion SQL réussie pour ${user.email} (${user.role})`, {
        actorId: user.id,
        actorRole: user.role,
        ip,
      });
      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Refresh Token Rotation + Détection de Réutilisation
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/refresh', authRateLimiter, async (req: Request, res: Response) => {
    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      res.status(400).json({ success: false, code: 'NO_DB', message: 'Base non connectée.' });
      return;
    }
    const rawRefresh = extractRefreshTokenFromRequest(req, req.body?.refreshToken);
    if (!rawRefresh) {
      res.status(401).json({ success: false, code: 'REFRESH_MISSING', message: 'Jeton de rafraîchissement manquant.' });
      return;
    }
    const sid = parseRefreshTokenSid(rawRefresh);
    if (!sid) {
      res.status(401).json({ success: false, code: 'REFRESH_INVALID', message: 'Format de jeton invalide.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const sRows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_session = ${ph(db.engine, 1)} LIMIT 1`,
        [sid]
      );
      const sess = sRows[0];
      if (!sess || sess.revoked_at || Date.now() > Date.parse(String(sess.expires_at))) {
        res.status(401).json({ success: false, code: 'SESSION_EXPIRED', message: 'Session expirée ou révoquée.' });
        return;
      }

      const incomingHash = hashSecretToken(rawRefresh);
      // Token reuse detection: if an already-rotated previous hash is presented again, revoke the session immediately!
      if (sess.prev_refresh_hash && incomingHash === sess.prev_refresh_hash) {
        const nowIso = new Date().toISOString();
        await db.query(
          `UPDATE ${qId(db.engine, `${p}auth_sessions`)} SET revoked_at = ${ph(db.engine, 1)} WHERE id_session = ${ph(db.engine, 2)}`,
          [nowIso, sid]
        );
        revokeSessionIdInMemory(sid);
        clearAuthCookies(req, res);
        logger.security('SECURITY', 'REFRESH_TOKEN_REUSE_DETECTED', `Réutilisation suspecte du refresh token révoquée (${sid})`, {
          actorId: sess.id_user,
          ip: extractClientIp(req),
          status: 'blocked',
        });
        res.status(401).json({ success: false, code: 'TOKEN_REUSE_REVOKED', message: 'Session révoquée pour sécurité.' });
        return;
      }

      if (incomingHash !== sess.refresh_token_hash) {
        res.status(401).json({ success: false, code: 'REFRESH_INVALID', message: 'Jeton de rafraîchissement invalide.' });
        return;
      }

      const uRows = await db.query(
        `SELECT id_user, first_name, last_name, name, email, role, title, phone, has_passkey, has_totp_2fa, failed_login_attempts, locked_until, created_at FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [sess.id_user]
      );
      const uRow = uRows[0];
      if (!uRow || (uRow.locked_until && Date.now() < Date.parse(String(uRow.locked_until)))) {
        res.status(401).json({ success: false, code: 'USER_UNAVAILABLE', message: 'Compte indisponible.' });
        return;
      }

      const nextRefresh = generateRefreshToken(sid);
      const nextRefreshHash = hashSecretToken(nextRefresh);
      const nowIso = new Date().toISOString();
      const nextExpiresIso = new Date(Date.now() + getRefreshTokenTtlDays() * 86400 * 1000).toISOString();

      await db.query(
        `UPDATE ${qId(db.engine, `${p}auth_sessions`)} SET refresh_token_hash = ${ph(db.engine, 1)}, prev_refresh_hash = ${ph(
          db.engine,
          2
        )}, last_used_at = ${ph(db.engine, 3)}, expires_at = ${ph(db.engine, 4)} WHERE id_session = ${ph(db.engine, 5)}`,
        [nextRefreshHash, sess.refresh_token_hash, nowIso, nextExpiresIso, sid]
      );

      const user = mapUserRowPublic(uRow);
      const accessToken = await issueAuthToken({ ...user, sid });
      const csrfToken = issueCsrfToken(`usr:${user.id}`);
      setAuthCookies(req, res, {
        accessToken,
        refreshToken: nextRefresh,
        accessTtlSec: getAccessTokenTtlSeconds(),
        refreshTtlSec: getRefreshTokenTtlDays() * 86400,
      });

      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur lors du rafraîchissement de session.') });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Logout & Révocation de Session Serveur
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/logout', async (req: Request, res: Response) => {
    const token = extractAccessTokenFromRequest(req);
    const session = token ? await verifyAuthToken(token) : null;
    const rawRefresh = extractRefreshTokenFromRequest(req);
    const sid = session?.sid || (rawRefresh ? parseRefreshTokenSid(rawRefresh) : null);
    const jti = session?.jti;

    if (sid) {
      revokeSessionIdInMemory(sid, session?.exp);
      if (currentDbConfig.connected) {
        let db: DbAdapter | null = null;
        try {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          await db.query(
            `UPDATE ${qId(db.engine, `${p}auth_sessions`)} SET revoked_at = ${ph(db.engine, 1)} WHERE id_session = ${ph(db.engine, 2)}`,
            [new Date().toISOString(), sid]
          );
        } catch {
          // ignore
        } finally {
          if (db) await db.end().catch(() => {});
        }
      }
    }
    clearAuthCookies(req, res);
    res.json({ success: true, message: 'Session révoquée et cookies effacés.' });
  });

  // --------------------------------------------------------------------------
  // Vérification Session Active
  // --------------------------------------------------------------------------
  app.get('/api/v1/auth/session', async (req: Request, res: Response) => {
    const token = extractAccessTokenFromRequest(req);
    const session = token ? await verifyAuthToken(token) : null;
    const subject = session?.sub ? `usr:${session.sub}` : await resolveCsrfSubject(req, res);
    const csrfToken = issueCsrfToken(subject);

    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      res.json({
        authenticated: false,
        authRequired: false,
        dbConnected: false,
        hasUsers: false,
        user: null,
        csrfToken,
      });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const countRows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}users`)}`);
      const userCount = Number(countRows[0]?.cnt || 0);

      if (userCount === 0) {
        res.json({
          authenticated: false,
          authRequired: false,
          dbConnected: true,
          hasUsers: false,
          user: null,
          csrfToken,
        });
        return;
      }

      let dbUser: Record<string, any> | null = null;
      if (session?.sub) {
        let sessionRevoked = false;
        if (session.sid) {
          try {
            const sRows = await db.query(
              `SELECT revoked_at, expires_at FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_session = ${ph(db.engine, 1)} LIMIT 1`,
              [session.sid]
            );
            const sr = sRows[0];
            if (!sr || sr.revoked_at || Date.now() > Date.parse(String(sr.expires_at))) {
              sessionRevoked = true;
            }
          } catch {
            // table optional pre-migration
          }
        }
        if (!sessionRevoked) {
          const userRows = await db.query(
            `SELECT id_user, name, email, role, title, phone, has_passkey, has_totp_2fa, locked_until FROM ${qId(
              db.engine,
              `${p}users`
            )} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
            [String(session.sub)]
          );
          const row = userRows[0];
          if (row && (!row.locked_until || Date.now() >= Date.parse(String(row.locked_until)))) {
            dbUser = mapUserRowPublic(row);
          }
        }
      }

      let shopBrand: { name: string; logoUrl: string } | null = null;
      try {
        const bRows = await db.query(
          `SELECT ${qId(db.engine, 'value')} FROM ${qId(db.engine, `${p}configuration`)} WHERE ${qId(db.engine, 'name')} = ${ph(db.engine, 1)} LIMIT 1`,
          ['SAV_SHOP_INFO_JSON']
        );
        const rawBrand = bRows[0]?.value;
        if (rawBrand) {
          const parsed = typeof rawBrand === 'string' ? JSON.parse(rawBrand) : rawBrand;
          if (parsed && typeof parsed === 'object') {
            shopBrand = {
              name: typeof parsed.name === 'string' ? parsed.name : '',
              logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : '',
            };
          }
        }
      } catch {
        // branding optional
      }

      res.json({
        authenticated: Boolean(dbUser),
        authRequired: true,
        dbConnected: true,
        hasUsers: true,
        user: dbUser,
        shopBrand,
        csrfToken,
      });
    } catch {
      currentDbConfig.connected = false;
      res.json({
        authenticated: false,
        authRequired: false,
        dbConnected: false,
        hasUsers: false,
        user: null,
        csrfToken,
      });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Liste & Révocation des Sessions Actives
  // --------------------------------------------------------------------------
  app.get('/api/v1/auth/sessions', requireDbAuthIfUsersExist, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);
      const rows =
        actor.role === 'admin'
          ? await db.query(
              `SELECT s.*, u.name as user_name, u.email as user_email, u.role as user_role FROM ${qId(
                db.engine,
                `${p}auth_sessions`
              )} s LEFT JOIN ${qId(db.engine, `${p}users`)} u ON u.id_user = s.id_user WHERE s.revoked_at IS NULL ORDER BY s.last_used_at DESC LIMIT 100`
            )
          : await db.query(
              `SELECT * FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_user = ${ph(db.engine, 1)} AND revoked_at IS NULL ORDER BY last_used_at DESC LIMIT 50`,
              [actor.sub]
            );
      res.json({
        success: true,
        sessions: rows.map((r: any) => ({
          id: r.id_session,
          userId: r.id_user,
          userName: r.user_name || actor.email,
          userEmail: r.user_email || actor.email,
          ipAddress: r.ip_address || '',
          userAgent: r.user_agent || '',
          createdAt: r.created_at,
          lastUsedAt: r.last_used_at,
          expiresAt: r.expires_at,
          isCurrent: r.id_session === actor.sid,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.delete('/api/v1/auth/sessions/:id', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    const sessionId = String(req.params.id || '').trim();
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT id_session, id_user FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_session = ${ph(db.engine, 1)} LIMIT 1`,
        [sessionId]
      );
      const target = rows[0];
      if (!target) {
        res.status(404).json({ success: false, message: 'Session introuvable.' });
        return;
      }
      if (actor.role !== 'admin' && target.id_user !== actor.sub) {
        res.status(403).json({ success: false, message: 'Vous ne pouvez révoquer que vos propres sessions.' });
        return;
      }
      await db.query(
        `UPDATE ${qId(db.engine, `${p}auth_sessions`)} SET revoked_at = ${ph(db.engine, 1)} WHERE id_session = ${ph(db.engine, 2)}`,
        [new Date().toISOString(), sessionId]
      );
      revokeSessionIdInMemory(sessionId);
      logger.security('SECURITY', 'SESSION_REVOKED', `Session ${sessionId} révoquée par ${actor.email}`, {
        actorId: actor.sub,
        actorRole: actor.role,
        ip: extractClientIp(req),
      });
      res.json({ success: true, message: 'Session révoquée.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // 2FA TOTP RFC 6238 + Codes de Secours
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/2fa/setup', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);
      const secretBase32 = generateTotpSecret();
      const otpauthUri = buildOtpAuthUri({ secretBase32, email: actor.email, issuer: 'sav.app Atelier' });
      const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });
      await db.query(
        `UPDATE ${qId(db.engine, `${p}users`)} SET totp_secret_enc = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
        [encryptDbField(secretBase32), actor.sub]
      );
      res.json({
        success: true,
        secret: secretBase32,
        otpauthUri,
        qrDataUrl,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/2fa/verify', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    const code = String(req.body?.code || '').trim();
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT totp_secret_enc, totp_last_step FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [actor.sub]
      );
      const row = rows[0];
      if (!row?.totp_secret_enc) {
        res.status(400).json({ success: false, message: "Initialisez d'abord l'enrôlement 2FA." });
        return;
      }
      const secret = decryptDbField(String(row.totp_secret_enc));
      const check = verifyTotpCode({ secretBase32: secret, code, lastAcceptedStep: Number(row.totp_last_step || 0) });
      if (!check.valid) {
        res.status(400).json({ success: false, message: 'Code à 6 chiffres invalide ou déjà utilisé.' });
        return;
      }
      const { plainCodes, hashedCodes } = generateBackupCodes(8);
      const trueVal = db.engine === 'postgresql' ? true : 1;
      await db.query(
        `UPDATE ${qId(db.engine, `${p}users`)} SET has_totp_2fa = ${ph(db.engine, 1)}, totp_backup_codes_json = ${ph(
          db.engine,
          2
        )}, totp_last_step = ${ph(db.engine, 3)} WHERE id_user = ${ph(db.engine, 4)}`,
        [trueVal, encryptDbField(JSON.stringify(hashedCodes)), check.step || 0, actor.sub]
      );
      logger.security('SECURITY', '2FA_ENABLED', `Double authentification TOTP activée par ${actor.email}`, {
        actorId: actor.sub,
        ip: extractClientIp(req),
      });
      res.json({
        success: true,
        backupCodes: plainCodes,
        message: 'Double authentification 2FA activée. Conservez vos codes de secours en lieu sûr.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/2fa/disable', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    const { code, password } = stripPrototypePollution(req.body || {});
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT password_hash, totp_secret_enc FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [actor.sub]
      );
      const row = rows[0];
      if (!row) {
        res.status(404).json({ success: false, message: 'Utilisateur introuvable.' });
        return;
      }
      const pwdOk = password ? await verifyPassword(String(password), String(row.password_hash || '')) : false;
      const totpOk =
        code && row.totp_secret_enc
          ? verifyTotpCode({ secretBase32: decryptDbField(String(row.totp_secret_enc)), code: String(code) }).valid
          : false;
      if (!pwdOk && !totpOk) {
        res.status(401).json({ success: false, message: 'Mot de passe ou code 2FA requis pour désactiver la 2FA.' });
        return;
      }
      const falseVal = db.engine === 'postgresql' ? false : 0;
      await db.query(
        `UPDATE ${qId(db.engine, `${p}users`)} SET has_totp_2fa = ${ph(db.engine, 1)}, totp_secret_enc = NULL, totp_backup_codes_json = NULL WHERE id_user = ${ph(
          db.engine,
          2
        )}`,
        [falseVal, actor.sub]
      );
      logger.security('WARN', '2FA_DISABLED', `Double authentification désactivée pour ${actor.email}`, {
        actorId: actor.sub,
        ip: extractClientIp(req),
      });
      res.json({ success: true, message: 'Double authentification désactivée.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/2fa/challenge', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    const { challengeToken, code } = stripPrototypePollution(req.body || {});
    const verifiedChallenge = verifyTwoFactorChallengeToken(String(challengeToken || ''));
    if (!verifiedChallenge || !code) {
      res.status(401).json({ success: false, message: 'Défi 2FA expiré ou code manquant.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [verifiedChallenge.userId]
      );
      const row = rows[0];
      if (!row || !row.totp_secret_enc) {
        res.status(401).json({ success: false, message: 'Configuration 2FA invalide.' });
        return;
      }

      const secret = decryptDbField(String(row.totp_secret_enc));
      const totpCheck = verifyTotpCode({
        secretBase32: secret,
        code: String(code),
        lastAcceptedStep: Number(row.totp_last_step || 0),
      });

      let usedBackup = false;
      if (!totpCheck.valid) {
        const storedHashes: string[] = row.totp_backup_codes_json
          ? JSON.parse(decryptDbField(String(row.totp_backup_codes_json)) || '[]')
          : [];
        const backupCheck = verifyBackupCode(String(code), Array.isArray(storedHashes) ? storedHashes : []);
        if (!backupCheck.valid) {
          logger.security('WARN', '2FA_CHALLENGE_FAILED', `Code 2FA incorrect pour ${row.email}`, {
            actorId: row.id_user,
            ip: extractClientIp(req),
          });
          res.status(401).json({ success: false, message: 'Code 2FA ou code de secours invalide.' });
          return;
        }
        usedBackup = true;
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET totp_backup_codes_json = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
          [encryptDbField(JSON.stringify(backupCheck.remainingHashes)), row.id_user]
        );
      } else if (totpCheck.step) {
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET totp_last_step = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
          [totpCheck.step, row.id_user]
        );
      }

      const user = mapUserRowPublic(row);
      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, user);
      logger.info('LOGIN_2FA_SUCCESS', `Connexion 2FA réussie (${usedBackup ? 'code secours' : 'TOTP'}) pour ${user.email}`, {
        actorId: user.id,
        actorRole: user.role,
        ip: extractClientIp(req),
      });
      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Magic Links (Connexion sans mot de passe par lien e-mail à usage unique)
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/magic-link/request', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, message: 'Base de données non connectée.' });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ success: false, message: 'Adresse e-mail requise.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);

      const uRows = await db.query(
        `SELECT id_user, name, email, locked_until FROM ${qId(db.engine, `${p}users`)} WHERE LOWER(email) = LOWER(${ph(db.engine, 1)}) LIMIT 1`,
        [email]
      );
      const user = uRows[0];
      if (user && (!user.locked_until || Date.now() >= Date.parse(String(user.locked_until)))) {
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const tokenHash = hashSecretToken(rawToken);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        const nowIso = new Date().toISOString();
        await db.query(
          `INSERT INTO ${qId(db.engine, `${p}auth_tokens`)} (id_token, id_user, purpose, token_hash, expires_at, used_at, created_ip, created_at)
           VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, 'magic_login', ${ph(db.engine, 3)}, ${ph(db.engine, 4)}, NULL, ${ph(
            db.engine,
            5
          )}, ${ph(db.engine, 6)})`,
          [`tok_${crypto.randomBytes(10).toString('hex')}`, user.id_user, tokenHash, expiresAt, extractClientIp(req), nowIso]
        );

        const magicUrl = `${getAppBaseUrl(req)}/#magic_token=${encodeURIComponent(rawToken)}`;
        await sendTransactionalEmail({
          to: user.email,
          subject: 'Votre lien de connexion sécurisé — sav.app',
          text: `Bonjour ${user.name},\n\nUtilisez ce lien à usage unique (valide 15 minutes) pour vous connecter :\n${magicUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
        });
        logger.security('INFO', 'MAGIC_LINK_ISSUED', `Lien magique généré pour ${user.email}`, {
          actorId: user.id_user,
          ip: extractClientIp(req),
        });
      }

      // Generic anti-enumeration response
      res.json({
        success: true,
        message: 'Si ce compte existe et que la messagerie est configurée, un lien de connexion vient d’être envoyé.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/magic-link/verify', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    const rawToken = String(req.body?.token || '').trim();
    if (!rawToken || rawToken.length < 20) {
      res.status(400).json({ success: false, message: 'Lien magique invalide.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const tokenHash = hashSecretToken(rawToken);
      const tRows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}auth_tokens`)} WHERE token_hash = ${ph(db.engine, 1)} AND purpose = 'magic_login' LIMIT 1`,
        [tokenHash]
      );
      const tok = tRows[0];
      if (!tok || tok.used_at || Date.now() > Date.parse(String(tok.expires_at))) {
        res.status(401).json({ success: false, message: 'Lien magique expiré ou déjà utilisé.' });
        return;
      }

      await db.query(
        `UPDATE ${qId(db.engine, `${p}auth_tokens`)} SET used_at = ${ph(db.engine, 1)} WHERE id_token = ${ph(db.engine, 2)}`,
        [new Date().toISOString(), tok.id_token]
      );

      const uRows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [tok.id_user]
      );
      const row = uRows[0];
      if (!row) {
        res.status(401).json({ success: false, message: 'Utilisateur introuvable.' });
        return;
      }

      if (Boolean(row.has_totp_2fa) && Boolean(row.totp_secret_enc)) {
        const challengeToken = issueTwoFactorChallengeToken({ userId: String(row.id_user), method: 'magic_link' });
        res.json({ success: true, requires2FA: true, challengeToken });
        return;
      }

      const user = mapUserRowPublic(row);
      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, user);
      logger.info('MAGIC_LINK_LOGIN', `Connexion par lien magique réussie pour ${user.email}`, {
        actorId: user.id,
        actorRole: user.role,
        ip: extractClientIp(req),
      });
      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Reset Mot de Passe + Lien One-Time Admin + Déverrouillage Compte
  // --------------------------------------------------------------------------
  app.post('/api/v1/auth/password-reset/request', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, message: 'Base de données non connectée.' });
      return;
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ success: false, message: 'Adresse e-mail requise.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);

      const uRows = await db.query(
        `SELECT id_user, name, email FROM ${qId(db.engine, `${p}users`)} WHERE LOWER(email) = LOWER(${ph(db.engine, 1)}) LIMIT 1`,
        [email]
      );
      const user = uRows[0];
      if (user) {
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const tokenHash = hashSecretToken(rawToken);
        const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
        const nowIso = new Date().toISOString();
        await db.query(
          `INSERT INTO ${qId(db.engine, `${p}auth_tokens`)} (id_token, id_user, purpose, token_hash, expires_at, used_at, created_ip, created_at)
           VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, 'password_reset', ${ph(db.engine, 3)}, ${ph(db.engine, 4)}, NULL, ${ph(
            db.engine,
            5
          )}, ${ph(db.engine, 6)})`,
          [`rst_${crypto.randomBytes(10).toString('hex')}`, user.id_user, tokenHash, expiresAt, extractClientIp(req), nowIso]
        );
        const resetUrl = `${getAppBaseUrl(req)}/#reset_token=${encodeURIComponent(rawToken)}`;
        await sendTransactionalEmail({
          to: user.email,
          subject: 'Réinitialisation de votre mot de passe — sav.app',
          text: `Bonjour ${user.name},\n\nCliquez sur le lien ci-dessous (valide 20 minutes) pour définir un nouveau mot de passe :\n${resetUrl}\n\nSi vous n'êtes pas à l'origine de cette demande, contactez immédiatement votre administrateur.`,
        });
        logger.security('WARN', 'PASSWORD_RESET_REQUESTED', `Demande de réinitialisation de mot de passe pour ${user.email}`, {
          actorId: user.id_user,
          ip: extractClientIp(req),
        });
      }

      res.json({
        success: true,
        message: 'Si cet e-mail correspond à un compte actif, un lien de réinitialisation a été envoyé.',
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/password-reset/confirm', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    const { token: rawToken, newPassword } = stripPrototypePollution(req.body || {});
    if (!rawToken || !newPassword) {
      res.status(400).json({ success: false, message: 'Jeton et nouveau mot de passe requis.' });
      return;
    }
    const pwdCheck = validatePasswordStrength(String(newPassword));
    if (!pwdCheck.valid) {
      res.status(400).json({ success: false, message: pwdCheck.message });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const tokenHash = hashSecretToken(String(rawToken).trim());
      const tRows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}auth_tokens`)} WHERE token_hash = ${ph(db.engine, 1)} AND purpose = 'password_reset' LIMIT 1`,
        [tokenHash]
      );
      const tok = tRows[0];
      if (!tok || tok.used_at || Date.now() > Date.parse(String(tok.expires_at))) {
        res.status(401).json({ success: false, message: 'Lien de réinitialisation expiré ou déjà consommé.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const newHash = await hashPassword(String(newPassword));
      await db.beginTransaction();
      await db.query(
        `UPDATE ${qId(db.engine, `${p}auth_tokens`)} SET used_at = ${ph(db.engine, 1)} WHERE id_token = ${ph(db.engine, 2)}`,
        [nowIso, tok.id_token]
      );
      await db.query(
        `UPDATE ${qId(db.engine, `${p}users`)} SET password_hash = ${ph(db.engine, 1)}, password_updated_at = ${ph(
          db.engine,
          2
        )}, failed_login_attempts = 0, locked_until = NULL WHERE id_user = ${ph(db.engine, 3)}`,
        [newHash, nowIso, tok.id_user]
      );
      // Revoke all existing sessions for security after password change
      await db.query(
        `UPDATE ${qId(db.engine, `${p}auth_sessions`)} SET revoked_at = ${ph(db.engine, 1)} WHERE id_user = ${ph(
          db.engine,
          2
        )} AND revoked_at IS NULL`,
        [nowIso, tok.id_user]
      );
      await db.commit();

      logger.security('SECURITY', 'PASSWORD_RESET_COMPLETED', `Mot de passe réinitialisé et sessions révoquées (${tok.id_user})`, {
        actorId: tok.id_user,
        ip: extractClientIp(req),
      });
      res.json({ success: true, message: 'Mot de passe mis à jour avec succès. Connectez-vous maintenant.' });
    } catch (err: any) {
      if (db) await db.rollback().catch(() => {});
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post(
    '/api/v1/auth/admin-reset-link',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const userId = String(req.body?.userId || '').trim();
      if (!userId) {
        res.status(400).json({ success: false, message: 'ID utilisateur requis.' });
        return;
      }
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await ensureAllTables(db, p);
        const uRows = await db.query(
          `SELECT id_user, email FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
          [userId]
        );
        if (!uRows[0]) {
          res.status(404).json({ success: false, message: 'Utilisateur introuvable.' });
          return;
        }
        const rawToken = crypto.randomBytes(32).toString('base64url');
        const tokenHash = hashSecretToken(rawToken);
        const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
        const nowIso = new Date().toISOString();
        await db.query(
          `INSERT INTO ${qId(db.engine, `${p}auth_tokens`)} (id_token, id_user, purpose, token_hash, expires_at, used_at, created_ip, created_at)
           VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, 'password_reset', ${ph(db.engine, 3)}, ${ph(db.engine, 4)}, NULL, ${ph(
            db.engine,
            5
          )}, ${ph(db.engine, 6)})`,
          [`rst_${crypto.randomBytes(10).toString('hex')}`, userId, tokenHash, expiresAt, extractClientIp(req), nowIso]
        );
        const resetUrl = `${getAppBaseUrl(req)}/#reset_token=${encodeURIComponent(rawToken)}`;
        logger.security('SECURITY', 'ADMIN_RESET_LINK_CREATED', `Lien de réinitialisation généré par admin pour ${uRows[0].email}`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Pragma', 'no-cache');
        res.json({ success: true, resetUrl, expiresAt });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  app.post(
    '/api/v1/auth/unlock-account',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const userId = String(req.body?.userId || '').trim();
      if (!userId) {
        res.status(400).json({ success: false, message: 'Identifiant utilisateur requis.' });
        return;
      }
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET failed_login_attempts = 0, locked_until = NULL WHERE id_user = ${ph(db.engine, 1)}`,
          [userId]
        );
        logger.security('SECURITY', 'ACCOUNT_UNLOCKED', `Compte ${userId} déverrouillé par ${actor.email}`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        res.json({ success: true, message: 'Compte déverrouillé avec succès.' });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  // --------------------------------------------------------------------------
  // Passkeys WebAuthn FIDO2
  // --------------------------------------------------------------------------
  app.get('/api/v1/auth/passkey-challenge', authRateLimiter, (_req: Request, res: Response) => {
    const issued = issuePasskeyChallenge();
    res.json({ success: true, ...issued });
  });

  app.post(
    '/api/v1/auth/passkey-register',
    authRateLimiter,
    requireDbAuthIfUsersExist,
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const sessionUser = (req as any).sessionUser;
      const { challengeToken, credentialId, publicKeySpkiBase64, clientDataJSON, rpId } = req.body || {};
      const expectedChallenge = verifyPasskeyChallenge(challengeToken);
      if (!expectedChallenge || !credentialId || !publicKeySpkiBase64 || !clientDataJSON) {
        res.status(400).json({ success: false, message: 'Données WebAuthn FIDO2 incomplètes ou défi expiré.' });
        return;
      }

      try {
        const clientData = JSON.parse(Buffer.from(String(clientDataJSON), 'base64url').toString('utf8'));
        if (clientData.type !== 'webauthn.create' || clientData.challenge !== expectedChallenge) {
          res.status(400).json({ success: false, message: 'Défi WebAuthn invalide.' });
          return;
        }
      } catch {
        res.status(400).json({ success: false, message: 'clientDataJSON invalide.' });
        return;
      }

      try {
        crypto.createPublicKey({
          key: Buffer.from(String(publicKeySpkiBase64), 'base64'),
          format: 'der',
          type: 'spki',
        });
      } catch {
        res.status(400).json({ success: false, message: 'Clé publique FIDO2 SPKI invalide.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const creds = await readStoredPasskeys(db, p);
        const registeredUserId = String(sessionUser?.sub || '');
        if (!registeredUserId) {
          res.status(401).json({ success: false, message: 'Session utilisateur requise pour enregistrer une Passkey.' });
          return;
        }
        const filtered = creds.filter((c) => c.credentialId !== String(credentialId));
        filtered.push({
          credentialId: String(credentialId),
          userId: registeredUserId,
          publicKeySpkiBase64: String(publicKeySpkiBase64),
          rpId: String(rpId || req.hostname || 'localhost'),
          createdAt: new Date().toISOString(),
          counter: 0,
        });
        await upsertConfigEntry(db, p, 'SAV_PASSKEY_CREDS_JSON', encryptDbField(JSON.stringify(filtered)));
        const passkeyFlag = db.engine === 'postgresql' ? true : 1;
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET has_passkey = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
          [passkeyFlag, registeredUserId]
        );
        logger.security('SECURITY', 'PASSKEY_REGISTERED', `Clé FIDO2 enregistrée pour ${sessionUser?.email || 'utilisateur'}`, {
          actorId: sessionUser?.sub,
          ip: extractClientIp(req),
          status: 'ok',
        });
        res.json({ success: true, message: 'Clé Passkey FIDO2 cryptographique enregistrée sur le serveur.' });
      } catch (err: any) {
        res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  app.delete(
    '/api/v1/auth/passkey',
    authRateLimiter,
    requireDbAuthIfUsersExist,
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const sessionUser = (req as any).sessionUser;
      const userId = String(sessionUser?.sub || '');
      if (!userId) {
        res.status(401).json({ success: false, message: 'Session utilisateur requise.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const creds = await readStoredPasskeys(db, p);
        const remaining = creds.filter((c) => c.userId !== userId);
        await upsertConfigEntry(db, p, 'SAV_PASSKEY_CREDS_JSON', encryptDbField(JSON.stringify(remaining)));
        const passkeyFlag = db.engine === 'postgresql' ? false : 0;
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET has_passkey = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
          [passkeyFlag, userId]
        );
        logger.security('SECURITY', 'PASSKEY_REMOVED', `Passkey(s) FIDO2 supprimée(s) pour ${sessionUser?.email || userId}`, {
          actorId: userId,
          ip: extractClientIp(req),
          status: 'ok',
        });
        res.json({ success: true, message: 'Passkey(s) supprimée(s) de votre compte.' });
      } catch (err: any) {
        res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  app.post('/api/v1/auth/passkey-login', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      res.status(400).json({
        success: false,
        code: 'NO_DB',
        message: 'Aucune base de données connectée sur le serveur.',
      });
      return;
    }

    const { challengeToken, credentialId, clientDataJSON, authenticatorData, signature } = req.body || {};
    const ip = extractClientIp(req);
    const expectedChallenge = verifyPasskeyChallenge(challengeToken);
      if (!expectedChallenge || !credentialId || !clientDataJSON || !authenticatorData || !signature) {
      logger.security('WARN', 'PASSKEY_ASSERTION_REQUIRED', 'Tentative Passkey sans assertion WebAuthn cryptographique', {
        ip,
        status: 'blocked',
      });
      res.status(401).json({
        success: false,
        code: 'PASSKEY_ASSERTION_REQUIRED',
        message: 'Assertion WebAuthn FIDO2 requise. Connectez-vous par mot de passe ou utilisez une Passkey enregistrée.',
      });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const creds = await readStoredPasskeys(db, p);
      const cred = creds.find((c) => c.credentialId === String(credentialId));
      if (!cred) {
        res.status(401).json({
          success: false,
          message: 'Aucune clé Passkey enregistrée sur ce serveur ne correspond à ce navigateur. Connectez-vous par mot de passe.',
        });
        return;
      }

      const clientDataBuf = Buffer.from(String(clientDataJSON), 'base64url');
      const authDataBuf = Buffer.from(String(authenticatorData), 'base64url');
      const sigBuf = Buffer.from(String(signature), 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8'));

      if (clientData.type !== 'webauthn.get' || clientData.challenge !== expectedChallenge) {
        res.status(401).json({ success: false, message: 'Défi WebAuthn invalide ou expiré.' });
        return;
      }

      if (authDataBuf.length < 37 || (authDataBuf[32] & 0x01) === 0) {
        res.status(401).json({ success: false, message: 'Validation matérielle FIDO2 incomplète.' });
        return;
      }

      // Vérifier le compteur de signature uniquement si l'authentificateur incrémente un compteur (les Passkeys synchronisées renvoient 0)
      const expectedCounter = Number(cred.counter || 0);
      const actualCounter = authDataBuf.readUInt32BE(33);
      if ((expectedCounter > 0 || actualCounter > 0) && actualCounter <= expectedCounter) {
        res.status(401).json({
          success: false,
          message: 'Compteur de signature invalide ou authentificateur cloné détecté.',
        });
        return;
      }
      if (actualCounter > expectedCounter) {
        cred.counter = actualCounter;
        await upsertConfigEntry(db, p, 'SAV_PASSKEY_CREDS_JSON', encryptDbField(JSON.stringify(creds)));
      }

      const expectedRpHash = crypto.createHash('sha256').update(cred.rpId).digest();
      if (!crypto.timingSafeEqual(authDataBuf.subarray(0, 32), expectedRpHash)) {
        res.status(401).json({ success: false, message: 'Domaine Passkey (RP ID) incompatible.' });
        return;
      }

      const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
      const signedData = Buffer.concat([authDataBuf, clientDataHash]);
      const spkiKey = crypto.createPublicKey({
        key: Buffer.from(cred.publicKeySpkiBase64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      const verified = crypto.verify('sha256', signedData, spkiKey, sigBuf);
      if (!verified) {
        logger.security('SECURITY', 'PASSKEY_BAD_SIGNATURE', `Signature WebAuthn invalide pour ${cred.userId}`, {
          ip,
          status: 'blocked',
        });
        res.status(401).json({ success: false, message: 'Signature cryptographique FIDO2 invalide.' });
        return;
      }

      const trueCond = db.engine === 'postgresql' ? 'has_passkey = TRUE' : 'has_passkey = 1';
      const rows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} AND ${trueCond} LIMIT 1`,
        [cred.userId]
      );
      const row = rows[0];
      if (!row) {
        res.status(401).json({ success: false, message: 'Compte utilisateur associé introuvable ou Passkey désactivée.' });
        return;
      }
      if (row.locked_until && Date.now() < Date.parse(String(row.locked_until))) {
        res.status(423).json({ success: false, code: 'ACCOUNT_LOCKED', message: 'Compte verrouillé temporairement.' });
        return;
      }

      const user = mapUserRowPublic(row);
      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, user);
      logger.info('PASSKEY_LOGIN_SUCCESS', `Connexion FIDO2 cryptographique réussie pour ${user.email}`, {
        actorId: user.id,
        actorRole: user.role,
        ip,
      });
      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      logger.security('WARN', 'PASSKEY_VALIDATION_FAILED', `Échec validation FIDO2 : ${String(err?.message || err)}`, {
        ip,
        status: 'blocked',
      });
      res.status(401).json({ success: false, code: 'AUTH_FAILED', message: publicErrorMessage(err, 'Erreur de validation FIDO2.') });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // SSO OIDC / OAuth2 (PKCE S256 + Validation SSRF)
  // --------------------------------------------------------------------------
  app.get('/api/v1/auth/sso/status', (_req: Request, res: Response) => {
    const cfg = loadOidcSsoConfig();
    let issuerHost = '';
    try {
      issuerHost = cfg.issuer ? new URL(cfg.issuer).host : '';
    } catch {
      issuerHost = '';
    }
    res.json({
      success: true,
      enabled: cfg.enabled,
      providerName: cfg.providerName,
      issuerHost,
    });
  });

  app.get('/api/v1/auth/sso/config', requireDbAuthIfUsersExist, requireRole(['admin']), (_req: Request, res: Response) => {
    const cfg = loadOidcSsoConfig();
    res.json({
      success: true,
      config: {
        enabled: cfg.enabled,
        providerName: cfg.providerName,
        issuer: cfg.issuer,
        clientId: cfg.clientId,
        hasClientSecret: Boolean(cfg.clientSecretEnc),
        redirectUri: cfg.redirectUri,
        scopes: cfg.scopes,
      },
    });
  });

  app.post(
    '/api/v1/auth/sso/config',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const body = stripPrototypePollution(req.body || {});
      const current = loadOidcSsoConfig();
      const enabled = Boolean(body.enabled);
      const issuer = String(body.issuer || '').trim().replace(/\/+$/, '');
      const clientId = String(body.clientId || '').trim();
      const clientSecret = typeof body.clientSecret === 'string' && body.clientSecret.trim()
        ? encryptSecret(String(body.clientSecret).trim())
        : current.clientSecretEnc;
      const providerName = String(body.providerName || 'SSO OIDC').trim().slice(0, 64);
      const redirectUri = String(body.redirectUri || '').trim();
      const scopes = String(body.scopes || 'openid email profile').trim();

      if (enabled) {
        if (!issuer || !clientId) {
          res.status(400).json({ success: false, message: 'URL Émetteur (Issuer) et Client ID obligatoires pour activer le SSO.' });
          return;
        }
        try {
          await assertSafeOutboundUrl(`${issuer}/.well-known/openid-configuration`, { allowHttp: false });
        } catch (err: any) {
          logger.security('WARN', 'OIDC_ISSUER_REJECTED', `Émetteur OIDC refusé : ${String(err?.message || err)}`, {
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
            status: 'blocked',
          });
          res.status(400).json({ success: false, code: 'UPSTREAM_ERROR', message: 'URL émetteur OIDC invalide ou refusée (HTTPS public requis).' });
          return;
        }
      }

      const saved = saveOidcSsoConfig({ enabled, providerName, issuer, clientId, clientSecretEnc: clientSecret, redirectUri, scopes });
      logger.security('SECURITY', 'SSO_CONFIG_UPDATED', `Configuration SSO OIDC ${enabled ? 'activée' : 'désactivée'} (${providerName})`, {
        actorId: (req as any).sessionUser?.sub,
        ip: extractClientIp(req),
      });
      res.json({ success: saved, message: saved ? 'Configuration SSO OIDC enregistrée.' : 'Échec de sauvegarde SSO.' });
    }
  );

  app.get('/api/v1/auth/sso/authorize', authRateLimiter, async (req: Request, res: Response) => {
    const cfg = loadOidcSsoConfig();
    if (!cfg.enabled || !cfg.issuer || !cfg.clientId) {
      res.status(400).json({ success: false, message: 'SSO OIDC non configuré sur ce serveur.' });
      return;
    }

    try {
      const discoveryUrl = `${cfg.issuer}/.well-known/openid-configuration`;
      const discResp = await safeFetchOutbound(discoveryUrl, { allowHttp: false, timeoutMs: 7000 });
      if (!discResp.ok) {
        res.status(502).json({ success: false, message: 'Impossible de joindre le fournisseur OIDC (.well-known).' });
        return;
      }
      const doc: any = await discResp.json();
      const authEndpoint = String(doc.authorization_endpoint || '');
      await assertSafeOutboundUrl(authEndpoint, { allowHttp: false });

      const now = Date.now();
      for (const [k, v] of pendingOidcFlows.entries()) {
        if (v.exp < now) pendingOidcFlows.delete(k);
      }

      const stateId = crypto.randomBytes(20).toString('base64url');
      const codeVerifier = crypto.randomBytes(32).toString('base64url');
      const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
      const nonce = crypto.randomBytes(16).toString('base64url');
      const redirectAfter = sanitizeSafeRedirectUrl(req.query.redirect as string, req, '/');
      pendingOidcFlows.set(stateId, { codeVerifier, nonce, redirectAfter, exp: now + 10 * 60 * 1000 });

      const callbackUri = cfg.redirectUri || `${getAppBaseUrl(req)}/api/v1/auth/sso/callback`;
      const targetUrl = new URL(authEndpoint);
      targetUrl.searchParams.set('response_type', 'code');
      targetUrl.searchParams.set('client_id', cfg.clientId);
      targetUrl.searchParams.set('redirect_uri', callbackUri);
      targetUrl.searchParams.set('scope', cfg.scopes || 'openid email profile');
      targetUrl.searchParams.set('state', stateId);
      targetUrl.searchParams.set('nonce', nonce);
      targetUrl.searchParams.set('code_challenge', codeChallenge);
      targetUrl.searchParams.set('code_challenge_method', 'S256');

      res.redirect(302, targetUrl.toString());
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur initialisation SSO.') });
    }
  });

  app.get('/api/v1/auth/sso/callback', authRateLimiter, async (req: Request, res: Response) => {
    const code = String(req.query.code || '').trim();
    const state = String(req.query.state || '').trim();
    const flow = state ? pendingOidcFlows.get(state) : undefined;
    if (state) pendingOidcFlows.delete(state);

    if (!code || !flow || Date.now() > flow.exp) {
      res.redirect(302, '/?sso_error=invalid_state');
      return;
    }

    const cfg = loadOidcSsoConfig();
    if (!cfg.enabled) {
      res.redirect(302, '/?sso_error=sso_disabled');
      return;
    }

    let db: DbAdapter | null = null;
    try {
      const discResp = await safeFetchOutbound(`${cfg.issuer}/.well-known/openid-configuration`, { allowHttp: false });
      const doc: any = await discResp.json();
      const tokenEndpoint = String(doc.token_endpoint || '');
      const callbackUri = cfg.redirectUri || `${getAppBaseUrl(req)}/api/v1/auth/sso/callback`;

      const decryptedSecret = cfg.clientSecretEnc ? decryptDbField(cfg.clientSecretEnc) : '';
      const form = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: callbackUri,
        client_id: cfg.clientId,
        code_verifier: flow.codeVerifier,
      });
      if (decryptedSecret) form.set('client_secret', decryptedSecret);

      const tokResp = await safeFetchOutbound(tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
        allowHttp: false,
      });
      if (!tokResp.ok) {
        res.redirect(302, '/?sso_error=token_exchange_failed');
        return;
      }
      const tokJson: any = await tokResp.json();

      let ssoEmail = '';
      let ssoSub = '';
      if (tokJson.id_token && doc.jwks_uri) {
        await assertSafeOutboundUrl(String(doc.jwks_uri), { allowHttp: false });
        const JWKS = createRemoteJWKSet(new URL(String(doc.jwks_uri)));
        const { payload } = await jwtVerify(String(tokJson.id_token), JWKS, {
          issuer: cfg.issuer,
          audience: cfg.clientId,
        });
        if (payload.nonce && payload.nonce !== flow.nonce) {
          res.redirect(302, '/?sso_error=nonce_mismatch');
          return;
        }
        ssoSub = String(payload.sub || '');
        ssoEmail = String(payload.email || '').trim().toLowerCase();
      } else if (tokJson.access_token && doc.userinfo_endpoint) {
        const uiResp = await safeFetchOutbound(String(doc.userinfo_endpoint), {
          headers: { Authorization: `Bearer ${tokJson.access_token}`, Accept: 'application/json' },
          allowHttp: false,
        });
        const uiJson: any = await uiResp.json();
        ssoSub = String(uiJson.sub || '');
        ssoEmail = String(uiJson.email || '').trim().toLowerCase();
      }

      if (!ssoEmail) {
        res.redirect(302, '/?sso_error=email_missing');
        return;
      }

      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT id_user, locked_until FROM ${qId(db.engine, `${p}users`)} WHERE sso_subject = ${ph(db.engine, 1)} OR LOWER(email) = LOWER(${ph(
          db.engine,
          2
        )}) LIMIT 1`,
        [ssoSub || '__none__', ssoEmail]
      );
      const matched = rows[0];
      if (!matched) {
        res.redirect(302, '/?sso_error=account_not_provisioned');
        return;
      }
      if (matched.locked_until && Date.now() < Date.parse(String(matched.locked_until))) {
        res.redirect(302, '/?sso_error=account_locked');
        return;
      }

      if (ssoSub) {
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET sso_subject = ${ph(db.engine, 1)} WHERE id_user = ${ph(db.engine, 2)}`,
          [ssoSub, matched.id_user]
        );
      }

      const ssoCode = crypto.randomBytes(24).toString('base64url');
      pendingSsoExchanges.set(ssoCode, { userId: String(matched.id_user), exp: Date.now() + 90 * 1000 });
      const cleanDest = sanitizeSafeRedirectUrl(flow.redirectAfter, req, '/');
      const sep = cleanDest.includes('?') ? '&' : '?';
      res.redirect(302, `${cleanDest}${sep}sso_code=${encodeURIComponent(ssoCode)}`);
    } catch {
      res.redirect(302, '/?sso_error=sso_failed');
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post('/api/v1/auth/sso/exchange', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    const ssoCode = String(req.body?.code || '').trim();
    const entry = ssoCode ? pendingSsoExchanges.get(ssoCode) : undefined;
    if (ssoCode) pendingSsoExchanges.delete(ssoCode);
    if (!entry || Date.now() > entry.exp) {
      res.status(401).json({ success: false, message: 'Code SSO expiré ou invalide.' });
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [entry.userId]
      );
      const row = rows[0];
      if (!row) {
        res.status(401).json({ success: false, message: 'Compte utilisateur SSO introuvable.' });
        return;
      }
      const user = mapUserRowPublic(row);
      const { token, csrfToken } = await createPersistedSessionAndTokens(db, p, req, res, user);
      logger.info('SSO_LOGIN_SUCCESS', `Connexion SSO OIDC réussie pour ${user.email}`, {
        actorId: user.id,
        actorRole: user.role,
        ip: extractClientIp(req),
      });
      res.json({ success: true, user, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  // --------------------------------------------------------------------------
  // Clés API Scopées (Least Privilege, hachées SHA-256)
  // --------------------------------------------------------------------------
  app.get('/api/v1/auth/api-keys', requireDbAuthIfUsersExist, requireRole(['admin']), async (_req: Request, res: Response) => {
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      await ensureAllTables(db, p);
      const rows = await db.query(
        `SELECT k.id_key, k.name, k.key_prefix, k.id_user, k.role, k.scopes_json, k.last_used_at, k.expires_at, k.revoked_at, k.created_at, u.email as user_email
         FROM ${qId(db.engine, `${p}api_keys`)} k LEFT JOIN ${qId(db.engine, `${p}users`)} u ON u.id_user = k.id_user
         ORDER BY k.created_at DESC`
      );
      res.json({
        success: true,
        apiKeys: rows.map((r: any) => ({
          id: r.id_key,
          name: r.name,
          keyPrefix: r.key_prefix,
          userId: r.id_user,
          userEmail: r.user_email || '',
          role: r.role,
          scopes: (() => {
            try {
              return JSON.parse(String(r.scopes_json || '[]'));
            } catch {
              return [];
            }
          })(),
          lastUsedAt: r.last_used_at || null,
          expiresAt: r.expires_at || null,
          revokedAt: r.revoked_at || null,
          createdAt: r.created_at,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post(
    '/api/v1/auth/api-keys',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const body = stripPrototypePollution(req.body || {});
      const name = String(body.name || '').trim().slice(0, 120);
      const role = ['admin', 'technician', 'receptionist'].includes(String(body.role)) ? String(body.role) : 'technician';
      const allowedScopes = new Set([
        'tickets:read',
        'tickets:write',
        'clients:read',
        'clients:write',
        'inventory:read',
        'invoices:read',
        '*',
      ]);
      const scopes = Array.isArray(body.scopes)
        ? body.scopes.map((s: any) => String(s)).filter((s: string) => allowedScopes.has(s))
        : ['tickets:read'];
      const expiresInDays = Number(body.expiresInDays || 90);
      const expiresAt =
        Number.isFinite(expiresInDays) && expiresInDays > 0
          ? new Date(Date.now() + Math.min(expiresInDays, 3650) * 86400 * 1000).toISOString()
          : null;

      if (!name) {
        res.status(400).json({ success: false, message: 'Nom descriptif requis pour la clé API.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await ensureAllTables(db, p);

        const rawKey = `sk_savapp_${crypto.randomBytes(24).toString('base64url')}`;
        const keyPrefix = rawKey.slice(0, 16);
        const keyHash = hashSecretToken(rawKey);
        const idKey = `key_${crypto.randomBytes(8).toString('hex')}`;
        const nowIso = new Date().toISOString();

        await db.query(
          `INSERT INTO ${qId(db.engine, `${p}api_keys`)} (id_key, name, key_prefix, key_hash, id_user, role, scopes_json, last_used_at, expires_at, revoked_at, created_at)
           VALUES (${ph(db.engine, 1)}, ${ph(db.engine, 2)}, ${ph(db.engine, 3)}, ${ph(db.engine, 4)}, ${ph(db.engine, 5)}, ${ph(
            db.engine,
            6
          )}, ${ph(db.engine, 7)}, NULL, ${ph(db.engine, 8)}, NULL, ${ph(db.engine, 9)})`,
          [idKey, name, keyPrefix, keyHash, actor.sub, role, JSON.stringify(scopes), expiresAt, nowIso]
        );

        logger.security('SECURITY', 'API_KEY_CREATED', `Clé API '${name}' (${scopes.join(', ')}) créée par ${actor.email}`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        res.json({
          success: true,
          apiKey: { id: idKey, name, keyPrefix, role, scopes, expiresAt, createdAt: nowIso },
          rawSecretOnce: rawKey,
        });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  app.delete(
    '/api/v1/auth/api-keys/:id',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const idKey = String(req.params.id || '').trim();
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await db.query(
          `UPDATE ${qId(db.engine, `${p}api_keys`)} SET revoked_at = ${ph(db.engine, 1)} WHERE id_key = ${ph(db.engine, 2)}`,
          [new Date().toISOString(), idKey]
        );
        logger.security('SECURITY', 'API_KEY_REVOKED', `Clé API ${idKey} révoquée par ${actor.email}`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        res.json({ success: true, message: 'Clé API révoquée.' });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  // --------------------------------------------------------------------------
  // Gestion sécurisée des utilisateurs (RBAC strict + Mass Assignment Block)
  // --------------------------------------------------------------------------
  app.patch('/api/v1/auth/me', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor;
    const allowed = pickAllowedFields<Record<string, any>>(stripPrototypePollution(req.body || {}), [
      'firstName',
      'lastName',
      'name',
      'title',
      'phone',
      'password',
      'currentPassword',
    ]);

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const rows = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [actor.sub]
      );
      const existing = rows[0];
      if (!existing) {
        res.status(404).json({ success: false, message: 'Profil introuvable.' });
        return;
      }

      let nextPasswordHash: string | null = null;
      if (allowed.password) {
        if (!allowed.currentPassword || !(await verifyPassword(String(allowed.currentPassword), String(existing.password_hash || '')))) {
          res.status(401).json({ success: false, message: 'Mot de passe actuel incorrect.' });
          return;
        }
        const check = validatePasswordStrength(String(allowed.password));
        if (!check.valid) {
          res.status(400).json({ success: false, message: check.message });
          return;
        }
        nextPasswordHash = await hashPassword(String(allowed.password));
      }

      const nextFirstName =
        allowed.firstName !== undefined
          ? String(allowed.firstName).trim().slice(0, 64)
          : existing.first_name !== undefined && existing.first_name !== null
          ? String(existing.first_name).trim()
          : undefined;
      const nextLastName =
        allowed.lastName !== undefined
          ? String(allowed.lastName).trim().slice(0, 64)
          : existing.last_name !== undefined && existing.last_name !== null
          ? String(existing.last_name).trim()
          : undefined;
      const computedName =
        nextFirstName !== undefined || nextLastName !== undefined
          ? [nextFirstName || '', nextLastName || ''].filter(Boolean).join(' ').slice(0, 128) || existing.name
          : allowed.name
          ? String(allowed.name).slice(0, 128)
          : existing.name;

      await upsertUserRecord(db, p, {
        id: existing.id_user,
        firstName: nextFirstName,
        lastName: nextLastName,
        name: computedName,
        email: existing.email,
        passwordHash: nextPasswordHash,
        role: existing.role, // Never allow self-escalation of role
        title: allowed.title !== undefined ? String(allowed.title).slice(0, 128) : existing.title,
        phone: allowed.phone !== undefined ? String(allowed.phone).slice(0, 64) : existing.phone,
        hasPasskey: Boolean(existing.has_passkey),
        has2FA: Boolean(existing.has_totp_2fa),
        createdAt: existing.created_at || new Date().toISOString(),
      });

      const refreshed = await db.query(
        `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
        [actor.sub]
      );
      res.json({ success: true, user: mapUserRowPublic(refreshed[0]) });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) await db.end().catch(() => {});
    }
  });

  app.post(
    '/api/v1/auth/users',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const body = pickAllowedFields<Record<string, any>>(stripPrototypePollution(req.body || {}), [
        'id',
        'firstName',
        'lastName',
        'name',
        'email',
        'password',
        'role',
        'title',
        'phone',
      ]);
      const email = String(body.email || '').trim().toLowerCase();
      const rawName = String(body.name || '').trim();
      const rawParts = rawName.split(/\s+/).filter(Boolean);
      const firstName = String(body.firstName !== undefined ? body.firstName : rawParts[0] || '').trim().slice(0, 64);
      const lastName = String(
        body.lastName !== undefined ? body.lastName : rawParts.length > 1 ? rawParts.slice(1).join(' ') : ''
      )
        .trim()
        .slice(0, 64);
      const fullName = [firstName, lastName].filter(Boolean).join(' ').slice(0, 128);
      const role = ['admin', 'technician', 'receptionist'].includes(String(body.role)) ? String(body.role) : 'technician';
      if (!email || !firstName || !lastName || !body.password) {
        res.status(400).json({ success: false, message: 'Prénom, nom, email et mot de passe requis.' });
        return;
      }
      const pwdCheck = validatePasswordStrength(String(body.password));
      if (!pwdCheck.valid) {
        res.status(400).json({ success: false, message: pwdCheck.message });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const id = body.id ? String(body.id).slice(0, 64) : `usr_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
        const createdAt = new Date().toISOString();
        await upsertUserRecord(db, p, {
          id,
          firstName,
          lastName,
          name: fullName,
          email: email.slice(0, 128),
          passwordHash: await hashPassword(String(body.password)),
          role,
          title: body.title ? String(body.title).slice(0, 128) : null,
          phone: body.phone ? String(body.phone).slice(0, 64) : null,
          hasPasskey: false,
          has2FA: false,
          createdAt,
        });
        logger.security('SECURITY', 'USER_CREATED', `Compte créé par admin (${email}, rôle ${role})`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        const rows = await db.query(
          `SELECT * FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
          [id]
        );
        res.json({ success: true, user: mapUserRowPublic(rows[0]) });
      } catch (err: any) {
        res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );

  app.delete(
    '/api/v1/auth/users/:id',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor;
      const targetId = String(req.params.id || '').trim();
      if (!targetId || targetId === actor.sub) {
        res.status(400).json({ success: false, message: 'Impossible de supprimer votre propre compte actif.' });
        return;
      }
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await db.query(`DELETE FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_user = ${ph(db.engine, 1)}`, [targetId]).catch(() => {});
        await db.query(`DELETE FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)}`, [targetId]);
        logger.security('WARN', 'USER_DELETED', `Utilisateur ${targetId} supprimé par ${actor.email}`, {
          actorId: actor.sub,
          ip: extractClientIp(req),
        });
        res.json({ success: true });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
      } finally {
        if (db) await db.end().catch(() => {});
      }
    }
  );
}
