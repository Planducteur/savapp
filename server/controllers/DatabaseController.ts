/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import { Express, Request, Response } from 'express';
import { ENV_FILE_PATH, ROOT_DIR, validatePrefix } from '../config/constants';
import {
  AuthenticatedActor,
  canActorAccessTicket,
  currentDbConfig,
  DbAdapter,
  deleteEnvDbFile,
  dropAllSavioTables,
  ensureAllTables,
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
  validateClientDto,
  validateInvoiceDto,
} from '../classes/DatabaseManager';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import {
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
  app.get('/api/v1/database/status', async (req: Request, res: Response) => {
    const token = extractAccessTokenFromRequest(req);
    const caller = token ? await verifyAuthToken(token) : null;
    const isAdminCaller = Boolean(caller && caller.role === 'admin');

    if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
      const lockPresent = hasInstallLockFile();
      const lockInfo = lockPresent ? readInstallLockInfo() : null;
      if (!isAdminCaller) {
        res.json({
          connected: false,
          configured: Boolean(currentDbConfig.host && currentDbConfig.database && currentDbConfig.user),
          hasUsers: false,
          installLocked: lockPresent,
          installLockInfo: lockInfo
            ? {
                lockedAt: lockInfo.lockedAt,
                dbEngine: lockInfo.dbEngine,
                dbHost: lockInfo.dbHost,
                dbPort: lockInfo.dbPort,
                dbName: lockInfo.dbName,
                dbPrefix: lockInfo.dbPrefix,
              }
            : null,
        });
        return;
      }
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
      const statusPayload: Record<string, any> = sanitizePublicDbStatus(currentDbConfig, {
        latencyMs,
        tableCounts,
        hasUsers,
        installLocked: hasInstallLockFile(),
      });
      if (!isAdminCaller) {
        res.json({
          connected: Boolean(statusPayload.connected),
          configured: Boolean(statusPayload.configured),
          hasUsers: Boolean(statusPayload.hasUsers),
          installLocked: Boolean(statusPayload.installLocked),
        });
        return;
      }
      res.json(statusPayload);
    } catch (err: any) {
      currentDbConfig.connected = false;
      if (!isAdminCaller) {
        res.json({
          connected: false,
          configured: Boolean(currentDbConfig.host && currentDbConfig.database && currentDbConfig.user),
          hasUsers: false,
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
  });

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
        res.status(400).json({ success: false, message: err.message });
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
      if (shouldDeferEnv) {
        setPendingInstallEnvCommit(true);
      } else {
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

  app.post('/api/v1/database/unlock-install', requireCsrfToken, (_req: Request, res: Response) => {
    if (fs.existsSync(ENV_FILE_PATH) && currentDbConfig.connected) {
      res.status(403).json({
        success: false,
        message: 'Déverrouillage refusé : une base connectée existe déjà. Utilisez la console Système.',
      });
      return;
    }
    removeInstallLock();
    cacheManager.invalidateNamespace('architecture');
    res.json({ success: true, message: 'Verrou /install/install.lock supprimé pour nouvelle installation.' });
  });

  app.post(
    '/api/v1/database/abort-install',
    requireCsrfToken,
    (_req: Request, res: Response) => {
      // Only allowed before .env is persisted and before install.lock exists
      if (fs.existsSync(ENV_FILE_PATH) || isInstallLocked()) {
        res.status(403).json({
          success: false,
          code: 'INSTALL_ALREADY_COMMITTED',
          message: 'Réinitialisation impossible : une configuration active existe déjà.',
        });
        return;
      }
      setPendingInstallEnvCommit(false);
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
        const droppedTables = await dropAllSavioTables(db, currentDbConfig.prefix);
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
      res.setHeader('X-SAVIO-Cache', 'HIT');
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
      res.setHeader('X-SAVIO-Cache', 'MISS');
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
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const archivedFilter = String(req.query.status || 'active').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `clients:r${actor?.role || 'anon'}:p${page}:l${limit}:s${archivedFilter}:q${search.toLowerCase()}`;

    const cached = cacheManager.get<any>('sql_lists', cacheKey);
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-SAVIO-Cache', 'HIT');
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

      if (search) {
        const likeVal = `%${search.toLowerCase()}%`;
        const p1 = pushParam(likeVal);
        const p2 = pushParam(likeVal);
        const p3 = pushParam(likeVal);
        const p4 = pushParam(likeVal);
        clauses.push(
          `(LOWER(${qId(db.engine, 'firstname')}) LIKE ${p1} OR LOWER(${qId(db.engine, 'lastname')}) LIKE ${p2} OR LOWER(COALESCE(${qId(db.engine, 'company')}, '')) LIKE ${p3} OR LOWER(${qId(db.engine, 'phone')}) LIKE ${p4})`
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
        items: rows.map((r) => redactClientForActor(actor, mapClientRow(r))),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
      const env = cacheManager.set('sql_lists', cacheKey, payload, 30);
      res.setHeader('ETag', env.etag);
      res.setHeader('X-SAVIO-Cache', 'MISS');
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
      res.setHeader('X-SAVIO-Cache', 'HIT');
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
      res.setHeader('X-SAVIO-Cache', 'MISS');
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

  app.delete('/api/v1/invoices/:id', requireDbAuthIfUsersExist, requireCsrfToken, (_req: Request, res: Response) => {
    res.status(403).json({
      success: false,
      message: 'Conformité NF525 : il est interdit de supprimer une facture émise. Transformez-la en avoir ou remboursement.',
    });
  });

  app.get(
    '/api/v1/database/export-phpmyadmin',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    (_req: Request, res: Response) => {
      const filePath = path.resolve(ROOT_DIR, 'install', 'sql', 'savio_mysql_ovh_hostinger.sql');
      if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'application/sql');
        res.setHeader('Content-Disposition', 'attachment; filename="savio_ovh_hostinger.sql"');
        res.sendFile(filePath);
      } else {
        res.status(404).send('Fichier SQL introuvable');
      }
    }
  );

  app.get(
    '/api/v1/database/download-php-bridge',
    requireDbAuthIfUsersExist,
    requireRole(['admin']),
    (_req: Request, res: Response) => {
      const filePath = path.resolve(ROOT_DIR, 'public', 'savio_api.php');
      if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'application/x-httpd-php');
        res.setHeader('Content-Disposition', 'attachment; filename="savio_api.php"');
        res.sendFile(filePath);
      } else {
        res.status(404).send('Fichier PHP bridge introuvable');
      }
    }
  );
}
