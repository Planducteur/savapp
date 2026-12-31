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

export const ROOT_DIR = process.env.APP_DIR || process.cwd();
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
// Verrou d'installation hors du dossier /install : le dossier doit rester nettoyable (bonne pratique de sécurité).
export const INSTALL_LOCK_PATH = path.resolve(VAR_DIR, 'install.lock');
export const SECRETS_KEYRING_PATH = path.resolve(CONFIG_DIR, 'secrets-keyring.json');
export const OIDC_SSO_CONFIG_PATH = path.resolve(CONFIG_DIR, 'oidc-sso.json');
export const SAVAPP_SYNC_CONFIG_PATH = path.resolve(CONFIG_DIR, 'savapp-sync.json');

export const SAFE_TECH_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/;
export const PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,19}$/;

export const SECRET_FILENAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'settings.inc.php',
  'install.lock',
  'core-checksums.json',
  'ed25519-private.pem',
  'ed25519-public.pem',
  'webhook-secret.key',
  'app-secret.key',
  'secrets-keyring.json',
  'oidc-sso.json',
  'savapp-sync.json',
  'revoked-sessions.json',
  'install-unlock.token',
]);

export const ALLOWED_MODULE_CATEGORIES = new Set([
  'accounting',
  'hardware',
  'notification',
  'security',
  'compliance',
  'plugin',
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

export interface KeyVersion {
  kid: string;
  createdAt: string;
  source: SessionSecretSource;
  secret?: string;
  privateKeyPem?: string;
  publicKeyPem?: string;
}

export interface SecretsKeyring {
  version: number;
  updatedAt: string;
  lastRotatedAt: string | null;
  rotationCount: number;
  jwt: { current: KeyVersion; previous: KeyVersion[] };
  session: { current: KeyVersion; previous: KeyVersion[] };
  webhook: { current: KeyVersion; previous: KeyVersion[] };
  dbKek: { current: KeyVersion; previous: KeyVersion[] };
}

function makeKid(prefix: string): string {
  return `${prefix}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_${crypto.randomBytes(4).toString('hex')}`;
}

export function generateEd25519PairKeyVersion(): KeyVersion {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return {
    kid: makeKid('ed'),
    createdAt: new Date().toISOString(),
    source: 'keyfile',
    privateKeyPem: privateKey,
    publicKeyPem: publicKey,
  };
}

export function generateSymmetricKeyVersion(prefix: string, bytes = 32): KeyVersion {
  return {
    kid: makeKid(prefix),
    createdAt: new Date().toISOString(),
    source: 'keyfile',
    secret: crypto.randomBytes(bytes).toString('hex'),
  };
}

function getWorkspaceOwnerIds(): { uid: number; gid: number } | null {
  try {
    if (typeof process.getuid === 'function' && process.getuid() === 0) {
      const rootStat = fs.statSync(ROOT_DIR);
      if (rootStat.uid !== 0) {
        return { uid: rootStat.uid, gid: rootStat.gid };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function alignOwnershipWithWorkspace(targetPath: string): void {
  try {
    const owner = getWorkspaceOwnerIds();
    if (!owner || !fs.existsSync(targetPath)) return;
    const st = fs.statSync(targetPath);
    if (st.uid === 0) {
      fs.chownSync(targetPath, owner.uid, owner.gid);
    }
  } catch {
    // non-fatal
  }
}

export function writeProtectedFile(filePath: string, content: string, mode = 0o600): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    alignOwnershipWithWorkspace(dir);
  }
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode });
  try {
    fs.chmodSync(filePath, mode);
  } catch {
    // ignore on platforms without POSIX chmod
  }
  alignOwnershipWithWorkspace(dir);
  alignOwnershipWithWorkspace(filePath);
}

export function enforceConfigSecretPermissions(): number {
  let hardened = 0;
  try {
    if (!fs.existsSync(CONFIG_DIR)) return 0;
    for (const fileName of SECRET_FILENAMES) {
      const target = path.join(CONFIG_DIR, fileName);
      if (!fs.existsSync(target)) continue;
      try {
        const st = fs.statSync(target);
        if (!st.isFile()) continue;
        if ((st.mode & 0o777) !== 0o600) {
          fs.chmodSync(target, 0o600);
          hardened++;
        }
      } catch {
        // non-fatal on non-POSIX filesystems
      }
    }
  } catch {
    // non-fatal
  }
  return hardened;
}

export function resolveSessionSecretInfo(): { secret: string; source: SessionSecretSource; ephemeral: boolean } {
  const envSecret = (process.env.savapp_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return { secret: envSecret, source: 'env', ephemeral: false };
  }
  const secretFile = path.join(CONFIG_DIR, 'app-secret.key');
  try {
    if (fs.existsSync(secretFile)) {
      alignOwnershipWithWorkspace(secretFile);
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 16) {
        return { secret: saved, source: 'keyfile', ephemeral: false };
      }
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    writeProtectedFile(secretFile, fresh, 0o600);
    return { secret: fresh, source: 'keyfile', ephemeral: false };
  } catch {
    return { secret: crypto.randomBytes(32).toString('hex'), source: 'ephemeral', ephemeral: true };
  }
}

export function resolveEd25519KeyPair(): {
  privateKeyPem: string;
  publicKeyPem: string;
  source: SessionSecretSource;
} {
  const envPriv = (process.env.savapp_ED25519_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  const envPub = (process.env.savapp_ED25519_PUBLIC_KEY || '').replace(/\\n/g, '\n').trim();
  if (envPriv.includes('BEGIN PRIVATE KEY') && envPub.includes('BEGIN PUBLIC KEY')) {
    return { privateKeyPem: envPriv, publicKeyPem: envPub, source: 'env' };
  }

  const privFile = path.join(CONFIG_DIR, 'ed25519-private.pem');
  const pubFile = path.join(CONFIG_DIR, 'ed25519-public.pem');
  try {
    if (fs.existsSync(privFile) && fs.existsSync(pubFile)) {
      alignOwnershipWithWorkspace(privFile);
      alignOwnershipWithWorkspace(pubFile);
      const savedPriv = fs.readFileSync(privFile, 'utf8').trim();
      const savedPub = fs.readFileSync(pubFile, 'utf8').trim();
      if (savedPriv.includes('BEGIN PRIVATE KEY') && savedPub.includes('BEGIN PUBLIC KEY')) {
        return { privateKeyPem: savedPriv, publicKeyPem: savedPub, source: 'keyfile' };
      }
    }
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    writeProtectedFile(privFile, privateKey, 0o600);
    writeProtectedFile(pubFile, publicKey, 0o600);
    return { privateKeyPem: privateKey, publicKeyPem: publicKey, source: 'keyfile' };
  } catch {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    return { privateKeyPem: privateKey, publicKeyPem: publicKey, source: 'ephemeral' };
  }
}

export function resolveWebhookHmacSecret(): string {
  const envWebhook = (process.env.savapp_WEBHOOK_SECRET || '').trim();
  if (envWebhook.length >= 24) {
    return envWebhook;
  }
  const secretFile = path.join(CONFIG_DIR, 'webhook-secret.key');
  try {
    if (fs.existsSync(secretFile)) {
      alignOwnershipWithWorkspace(secretFile);
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 24) return saved;
    }
    const fresh = crypto.randomBytes(48).toString('hex');
    writeProtectedFile(secretFile, fresh, 0o600);
    return fresh;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

export function saveSecretsKeyring(keyring: SecretsKeyring): boolean {
  try {
    keyring.updatedAt = new Date().toISOString();
    writeProtectedFile(SECRETS_KEYRING_PATH, JSON.stringify(keyring, null, 2), 0o600);
    return true;
  } catch {
    return false;
  }
}

export function loadOrInitSecretsKeyring(): SecretsKeyring {
  try {
    alignOwnershipWithWorkspace(CONFIG_DIR);
    if (fs.existsSync(SECRETS_KEYRING_PATH)) {
      alignOwnershipWithWorkspace(SECRETS_KEYRING_PATH);
      const parsed = JSON.parse(fs.readFileSync(SECRETS_KEYRING_PATH, 'utf8')) as SecretsKeyring;
      if (
        parsed?.jwt?.current?.privateKeyPem &&
        parsed?.jwt?.current?.publicKeyPem &&
        parsed?.session?.current?.secret &&
        parsed?.webhook?.current?.secret &&
        parsed?.dbKek?.current?.secret
      ) {
        return {
          version: parsed.version || 2,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          lastRotatedAt: parsed.lastRotatedAt || null,
          rotationCount: Number(parsed.rotationCount || 0),
          jwt: { current: parsed.jwt.current, previous: Array.isArray(parsed.jwt.previous) ? parsed.jwt.previous : [] },
          session: { current: parsed.session.current, previous: Array.isArray(parsed.session.previous) ? parsed.session.previous : [] },
          webhook: { current: parsed.webhook.current, previous: Array.isArray(parsed.webhook.previous) ? parsed.webhook.previous : [] },
          dbKek: { current: parsed.dbKek.current, previous: Array.isArray(parsed.dbKek.previous) ? parsed.dbKek.previous : [] },
        };
      }
    }
  } catch {
    // Recreate keyring cleanly below
  }

  const sessInfo = resolveSessionSecretInfo();
  const edKeys = resolveEd25519KeyPair();
  const webhookSecret = resolveWebhookHmacSecret();
  const nowIso = new Date().toISOString();

  const initial: SecretsKeyring = {
    version: 2,
    updatedAt: nowIso,
    lastRotatedAt: null,
    rotationCount: 0,
    jwt: {
      current: {
        kid: makeKid('ed'),
        createdAt: nowIso,
        source: edKeys.source,
        privateKeyPem: edKeys.privateKeyPem,
        publicKeyPem: edKeys.publicKeyPem,
      },
      previous: [],
    },
    session: {
      current: {
        kid: makeKid('sess'),
        createdAt: nowIso,
        source: sessInfo.source,
        secret: sessInfo.secret,
      },
      previous: [],
    },
    webhook: {
      current: {
        kid: makeKid('wh'),
        createdAt: nowIso,
        source: (process.env.savapp_WEBHOOK_SECRET || '').trim().length >= 24 ? 'env' : 'keyfile',
        secret: webhookSecret,
      },
      previous: [],
    },
    dbKek: {
      current: {
        kid: makeKid('kek'),
        createdAt: nowIso,
        source: sessInfo.source,
        secret: sessInfo.secret,
      },
      previous: [],
    },
  };

  saveSecretsKeyring(initial);
  return initial;
}

const initialKeyring = loadOrInitSecretsKeyring();
export const SESSION_SECRET = initialKeyring.session.current.secret || crypto.randomBytes(32).toString('hex');
export const SESSION_SECRET_SOURCE = initialKeyring.session.current.source;
export const SESSION_SECRET_IS_EPHEMERAL = initialKeyring.session.current.source === 'ephemeral';
export const ED25519_PRIVATE_KEY_PEM = initialKeyring.jwt.current.privateKeyPem || '';
export const ED25519_PUBLIC_KEY_PEM = initialKeyring.jwt.current.publicKeyPem || '';
export const ED25519_KEY_SOURCE = initialKeyring.jwt.current.source;
export const WEBHOOK_HMAC_SECRET = initialKeyring.webhook.current.secret || crypto.randomBytes(48).toString('hex');

export function validatePrefix(prefix?: string): string {
  const p = (prefix || 'sav_').trim();
  if (!PREFIX_REGEX.test(p)) {
    throw new Error('Préfixe de table invalide. Utilisez uniquement des lettres, chiffres et underscores (ex: sav_).');
  }
  return p;
}
