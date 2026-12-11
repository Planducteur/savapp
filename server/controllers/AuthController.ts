/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { Express, Request, Response } from 'express';
import { SESSION_SECRET, validatePrefix } from '../config/constants';
import {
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
  upsertConfigEntry,
  upsertUserRecord,
} from '../classes/DatabaseManager';
import {
  createRateLimiter,
  decryptDbField,
  encryptDbField,
  extractClientIp,
  hashPassword,
  isInstallLocked,
  issueAuthToken,
  issueCsrfToken,
  needsPasswordRehash,
  requireCsrfToken,
  resolveCsrfSubject,
  verifyAuthToken,
  verifyPassword,
  writeInstallLock,
} from '../classes/SecurityGuard';
import { logger } from '../classes/Logger';

const authRateLimiter = createRateLimiter({
  name: 'auth_login',
  windowMs: 5 * 60 * 1000,
  maxRequests: 10,
  blockDurationMs: 5 * 60 * 1000,
});

interface StoredPasskeyCred {
  credentialId: string;
  userId: string;
  publicKeySpkiBase64: string;
  rpId: string;
  createdAt: string;
}

const issuedPasskeyChallenges = new Map<string, number>();

function issuePasskeyChallenge(): { challenge: string; challengeToken: string } {
  const now = Date.now();
  for (const [key, exp] of issuedPasskeyChallenges.entries()) {
    if (exp < now) issuedPasskeyChallenges.delete(key);
  }
  const nonce = crypto.randomBytes(32).toString('base64url');
  const jti = crypto.randomBytes(12).toString('base64url');
  const exp = now + 2 * 60 * 1000;
  issuedPasskeyChallenges.set(jti, exp);
  const payload = Buffer.from(
    JSON.stringify({
      challenge: nonce,
      jti,
      exp,
    })
  ).toString('base64url');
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

export function registerAuthRoutes(app: Express) {
  app.get('/api/v1/auth/csrf', async (req: Request, res: Response) => {
    const subject = await resolveCsrfSubject(req, res);
    const csrfToken = issueCsrfToken(subject);
    res.json({ success: true, csrfToken });
  });

  app.post('/api/v1/auth/bootstrap', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, code: 'NO_DB', message: "Connectez-vous d'abord à une base de données." });
      return;
    }
    const authHeaderEarly = req.headers.authorization || '';
    const tokenEarly = authHeaderEarly.startsWith('Bearer ') ? authHeaderEarly.slice(7) : '';
    const callerEarly = tokenEarly ? await verifyAuthToken(tokenEarly) : null;
    if (isInstallLocked() && (!callerEarly || callerEarly.role !== 'admin')) {
      logger.security('SECURITY', 'INSTALL_LOCK_BLOCK', 'Tentative /auth/bootstrap bloquée par install.lock', {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({
        success: false,
        code: 'INSTALL_LOCKED',
        message: "L'installeur est verrouillé (/install/install.lock). Connectez-vous en administrateur pour gérer l'instance.",
      });
      return;
    }
    const { firstName, lastName, email, password, enablePasskey, shopInfo } = req.body || {};
    if (!email || !password || String(password).length < 6) {
      res.status(400).json({
        success: false,
        message: 'Email valide et mot de passe (6 caractères minimum) obligatoires.',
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
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const caller = token ? await verifyAuthToken(token) : null;
        if (!caller || caller.role !== 'admin') {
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

      const adminUser = {
        id: `usr_admin_${Date.now()}`,
        name: `${String(firstName || '').trim()} ${String(lastName || '').trim()}`.trim() || String(email),
        email: String(email).trim().toLowerCase(),
        role: 'admin' as const,
        title: 'Directeur & Administrateur',
        hasPasskey: Boolean(enablePasskey),
        has2FA: false,
        createdAt: new Date().toISOString(),
      };

      const passwordHash = await hashPassword(String(password));
      await upsertUserRecord(db, p, {
        id: adminUser.id,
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

      const token = await issueAuthToken(adminUser);
      const csrfToken = issueCsrfToken(`usr:${adminUser.id}`);
      persistDbConfigToEnvFile(currentDbConfig);
      writeInstallLock({
        dbEngine: currentDbConfig.engine,
        dbHost: currentDbConfig.host,
        dbPort: currentDbConfig.port,
        dbName: currentDbConfig.database,
        dbPrefix: currentDbConfig.prefix,
        lockedBy: adminUser.email,
      });
      logger.security('WARN', 'ADMIN_BOOTSTRAP', `Compte administrateur initial créé : ${adminUser.email}`, {
        actorId: adminUser.id,
        actorRole: 'admin',
        ip: extractClientIp(req),
        status: 'ok',
      });
      res.json({ success: true, user: adminUser, token, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post('/api/v1/auth/login', authRateLimiter, requireCsrfToken, async (req: Request, res: Response) => {
    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      res.status(400).json({
        success: false,
        code: 'NO_DB',
        message: 'Aucune base de données connectée sur le serveur.',
      });
      return;
    }

    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ success: false, message: 'Email et mot de passe requis.' });
      return;
    }

    const ip = extractClientIp(req);
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const sql = `SELECT id_user, name, email, password_hash, role, title, phone, has_passkey, has_totp_2fa FROM ${qId(db.engine, `${p}users`)} WHERE LOWER(email) = LOWER(${ph(db.engine, 1)}) LIMIT 1`;
      const rows = await db.query(sql, [String(email).trim()]);
      const row = rows[0];
      if (!row || !row.password_hash || !(await verifyPassword(String(password), row.password_hash))) {
        logger.security('WARN', 'LOGIN_FAILED', `Échec d'authentification pour ${String(email).trim()}`, {
          ip,
          status: 'blocked',
        });
        res.status(401).json({ success: false, message: 'Email ou mot de passe incorrect.' });
        return;
      }

      // Transparent migration of legacy scrypt hashes to Argon2id on login
      if (needsPasswordRehash(row.password_hash)) {
        try {
          const argonHash = await hashPassword(String(password));
          await db.query(
            `UPDATE ${qId(db.engine, `${p}users`)} SET ${qId(db.engine, 'password_hash')} = ${ph(db.engine, 1)} WHERE ${qId(db.engine, 'id_user')} = ${ph(db.engine, 2)}`,
            [argonHash, row.id_user]
          );
        } catch {
          // non-fatal migration
        }
      }

      const user = {
        id: row.id_user,
        name: row.name,
        email: row.email,
        role: row.role,
        title: row.title || '',
        phone: row.phone || '',
        hasPasskey: Boolean(row.has_passkey),
        has2FA: Boolean(row.has_totp_2fa),
      };
      const token = await issueAuthToken(user);
      const csrfToken = issueCsrfToken(`usr:${user.id}`);
      logger.info('LOGIN_SUCCESS', `Connexion SQL réussie pour ${user.email} (${user.role})`, {
        actorId: user.id,
        actorRole: user.role,
        ip,
      });
      res.json({ success: true, user, token, csrfToken });
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.get('/api/v1/auth/session', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const session = await verifyAuthToken(token);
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
        const userRows = await db.query(
          `SELECT id_user, name, email, role, title, phone, has_passkey, has_totp_2fa FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
          [String(session.sub)]
        );
        const row = userRows[0];
        if (row) {
          dbUser = {
            id: row.id_user,
            name: row.name,
            email: row.email,
            role: row.role,
            title: row.title || '',
            phone: row.phone || '',
            hasPasskey: Boolean(row.has_passkey),
            has2FA: Boolean(row.has_totp_2fa),
          };
        }
      }

      res.json({
        authenticated: Boolean(dbUser),
        authRequired: true,
        dbConnected: true,
        hasUsers: true,
        user: dbUser,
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
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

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
        const filtered = creds.filter((c) => c.credentialId !== String(credentialId));
        filtered.push({
          credentialId: String(credentialId),
          userId: String(sessionUser?.sub || req.body?.userId || ''),
          publicKeySpkiBase64: String(publicKeySpkiBase64),
          rpId: String(rpId || req.hostname || 'localhost'),
          createdAt: new Date().toISOString(),
        });
        await upsertConfigEntry(db, p, 'SAV_PASSKEY_CREDS_JSON', encryptDbField(JSON.stringify(filtered)));
        const registeredUserId = String(sessionUser?.sub || req.body?.userId || '');
        if (!registeredUserId) {
          res.status(401).json({ success: false, message: 'Session utilisateur requise pour enregistrer une Passkey.' });
          return;
        }
        const passkeyFlag = db.engine === 'postgresql' ? 'TRUE' : '1';
        await db.query(
          `UPDATE ${qId(db.engine, `${p}users`)} SET has_passkey = ${passkeyFlag} WHERE id_user = ${ph(db.engine, 1)}`,
          [registeredUserId]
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
        if (db) {
          try {
            await db.end();
          } catch {
            // ignore
          }
        }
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
        logger.security('WARN', 'PASSKEY_UNKNOWN_CRED', 'Tentative Passkey avec identifiant inconnu', {
          ip,
          status: 'blocked',
        });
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

      // Verify user present flag (bit 0) and RP ID hash
      if (authDataBuf.length < 37 || (authDataBuf[32] & 0x01) === 0) {
        res.status(401).json({ success: false, message: 'Validation matérielle FIDO2 incomplète.' });
        return;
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
        `SELECT id_user, name, email, role, title, phone, has_passkey, has_totp_2fa FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} AND ${trueCond} LIMIT 1`,
        [cred.userId]
      );
      const row = rows[0];
      if (!row) {
        res.status(401).json({ success: false, message: 'Compte utilisateur associé introuvable ou Passkey désactivée.' });
        return;
      }

      const user = {
        id: row.id_user,
        name: row.name,
        email: row.email,
        role: row.role,
        title: row.title || '',
        phone: row.phone || '',
        hasPasskey: Boolean(row.has_passkey),
        has2FA: Boolean(row.has_totp_2fa),
      };
      const token = await issueAuthToken(user);
      const csrfToken = issueCsrfToken(`usr:${user.id}`);
      logger.info('PASSKEY_LOGIN_SUCCESS', `Connexion FIDO2 cryptographique réussie pour ${user.email}`, {
        actorId: user.id,
        actorRole: user.role,
        ip,
      });
      res.json({ success: true, user, token, csrfToken });
    } catch (err: any) {
      res.status(401).json({ success: false, message: err?.message || 'Erreur de validation FIDO2.' });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });
}
