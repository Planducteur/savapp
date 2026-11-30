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

export const SAFE_TECH_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/;
export const PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,19}$/;

export const SECRET_FILENAMES = new Set(['settings.inc.php', 'install.lock', 'core-checksums.json']);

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

export function resolveSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  const secretFile = path.join(CONFIG_DIR, 'app-secret.key');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 16) return saved;
    }
    if (!fs.existsSync(CONFIG_DIR)) {
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, fresh, 'utf8');
    return fresh;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

export const SESSION_SECRET = resolveSessionSecret();

export function validatePrefix(prefix?: string): string {
  const p = (prefix || 'sav_').trim();
  if (!PREFIX_REGEX.test(p)) {
    throw new Error('Préfixe de table invalide. Utilisez uniquement des lettres, chiffres et underscores (ex: sav_).');
  }
  return p;
}
