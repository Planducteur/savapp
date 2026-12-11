/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import fs from 'fs';
import zlib from 'zlib';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { SignJWT, jwtVerify, importPKCS8, importSPKI } from 'jose';
import { Request, Response, NextFunction } from 'express';
import {
  ED25519_KEY_SOURCE,
  ED25519_PRIVATE_KEY_PEM,
  ED25519_PUBLIC_KEY_PEM,
  ENV_FILE_PATH,
  INSTALL_DIR,
  INSTALL_LOCK_PATH,
  SESSION_SECRET,
  SESSION_SECRET_IS_EPHEMERAL,
  SESSION_SECRET_SOURCE,
  WEBHOOK_HMAC_SECRET,
} from '../config/constants';
import { logger } from './Logger';

export interface SessionPayload {
  sub: string;
  email: string;
  role: string;
  jti?: string;
  iat?: number;
  exp?: number;
}

// ============================================================================
// 1. Mots de passe : Argon2id (@node-rs/argon2) avec rétrocompatibilité scrypt
// ============================================================================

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
  // Legacy scrypt fallback for existing accounts prior to Argon2id migration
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
// 2. Sessions / Tokens API : Ed25519 (EdDSA via jose)
// ============================================================================

type JoseCryptoKey = Awaited<ReturnType<typeof importPKCS8>>;
let cachedEd25519PrivateKey: JoseCryptoKey | null = null;
let cachedEd25519PublicKey: JoseCryptoKey | null = null;

async function getEd25519SigningKey(): Promise<JoseCryptoKey> {
  if (!cachedEd25519PrivateKey) {
    cachedEd25519PrivateKey = await importPKCS8(ED25519_PRIVATE_KEY_PEM, 'EdDSA');
  }
  return cachedEd25519PrivateKey;
}

async function getEd25519VerifyKey(): Promise<JoseCryptoKey> {
  if (!cachedEd25519PublicKey) {
    cachedEd25519PublicKey = await importSPKI(ED25519_PUBLIC_KEY_PEM, 'EdDSA');
  }
  return cachedEd25519PublicKey;
}

export async function issueAuthToken(user: { id: string; email: string; role: string }): Promise<string> {
  const privateKey = await getEd25519SigningKey();
  return new SignJWT({
    sub: user.id,
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setJti(crypto.randomBytes(12).toString('hex'))
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(privateKey);
}

export async function verifyAuthToken(token: string): Promise<SessionPayload | null> {
  try {
    if (!token || token.split('.').length !== 3) return null;
    const publicKey = await getEd25519VerifyKey();
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ['EdDSA'],
    });
    if (!payload.sub || !payload.email || !payload.role) return null;
    return {
      sub: String(payload.sub),
      email: String(payload.email),
      role: String(payload.role),
      jti: payload.jti ? String(payload.jti) : undefined,
      iat: typeof payload.iat === 'number' ? payload.iat : undefined,
      exp: typeof payload.exp === 'number' ? payload.exp : undefined,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 3. Chiffrement authentifié base de données : AES-256-GCM (HKDF-SHA256)
// ============================================================================

export const DB_FIELD_ENC_PREFIX = 'enc:aes256gcm:';

const derivedDbAesKey = Buffer.from(
  crypto.hkdfSync('sha256', Buffer.from(SESSION_SECRET, 'utf8'), 'savio-db-aes256gcm-salt', 'savio-pii-and-secrets-v1', 32)
);
const legacySecretAesKey = crypto.createHash('sha256').update(SESSION_SECRET).digest();

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivedDbAesKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${DB_FIELD_ENC_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(encoded: string): string | null {
  try {
    const raw = String(encoded || '');
    const isPrefixed = raw.startsWith(DB_FIELD_ENC_PREFIX);
    const body = isPrefixed ? raw.slice(DB_FIELD_ENC_PREFIX.length) : raw;
    const parts = body.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = isPrefixed ? derivedDbAesKey : legacySecretAesKey;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function encryptDbField(value: string | null | undefined): string {
  const s = String(value ?? '');
  if (!s) return '';
  if (s.startsWith(DB_FIELD_ENC_PREFIX)) return s;
  return encryptSecret(s);
}

export function decryptDbField(value: string | null | undefined): string {
  const s = String(value ?? '');
  if (!s) return '';
  if (!s.startsWith(DB_FIELD_ENC_PREFIX)) return s;
  const decrypted = decryptSecret(s);
  return decrypted !== null ? decrypted : s;
}

// ============================================================================
// 4. Webhooks / Paiements : HMAC-SHA512 + Anti-Rejeu (Horodatage <= 5 min + Nonce)
// ============================================================================

export const WEBHOOK_MAX_AGE_SEC = 300; // 5 minutes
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
  secret: string = WEBHOOK_HMAC_SECRET,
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

  // Reject messages older than 5 minutes (300s) or >60s in the future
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

  const secret = opts.secret || WEBHOOK_HMAC_SECRET;
  const expectedBuf = crypto.createHmac('sha512', secret).update(`${tsNum}.${nonce}.${opts.rawBody}`, 'utf8').digest();
  const providedBuf = Buffer.from(sigHex, 'hex');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      valid: false,
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'Signature HMAC-SHA512 invalide (intégrité compromise).',
    };
  }

  // Record nonce only after cryptographic + timestamp validation succeeds
  seenWebhookNonces.set(nonce, nowSec + maxAgeSec);
  return {
    valid: true,
    timestamp: tsNum,
    nonce,
  };
}

export function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || '127.0.0.1';
}

// ============================================================================
// CSRF Token Protection (HMAC-SHA256 bound to session/cookie identity)
// ============================================================================

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getRequestHost(req: Request): string {
  const fwdHost = req.headers['x-forwarded-host'];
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
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const session = bearer ? await verifyAuthToken(bearer) : null;
  if (session?.sub) {
    return `usr:${session.sub}`;
  }
  const cookies = parseCookies(req);
  if (cookies.savio_csrf_sid && /^[a-f0-9]{32}$/.test(cookies.savio_csrf_sid)) {
    return `anon:${cookies.savio_csrf_sid}`;
  }
  const newSid = crypto.randomBytes(16).toString('hex');
  if (res) {
    const isHttps = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
    res.cookie('savio_csrf_sid', newSid, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
      partitioned: isHttps,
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
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`${effectiveSubject}:${body}`).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyCsrfToken(token: string, subject: string, req?: Request): boolean {
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const [tsStr, nonce, sig] = parts;
      const ts = Number(tsStr);
      if (!Number.isFinite(ts) || Date.now() - ts > 12 * 60 * 60 * 1000) return false;
      const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`${subject}:${tsStr}.${nonce}`).digest('base64url');
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      return a.length === b.length && crypto.timingSafeEqual(a, b);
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
    const expected = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`${effectiveSubject}:${tsStr}.${nonce}.${mode}`)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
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

export function hasInstallLockFile(): boolean {
  try {
    return fs.existsSync(INSTALL_LOCK_PATH);
  } catch {
    return false;
  }
}

export function isInstallLocked(): boolean {
  try {
    if (!fs.existsSync(ENV_FILE_PATH)) {
      return false;
    }
    return fs.existsSync(INSTALL_LOCK_PATH);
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
}

export function readInstallLockInfo(): InstallLockInfo | null {
  try {
    if (!hasInstallLockFile()) return null;
    const raw = fs.readFileSync(INSTALL_LOCK_PATH, 'utf8');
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
    const payload: InstallLockInfo = {
      locked: true,
      lockedAt: new Date().toISOString(),
      dbEngine: meta.dbEngine || '',
      dbHost: meta.dbHost || '',
      dbPort: meta.dbPort || undefined,
      dbName: meta.dbName || '',
      dbPrefix: meta.dbPrefix || 'sav_',
      lockedBy: meta.lockedBy || 'installer',
    };
    fs.writeFileSync(INSTALL_LOCK_PATH, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch (err) {
    console.warn('[SAV.IO] Failed to write install.lock:', err);
    return false;
  }
}

export function removeInstallLock(): boolean {
  try {
    if (fs.existsSync(INSTALL_LOCK_PATH)) {
      fs.unlinkSync(INSTALL_LOCK_PATH);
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
// Anti Brute-Force Rate Limiter (Sliding Window)
// ============================================================================

interface RateBucket {
  hits: number[];
  blockedUntil?: number;
}

const rateBuckets = new Map<string, RateBucket>();
let totalBlockedCount = 0;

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
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = extractClientIp(req);
    const key = `${opts.name}:${ip}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket) {
      bucket = { hits: [] };
      rateBuckets.set(key, bucket);
    }

    if (bucket.blockedUntil && bucket.blockedUntil > now) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000));
      totalBlockedCount++;
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        retryAfterSec,
        message: `Trop de tentatives (${opts.name}). Patientez ${retryAfterSec}s avant de réessayer.`,
      });
      return;
    }

    bucket.hits = bucket.hits.filter((ts) => now - ts < opts.windowMs);
    bucket.hits.push(now);

    if (bucket.hits.length > opts.maxRequests) {
      bucket.blockedUntil = now + (opts.blockDurationMs || opts.windowMs);
      totalBlockedCount++;
      logger.security(
        'SECURITY',
        'RATE_LIMIT_BLOCK',
        `Seuil anti brute-force dépassé (${opts.name}) : ${bucket.hits.length} req / ${Math.round(opts.windowMs / 1000)}s`,
        { ip, status: 'blocked' }
      );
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

    // Periodic cleanup
    if (rateBuckets.size > 2000) {
      for (const [k, b] of rateBuckets.entries()) {
        if ((!b.blockedUntil || b.blockedUntil < now) && b.hits.every((ts) => now - ts >= opts.windowMs)) {
          rateBuckets.delete(k);
        }
      }
    }

    next();
  };
}

// ============================================================================
// Security Headers, .htaccess Mirror Protection & API Compression
// ============================================================================

const BLOCKED_PATH_PREFIXES = [
  '/.git',
  '/.env',
  '/config',
  '/var',
  '/server',
  '/install/sql',
  '/install/install.lock',
  '/package.json',
  '/tsconfig.json',
];

export function securityHeadersAndPathGuard(isProduction: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    const cleanPath = (req.path || '/').toLowerCase();
    if (
      cleanPath.startsWith('/.env') ||
      BLOCKED_PATH_PREFIXES.some((pref) => cleanPath === pref || cleanPath.startsWith(`${pref}/`))
    ) {
      logger.security('WARN', 'FORBIDDEN_PATH_ACCESS', `Tentative d'accès direct refusée vers ${req.path}`, {
        ip: extractClientIp(req),
        status: 'blocked',
      });
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN_DIRECTORY',
        message: 'Accès direct interdit (protection PrestaShop /.htaccess).',
      });
      return;
    }

    if ((cleanPath === '/install' || cleanPath.startsWith('/install/')) && isInstallLocked()) {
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

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('X-SAVIO-NF525-Compliance', 'STRICT-ENFORCED');

    const frameAncestors = "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com";
    const csp = isProduction
      ? `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://recherche-entreprises.api.gouv.fr; ${frameAncestors};`
      : `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' ws: wss: https://recherche-entreprises.api.gouv.fr; ${frameAncestors};`;

    res.setHeader('Content-Security-Policy', csp);

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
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

      if (buf.length < 1024) {
        return origJson(body);
      }

      if (supportsBr) {
        const compressed = zlib.brotliCompressSync(buf, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
        });
        compressedResponsesCount++;
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Length', compressed.length);
        return res.send(compressed);
      }

      const compressed = zlib.gzipSync(buf, { level: 6 });
      compressedResponsesCount++;
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', compressed.length);
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as any;

  next();
}

export function getSecurityPostureSummary() {
  const lockInfo = readInstallLockInfo();
  return {
    csrfEnabled: true,
    csrfRejectedCount,
    rateLimiterActive: true,
    trackedRateBuckets: rateBuckets.size,
    blockedAttemptsSession: totalBlockedCount,
    securityHeadersEnabled: true,
    compressionEnabled: true,
    compressedResponsesCount,
    rbacRoles: ['admin', 'technician', 'receptionist'],
    rbacRejectedCount,
    sessionSecretEphemeral: SESSION_SECRET_IS_EPHEMERAL,
    sessionSecretSource: SESSION_SECRET_SOURCE,
    installLocked: Boolean(lockInfo),
    installLockInfo: lockInfo,
    cryptoArchitecture: {
      passwords: 'Argon2id (@node-rs/argon2)',
      sessions: `Ed25519 (EdDSA · jose · ${ED25519_KEY_SOURCE})`,
      dbEncryption: 'AES-256-GCM authentifié (HKDF-SHA256)',
      webhooks: 'HMAC-SHA512 + Anti-rejeu ≤ 5 min',
      clientBoundary: 'Zéro secret navigateur (HTTPS + Cookie HttpOnly/SameSite=None)',
      replayBlockedCount,
      activeReplayNonces: seenWebhookNonces.size,
      maxReplayWindowSec: WEBHOOK_MAX_AGE_SEC,
    },
    headersActive: [
      'Content-Security-Policy (frame-ancestors)',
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
