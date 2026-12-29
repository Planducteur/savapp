/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { execFileSync } from 'child_process';
import AdmZip from 'adm-zip';
import QRCode from 'qrcode';
import { importPKCS8, SignJWT } from 'jose';
import { CONFIG_DIR, resolveSessionSecretInfo, validatePrefix } from '../config/constants';
import {
  AuthenticatedActor,
  canActorAccessClient,
  currentDbConfig,
  mapClientRow,
  openConnection,
  ph,
  qId,
  requireDbAuthIfUsersExist,
  requireRole,
  requireScope,
} from '../classes/DatabaseManager';
import { createRateLimiter, isTrustProxyEnabled, requireCsrfToken } from '../classes/SecurityGuard';
import { safeJsonParse } from '../classes/ZipUtils';
import { logger } from '../classes/Logger';

const walletLimiter = createRateLimiter({
  name: 'wallet_api',
  windowMs: 60 * 1000,
  maxRequests: 45,
  blockDurationMs: 2 * 60 * 1000,
});

const SAFE_LOYALTY_CODE_RE = /^SAV-CLI-[A-Z0-9]{4,24}$/;
const PASS_TOKEN_TTL_SECONDS = 365 * 24 * 60 * 60; // 1 year

interface LoyaltyPassPayload {
  v: 1;
  clientId?: string;
  code: string;
  holderName: string;
  shopName: string;
  points: number;
  pointsExpiresAt?: string | null;
  exp: number;
}

function sanitizeIsoDateOnly(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const ms = Date.parse(`${match[1]}T00:00:00Z`);
  return Number.isFinite(ms) ? match[1] : null;
}

function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || fallback).slice(0, maxLen);
}

function sanitizeLoyaltyCode(raw: unknown): string | null {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^\*+|\*+$/g, '')
    .toUpperCase();
  if (!SAFE_LOYALTY_CODE_RE.test(cleaned)) return null;
  return cleaned;
}

function buildCanonicalLoyaltyCode(clientId: string): string {
  const alnum = String(clientId || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const suffix = alnum.slice(-8) || '00000000';
  return `SAV-CLI-${suffix}`;
}

interface VerifiedLoyaltyData {
  clientId: string;
  code: string;
  holderName: string;
  shopName: string;
  points: number;
}

class WalletLookupError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function resolveVerifiedLoyaltyFromDb(
  body: any,
  actor?: AuthenticatedActor
): Promise<VerifiedLoyaltyData> {
  if (!currentDbConfig.host || !currentDbConfig.database || !currentDbConfig.user) {
    throw new WalletLookupError(
      503,
      'Base de données non connectée : impossible de vérifier le solde de fidélité côté serveur.'
    );
  }

  const rawClientId = String(body?.clientId ?? '').trim();
  const code = body?.code ? sanitizeLoyaltyCode(body.code) : null;

  if (!rawClientId && !code) {
    throw new WalletLookupError(400, 'Identifiant client ou code carte de fidélité invalide.');
  }
  if (rawClientId.length > 64) {
    throw new WalletLookupError(400, 'Identifiant client invalide.');
  }

  const p = validatePrefix(currentDbConfig.prefix);
  const db = await openConnection(currentDbConfig);
  try {
    const clientsTable = qId(db.engine, `${p}clients`);
    let matchedRow: any = null;

    if (rawClientId) {
      const sql = `SELECT ${qId(db.engine, 'id_client')}, ${qId(db.engine, 'civility')}, ${qId(db.engine, 'firstname')}, ${qId(db.engine, 'lastname')}, ${qId(db.engine, 'company')}, ${qId(db.engine, 'loyalty_points')}, ${qId(db.engine, 'archived')}, ${qId(db.engine, 'is_anonymized')}, ${qId(db.engine, 'extra_json')} FROM ${clientsTable} WHERE ${qId(db.engine, 'id_client')} = ${ph(db.engine, 1)} LIMIT 1`;
      const rows = await db.query(sql, [rawClientId]);
      matchedRow = rows[0] || null;
    } else if (code) {
      const falseVal = db.engine === 'postgresql' ? 'FALSE' : '0';
      const sql = `SELECT ${qId(db.engine, 'id_client')}, ${qId(db.engine, 'civility')}, ${qId(db.engine, 'firstname')}, ${qId(db.engine, 'lastname')}, ${qId(db.engine, 'company')}, ${qId(db.engine, 'loyalty_points')}, ${qId(db.engine, 'archived')}, ${qId(db.engine, 'is_anonymized')}, ${qId(db.engine, 'extra_json')} FROM ${clientsTable} WHERE ${qId(db.engine, 'archived')} = ${falseVal}`;
      const rows = await db.query(sql);
      const compactTarget = code.replace(/[^A-Z0-9]/g, '');
      for (const row of rows) {
        const id = String(row.id_client || '');
        const canonical = buildCanonicalLoyaltyCode(id);
        const legacy = `SAV-CLI-${id.slice(-8).toUpperCase()}`;
        if (
          code === canonical ||
          code === legacy ||
          compactTarget === canonical.replace(/[^A-Z0-9]/g, '') ||
          compactTarget === legacy.replace(/[^A-Z0-9]/g, '')
        ) {
          matchedRow = row;
          break;
        }
      }
    }

    if (!matchedRow) {
      throw new WalletLookupError(404, 'Client introuvable.');
    }

    const client = mapClientRow(matchedRow);
    if (client.archived || client.anonymized) {
      throw new WalletLookupError(404, 'Client archivé ou anonymisé.');
    }

    if (actor) {
      const allowed = await canActorAccessClient(db, p, actor, String(client.id));
      if (!allowed) {
        throw new WalletLookupError(403, 'Accès interdit à ce client.');
      }
    }

    let shopName = 'Atelier SAV';
    try {
      const cfgTable = qId(db.engine, `${p}configuration`);
      const cfgRows = await db.query(
        `SELECT ${qId(db.engine, 'name')}, ${qId(db.engine, 'value')} FROM ${cfgTable} WHERE ${qId(db.engine, 'name')} IN (${ph(db.engine, 1)}, ${ph(db.engine, 2)})`,
        ['SAV_SHOP_INFO_JSON', 'SAV_SHOP_NAME']
      );
      const infoRow = cfgRows.find((r: any) => r.name === 'SAV_SHOP_INFO_JSON');
      const nameRow = cfgRows.find((r: any) => r.name === 'SAV_SHOP_NAME');
      const parsedInfo = infoRow?.value ? safeJsonParse<any>(infoRow.value, null) : null;
      shopName = sanitizeText(parsedInfo?.name || nameRow?.value, 'Atelier SAV', 64);
    } catch {
      shopName = 'Atelier SAV';
    }

    const holderName = sanitizeText(
      [client.civility, client.firstName, client.lastName].filter(Boolean).join(' ').trim() || client.company,
      'Client Fidèle',
      64
    );

    return {
      clientId: String(client.id),
      code: buildCanonicalLoyaltyCode(String(client.id)),
      holderName,
      shopName,
      points: sanitizePoints(client.loyaltyPoints),
    };
  } finally {
    await db.end().catch(() => {});
  }
}

function sanitizePoints(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), 10_000_000);
}

function normalizePemFromEnv(raw: string | undefined): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (value.includes('-----BEGIN ')) {
    return value.replace(/\\n/g, '\n');
  }
  // Support referencing a PEM file strictly inside CONFIG_DIR
  const resolved = path.resolve(CONFIG_DIR, value);
  if (!resolved.startsWith(CONFIG_DIR + path.sep)) {
    return '';
  }
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return fs.readFileSync(resolved, 'utf8').trim();
    }
  } catch {
    return '';
  }
  return '';
}

function getWalletSigningKey(): Buffer {
  const { secret } = resolveSessionSecretInfo();
  return crypto.createHmac('sha256', secret).update('savapp-wallet-pass-v1').digest();
}

function signMobilePassToken(payload: LoyaltyPassPayload): string {
  const bodyB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getWalletSigningKey())
    .update(bodyB64)
    .digest('base64url');
  return `${bodyB64}.${sigB64}`;
}

function verifyMobilePassToken(token: string): LoyaltyPassPayload | null {
  const trimmed = String(token || '').trim();
  if (!trimmed || trimmed.length > 2048) return null;
  const parts = trimmed.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getWalletSigningKey())
    .update(bodyB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (providedSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as Partial<LoyaltyPassPayload>;
    if (parsed.v !== 1) return null;
    const code = sanitizeLoyaltyCode(parsed.code);
    if (!code) return null;
    if (!Number.isFinite(parsed.exp) || Number(parsed.exp) < Math.floor(Date.now() / 1000)) {
      return null;
    }
    const clientId =
      typeof parsed.clientId === 'string' && /^[a-zA-Z0-9._:-]{1,64}$/.test(parsed.clientId.trim())
        ? parsed.clientId.trim()
        : undefined;
    return {
      v: 1,
      clientId,
      code,
      holderName: sanitizeText(parsed.holderName, 'Client Fidèle', 64),
      shopName: sanitizeText(parsed.shopName, 'Atelier SAV', 64),
      points: sanitizePoints(parsed.points),
      pointsExpiresAt: sanitizeIsoDateOnly(parsed.pointsExpiresAt),
      exp: Math.floor(Number(parsed.exp)),
    };
  } catch {
    return null;
  }
}

function resolvePublicBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('APP_URL doit être explicitement configuré en production.');
  }
  const trustProxy = isTrustProxyEnabled(req);
  const forwardedProto = trustProxy
    ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
    : '';
  const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';
  const rawHost = trustProxy
    ? req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000'
    : req.headers.host || 'localhost:3000';
  const host = String(rawHost)
    .split(',')[0]
    .trim()
    .replace(/[^a-zA-Z0-9.:[\]-]/g, '');
  return `${proto}://${host}`;
}

function getProviderConfiguration() {
  const applePassTypeId = (process.env.APPLE_WALLET_PASS_TYPE_ID || '').trim();
  const appleTeamId = (process.env.APPLE_WALLET_TEAM_ID || '').trim();
  const appleCertPem = normalizePemFromEnv(process.env.APPLE_WALLET_CERT_PEM);
  const appleKeyPem = normalizePemFromEnv(process.env.APPLE_WALLET_KEY_PEM);
  const appleWwdrPem = normalizePemFromEnv(process.env.APPLE_WALLET_WWDR_PEM);
  const applePassphrase = process.env.APPLE_WALLET_KEY_PASSPHRASE || '';
  const appleReady = Boolean(applePassTypeId && appleTeamId && appleCertPem && appleKeyPem && appleWwdrPem);

  const googleIssuerId = (process.env.GOOGLE_WALLET_ISSUER_ID || '').trim();
  const googleServiceEmail = (process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL || '').trim();
  const googlePrivateKeyPem = normalizePemFromEnv(process.env.GOOGLE_WALLET_PRIVATE_KEY);
  const googleReady = Boolean(googleIssuerId && googleServiceEmail && googlePrivateKeyPem);

  const samsungPartnerCode = (process.env.SAMSUNG_WALLET_PARTNER_CODE || '').trim();
  const samsungCardId = (process.env.SAMSUNG_WALLET_CARD_ID || '').trim();
  const samsungCertId = (process.env.SAMSUNG_WALLET_CERTIFICATE_ID || '').trim();
  const samsungPrivateKeyPem = normalizePemFromEnv(process.env.SAMSUNG_WALLET_PRIVATE_KEY);
  const samsungReady = Boolean(samsungPartnerCode && samsungCardId && samsungCertId && samsungPrivateKeyPem);

  return {
    apple: {
      ready: appleReady,
      passTypeId: applePassTypeId,
      teamId: appleTeamId,
      certPem: appleCertPem,
      keyPem: appleKeyPem,
      wwdrPem: appleWwdrPem,
      passphrase: applePassphrase,
    },
    google: {
      ready: googleReady,
      issuerId: googleIssuerId,
      serviceEmail: googleServiceEmail,
      privateKeyPem: googlePrivateKeyPem,
    },
    samsung: {
      ready: samsungReady,
      partnerCode: samsungPartnerCode,
      cardId: samsungCardId,
      certId: samsungCertId,
      privateKeyPem: samsungPrivateKeyPem,
    },
  };
}

// Pure Node PNG generator (for Apple Wallet icon.png / logo.png) using built-in zlib
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createSolidCardPng(width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 4;
  const raw = Buffer.alloc(rowStride * height);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.28;

  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const t = x / Math.max(width - 1, 1);
      // Dark slate (#0f172a) to deep rose (#4c0519) gradient
      let r = Math.round(15 + (76 - 15) * t);
      let g = Math.round(23 + (5 - 23) * t);
      let b = Math.round(42 + (25 - 42) * t);
      const a = 255;

      // Soft rose center diamond badge
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      if (dx + dy <= maxR) {
        r = 244;
        g = 63;
        b = 94;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildApplePkpassBuffer(opts: {
  code: string;
  holderName: string;
  shopName: string;
  points: number;
  passTypeId: string;
  teamId: string;
  certPem: string;
  keyPem: string;
  wwdrPem: string;
  passphrase: string;
}): Buffer {
  const discountEuro = `${Math.floor(opts.points / 20)},00 €`;
  const passJson = JSON.stringify({
    formatVersion: 1,
    passTypeIdentifier: opts.passTypeId,
    serialNumber: opts.code,
    teamIdentifier: opts.teamId,
    organizationName: opts.shopName,
    description: `Carte de fidélité ${opts.shopName}`,
    logoText: opts.shopName,
    foregroundColor: 'rgb(255, 255, 255)',
    backgroundColor: 'rgb(15, 23, 42)',
    labelColor: 'rgb(253, 164, 175)',
    barcode: {
      message: opts.code,
      format: 'PKBarcodeFormatCode128',
      messageEncoding: 'iso-8859-1',
      altText: opts.code,
    },
    barcodes: [
      {
        message: opts.code,
        format: 'PKBarcodeFormatCode128',
        messageEncoding: 'iso-8859-1',
        altText: opts.code,
      },
    ],
    storeCard: {
      headerFields: [
        {
          key: 'points',
          label: 'POINTS',
          value: `${opts.points} pts`,
        },
      ],
      primaryFields: [
        {
          key: 'holder',
          label: 'TITULAIRE',
          value: opts.holderName,
        },
      ],
      secondaryFields: [
        {
          key: 'discount',
          label: 'REMISE DISPONIBLE',
          value: discountEuro,
        },
        {
          key: 'code',
          label: 'CODE CARTE',
          value: opts.code,
        },
      ],
      backFields: [
        {
          key: 'info',
          label: 'Comment utiliser ma carte',
          value:
            'Présentez ce code-barres en caisse ou lors de votre dépôt en atelier pour cumuler des points et déduire vos remises.',
        },
      ],
    },
  });

  const files: Record<string, Buffer> = {
    'pass.json': Buffer.from(passJson, 'utf8'),
    'icon.png': createSolidCardPng(29, 29),
    'icon@2x.png': createSolidCardPng(58, 58),
    'logo.png': createSolidCardPng(160, 50),
  };

  const manifest: Record<string, string> = {};
  for (const [name, buf] of Object.entries(files)) {
    manifest[name] = crypto.createHash('sha1').update(buf).digest('hex');
  }
  const manifestBuf = Buffer.from(JSON.stringify(manifest), 'utf8');

  // Sign manifest.json with OpenSSL CMS/PKCS#7 detached DER signature inside an isolated temp dir
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'savapp-pkpass-'));
  try {
    fs.chmodSync(tmpDir, 0o700);
    const certPath = path.join(tmpDir, 'cert.pem');
    const keyPath = path.join(tmpDir, 'key.pem');
    const wwdrPath = path.join(tmpDir, 'wwdr.pem');
    const manifestPath = path.join(tmpDir, 'manifest.json');
    const sigPath = path.join(tmpDir, 'signature');

    fs.writeFileSync(certPath, opts.certPem, { mode: 0o600 });
    fs.writeFileSync(keyPath, opts.keyPem, { mode: 0o600 });
    fs.writeFileSync(wwdrPath, opts.wwdrPem, { mode: 0o600 });
    fs.writeFileSync(manifestPath, manifestBuf, { mode: 0o600 });

    const args = [
      'smime',
      '-binary',
      '-sign',
      '-certfile',
      wwdrPath,
      '-signer',
      certPath,
      '-inkey',
      keyPath,
      '-in',
      manifestPath,
      '-out',
      sigPath,
      '-outform',
      'DER',
      '-nodetach',
    ];
    const execEnv: NodeJS.ProcessEnv = { ...process.env };
    if (opts.passphrase) {
      args.push('-passin', 'env:savapp_APPLE_KEY_PASS');
      execEnv.savapp_APPLE_KEY_PASS = opts.passphrase;
    }

    execFileSync('openssl', args, {
      env: execEnv,
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 10_000,
    });

    const signatureBuf = fs.readFileSync(sigPath);
    const zip = new AdmZip();
    for (const [name, buf] of Object.entries(files)) {
      zip.addFile(name, buf);
    }
    zip.addFile('manifest.json', manifestBuf);
    zip.addFile('signature', signatureBuf);
    return zip.toBuffer();
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup error
    }
  }
}

export function registerWalletRoutes(app: Express): void {
  // Public status (booleans only — never exposes secrets or IDs)
  app.get('/api/v1/wallet/status', walletLimiter, (_req: Request, res: Response) => {
    const cfg = getProviderConfiguration();
    res.json({
      success: true,
      providers: {
        apple: cfg.apple.ready,
        google: cfg.google.ready,
        samsung: cfg.samsung.ready,
      },
    });
  });

  // Public signed mobile loyalty card verification
  app.get('/api/v1/wallet/verify', walletLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const token = String(req.query.token || '');
    const payload = verifyMobilePassToken(token);
    if (!payload) {
      res.status(400).json({
        success: false,
        message: 'Lien de carte de fidélité invalide ou expiré.',
      });
      return;
    }
    let effective = payload;
    if (currentDbConfig.connected && currentDbConfig.host && currentDbConfig.database && currentDbConfig.user) {
      try {
        const fresh = await resolveVerifiedLoyaltyFromDb({
          clientId: payload.clientId,
          code: payload.code,
        });
        if (
          (payload.clientId && fresh.clientId !== payload.clientId) ||
          fresh.code !== payload.code
        ) {
          res.status(403).json({
            success: false,
            code: 'CLIENT_ACCESS_DENIED',
            message: 'Le lien de carte ne correspond plus à ce client.',
          });
          return;
        }
        effective = {
          ...payload,
          clientId: fresh.clientId,
          code: fresh.code,
          holderName: fresh.holderName,
          shopName: fresh.shopName,
          points: fresh.points,
        };
      } catch (err: any) {
        if (err instanceof WalletLookupError && (err.status === 404 || err.status === 403)) {
          res.status(err.status).json({
            success: false,
            message:
              err.status === 404
                ? 'Carte de fidélité révoquée ou client introuvable.'
                : err.message,
          });
          return;
        }
      }
    }
    const discountEuro = `${Math.floor(effective.points / 20)},00 €`;
    res.json({
      success: true,
      card: {
        code: effective.code,
        holderName: effective.holderName,
        shopName: effective.shopName,
        points: effective.points,
        pointsExpiresAt: effective.pointsExpiresAt || null,
        discountEuro,
      },
    });
  });

  // Generate signed mobile web pass link + QR code (always works without external certificates)
  app.post(
    '/api/v1/wallet/link',
    walletLimiter,
    requireDbAuthIfUsersExist,
    requireScope('clients:read'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      let verified: VerifiedLoyaltyData;
      try {
        verified = await resolveVerifiedLoyaltyFromDb(req.body, actor);
      } catch (err: any) {
        if (err instanceof WalletLookupError) {
          res.status(err.status).json({ success: false, message: err.message });
          return;
        }
        logger.info('WALLET_LOOKUP_ERROR', `Erreur vérification fidélité /link: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({ success: false, message: 'Erreur lors de la vérification du compte client.' });
        return;
      }

      const pointsExpiresAt = sanitizeIsoDateOnly(req.body?.pointsExpiresAt);

      const token = signMobilePassToken({
        v: 1,
        clientId: verified.clientId,
        code: verified.code,
        holderName: verified.holderName,
        shopName: verified.shopName,
        points: verified.points,
        pointsExpiresAt,
        exp: Math.floor(Date.now() / 1000) + PASS_TOKEN_TTL_SECONDS,
      });

      try {
        const baseUrl = resolvePublicBaseUrl(req);
        const url = `${baseUrl}/?card=${encodeURIComponent(token)}`;
        const qrDataUrl = await QRCode.toDataURL(url, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        res.json({ success: true, url, token, qrDataUrl });
      } catch (err) {
        logger.info('WALLET_QR_ERROR', `Impossible de générer le QR code fidélité: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({ success: false, message: 'Erreur de génération du QR code.' });
      }
    }
  );

  // Helper: Generate Google Wallet RS256 Save URL
  const createGoogleSaveUrl = async (payload: {
    code: string;
    holderName: string;
    shopName: string;
    points: number;
    origin: string;
  }): Promise<string | null> => {
    const cfg = getProviderConfiguration().google;
    if (!cfg.ready) return null;
    const privateKey = await importPKCS8(cfg.privateKeyPem, 'RS256');
    const safeIssuer = cfg.issuerId.replace(/[^0-9A-Za-z._-]/g, '');
    const classId = `${safeIssuer}.savapp_loyalty_default`;
    const objectId = `${safeIssuer}.${payload.code.replace(/[^A-Za-z0-9._-]/g, '_')}`;
    const now = Math.floor(Date.now() / 1000);

    const jwt = await new SignJWT({
      typ: 'savetowallet',
      origins: [payload.origin],
      payload: {
        loyaltyClasses: [
          {
            id: classId,
            issuerName: payload.shopName,
            programName: `Fidélité ${payload.shopName}`,
            reviewStatus: 'UNDER_REVIEW',
            hexBackgroundColor: '#0f172a',
          },
        ],
        loyaltyObjects: [
          {
            id: objectId,
            classId,
            state: 'ACTIVE',
            accountId: payload.code,
            accountName: payload.holderName,
            barcode: {
              type: 'CODE_39',
              value: payload.code,
              alternateText: payload.code,
            },
            loyaltyPoints: {
              label: 'Points',
              balance: { int: payload.points },
            },
            secondaryLoyaltyPoints: {
              label: 'Remise',
              balance: { string: `${Math.floor(payload.points / 20)},00 €` },
            },
          },
        ],
      },
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(cfg.serviceEmail)
      .setAudience('google')
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign(privateKey);

    return `https://pay.google.com/gp/v/save/${jwt}`;
  };

  // Helper: Generate Samsung Wallet RS256 Add-to-Wallet URL
  const createSamsungSaveUrl = async (payload: {
    code: string;
    holderName: string;
    shopName: string;
    points: number;
  }): Promise<string | null> => {
    const cfg = getProviderConfiguration().samsung;
    if (!cfg.ready) return null;
    const privateKey = await importPKCS8(cfg.privateKeyPem, 'RS256');
    const utc = Date.now();
    const jws = await new SignJWT({
      card: {
        type: 'loyalty',
        subType: 'others',
        data: [
          {
            refId: payload.code,
            createdAt: utc,
            updatedAt: utc,
            language: 'fr',
            attributes: {
              title: `Fidélité ${payload.shopName}`,
              providerName: payload.shopName,
              memberName: payload.holderName,
              memberNumber: payload.code,
              point: String(payload.points),
              barcodeValue: payload.code,
              barcodeFormat: 'CODE_39',
              barcodeAltText: payload.code,
            },
          },
        ],
      },
    })
      .setProtectedHeader({
        cty: 'CARD',
        ver: 3,
        certificateId: cfg.certId,
        partnerId: cfg.partnerCode,
        cardId: cfg.cardId,
        utc,
        alg: 'RS256',
      })
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    return `https://pay.samsung.com/wallet/add?cdata=${encodeURIComponent(jws)}`;
  };

  // Public customer-facing token routes (no staff login required; strictly HMAC-verified + live DB active check)
  app.get('/api/v1/wallet/pass/:provider', walletLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    const provider = String(req.params.provider || '').toLowerCase();
    if (provider !== 'apple' && provider !== 'google' && provider !== 'samsung') {
      res.status(404).json({ success: false, message: 'Portefeuille inconnu.' });
      return;
    }
    const rawPayload = verifyMobilePassToken(String(req.query.token || ''));
    if (!rawPayload) {
      res.status(400).json({ success: false, message: 'Lien de carte invalide ou expiré.' });
      return;
    }
    let payload = rawPayload;
    if (currentDbConfig.connected && currentDbConfig.host && currentDbConfig.database && currentDbConfig.user) {
      try {
        const fresh = await resolveVerifiedLoyaltyFromDb({
          clientId: rawPayload.clientId,
          code: rawPayload.code,
        });
        if (
          (rawPayload.clientId && fresh.clientId !== rawPayload.clientId) ||
          fresh.code !== rawPayload.code
        ) {
          res.status(403).json({
            success: false,
            code: 'CLIENT_ACCESS_DENIED',
            message: 'Le lien de carte ne correspond plus à ce client.',
          });
          return;
        }
        payload = {
          ...rawPayload,
          clientId: fresh.clientId,
          code: fresh.code,
          holderName: fresh.holderName,
          shopName: fresh.shopName,
          points: fresh.points,
        };
      } catch (err: any) {
        if (err instanceof WalletLookupError && (err.status === 404 || err.status === 403)) {
          res.status(err.status).json({
            success: false,
            message:
              err.status === 404
                ? 'Carte de fidélité révoquée ou client introuvable.'
                : err.message,
          });
          return;
        }
      }
    }

    try {
      if (provider === 'apple') {
        const cfg = getProviderConfiguration().apple;
        if (!cfg.ready) {
          res.json({ success: true, configured: false, provider: 'apple' });
          return;
        }
        const pkpass = buildApplePkpassBuffer({
          code: payload.code,
          holderName: payload.holderName,
          shopName: payload.shopName,
          points: payload.points,
          passTypeId: cfg.passTypeId,
          teamId: cfg.teamId,
          certPem: cfg.certPem,
          keyPem: cfg.keyPem,
          wwdrPem: cfg.wwdrPem,
          passphrase: cfg.passphrase,
        });
        const safeFilename = `carte-fidelite-${payload.code.toLowerCase()}.pkpass`;
        res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(pkpass);
        return;
      }

      if (provider === 'google') {
        const saveUrl = await createGoogleSaveUrl({
          ...payload,
          origin: resolvePublicBaseUrl(req),
        });
        if (!saveUrl) {
          res.json({ success: true, configured: false, provider: 'google' });
          return;
        }
        res.json({ success: true, configured: true, provider: 'google', saveUrl });
        return;
      }

      const saveUrl = await createSamsungSaveUrl(payload);
      if (!saveUrl) {
        res.json({ success: true, configured: false, provider: 'samsung' });
        return;
      }
      res.json({ success: true, configured: true, provider: 'samsung', saveUrl });
    } catch (err) {
      logger.info('WALLET_PASS_ERROR', `Erreur génération pass ${provider}: ${(err as Error)?.message || 'erreur'}`);
      res.status(500).json({
        success: false,
        message: 'Impossible de générer le pass mobile pour le moment.',
      });
    }
  });

  // Google Wallet RS256 Save-to-Wallet JWT link (staff)
  app.post(
    '/api/v1/wallet/google',
    walletLimiter,
    requireDbAuthIfUsersExist,
    requireScope('clients:read'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      let verified: VerifiedLoyaltyData;
      try {
        verified = await resolveVerifiedLoyaltyFromDb(req.body, actor);
      } catch (err: any) {
        if (err instanceof WalletLookupError) {
          res.status(err.status).json({ success: false, message: err.message });
          return;
        }
        logger.info('WALLET_LOOKUP_ERROR', `Erreur vérification fidélité /google: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({ success: false, message: 'Erreur lors de la vérification du compte client.' });
        return;
      }

      try {
        const saveUrl = await createGoogleSaveUrl({
          code: verified.code,
          holderName: verified.holderName,
          shopName: verified.shopName,
          points: verified.points,
          origin: resolvePublicBaseUrl(req),
        });
        if (!saveUrl) {
          res.json({
            success: true,
            configured: false,
            provider: 'google',
            message:
              "Le compte marchand Google Wallet n'est pas encore configuré sur le serveur. Le client peut déjà ajouter sa carte manuellement dans Google Wallet.",
          });
          return;
        }
        res.json({ success: true, configured: true, provider: 'google', saveUrl });
      } catch (err) {
        logger.info('WALLET_GOOGLE_ERROR', `Signature Google Wallet impossible: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({
          success: false,
          message: 'Configuration Google Wallet invalide sur le serveur.',
        });
      }
    }
  );

  // Samsung Wallet RS256 Add-to-Wallet JWS link (staff)
  app.post(
    '/api/v1/wallet/samsung',
    walletLimiter,
    requireDbAuthIfUsersExist,
    requireScope('clients:read'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      let verified: VerifiedLoyaltyData;
      try {
        verified = await resolveVerifiedLoyaltyFromDb(req.body, actor);
      } catch (err: any) {
        if (err instanceof WalletLookupError) {
          res.status(err.status).json({ success: false, message: err.message });
          return;
        }
        logger.info('WALLET_LOOKUP_ERROR', `Erreur vérification fidélité /samsung: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({ success: false, message: 'Erreur lors de la vérification du compte client.' });
        return;
      }

      try {
        const saveUrl = await createSamsungSaveUrl({
          code: verified.code,
          holderName: verified.holderName,
          shopName: verified.shopName,
          points: verified.points,
        });
        if (!saveUrl) {
          res.json({
            success: true,
            configured: false,
            provider: 'samsung',
            message:
              "Le compte partenaire Samsung Wallet n'est pas encore configuré sur le serveur. Le client peut déjà ajouter sa carte manuellement dans Samsung Wallet.",
          });
          return;
        }
        res.json({ success: true, configured: true, provider: 'samsung', saveUrl });
      } catch (err) {
        logger.info('WALLET_SAMSUNG_ERROR', `Signature Samsung Wallet impossible: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({
          success: false,
          message: 'Configuration Samsung Wallet invalide sur le serveur.',
        });
      }
    }
  );

  // Apple Wallet signed .pkpass download
  app.post(
    '/api/v1/wallet/apple',
    walletLimiter,
    requireDbAuthIfUsersExist,
    requireScope('clients:read'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      let verified: VerifiedLoyaltyData;
      try {
        verified = await resolveVerifiedLoyaltyFromDb(req.body, actor);
      } catch (err: any) {
        if (err instanceof WalletLookupError) {
          res.status(err.status).json({ success: false, message: err.message });
          return;
        }
        logger.info('WALLET_LOOKUP_ERROR', `Erreur vérification fidélité /apple: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({ success: false, message: 'Erreur lors de la vérification du compte client.' });
        return;
      }

      const cfg = getProviderConfiguration().apple;
      if (!cfg.ready) {
        res.json({
          success: true,
          configured: false,
          provider: 'apple',
          message:
            "Le certificat Apple Developer Pass Type ID n'est pas encore configuré sur le serveur. Utilisez le lien mobile (écran d'accueil iPhone) ou la carte PNG.",
        });
        return;
      }

      try {
        const pkpass = buildApplePkpassBuffer({
          code: verified.code,
          holderName: verified.holderName,
          shopName: verified.shopName,
          points: verified.points,
          passTypeId: cfg.passTypeId,
          teamId: cfg.teamId,
          certPem: cfg.certPem,
          keyPem: cfg.keyPem,
          wwdrPem: cfg.wwdrPem,
          passphrase: cfg.passphrase,
        });
        const safeFilename = `carte-fidelite-${verified.code.toLowerCase()}.pkpass`;
        res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(pkpass);
      } catch (err) {
        logger.info('WALLET_APPLE_ERROR', `Génération .pkpass impossible: ${(err as Error)?.message || 'erreur'}`);
        res.status(500).json({
          success: false,
          message: 'Configuration certificat Apple Wallet invalide sur le serveur.',
        });
      }
    }
  );
}
