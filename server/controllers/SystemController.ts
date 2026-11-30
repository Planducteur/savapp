/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import { Express, Request, Response } from 'express';
import {
  API_DIR,
  CLASSES_DIR,
  CONFIG_DIR,
  INSTALL_DIR,
  MODULES_DIR,
  ROOT_DIR,
  UNPACK_MODULES_DIR,
  UNPACK_PROJECT_DIR,
  VAR_CACHE_DIR,
  VAR_LOGS_DIR,
} from '../config/constants';
import { cacheManager } from '../classes/CacheManager';
import { logger, LogChannel, LogLevel } from '../classes/Logger';
import { buildAndSaveIntegrityBaseline, runIntegrityCheck } from '../classes/IntegrityChecker';
import { isPathWritable, readFilesystemModules } from '../classes/ZipUtils';
import { requireAuthIfDbUsersExistOptional, requireRole } from '../classes/DatabaseManager';
import { extractClientIp, getSecurityPostureSummary, requireCsrfToken } from '../classes/SecurityGuard';

export function registerSystemRoutes(app: Express) {
  app.get('/api/v1/system/architecture', (_req: Request, res: Response) => {
    const cached = cacheManager.get<any>('architecture', 'system_arch');
    if (cached) {
      res.setHeader('X-SAVIO-Cache', 'HIT');
      res.json(cached.payload);
      return;
    }

    try {
      const fsModules = readFilesystemModules();
      const payload = {
        success: true,
        architecture: 'prestashop-modular',
        directories: {
          install: {
            path: '/install',
            exists: fs.existsSync(INSTALL_DIR),
            phpInstaller: fs.existsSync(path.join(INSTALL_DIR, 'index.php')),
            htmlLauncher: fs.existsSync(path.join(INSTALL_DIR, 'Install_SAVIO.html')),
            schemaSql: fs.existsSync(path.join(INSTALL_DIR, 'sql', 'schema.sql')),
            locked: fs.existsSync(path.join(INSTALL_DIR, 'install.lock')),
          },
          unpackModules: {
            path: '/var/unpack/modules',
            exists: fs.existsSync(UNPACK_MODULES_DIR),
            writable: isPathWritable(UNPACK_MODULES_DIR),
          },
          unpackProject: {
            path: '/var/unpack/project',
            exists: fs.existsSync(UNPACK_PROJECT_DIR),
            writable: isPathWritable(UNPACK_PROJECT_DIR),
          },
          cache: {
            path: '/var/cache',
            exists: fs.existsSync(VAR_CACHE_DIR),
            writable: isPathWritable(VAR_CACHE_DIR),
          },
          logs: {
            path: '/var/logs',
            exists: fs.existsSync(VAR_LOGS_DIR),
            writable: isPathWritable(VAR_LOGS_DIR),
          },
          modules: {
            path: '/modules',
            exists: fs.existsSync(MODULES_DIR),
            writable: isPathWritable(MODULES_DIR),
            count: fsModules.length,
          },
          api: {
            path: '/api/index.php',
            exists: fs.existsSync(path.join(API_DIR, 'index.php')),
            publicBridge: fs.existsSync(path.resolve(ROOT_DIR, 'public', 'savio_api.php')),
            sharedPhpCore: fs.existsSync(path.join(CLASSES_DIR, 'SavioCore.php')),
          },
          config: {
            path: '/config',
            exists: fs.existsSync(CONFIG_DIR),
            writable: isPathWritable(CONFIG_DIR),
            settingsFile: fs.existsSync(path.join(CONFIG_DIR, 'settings.inc.php')),
            htaccessProtected: fs.existsSync(path.join(ROOT_DIR, '.htaccess')),
          },
          rootPhpEntry: {
            path: '/index.php',
            exists: fs.existsSync(path.resolve(ROOT_DIR, 'index.php')),
          },
        },
      };
      cacheManager.set('architecture', 'system_arch', payload, 60);
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Erreur lecture architecture.' });
    }
  });

  // Cache stats (/var/cache/)
  app.get('/api/v1/system/cache', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (_req: Request, res: Response) => {
    res.json({ success: true, cache: cacheManager.getStats() });
  });

  // Clear cache ("Vider le cache" button)
  app.post(
    '/api/v1/system/cache/clear',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const result = cacheManager.clearAll();
      logger.info(
        'CACHE_CLEARED',
        `Cache vidé manuellement (${result.removedDiskFiles} fichiers disque, ${result.removedMemory} entrées mémoire).`,
        { actorId: (req as any).sessionUser?.sub, actorRole: (req as any).sessionUser?.role, ip: extractClientIp(req) }
      );
      res.json({
        success: true,
        ...result,
        cache: cacheManager.getStats(),
        message: `Cache /var/cache/ vidé avec succès (${result.removedDiskFiles} fichiers et ${result.removedMemory} entrées mémoire supprimés).`,
      });
    }
  );

  app.post(
    '/api/v1/system/cache/config',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const { enabled, defaultTtlSec, env } = req.body || {};
      cacheManager.configure({
        enabled: typeof enabled === 'boolean' ? enabled : undefined,
        defaultTtlSec: defaultTtlSec !== undefined ? Number(defaultTtlSec) : undefined,
        env: env === 'prod' || env === 'dev' ? env : undefined,
      });
      logger.info('CACHE_CONFIG_UPDATED', `Configuration cache mise à jour (env=${cacheManager.getStats().env}, ttl=${cacheManager.getStats().defaultTtlSec}s).`, {
        actorId: (req as any).sessionUser?.sub,
        ip: extractClientIp(req),
      });
      res.json({ success: true, cache: cacheManager.getStats() });
    }
  );

  // Paginated Security & App Logs (/var/logs/)
  app.get('/api/v1/system/logs', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (req: Request, res: Response) => {
    const channel = (String(req.query.channel || 'all') as LogChannel | 'all');
    const level = (String(req.query.level || 'all') as LogLevel | 'all');
    const search = String(req.query.search || '');
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);

    const result = logger.readLogs({ channel, level, search, page, limit });
    res.json({ success: true, ...result });
  });

  app.delete(
    '/api/v1/system/logs',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const channel = (String(req.query.channel || 'all') as LogChannel | 'all');
      const cleared = logger.clearChannel(channel);
      logger.security('WARN', 'LOGS_CLEARED', `Purge des journaux effectuée (canal=${channel})`, {
        actorId: (req as any).sessionUser?.sub,
        actorRole: (req as any).sessionUser?.role,
        ip: extractClientIp(req),
        status: 'ok',
      });
      res.json({ success: true, cleared, message: `Journaux (${channel}) archivés et vidés.` });
    }
  );

  // Core & Module Integrity Checker (SHA-256)
  app.get('/api/v1/system/integrity', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (req: Request, res: Response) => {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const report = runIntegrityCheck(force);
    res.json({ success: true, report });
  });

  app.post(
    '/api/v1/system/integrity/baseline',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const meta = buildAndSaveIntegrityBaseline();
      const report = runIntegrityCheck(true);
      logger.security('WARN', 'INTEGRITY_BASELINE_REFRESHED', `Empreintes SHA-256 Core & Modules régénérées (${meta.filesCount} fichiers)`, {
        actorId: (req as any).sessionUser?.sub,
        actorRole: (req as any).sessionUser?.role,
        ip: extractClientIp(req),
        status: 'ok',
      });
      res.json({ success: true, ...meta, report, message: `Manifeste d'intégrité mis à jour (${meta.filesCount} fichiers).` });
    }
  );

  app.get('/api/v1/system/security-status', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (_req: Request, res: Response) => {
    res.json({
      success: true,
      security: {
        ...getSecurityPostureSummary(),
        htaccessExists: fs.existsSync(path.join(ROOT_DIR, '.htaccess')),
        configProtected: fs.existsSync(path.join(CONFIG_DIR, '.htaccess')),
        varProtected: fs.existsSync(path.join(ROOT_DIR, 'var', '.htaccess')),
        installLocked: fs.existsSync(path.join(INSTALL_DIR, 'install.lock')),
      },
    });
  });
}
