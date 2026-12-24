/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import net from 'net';
import path from 'path';
import zlib from 'zlib';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { SignJWT, jwtVerify, importPKCS8, importSPKI, decodeProtectedHeader } from 'jose';
import { Request, Response, NextFunction } from 'express';
import {
  ENV_FILE_PATH,
  INSTALL_DIR,
  INSTALL_LOCK_PATH,
  ROOT_DIR,
  SecretsKeyring,
  KeyVersion,
  loadOrInitSecretsKeyring,
  saveSecretsKeyring,
  generateEd25519PairKeyVersion,
  generateSymmetricKeyVersion,
  SESSION_SECRET_IS_EPHEMERAL,
  SESSION_SECRET_SOURCE,
  ED25519_KEY_SOURCE,
  writeProtectedFile,
} from '../config/constants';
import {
  buildCspHeader,
  COMMON_SECURITY_HEADERS,
  CORS_ALLOW_HEADERS,
  CORS_ALLOW_METHODS,
  DEFAULT_ACCESS_TTL_MIN,
  MAX_ACCESS_TTL_MIN,
  MIN_ACCESS_TTL_MIN,
} from '../config/securityPolicy';
import { logger } from './Logger';

export interface SessionPayload {
  sub: string;
  email: string;
  role: string;
  sid?: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

// ============================================================================
// 0. Trousseau de Secrets Versionné & Rotation à Chaud (Zero-Downtime Grace)
// ============================================================================

let activeKeyring: SecretsKeyring = loadOrInitSecretsKeyring();
type JoseCryptoKey = Awaited<ReturnType<typeof importPKCS8>>;
const joseKeyCache = new Map<string, JoseCryptoKey>();

export type SecretRotationTarget = 'jwt' | 'session' | 'webhook' | 'db_kek';

function getMaxPreviousVersions(): number {
  return 4;
}

export function getAccessTokenTtlSeconds(): number {
  const mins = Number(process.env.SAVIO_ACCESS_TTL_MIN || DEFAULT_ACCESS_TTL_MIN);
  const clamped = Number.isFinite(mins)
    ? Math.min(Math.max(mins, MIN_ACCESS_TTL_MIN), MAX_ACCESS_TTL_MIN)
    : DEFAULT_ACCESS_TTL_MIN;
  return clamped * 60;
}

export function getRefreshTokenTtlDays(): number {
  const days = Number(process.env.SAVIO_REFRESH_TTL_DAYS || 30);
  return Number.isFinite(days) ? Math.min(Math.max(days, 1), 365) : 30;
}

function getAllSessionSecrets(): string[] {
  const list = [activeKeyring.session.current.secret, ...activeKeyring.session.previous.map((k) => k.secret)].filter(
    (s): s is string => Boolean(s && s.length >= 16)
  );
  return list.length > 0 ? list : [crypto.randomBytes(32).toString('hex')];
}

function getAllWebhookSecrets(): string[] {
  const list = [activeKeyring.webhook.current.secret, ...activeKeyring.webhook.previous.map((k) => k.secret)].filter(
    (s): s is string => Boolean(s && s.length >= 16)
  );
  return list.length > 0 ? list : [crypto.randomBytes(48).toString('hex')];
}

function deriveDbKeyFromSecret(secret: string): Buffer {
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), 'savio-db-aes256gcm-salt', 'savio-pii-and-secrets-v1', 32)
  );
}

const DEFAULT_KEY_ROTATION_DAYS = 90;

export function getKeyRotationMaxAgeDays(): number {
  const raw = Number(process.env.SAVIO_KEY_ROTATION_DAYS || DEFAULT_KEY_ROTATION_DAYS);
  return Number.isFinite(raw) ? Math.min(Math.max(Math.round(raw), 7), 365) : DEFAULT_KEY_ROTATION_DAYS;
}

function getKeyAgeDays(createdAt?: string): number {
  const ts = Date.parse(String(createdAt || ''));
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, (Date.now() - ts) / (24 * 60 * 60 * 1000));
}

export function getKeyringPublicStatus() {
  const maxAgeDays = getKeyRotationMaxAgeDays();
  const jwtAgeDays = getKeyAgeDays(activeKeyring.jwt.current.createdAt);
  const sessionAgeDays = getKeyAgeDays(activeKeyring.session.current.createdAt);
  const webhookAgeDays = getKeyAgeDays(activeKeyring.webhook.current.createdAt);
  const dbKekAgeDays = getKeyAgeDays(activeKeyring.dbKek.current.createdAt);
  return {
    version: activeKeyring.version,
    updatedAt: activeKeyring.updatedAt,
    lastRotatedAt: activeKeyring.lastRotatedAt,
    rotationCount: activeKeyring.rotationCount,
    maxAgeDays,
    autoRotationDue:
      jwtAgeDays >= maxAgeDays ||
      sessionAgeDays >= maxAgeDays ||
      webhookAgeDays >= maxAgeDays ||
      dbKekAgeDays >= maxAgeDays,
    jwt: {
      currentKid: activeKeyring.jwt.current.kid,
      createdAt: activeKeyring.jwt.current.createdAt,
      ageDays: Math.floor(jwtAgeDays),
      source: activeKeyring.jwt.current.source,
      previousKeysCount: activeKeyring.jwt.previous.length,
    },
    session: {
      currentKid: activeKeyring.session.current.kid,
      createdAt: activeKeyring.session.current.createdAt,
      ageDays: Math.floor(sessionAgeDays),
      source: activeKeyring.session.current.source,
      previousKeysCount: activeKeyring.session.previous.length,
    },
    webhook: {
      currentKid: activeKeyring.webhook.current.kid,
      createdAt: activeKeyring.webhook.current.createdAt,
      ageDays: Math.floor(webhookAgeDays),
      source: activeKeyring.webhook.current.source,
      previousKeysCount: activeKeyring.webhook.previous.length,
    },
    dbKek: {
      currentKid: activeKeyring.dbKek.current.kid,
      createdAt: activeKeyring.dbKek.current.createdAt,
      ageDays: Math.floor(dbKekAgeDays),
      source: activeKeyring.dbKek.current.source,
      previousKeysCount: activeKeyring.dbKek.previous.length,
    },
  };
}

export function rotateApplicationSecrets(
  targets: SecretRotationTarget[] | 'all' = 'all',
  opts?: { revokeImmediately?: boolean }
): {
  rotated: SecretRotationTarget[];
  revokedPreviousKeys: boolean;
  status: ReturnType<typeof getKeyringPublicStatus>;
} {
  const requested: SecretRotationTarget[] =
    targets === 'all' ? ['jwt', 'session', 'webhook', 'db_kek'] : Array.from(new Set(targets));
  const revokeImmediately = Boolean(opts?.revokeImmediately);
  const maxPrev = getMaxPreviousVersions();
  const rotated: SecretRotationTarget[] = [];

  if (requested.includes('jwt')) {
    const old = activeKeyring.jwt.current;
    activeKeyring.jwt.previous = revokeImmediately ? [] : [old, ...activeKeyring.jwt.previous].slice(0, maxPrev);
    activeKeyring.jwt.current = generateEd25519PairKeyVersion();
    joseKeyCache.clear();
    rotated.push('jwt');
  }

  if (requested.includes('session')) {
    const old = activeKeyring.session.current;
    activeKeyring.session.previous = revokeImmediately ? [] : [old, ...activeKeyring.session.previous].slice(0, maxPrev);
    activeKeyring.session.current = generateSymmetricKeyVersion('sess', 32);
    rotated.push('session');
  }

  if (requested.includes('webhook')) {
    const old = activeKeyring.webhook.current;
    activeKeyring.webhook.previous = revokeImmediately ? [] : [old, ...activeKeyring.webhook.previous].slice(0, maxPrev);
    activeKeyring.webhook.current = generateSymmetricKeyVersion('wh', 48);
    rotated.push('webhook');
  }

  if (requested.includes('db_kek')) {
    const old = activeKeyring.dbKek.current;
    activeKeyring.dbKek.previous = [old, ...activeKeyring.dbKek.previous].slice(0, maxPrev);
    // Keep previous DB KEKs so already-encrypted DB records stay decryptable during re-encryption
    activeKeyring.dbKek.current = generateSymmetricKeyVersion('kek', 32);
    rotated.push('db_kek');
  }

  if (rotated.length > 0) {
    activeKeyring.lastRotatedAt = new Date().toISOString();
    activeKeyring.rotationCount = Number(activeKeyring.rotationCount || 0) + 1;
    saveSecretsKeyring(activeKeyring);
    logger.security(
      'SECURITY',
      revokeImmediately ? 'SECRETS_REVOKED_AND_ROTATED' : 'SECRETS_ROTATED',
      revokeImmediately
        ? `Révocation immédiate et rotation cryptographique effectuées (${rotated.join(', ')})`
        : `Rotation cryptographique effectuée (${rotated.join(', ')})`,
      { status: 'ok' }
    );
  }

  return { rotated, revokedPreviousKeys: revokeImmediately, status: getKeyringPublicStatus() };
}

export function ensureKeyringAutoRotation(): SecretRotationTarget[] {
  const maxAgeDays = getKeyRotationMaxAgeDays();
  const due: SecretRotationTarget[] = [];
  if (getKeyAgeDays(activeKeyring.jwt.current.createdAt) >= maxAgeDays) due.push('jwt');
  if (getKeyAgeDays(activeKeyring.session.current.createdAt) >= maxAgeDays) due.push('session');
  if (getKeyAgeDays(activeKeyring.webhook.current.createdAt) >= maxAgeDays) due.push('webhook');
  if (getKeyAgeDays(activeKeyring.dbKek.current.createdAt) >= maxAgeDays) due.push('db_kek');

  if (due.length === 0) return [];
  const res = rotateApplicationSecrets(due, { revokeImmediately: false });
  logger.security(
    'SECURITY',
    'SECRETS_AUTO_ROTATED_90D',
    `Rotation automatique (>= ${maxAgeDays} jours) appliquée pour : ${res.rotated.join(', ')}`,
    { status: 'ok' }
  );
  return res.rotated;
}

// ============================================================================
// 1. Mots de passe : Argon2id (@node-rs/argon2) avec rétrocompatibilité scrypt
// ============================================================================

export function validatePasswordStrength(password: string): { valid: boolean; message?: string } {
  const pwd = String(password || '');
  if (pwd.length < 13) {
    return {
      valid: false,
      message:
        'Le mot de passe doit contenir au moins 13 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.',
    };
  }
  if (!/[a-z]/.test(pwd) || !/[A-Z]/.test(pwd) || !/[0-9]/.test(pwd) || !/[^a-zA-Z0-9\s]/.test(pwd)) {
    return {
      valid: false,
      message:
        'Le mot de passe doit contenir au moins une majuscule, une minuscule, un chiffre et un caractère spécial.',
    };
  }
  return { valid: true };
}

export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(String(password), {
    algorithm: 2, // Argon2id
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('$argon2')) {
    try {
      return await argon2Verify(storedHash, String(password));
    } catch {
      return false;
    }
  }
  if (!storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

export function needsPasswordRehash(storedHash: string): boolean {
  return Boolean(storedHash) && !storedHash.startsWith('$argon2id$');
}

// ============================================================================
// 2. Sessions / Tokens API : Ed25519 (EdDSA via jose) + Refresh Tokens & Révocation
// ============================================================================

const revokedSessionIds = new Map<string, number>();
const REVOKED_SESSIONS_FILE = path.join(path.dirname(ENV_FILE_PATH), 'revoked-sessions.json');

function loadRevokedSessionsFromDisk(): void {
  try {
    if (!fs.existsSync(REVOKED_SESSIONS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(REVOKED_SESSIONS_FILE, 'utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (raw && typeof raw === 'object') {
      for (const [sid, exp] of Object.entries(raw as Record<string, unknown>)) {
        const n = Number(exp);
        if (sid && Number.isFinite(n) && n > now) revokedSessionIds.set(sid, n);
      }
    }
  } catch {
    // ignore corrupted revocation store
  }
}

function persistRevokedSessionsToDisk(): void {
  try {
    const now = Math.floor(Date.now() / 1000);
    const out: Record<string, number> = {};
    for (const [sid, exp] of revokedSessionIds.entries()) {
      if (exp > now) out[sid] = exp;
    }
    writeProtectedFile(REVOKED_SESSIONS_FILE, JSON.stringify(out), 0o600);
  } catch {
    // ignore persistence errors (memory still enforced)
  }
}

loadRevokedSessionsFromDisk();

export function revokeSessionIdInMemory(sid: string, expUnixSec?: number): void {
  if (!sid) return;
  const fallbackExp = Math.floor(Date.now() / 1000) + 24 * 3600;
  revokedSessionIds.set(sid, expUnixSec && expUnixSec > 0 ? expUnixSec : fallbackExp);
  if (revokedSessionIds.size > 5000) {
    const now = Math.floor(Date.now() / 1000);
    for (const [k, exp] of revokedSessionIds.entries()) {
      if (exp <= now) revokedSessionIds.delete(k);
    }
  }
  persistRevokedSessionsToDisk();
}

export function isSessionIdRevokedInMemory(sid?: string): boolean {
  if (!sid) return false;
  const exp = revokedSessionIds.get(sid);
  if (!exp) return false;
  if (exp <= Math.floor(Date.now() / 1000)) {
    revokedSessionIds.delete(sid);
    persistRevokedSessionsToDisk();
    return false;
  }
  return true;
}

async function getEd25519PrivateKeyForVersion(ver: KeyVersion): Promise<JoseCryptoKey> {
  const cacheKey = `priv:${ver.kid}`;
  const cached = joseKeyCache.get(cacheKey);
  if (cached) return cached;
  const key = await importPKCS8(ver.privateKeyPem || '', 'EdDSA');
  joseKeyCache.set(cacheKey, key);
  return key;
}

async function getEd25519PublicKeyForVersion(ver: KeyVersion): Promise<JoseCryptoKey> {
  const cacheKey = `pub:${ver.kid}`;
  const cached = joseKeyCache.get(cacheKey);
  if (cached) return cached;
  const key = await importSPKI(ver.publicKeyPem || '', 'EdDSA');
  joseKeyCache.set(cacheKey, key);
  return key;
}

export async function issueAuthToken(user: {
  id: string;
  email: string;
  role: string;
  sid?: string;
}): Promise<string> {
  const current = activeKeyring.jwt.current;
  const privateKey = await getEd25519PrivateKeyForVersion(current);
  const ttlSec = getAccessTokenTtlSeconds();
  return new SignJWT({
    sub: user.id,
    email: user.email,
    role: user.role,
    ...(user.sid ? { sid: user.sid } : {}),
  })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT', kid: current.kid })
    .setJti(crypto.randomBytes(12).toString('hex'))
    .setIssuedAt()
    .setExpirationTime(`${ttlSec}s`)
    .sign(privateKey);
}

export async function verifyAuthToken(token: string): Promise<SessionPayload | null> {
  try {
    if (!token || token.split('.').length !== 3) return null;
    const header = decodeProtectedHeader(token);
    const allVersions = [activeKeyring.jwt.current, ...activeKeyring.jwt.previous];
    const orderedVersions = header.kid
      ? [
          ...allVersions.filter((v) => v.kid === header.kid),
          ...allVersions.filter((v) => v.kid !== header.kid),
        ]
      : allVersions;

    for (const ver of orderedVersions) {
      if (!ver.publicKeyPem) continue;
      try {
        const publicKey = await getEd25519PublicKeyForVersion(ver);
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: ['EdDSA'],
        });
        if (!payload.sub || !payload.email || !payload.role) return null;
        const sid = payload.sid ? String(payload.sid) : undefined;
        const jti = payload.jti ? String(payload.jti) : undefined;

        // Check in-memory session revocation (fast path)
        if (sid && isSessionIdRevokedInMemory(sid)) return null;

        return {
          sub: String(payload.sub),
          email: String(payload.email),
          role: String(payload.role),
          sid,
          jti,
          iat: typeof payload.iat === 'number' ? payload.iat : undefined,
          exp: typeof payload.exp === 'number' ? payload.exp : undefined,
        };
      } catch {
        // Try next key in keyring (grace period during rotation)
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function generateRefreshToken(sid: string): string {
  return `savio_rt_${sid}.${crypto.randomBytes(36).toString('base64url')}`;
}

export function parseRefreshTokenSid(rawToken: string): string | null {
  const s = String(rawToken || '').trim();
  if (!s.startsWith('savio_rt_')) return null;
  const dotIdx = s.indexOf('.');
  if (dotIdx <= 'savio_rt_'.length) return null;
  const sid = s.slice('savio_rt_'.length, dotIdx);
  return /^[a-zA-Z0-9_-]{8,64}$/.test(sid) ? sid : null;
}

export function hashSecretToken(token: string): string {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex');
}

export function generateTrackingToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashTrackingToken(token: string): string {
  return hashSecretToken(`savio-track-v1:${String(token).trim()}`);
}

export function isTrustProxyEnabled(req: Request): boolean {
  return Boolean(req.app?.get?.('trust proxy'));
}

export function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  if (!isTrustProxyEnabled(req)) return false;
  if (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') return true;
  const appUrl = (process.env.APP_URL || '').trim().toLowerCase();
  return appUrl.startsWith('https://') && req.headers['x-forwarded-host'] !== undefined;
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isAiStudioPreviewHost(): boolean {
  const appUrl = (process.env.APP_URL || '').trim().toLowerCase();
  return /^https:\/\/ais-(dev|pre)-/.test(appUrl);
}

export function isCrossSiteCookiesAllowed(isHttps: boolean, req?: Request): boolean {
  if (!isHttps) return false;
  if (process.env.SAVIO_STRICT_FRAME_SELF === 'true') return false;
  if (process.env.SAVIO_CROSS_SITE_COOKIES === 'true') return true;
  if (process.env.SAVIO_CROSS_SITE_COOKIES === 'false') return false;
  if (isAiStudioPreviewHost()) return true;
  if (req) {
    const fwdHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
    if (/^ais-(dev|pre)-/.test(fwdHost) || fwdHost.includes('.run.app')) return true;
  }
  return false;
}

export function getFrameAncestorsPolicy(): { strictSelf: boolean; directive: string } {
  if (process.env.SAVIO_STRICT_FRAME_SELF === 'true') {
    return { strictSelf: true, directive: "frame-ancestors 'self'" };
  }
  const rawAllowlist = (process.env.SAVIO_FRAME_ANCESTORS || '').trim();
  if (rawAllowlist) {
    const origins = rawAllowlist
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => s === "'self'" || /^https:\/\/[a-z0-9.*-]+(?::\d+)?$/i.test(s));
    if (origins.length > 0) {
      const normalized = origins.includes("'self'") ? origins : ["'self'", ...origins];
      const strictSelf = normalized.length === 1 && normalized[0] === "'self'";
      return { strictSelf, directive: `frame-ancestors ${normalized.join(' ')}` };
    }
  }
  if (isAiStudioPreviewHost()) {
    return {
      strictSelf: false,
      directive:
        "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com",
    };
  }
  return { strictSelf: true, directive: "frame-ancestors 'self'" };
}

export function setAuthCookies(
  req: Request,
  res: Response,
  opts: { accessToken: string; refreshToken?: string; accessTtlSec?: number; refreshTtlSec?: number }
): void {
  const isHttps = isRequestHttps(req);
  const accessTtlMs = (opts.accessTtlSec ?? getAccessTokenTtlSeconds()) * 1000;
  const refreshTtlMs = (opts.refreshTtlSec ?? getRefreshTokenTtlDays() * 86400) * 1000;

  const crossSite = isCrossSiteCookiesAllowed(isHttps, req);
  res.cookie('savio_access', opts.accessToken, {
    httpOnly: true,
    secure: isHttps,
    sameSite: crossSite ? 'none' : 'lax',
    ...(crossSite ? { partitioned: true } : {}),
    path: '/',
    maxAge: accessTtlMs,
  } as any);

  if (opts.refreshToken) {
    res.cookie('savio_refresh', opts.refreshToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: crossSite ? 'none' : 'lax',
      ...(crossSite ? { partitioned: true } : {}),
      path: '/',
      maxAge: refreshTtlMs,
    } as any);
  }
}

export function clearAuthCookies(req: Request, res: Response): void {
  const isHttps = isRequestHttps(req);
  const crossSite = isCrossSiteCookiesAllowed(isHttps, req);
  const baseOpts = {
    httpOnly: true,
    secure: isHttps,
    sameSite: crossSite ? 'none' : 'lax',
    ...(crossSite ? { partitioned: true } : {}),
  } as any;
  res.clearCookie('savio_access', { ...baseOpts, path: '/' });
  res.clearCookie('savio_access', { ...baseOpts, path: '/api' });
  res.clearCookie('savio_refresh', { ...baseOpts, path: '/' });
  res.clearCookie('savio_refresh', { ...baseOpts, path: '/api/v1/auth' });
  res.clearCookie('savio_csrf_sid', { ...baseOpts, path: '/' });
}

export function extractAccessTokenFromRequest(req: Request): string | null {
  const authHeader = String(req.headers.authorization || '');
  if (authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  return cookies.savio_access ? String(cookies.savio_access).trim() : null;
}

export function extractRefreshTokenFromRequest(req: Request, bodyToken?: unknown): string | null {
  const cookies = parseCookies(req);
  if (cookies.savio_refresh && String(cookies.savio_refresh).trim()) {
    return String(cookies.savio_refresh).trim();
  }
  if (typeof bodyToken === 'string' && bodyToken.trim()) {
    return bodyToken.trim();
  }
  return null;
}

// ============================================================================
// 3. Chiffrement authentifié base de données : AES-256-GCM (HKDF-SHA256 + Rotation)
// ============================================================================

export const DB_FIELD_ENC_PREFIX = 'enc:aes256gcm:';
export const DB_FIELD_ENC_V2_PREFIX = 'enc:v2:';

export function encryptSecret(plaintext: string): string {
  const current = activeKeyring.dbKek.current;
  const key = deriveDbKeyFromSecret(current.secret || '');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${DB_FIELD_ENC_V2_PREFIX}${current.kid}:aes256gcm:${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(encoded: string): string | null {
  const raw = String(encoded || '');
  if (!raw) return null;

  // Format v2: enc:v2:<kid>:aes256gcm:<iv>.<tag>.<data>
  if (raw.startsWith(DB_FIELD_ENC_V2_PREFIX)) {
    const rest = raw.slice(DB_FIELD_ENC_V2_PREFIX.length);
    const marker = ':aes256gcm:';
    const markerIdx = rest.indexOf(marker);
    if (markerIdx <= 0) return null;
    const kid = rest.slice(0, markerIdx);
    const parts = rest.slice(markerIdx + marker.length).split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;

    const allKeks = [activeKeyring.dbKek.current, ...activeKeyring.dbKek.previous];
    const orderedKeks = [...allKeks.filter((k) => k.kid === kid), ...allKeks.filter((k) => k.kid !== kid)];
    for (const kek of orderedKeks) {
      if (!kek.secret) continue;
      try {
        const key = deriveDbKeyFromSecret(kek.secret);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
        decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
        const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
        return decrypted.toString('utf8');
      } catch {
        // try next key
      }
    }
    return null;
  }

  // Format v1 / legacy
  const isPrefixed = raw.startsWith(DB_FIELD_ENC_PREFIX);
  const body = isPrefixed ? raw.slice(DB_FIELD_ENC_PREFIX.length) : raw;
  const parts = body.split('.');
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;

  const candidateSecrets = Array.from(
    new Set([
      activeKeyring.dbKek.current.secret,
      ...activeKeyring.dbKek.previous.map((k) => k.secret),
      ...getAllSessionSecrets(),
    ])
  ).filter((s): s is string => Boolean(s));

  for (const secret of candidateSecrets) {
    try {
      const key = isPrefixed
        ? deriveDbKeyFromSecret(secret)
        : crypto.createHash('sha256').update(secret).digest();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
      const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      // try next key
    }
  }
  return null;
}

export function isEncryptedDbValue(value: string): boolean {
  return value.startsWith(DB_FIELD_ENC_V2_PREFIX) || value.startsWith(DB_FIELD_ENC_PREFIX);
}

export function encryptDbField(value: string | null | undefined): string {
  const s = String(value ?? '');
  if (!s) return '';
  if (isEncryptedDbValue(s)) return s;
  return encryptSecret(s);
}

export function decryptDbField(value: string | null | undefined): string {
  const s = String(value ?? '');
  if (!s) return '';
  if (!isEncryptedDbValue(s)) return s;
  const decrypted = decryptSecret(s);
  return decrypted !== null ? decrypted : s;
}

export function isEncryptedWithCurrentDbKek(value: string | null | undefined): boolean {
  const s = String(value ?? '');
  if (!s) return true;
  const expectedPrefix = `${DB_FIELD_ENC_V2_PREFIX}${activeKeyring.dbKek.current.kid}:aes256gcm:`;
  return s.startsWith(expectedPrefix);
}

export function reencryptDbField(
  value: string | null | undefined,
  opts?: { encryptPlaintext?: boolean }
): { value: string; changed: boolean; failed: boolean } {
  const s = String(value ?? '');
  if (!s) return { value: '', changed: false, failed: false };
  if (isEncryptedDbValue(s)) {
    if (isEncryptedWithCurrentDbKek(s)) {
      return { value: s, changed: false, failed: false };
    }
    const decrypted = decryptSecret(s);
    if (decrypted === null) {
      // Unknown old key: preserve original ciphertext untouched
      return { value: s, changed: false, failed: true };
    }
    return { value: encryptSecret(decrypted), changed: true, failed: false };
  }
  if (opts?.encryptPlaintext) {
    return { value: encryptSecret(s), changed: true, failed: false };
  }
  return { value: s, changed: false, failed: false };
}

export function getCurrentDbKekKid(): string {
  return activeKeyring.dbKek.current.kid;
}

// ============================================================================
// 4. Double Authentification (2FA TOTP RFC 6238) + Codes de secours
// ============================================================================

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function base32Decode(str: string): Buffer {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(opts: { secretBase32: string; email: string; issuer?: string }): string {
  const issuer = encodeURIComponent(opts.issuer || 'SAV.IO Atelier');
  const account = encodeURIComponent(opts.email);
  return `otpauth://totp/${issuer}:${account}?secret=${opts.secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

function computeTotpAtStep(secretBuf: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  counter.writeUInt32BE(step >>> 0, 4);
  const hmac = crypto.createHmac('sha1', secretBuf).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(opts: {
  secretBase32: string;
  code: string;
  window?: number;
  lastAcceptedStep?: number;
}): { valid: boolean; step?: number } {
  const cleanCode = String(opts.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) return { valid: false };
  const secretBuf = base32Decode(opts.secretBase32);
  if (secretBuf.length < 10) return { valid: false };
  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const win = opts.window ?? 1;
  const minAllowed = Number.isFinite(opts.lastAcceptedStep) ? Number(opts.lastAcceptedStep) + 1 : 0;

  for (let delta = -win; delta <= win; delta++) {
    const step = currentStep + delta;
    if (step < minAllowed) continue;
    const expected = computeTotpAtStep(secretBuf, step);
    const a = Buffer.from(cleanCode, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { valid: true, step };
    }
  }
  return { valid: false };
}

export function generateBackupCodes(count = 8): { plainCodes: string[]; hashedCodes: string[] } {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < count; i++) {
    const raw = Array.from(crypto.randomBytes(8))
      .map((b) => chars[b % chars.length])
      .join('');
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plainCodes.push(formatted);
    hashedCodes.push(hashSecretToken(formatted.replace(/-/g, '').toUpperCase()));
  }
  return { plainCodes, hashedCodes };
}

export function verifyBackupCode(code: string, hashedCodes: string[]): { valid: boolean; remainingHashes: string[] } {
  const normalized = String(code || '').replace(/[\s-]/g, '').toUpperCase();
  if (normalized.length < 8) return { valid: false, remainingHashes: hashedCodes };
  const h = hashSecretToken(normalized);
  const idx = hashedCodes.findIndex((stored) => {
    const a = Buffer.from(stored, 'utf8');
    const b = Buffer.from(h, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (idx === -1) return { valid: false, remainingHashes: hashedCodes };
  const remainingHashes = hashedCodes.filter((_, i) => i !== idx);
  return { valid: true, remainingHashes };
}

export function issueTwoFactorChallengeToken(payload: { userId: string; method: string }): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  const data = Buffer.from(
    JSON.stringify({ userId: payload.userId, method: payload.method, exp, n: crypto.randomBytes(8).toString('hex') }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAllSessionSecrets()[0])
    .update(`tfa:${data}`, 'utf8')
    .digest('base64url');
  return `tfa.${data}.${sig}`;
}

export function verifyTwoFactorChallengeToken(token: string): { userId: string; method: string } | null {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3 || parts[0] !== 'tfa') return null;
    const [, data, sig] = parts;
    const valid = getAllSessionSecrets().some((secret) => {
      const expected = crypto.createHmac('sha256', secret).update(`tfa:${data}`, 'utf8').digest('base64url');
      const a = Buffer.from(sig, 'utf8');
      const b = Buffer.from(expected, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (!valid) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.exp || Math.floor(Date.now() / 1000) > Number(parsed.exp)) {
      return null;
    }
    return { userId: String(parsed.userId), method: String(parsed.method || 'password') };
  } catch {
    return null;
  }
}

// ============================================================================
// 5. Webhooks / Paiements : HMAC-SHA512 + Anti-Rejeu (Horodatage <= 5 min + Nonce)
// ============================================================================

export const WEBHOOK_MAX_AGE_SEC = 300;
const seenWebhookNonces = new Map<string, number>();
let replayBlockedCount = 0;

function cleanupExpiredWebhookNonces(nowSec: number): void {
  if (seenWebhookNonces.size < 250) return;
  for (const [k, expSec] of seenWebhookNonces.entries()) {
    if (expSec <= nowSec) seenWebhookNonces.delete(k);
  }
}

export function signWebhookHmacSha512(
  rawBody: string,
  secret: string = getAllWebhookSecrets()[0],
  timestampSec: number = Math.floor(Date.now() / 1000),
  nonce: string = crypto.randomBytes(16).toString('hex')
): { timestamp: number; nonce: string; signature: string } {
  const message = `${timestampSec}.${nonce}.${rawBody}`;
  const digest = crypto.createHmac('sha512', secret).update(message, 'utf8').digest('hex');
  return {
    timestamp: timestampSec,
    nonce,
    signature: `sha512=${digest}`,
  };
}

export interface WebhookVerifyResult {
  valid: boolean;
  code?: 'TIMESTAMP_MISSING' | 'REPLAY_TIMESTAMP_EXPIRED' | 'NONCE_MISSING' | 'REPLAY_ATTACK_DETECTED' | 'WEBHOOK_SIGNATURE_INVALID';
  message?: string;
  timestamp?: number;
  nonce?: string;
}

export function verifyWebhookHmacSha512AntiReplay(opts: {
  rawBody: string;
  signatureHeader?: string;
  timestampHeader?: string;
  nonceHeader?: string;
  secret?: string;
  maxAgeSec?: number;
}): WebhookVerifyResult {
  const maxAgeSec = opts.maxAgeSec ?? WEBHOOK_MAX_AGE_SEC;
  const nowSec = Math.floor(Date.now() / 1000);
  cleanupExpiredWebhookNonces(nowSec);

  const tsRaw = String(opts.timestampHeader || '').trim();
  const tsNum = Number(tsRaw);
  if (!tsRaw || !Number.isFinite(tsNum) || !Number.isInteger(tsNum)) {
    replayBlockedCount++;
    return {
      valid: false,
      code: 'TIMESTAMP_MISSING',
      message: 'Horodatage (X-SAVIO-Timestamp) absent ou invalide.',
    };
  }

  if (nowSec - tsNum > maxAgeSec || tsNum - nowSec > 60) {
    replayBlockedCount++;
    return {
      valid: false,
      code: 'REPLAY_TIMESTAMP_EXPIRED',
      message: `Requête expirée ou horodatage hors fenêtre de sécurité (tolérance max ${maxAgeSec}s / 5 min).`,
    };
  }

  const nonce = String(opts.nonceHeader || '').trim();
  if (!nonce || nonce.length < 8 || nonce.length > 128) {
    replayBlockedCount++;
    return {
      valid: false,
      code: 'NONCE_MISSING',
      message: 'Identifiant unique (X-SAVIO-Nonce) manquant ou trop court.',
    };
  }

  const existingExp = seenWebhookNonces.get(nonce);
  if (existingExp && existingExp > nowSec) {
    replayBlockedCount++;
    return {
      valid: false,
      code: 'REPLAY_ATTACK_DETECTED',
      message: 'Attaque par rejeu bloquée : ce message signé a déjà été consommé.',
    };
  }

  const rawSig = String(opts.signatureHeader || '').trim();
  const sigHex = rawSig.startsWith('sha512=') ? rawSig.slice(7) : rawSig;
  if (!/^[a-f0-9]{128}$/i.test(sigHex)) {
    return {
      valid: false,
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'Signature HMAC-SHA512 absente ou malformée.',
    };
  }

  const candidateSecrets = opts.secret ? [opts.secret] : getAllWebhookSecrets();
  const providedBuf = Buffer.from(sigHex, 'hex');
  const matched = candidateSecrets.some((sec) => {
    const expectedBuf = crypto.createHmac('sha512', sec).update(`${tsNum}.${nonce}.${opts.rawBody}`, 'utf8').digest();
    return providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(providedBuf, expectedBuf);
  });

  if (!matched) {
    return {
      valid: false,
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'Signature HMAC-SHA512 invalide (intégrité compromise).',
    };
  }

  seenWebhookNonces.set(nonce, nowSec + maxAgeSec);
  return {
    valid: true,
    timestamp: tsNum,
    nonce,
  };
}

export function extractClientIp(req: Request): string {
  if (isTrustProxyEnabled(req)) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || req.ip || '127.0.0.1';
}

// ============================================================================
// 6. SSRF, Open Redirect, Mass Assignment & Prototype Pollution Guards
// ============================================================================

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let val = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    val = (val << 8) + n;
  }
  return val >>> 0;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.replace(/^\[|\]$/g, '').split('%')[0].trim().toLowerCase();
  if (!ip) return true;

  if (ip.startsWith('::ffff:')) {
    return isBlockedIpAddress(ip.slice(7));
  }

  const v4 = net.isIPv4(ip) ? ipv4ToUint32(ip) : null;
  if (v4 !== null) {
    const b0 = (v4 >>> 24) & 0xff;
    const b1 = (v4 >>> 16) & 0xff;
    if (b0 === 0) return true; // 0.0.0.0/8
    if (b0 === 10) return true; // 10.0.0.0/8
    if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // 100.64.0.0/10 CGNAT
    if (b0 === 127) return true; // 127.0.0.0/8 loopback
    if (b0 === 169 && b1 === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12
    if (b0 === 192 && b1 === 0) return true; // 192.0.0.0/24
    if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16
    if (b0 === 198 && (b1 === 18 || b1 === 19)) return true; // 198.18.0.0/15
    if (b0 >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // Link-local fe80::/10
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export async function assertSafeOutboundUrl(
  rawUrl: string,
  options?: { allowedHosts?: string[]; allowHttp?: boolean }
): Promise<{ url: URL; resolvedIps: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('URL externe malformée.');
  }

  const allowedProtocols = options?.allowHttp === false ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new Error(`Protocole réseau interdit (${parsed.protocol}). Utilisez HTTPS.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Identifiants intégrés dans l’URL interdits.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.arpa')
  ) {
    throw new Error(`Hôte interne interdit (${hostname}).`);
  }

  if (options?.allowedHosts && options.allowedHosts.length > 0) {
    const ok = options.allowedHosts.some(
      (allowed) => hostname === allowed.toLowerCase() || hostname.endsWith(`.${allowed.toLowerCase()}`)
    );
    if (!ok) {
      throw new Error(`Domaine non autorisé par la politique réseau (${hostname}).`);
    }
  }

  if (net.isIP(hostname)) {
    if (isBlockedIpAddress(hostname)) {
      throw new Error('Adresse IP privée, locale ou métadonnées cloud bloquée.');
    }
    return { url: parsed, resolvedIps: [hostname] };
  }

  let records: dns.LookupAddress[];
  try {
    records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Résolution DNS impossible pour ${hostname}.`);
  }
  if (!records || records.length === 0) {
    throw new Error(`Aucune adresse IP résolue pour ${hostname}.`);
  }
  for (const rec of records) {
    if (isBlockedIpAddress(rec.address)) {
      throw new Error(`Résolution DNS vers une adresse privée/interne bloquée (${hostname}).`);
    }
  }
  return { url: parsed, resolvedIps: records.map((r) => r.address) };
}

export async function safeFetchOutbound(
  rawUrl: string,
  init: RequestInit & { allowedHosts?: string[]; allowHttp?: boolean; timeoutMs?: number } = {}
): Promise<globalThis.Response> {
  const { allowedHosts, allowHttp, timeoutMs = 8000, ...fetchInit } = init;
  const { url } = await assertSafeOutboundUrl(rawUrl, { allowedHosts, allowHttp });
  return fetch(url.toString(), {
    ...fetchInit,
    redirect: 'error',
    signal: fetchInit.signal || AbortSignal.timeout(timeoutMs),
  });
}

export function sanitizeSafeRedirectUrl(rawUrl: string | undefined | null, req: Request, fallbackPath = '/'): string {
  const s = String(rawUrl || '').trim();
  if (!s) return fallbackPath;
  if (s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\') && !s.includes('\n') && !s.includes('\r')) {
    return s;
  }
  try {
    const parsed = new URL(s);
    if (!['http:', 'https:'].includes(parsed.protocol)) return fallbackPath;
    const reqHost = getRequestHost(req);
    if (reqHost && parsed.host.toLowerCase() === reqHost) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    // fallback below
  }
  return fallbackPath;
}

const POISON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function stripPrototypePollution<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripPrototypePollution(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (POISON_KEYS.has(k)) continue;
      out[k] = stripPrototypePollution(v);
    }
    return out as T;
  }
  return value;
}

export function pickAllowedFields<T extends Record<string, any>>(
  input: unknown,
  allowedKeys: readonly string[]
): Partial<T> {
  const out: Partial<T> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  const allowed = new Set(allowedKeys);
  for (const [k, v] of Object.entries(input as Record<string, any>)) {
    if (POISON_KEYS.has(k) || !allowed.has(k)) continue;
    (out as Record<string, any>)[k] = stripPrototypePollution(v);
  }
  return out;
}

export function sanitizeInlineSvgDataUrl(rawUrl: string): { safe: boolean; reason?: string } {
  const s = String(rawUrl || '').trim();
  if (!s) return { safe: true };
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(s)) {
    return { safe: true };
  }
  if (/^data:image\/svg\+xml/i.test(s)) {
    let decoded = s;
    const commaIdx = s.indexOf(',');
    if (commaIdx !== -1) {
      const meta = s.slice(0, commaIdx).toLowerCase();
      const body = s.slice(commaIdx + 1);
      try {
        decoded = meta.includes(';base64')
          ? Buffer.from(body, 'base64').toString('utf8')
          : decodeURIComponent(body);
      } catch {
        return { safe: false, reason: 'SVG encodé invalide.' };
      }
    }
    const danger = /<script|<foreignObject|<iframe|<object|<embed|\bon[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i;
    if (danger.test(decoded)) {
      return { safe: false, reason: 'Contenu SVG potentiellement actif bloqué (script/événement interdit).' };
    }
    return { safe: true };
  }
  if (/^https?:\/\//i.test(s)) {
    return { safe: true };
  }
  return { safe: false, reason: 'Format de média non autorisé.' };
}

// ============================================================================
// 7. CSRF Token Protection (HMAC-SHA256 lié à la session + rotation avec grâce)
// ============================================================================

function getRequestHost(req: Request): string {
  const fwdHost = isTrustProxyEnabled(req) ? req.headers['x-forwarded-host'] : undefined;
  const raw = typeof fwdHost === 'string' && fwdHost.trim() ? fwdHost.split(',')[0].trim() : String(req.headers.host || '');
  return raw.toLowerCase();
}

function isLoopbackHost(host: string): boolean {
  const h = host.split(':')[0].toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]';
}

function isSameOriginHeaderValid(req: Request): boolean {
  const reqHost = getRequestHost(req);
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (reqHost && !isLoopbackHost(reqHost) && originHost !== reqHost) {
        return false;
      }
    } catch {
      return false;
    }
  } else {
    const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (secFetchSite === 'cross-site' && reqHost && !isLoopbackHost(reqHost)) {
      return false;
    }
  }
  return true;
}

export async function resolveCsrfSubject(req: Request, res?: Response): Promise<string> {
  const accessToken = extractAccessTokenFromRequest(req);
  const session = accessToken ? await verifyAuthToken(accessToken) : null;
  if (session?.sub) {
    return `usr:${session.sub}`;
  }
  const cookies = parseCookies(req);
  if (cookies.savio_csrf_sid && /^[a-f0-9]{32}$/.test(cookies.savio_csrf_sid)) {
    return `anon:${cookies.savio_csrf_sid}`;
  }
  const newSid = crypto.randomBytes(16).toString('hex');
  if (res) {
    const isHttps = isRequestHttps(req);
    const crossSite = isCrossSiteCookiesAllowed(isHttps, req);
    res.cookie('savio_csrf_sid', newSid, {
      httpOnly: true,
      sameSite: crossSite ? 'none' : 'lax',
      secure: isHttps,
      ...(crossSite ? { partitioned: true } : {}),
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    } as any);
  }
  return 'same-origin';
}

export function issueCsrfToken(subject: string): string {
  const ts = Date.now().toString();
  const nonce = crypto.randomBytes(8).toString('hex');
  const mode = subject.startsWith('usr:') ? 'u' : subject.startsWith('anon:') ? 'c' : 's';
  const effectiveSubject = mode === 's' ? 'same-origin' : subject;
  const body = `${ts}.${nonce}.${mode}`;
  const sig = crypto
    .createHmac('sha256', getAllSessionSecrets()[0])
    .update(`${effectiveSubject}:${body}`)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyCsrfToken(token: string, subject: string, req?: Request): boolean {
  try {
    const parts = token.split('.');
    const secrets = getAllSessionSecrets();
    if (parts.length === 3) {
      const [tsStr, nonce, sig] = parts;
      const ts = Number(tsStr);
      if (!Number.isFinite(ts) || Date.now() - ts > 12 * 60 * 60 * 1000) return false;
      return secrets.some((secret) => {
        const expected = crypto.createHmac('sha256', secret).update(`${subject}:${tsStr}.${nonce}`).digest('base64url');
        const a = Buffer.from(sig);
        const b = Buffer.from(expected);
        return a.length === b.length && crypto.timingSafeEqual(a, b);
      });
    }
    if (parts.length !== 4) return false;
    const [tsStr, nonce, mode, sig] = parts;
    const ts = Number(tsStr);
    if (!Number.isFinite(ts) || Date.now() - ts > 12 * 60 * 60 * 1000) return false;
    if (mode === 'u') {
      if (!subject.startsWith('usr:')) return false;
    } else if (mode === 'c') {
      if (!subject.startsWith('anon:')) return false;
    } else if (mode === 's') {
      if (req && !isSameOriginHeaderValid(req)) return false;
    } else {
      return false;
    }
    const effectiveSubject = mode === 's' ? 'same-origin' : subject;
    return secrets.some((secret) => {
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${effectiveSubject}:${tsStr}.${nonce}.${mode}`)
        .digest('base64url');
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
  } catch {
    return false;
  }
}

let csrfRejectedCount = 0;
let rbacRejectedCount = 0;
let compressedResponsesCount = 0;

export function recordRbacRejection(): void {
  rbacRejectedCount++;
}

// Ancien emplacement (install/install.lock) : lu uniquement pour les instances déjà installées.
const LEGACY_INSTALL_LOCK_PATH = path.resolve(INSTALL_DIR, 'install.lock');

function resolveInstallLockPath(): string {
  return fs.existsSync(INSTALL_LOCK_PATH) ? INSTALL_LOCK_PATH : LEGACY_INSTALL_LOCK_PATH;
}

export function hasInstallLockFile(): boolean {
  try {
    return fs.existsSync(resolveInstallLockPath());
  } catch {
    return false;
  }
}

export function isInstallLocked(): boolean {
  try {
    if (!fs.existsSync(ENV_FILE_PATH)) {
      return false;
    }
    return fs.existsSync(resolveInstallLockPath());
  } catch {
    return false;
  }
}

export interface InstallLockInfo {
  locked?: boolean;
  lockedAt?: string;
  dbEngine?: string;
  dbHost?: string;
  dbPort?: number;
  dbName?: string;
  dbPrefix?: string;
  lockedBy?: string;
  legacyPath?: string;
}

export function readInstallLockInfo(): InstallLockInfo | null {
  try {
    if (!hasInstallLockFile()) return null;
    const raw = fs.readFileSync(resolveInstallLockPath(), 'utf8');
    return JSON.parse(raw);
  } catch {
    return hasInstallLockFile() ? {} : null;
  }
}

export function writeInstallLock(
  meta: {
    dbEngine?: string;
    dbHost?: string;
    dbPort?: number;
    dbName?: string;
    dbPrefix?: string;
    lockedBy?: string;
  } = {}
): boolean {
  try {
    if (!fs.existsSync(INSTALL_DIR)) {
      fs.mkdirSync(INSTALL_DIR, { recursive: true });
    }
    // Le verrou vit dans /var/ (hors /install) : le dossier d'installation reste nettoyable.
    fs.mkdirSync(path.dirname(INSTALL_LOCK_PATH), { recursive: true });
    const payload: InstallLockInfo = {
      locked: true,
      lockedAt: new Date().toISOString(),
      dbEngine: meta.dbEngine || '',
      dbHost: meta.dbHost || '',
      dbPort: meta.dbPort || undefined,
      dbName: meta.dbName || '',
      dbPrefix: meta.dbPrefix || 'sav_',
      lockedBy: meta.lockedBy || 'installer',
      legacyPath: path.relative(ROOT_DIR, LEGACY_INSTALL_LOCK_PATH),
    };
    writeProtectedFile(INSTALL_LOCK_PATH, JSON.stringify(payload, null, 2), 0o600);
    // Migration : une ancienne instance avait le verrou dans /install
    try {
      if (fs.existsSync(LEGACY_INSTALL_LOCK_PATH)) fs.unlinkSync(LEGACY_INSTALL_LOCK_PATH);
    } catch {
      // ignore
    }
    return true;
  } catch (err) {
    console.warn('[SAV.IO] Failed to write install.lock:', err);
    return false;
  }
}

export function removeInstallLock(): boolean {
  try {
    const targets = [INSTALL_LOCK_PATH, LEGACY_INSTALL_LOCK_PATH];
    for (const target of targets) {
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    return true;
  } catch (err) {
    console.warn('[SAV.IO] Failed to remove install.lock:', err);
    return false;
  }
}

export async function requireCsrfToken(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  // Machine-to-machine scoped API keys authenticate explicitly via X-API-Key header
  if (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key'].trim()) {
    next();
    return;
  }
  const token = String(req.headers['x-csrf-token'] || '');
  const subject = await resolveCsrfSubject(req);
  if (!token || !verifyCsrfToken(token, subject, req)) {
    csrfRejectedCount++;
    const ip = extractClientIp(req);
    logger.security('SECURITY', 'CSRF_REJECTED', `Jeton CSRF absent ou invalide sur ${req.method} ${req.path}`, {
      ip,
      status: 'blocked',
    });
    res.status(403).json({
      success: false,
      code: 'CSRF_INVALID',
      message: 'Jeton CSRF invalide ou expiré. Rechargez votre session.',
    });
    return;
  }
  next();
}

// ============================================================================
// 8. Anti Brute-Force Rate Limiter (Sliding Window)
// ============================================================================

interface RateBucket {
  hits: number[];
  blockedUntil?: number;
}

const rateBuckets = new Map<string, RateBucket>();
let totalBlockedCount = 0;

// Rate limiter uses in-memory Map (rateBuckets). For multi-instance production,
// swap to a shared store (Redis/Upstash/KV) behind the same createRateLimiter API.
interface RateLimiterBucketEntry {
  hits: number[];
  blockedUntil?: number;
}

let globalRateLimiterStore: Record<string, Record<string, RateLimiterBucketEntry>> | undefined;

function ensureRateLimiterStore() {
  if (!globalRateLimiterStore) {
    globalRateLimiterStore = {};
  }
}

export function resetRateLimiters(): number {
  const count = rateBuckets.size;
  rateBuckets.clear();
  return count;
}

export function createRateLimiter(opts: {
  name: string;
  windowMs: number;
  maxRequests: number;
  blockDurationMs?: number;
  keyFn?: (req: Request) => string;
  // Optional store key prefix for Redis integration
  storeKeyPrefix?: string;
}) {
  ensureRateLimiterStore();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = extractClientIp(req);
    const storeKey = `${opts.name}:${opts.storeKeyPrefix || ''}:${ip}`;
    const keyPart = opts.keyFn ? String(opts.keyFn(req) || ip).trim().slice(0, 128) : ip;
    const key = `${opts.name}:${keyPart}`;
    const now = Date.now();
    let bucket = globalRateLimiterStore?.[storeKey]?.[key];
    if (!bucket) {
      bucket = { hits: [] };
      if (!globalRateLimiterStore) ensureRateLimiterStore();
      if (!globalRateLimiterStore![storeKey]) {
        globalRateLimiterStore![storeKey] = {};
      }
      globalRateLimiterStore![storeKey]![key] = bucket;
    }

    if (bucket.blockedUntil && bucket.blockedUntil > now) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        retryAfterSec,
        message: `Trop de tentatives (${opts.name}). Patientez ${retryAfterSec}s avant de réessayer.`,
      });
      return;
    }

    bucket.hits = bucket.hits.filter((ts: number) => now - ts < opts.windowMs);
    bucket.hits.push(now);

    if (bucket.hits.length > opts.maxRequests) {
      bucket.blockedUntil = now + (opts.blockDurationMs || opts.windowMs);
      const retryAfterSec = Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        retryAfterSec,
        message: `Protection anti brute-force activée. Réessayez dans ${retryAfterSec}s.`,
      });
      return;
    }

    if (globalRateLimiterStore && Object.keys(globalRateLimiterStore).length > 2000) {
      for (const [k, b] of Object.entries(globalRateLimiterStore)) {
        for (const [innerK, innerB] of Object.entries(b)) {
          if ((!innerB.blockedUntil || innerB.blockedUntil < now) && innerB.hits.every((ts: number) => now - ts >= opts.windowMs)) {
            delete b[innerK];
          }
        }
        if (Object.keys(b).length === 0) {
          delete globalRateLimiterStore[k];
        }
      }
    }

    next();
  };
}

// Track concurrent secret rotation to prevent duplicate rotations
let secretRotationLock = false;
let secretRotationLockedAt = 0;

/**
 * Rate limiter spécifique à la rotation des secrets.
 * Empêche deux rotations concurrentes via un verrou global.
 * En production, ce verrou pourrait être stocké en Redis.
 */
export function secretRotationRateLimiter(_req: Request, res: Response, next: NextFunction): void {
  const now = Date.now();
  // Vérification du verrou global
  if (secretRotationLock && now - secretRotationLockedAt < 60 * 1000) {
    // Verrouillage en cours : on attend 1 minute minimum avant de réessayer
    const retryAfterSec = Math.max(60, Math.ceil((60 * 1000 - (now - secretRotationLockedAt)) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      success: false,
      code: 'SECRET_ROTATION_IN_PROGRESS',
      retryAfterSec,
      message: 'Une rotation de secrets est déjà en cours. Veuillez réessayer dans une minute.',
    });
    return;
  }

  // Activation du verrou global pour la durée de la requête
  secretRotationLock = true;
  secretRotationLockedAt = now;

  // Libération du verrou une fois que la réponse est envoyée
  res.on('finish', () => {
    secretRotationLock = false;
    secretRotationLockedAt = 0;
  });

  next();
}

// ============================================================================
// 9. En-têtes de sécurité, HTTPS, CSP, Clickjacking & Path Traversal Guard
// ============================================================================

const BLOCKED_PATH_PREFIXES = [
  '/.git',
  '/.env',
  '/config',
  '/var',
  '/server',
  '/node_modules',
  '/bun.lock',
  '/package-lock.json',
  '/install/sql',
  '/install/install.lock',
  '/package.json',
  '/tsconfig.json',
];

export function securityHeadersAndPathGuard(isProduction: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    const rawUrl = String(req.originalUrl || req.url || '/');
    const cleanPath = (req.path || '/').toLowerCase();

    const blockedPrefixes = isProduction
      ? BLOCKED_PATH_PREFIXES
      : BLOCKED_PATH_PREFIXES.filter((pref) => pref !== '/node_modules');

    // Path traversal / null-byte / sensitive directories guard
    if (
      rawUrl.includes('\0') ||
      rawUrl.includes('..') ||
      rawUrl.toLowerCase().includes('%2e%2e') ||
      cleanPath.startsWith('/.env') ||
      cleanPath.endsWith('secrets-keyring.json') ||
      cleanPath.endsWith('oidc-sso.json') ||
      cleanPath.endsWith('savapp-sync.json') ||
      /\.(php|phtml|phar)$/i.test(cleanPath) ||
      blockedPrefixes.some((pref) => cleanPath === pref || cleanPath.startsWith(`${pref}/`))
    ) {
      logger.security('WARN', 'FORBIDDEN_PATH_ACCESS', `Tentative d'accès direct refusée vers ${req.path}`, {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN_DIRECTORY',
        message: 'Accès direct interdit (protection système SAV.IO).',
      });
      return;
    }

    const isDevInstallModule =
      !isProduction && (cleanPath === '/install/installerwizard.tsx' || cleanPath === '/install/index.ts');

    if ((cleanPath === '/install' || cleanPath.startsWith('/install/')) && !isDevInstallModule && isInstallLocked()) {
      logger.security('WARN', 'INSTALL_LOCKED_ACCESS', `Accès /install bloqué par install.lock (${req.path})`, {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({
        success: false,
        code: 'INSTALL_LOCKED',
        message: 'Installeur verrouillé (/install/install.lock actif).',
      });
      return;
    }

    // Optional strict HTTPS redirect / upgrade enforcement
    const isHttps = isRequestHttps(req);
    const reqHost = getRequestHost(req);
    if (process.env.FORCE_HTTPS === 'true' && !isHttps && reqHost && !isLoopbackHost(reqHost)) {
      if (req.method === 'GET' || req.method === 'HEAD') {
        res.redirect(301, `https://${reqHost}${rawUrl}`);
        return;
      }
      res.status(426).json({
        success: false,
        code: 'HTTPS_REQUIRED',
        message: 'Connexion HTTPS requise pour cette opération.',
      });
      return;
    }

    for (const [k, v] of Object.entries(COMMON_SECURITY_HEADERS)) {
      res.setHeader(k, v);
    }

    // API routes: stricter referrer policy (no leaks to third-party analytics).
    if (req.path.startsWith('/api') && isProduction) {
      res.setHeader('Referrer-Policy', 'no-referrer');
    }

    const { strictSelf, directive: frameAncestors } = getFrameAncestorsPolicy();
    if (strictSelf) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }

    res.setHeader('Content-Security-Policy', buildCspHeader({ isProduction, frameAncestors }));

    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }

    next();
  };
}

export function strictCorsMiddleware() {
  const allowedOrigins = new Set(
    (process.env.SAVIO_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter((raw) => {
        try {
          const u = new URL(raw);
          if (u.pathname !== '/' || u.search || u.hash) return false;
          if (u.protocol === 'https:') return true;
          if (u.protocol === 'http:' && isLoopbackHost(u.host)) return true;
          return false;
        } catch {
          return false;
        }
      })
      .map((raw) => new URL(raw).origin.toLowerCase())
  );
  return (req: Request, res: Response, next: NextFunction) => {
    const rawOrigin = String(req.headers.origin || '').trim();
    if (!rawOrigin) {
      next();
      return;
    }

    let originUrl: URL;
    try {
      originUrl = new URL(rawOrigin);
    } catch {
      res.status(403).json({ success: false, code: 'CORS_FORBIDDEN', message: 'Origine invalide.' });
      return;
    }

    const originHost = originUrl.host.toLowerCase();
    const normalizedOrigin = originUrl.origin.toLowerCase();
    const reqHost = getRequestHost(req);
    const isSameOrigin = Boolean(reqHost && originHost === reqHost);
    const isExplicitlyAllowed = allowedOrigins.has(normalizedOrigin);

    if (isSameOrigin || isExplicitlyAllowed) {
      res.setHeader('Access-Control-Allow-Origin', originUrl.origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
      res.setHeader('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
      if (req.method.toUpperCase() === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    // Deny cross-origin by default for OPTIONS preflight and ALL /api requests
    const isApi = (req.originalUrl || req.path || '').startsWith('/api');
    if (req.method.toUpperCase() === 'OPTIONS' || isApi) {
      logger.security('WARN', 'CORS_ORIGIN_DENIED', `Origine cross-origin refusée : ${rawOrigin} sur ${req.method} ${req.path}`, {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({ success: false, code: 'CORS_FORBIDDEN', message: 'Origine cross-origin non autorisée.' });
      return;
    }
    next();
  };
}

export function isDebugModeAllowed(): boolean {
  if (process.env.SAVIO_DEBUG !== 'true') return false;
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && process.env.SAVIO_ALLOW_UNSAFE_PROD_OVERRIDE !== 'true') {
    return false;
  }
  return true;
}

export function publicErrorMessage(err: any, fallback = 'Erreur interne du serveur.'): string {
  if (isDebugModeAllowed() && typeof err?.message === 'string' && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function assertSafeProductionConfig(isProduction: boolean): void {
  if (!isProduction) return;
  const dangerousFlags: string[] = [];
  if (process.env.SAVIO_DEBUG === 'true') dangerousFlags.push('SAVIO_DEBUG=true');
  if (process.env.SAVIO_ALLOW_PROJECT_ZIP_DEPLOY === 'true') dangerousFlags.push('SAVIO_ALLOW_PROJECT_ZIP_DEPLOY=true');
  if (process.env.SAVIO_CROSS_SITE_COOKIES === 'true') dangerousFlags.push('SAVIO_CROSS_SITE_COOKIES=true');
  if (process.env.SAVIO_ENABLE_PHP_LOGIN === 'true') dangerousFlags.push('SAVIO_ENABLE_PHP_LOGIN=true');
  if (process.env.SAVIO_TRACK_REQUIRE_TOKEN === 'false') dangerousFlags.push('SAVIO_TRACK_REQUIRE_TOKEN=false');

  if (dangerousFlags.length > 0) {
    const msg = `Configuration production dangereuse détectée (${dangerousFlags.join(', ')}).`;
    logger.security('SECURITY', 'UNSAFE_PROD_CONFIG', msg, { status: 'blocked' });
    if (process.env.SAVIO_ALLOW_UNSAFE_PROD_OVERRIDE !== 'true') {
      throw new Error(`${msg} Désactivez ces options ou définissez SAVIO_ALLOW_UNSAFE_PROD_OVERRIDE=true en fenêtre de maintenance.`);
    }
    console.warn(`[SAV.IO SECURITY WARNING] ${msg} (override explicite actif)`);
  }

  if (process.env.FORCE_HTTPS !== 'true') {
    logger.security('WARN', 'PROD_HTTPS_NOT_FORCED', 'FORCE_HTTPS n’est pas activé en production.', { status: 'ok' });
  }
  if (process.env.SAVIO_STRICT_FRAME_SELF !== 'true') {
    logger.security('WARN', 'PROD_FRAME_NOT_STRICT', 'SAVIO_STRICT_FRAME_SELF n’est pas activé en production.', { status: 'ok' });
  }
}

export function apiCompressionMiddleware(req: Request, res: Response, next: NextFunction) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const supportsBr = acceptEncoding.includes('br');
  const supportsGzip = acceptEncoding.includes('gzip');
  if (!supportsBr && !supportsGzip) {
    next();
    return;
  }

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    try {
      const jsonStr = JSON.stringify(body);
      const buf = Buffer.from(jsonStr, 'utf8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');

      const maxCompressBytes = Number(process.env.SAVIO_MAX_COMPRESS_BYTES || 2 * 1024 * 1024);
      if (buf.length < 1024 || buf.length > maxCompressBytes) {
        return origJson(body);
      }

      if (supportsBr) {
        zlib.brotliCompress(
          buf,
          { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
          (err, compressed) => {
            if (res.headersSent) return;
            if (err || !compressed) {
              origJson(body);
              return;
            }
            compressedResponsesCount++;
            res.setHeader('Content-Encoding', 'br');
            res.setHeader('Content-Length', compressed.length);
            res.send(compressed);
          }
        );
        return res;
      }

      zlib.gzip(buf, { level: 6 }, (err, compressed) => {
        if (res.headersSent) return;
        if (err || !compressed) {
          origJson(body);
          return;
        }
        compressedResponsesCount++;
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', compressed.length);
        res.send(compressed);
      });
      return res;
    } catch {
      return origJson(body);
    }
  }) as any;

  next();
}

export function getSecurityPostureSummary() {
  const lockInfo = readInstallLockInfo();
  const keyring = getKeyringPublicStatus();
  return {
    csrfEnabled: true,
    csrfRejectedCount,
    rateLimiterActive: true,
    trackedRateBuckets: rateBuckets.size,
    blockedAttemptsSession: totalBlockedCount,
    securityHeadersEnabled: true,
    forceHttps: process.env.FORCE_HTTPS === 'true',
    strictFrameSelf: process.env.SAVIO_STRICT_FRAME_SELF === 'true',
    compressionEnabled: true,
    compressedResponsesCount,
    rbacRoles: ['admin', 'technician', 'receptionist'],
    rlsEnabled: true,
    rbacRejectedCount,
    sessionSecretEphemeral: SESSION_SECRET_IS_EPHEMERAL,
    sessionSecretSource: SESSION_SECRET_SOURCE,
    installLocked: Boolean(lockInfo),
    installLockInfo: lockInfo,
    keyring,
    sessionPolicy: {
      accessTtlMinutes: Math.round(getAccessTokenTtlSeconds() / 60),
      refreshTtlDays: getRefreshTokenTtlDays(),
      maxFailedAttemptsBeforeLock: 5,
      lockoutMinutes: 15,
      cookieFlags: 'HttpOnly + Secure (HTTPS) + SameSite + Path-scoped',
    },
    cryptoArchitecture: {
      passwords: 'Argon2id (@node-rs/argon2)',
      sessions: `Ed25519 (EdDSA · jose · ${ED25519_KEY_SOURCE} · kid=${keyring.jwt.currentKid})`,
      dbEncryption: `AES-256-GCM authentifié (HKDF-SHA256 · kid=${keyring.dbKek.currentKid})`,
      webhooks: `HMAC-SHA512 + Anti-rejeu ≤ 5 min (kid=${keyring.webhook.currentKid})`,
      clientBoundary: 'Zéro secret navigateur (mémoire JS + Cookie HttpOnly)',
      replayBlockedCount,
      activeReplayNonces: seenWebhookNonces.size,
      maxReplayWindowSec: WEBHOOK_MAX_AGE_SEC,
    },
    headersActive: [
      'Content-Security-Policy (base-uri, form-action, object-src none, frame-ancestors)',
      'Cross-Origin-Opener-Policy & Cross-Origin-Resource-Policy',
      'X-Content-Type-Options: nosniff',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Permissions-Policy',
      'HSTS (HTTPS)',
    ],
    csrfProtection: 'HMAC-SHA256 lié à la session (X-CSRF-Token)',
    compression: 'Brotli / Gzip >= 1 Ko (Vary: Accept-Encoding)',
    rateLimiters: [
      { endpoint: 'auth_login', maxRequests: 10, windowSec: 300 },
      { endpoint: 'zip_upload', maxRequests: 15, windowSec: 300 },
      { endpoint: 'public_api', maxRequests: 60, windowSec: 60 },
    ],
    activeTrackedBuckets: rateBuckets.size,
  };
}
