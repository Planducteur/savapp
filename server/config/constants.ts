/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const MODULES_DIR = path.resolve(ROOT_DIR, 'modules');
export const INSTALL_DIR = path.resolve(ROOT_DIR, 'install');
export const VAR_DIR = path.resolve(ROOT_DIR, 'var');
export const VAR_CACHE_DIR = path.resolve(VAR_DIR, 'cache');
export const VAR_LOGS_DIR = path.resolve(VAR_DIR, 'logs');
export const VAR_UNPACK_DIR = path.resolve(VAR_DIR, 'unpack');
export const UNPACK_MODULES_DIR = path.resolve(VAR_UNPACK_DIR, 'modules');
export const UNPACK_PROJECT_DIR = path.resolve(VAR_UNPACK_DIR, 'project');
export const API_DIR = path.resolve(ROOT_DIR, 'api');
export const CONFIG_DIR = path.resolve(ROOT_DIR, 'config');
export const CLASSES_DIR = path.resolve(ROOT_DIR, 'classes');
export const ENV_FILE_PATH = path.resolve(ROOT_DIR, '.env');
export const INSTALL_LOCK_PATH = path.resolve(INSTALL_DIR, 'install.lock');

export const SAFE_TECH_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/;
export const PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,19}$/;

export const SECRET_FILENAMES = new Set([
  'settings.inc.php',
  'install.lock',
  'core-checksums.json',
  'ed25519-private.pem',
  'webhook-secret.key',
  'app-secret.key',
]);

export const ALLOWED_MODULE_CATEGORIES = new Set([
  'accounting',
  'hardware',
  'notification',
  'security',
  'compliance',
  'custom',
]);

export const FORBIDDEN_TOP_SEGMENTS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
]);

export type SessionSecretSource = 'env' | 'keyfile' | 'ephemeral';

export function resolveSessionSecretInfo(): { secret: string; source: SessionSecretSource; ephemeral: boolean } {
  const envSecret = (process.env.SAVIO_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return { secret: envSecret, source: 'env', ephemeral: false };
  }
  const secretFile = path.join(CONFIG_DIR, 'app-secret.key');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 16) {
        return { secret: saved, source: 'keyfile', ephemeral: false };
      }
    }
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, fresh, { encoding: 'utf8', mode: 0o600 });
    return { secret: fresh, source: 'keyfile', ephemeral: false };
  } catch {
    return { secret: crypto.randomBytes(32).toString('hex'), source: 'ephemeral', ephemeral: true };
  }
}

const sessionSecretInfo = resolveSessionSecretInfo();
export const SESSION_SECRET = sessionSecretInfo.secret;
export const SESSION_SECRET_SOURCE = sessionSecretInfo.source;
export const SESSION_SECRET_IS_EPHEMERAL = sessionSecretInfo.ephemeral;

export function resolveEd25519KeyPair(): {
  privateKeyPem: string;
  publicKeyPem: string;
  source: SessionSecretSource;
} {
  const envPriv = (process.env.SAVIO_ED25519_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const envPub = (process.env.SAVIO_ED25519_PUBLIC_KEY || '').replace(/\\n/g, '\n').trim();
  if (envPriv.includes('BEGIN PRIVATE KEY') && envPub.includes('BEGIN PUBLIC KEY')) {
    return { privateKeyPem: envPriv, publicKeyPem: envPub, source: 'env' };
  }

  const privFile = path.join(CONFIG_DIR, 'ed25519-private.pem');
  const pubFile = path.join(CONFIG_DIR, 'ed25519-public.pem');
  try {
    if (fs.existsSync(privFile) && fs.existsSync(pubFile)) {
      const savedPriv = fs.readFileSync(privFile, 'utf8').trim();
      const savedPub = fs.readFileSync(pubFile, 'utf8').trim();
      if (savedPriv.includes('BEGIN PRIVATE KEY') && savedPub.includes('BEGIN PUBLIC KEY')) {
        return { privateKeyPem: savedPriv, publicKeyPem: savedPub, source: 'keyfile' };
      }
    }
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    fs.writeFileSync(privFile, privateKey, { encoding: 'utf8', mode: 0o600 });
    fs.writeFileSync(pubFile, publicKey, { encoding: 'utf8', mode: 0o644 });
    return { privateKeyPem: privateKey, publicKeyPem: publicKey, source: 'keyfile' };
  } catch {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    return { privateKeyPem: privateKey, publicKeyPem: publicKey, source: 'ephemeral' };
  }
}

const ed25519Keys = resolveEd25519KeyPair();
export const ED25519_PRIVATE_KEY_PEM = ed25519Keys.privateKeyPem;
export const ED25519_PUBLIC_KEY_PEM = ed25519Keys.publicKeyPem;
export const ED25519_KEY_SOURCE = ed25519Keys.source;

export function resolveWebhookHmacSecret(): string {
  const envWebhook = (process.env.SAVIO_WEBHOOK_SECRET || '').trim();
  if (envWebhook.length >= 24) {
    return envWebhook;
  }
  const secretFile = path.join(CONFIG_DIR, 'webhook-secret.key');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 24) return saved;
    }
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    const fresh = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, fresh, { encoding: 'utf8', mode: 0o600 });
    return fresh;
  } catch {
    return crypto.createHmac('sha512', SESSION_SECRET).update('savio-webhook-hmac512').digest('hex');
  }
}

export const WEBHOOK_HMAC_SECRET = resolveWebhookHmacSecret();

export function validatePrefix(prefix?: string): string {
  const p = (prefix || 'sav_').trim();
  if (!PREFIX_REGEX.test(p)) {
    throw new Error('Préfixe de table invalide. Utilisez uniquement des lettres, chiffres et underscores (ex: sav_).');
  }
  return p;
}
