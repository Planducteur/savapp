/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Express, Request, Response } from 'express';
import fs from 'fs';
import net from 'net';
import nodemailer from 'nodemailer';
import {
  currentDbConfig,
  openConnection,
  qId,
  readConfigEntry,
  requireAuthIfDbUsersExistOptional,
  requireDbAuthIfUsersExist,
  requireRole,
  requireScope,
  upsertConfigEntry,
} from '../classes/DatabaseManager';
import { validatePrefix } from '../config/constants';
import { logger } from '../classes/Logger';
import {
  createRateLimiter,
  decryptDbField,
  decryptSecret,
  encryptSecret,
  extractClientIp,
  isBlockedIpAddress,
  requireCsrfToken,
} from '../classes/SecurityGuard';
import dns from 'dns';

export type EmailTransportMode = 'smtp' | 'sendmail' | 'brevo' | 'resend';

interface RuntimeEmailConfig {
  mode: EmailTransportMode;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  apiKey: string;
  fromEmail: string;
  fromName: string;
}

let runtimeEmailConfig: RuntimeEmailConfig | null = null;
let runtimeEmailPartialPublic: Partial<RuntimeEmailConfig> | null = null;
let dbHydratedKey = '';

async function persistEmailConfigToDb(cfg: RuntimeEmailConfig): Promise<boolean> {
  if (!currentDbConfig.connected) return false;
  let db = null;
  try {
    db = await openConnection(currentDbConfig);
    const publicSettings = {
      mode: cfg.mode,
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      user: cfg.user,
      fromEmail: cfg.fromEmail,
      fromName: cfg.fromName,
    };
    await upsertConfigEntry(db, currentDbConfig.prefix, 'SAV_EMAIL_SETTINGS_JSON', JSON.stringify(publicSettings));
    const secretPayload = JSON.stringify({ pass: cfg.pass || '', apiKey: cfg.apiKey || '' });
    await upsertConfigEntry(db, currentDbConfig.prefix, 'SAV_EMAIL_SECRET_ENC', encryptSecret(secretPayload));
    return true;
  } catch {
    return false;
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

async function hydrateEmailConfigFromDbIfConnected(): Promise<void> {
  if (!currentDbConfig.connected) return;
  const connFingerprint = `${currentDbConfig.host}:${currentDbConfig.database}:${currentDbConfig.prefix}`;
  if (runtimeEmailConfig && dbHydratedKey === connFingerprint) return;

  let db = null;
  try {
    db = await openConnection(currentDbConfig);
    const publicRaw = await readConfigEntry(db, currentDbConfig.prefix, 'SAV_EMAIL_SETTINGS_JSON');
    if (!publicRaw) {
      dbHydratedKey = connFingerprint;
      return;
    }
    const pub = JSON.parse(publicRaw);
    const secretEnc = await readConfigEntry(db, currentDbConfig.prefix, 'SAV_EMAIL_SECRET_ENC');
    let pass = '';
    let apiKey = '';
    if (secretEnc) {
      const dec = decryptSecret(secretEnc);
      if (dec) {
        try {
          const sec = JSON.parse(dec);
          pass = String(sec.pass || '');
          apiKey = String(sec.apiKey || '');
        } catch {
          // ignore malformed secret
        }
      }
    }

    const mode: EmailTransportMode =
      pub.mode === 'sendmail' || pub.mode === 'brevo' || pub.mode === 'resend' ? pub.mode : 'smtp';
    runtimeEmailPartialPublic = {
      mode,
      host: String(pub.host || ''),
      port: Number(pub.port || 587),
      secure: Boolean(pub.secure),
      user: String(pub.user || ''),
      fromEmail: String(pub.fromEmail || ''),
      fromName: String(pub.fromName || 'Atelier SAV'),
    };

    const hasRequiredSecret =
      mode === 'sendmail' ||
      ((mode === 'brevo' || mode === 'resend') && Boolean(apiKey)) ||
      (mode === 'smtp' && Boolean(pub.host) && Boolean(pub.user) && Boolean(pass));

    if (hasRequiredSecret) {
      runtimeEmailConfig = {
        mode,
        host: String(pub.host || ''),
        port: Number(pub.port || 587),
        secure: Boolean(pub.secure),
        user: String(pub.user || ''),
        pass,
        apiKey,
        fromEmail: String(pub.fromEmail || ''),
        fromName: String(pub.fromName || 'Atelier SAV'),
      };
    }
    dbHydratedKey = connFingerprint;
  } catch {
    // ignore DB hydration errors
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

const detectSendmailPath = (): string | null => {
  const candidates = ['/usr/sbin/sendmail', '/usr/lib/sendmail'];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore fs permission errors
    }
  }
  return null;
};

const isBlockedSmtpHost = (rawHost: string): boolean => {
  const host = rawHost.trim().toLowerCase();
  if (!host || host.length > 253) return true;
  if (host.includes('://') || /[\s/\\@?]/.test(host)) return true;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;

  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (a === 127 || a === 0 || a === 10) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  if (net.isIPv6(host)) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('::ffff:') ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd')
    ) {
      return true;
    }
  }
  return false;
};

const resolveSmtpSecure = (port: number, requestedSecure: boolean): boolean => {
  // Port 465 requires implicit TLS (secure: true); Port 587 uses STARTTLS (secure: false)
  if (port === 465) return true;
  if (port === 587 || port === 25) return false;
  return requestedSecure;
};

const getEffectiveEmailConfig = (): {
  config: RuntimeEmailConfig | null;
  source: 'runtime' | 'env' | 'sendmail_auto' | 'none';
  sendmailAvailable: boolean;
} => {
  const sendmailPath = detectSendmailPath();
  const sendmailAvailable = Boolean(sendmailPath);

  if (runtimeEmailConfig) {
    if (runtimeEmailConfig.mode === 'sendmail' && sendmailAvailable) {
      return { config: runtimeEmailConfig, source: 'runtime', sendmailAvailable };
    }
    if ((runtimeEmailConfig.mode === 'brevo' || runtimeEmailConfig.mode === 'resend') && runtimeEmailConfig.apiKey) {
      return { config: runtimeEmailConfig, source: 'runtime', sendmailAvailable };
    }
    if (runtimeEmailConfig.mode === 'smtp' && runtimeEmailConfig.host && runtimeEmailConfig.user && runtimeEmailConfig.pass) {
      return { config: runtimeEmailConfig, source: 'runtime', sendmailAvailable };
    }
  }

  // Env: Brevo API
  const envBrevoKey = String(process.env.BREVO_API_KEY || '').trim();
  const envFromEmail = String(process.env.SMTP_FROM_EMAIL || process.env.MAIL_FROM_EMAIL || '').trim();
  const envFromName = stripHeaderBreaks(process.env.SMTP_FROM_NAME || process.env.MAIL_FROM_NAME || 'Atelier SAV', 120).replace(
    /["<>]/g,
    ''
  );
  if (envBrevoKey && EMAIL_RE.test(envFromEmail)) {
    return {
      config: {
        mode: 'brevo',
        host: 'api.brevo.com',
        port: 443,
        secure: true,
        user: '',
        pass: '',
        apiKey: envBrevoKey,
        fromEmail: envFromEmail,
        fromName: envFromName,
      },
      source: 'env',
      sendmailAvailable,
    };
  }

  // Env: Resend API
  const envResendKey = String(process.env.RESEND_API_KEY || '').trim();
  if (envResendKey && EMAIL_RE.test(envFromEmail)) {
    return {
      config: {
        mode: 'resend',
        host: 'api.resend.com',
        port: 443,
        secure: true,
        user: '',
        pass: '',
        apiKey: envResendKey,
        fromEmail: envFromEmail,
        fromName: envFromName,
      },
      source: 'env',
      sendmailAvailable,
    };
  }

  // Env: SMTP
  const envHost = String(process.env.SMTP_HOST || '').trim();
  const envUser = String(process.env.SMTP_USER || '').trim();
  const envPass = String(process.env.SMTP_PASS || '').trim();
  if (envHost && envUser && envPass && !isBlockedSmtpHost(envHost)) {
    const port = Math.min(65535, Math.max(1, parseInt(String(process.env.SMTP_PORT || '587'), 10) || 587));
    const secureRaw = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
    const secure = resolveSmtpSecure(port, secureRaw === 'true' || secureRaw === '1');
    return {
      config: {
        mode: 'smtp',
        host: envHost,
        port,
        secure,
        user: envUser,
        pass: envPass,
        apiKey: '',
        fromEmail: envFromEmail || envUser,
        fromName: envFromName,
      },
      source: 'env',
      sendmailAvailable,
    };
  }

  // Auto-detect hosting Sendmail (like PrestaShop PHP mail() on Hostinger/OVH/VPS)
  if (sendmailAvailable) {
    const defaultFrom = EMAIL_RE.test(envFromEmail) ? envFromEmail : 'no-reply@atelier-sav.local';
    return {
      config: {
        mode: 'sendmail',
        host: 'localhost (sendmail)',
        port: 25,
        secure: false,
        user: '',
        pass: '',
        apiKey: '',
        fromEmail: defaultFrom,
        fromName: envFromName,
      },
      source: 'sendmail_auto',
      sendmailAvailable,
    };
  }

  return { config: null, source: 'none', sendmailAvailable };
};

const EMAIL_RE = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

const stripHeaderBreaks = (val: unknown, maxLen: number): string =>
  String(val || '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);

const escapeHtml = (str: string): string =>
  str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeFilename = (raw: unknown): string => {
  const base = String(raw || 'document.pdf')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '');
  return (base || 'document.pdf').slice(0, 120);
};

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME = new Set(['application/pdf', 'application/xml', 'text/xml', 'image/png']);
const BASE64_STRICT_RE = /^[A-Za-z0-9+/]+={0,2}$/;

const emailSendRateLimiter = createRateLimiter({
  name: 'email_send',
  windowMs: 10 * 60 * 1000,
  maxRequests: 10,
  blockDurationMs: 10 * 60 * 1000,
  keyFn: (req) => String((req as any).sessionUser?.sub || extractClientIp(req)),
});

function detectRealAttachmentMime(buf: Buffer): 'application/pdf' | 'application/xml' | 'image/png' | null {
  if (buf.length < 5) return null;
  // PNG magic bytes: \x89PNG\r\n\x1a\n
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // PDF magic bytes: %PDF-
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  // Check leading text for genuine XML (reject HTML/PHP/script/executable payloads)
  const sample = buf
    .subarray(0, Math.min(buf.length, 512))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  const sampleLower = sample.toLowerCase();
  if (
    sampleLower.startsWith('<?php') ||
    sampleLower.startsWith('<%') ||
    sampleLower.startsWith('<!doctype html') ||
    sampleLower.startsWith('<html') ||
    sampleLower.startsWith('<script') ||
    sampleLower.includes('<script')
  ) {
    return null;
  }
  if (sampleLower.startsWith('<?xml') || /^<[a-zA-Z_][a-zA-Z0-9_:.-]*(\s|>|\/)/.test(sample)) {
    return 'application/xml';
  }
  return null;
}

function getAllowedEmailDomains(): Set<string> {
  return new Set(
    String(process.env.savapp_EMAIL_ALLOWED_DOMAINS || '')
      .split(/[\s,]+/)
      .map((d) => d.trim().toLowerCase().replace(/^@+/, ''))
      .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d))
  );
}

async function isAllowedEmailRecipient(
  to: string,
  fromEmail: string
): Promise<{ allowed: boolean; status?: number; code?: string; message?: string }> {
  const normalized = to.trim().toLowerCase();
  const atIdx = normalized.lastIndexOf('@');
  if (atIdx <= 0 || atIdx === normalized.length - 1) {
    return { allowed: false, status: 400, code: 'INVALID_RECIPIENT', message: 'Adresse e-mail du destinataire invalide.' };
  }
  const domain = normalized.slice(atIdx + 1);

  if (fromEmail && normalized === fromEmail.trim().toLowerCase()) {
    return { allowed: true };
  }

  const allowedDomains = getAllowedEmailDomains();
  if (allowedDomains.has(domain)) {
    return { allowed: true };
  }

  if (!currentDbConfig.connected) {
    return {
      allowed: false,
      status: 503,
      code: 'NO_DB',
      message: 'Destinataire non vérifiable (base de données déconnectée).',
    };
  }

  let db = null;
  try {
    db = await openConnection(currentDbConfig);
    const p = validatePrefix(currentDbConfig.prefix);

    const userSql =
      db.engine === 'postgresql'
        ? `SELECT 1 FROM ${qId(db.engine, `${p}users`)} WHERE LOWER("email") = LOWER($1) LIMIT 1`
        : `SELECT 1 FROM ${qId(db.engine, `${p}users`)} WHERE LOWER(\`email\`) = LOWER(?) LIMIT 1`;
    const userRows = await db.query(userSql, [normalized]);
    if (userRows.length > 0) return { allowed: true };

    const clientSql =
      db.engine === 'postgresql'
        ? `SELECT "email" FROM ${qId(db.engine, `${p}clients`)}`
        : `SELECT \`email\` FROM ${qId(db.engine, `${p}clients`)}`;
    const clientRows = await db.query(clientSql);
    for (const row of clientRows) {
      const dec = decryptDbField(String(row?.email || '')).trim().toLowerCase();
      if (dec && dec === normalized) {
        return { allowed: true };
      }
    }

    return {
      allowed: false,
      status: 403,
      code: 'EMAIL_RECIPIENT_NOT_ALLOWED',
      message: "Destinataire non autorisé. Utilisez un client/utilisateur enregistré ou un domaine autorisé.",
    };
  } catch (err: any) {
    logger.security('WARN', 'EMAIL_RECIPIENT_CHECK_FAILED', `Échec vérification destinataire : ${String(err?.message || err)}`);
    return {
      allowed: false,
      status: 503,
      code: 'DB_CONNECTION_FAILED',
      message: 'Impossible de vérifier le destinataire pour le moment.',
    };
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

const classifyMailErrorCode = (err: unknown): 'UPSTREAM_TIMEOUT' | 'MAIL_PROVIDER_ERROR' => {
  const lower = String((err as any)?.message || err || '').toLowerCase();
  if (lower.includes('etimedout') || lower.includes('timeout') || lower.includes('aborterror')) {
    return 'UPSTREAM_TIMEOUT';
  }
  return 'MAIL_PROVIDER_ERROR';
};

const formatFriendlyMailError = (err: unknown): string => {
  const code = classifyMailErrorCode(err);
  if (code === 'UPSTREAM_TIMEOUT') {
    return 'UPSTREAM_TIMEOUT : Délai dépassé lors de la communication avec le service de messagerie.';
  }
  return 'MAIL_PROVIDER_ERROR : Le service de messagerie a refusé ou interrompu la requête.';
};

const createSmtpTransporter = (cfg: RuntimeEmailConfig) =>
  nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

const createSendmailTransporter = (sendmailPath: string) =>
  nodemailer.createTransport({
    sendmail: true,
    newline: 'unix',
    path: sendmailPath,
  });

async function verifyBrevoKey(apiKey: string): Promise<void> {
  const resp = await fetch('https://api.brevo.com/v3/account', {
    headers: { 'api-key': apiKey, accept: 'application/json' },
  });
  if (!resp.ok) {
    logger.security('WARN', 'BREVO_VERIFY_FAILED', `Clé API Brevo refusée (HTTP ${resp.status}).`);
    throw new Error('MAIL_PROVIDER_ERROR');
  }
}

async function verifyResendKey(apiKey: string): Promise<void> {
  const resp = await fetch('https://api.resend.com/domains', {
    headers: { Authorization: `Bearer ${apiKey}`, accept: 'application/json' },
  });
  if (!resp.ok) {
    logger.security('WARN', 'RESEND_VERIFY_FAILED', `Clé API Resend refusée (HTTP ${resp.status}).`);
    throw new Error('MAIL_PROVIDER_ERROR');
  }
}

async function sendViaEmailConfig(
  config: RuntimeEmailConfig,
  payload: {
    to: string;
    replyTo?: string;
    subject: string;
    text: string;
    html: string;
    attachments: Array<{ filename: string; contentBase64: string; contentType: string }>;
  }
): Promise<{ messageId?: string }> {
  const fromHeader = config.fromName ? `"${config.fromName}" <${config.fromEmail}>` : config.fromEmail;

  if (config.mode === 'brevo') {
    const body: Record<string, any> = {
      sender: { email: config.fromEmail, name: config.fromName || 'Atelier SAV' },
      to: [{ email: payload.to }],
      subject: payload.subject,
      textContent: payload.text,
      htmlContent: payload.html,
    };
    if (payload.replyTo) {
      body.replyTo = { email: payload.replyTo };
    }
    if (payload.attachments.length > 0) {
      body.attachment = payload.attachments.map((a) => ({
        name: a.filename,
        content: a.contentBase64,
      }));
    }
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      logger.security('WARN', 'BREVO_SEND_ERROR', `Erreur API Brevo (HTTP ${resp.status}) : ${String(data?.message || '').slice(0, 200)}`);
      throw new Error(`MAIL_PROVIDER_ERROR (HTTP ${resp.status})`);
    }
    return { messageId: data?.messageId };
  }

  if (config.mode === 'resend') {
    const body: Record<string, any> = {
      from: fromHeader,
      to: [payload.to],
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    };
    if (payload.replyTo) {
      body.reply_to = payload.replyTo;
    }
    if (payload.attachments.length > 0) {
      body.attachments = payload.attachments.map((a) => ({
        filename: a.filename,
        content: a.contentBase64,
      }));
    }
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      logger.security('WARN', 'RESEND_SEND_ERROR', `Erreur API Resend (HTTP ${resp.status}) : ${String(data?.message || '').slice(0, 200)}`);
      throw new Error(`MAIL_PROVIDER_ERROR (HTTP ${resp.status})`);
    }
    return { messageId: data?.id };
  }

  if (config.mode === 'sendmail') {
    const sendmailPath = detectSendmailPath();
    if (!sendmailPath) {
      throw new Error("Le service sendmail n'est pas disponible sur ce serveur d'hébergement.");
    }
    const transporter = createSendmailTransporter(sendmailPath);
    const info = await transporter.sendMail({
      from: fromHeader,
      to: payload.to,
      replyTo: payload.replyTo || undefined,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      attachments: payload.attachments.map((a) => ({
        filename: a.filename,
        content: Buffer.from(a.contentBase64, 'base64'),
        contentType: a.contentType,
      })),
    });
    return { messageId: info.messageId };
  }

  // Default: SMTP
  await assertSafeSmtpHost(config.host);
  const transporter = createSmtpTransporter(config);
  const info = await transporter.sendMail({
    from: fromHeader,
    to: payload.to,
    replyTo: payload.replyTo || undefined,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    attachments: payload.attachments.map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.contentBase64, 'base64'),
      contentType: a.contentType,
    })),
  });
  return { messageId: info.messageId };
}

async function assertSafeSmtpHost(rawHost: string): Promise<void> {
  if (isBlockedSmtpHost(rawHost)) {
    throw new Error(`Hôte SMTP interdit (${rawHost}).`);
  }
  const host = rawHost.trim().toLowerCase();
  if (!net.isIP(host)) {
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    for (const r of records) {
      if (isBlockedIpAddress(r.address)) {
        throw new Error(`Résolution DNS SMTP vers IP privée interdite (${host}).`);
      }
    }
  }
}

export async function sendTransactionalEmail(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}): Promise<{ sent: boolean; reason?: string; messageId?: string }> {
  await hydrateEmailConfigFromDbIfConnected();
  const { config } = getEffectiveEmailConfig();
  if (!config) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }
  const to = stripHeaderBreaks(opts.to, 254);
  if (!EMAIL_RE.test(to)) {
    return { sent: false, reason: 'INVALID_RECIPIENT' };
  }
  const subject = stripHeaderBreaks(opts.subject, 200);
  const text = String(opts.text || '').trim().slice(0, 20000);
  const html =
    opts.html ||
    `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; font-size: 14px; line-height: 1.6; max-width: 640px;">${escapeHtml(
      text
    ).replace(/\n/g, '<br/>')}</div>`;
  try {
    const info = await sendViaEmailConfig(config, {
      to,
      replyTo: opts.replyTo ? stripHeaderBreaks(opts.replyTo, 254) : undefined,
      subject,
      text,
      html,
      attachments: [],
    });
    return { sent: true, messageId: info.messageId };
  } catch (err: any) {
    return { sent: false, reason: formatFriendlyMailError(err) };
  }
}

export function registerEmailRoutes(app: Express) {
  app.get('/api/v1/email/status', requireAuthIfDbUsersExistOptional, requireRole(['admin']), async (_req: Request, res: Response) => {
    await hydrateEmailConfigFromDbIfConnected();
    const { config, source, sendmailAvailable } = getEffectiveEmailConfig();
    if (!config) {
      res.json({
        success: true,
        configured: false,
        mode: (runtimeEmailPartialPublic?.mode || 'smtp') as EmailTransportMode,
        source,
        sendmailAvailable,
        host: runtimeEmailPartialPublic?.host || '',
        port: runtimeEmailPartialPublic?.port || 587,
        secure: Boolean(runtimeEmailPartialPublic?.secure),
        user: runtimeEmailPartialPublic?.user || '',
        fromEmail: runtimeEmailPartialPublic?.fromEmail || '',
        fromName: runtimeEmailPartialPublic?.fromName || '',
        hasPassword: false,
        hasApiKey: false,
      });
      return;
    }

    res.json({
      success: true,
      configured: true,
      mode: config.mode,
      source,
      sendmailAvailable,
      host: config.host,
      port: config.port,
      secure: config.secure,
      user: config.user,
      fromEmail: config.fromEmail,
      fromName: config.fromName,
      hasPassword: Boolean(config.pass),
      hasApiKey: Boolean(config.apiKey),
    });
  });

  app.post(
    '/api/v1/email/config',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const body = req.body || {};
      const requestedMode = String(body.mode || 'smtp').trim().toLowerCase();
      const mode: EmailTransportMode =
        requestedMode === 'sendmail' || requestedMode === 'brevo' || requestedMode === 'resend'
          ? requestedMode
          : 'smtp';

      const { config: currentEffective, sendmailAvailable } = getEffectiveEmailConfig();
      const fromName = stripHeaderBreaks(body.fromName || 'Atelier SAV', 120).replace(/["<>]/g, '');

      if (mode === 'sendmail') {
        if (!sendmailAvailable) {
          res.status(400).json({
            success: false,
            message:
              "Le service sendmail local n'est pas présent sur ce serveur cloud. Sur Hostinger/OVH il s'active automatiquement ; ici, utilisez Brevo/Resend (API), votre SMTP, ou le bouton « Ouvrir ma messagerie ».",
          });
          return;
        }
        const fromEmail = stripHeaderBreaks(body.fromEmail || currentEffective?.fromEmail || 'no-reply@atelier-sav.local', 200);
        if (!EMAIL_RE.test(fromEmail)) {
          res.status(400).json({ success: false, message: "Adresse e-mail d'expéditeur invalide." });
          return;
        }
        runtimeEmailConfig = {
          mode: 'sendmail',
          host: 'localhost (sendmail)',
          port: 25,
          secure: false,
          user: '',
          pass: '',
          apiKey: '',
          fromEmail,
          fromName,
        };
        const savedInDb = await persistEmailConfigToDb(runtimeEmailConfig);
        logger.info('EMAIL_CONFIG_UPDATED', `Mode sendmail local activé (${fromEmail}).`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });
        res.json({
          success: true,
          configured: true,
          mode: 'sendmail',
          source: 'runtime',
          savedInDb,
          sendmailAvailable: true,
          host: runtimeEmailConfig.host,
          port: 25,
          secure: false,
          user: '',
          fromEmail,
          fromName,
          hasPassword: false,
          hasApiKey: false,
          message: "Messagerie locale de l'hébergeur (Sendmail) activée.",
        });
        return;
      }

      if (mode === 'brevo' || mode === 'resend') {
        const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        const apiKey = incomingKey || (currentEffective?.mode === mode ? currentEffective.apiKey : '') || '';
        const fromEmail = stripHeaderBreaks(body.fromEmail || '', 200);
        if (!apiKey) {
          res.status(400).json({
            success: false,
            message: `Clé API ${mode === 'brevo' ? 'Brevo' : 'Resend'} requise.`,
          });
          return;
        }
        if (!EMAIL_RE.test(fromEmail)) {
          res.status(400).json({
            success: false,
            message: "Veuillez saisir une adresse e-mail d'expéditeur valide.",
          });
          return;
        }

        if (body.verify !== false) {
          try {
            if (mode === 'brevo') await verifyBrevoKey(apiKey);
            else await verifyResendKey(apiKey);
          } catch (err: any) {
            logger.security('WARN', 'EMAIL_API_KEY_INVALID', `Échec vérification clé ${mode} : ${String(err?.message || err)}`, {
              actorId: (req as any).sessionUser?.sub,
              ip: extractClientIp(req),
            });
            res.status(400).json({
              success: false,
              code: classifyMailErrorCode(err),
              message: `MAIL_PROVIDER_ERROR : Clé API ${mode === 'brevo' ? 'Brevo' : 'Resend'} invalide ou refusée.`,
            });
            return;
          }
        }

        runtimeEmailConfig = {
          mode,
          host: mode === 'brevo' ? 'api.brevo.com' : 'api.resend.com',
          port: 443,
          secure: true,
          user: '',
          pass: '',
          apiKey,
          fromEmail,
          fromName,
        };
        const savedInDb = await persistEmailConfigToDb(runtimeEmailConfig);

        logger.info('EMAIL_CONFIG_UPDATED', `Relais API ${mode} configuré (${fromEmail}).`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        res.json({
          success: true,
          configured: true,
          mode,
          source: 'runtime',
          savedInDb,
          sendmailAvailable,
          host: runtimeEmailConfig.host,
          port: 443,
          secure: true,
          user: '',
          fromEmail,
          fromName,
          hasPassword: false,
          hasApiKey: true,
          message: `Relais ${mode === 'brevo' ? 'Brevo' : 'Resend'} vérifié et activé${savedInDb ? ' (enregistré en base de données)' : ''}.`,
        });
        return;
      }

      // SMTP Mode
      const host = stripHeaderBreaks(body.host, 253);
      const port = Math.min(65535, Math.max(1, parseInt(String(body.port || '587'), 10) || 587));
      const secure = resolveSmtpSecure(port, Boolean(body.secure));
      const user = stripHeaderBreaks(body.user, 200);
      const incomingPass = typeof body.pass === 'string' ? body.pass : '';
      const pass = incomingPass || (currentEffective?.mode === 'smtp' ? currentEffective.pass : '') || '';
      const fromEmail = stripHeaderBreaks(body.fromEmail || user, 200);

      try {
        await assertSafeSmtpHost(host);
      } catch (hostErr: any) {
        logger.security('WARN', 'SMTP_HOST_BLOCKED', `Hôte SMTP bloqué : ${String(hostErr?.message || hostErr)}`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
          status: 'blocked',
        });
        res.status(400).json({
          success: false,
          message: "Nom d'hôte SMTP invalide ou non autorisé.",
        });
        return;
      }
      if (!user || !pass) {
        res.status(400).json({
          success: false,
          message: 'Utilisateur et mot de passe SMTP requis.',
        });
        return;
      }
      if (!EMAIL_RE.test(fromEmail)) {
        res.status(400).json({
          success: false,
          message: "Adresse e-mail d'expéditeur invalide.",
        });
        return;
      }

      const candidate: RuntimeEmailConfig = {
        mode: 'smtp',
        host,
        port,
        secure,
        user,
        pass,
        apiKey: '',
        fromEmail,
        fromName,
      };

      if (body.verify !== false) {
        try {
          const transporter = createSmtpTransporter(candidate);
          await transporter.verify();
        } catch (err: any) {
          logger.security('WARN', 'SMTP_VERIFY_FAILED', `Échec vérification SMTP (${host}:${port}) : ${String(err?.message || err)}`, {
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
          });
          res.status(400).json({
            success: false,
            code: classifyMailErrorCode(err),
            message: formatFriendlyMailError(err),
          });
          return;
        }
      }

      runtimeEmailConfig = candidate;
      const savedInDb = await persistEmailConfigToDb(candidate);
      logger.info('SMTP_CONFIG_UPDATED', `Configuration SMTP enregistrée (${host}:${port}, user=${user}).`, {
        actorId: (req as any).sessionUser?.sub,
        ip: extractClientIp(req),
      });

      res.json({
        success: true,
        configured: true,
        mode: 'smtp',
        source: 'runtime',
        savedInDb,
        sendmailAvailable,
        host: candidate.host,
        port: candidate.port,
        secure: candidate.secure,
        user: candidate.user,
        fromEmail: candidate.fromEmail,
        fromName: candidate.fromName,
        hasPassword: true,
        hasApiKey: false,
        message: `Configuration SMTP vérifiée et enregistrée${savedInDb ? ' en base de données' : ''}.`,
      });
    }
  );

  app.post(
    '/api/v1/email/test',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      await hydrateEmailConfigFromDbIfConnected();
      const { config } = getEffectiveEmailConfig();
      if (!config) {
        res.status(400).json({
          success: false,
          message: 'Messagerie non configurée.',
        });
        return;
      }

      const testTo = stripHeaderBreaks(req.body?.to || '', 254);
      try {
        if (config.mode === 'smtp') {
          await createSmtpTransporter(config).verify();
        } else if (config.mode === 'brevo') {
          await verifyBrevoKey(config.apiKey);
        } else if (config.mode === 'resend') {
          await verifyResendKey(config.apiKey);
        }

        if (testTo) {
          if (!EMAIL_RE.test(testTo)) {
            res.status(400).json({ success: false, message: 'Adresse e-mail de test invalide.' });
            return;
          }
          await sendViaEmailConfig(config, {
            to: testTo,
            subject: `Test messagerie — ${config.fromName}`,
            text: `Votre messagerie (${config.mode.toUpperCase()} · ${config.host}) fonctionne correctement pour l'envoi de devis et factures.`,
            html: `<p>Votre messagerie (<strong>${escapeHtml(config.mode.toUpperCase())}</strong> · ${escapeHtml(
              config.host
            )}) fonctionne correctement pour l'envoi de devis et factures.</p>`,
            attachments: [],
          });
        }

        res.json({
          success: true,
          message: testTo
            ? `Connexion OK et e-mail de test envoyé à ${testTo}.`
            : 'Connexion au service de messagerie réussie.',
        });
      } catch (err: any) {
        logger.security('WARN', 'EMAIL_TEST_FAILED', `Échec test messagerie (${config.mode}) : ${String(err?.message || err)}`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });
        res.status(400).json({
          success: false,
          code: classifyMailErrorCode(err),
          message: formatFriendlyMailError(err),
        });
      }
    }
  );

  app.post(
    '/api/v1/email/send',
    requireCsrfToken,
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireScope('email:send'),
    emailSendRateLimiter,
    async (req: Request, res: Response) => {
      await hydrateEmailConfigFromDbIfConnected();
      const { config } = getEffectiveEmailConfig();
      if (!config) {
        res.status(503).json({
          success: false,
          code: 'SMTP_NOT_CONFIGURED',
          message: "Aucune messagerie d'envoi serveur n'est encore configurée.",
        });
        return;
      }

      const body = req.body || {};
      const to = stripHeaderBreaks(body.to, 254);
      const replyTo = stripHeaderBreaks(body.replyTo, 254);
      const subject = stripHeaderBreaks(body.subject, 200);
      const text = String(body.text || '').trim().slice(0, 20000);
      const docType =
        body.documentType === 'devis'
          ? 'devis'
          : body.documentType === 'loyalty_card'
          ? 'loyalty_card'
          : 'invoice';
      const docNumber = stripHeaderBreaks(body.documentNumber, 64);

      if (!EMAIL_RE.test(to)) {
        res.status(400).json({ success: false, message: 'Adresse e-mail du destinataire invalide.' });
        return;
      }
      if (replyTo && !EMAIL_RE.test(replyTo)) {
        res.status(400).json({ success: false, message: 'Adresse de réponse (Reply-To) invalide.' });
        return;
      }
      if (!subject || !text) {
        res.status(400).json({ success: false, message: "L'objet et le message sont obligatoires." });
        return;
      }

      const recipientCheck = await isAllowedEmailRecipient(to, config.fromEmail);
      if (!recipientCheck.allowed) {
        logger.security('WARN', 'EMAIL_RECIPIENT_BLOCKED', `Envoi e-mail bloqué vers destinataire non autorisé (${to}).`, {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'blocked',
        });
        res.status(recipientCheck.status || 403).json({
          success: false,
          code: recipientCheck.code || 'EMAIL_RECIPIENT_NOT_ALLOWED',
          message: recipientCheck.message || 'Destinataire non autorisé.',
        });
        return;
      }

      const rawAttachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
      const attachments: Array<{ filename: string; contentBase64: string; contentType: string }> = [];
      let totalAttachmentBytes = 0;

      for (const att of rawAttachments) {
        const declaredMime = String(att?.contentType || 'application/pdf').trim().toLowerCase();
        if (!ALLOWED_ATTACHMENT_MIME.has(declaredMime)) {
          res.status(400).json({ success: false, message: 'Type de pièce jointe non autorisé.' });
          return;
        }
        const safeFilename = sanitizeFilename(att?.filename);
        const lowerName = safeFilename.toLowerCase();
        if (declaredMime === 'application/pdf' && !lowerName.endsWith('.pdf')) {
          res.status(400).json({ success: false, message: 'Extension PDF attendue pour cette pièce jointe.' });
          return;
        }
        if ((declaredMime === 'application/xml' || declaredMime === 'text/xml') && !lowerName.endsWith('.xml')) {
          res.status(400).json({ success: false, message: 'Extension XML attendue pour cette pièce jointe.' });
          return;
        }
        if (declaredMime === 'image/png' && !lowerName.endsWith('.png')) {
          res.status(400).json({ success: false, message: 'Extension PNG attendue pour cette pièce jointe.' });
          return;
        }

        const rawB64 = String(att?.contentBase64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
        if (!rawB64) continue;
        if (!BASE64_STRICT_RE.test(rawB64)) {
          res.status(400).json({ success: false, message: 'Encodage de pièce jointe invalide.' });
          return;
        }
        const buf = Buffer.from(rawB64, 'base64');
        totalAttachmentBytes += buf.length;
        if (buf.length > MAX_ATTACHMENT_BYTES || totalAttachmentBytes > MAX_ATTACHMENT_BYTES) {
          res.status(400).json({ success: false, message: 'Pièce jointe trop volumineuse (max 5 Mo).' });
          return;
        }
        const detectedMime = detectRealAttachmentMime(buf);
        const expectedCanonical =
          declaredMime === 'application/pdf'
            ? 'application/pdf'
            : declaredMime === 'image/png'
            ? 'image/png'
            : 'application/xml';
        if (!detectedMime || detectedMime !== expectedCanonical) {
          logger.security('WARN', 'EMAIL_MIME_MISMATCH', `Pièce jointe refusée : contenu réel incompatible avec ${declaredMime} (${safeFilename}).`, {
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
            status: 'blocked',
          });
          res.status(400).json({ success: false, message: 'Le contenu réel de la pièce jointe ne correspond pas au type autorisé.' });
          return;
        }
        attachments.push({
          filename: safeFilename,
          contentBase64: buf.toString('base64'),
          contentType: detectedMime,
        });
      }

      const rawWalletUrl =
        docType === 'loyalty_card' && typeof body.walletUrl === 'string' ? body.walletUrl.trim() : '';
      let safeWalletUrl = '';
      if (rawWalletUrl && rawWalletUrl.length <= 2048) {
        try {
          const parsed = new URL(rawWalletUrl);
          const envOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
          const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
            .split(',')[0]
            .trim()
            .toLowerCase();
          let allowedHost = false;
          if (envOrigin && /^https?:\/\//i.test(envOrigin) && !envOrigin.includes('MY_APP_URL')) {
            allowedHost = parsed.host.toLowerCase() === new URL(envOrigin).host.toLowerCase();
          } else if (reqHost) {
            allowedHost = parsed.host.toLowerCase() === reqHost;
          }
          if (
            (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
            allowedHost &&
            Boolean(parsed.searchParams.get('card'))
          ) {
            safeWalletUrl = parsed.toString();
          }
        } catch {
          safeWalletUrl = '';
        }
      }

      const walletCtaHtml = safeWalletUrl
        ? `<div style="margin:20px 0;"><a href="${escapeHtml(
            safeWalletUrl
          )}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:12px 20px;border-radius:10px;">Ouvrir ma carte (Apple / Google / Samsung Wallet)</a></div>`
        : '';

      const htmlBody = `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; font-size: 14px; line-height: 1.6; max-width: 640px;">${escapeHtml(
        text
      ).replace(/\n/g, '<br/>')}${walletCtaHtml}</div>`;

      try {
        const info = await sendViaEmailConfig(config, {
          to,
          replyTo: replyTo || undefined,
          subject,
          text,
          html: htmlBody,
          attachments,
        });

        logger.info(
          'EMAIL_SENT',
          `E-mail ${
            docType === 'devis' ? 'Devis' : docType === 'loyalty_card' ? 'Carte fidélité' : 'Facture'
          } ${docNumber || ''} envoyé via ${config.mode} à ${to} (${info.messageId || 'ok'}).`,
          {
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
          }
        );

        res.json({
          success: true,
          messageId: info.messageId,
          message: `E-mail envoyé avec succès à ${to}.`,
        });
      } catch (err: any) {
        const errCode = classifyMailErrorCode(err);
        logger.security('WARN', 'EMAIL_SEND_FAILED', `Échec envoi e-mail (${config.mode}) vers ${to} : ${String(err?.message || err)}`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });
        res.status(502).json({
          success: false,
          code: errCode,
          message: formatFriendlyMailError(err),
        });
      }
    }
  );
}
