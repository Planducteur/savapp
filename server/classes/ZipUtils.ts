/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import AdmZip from 'adm-zip';
import { Request } from 'express';
import {
  ALLOWED_MODULE_CATEGORIES,
  FORBIDDEN_TOP_SEGMENTS,
  MODULES_DIR,
  SAFE_TECH_NAME_REGEX,
  SECRET_FILENAMES,
} from '../config/constants';

export function safeJsonParse<T>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val as T;
  try {
    return JSON.parse(String(val)) as T;
  } catch {
    return fallback;
  }
}

const ALLOWED_MODULE_EXTENSIONS = new Set([
  '.json',
  '.js',
  '.mjs',
  '.ts',
  '.tsx',
  '.css',
  '.html',
  '.md',
  '.txt',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.xml',
]);

export function isAllowedModuleExtension(ext: string): boolean {
  if (ALLOWED_MODULE_EXTENSIONS.has(ext)) return true;
  return ext === '.php' && process.env.savapp_ALLOW_PHP_MODULES === 'true';
}

export function verifyZipMagicBytes(buffer: Buffer): void {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error("Fichier d'archive invalide ou corrompu (en-tête ZIP absent).");
  }
  const isPkZip =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06);
  if (!isPkZip) {
    throw new Error('Signature binaire PKZIP invalide (fichier non conforme .zip rejeté).');
  }
}

export function sanitizeZipRelPath(rawName: string): string {
  const normalized = String(rawName || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized || normalized.includes('\0') || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error(`Chemin d'archive invalide ou dangereux détecté : ${rawName}`);
  }
  const parts = normalized.split('/').filter(Boolean);
  for (const seg of parts) {
    const lowerSeg = seg.toLowerCase();
    if (seg === '..' || seg === '.') {
      throw new Error(`Traversée de chemin interdite dans le ZIP : ${rawName}`);
    }
    if ((seg.startsWith('.env') && seg !== '.env.example') || SECRET_FILENAMES.has(seg)) {
      throw new Error(`Fichier sensible interdit dans le ZIP : ${rawName}`);
    }
    if (
      lowerSeg.endsWith('.key') ||
      lowerSeg.endsWith('.pem') ||
      lowerSeg === 'secrets-keyring.json' ||
      lowerSeg === 'oidc-sso.json' ||
      lowerSeg === 'savapp-sync.json'
    ) {
      throw new Error(`Fichier de secret ou clé interdit dans le ZIP : ${rawName}`);
    }
    if (FORBIDDEN_TOP_SEGMENTS.has(seg)) {
      throw new Error(`Répertoire système exclu dans le ZIP : ${rawName}`);
    }
  }
  return parts.join('/');
}

export function safeResolveUnder(baseDir: string, relPath: string): string {
  const resolved = path.resolve(baseDir, relPath);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    throw new Error(`Accès hors répertoire confiné refusé : ${relPath}`);
  }
  return resolved;
}

export function validateZipSafety(
  zip: AdmZip,
  opts: { maxEntries: number; maxUncompressedBytes: number; maxEntryBytes?: number; enforceExtensionAllowlist?: boolean }
): AdmZip.IZipEntry[] {
  const entries = zip.getEntries();
  if (entries.length === 0) {
    throw new Error("L'archive .zip est vide.");
  }
  if (entries.length > opts.maxEntries) {
    throw new Error(`L'archive dépasse la limite de ${opts.maxEntries} fichiers.`);
  }
  const maxSingleEntryBytes = opts.maxEntryBytes ?? opts.maxUncompressedBytes;
  let declaredTotalBytes = 0;
  let actualTotalBytes = 0;

  for (const entry of entries) {
    if ((Number(entry.header.flags || 0) & 0x1) !== 0) {
      throw new Error(`Les archives chiffrées par mot de passe ne sont pas autorisées (${entry.entryName}).`);
    }
    const mode = (entry.header.attr >>> 16) & 0o170000;
    if (mode === 0o120000) {
      throw new Error(`Les liens symboliques ne sont pas autorisés dans le ZIP (${entry.entryName}).`);
    }
    const declaredSize = Math.max(0, Number(entry.header.size || 0));
    declaredTotalBytes += declaredSize;
    if (declaredSize > maxSingleEntryBytes || declaredTotalBytes > opts.maxUncompressedBytes) {
      throw new Error('Taille décompressée maximale dépassée (protection Zip-Bomb).');
    }
    if (!entry.isDirectory) {
      const cleanRel = sanitizeZipRelPath(entry.entryName);
      if (opts.enforceExtensionAllowlist) {
        const ext = path.extname(cleanRel).toLowerCase();
        if (!ext || !isAllowedModuleExtension(ext)) {
          throw new Error(`Extension de fichier non autorisée dans un module (${cleanRel}).`);
        }
      }
      const actualBuf = entry.getData();
      actualTotalBytes += actualBuf.length;
      if (actualBuf.length > maxSingleEntryBytes || actualTotalBytes > opts.maxUncompressedBytes) {
        throw new Error('Ratio de décompression anormal détecté (protection anti Zip-Bomb).');
      }
    } else {
      const cleanedDir = entry.entryName.replace(/\/+$/, '');
      if (cleanedDir) sanitizeZipRelPath(cleanedDir);
    }
  }
  return entries;
}

export function sanitizeTechnicalName(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!SAFE_TECH_NAME_REGEX.test(cleaned)) {
    throw new Error(`Nom technique de module invalide (« ${raw} »). Utilisez uniquement lettres, chiffres, _ ou -.`);
  }
  return cleaned;
}

export function readFilesystemModules(): any[] {
  if (!fs.existsSync(MODULES_DIR)) {
    fs.mkdirSync(MODULES_DIR, { recursive: true });
    return [];
  }
  const dirs = fs.readdirSync(MODULES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  const found: any[] = [];
  for (const d of dirs) {
    if (!SAFE_TECH_NAME_REGEX.test(d.name)) continue;
    const manifestPath = safeResolveUnder(MODULES_DIR, path.join(d.name, 'manifest.json'));
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const raw = fs.readFileSync(manifestPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id && parsed.name) {
        let hookActions = parsed.hookActions;
        const hooksJsonPath = safeResolveUnder(MODULES_DIR, path.join(d.name, 'hooks.json'));
        if (!hookActions && fs.existsSync(hooksJsonPath)) {
          hookActions = safeJsonParse(fs.readFileSync(hooksJsonPath, 'utf8'), undefined);
        }
        let dashboardView = parsed.dashboardView;
        const dashboardJsonPath = safeResolveUnder(MODULES_DIR, path.join(d.name, 'views', 'dashboard.json'));
        if (!dashboardView && fs.existsSync(dashboardJsonPath)) {
          dashboardView = safeJsonParse(fs.readFileSync(dashboardJsonPath, 'utf8'), undefined);
        }
        found.push({
          ...parsed,
          technicalName: parsed.technicalName || d.name,
          installPath: `/modules/${d.name}`,
          ...(hookActions ? { hookActions } : {}),
          ...(dashboardView ? { dashboardView } : {}),
        });
      }
    } catch {
      // ignore invalid manifest
    }
  }
  return found;
}

export function parseModuleZipBuffer(buffer: Buffer) {
  verifyZipMagicBytes(buffer);
  const zip = new AdmZip(buffer);
  const entries = validateZipSafety(zip, {
    maxEntries: 300,
    maxUncompressedBytes: 20 * 1024 * 1024,
    maxEntryBytes: 5 * 1024 * 1024,
    enforceExtensionAllowlist: true,
  });

  const fileEntries = entries.filter((e) => !e.isDirectory);
  let manifestEntry = fileEntries.find((e) => sanitizeZipRelPath(e.entryName) === 'manifest.json');
  let rootPrefix = '';

  if (!manifestEntry) {
    const nested = fileEntries.find((e) => {
      const rel = sanitizeZipRelPath(e.entryName);
      const parts = rel.split('/');
      return parts.length === 2 && (parts[1] === 'manifest.json' || parts[1] === 'config.json');
    });
    if (nested) {
      manifestEntry = nested;
      rootPrefix = `${sanitizeZipRelPath(nested.entryName).split('/')[0]}/`;
    } else {
      manifestEntry = fileEntries.find((e) => sanitizeZipRelPath(e.entryName) === 'config.json');
    }
  }

  if (!manifestEntry) {
    throw new Error(
      "Le fichier manifest.json est introuvable dans l'archive .zip (attendu à la racine ou dans <dossier_module>/manifest.json)."
    );
  }

  let rawManifest: any;
  try {
    rawManifest = JSON.parse(manifestEntry.getData().toString('utf8'));
  } catch {
    throw new Error("Le fichier manifest.json du module n'est pas un JSON valide.");
  }

  if (!rawManifest || typeof rawManifest !== 'object' || !rawManifest.name) {
    throw new Error('manifest.json invalide : la propriété "name" est obligatoire.');
  }

  const fallbackFolderName = rootPrefix ? rootPrefix.slice(0, -1) : String(rawManifest.id || rawManifest.name);
  const technicalName = sanitizeTechnicalName(rawManifest.technicalName || fallbackFolderName);
  const moduleId = String(rawManifest.id || `mod_${technicalName}`).replace(/[^a-zA-Z0-9_-]/g, '_');

  const category = ALLOWED_MODULE_CATEGORIES.has(String(rawManifest.category || 'custom'))
    ? String(rawManifest.category || 'custom')
    : 'custom';

  const hooks = Array.isArray(rawManifest.hooks)
    ? rawManifest.hooks.map((h: any) => String(h).trim()).filter(Boolean)
    : ['actionTicketCreated'];

  const config =
    rawManifest.config && typeof rawManifest.config === 'object' && !Array.isArray(rawManifest.config)
      ? rawManifest.config
      : {};

  let hookActions =
    rawManifest.hookActions && typeof rawManifest.hookActions === 'object' ? rawManifest.hookActions : undefined;

  if (!hookActions) {
    const hooksJsonEntry = fileEntries.find((e) => sanitizeZipRelPath(e.entryName) === `${rootPrefix}hooks.json`);
    if (hooksJsonEntry) {
      try {
        hookActions = JSON.parse(hooksJsonEntry.getData().toString('utf8'));
      } catch {
        // ignore optional malformed hooks.json
      }
    }
  }

  let dashboardView =
    rawManifest.dashboardView && typeof rawManifest.dashboardView === 'object' ? rawManifest.dashboardView : undefined;
  if (!dashboardView) {
    const dashJsonEntry = fileEntries.find(
      (e) => sanitizeZipRelPath(e.entryName) === `${rootPrefix}views/dashboard.json`
    );
    if (dashJsonEntry) {
      try {
        dashboardView = JSON.parse(dashJsonEntry.getData().toString('utf8'));
      } catch {
        // ignore optional malformed views/dashboard.json
      }
    }
  }

  const moduleObj = {
    id: moduleId,
    technicalName,
    name: String(rawManifest.name).slice(0, 140),
    version: String(rawManifest.version || '1.0.0').slice(0, 32),
    description: String(rawManifest.description || 'Module installé depuis une archive .zip.').slice(0, 600),
    author: String(rawManifest.author || 'Communauté sav.app').slice(0, 100),
    enabled: rawManifest.enabled !== undefined ? Boolean(rawManifest.enabled) : true,
    category,
    hooks,
    config,
    hookActions,
    ...(dashboardView ? { dashboardView } : {}),
    source: 'zip' as const,
    isCore: false,
    installedAt: new Date().toISOString(),
    installPath: `/modules/${technicalName}`,
  };

  return { moduleObj, rootPrefix, fileEntries };
}

export function addDirectoryToZip(zip: AdmZip, absDir: string, zipBase: string) {
  if (!fs.existsSync(absDir)) return;
  const normBase = zipBase.replace(/\\/g, '/').toLowerCase();
  if (normBase === 'config' || normBase.startsWith('config/')) return;
  const isUnpackJobRoot = normBase === 'var/unpack/modules' || normBase === 'var/unpack/project';
  const isCacheJobRoot = normBase === 'var/cache' || normBase === 'var/logs';
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name.toLowerCase() === 'config') {
      continue;
    }
    if (
      FORBIDDEN_TOP_SEGMENTS.has(entry.name) ||
      SECRET_FILENAMES.has(entry.name) ||
      (entry.name.startsWith('.env') && entry.name !== '.env.example') ||
      entry.name.endsWith('.log') ||
      entry.name.endsWith('.key') ||
      entry.name.endsWith('.pem')
    ) {
      continue;
    }
    if ((isUnpackJobRoot || isCacheJobRoot) && entry.isDirectory()) {
      continue;
    }
    const fullPath = path.join(absDir, entry.name);
    const relZipPath = zipBase ? `${zipBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, fullPath, relZipPath);
    } else if (entry.isFile()) {
      zip.addLocalFile(fullPath, zipBase || '');
    }
  }
}

export function getZipBufferFromRequest(req: Request, maxBytes: number): Buffer | null {
  if (req.file?.buffer && req.file.buffer.length > 0) {
    if (req.file.buffer.length > maxBytes) {
      throw new Error('Archive .zip trop volumineuse.');
    }
    return req.file.buffer;
  }
  const rawB64 = typeof req.body?.zipBase64 === 'string' ? req.body.zipBase64.trim() : '';
  if (!rawB64) return null;
  const cleanB64 = rawB64.includes(',') ? rawB64.slice(rawB64.indexOf(',') + 1) : rawB64;
  if (cleanB64.length > Math.ceil(maxBytes * 1.4)) {
    throw new Error('Payload zipBase64 trop volumineux.');
  }
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > maxBytes) {
    throw new Error('Archive .zip base64 invalide ou trop volumineuse.');
  }
  return buf;
}

export function copyDirContentsRecursive(srcDir: string, destDir: string) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = safeResolveUnder(srcDir, entry.name);
    const destPath = safeResolveUnder(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirContentsRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function isPathWritable(targetDir: string): boolean {
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.accessSync(targetDir, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
