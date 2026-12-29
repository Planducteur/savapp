/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Express, Request, Response } from 'express';
import { CONFIG_DIR, ENV_FILE_PATH, ROOT_DIR, validatePrefix } from '../config/constants';
import {
  AuthenticatedActor,
  canActorAccessClient,
  canActorAccessTicket,
  currentDbConfig,
  DbAdapter,
  deleteEnvDbFile,
  dropAllsavappTables,
  ensureAllTables,
  getTechnicianRestrictedClientIds,
  ensureEnvFileStillExists,
  formatDbDiagnostic,
  getDbTableCounts,
  mapClientRow,
  mapInventoryRow,
  mapTicketRow,
  openConnection,
  persistDbConfigToEnvFile,
  ph,
  pullFullStateFromDb,
  qId,
  redactClientForActor,
  redactFullStateForActor,
  redactTicketForActor,
  requireAuthIfDbUsersExistOptional,
  requireDbAuthIfUsersExist,
  requireRole,
  requireScope,
  resolveDbParams,
  sanitizePublicDbStatus,
  setCurrentDbConfig,
  setPendingInstallEnvCommit,
  SqlDialect,
  syncFullStateToDb,
  testDatabaseConnection,
  upsertClientRecord,
  upsertInvoiceRecord,
  upsertTicketRecord,
  validateClientDto,
  validateInvoiceDto,
} from '../classes/DatabaseManager';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import {
  createRateLimiter,
  extractAccessTokenFromRequest,
  extractClientIp,
  hasInstallLockFile,
  isInstallLocked,
  publicErrorMessage,
  readInstallLockInfo,
  removeInstallLock,
  requireCsrfToken,
  verifyAuthToken,
  writeInstallLock,
} from '../classes/SecurityGuard';

const adminDownloadRateLimiter = createRateLimiter({
  name: 'admin_download',
  windowMs: 10 * 60 * 1000,
  maxRequests: 10,
  blockDurationMs: 15 * 60 * 1000,
});

const installActionRateLimiter = createRateLimiter({
  name: 'install_actions',
  windowMs: 10 * 60 * 1000,
  maxRequests: 10,
  blockDurationMs: 15 * 60 * 1000,
});

const INSTALL_UNLOCK_TOKEN_PATH = path.resolve(CONFIG_DIR, 'install-unlock.token');
let pendingBootstrapTokenHash: string | null = null;
let pendingBootstrapTokenExpiresAt = 0;

function sha256Hex(val: string): string {
  return crypto.createHash('sha256').update(val, 'utf8').digest('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function issueBootstrapInstallToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  pendingBootstrapTokenHash = sha256Hex(token);
  pendingBootstrapTokenExpiresAt = Date.now() + 30 * 60 * 1000;
  return token;
}

function clearBootstrapInstallToken(): void {
  pendingBootstrapTokenHash = null;
  pendingBootstrapTokenExpiresAt = 0;
}

function extractInstallToken(req: Request): string {
  const hdr = req.headers['x-install-token'];
  if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
  if (typeof req.body?.installToken === 'string' && req.body.installToken.trim()) {
    return req.body.installToken.trim();
  }
  return '';
}

function consumeBootstrapInstallToken(provided: string): boolean {
  if (!provided || !pendingBootstrapTokenHash || Date.now() > pendingBootstrapTokenExpiresAt) {
    return false;
  }
  if (timingSafeHexEqual(sha256Hex(provided), pendingBootstrapTokenHash)) {
    clearBootstrapInstallToken();
    return true;
  }
  return false;
}

function consumeOneShotUnlockToken(provided: string): boolean {
  if (!provided) return false;
  const providedHash = sha256Hex(provided);
  // Check server-side one-shot file in /config/install-unlock.token (0600, deleted after use)
  try {
    if (fs.existsSync(INSTALL_UNLOCK_TOKEN_PATH)) {
      const fileToken = fs.readFileSync(INSTALL_UNLOCK_TOKEN_PATH, 'utf8').trim();
      if (fileToken && fileToken.length >= 24 && timingSafeHexEqual(providedHash, sha256Hex(fileToken))) {
        fs.unlinkSync(INSTALL_UNLOCK_TOKEN_PATH);
        return true;
      }
    }
  } catch {
    // ignore read error
  }
  // Optional env-provided break-glass token (for initial recovery)
  const envToken = (process.env.savapp_INSTALL_UNLOCK_TOKEN || '').trim();
  if (envToken && envToken.length >= 24 && timingSafeHexEqual(providedHash, sha256Hex(envToken))) {
    return true;
  }
  return false;
}

function blockIfInstallLocked(req: Request, res: Response): boolean {
  const sessionUser = (req as any).sessionUser;
  if (isInstallLocked() && (!sessionUser || sessionUser.role !== 'admin')) {
    logger.security('SECURITY', 'INSTALL_LOCK_BLOCK', `Opération d'installation bloquée par install.lock sur ${req.path}`, {
      ip: extractClientIp(req),
      status: 'blocked',
    });
    res.status(403).json({
      success: false,
      code: 'INSTALL_LOCKED',
      message: "L'installeur est verrouillé (/install/install.lock). Déverrouillez-le depuis la console Système.",
    });
    return true;
  }
  return false;
}

export function registerDatabaseRoutes(app: Express) {
  app.get(
    '/api/v1/database/status',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      const isAdminCaller = Boolean(actor && actor.role === 'admin');

      if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
        if (!isAdminCaller) {
          res.json({
            connected: false,
            configured: false,
            hasUsers: false,
            installLocked: false,
            installLockInfo: null,
          });
          return;
        }
        const lockPresent = hasInstallLockFile();
        const lockInfo = lockPresent ? readInstallLockInfo() : null;
        res.json(
          sanitizePublicDbStatus(currentDbConfig, {
            installLocked: lockPresent,
            installLockInfo: lockInfo,
          })
        );
        return;
      }

      let db: DbAdapter | null = null;
      try {
        const start = Date.now();
        db = await openConnection(currentDbConfig);
        await db.query('SELECT 1');
        const latencyMs = Date.now() - start;
        const tableCounts = await getDbTableCounts(db, currentDbConfig.prefix);
        const hasUsers = (tableCounts.users || 0) > 0;
        if (hasUsers && !hasInstallLockFile()) {
          writeInstallLock({
            dbEngine: currentDbConfig.engine,
            dbHost: currentDbConfig.host,
            dbPort: currentDbConfig.port,
            dbName: currentDbConfig.database,
            dbPrefix: currentDbConfig.prefix,
            lockedBy: 'status-verify',
          });
        }
        if (!isAdminCaller) {
          res.json({
            connected: true,
            configured: false,
            hasUsers,
            installLocked: false,
            installLockInfo: null,
          });
          return;
        }
        res.json(
          sanitizePublicDbStatus(currentDbConfig, {
            latencyMs,
            tableCounts,
            hasUsers,
            installLocked: hasInstallLockFile(),
          })
        );
      } catch (err: any) {
        currentDbConfig.connected = false;
        if (!isAdminCaller) {
          res.json({
            connected: false,
            configured: false,
            hasUsers: false,
            installLocked: false,
            installLockInfo: null,
          });
          return;
        }
        res.json(
          sanitizePublicDbStatus(currentDbConfig, {
            error: formatDbDiagnostic(err, currentDbConfig),
          })
        );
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

  app.post(
    '/api/v1/database/test-connection',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      if (blockIfInstallLocked(req, res)) return;
      try {
        const configToTest = resolveDbParams(req.body || {}, currentDbConfig);
        const result = await testDatabaseConnection(configToTest);
        res.status(result.success ? 200 : 400).json(result);
      } catch (err: any) {
        logger.security('ERROR', 'DB_TEST_CONN_ERROR', `Erreur test-connection SQL : ${String(err?.message || err)}`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });
        res.status(400).json({ success: false, code: 'DB_CONNECTION_FAILED', message: 'DB_CONNECTION_FAILED : Paramètres de base de données invalides.' });
      }
    }
  );

  app.post(
    '/api/v1/database/connect',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    if (blockIfInstallLocked(req, res)) return;
    let db: DbAdapter | null = null;
    try {
      const candidate = resolveDbParams(req.body || {}, currentDbConfig);
      const initIfMissing = req.body?.initIfMissing ?? true;

      const start = Date.now();
      db = await openConnection(candidate);
      const versionSql =
        db.engine === 'postgresql'
          ? 'SELECT VERSION() as version, current_database() as db'
          : 'SELECT VERSION() as version, DATABASE() as db';
      const vRows = await db.query(versionSql);
      const vInfo = vRows[0] || {};
      const latencyMs = Date.now() - start;

      let initializedTables: string[] = [];
      if (initIfMissing) {
        initializedTables = await ensureAllTables(db, candidate.prefix);
      }

      const tableCounts = await getDbTableCounts(db, candidate.prefix);
      const shortVersion = String(
        vInfo.version || (db.engine === 'postgresql' ? 'PostgreSQL (Supabase)' : 'MySQL / MariaDB')
      ).split(' on ')[0];

      setCurrentDbConfig({
        ...candidate,
        engine: db.engine,
        connected: true,
        version: shortVersion,
        lastConnectedAt: new Date().toISOString(),
      });
      const shouldDeferEnv =
        Boolean(req.body?.deferEnvPersist) && !fs.existsSync(ENV_FILE_PATH) && !isInstallLocked();
      let installToken: string | undefined;
      if (shouldDeferEnv) {
        setPendingInstallEnvCommit(true);
        installToken = issueBootstrapInstallToken();
      } else {
        clearBootstrapInstallToken();
        persistDbConfigToEnvFile(currentDbConfig);
      }

      cacheManager.invalidateNamespace('sql_status');
      cacheManager.invalidateNamespace('sql_lists');
      logger.sql('INFO', 'DB_CONNECT', `Connexion établie vers ${currentDbConfig.database} (${db.engine})`, {
        ip: extractClientIp(req),
      });

      res.json({
        success: true,
        engine: currentDbConfig.engine,
        latencyMs,
        version: currentDbConfig.version,
        database: vInfo.db || currentDbConfig.database,
        host: currentDbConfig.host,
        port: currentDbConfig.port,
        user: currentDbConfig.user,
        prefix: currentDbConfig.prefix,
        tableCounts,
        hasUsers: (tableCounts.users || 0) > 0,
        initializedTables,
        ...(installToken ? { installToken } : {}),
        status: sanitizePublicDbStatus(currentDbConfig, { latencyMs, tableCounts }),
        message: `Connecté à la base réelle '${currentDbConfig.database}' (${db.engine === 'postgresql' ? 'Supabase / PostgreSQL' : 'MySQL'})`,
      });
    } catch (err: any) {
      res.status(400).json({
        success: false,
        message: formatDbDiagnostic(err, {
          host: req.body?.host || currentDbConfig.host || '',
          port: req.body?.port || currentDbConfig.port || 5432,
          user: req.body?.username || req.body?.user || currentDbConfig.user || '',
          database: req.body?.database || currentDbConfig.database || '',
        }),
      });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post(
    '/api/v1/database/disconnect',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    (_req: Request, res: Response) => {
      setCurrentDbConfig({
        engine: 'postgresql',
        host: '',
        port: 5432,
        user: '',
        password: '',
        database: '',
        prefix: 'sav_',
        ssl: undefined,
        sslRejectUnauthorized: undefined,
        connected: false,
      });
      setPendingInstallEnvCommit(false);
      deleteEnvDbFile();
      cacheManager.clearAll();
      logger.sql('INFO', 'DB_DISCONNECT', 'Déconnexion manuelle de la base de données.');
      res.json({ success: true, message: 'Déconnecté de la base de données.' });
    }
  );

  app.post(
    '/api/v1/database/commit-install-env',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      if (!currentDbConfig.connected) {
        res.status(400).json({ success: false, message: 'Aucune connexion SQL active à enregistrer.' });
        return;
      }
      clearBootstrapInstallToken();
      persistDbConfigToEnvFile(currentDbConfig);
      writeInstallLock({
        dbEngine: currentDbConfig.engine,
        dbHost: currentDbConfig.host,
        dbPort: currentDbConfig.port,
        dbName: currentDbConfig.database,
        dbPrefix: currentDbConfig.prefix,
        lockedBy: (req as any).sessionUser?.email || 'installer',
      });
      cacheManager.invalidateNamespace('architecture');
      res.json({ success: true, message: 'Configuration .env et verrouillage /install/install.lock enregistrés.' });
    }
  );

  app.post(
    '/api/v1/database/unlock-install',
    installActionRateLimiter,
    (req: Request, res: Response, next) => {
      if (currentDbConfig.connected) {
        return requireAuthIfDbUsersExistOptional(req, res, next);
      }
      next();
    },
    requireCsrfToken,
    (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      const isAdmin = Boolean(actor && actor.role === 'admin');
      const instanceConfigured = fs.existsSync(ENV_FILE_PATH) || currentDbConfig.connected || isInstallLocked();

      if (!isAdmin) {
        const providedToken = extractInstallToken(req);
        const tokenValid =
          consumeOneShotUnlockToken(providedToken) ||
          (!instanceConfigured && consumeBootstrapInstallToken(providedToken));
        if (!tokenValid) {
          logger.security('SECURITY', 'INSTALL_UNLOCK_DENIED', 'Tentative non autorisée de déverrouillage d’installation refusée.', {
            actorId: actor?.sub,
            actorRole: actor?.role,
            ip,
            status: 'blocked',
          });
          res.status(actor ? 403 : 401).json({
            success: false,
            code: 'INSTALL_UNLOCK_UNAUTHORIZED',
            message: 'Authentification administrateur ou jeton one-shot de déverrouillage requis.',
          });
          return;
        }
        if (fs.existsSync(ENV_FILE_PATH) && currentDbConfig.connected) {
          logger.security('SECURITY', 'INSTALL_UNLOCK_DENIED', 'Déverrouillage refusé : base active connectée sans session admin.', {
            ip,
            status: 'blocked',
          });
          res.status(403).json({
            success: false,
            message: 'Déverrouillage refusé : une base connectée existe déjà. Utilisez la console Système.',
          });
          return;
        }
      }

      removeInstallLock();
      clearBootstrapInstallToken();
      cacheManager.invalidateNamespace('architecture');
      logger.security('WARN', 'INSTALL_UNLOCKED', 'Verrou /install/install.lock supprimé.', {
        actorId: actor?.sub,
        actorRole: actor?.role || (instanceConfigured ? 'unlock_token' : 'bootstrap'),
        ip,
        status: 'ok',
      });
      res.json({ success: true, message: 'Verrou /install/install.lock supprimé pour nouvelle installation.' });
    }
  );

  app.post(
    '/api/v1/database/abort-install',
    installActionRateLimiter,
    requireAuthIfDbUsersExistOptional,
    requireCsrfToken,
    (req: Request, res: Response) => {
      const ip = extractClientIp(req);
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      const isAdmin = Boolean(actor && actor.role === 'admin');

      // Only allowed before .env is persisted and before install.lock exists (unless authenticated admin)
      if ((fs.existsSync(ENV_FILE_PATH) || isInstallLocked()) && !isAdmin) {
        logger.security('SECURITY', 'INSTALL_ABORT_DENIED', 'Réinitialisation d’installation refusée : configuration déjà active.', {
          actorId: actor?.sub,
          actorRole: actor?.role,
          ip,
          status: 'blocked',
        });
        res.status(403).json({
          success: false,
          code: 'INSTALL_ALREADY_COMMITTED',
          message: 'Réinitialisation impossible : une configuration active existe déjà.',
        });
        return;
      }

      const providedToken = extractInstallToken(req);
      const validOneShot = consumeBootstrapInstallToken(providedToken) || consumeOneShotUnlockToken(providedToken);
      if (!isAdmin && !validOneShot) {
        logger.security('SECURITY', 'INSTALL_ABORT_DENIED', 'Tentative d’abandon d’installation sans jeton one-shot valide.', {
          actorId: actor?.sub,
          actorRole: actor?.role,
          ip,
          status: 'blocked',
        });
        res.status(403).json({
          success: false,
          code: 'INSTALL_TOKEN_REQUIRED',
          message: 'Jeton d’installation one-shot ou droits administrateur requis.',
        });
        return;
      }

      setPendingInstallEnvCommit(false);
      clearBootstrapInstallToken();
      setCurrentDbConfig({
        engine: 'postgresql',
        host: '',
        port: 5432,
        user: '',
        password: '',
        database: '',
        prefix: 'sav_',
        ssl: undefined,
        sslRejectUnauthorized: undefined,
        connected: false,
      });
      cacheManager.invalidateNamespace('sql_status');
      logger.security('WARN', 'INSTALL_ABORTED', 'Session d’installation non validée annulée.', {
        actorId: actor?.sub,
        actorRole: actor?.role || 'bootstrap_token',
        ip,
        status: 'ok',
      });
      res.json({ success: true });
    }
  );

  app.post(
    '/api/v1/database/reset',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      if (req.body?.confirmReset !== 'RESET_ALL_SQL_TABLES') {
        res.status(400).json({
          success: false,
          message: 'Confirmation explicite requise pour réinitialiser la base SQL.',
        });
        return;
      }

      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const droppedTables = await dropAllsavappTables(db, currentDbConfig.prefix);
        const targetHost = currentDbConfig.host;
        const targetDb = currentDbConfig.database;

        setCurrentDbConfig({
          engine: 'postgresql',
          host: '',
          port: 5432,
          user: '',
          password: '',
          database: '',
          prefix: 'sav_',
          ssl: undefined,
          sslRejectUnauthorized: undefined,
          connected: false,
        });
        deleteEnvDbFile();
        cacheManager.clearAll();
        logger.security(
          'WARN',
          'DB_RESET_ALL',
          `Réinitialisation complète de la base SQL (${targetHost}/${targetDb}) : ${droppedTables.length} tables supprimées.`,
          {
            actorId: (req as any).sessionUser?.sub,
            actorRole: (req as any).sessionUser?.role,
            ip: extractClientIp(req),
            status: 'ok',
          }
        );

        res.json({
          success: true,
          droppedTables,
          message: `${droppedTables.length} tables supprimées sur '${targetDb}'. L'application va redémarrer sur l'assistant d'installation.`,
        });
      } catch (err: any) {
        res.status(500).json({
          success: false,
          message: `Erreur lors de la réinitialisation SQL : ${formatDbDiagnostic(err, currentDbConfig)}`,
        });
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

  app.post(
    '/api/v1/database/init-schema',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    if (blockIfInstallLocked(req, res)) return;
    let db: DbAdapter | null = null;
    try {
      const cfg = resolveDbParams(req.body || {}, currentDbConfig);
      db = await openConnection(cfg);
      const tables = await ensureAllTables(db, cfg.prefix);

      setCurrentDbConfig({
        ...cfg,
        engine: db.engine,
        connected: true,
        lastConnectedAt: new Date().toISOString(),
      });
      persistDbConfigToEnvFile(currentDbConfig);
      cacheManager.invalidateNamespace('sql_status');
      cacheManager.invalidateNamespace('sql_lists');
      logger.sql('INFO', 'DB_INIT_SCHEMA', `${tables.length} tables initialisées (${cfg.prefix}*)`);

      res.json({
        success: true,
        engine: db.engine,
        message: `${tables.length} tables relationnelles (${cfg.prefix}*) créées et vérifiées sur '${cfg.database}'.`,
        prefix: cfg.prefix,
        tables,
      });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        message: `Erreur lors de la création des tables : ${formatDbDiagnostic(err, {
          host: req.body?.host || currentDbConfig.host,
          port: req.body?.port || currentDbConfig.port,
          user: req.body?.username || req.body?.user || currentDbConfig.user,
          database: req.body?.database || currentDbConfig.database,
        })}`,
      });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.get(
    '/api/v1/database/pull',
    requireDbAuthIfUsersExist,
    requireScope('tickets:read'),
    requireRole(['admin', 'technician', 'receptionist']),
    async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, message: 'Aucune base de données active connectée.' });
      return;
    }

    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      const rawData = await pullFullStateFromDb(db, currentDbConfig.prefix);
      const data = redactFullStateForActor(actor, rawData);
      const payload = {
        success: true,
        data,
        pulledAt: new Date().toISOString(),
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post(
    '/api/v1/database/sync',
    requireDbAuthIfUsersExist,
    requireScope('tickets:write'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      await syncFullStateToDb(db, currentDbConfig.prefix, req.body || {}, actor);
      const tableCounts = await getDbTableCounts(db, currentDbConfig.prefix);
      cacheManager.invalidateNamespace('sql_lists');
      cacheManager.invalidateNamespace('sql_status');
      cacheManager.invalidateNamespace('tracking');
      res.json({
        success: true,
        syncedAt: new Date().toISOString(),
        tableCounts,
      });
    } catch (err: any) {
      logger.sql('ERROR', 'DB_SYNC_ERROR', err?.message || 'Erreur sync SQL');
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  // Paginated SQL Query Endpoints (with role/RLS-scoped /var/cache/ + ETag)
  app.get('/api/v1/tickets', requireDbAuthIfUsersExist, requireScope('tickets:read'), async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(503).json({ success: false, code: 'NO_DB', message: 'Base SQL non connectée.' });
      return;
    }
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const status = String(req.query.status || 'all').trim();
    const urgency = String(req.query.urgency || 'all').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `tickets:r${actor?.role || 'anon'}:u${actor?.role === 'technician' ? actor.sub : 'all'}:p${page}:l${limit}:s${status}:u${urgency}:q${search.toLowerCase()}`;

    const cached = cacheManager.get<any>('sql_lists', cacheKey);
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-savapp-Cache', 'HIT');
      if (req.headers['if-none-match'] === cached.etag) {
        res.status(304).end();
        return;
      }
      res.json(cached.payload);
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const tbl = qId(db.engine, `${p}tickets`);
      const clauses: string[] = [];
      const params: any[] = [];
      const pushParam = (val: any) => {
        params.push(val);
        return ph(db!.engine, params.length);
      };

      if (actor?.role === 'technician') {
        const techPh = pushParam(actor.sub);
        clauses.push(
          `(${qId(db.engine, 'assigned_technician_id')} IS NULL OR ${qId(db.engine, 'assigned_technician_id')} = ${techPh})`
        );
      }

      if (status !== 'all') clauses.push(`${qId(db.engine, 'status')} = ${pushParam(status)}`);
      if (urgency !== 'all') clauses.push(`${qId(db.engine, 'urgency')} = ${pushParam(urgency)}`);
      if (search) {
        const likeVal = `%${search.toLowerCase()}%`;
        const p1 = pushParam(likeVal);
        const p2 = pushParam(likeVal);
        const p3 = pushParam(likeVal);
        clauses.push(
          `(LOWER(${qId(db.engine, 'code')}) LIKE ${p1} OR LOWER(${qId(db.engine, 'reported_problem')}) LIKE ${p2} OR LOWER(COALESCE(${qId(db.engine, 'client_json')}, '')) LIKE ${p3})`
        );
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const countRows = await db.query(`SELECT COUNT(*) as cnt FROM ${tbl} ${whereSql}`, params);
      const total = Number(countRows[0]?.cnt || 0);
      const offset = (page - 1) * limit;
      const limitPh = pushParam(limit);
      const offsetPh = pushParam(offset);
      const rows = await db.query(
        `SELECT * FROM ${tbl} ${whereSql} ORDER BY ${qId(db.engine, 'created_at')} DESC LIMIT ${limitPh} OFFSET ${offsetPh}`,
        params
      );

      const payload = {
        success: true,
        items: rows.map((r) => redactTicketForActor(actor, mapTicketRow(r))),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
      const env = cacheManager.set('sql_lists', cacheKey, payload, 30);
      res.setHeader('ETag', env.etag);
      res.setHeader('X-savapp-Cache', 'MISS');
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.get('/api/v1/clients', requireDbAuthIfUsersExist, requireScope('clients:read'), async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(503).json({ success: false, code: 'NO_DB', message: 'Base SQL non connectée.' });
      return;
    }
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    const isTech = actor?.role === 'technician';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const archivedFilter = String(req.query.status || 'active').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `clients:r${actor?.role || 'anon'}:u${actor?.sub || 'anon'}:p${page}:l${limit}:s${archivedFilter}:q${search.toLowerCase()}`;

    if (isTech) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      const cached = cacheManager.get<any>('sql_lists', cacheKey);
      if (cached) {
        res.setHeader('ETag', cached.etag);
        res.setHeader('X-savapp-Cache', 'HIT');
        if (req.headers['if-none-match'] === cached.etag) {
          res.status(304).end();
          return;
        }
        res.json(cached.payload);
        return;
      }
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const tbl = qId(db.engine, `${p}clients`);
      const clauses: string[] = [];
      const params: any[] = [];
      const pushParam = (val: any) => {
        params.push(val);
        return ph(db!.engine, params.length);
      };

      if (archivedFilter === 'archived') {
        clauses.push(db.engine === 'postgresql' ? `"archived" = TRUE` : `\`archived\` = 1`);
      } else if (archivedFilter === 'active') {
        clauses.push(db.engine === 'postgresql' ? `"archived" = FALSE` : `\`archived\` = 0`);
      }

      const restrictedClientIds = isTech ? await getTechnicianRestrictedClientIds(db, p, actor) : new Set<string>();
      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      let items: any[];
      let total: number;
      if (search || restrictedClientIds.size > 0) {
        const needle = search.toLowerCase();
        const allRows = await db.query(
          `SELECT * FROM ${tbl} ${whereSql} ORDER BY ${qId(db.engine, 'created_at')} DESC`,
          params
        );
        const matched = allRows
          .map((r) => mapClientRow(r))
          .filter((c) => !restrictedClientIds.has(String(c.id || '')))
          .filter((c) => {
            if (!needle) return true;
            const fields = [c.firstName, c.lastName, c.company, c.phone, c.email, c.address, c.postalCode, c.city, c.siret];
            return fields.some((f) => typeof f === 'string' && f.toLowerCase().includes(needle));
          });
        total = matched.length;
        const offset = (page - 1) * limit;
        items = matched.slice(offset, offset + limit).map((c) => redactClientForActor(actor, c));
      } else {
        const countRows = await db.query(`SELECT COUNT(*) as cnt FROM ${tbl} ${whereSql}`, params);
        total = Number(countRows[0]?.cnt || 0);
        const offset = (page - 1) * limit;
        const limitPh = pushParam(limit);
        const offsetPh = pushParam(offset);
        const rows = await db.query(
          `SELECT * FROM ${tbl} ${whereSql} ORDER BY ${qId(db.engine, 'created_at')} DESC LIMIT ${limitPh} OFFSET ${offsetPh}`,
          params
        );
        items = rows.map((r) => redactClientForActor(actor, mapClientRow(r)));
      }

      const payload = {
        success: true,
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
      if (!isTech) {
        const env = cacheManager.set('sql_lists', cacheKey, payload, 30);
        res.setHeader('ETag', env.etag);
      }
      res.setHeader('X-savapp-Cache', 'MISS');
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.get('/api/v1/inventory', requireDbAuthIfUsersExist, requireScope('inventory:read'), async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(503).json({ success: false, code: 'NO_DB', message: 'Base SQL non connectée.' });
      return;
    }
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const stockType = String(req.query.stockType || 'all').trim();
    const category = String(req.query.category || 'all').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `inv:p${page}:l${limit}:t${stockType}:c${category}:q${search.toLowerCase()}`;

    const cached = cacheManager.get<any>('sql_lists', cacheKey);
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-savapp-Cache', 'HIT');
      if (req.headers['if-none-match'] === cached.etag) {
        res.status(304).end();
        return;
      }
      res.json(cached.payload);
      return;
    }

    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      const p = validatePrefix(currentDbConfig.prefix);
      const tbl = qId(db.engine, `${p}inventory`);
      const clauses: string[] = [];
      const params: any[] = [];
      const pushParam = (val: any) => {
        params.push(val);
        return ph(db!.engine, params.length);
      };

      if (stockType === 'atelier' || stockType === 'boutique') {
        clauses.push(`${qId(db.engine, 'stock_type')} = ${pushParam(stockType)}`);
      }
      if (category !== 'all') {
        clauses.push(`${qId(db.engine, 'category')} = ${pushParam(category)}`);
      }
      if (search) {
        const likeVal = `%${search.toLowerCase()}%`;
        const p1 = pushParam(likeVal);
        const p2 = pushParam(likeVal);
        clauses.push(`(LOWER(${qId(db.engine, 'name')}) LIKE ${p1} OR LOWER(${qId(db.engine, 'sku')}) LIKE ${p2})`);
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const countRows = await db.query(`SELECT COUNT(*) as cnt FROM ${tbl} ${whereSql}`, params);
      const total = Number(countRows[0]?.cnt || 0);
      const offset = (page - 1) * limit;
      const limitPh = pushParam(limit);
      const offsetPh = pushParam(offset);
      const rows = await db.query(
        `SELECT * FROM ${tbl} ${whereSql} ORDER BY ${qId(db.engine, 'name')} ASC LIMIT ${limitPh} OFFSET ${offsetPh}`,
        params
      );

      const payload = {
        success: true,
        items: rows.map(mapInventoryRow),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
      const env = cacheManager.set('sql_lists', cacheKey, payload, 30);
      res.setHeader('ETag', env.etag);
      res.setHeader('X-savapp-Cache', 'MISS');
      res.json(payload);
    } catch (err: any) {
      res.status(500).json({ success: false, message: formatDbDiagnostic(err, currentDbConfig) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post(
    '/api/v1/clients',
    requireDbAuthIfUsersExist,
    requireScope('clients:write'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    const validation = validateClientDto(req.body?.client || req.body);
    if (!validation.valid || !validation.sanitized) {
      res.status(400).json({ success: false, message: validation.message || 'Données client invalides.' });
      return;
    }
    const client = validation.sanitized;
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      const allowed = await canActorAccessClient(db, currentDbConfig.prefix, actor, client.id);
      if (!allowed) {
        res.status(403).json({ success: false, code: 'FORBIDDEN_CLIENT', message: 'Accès interdit à ce client.' });
        return;
      }
      await upsertClientRecord(db, currentDbConfig.prefix, client);
      cacheManager.invalidateNamespace('sql_lists');
      res.json({ success: true, clientId: client.id });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.delete(
    '/api/v1/clients/:id',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const clientId = String(req.params.id || '').trim();
      if (!clientId) {
        res.status(400).json({ success: false, message: 'ID client manquant.' });
        return;
      }
      let db: DbAdapter | null = null;
      try {
        db = await openConnection(currentDbConfig);
        const p = validatePrefix(currentDbConfig.prefix);
        await db.query(
          `DELETE FROM ${qId(db.engine, `${p}clients`)} WHERE ${qId(db.engine, 'id_client')} = ${ph(db.engine, 1)}`,
          [clientId]
        );
        cacheManager.invalidateNamespace('sql_lists');
        res.json({ success: true, clientId });
      } catch (err: any) {
        res.status(500).json({ success: false, message: publicErrorMessage(err) });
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

  app.post(
    '/api/v1/tickets',
    requireDbAuthIfUsersExist,
    requireScope('tickets:write'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    const rawTicket = req.body?.ticket || req.body;
    if (!rawTicket || typeof rawTicket !== 'object' || !String(rawTicket.id || '').trim() || !String(rawTicket.code || '').trim()) {
      res.status(400).json({ success: false, message: 'Identifiant et code du ticket SAV requis.' });
      return;
    }
    if (!canActorAccessTicket(actor, rawTicket)) {
      res.status(403).json({ success: false, code: 'FORBIDDEN_ROW', message: 'Accès interdit à ce dossier.' });
      return;
    }
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      const p = validatePrefix(currentDbConfig.prefix);
      const existingRows = await db.query(
        `SELECT ${qId(db.engine, 'assigned_technician_id')} FROM ${qId(db.engine, `${p}tickets`)} WHERE ${qId(db.engine, 'id_ticket')} = ${ph(db.engine, 1)} LIMIT 1`,
        [String(rawTicket.id).slice(0, 64)]
      );
      if (existingRows[0] && !canActorAccessTicket(actor, { assignedTechnicianId: existingRows[0].assigned_technician_id })) {
        res.status(403).json({ success: false, code: 'FORBIDDEN_ROW', message: 'Accès interdit à ce dossier.' });
        return;
      }
      await upsertTicketRecord(db, currentDbConfig.prefix, rawTicket);
      cacheManager.invalidateNamespace('sql_lists');
      cacheManager.invalidateNamespace('sql_status');
      cacheManager.invalidateNamespace('tracking');
      res.json({ success: true, ticketId: String(rawTicket.id), code: String(rawTicket.code) });
    } catch (err: any) {
      logger.sql('ERROR', 'DB_TICKET_UPSERT_ERROR', err?.message || 'Erreur sauvegarde ticket SQL');
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.post(
    '/api/v1/invoices',
    requireDbAuthIfUsersExist,
    requireScope('tickets:write'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    const invCheck = validateInvoiceDto(req.body?.invoice || req.body);
    if (!invCheck.valid || !invCheck.sanitized) {
      res.status(400).json({ success: false, message: invCheck.message || 'Données facture invalides.' });
      return;
    }
    let invoice = invCheck.sanitized;
    const rawTicket = req.body?.ticket;
    const ticketId = String(rawTicket?.id || invoice.ticketId || '').trim();
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      const p = validatePrefix(currentDbConfig.prefix);

      if (ticketId) {
        const tRows = await db.query(
          `SELECT ${qId(db.engine, 'assigned_technician_id')} FROM ${qId(db.engine, `${p}tickets`)} WHERE ${qId(db.engine, 'id_ticket')} = ${ph(db.engine, 1)} LIMIT 1`,
          [ticketId]
        );
        if (tRows[0] && !canActorAccessTicket(actor, { assignedTechnicianId: tRows[0].assigned_technician_id })) {
          res.status(403).json({ success: false, code: 'FORBIDDEN_ROW', message: 'Accès interdit à ce dossier.' });
          return;
        }
      }

      if (actor && actor.role !== 'admin') {
        const invRows = await db.query(
          `SELECT ${qId(db.engine, 'invoice_number')}, ${qId(db.engine, 'payload_json')} FROM ${qId(db.engine, `${p}invoices`)} WHERE ${qId(db.engine, 'id_invoice')} = ${ph(db.engine, 1)} LIMIT 1`,
          [invoice.id]
        );
        if (invRows[0]) {
          try {
            const existingInv = JSON.parse(String(invRows[0].payload_json || '{}'));
            invoice = {
              ...invoice,
              invoiceNumber: existingInv.invoiceNumber || invRows[0].invoice_number || invoice.invoiceNumber,
              totalHT: existingInv.totalHT ?? invoice.totalHT,
              totalTVA: existingInv.totalTVA ?? invoice.totalTVA,
              totalTTC: existingInv.totalTTC ?? invoice.totalTTC,
              issuedAt: existingInv.issuedAt || invoice.issuedAt,
            };
          } catch {
            // keep sanitized payload
          }
        }
      }

      await upsertInvoiceRecord(db, currentDbConfig.prefix, invoice, rawTicket);
      cacheManager.invalidateNamespace('sql_lists');
      cacheManager.invalidateNamespace('tracking');
      res.json({ success: true, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber });
    } catch (err: any) {
      res.status(500).json({ success: false, message: publicErrorMessage(err) });
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
    }
  });

  app.delete(
    '/api/v1/invoices/:id',
    requireDbAuthIfUsersExist,
    requireScope('tickets:write'),
    requireRole(['admin', 'technician', 'receptionist']),
    requireCsrfToken,
    (req: Request, res: Response) => {
      const invoiceId = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9._:-]{1,64}$/.test(invoiceId)) {
        res.status(400).json({ success: false, code: 'INVALID_INVOICE_ID', message: 'Identifiant de facture invalide.' });
        return;
      }
      const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
      logger.security(
        'WARN',
        'NF525_DELETE_INVOICE_BLOCKED',
        `Tentative de suppression de facture bloquée (${invoiceId}) conformément à NF525.`,
        {
          actorId: actor?.sub,
          actorRole: actor?.role,
          ip: extractClientIp(req),
          status: 'blocked',
        }
      );
      res.status(403).json({
        success: false,
        code: 'NF525_IMMUTABLE',
        message: 'Conformité NF525 : il est interdit de supprimer une facture émise. Transformez-la en avoir ou remboursement.',
      });
    }
  );

  app.post(
    '/api/v1/database/export-phpmyadmin',
    adminDownloadRateLimiter,
    requireCsrfToken,
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      if (!ensureEnvFileStillExists() || !currentDbConfig.connected || !currentDbConfig.database) {
        res.status(503).json({
          success: false,
          code: 'NO_DB',
          message: 'Aucune base de données active connectée.',
        });
        return;
      }
      const requestedDb = typeof req.body?.database === 'string' ? req.body.database.trim() : '';
      if (requestedDb && requestedDb !== currentDbConfig.database) {
        logger.security(
          'WARN',
          'ADMIN_EXPORT_SQL_DB_MISMATCH',
          'Tentative d’export SQL vers une base différente de la base connectée.',
          {
            actorId: (req as any).sessionUser?.sub,
            actorRole: (req as any).sessionUser?.role,
            ip: extractClientIp(req),
            status: 'blocked',
          }
        );
        res.status(409).json({
          success: false,
          code: 'DB_MISMATCH',
          message: 'La base demandée ne correspond pas à la base de données connectée.',
        });
        return;
      }
      const allowedDir = path.resolve(ROOT_DIR, 'install', 'sql');
      const filePath = path.resolve(allowedDir, 'savapp_mysql_ovh_hostinger.sql');
      if (!filePath.startsWith(allowedDir + path.sep)) {
        res.status(403).json({ success: false, message: 'Chemin SQL non autorisé.' });
        return;
      }
      if (fs.existsSync(filePath)) {
        logger.security('SECURITY', 'ADMIN_EXPORT_SQL', 'Export SQL phpMyAdmin téléchargé par administrateur.', {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'ok',
        });
        res.setHeader('Content-Type', 'application/sql');
        res.setHeader('Content-Disposition', 'attachment; filename="savapp_ovh_hostinger.sql"');
        res.sendFile(filePath);
      } else {
        res.status(404).json({ success: false, message: 'Fichier SQL introuvable.' });
      }
    }
  );

  app.post(
    '/api/v1/database/download-php-bridge',
    adminDownloadRateLimiter,
    requireCsrfToken,
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      logger.security(
        'WARN',
        'ADMIN_PHP_BRIDGE_DOWNLOAD_REMOVED',
        'Tentative de téléchargement du bridge PHP (désactivé pour éviter l’exposition de code source).',
        {
          actorId: (req as any).sessionUser?.sub,
          actorRole: (req as any).sessionUser?.role,
          ip: extractClientIp(req),
          status: 'blocked',
        }
      );
      res.status(410).json({
        success: false,
        code: 'PHP_BRIDGE_DOWNLOAD_REMOVED',
        message: 'Le téléchargement direct du bridge PHP est désactivé par sécurité. Déployez /api/index.php via votre pipeline CI/CD.',
      });
    }
  );
}
