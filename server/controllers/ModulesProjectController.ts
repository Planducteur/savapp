/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import multer from 'multer';
import { build as viteBuild } from 'vite';
import { Express, Request, Response } from 'express';
import {
  INSTALL_DIR,
  MODULES_DIR,
  ROOT_DIR,
  SAFE_TECH_NAME_REGEX,
  UNPACK_MODULES_DIR,
  UNPACK_PROJECT_DIR,
  validatePrefix,
} from '../config/constants';
import { readCoreVersionInfo } from '../config/version';
import {
  currentDbConfig,
  DbAdapter,
  ensureAllTables,
  openConnection,
  ph,
  qId,
  requireAuthIfDbUsersExistOptional,
  requireDbAuthIfUsersExist,
  requireRole,
} from '../classes/DatabaseManager';
import {
  addDirectoryToZip,
  copyDirContentsRecursive,
  getZipBufferFromRequest,
  isAllowedModuleExtension,
  parseModuleZipBuffer,
  readFilesystemModules,
  safeJsonParse,
  safeResolveUnder,
  sanitizeTechnicalName,
  sanitizeZipRelPath,
  validateZipSafety,
  verifyZipMagicBytes,
} from '../classes/ZipUtils';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import {
  assertSafeOutboundUrl,
  createRateLimiter,
  extractAccessTokenFromRequest,
  extractClientIp,
  publicErrorMessage,
  requireCsrfToken,
  stripPrototypePollution,
  verifyAuthToken,
} from '../classes/SecurityGuard';

const uploadModuleZip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const uploadProjectZip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 1 },
});

const zipRateLimiter = createRateLimiter({
  name: 'zip_upload',
  windowMs: 5 * 60 * 1000,
  maxRequests: 15,
  blockDurationMs: 5 * 60 * 1000,
});

let activeViteBuildPromise: Promise<void> | null = null;

async function ensureCompiledSharedDist(): Promise<string> {
  const distDir = path.resolve(ROOT_DIR, 'dist');
  if (!activeViteBuildPromise) {
    activeViteBuildPromise = viteBuild({
      configFile: path.resolve(ROOT_DIR, 'vite.config.ts'),
      base: './',
      build: {
        outDir: distDir,
        emptyOutDir: true,
      },
      logLevel: 'silent',
    })
      .then(() => undefined)
      .finally(() => {
        activeViteBuildPromise = null;
      });
  }
  await activeViteBuildPromise;
  return distDir;
}

const SENSITIVE_MODULE_KEY_REGEX = /secret|token|apikey|api_key|password|privatekey|webhooksecret|clientsecret/i;

function redactModuleConfigSecrets(config: any, preserveAdminValues: boolean): Record<string, any> {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return {};
  if (preserveAdminValues) return config;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(config)) {
    if (SENSITIVE_MODULE_KEY_REGEX.test(k)) {
      out[k] = '';
      if (v) out[`${k}_configured`] = true;
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactModuleConfigSecrets(v, false);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function registerModulesAndProjectRoutes(app: Express) {
  app.get('/api/v1/modules', requireDbAuthIfUsersExist, requireRole(['admin']), async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cached = cacheManager.get<any[]>('modules', 'all_modules');
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-savapp-Cache', 'HIT');
      if (req.headers['if-none-match'] === cached.etag) {
        res.status(304).end();
        return;
      }
      res.json({ success: true, modules: cached.payload });
      return;
    }

    try {
      const fsModules = readFilesystemModules();
      let dbModules: any[] = [];
      if (currentDbConfig.connected) {
        let db: DbAdapter | null = null;
        try {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          const rows = await db.query(`SELECT payload_json FROM ${qId(db.engine, `${p}modules`)}`);
          dbModules = rows.map((r) => safeJsonParse<any>(r.payload_json, null)).filter(Boolean);
        } catch {
          dbModules = [];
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

      const byId = new Map<string, any>();
      for (const m of fsModules) byId.set(m.id, m);
      for (const m of dbModules) {
        const existing = byId.get(m.id);
        if (!existing) continue;
        const dbConfig = m.config && typeof m.config === 'object' ? m.config : {};
        const mergedConfig = { ...(existing.config || {}), ...dbConfig };
        if (
          existing.category === 'accounting' &&
          'apiUrl' in (existing.config || {}) &&
          !m.enabled &&
          !mergedConfig.apiKey &&
          !mergedConfig.companyId
        ) {
          mergedConfig.label = existing.config?.label ?? '';
          mergedConfig.apiUrl = existing.config?.apiUrl ?? '';
        }
        byId.set(m.id, {
          ...m,
          ...existing,
          enabled: m.enabled !== undefined ? Boolean(m.enabled) : existing.enabled,
          config: mergedConfig,
        });
      }
      const list = Array.from(byId.values());
      const env = cacheManager.set('modules', 'all_modules', list, 120);
      res.setHeader('ETag', env.etag);
      res.setHeader('X-savapp-Cache', 'MISS');
      res.json({ success: true, modules: list });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Impossible de lister les modules.') });
    }
  });

  app.get(
    '/api/v1/modules/template/example-zip',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    (_req: Request, res: Response) => {
    try {
      const zip = new AdmZip();
      const techName = 'savapp_loyalty_booster';
      const manifest = {
        id: 'mod_loyalty_booster',
        technicalName: techName,
        name: 'Fidélité Client & Relance Garantie (.zip)',
        version: '1.0.0',
        description:
          'Module exemple style PrestaShop : attribue des points fidélité lors des clôtures SAV et journalise les événements via Hooks.',
        author: 'sav.app Extensions Lab',
        category: 'notification',
        enabled: true,
        hooks: ['actionTicketCreated', 'actionTicketStatusChanged', 'actionInvoiceIssued', 'actionPosSaleCompleted'],
        config: { pointsPerEuro: 1, bonusOnFirstRepair: 25, webhookUrl: '', notifyOnInvoice: true },
      };
      const hooks = {
        actionTicketCreated: {
          type: 'audit',
          handler: 'hookActionTicketCreated',
          message: 'Carte fidélité vérifiée et rattachée au nouveau dossier SAV.',
        },
        actionInvoiceIssued: {
          type: 'notification',
          handler: 'hookActionInvoiceIssued',
          message: "Points fidélité calculés automatiquement suite à l'émission de la facture.",
        },
      };
      const jsCode = `/**\n * Module PrestaShop-style : Fidélité Client & Relance Garantie (${techName})\n * @license Apache-2.0\n */\n\nexport class savappLoyaltyBoosterModule {\n  constructor() {\n    this.name = '${techName}';\n    this.tab = 'notification';\n    this.version = '1.0.0';\n  }\n\n  install(registerHook) {\n    return (\n      registerHook('actionTicketCreated') &&\n      registerHook('actionTicketStatusChanged') &&\n      registerHook('actionInvoiceIssued') &&\n      registerHook('actionPosSaleCompleted')\n    );\n  }\n\n  uninstall() {\n    return true;\n  }\n\n  hookActionTicketCreated({ ticket }) {\n    return { ticketCode: ticket?.code || null, loyaltyReady: true };\n  }\n\n  hookActionInvoiceIssued({ invoice, config }) {\n    const rate = Number(config?.pointsPerEuro ?? 1);\n    const points = Math.floor(Number(invoice?.totalTTC ?? 0) * rate);\n    return { invoiceNumber: invoice?.invoiceNumber, pointsAwarded: points };\n  }\n}\n\nexport default savappLoyaltyBoosterModule;\n`;
      const readme = `# Module sav.app : ${manifest.name}\n\nArchive compatible avec l'installateur ZIP de sav.app (architecture type PrestaShop).\nStructure :\n- ${techName}/manifest.json\n- ${techName}/${techName}.js\n- ${techName}/hooks.json\n- ${techName}/README.md\n`;

      zip.addFile(`${techName}/manifest.json`, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
      zip.addFile(`${techName}/${techName}.js`, Buffer.from(jsCode, 'utf8'));
      zip.addFile(`${techName}/hooks.json`, Buffer.from(JSON.stringify(hooks, null, 2), 'utf8'));
      zip.addFile(`${techName}/README.md`, Buffer.from(readme, 'utf8'));

      const zipBuf = zip.toBuffer();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${techName}.zip"`);
      res.setHeader('Content-Length', zipBuf.length);
      res.send(zipBuf);
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur génération module exemple.') });
    }
  });

  const collectModuleFilesRecursive = (
    baseDir: string,
    currentDir: string,
    relPrefix = '',
    out: Array<{ path: string; size: number; language: string; content: string; isBinary?: boolean }> = []
  ) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.git' ||
        (entry.name.startsWith('.env') && entry.name !== '.env.example')
      ) {
        continue;
      }
      const abs = safeResolveUnder(baseDir, relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        collectModuleFilesRecursive(baseDir, abs, rel, out);
      } else if (entry.isFile()) {
        const stat = fs.statSync(abs);
        const ext = path.extname(entry.name).toLowerCase();
        const langMap: Record<string, string> = {
          '.js': 'javascript',
          '.mjs': 'javascript',
          '.ts': 'typescript',
          '.json': 'json',
          '.php': 'php',
          '.md': 'markdown',
          '.html': 'html',
          '.css': 'css',
          '.xml': 'xml',
          '.txt': 'text',
        };
        const isKnownText = Boolean(langMap[ext]);
        if (!isKnownText || stat.size > 200 * 1024) {
          out.push({
            path: rel,
            size: stat.size,
            language: langMap[ext] || 'binary',
            content: isKnownText
              ? `/* Fichier trop volumineux pour l'aperçu (${stat.size} octets) */`
              : `/* Fichier binaire (${stat.size} octets) */`,
            isBinary: !isKnownText,
          });
        } else {
          out.push({
            path: rel,
            size: stat.size,
            language: langMap[ext] || 'text',
            content: fs.readFileSync(abs, 'utf8'),
            isBinary: false,
          });
        }
      }
    }
    return out;
  };

  app.get(
    '/api/v1/modules/:id/files',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    (req: Request, res: Response) => {
      try {
        const moduleId = String(req.params.id || '').trim();
        const techQuery = String(req.query.technicalName || '').trim();
        const fsModules = readFilesystemModules();
        const matched = fsModules.find(
          (m) => m.id === moduleId || (techQuery && m.technicalName === techQuery) || m.technicalName === moduleId
        );
        const techName = matched?.technicalName || (techQuery ? sanitizeTechnicalName(techQuery) : '');
        if (!techName) {
          res.status(404).json({ success: false, message: 'Dossier du module introuvable sur le disque.' });
          return;
        }
        const targetDir = safeResolveUnder(MODULES_DIR, techName);
        if (!fs.existsSync(targetDir)) {
          res.status(404).json({ success: false, message: `Le répertoire /modules/${techName}/ n'existe pas (module supprimé ?).` });
          return;
        }
        const files = collectModuleFilesRecursive(targetDir, targetDir);
        res.json({
          success: true,
          moduleId: matched?.id || moduleId,
          technicalName: techName,
          moduleDir: `/modules/${techName}`,
          files,
        });
      } catch (err: any) {
        res.status(400).json({ success: false, message: err?.message || 'Impossible de lire les fichiers du module.' });
      }
    }
  );

  app.patch(
    '/api/v1/modules/:id',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const moduleId = String(req.params.id || '').trim();
      if (!moduleId) {
        res.status(400).json({ success: false, message: 'ID du module requis.' });
        return;
      }
      let db: DbAdapter | null = null;
      try {
        const fsModules = readFilesystemModules();
        const matched = fsModules.find((m) => m.id === moduleId || m.technicalName === moduleId);
        if (!matched) {
          res.status(404).json({ success: false, message: 'Module introuvable sur le disque.' });
          return;
        }
        const techName = sanitizeTechnicalName(matched.technicalName || moduleId);
        const manifestPath = safeResolveUnder(MODULES_DIR, path.join(techName, 'manifest.json'));
        const currentManifest = fs.existsSync(manifestPath)
          ? safeJsonParse<any>(fs.readFileSync(manifestPath, 'utf8'), matched)
          : matched;

        const nextEnabled =
          req.body?.enabled !== undefined ? Boolean(req.body.enabled) : Boolean(currentManifest.enabled);
        const sanitizedBodyConfig =
          req.body?.config && typeof req.body.config === 'object' && !Array.isArray(req.body.config)
            ? stripPrototypePollution(req.body.config)
            : null;
        const nextConfig = sanitizedBodyConfig
          ? { ...(currentManifest.config || {}), ...sanitizedBodyConfig }
          : currentManifest.config || {};

        if (typeof nextConfig.webhookUrl === 'string' && nextConfig.webhookUrl.trim()) {
          await assertSafeOutboundUrl(nextConfig.webhookUrl.trim(), { allowHttp: false });
        }

        const updatedManifest = {
          ...currentManifest,
          enabled: nextEnabled,
          config: nextConfig,
        };
        fs.writeFileSync(manifestPath, JSON.stringify(updatedManifest, null, 2), 'utf8');

        const updatedModule = {
          ...matched,
          ...updatedManifest,
          technicalName: techName,
          installPath: `/modules/${techName}`,
        };

        if (currentDbConfig.connected) {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          await ensureAllTables(db, p);
          if (db.engine === 'postgresql') {
            await db.query(
              `INSERT INTO "${p}modules" ("id_module", "payload_json") VALUES ($1, $2) ON CONFLICT ("id_module") DO UPDATE SET "payload_json" = EXCLUDED."payload_json"`,
              [updatedModule.id, JSON.stringify(updatedModule)]
            );
          } else {
            await db.query(
              `INSERT INTO \`${p}modules\` (\`id_module\`, \`payload_json\`) VALUES (?, ?) ON DUPLICATE KEY UPDATE \`payload_json\` = VALUES(\`payload_json\`)`,
              [updatedModule.id, JSON.stringify(updatedModule)]
            );
          }
        }

        cacheManager.invalidateNamespace('modules');
        res.json({ success: true, module: updatedModule });
      } catch (err: any) {
        res.status(400).json({ success: false, message: err?.message || 'Impossible de mettre à jour le module.' });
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

  app.get('/api/v1/hooks/:hookName', requireDbAuthIfUsersExist, requireRole(['admin']), (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const hookName = String(req.params.hookName || '').trim();
      const activeIdsParam = String(req.query.activeIds || '').trim();
      const explicitActiveIds = activeIdsParam
        ? new Set(activeIdsParam.split(',').map((s) => s.trim()).filter(Boolean))
        : null;

      const fsModules = readFilesystemModules();
      const activeForHook = fsModules.filter((m) => {
        const isAttached = Array.isArray(m.hooks) && m.hooks.includes(hookName);
        if (!isAttached) return false;
        if (explicitActiveIds) return explicitActiveIds.has(m.id);
        return Boolean(m.enabled);
      });

      const widgets = activeForHook.map((m) => ({
        moduleId: m.id,
        technicalName: m.technicalName,
        name: m.name,
        version: m.version,
        description: m.description,
        installPath: m.installPath,
        config: redactModuleConfigSecrets(m.config || {}, false),
        dashboardView: m.dashboardView || null,
        hookAction: m.hookActions?.[hookName] || null,
      }));

      res.json({ success: true, hookName, widgets });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur lors de la résolution du hook.') });
    }
  });

  app.post(
    '/api/v1/modules/inspect-zip',
    zipRateLimiter,
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    uploadModuleZip.single('file'),
    (req: Request, res: Response) => {
    try {
      const zipBuffer = getZipBufferFromRequest(req, 10 * 1024 * 1024);
      if (!zipBuffer) {
        res.status(400).json({ success: false, message: 'Aucun fichier .zip reçu.' });
        return;
      }
      const { moduleObj, rootPrefix, fileEntries } = parseModuleZipBuffer(zipBuffer);
      const files = fileEntries.map((e) => {
        const rel = sanitizeZipRelPath(e.entryName);
        return rootPrefix && rel.startsWith(rootPrefix) ? rel.slice(rootPrefix.length) : rel;
      });
      res.json({
        success: true,
        inspection: {
          technicalName: moduleObj.technicalName,
          name: moduleObj.name,
          version: moduleObj.version,
          author: moduleObj.author,
          description: moduleObj.description,
          category: moduleObj.category,
          hooks: moduleObj.hooks,
          filesCount: files.length,
          files,
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err?.message || 'Archive module invalide.' });
    }
  });

  app.post(
    '/api/v1/modules/install-zip',
    zipRateLimiter,
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    uploadModuleZip.single('file'),
    async (req: Request, res: Response) => {
      let db: DbAdapter | null = null;
      let stagingJobDir: string | null = null;
      try {
        const zipBuffer = getZipBufferFromRequest(req, 10 * 1024 * 1024);
        if (!zipBuffer) {
          res.status(400).json({ success: false, message: 'Veuillez sélectionner une archive .zip de module.' });
          return;
        }

        const { moduleObj, rootPrefix, fileEntries } = parseModuleZipBuffer(zipBuffer);
        fs.mkdirSync(UNPACK_MODULES_DIR, { recursive: true });
        fs.mkdirSync(MODULES_DIR, { recursive: true });

        const jobId = `mod_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        stagingJobDir = safeResolveUnder(UNPACK_MODULES_DIR, jobId);
        fs.mkdirSync(stagingJobDir, { recursive: true });

        const extractedFiles: string[] = [];
        for (const entry of fileEntries) {
          const fullRel = sanitizeZipRelPath(entry.entryName);
          const innerRel = rootPrefix && fullRel.startsWith(rootPrefix) ? fullRel.slice(rootPrefix.length) : fullRel;
          if (!innerRel) continue;
          const stagePath = safeResolveUnder(stagingJobDir, innerRel);
          fs.mkdirSync(path.dirname(stagePath), { recursive: true });
          fs.writeFileSync(stagePath, entry.getData());
          extractedFiles.push(innerRel);
        }

        const stagedManifestPath = safeResolveUnder(stagingJobDir, 'manifest.json');
        fs.writeFileSync(stagedManifestPath, JSON.stringify(moduleObj, null, 2), 'utf8');
        if (!extractedFiles.includes('manifest.json')) extractedFiles.push('manifest.json');

        const targetModuleDir = safeResolveUnder(MODULES_DIR, moduleObj.technicalName);
        copyDirContentsRecursive(stagingJobDir, targetModuleDir);

        if (currentDbConfig.connected) {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          await ensureAllTables(db, p);
          if (db.engine === 'postgresql') {
            await db.query(
              `INSERT INTO "${p}modules" ("id_module", "payload_json") VALUES ($1, $2) ON CONFLICT ("id_module") DO UPDATE SET "payload_json" = EXCLUDED."payload_json"`,
              [moduleObj.id, JSON.stringify(moduleObj)]
            );
          } else {
            await db.query(
              `INSERT INTO \`${p}modules\` (\`id_module\`, \`payload_json\`) VALUES (?, ?) ON DUPLICATE KEY UPDATE \`payload_json\` = VALUES(\`payload_json\`)`,
              [moduleObj.id, JSON.stringify(moduleObj)]
            );
          }
        }

        cacheManager.invalidateNamespace('modules');
        cacheManager.invalidateNamespace('architecture');
        cacheManager.invalidateNamespace('integrity');
        logger.info('MODULE_ZIP_INSTALLED', `Module ${moduleObj.technicalName} installé dans /modules/`, {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
        });

        const unpackDirRel = `/var/unpack/modules/${jobId}`;
        res.json({
          success: true,
          module: moduleObj,
          unpackDir: unpackDirRel,
          extractedFiles,
          message: `Module « ${moduleObj.name} » décompressé via ${unpackDirRel}/ et installé dans /modules/${moduleObj.technicalName}/`,
        });
      } catch (err: any) {
        res.status(400).json({
          success: false,
          message: err?.message || "Échec de l'installation du module .zip.",
        });
      } finally {
        if (stagingJobDir && fs.existsSync(stagingJobDir)) {
          try {
            fs.rmSync(stagingJobDir, { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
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

  app.post(
    '/api/v1/modules/export-zip',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      try {
        const mod = req.body?.module || req.body;
        if (!mod || !mod.name) {
          res.status(400).json({ success: false, message: 'Métadonnées du module requises.' });
          return;
        }
        const techName = sanitizeTechnicalName(mod.technicalName || mod.id || mod.name);
        const zip = new AdmZip();
        const moduleDir = safeResolveUnder(MODULES_DIR, techName);
        if (fs.existsSync(moduleDir)) {
          addDirectoryToZip(zip, moduleDir, techName);
        } else {
          zip.addFile(`${techName}/manifest.json`, Buffer.from(JSON.stringify({ ...mod, technicalName: techName }, null, 2), 'utf8'));
          zip.addFile(
            `${techName}/README.md`,
            Buffer.from(`# ${mod.name}\n\nVersion: ${mod.version || '1.0.0'}\nAuteur: ${mod.author || 'sav.app'}\n`, 'utf8')
          );
        }
        const buf = zip.toBuffer();
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${techName}.zip"`);
        res.setHeader('Content-Length', buf.length);
        res.send(buf);
      } catch (err: any) {
        res.status(400).json({ success: false, message: err?.message || "Impossible d'exporter le module." });
      }
    }
  );

  app.delete(
    '/api/v1/modules/:id',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const moduleId = String(req.params.id || '').trim();
      const technicalNameRaw = String(req.query.technicalName || '').trim();
      if (!moduleId) {
        res.status(400).json({ success: false, message: 'ID du module manquant.' });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        const fsModules = readFilesystemModules();
        const matched = fsModules.find(
          (m) => m.id === moduleId || m.technicalName === technicalNameRaw || m.technicalName === moduleId
        );
        if (matched?.isCore) {
          res.status(403).json({
            success: false,
            message: 'Les modules Core système ne peuvent pas être supprimés (vous pouvez les désactiver).',
          });
          return;
        }

        const dirCandidates = new Set<string>();
        if (matched?.installPath && String(matched.installPath).startsWith('/modules/')) {
          dirCandidates.add(String(matched.installPath).slice('/modules/'.length));
        }
        if (matched?.technicalName) {
          dirCandidates.add(String(matched.technicalName));
        }
        if (technicalNameRaw) {
          dirCandidates.add(sanitizeTechnicalName(technicalNameRaw));
        }
        if (moduleId && /^[a-zA-Z0-9_-]+$/.test(moduleId)) {
          dirCandidates.add(moduleId);
        }

        const deletedDirs: string[] = [];
        for (const candidate of dirCandidates) {
          if (!candidate) continue;
          try {
            const safeName = sanitizeTechnicalName(candidate);
            const targetDir = safeResolveUnder(MODULES_DIR, safeName);
            if (fs.existsSync(targetDir)) {
              fs.rmSync(targetDir, { recursive: true, force: true });
              deletedDirs.push(`/modules/${safeName}`);
            }
          } catch {
            // ignore invalid candidate name
          }
        }

        if (currentDbConfig.connected) {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          await db.query(
            `DELETE FROM ${qId(db.engine, `${p}modules`)} WHERE ${qId(db.engine, 'id_module')} = ${ph(db.engine, 1)}`,
            [moduleId]
          );
        }

        cacheManager.invalidateNamespace('modules');
        cacheManager.invalidateNamespace('architecture');
        cacheManager.invalidateNamespace('integrity');
        logger.info('MODULE_ZIP_UNINSTALLED', `Module ${moduleId} désinstallé (${deletedDirs.join(', ') || 'aucun dossier'}).`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        res.json({
          success: true,
          moduleId,
          deletedDirs,
          message:
            deletedDirs.length > 0
              ? `Module désinstallé et dossier ${deletedDirs[0]} supprimé. Vous pouvez le retélécharger depuis la boutique.`
              : 'Module désinstallé avec succès.',
        });
      } catch (err: any) {
        res.status(400).json({ success: false, message: err?.message || 'Impossible de désinstaller le module.' });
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

  app.get('/api/v1/project/info', requireDbAuthIfUsersExist, requireRole(['admin']), (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const versionInfo = readCoreVersionInfo();
      const manifestPath = safeResolveUnder(INSTALL_DIR, 'savapp-manifest.json');
      const manifest = fs.existsSync(manifestPath)
        ? { ...safeJsonParse(fs.readFileSync(manifestPath, 'utf8'), {}), version: versionInfo.version, channel: versionInfo.channel }
        : { name: 'SAV.APP', version: versionInfo.version, channel: versionInfo.channel, architecture: 'prestashop-modular' };
      const fsModules = readFilesystemModules();
      res.json({
        success: true,
        manifest,
        modulesOnDisk: fsModules.length,
        modules: fsModules,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur lecture manifeste projet.') });
    }
  });

  app.get('/api/v1/project/export-zip', requireAuthIfDbUsersExistOptional, requireRole(['admin']), async (req: Request, res: Response) => {
    try {
      const target = String(req.query?.target || 'shared') === 'source' ? 'source' : 'shared';
      const distDir = await ensureCompiledSharedDist();

      const zip = new AdmZip();

      // Compiled production frontend (pure HTML/JS/CSS, zero .tsx required on shared hosting)
      if (fs.existsSync(distDir)) {
        addDirectoryToZip(zip, distDir, 'dist');
        const distIndexHtml = path.join(distDir, 'index.html');
        if (fs.existsSync(distIndexHtml)) {
          zip.addFile('index.html', fs.readFileSync(distIndexHtml));
        }
        const distAssetsDir = path.join(distDir, 'assets');
        if (fs.existsSync(distAssetsDir)) {
          addDirectoryToZip(zip, distAssetsDir, 'assets');
        }
      }

      const phpRootFiles = ['index.php', '.htaccess', 'metadata.json', 'version.json', '.env.example'];
      for (const fileName of phpRootFiles) {
        const abs = path.resolve(ROOT_DIR, fileName);
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          zip.addLocalFile(abs, '');
        }
      }

      for (const dirName of ['classes', 'public', 'modules', 'install', 'api', 'var']) {
        const absDir = path.resolve(ROOT_DIR, dirName);
        if (fs.existsSync(absDir)) {
          addDirectoryToZip(zip, absDir, dirName);
        }
      }

      if (target === 'source') {
        for (const srcFile of ['package.json', 'tsconfig.json', 'vite.config.ts', 'server.ts', '.gitignore']) {
          const abs = path.resolve(ROOT_DIR, srcFile);
          if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
            zip.addLocalFile(abs, '');
          }
        }
        for (const srcDir of ['src', 'server']) {
          const absDir = path.resolve(ROOT_DIR, srcDir);
          if (fs.existsSync(absDir)) {
            addDirectoryToZip(zip, absDir, srcDir);
          }
        }
      }

      const manifestPath = safeResolveUnder(INSTALL_DIR, 'savapp-manifest.json');
      const baseManifest = fs.existsSync(manifestPath)
        ? safeJsonParse<any>(fs.readFileSync(manifestPath, 'utf8'), {})
        : {};
      const fsModules = readFilesystemModules();

      const versionInfo = readCoreVersionInfo();
      const projectMeta = {
        name: baseManifest.name || versionInfo.name || 'SAV.APP',
        version: versionInfo.version,
        channel: versionInfo.channel,
        architecture: 'prestashop-modular',
        buildTarget: target,
        compiledFrontend: true,
        exportedAt: new Date().toISOString(),
        directories: ['/dist', '/assets', '/install', '/var/unpack/modules', '/var/unpack/project', '/var/cache', '/var/logs', '/modules', '/api', '/classes', '/config'],
        modulesCount: fsModules.length,
        modules: fsModules.map((m) => ({
          id: m.id,
          technicalName: m.technicalName,
          name: m.name,
          version: m.version,
          category: m.category,
        })),
      };

      const installGuide = `sav.app Enterprise — Build Compilé Prêt pour Hébergement Mutualisé (PHP / Apache)
Version : ${projectMeta.version}
Cible   : ${target === 'shared' ? 'Hébergement Mutualisé PHP 8+ (Build HTML/JS/CSS déjà compilé, zéro .tsx)' : 'Complet (Compilé + Sources TSX/TS)'}
Exporté : ${projectMeta.exportedAt}

1) DÉPLOIEMENT DIRECT SUR HÉBERGEUR MUTUALISÉ (OVH, HOSTINGER, O2SWITCH, IONOS, CPANEL) :
   - Décompressez cette archive dans /www/ ou /public_html/ (ou un sous-dossier /savapp/).
   - Les fichiers frontend sont DÉJÀ COMPILÉS en HTML/JS/CSS dans /dist/, /assets/ et /index.html (aucun Node.js ni .tsx requis !).
   - Ouvrez https://votre-domaine.fr/ (index.php redirige automatiquement vers /install/index.php).
   - Renseignez votre base MySQL/MariaDB et votre compte administrateur :
     /install/index.php crée les tables SQL, génère /config/settings.inc.php et crée /var/install.lock (vous pouvez ensuite supprimer /install/).
   - Les appels /api/v1/* sont routés automatiquement vers /api/index.php via .htaccess.

2) SÉCURITÉ & CACHE (/var/, /config/, .htaccess) :
   - .htaccess bloque l'accès direct à /config/, /var/, /classes/, /install/sql/ et active la compression Gzip.
`;

      zip.addFile('savapp-project.json', Buffer.from(JSON.stringify(projectMeta, null, 2), 'utf8'));
      zip.addFile('INSTALL.txt', Buffer.from(installGuide, 'utf8'));

      const zipBuf = zip.toBuffer();
      const safeVer = String(projectMeta.version).replace(/[^a-zA-Z0-9._-]/g, '');
      const filename =
        target === 'shared'
          ? `savapp-mutualise-compile-v${safeVer}.zip`
          : `savapp-prestashop-core-v${safeVer}.zip`;
      logger.info('PROJECT_ZIP_EXPORTED', `Archive projet exportée (${filename}, mode=${target})`, {
        ip: extractClientIp(req),
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', zipBuf.length);
      res.send(zipBuf);
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur lors de la compilation et création du ZIP projet.') });
    }
  });

  app.post(
    '/api/v1/project/inspect-zip',
    zipRateLimiter,
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    uploadProjectZip.single('file'),
    (req: Request, res: Response) => {
    try {
      const zipBuffer = getZipBufferFromRequest(req, 50 * 1024 * 1024);
      if (!zipBuffer) {
        res.status(400).json({ success: false, message: 'Aucun fichier .zip de projet reçu.' });
        return;
      }
      verifyZipMagicBytes(zipBuffer);
      const zip = new AdmZip(zipBuffer);
      const entries = validateZipSafety(zip, { maxEntries: 2500, maxUncompressedBytes: 100 * 1024 * 1024 });

      const fileEntries = entries.filter((e) => !e.isDirectory);
      const relPaths = fileEntries.map((e) => sanitizeZipRelPath(e.entryName));

      let wrapperPrefix = '';
      if (!relPaths.includes('package.json') && !relPaths.includes('savapp-project.json') && !relPaths.includes('index.php')) {
        const wrappedPkg = relPaths.find(
          (p) => p.split('/').length === 2 && (p.endsWith('/package.json') || p.endsWith('/savapp-project.json') || p.endsWith('/index.php'))
        );
        if (wrappedPkg) wrapperPrefix = `${wrappedPkg.split('/')[0]}/`;
      }

      const stripWrap = (p: string) => (wrapperPrefix && p.startsWith(wrapperPrefix) ? p.slice(wrapperPrefix.length) : p);
      const normalizedPaths = relPaths.map(stripWrap);

      const findJson = (target: string) => {
        const entry = fileEntries.find((e) => stripWrap(sanitizeZipRelPath(e.entryName)) === target);
        return entry ? safeJsonParse<any>(entry.getData().toString('utf8'), null) : null;
      };

      const projectMeta = findJson('savapp-project.json');
      const installManifest = findJson('install/savapp-manifest.json');
      const pkgJson = findJson('package.json');

      const hasPackageJson = normalizedPaths.includes('package.json');
      const hasServerTs = normalizedPaths.includes('server.ts');
      const hasSrcDir = normalizedPaths.some((p) => p.startsWith('src/'));
      const hasCompiledDist =
        normalizedPaths.includes('dist/index.html') ||
        normalizedPaths.some((p) => p.startsWith('assets/') && p.endsWith('.js'));
      const hasInstallManifest = normalizedPaths.includes('install/savapp-manifest.json') || Boolean(projectMeta);
      const hasDataSnapshot = normalizedPaths.includes('savapp-state.json') || normalizedPaths.includes('backup/savapp-backup.json');
      const hasPhpApi = normalizedPaths.includes('api/index.php') || normalizedPaths.includes('public/savapp_api.php');
      const hasPhpInstaller = normalizedPaths.includes('install/index.php') || normalizedPaths.includes('index.php');

      if (!hasPackageJson && !hasCompiledDist && !hasInstallManifest && !hasPhpInstaller && !hasPhpApi && !normalizedPaths.some((p) => p.startsWith('modules/'))) {
        throw new Error(
          'Archive non reconnue comme un package sav.app valide (dist/index.html, savapp-project.json, install/index.php ou dossier modules/ requis).'
        );
      }

      const modulesFound: Array<{ technicalName: string; name: string; version: string; category: string }> = [];
      for (const entry of fileEntries) {
        const rel = stripWrap(sanitizeZipRelPath(entry.entryName));
        const match = rel.match(/^modules\/([^/]+)\/manifest\.json$/);
        if (match) {
          const parsed = safeJsonParse<any>(entry.getData().toString('utf8'), null);
          if (parsed && parsed.name) {
            modulesFound.push({
              technicalName: parsed.technicalName || match[1],
              name: parsed.name,
              version: parsed.version || '1.0.0',
              category: parsed.category || 'custom',
            });
          }
        }
      }

      const totalBytes = fileEntries.reduce((sum, e) => sum + Math.max(0, Number(e.header.size || 0)), 0);

      res.json({
        success: true,
        inspection: {
          name: projectMeta?.name || installManifest?.name || pkgJson?.name || 'Package sav.app',
          version: projectMeta?.version || installManifest?.version || pkgJson?.version || '2.7.0',
          architecture: projectMeta?.architecture || installManifest?.architecture || 'prestashop-modular',
          totalFiles: fileEntries.length,
          totalBytes,
          hasPackageJson,
          hasServerTs,
          hasSrcDir,
          hasCompiledDist,
          hasInstallManifest,
          hasDataSnapshot,
          hasPhpApi,
          hasPhpInstaller,
          modulesFound,
          sampleFiles: normalizedPaths.slice(0, 15),
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err?.message || 'Archive projet invalide.' });
    }
  });

  app.post(
    '/api/v1/project/install-zip',
    zipRateLimiter,
    requireCsrfToken,
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    (req: Request, res: Response) => {
      logger.security(
        'SECURITY',
        'PROJECT_ZIP_DEPLOY_REMOVED',
        'Tentative d’appel à /api/v1/project/install-zip (fonctionnalité retirée pour prévention RCE).',
        {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'blocked',
        }
      );
      res.status(410).json({
        success: false,
        code: 'PROJECT_DEPLOY_REMOVED',
        message: 'Déploiement ZIP projet désactivé et retiré par sécurité. Déployez les mises à jour via votre pipeline CI/CD.',
      });
    }
  );
}
