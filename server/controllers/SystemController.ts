/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import pg from 'pg';
import mysql from 'mysql2/promise';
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
import { validatePrefix } from '../config/constants';
import { currentDbConfig, DbAdapter, openConnection, qId, reencryptConnectedDatabase, requireAuthIfDbUsersExistOptional, requireDbAuthIfUsersExist, requireRole } from '../classes/DatabaseManager';
import {
  extractClientIp,
  getSecurityPostureSummary,
  isInstallLocked,
  publicErrorMessage,
  removeInstallLock,
  requireCsrfToken,
  resetRateLimiters,
  rotateApplicationSecrets,
  secretRotationRateLimiter,
  SecretRotationTarget,
  signWebhookHmacSha512,
  stripPrototypePollution,
  verifyWebhookHmacSha512AntiReplay,
  WEBHOOK_MAX_AGE_SEC,
  writeInstallLock,
} from '../classes/SecurityGuard';

export function registerSystemRoutes(app: Express) {
  app.get('/api/v1/system/architecture', requireDbAuthIfUsersExist, requireRole(['admin']), (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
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
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur lecture architecture.') });
    }
  });

  app.get('/api/v1/system/prerequisites', requireAuthIfDbUsersExistOptional, requireRole(['admin']), (req: Request, res: Response) => {
    try {
      const nodeVersion = process.version;
      const nodeMajor = Number((process.versions?.node || '0').split('.')[0] || 0);
      const nodeOk = nodeMajor >= 18;

      const pgReady = typeof pg?.Client === 'function';
      const mysqlReady = typeof mysql?.createConnection === 'function';

      let cryptoReady = false;
      try {
        const digest = crypto.createHash('sha256').update('savio-check').digest('hex');
        const derived = crypto.scryptSync('savio-check', 'salt', 16);
        cryptoReady = digest.length === 64 && derived.length === 16;
      } catch {
        cryptoReady = false;
      }

      const cacheWritable = isPathWritable(VAR_CACHE_DIR);
      const logsWritable = isPathWritable(VAR_LOGS_DIR);

      const trusted = Boolean(req.app?.get?.('trust proxy'));
      const forwardedProto = trusted ? String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() : '';
      const hostname = String(req.hostname || '').toLowerCase();
      const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
      const secureTransport = Boolean(req.secure || forwardedProto === 'https' || isLocalhost);

      const isAdmin = Boolean((req as any).sessionUser && (req as any).sessionUser.role === 'admin');
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        checkedAt: new Date().toISOString(),
        checks: {
          node: isAdmin ? { ok: nodeOk, version: nodeVersion } : { ok: nodeOk },
          sqlDrivers: { ok: pgReady && mysqlReady, postgresql: pgReady, mysql: mysqlReady },
          crypto: { ok: cryptoReady },
          storage: { ok: cacheWritable && logsWritable, cacheWritable, logsWritable },
          transport: { ok: secureTransport, https: Boolean(req.secure || forwardedProto === 'https'), localhost: isLocalhost },
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err, 'Erreur vérification prérequis.') });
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

  const buildSecurityPayload = () => ({
    ...getSecurityPostureSummary(),
    htaccessExists: fs.existsSync(path.join(ROOT_DIR, '.htaccess')),
    configProtected: fs.existsSync(path.join(CONFIG_DIR, '.htaccess')),
    varProtected: fs.existsSync(path.join(ROOT_DIR, 'var', '.htaccess')),
    installLocked: isInstallLocked(),
  });

  const buildLiveSecurityPayload = async () => {
    const base = buildSecurityPayload();
    let dbMetrics: {
      activeSessions: number;
      activeApiKeys: number;
      lockedAccounts: number;
      usersWith2FA: number;
      totalUsers: number;
    } | null = null;

    if (currentDbConfig.connected) {
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        const nowIso = new Date().toISOString();
        const [sessRows, keyRows, userRows] = await Promise.all([
          db
            .query(
              `SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE ${qId(db.engine, 'revoked_at')} IS NULL AND ${qId(db.engine, 'expires_at')} > ${db.engine === 'postgresql' ? '$1' : '?'}`,
              [nowIso]
            )
            .catch(() => [{ cnt: 0 }]),
          db
            .query(
              `SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}api_keys`)} WHERE ${qId(db.engine, 'revoked_at')} IS NULL`
            )
            .catch(() => [{ cnt: 0 }]),
          db
            .query(
              `SELECT ${qId(db.engine, 'has_totp_2fa')}, ${qId(db.engine, 'locked_until')} FROM ${qId(db.engine, `${p}users`)}`
            )
            .catch(() => []),
        ]);
        const lockedAccounts = userRows.filter(
          (u: any) => u.locked_until && Date.now() < Date.parse(String(u.locked_until))
        ).length;
        const usersWith2FA = userRows.filter((u: any) => Boolean(u.has_totp_2fa)).length;
        dbMetrics = {
          activeSessions: Number(sessRows[0]?.cnt || 0),
          activeApiKeys: Number(keyRows[0]?.cnt || 0),
          lockedAccounts,
          usersWith2FA,
          totalUsers: userRows.length,
        };
      } catch {
        dbMetrics = null;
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

    return {
      ...base,
      dbMetrics,
    };
  };

  app.get('/api/v1/system/security-status', requireAuthIfDbUsersExistOptional, requireRole(['admin']), async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      security: await buildLiveSecurityPayload(),
    });
  });

  app.post(
    '/api/v1/system/secrets/rotate',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    secretRotationRateLimiter,
    async (req: Request, res: Response) => {
      const body = stripPrototypePollution(req.body || {});
      const allowedTargets: SecretRotationTarget[] = ['jwt', 'session', 'webhook', 'db_kek'];
      let targets: SecretRotationTarget[] | 'all' = 'all';
      if (body.targets && body.targets !== 'all') {
        if (!Array.isArray(body.targets)) {
          res.status(400).json({ success: false, message: 'Paramètre targets invalide.' });
          return;
        }
        const filtered = body.targets.filter((t: any): t is SecretRotationTarget => allowedTargets.includes(t));
        if (filtered.length === 0) {
          res.status(400).json({ success: false, message: 'Aucune cible de rotation valide spécifiée.' });
          return;
        }
        targets = filtered;
      }

      const revokeImmediately = Boolean(body.revokeImmediately);
      const result = rotateApplicationSecrets(targets, { revokeImmediately });
      const reencryption = result.rotated.includes('db_kek') ? await reencryptConnectedDatabase() : null;
      const reencryptSummary = reencryption
        ? ` Rechiffrement automatique : ${reencryption.clientsUpdated} client(s), ${reencryption.ticketsUpdated} ticket(s), ${reencryption.usersUpdated} utilisateur(s), ${reencryption.configUpdated} config(s)` +
          (reencryption.failedFields > 0 ? ` (${reencryption.failedFields} champ(s) verrouillé(s) par une ancienne clé introuvable).` : '.')
        : '';
      logger.security(
        revokeImmediately ? 'SECURITY' : 'WARN',
        revokeImmediately ? 'SECRETS_REVOKED_AND_ROTATED' : 'SECRETS_ROTATED',
        revokeImmediately
          ? `Révocation immédiate et rotation des secrets effectuées (${result.rotated.join(', ')})${reencryptSummary}`
          : `Rotation à chaud des secrets effectuée (${result.rotated.join(', ')})${reencryptSummary}`,
        {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        }
      );

      res.json({
        success: true,
        rotated: result.rotated,
        revokedPreviousKeys: result.revokedPreviousKeys,
        reencryption,
        security: await buildLiveSecurityPayload(),
        message: revokeImmediately
          ? `Révocation immédiate et rotation effectuées sur : ${result.rotated.join(', ')}.${reencryptSummary}`
          : `Rotation effectuée sur : ${result.rotated.join(', ')} (anciennes clés conservées en grâce pour zéro coupure).${reencryptSummary}`,
      });
    }
  );

  app.post(
    '/api/v1/system/install/remove-installer',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const removed: string[] = [];
      const errors: string[] = [];
      try {
        const targets = [
          { path: INSTALL_DIR, dir: true },
          { path: path.join(ROOT_DIR, 'savio.zip'), dir: false },
          { path: path.join(ROOT_DIR, 'savio.zip.sig'), dir: false },
        ];
        for (const target of targets) {
          if (!fs.existsSync(target.path)) continue;
          fs.rmSync(target.path, { recursive: target.dir, force: true });
          removed.push(path.relative(ROOT_DIR, target.path));
        }
        if (removed.length === 0) {
          res.json({ success: true, removed, message: 'Le dossier install n\'existait pas déjà.' });
          return;
        }
        removeInstallLock();
        cacheManager.invalidateNamespace('architecture');
        logger.security('SECURITY', 'INSTALL_REMOVED', 'Installeur PHP supprimé : ' + removed.join(', '), {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });
        res.json({ success: true, removed, message: 'Installeur et fichiers d\'installation supprimés.' });
      } catch (err: any) {
        errors.push(String(err?.message || err));
        res.status(500).json({
          success: false,
          removed,
          message: `Suppression incomplète : ${errors.join(' ')}`,
        });
      }
    }
  );

  app.post(
    '/api/v1/system/install-lock',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const shouldLock = Boolean(req.body?.locked);
      if (shouldLock) {
        const ok = writeInstallLock({
          dbEngine: currentDbConfig.engine,
          dbHost: currentDbConfig.host,
          dbPort: currentDbConfig.port,
          dbName: currentDbConfig.database,
          dbPrefix: currentDbConfig.prefix,
          lockedBy: (req as any).sessionUser?.email || 'admin',
        });
        if (!ok) {
          res.status(500).json({ success: false, message: 'Impossible de créer /install/install.lock.' });
          return;
        }
        logger.security('SECURITY', 'INSTALL_LOCK_ENABLED', 'Installeur verrouillé manuellement (/install/install.lock).', {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });
      } else {
        removeInstallLock();
        logger.security('WARN', 'INSTALL_LOCK_DISABLED', 'Installeur déverrouillé manuellement (/install/install.lock supprimé).', {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });
      }
      cacheManager.invalidateNamespace('architecture');
      res.json({
        success: true,
        security: buildSecurityPayload(),
        message: shouldLock
          ? 'Installeur verrouillé (/install/install.lock créé).'
          : 'Installeur déverrouillé (/install/install.lock supprimé).',
      });
    }
  );

  app.post(
    '/api/v1/system/install/remove-installer',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const removed: string[] = [];
      const errors: string[] = [];
      try {
        const targets = [
          { path: INSTALL_DIR, dir: true },
          { path: path.join(ROOT_DIR, 'savio.zip'), dir: false },
          { path: path.join(ROOT_DIR, 'savio.zip.sig'), dir: false },
        ];
        for (const target of targets) {
          if (!fs.existsSync(target.path)) continue;
          fs.rmSync(target.path, { recursive: target.dir, force: true });
          removed.push(path.relative(ROOT_DIR, target.path));
        }
        if (removed.length === 0) {
          res.json({ success: true, removed, message: "Le dossier install n'existait pas déjà." });
          return;
        }
        removeInstallLock();
        cacheManager.invalidateNamespace('architecture');
        logger.security('SECURITY', 'INSTALL_REMOVED', 'Installeur PHP supprimé : ' + removed.join(', '), {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });
        res.json({ success: true, removed, message: "Installeur et fichiers d'installation supprimés." });
      } catch (err: any) {
        errors.push(String(err?.message || err));
        res.status(500).json({
          success: false,
          removed,
          message: `Suppression incomplète : ${errors.join(' ')}`,
        });
      }
    }
  );

  app.post(
    '/api/v1/system/rate-limit/reset',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const cleared = resetRateLimiters();
      logger.security('SECURITY', 'RATE_LIMIT_RESET', `Compteurs anti brute-force réinitialisés (${cleared} IP suivies).`, {
        actorId: (req as any).sessionUser?.sub,
        actorRole: (req as any).sessionUser?.role,
        ip: extractClientIp(req),
        status: 'ok',
      });
      res.json({
        success: true,
        cleared,
        security: buildSecurityPayload(),
        message: `Compteurs anti brute-force réinitialisés (${cleared} entrée(s) purgée(s)).`,
      });
    }
  );

  app.post(
    '/api/v1/system/crypto/webhook-test',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const payload = JSON.stringify({
        event: 'payment.verification.self_test',
        amountCents: 4990,
        currency: 'EUR',
        issuedAt: new Date().toISOString(),
      });

      const signed = signWebhookHmacSha512(payload);
      const firstPass = verifyWebhookHmacSha512AntiReplay({
        rawBody: payload,
        signatureHeader: signed.signature,
        timestampHeader: String(signed.timestamp),
        nonceHeader: signed.nonce,
      });

      const replayAttempt = verifyWebhookHmacSha512AntiReplay({
        rawBody: payload,
        signatureHeader: signed.signature,
        timestampHeader: String(signed.timestamp),
        nonceHeader: signed.nonce,
      });

      const expiredTs = Math.floor(Date.now() / 1000) - (WEBHOOK_MAX_AGE_SEC + 60);
      const expiredSigned = signWebhookHmacSha512(payload, undefined, expiredTs);
      const expiredAttempt = verifyWebhookHmacSha512AntiReplay({
        rawBody: payload,
        signatureHeader: expiredSigned.signature,
        timestampHeader: String(expiredSigned.timestamp),
        nonceHeader: expiredSigned.nonce,
      });

      const allPassed =
        firstPass.valid &&
        !replayAttempt.valid &&
        replayAttempt.code === 'REPLAY_ATTACK_DETECTED' &&
        !expiredAttempt.valid &&
        expiredAttempt.code === 'REPLAY_TIMESTAMP_EXPIRED';

      logger.security(
        'SECURITY',
        'WEBHOOK_ANTIREPLAY_SELFTEST',
        `Test HMAC-SHA512 + anti-rejeu (<= ${WEBHOOK_MAX_AGE_SEC}s) : valide=${firstPass.valid}, rejeu_bloqué=${replayAttempt.code}, expiré_bloqué=${expiredAttempt.code}`,
        {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: allPassed ? 'ok' : 'failed',
        }
      );

      res.json({
        success: allPassed,
        security: buildSecurityPayload(),
        results: {
          validAccepted: firstPass.valid,
          replayBlockedCode: replayAttempt.code,
          expiredBlockedCode: expiredAttempt.code,
        },
        message: allPassed
          ? `HMAC-SHA512 & anti-rejeu (5 min) vérifiés : requête signée acceptée, rejeu immédiat bloqué (${replayAttempt.code}) et requête expirée rejetée (${expiredAttempt.code}).`
          : 'Échec de vérification du test HMAC-SHA512 anti-rejeu.',
      });
    }
  );
}
