/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import zlib from 'zlib';
import { Request, Response, NextFunction } from 'express';
import { SESSION_SECRET } from '../config/constants';
import { logger } from './Logger';

export interface SessionPayload {
  sub: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

export function issueAuthToken(user: { id: string; email: string; role: string }): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAuthToken(token: string): SessionPayload | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function encryptSecret(plaintext: string): string {
  const key = crypto.createHash('sha256').update(SESSION_SECRET).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(encoded: string): string | null {
  try {
    const parts = String(encoded || '').split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = crypto.createHash('sha256').update(SESSION_SECRET).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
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

export function resolveCsrfSubject(req: Request, res?: Response): string {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const session = bearer ? verifyAuthToken(bearer) : null;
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

export function requireCsrfToken(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }
  const token = String(req.headers['x-csrf-token'] || '');
  const subject = resolveCsrfSubject(req);
  if (!token || !verifyCsrfToken(token, subject, req)) {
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

export function resetRateLimiters(): void {
  rateBuckets.clear();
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
    if (BLOCKED_PATH_PREFIXES.some((pref) => cleanPath === pref || cleanPath.startsWith(`${pref}/`))) {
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
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Content-Length', compressed.length);
        return res.send(compressed);
      }

      const compressed = zlib.gzipSync(buf, { level: 6 });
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
  return {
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
    blockedAttemptsSession: totalBlockedCount,
    activeTrackedBuckets: rateBuckets.size,
  };
}
