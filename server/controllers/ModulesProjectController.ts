/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import multer from 'multer';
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
import {
  currentDbConfig,
  DbAdapter,
  ensureAllTables,
  openConnection,
  ph,
  qId,
  requireAuthIfDbUsersExistOptional,
  requireRole,
} from '../classes/DatabaseManager';
import {
  addDirectoryToZip,
  copyDirContentsRecursive,
  getZipBufferFromRequest,
  parseModuleZipBuffer,
  readFilesystemModules,
  safeJsonParse,
  safeResolveUnder,
  sanitizeTechnicalName,
  sanitizeZipRelPath,
  validateZipSafety,
} from '../classes/ZipUtils';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import { createRateLimiter, extractClientIp, requireCsrfToken } from '../classes/SecurityGuard';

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

export function registerModulesAndProjectRoutes(app: Express) {
  app.get('/api/v1/modules', async (req: Request, res: Response) => {
    const cached = cacheManager.get<any[]>('modules', 'all_modules');
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-SAVIO-Cache', 'HIT');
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
        byId.set(m.id, existing ? { ...existing, ...m } : m);
      }
      const list = Array.from(byId.values());
      const env = cacheManager.set('modules', 'all_modules', list, 120);
      res.setHeader('ETag', env.etag);
      res.setHeader('X-SAVIO-Cache', 'MISS');
      res.json({ success: true, modules: list });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Impossible de lister les modules.' });
    }
  });

  app.get('/api/v1/modules/template/example-zip', (_req: Request, res: Response) => {
    try {
      const zip = new AdmZip();
      const techName = 'savio_loyalty_booster';
      const manifest = {
        id: 'mod_loyalty_booster',
        technicalName: techName,
        name: 'Fidélité Client & Relance Garantie (.zip)',
        version: '1.0.0',
        description:
          'Module exemple style PrestaShop : attribue des points fidélité lors des clôtures SAV et journalise les événements via Hooks.',
        author: 'SAV.IO Extensions Lab',
        category: 'notification',
        enabled: true,
        hooks: ['actionTicketCreated', 'actionTicketStatusChanged', 'actionInvoiceIssued', 'actionPosSaleCompleted'],
        config: { pointsPerEuro: 1, bonusOnFirstRepair: 25, webhookUrl: '', notifyOnInvoice: true },
      };
      const hooks = {
        actionTicketCreated: { type: 'audit', message: 'Carte fidélité vérifiée et rattachée au nouveau dossier SAV.' },
        actionInvoiceIssued: { type: 'notification', message: "Points fidélité calculés automatiquement suite à l'émission de la facture." },
      };
      const readme = `# Module SAV.IO : ${manifest.name}\n\nArchive compatible avec l'installateur ZIP de SAV.IO (architecture type PrestaShop).\nStructure :\n- ${techName}/manifest.json\n- ${techName}/hooks.json\n- ${techName}/README.md\n`;

      zip.addFile(`${techName}/manifest.json`, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
      zip.addFile(`${techName}/hooks.json`, Buffer.from(JSON.stringify(hooks, null, 2), 'utf8'));
      zip.addFile(`${techName}/README.md`, Buffer.from(readme, 'utf8'));

      const zipBuf = zip.toBuffer();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${techName}.zip"`);
      res.setHeader('Content-Length', zipBuf.length);
      res.send(zipBuf);
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Erreur génération module exemple.' });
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
            Buffer.from(`# ${mod.name}\n\nVersion: ${mod.version || '1.0.0'}\nAuteur: ${mod.author || 'SAV.IO'}\n`, 'utf8')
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
        const matched = fsModules.find((m) => m.id === moduleId || m.technicalName === technicalNameRaw);
        if (matched?.isCore) {
          res.status(403).json({
            success: false,
            message: 'Les modules Core système ne peuvent pas être supprimés (vous pouvez les désactiver).',
          });
          return;
        }

        const techName = matched?.technicalName || (technicalNameRaw ? sanitizeTechnicalName(technicalNameRaw) : '');
        if (techName) {
          const targetDir = safeResolveUnder(MODULES_DIR, techName);
          if (fs.existsSync(targetDir)) {
            fs.rmSync(targetDir, { recursive: true, force: true });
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
        logger.info('MODULE_ZIP_UNINSTALLED', `Module ${moduleId} désinstallé.`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        res.json({ success: true, moduleId, message: 'Module désinstallé avec succès.' });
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

  app.get('/api/v1/project/info', (_req: Request, res: Response) => {
    try {
      const manifestPath = safeResolveUnder(INSTALL_DIR, 'savio-manifest.json');
      const manifest = fs.existsSync(manifestPath)
        ? safeJsonParse(fs.readFileSync(manifestPath, 'utf8'), {})
        : { name: 'SAV.IO Enterprise', version: '2.7.0', architecture: 'prestashop-modular' };
      const fsModules = readFilesystemModules();
      res.json({
        success: true,
        manifest,
        modulesOnDisk: fsModules.length,
        modules: fsModules,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Erreur lecture manifeste projet.' });
    }
  });

  app.get('/api/v1/project/export-zip', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (_req: Request, res: Response) => {
    try {
      const zip = new AdmZip();
      const rootFiles = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'index.html',
        'index.php',
        '.htaccess',
        'metadata.json',
        '.env.example',
        '.gitignore',
        'server.ts',
      ];
      for (const fileName of rootFiles) {
        const abs = path.resolve(ROOT_DIR, fileName);
        if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          zip.addLocalFile(abs, '');
        }
      }

      for (const dirName of ['src', 'server', 'classes', 'public', 'modules', 'install', 'api', 'var', 'config']) {
        const absDir = path.resolve(ROOT_DIR, dirName);
        if (fs.existsSync(absDir)) {
          addDirectoryToZip(zip, absDir, dirName);
        }
      }

      const manifestPath = safeResolveUnder(INSTALL_DIR, 'savio-manifest.json');
      const baseManifest = fs.existsSync(manifestPath)
        ? safeJsonParse<any>(fs.readFileSync(manifestPath, 'utf8'), {})
        : {};
      const fsModules = readFilesystemModules();

      const projectMeta = {
        name: baseManifest.name || 'SAV.IO Enterprise',
        version: baseManifest.version || '2.7.0',
        architecture: 'prestashop-modular',
        exportedAt: new Date().toISOString(),
        directories: ['/install', '/var/unpack/modules', '/var/unpack/project', '/var/cache', '/var/logs', '/modules', '/api', '/classes', '/config'],
        modulesCount: fsModules.length,
        modules: fsModules.map((m) => ({
          id: m.id,
          technicalName: m.technicalName,
          name: m.name,
          version: m.version,
          category: m.category,
        })),
      };

      const installGuide = `SAV.IO Enterprise — Package d'Installation (Architecture type PrestaShop)
Version : ${projectMeta.version}
Exporté le : ${projectMeta.exportedAt}

1) INSTALLATION SUR HÉBERGEMENT PHP / APACHE / OVH / HOSTINGER :
   - Déposez cette archive dans www/ ou public_html/ (.htaccess + index.php + /classes/ + /install/ + /api/ + /var/ + /modules/ + /config/).
   - Ouvrez /install/index.php ou /install/Install_SAVIO.html dans votre navigateur.
   - L'installeur vérifie PHP >= 8.0, ZipArchive, PDO MySQL, exécute /install/sql/schema.sql, génère /config/settings.inc.php et crée /install/install.lock.

2) INSTALLATION SUR SERVEUR NODE.JS / VPS / DOCKER :
   - Décompressez l'archive .zip -> npm install && npm run build && npm start (port 3000)

3) CACHE & SÉCURITÉ :
   - /var/cache/ (cache applicatif), /var/logs/ (journaux rotatifs), .htaccess (protection des répertoires et compression HTTP).
`;

      zip.addFile('savio-project.json', Buffer.from(JSON.stringify(projectMeta, null, 2), 'utf8'));
      zip.addFile('INSTALL.txt', Buffer.from(installGuide, 'utf8'));

      const zipBuf = zip.toBuffer();
      const filename = `savio-prestashop-core-v${String(projectMeta.version).replace(/[^a-zA-Z0-9._-]/g, '')}.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', zipBuf.length);
      res.send(zipBuf);
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Erreur lors de la création du ZIP projet.' });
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
      const zip = new AdmZip(zipBuffer);
      const entries = validateZipSafety(zip, { maxEntries: 2500, maxUncompressedBytes: 100 * 1024 * 1024 });

      const fileEntries = entries.filter((e) => !e.isDirectory);
      const relPaths = fileEntries.map((e) => sanitizeZipRelPath(e.entryName));

      let wrapperPrefix = '';
      if (!relPaths.includes('package.json') && !relPaths.includes('savio-project.json') && !relPaths.includes('index.php')) {
        const wrappedPkg = relPaths.find(
          (p) => p.split('/').length === 2 && (p.endsWith('/package.json') || p.endsWith('/savio-project.json') || p.endsWith('/index.php'))
        );
        if (wrappedPkg) wrapperPrefix = `${wrappedPkg.split('/')[0]}/`;
      }

      const stripWrap = (p: string) => (wrapperPrefix && p.startsWith(wrapperPrefix) ? p.slice(wrapperPrefix.length) : p);
      const normalizedPaths = relPaths.map(stripWrap);

      const findJson = (target: string) => {
        const entry = fileEntries.find((e) => stripWrap(sanitizeZipRelPath(e.entryName)) === target);
        return entry ? safeJsonParse<any>(entry.getData().toString('utf8'), null) : null;
      };

      const projectMeta = findJson('savio-project.json');
      const installManifest = findJson('install/savio-manifest.json');
      const pkgJson = findJson('package.json');

      const hasPackageJson = normalizedPaths.includes('package.json');
      const hasServerTs = normalizedPaths.includes('server.ts');
      const hasSrcDir = normalizedPaths.some((p) => p.startsWith('src/'));
      const hasInstallManifest = normalizedPaths.includes('install/savio-manifest.json') || Boolean(projectMeta);
      const hasDataSnapshot = normalizedPaths.includes('savio-state.json') || normalizedPaths.includes('backup/savio-backup.json');
      const hasPhpApi = normalizedPaths.includes('api/index.php') || normalizedPaths.includes('public/savio_api.php');
      const hasPhpInstaller = normalizedPaths.includes('install/index.php') || normalizedPaths.includes('index.php');

      if (!hasPackageJson && !hasInstallManifest && !hasPhpInstaller && !hasPhpApi && !normalizedPaths.some((p) => p.startsWith('modules/'))) {
        throw new Error(
          'Archive non reconnue comme un package SAV.IO valide (package.json, savio-project.json, install/index.php ou dossier modules/ requis).'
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
          name: projectMeta?.name || installManifest?.name || pkgJson?.name || 'Package SAV.IO',
          version: projectMeta?.version || installManifest?.version || pkgJson?.version || '2.7.0',
          architecture: projectMeta?.architecture || installManifest?.architecture || 'prestashop-modular',
          totalFiles: fileEntries.length,
          totalBytes,
          hasPackageJson,
          hasServerTs,
          hasSrcDir,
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
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    uploadProjectZip.single('file'),
    async (req: Request, res: Response) => {
      let db: DbAdapter | null = null;
      let stagingJobDir: string | null = null;
      try {
        const zipBuffer = getZipBufferFromRequest(req, 50 * 1024 * 1024);
        if (!zipBuffer) {
          res.status(400).json({ success: false, message: 'Veuillez sélectionner une archive .zip de projet.' });
          return;
        }

        const installModules = String(req.body?.installModules ?? 'true') !== 'false';
        const applyCoreFiles = String(req.body?.applyCoreFiles ?? 'false') === 'true';

        const zip = new AdmZip(zipBuffer);
        const entries = validateZipSafety(zip, { maxEntries: 2500, maxUncompressedBytes: 100 * 1024 * 1024 });
        const fileEntries = entries.filter((e) => !e.isDirectory);
        const relPaths = fileEntries.map((e) => sanitizeZipRelPath(e.entryName));

        let wrapperPrefix = '';
        if (!relPaths.includes('package.json') && !relPaths.includes('savio-project.json') && !relPaths.includes('index.php')) {
          const wrappedPkg = relPaths.find(
            (p) => p.split('/').length === 2 && (p.endsWith('/package.json') || p.endsWith('/savio-project.json') || p.endsWith('/index.php'))
          );
          if (wrappedPkg) wrapperPrefix = `${wrappedPkg.split('/')[0]}/`;
        }
        const stripWrap = (p: string) => (wrapperPrefix && p.startsWith(wrapperPrefix) ? p.slice(wrapperPrefix.length) : p);

        fs.mkdirSync(UNPACK_PROJECT_DIR, { recursive: true });
        const jobId = `prj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        stagingJobDir = safeResolveUnder(UNPACK_PROJECT_DIR, jobId);
        fs.mkdirSync(stagingJobDir, { recursive: true });

        const safeCorePrefixes = ['install/', 'public/', 'api/', 'classes/'];
        if (applyCoreFiles) safeCorePrefixes.push('src/');

        let extractedCount = 0;
        const installedModules: any[] = [];
        let projectMeta: any = null;
        let dataSnapshot: any = null;

        for (const entry of fileEntries) {
          const rel = stripWrap(sanitizeZipRelPath(entry.entryName));
          if (!rel) continue;
          if (rel === 'install/install.lock' || rel === 'config/settings.inc.php' || rel === 'config/core-checksums.json' || rel.startsWith('var/unpack/')) {
            continue;
          }

          const stagedFile = safeResolveUnder(stagingJobDir, rel);
          fs.mkdirSync(path.dirname(stagedFile), { recursive: true });
          fs.writeFileSync(stagedFile, entry.getData());

          if (rel === 'savio-project.json' || rel === 'install/savio-manifest.json') {
            projectMeta = safeJsonParse<any>(fs.readFileSync(stagedFile, 'utf8'), projectMeta);
          }
          if (rel === 'savio-state.json' || rel === 'backup/savio-backup.json') {
            dataSnapshot = safeJsonParse<any>(fs.readFileSync(stagedFile, 'utf8'), null);
          }

          if (installModules && rel.startsWith('modules/')) {
            const sub = rel.slice('modules/'.length);
            const segs = sub.split('/').filter(Boolean);
            if (segs.length >= 1) {
              if (segs.length === 1 && segs[0] === 'README.md') {
                const dest = safeResolveUnder(MODULES_DIR, 'README.md');
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.copyFileSync(stagedFile, dest);
                extractedCount++;
              } else if (SAFE_TECH_NAME_REGEX.test(segs[0])) {
                const dest = safeResolveUnder(MODULES_DIR, sub);
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.copyFileSync(stagedFile, dest);
                extractedCount++;
                if (segs.length === 2 && segs[1] === 'manifest.json') {
                  const modJson = safeJsonParse<any>(fs.readFileSync(stagedFile, 'utf8'), null);
                  if (modJson && modJson.id && modJson.name) {
                    installedModules.push({
                      ...modJson,
                      technicalName: modJson.technicalName || segs[0],
                      installPath: `/modules/${segs[0]}`,
                    });
                  }
                }
              }
            }
            continue;
          }

          if (safeCorePrefixes.some((pref) => rel.startsWith(pref)) || rel === 'index.php') {
            const dest = safeResolveUnder(ROOT_DIR, rel);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(stagedFile, dest);
            extractedCount++;
          }
        }

        if (currentDbConfig.connected) {
          db = await openConnection(currentDbConfig);
          const p = validatePrefix(currentDbConfig.prefix);
          await ensureAllTables(db, p);
          for (const mod of installedModules) {
            if (db.engine === 'postgresql') {
              await db.query(
                `INSERT INTO "${p}modules" ("id_module", "payload_json") VALUES ($1, $2) ON CONFLICT ("id_module") DO UPDATE SET "payload_json" = EXCLUDED."payload_json"`,
                [mod.id, JSON.stringify(mod)]
              );
            } else {
              await db.query(
                `INSERT INTO \`${p}modules\` (\`id_module\`, \`payload_json\`) VALUES (?, ?) ON DUPLICATE KEY UPDATE \`payload_json\` = VALUES(\`payload_json\`)`,
                [mod.id, JSON.stringify(mod)]
              );
            }
          }
        }

        cacheManager.clearAll();
        logger.info('PROJECT_ZIP_INSTALLED', `Package projet déployé (${extractedCount} fichiers)`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        const unpackDirRel = `/var/unpack/project/${jobId}`;
        res.json({
          success: true,
          unpackDir: unpackDirRel,
          extractedCount,
          installedModules,
          projectMeta,
          dataSnapshot,
          message: `Package projet décompressé via ${unpackDirRel}/ et déployé (${extractedCount} fichiers extraits, ${installedModules.length} modules synchronisés).`,
        });
      } catch (err: any) {
        res.status(400).json({
          success: false,
          message: err?.message || 'Échec du déploiement du package projet .zip.',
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
}
