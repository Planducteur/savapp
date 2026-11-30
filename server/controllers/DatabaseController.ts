/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import { Express, Request, Response } from 'express';
import { ROOT_DIR, validatePrefix } from '../config/constants';
import {
  currentDbConfig,
  DbAdapter,
  ensureAllTables,
  formatDbDiagnostic,
  getDbTableCounts,
  mapClientRow,
  mapInventoryRow,
  mapTicketRow,
  openConnection,
  ph,
  pullFullStateFromDb,
  qId,
  requireAuthIfDbUsersExistOptional,
  requireDbAuthIfUsersExist,
  requireRole,
  resolveDbParams,
  sanitizePublicDbStatus,
  setCurrentDbConfig,
  SqlDialect,
  syncFullStateToDb,
  testDatabaseConnection,
  upsertClientRecord,
  upsertInvoiceRecord,
} from '../classes/DatabaseManager';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import { extractClientIp, requireCsrfToken, verifyAuthToken } from '../classes/SecurityGuard';

export function registerDatabaseRoutes(app: Express) {
  app.get('/api/v1/database/status', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const caller = token ? verifyAuthToken(token) : null;
    const isAdminCaller = Boolean(caller && caller.role === 'admin');

    if (!currentDbConfig.connected) {
      if (!isAdminCaller) {
        res.json({
          connected: false,
          configured: Boolean(currentDbConfig.host && currentDbConfig.database && currentDbConfig.user),
          hasUsers: false,
        });
        return;
      }
      res.json(sanitizePublicDbStatus(currentDbConfig));
      return;
    }

    const cached = cacheManager.get<any>('sql_status', 'current_status');
    if (cached) {
      res.setHeader('X-SAVIO-Cache', 'HIT');
      if (!isAdminCaller) {
        res.json({
          connected: Boolean(cached.payload?.connected),
          configured: Boolean(cached.payload?.configured),
          hasUsers: Boolean(cached.payload?.hasUsers),
        });
        return;
      }
      res.json(cached.payload);
      return;
    }

    let db: DbAdapter | null = null;
    try {
      const start = Date.now();
      db = await openConnection(currentDbConfig);
      await db.query('SELECT 1');
      const latencyMs = Date.now() - start;
      const tableCounts = await getDbTableCounts(db, currentDbConfig.prefix);
      const statusPayload: Record<string, any> = sanitizePublicDbStatus(currentDbConfig, {
        latencyMs,
        tableCounts,
        hasUsers: (tableCounts.users || 0) > 0,
      });
      cacheManager.set('sql_status', 'current_status', statusPayload, 20);
      if (!isAdminCaller) {
        res.json({
          connected: Boolean(statusPayload.connected),
          configured: Boolean(statusPayload.configured),
          hasUsers: Boolean(statusPayload.hasUsers),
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
        ...currentDbConfig,
        password: '',
        connected: false,
        version: undefined,
      });
      cacheManager.invalidateNamespace('sql_status');
      cacheManager.invalidateNamespace('sql_lists');
      logger.sql('INFO', 'DB_DISCONNECT', 'Déconnexion manuelle de la base de données.');
      res.json({ success: true, message: 'Déconnecté de la base de données.' });
    }
  );

  app.post(
    '/api/v1/database/init-schema',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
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

  app.get('/api/v1/database/pull', requireDbAuthIfUsersExist, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(400).json({ success: false, message: 'Aucune base de données active connectée.' });
      return;
    }

    const cacheKey = `pull:${currentDbConfig.engine}:${currentDbConfig.database}:${currentDbConfig.prefix}`;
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
      await ensureAllTables(db, currentDbConfig.prefix);
      const data = await pullFullStateFromDb(db, currentDbConfig.prefix);
      const payload = {
        success: true,
        data,
        pulledAt: new Date().toISOString(),
      };
      const env = cacheManager.set('sql_lists', cacheKey, payload, 20);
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

  app.post('/api/v1/database/sync', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      await syncFullStateToDb(db, currentDbConfig.prefix, req.body || {});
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
      res.status(500).json({ success: false, message: err.message });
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

  // Paginated SQL Query Endpoints (with server-side /var/cache/ + ETag)
  app.get('/api/v1/tickets', requireDbAuthIfUsersExist, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(503).json({ success: false, code: 'NO_DB', message: 'Base SQL non connectée.' });
      return;
    }
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const status = String(req.query.status || 'all').trim();
    const urgency = String(req.query.urgency || 'all').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `tickets:p${page}:l${limit}:s${status}:u${urgency}:q${search.toLowerCase()}`;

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
        items: rows.map((r) => mapTicketRow(r)),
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

  app.get('/api/v1/clients', requireDbAuthIfUsersExist, async (req: Request, res: Response) => {
    if (!currentDbConfig.connected) {
      res.status(503).json({ success: false, code: 'NO_DB', message: 'Base SQL non connectée.' });
      return;
    }
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const archivedFilter = String(req.query.status || 'active').trim();
    const search = String(req.query.search || '').trim();
    const cacheKey = `clients:p${page}:l${limit}:s${archivedFilter}:q${search.toLowerCase()}`;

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
        items: rows.map(mapClientRow),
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

  app.get('/api/v1/inventory', requireDbAuthIfUsersExist, async (req: Request, res: Response) => {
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

  app.post('/api/v1/clients', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const client = req.body?.client || req.body;
    if (!client?.id) {
      res.status(400).json({ success: false, message: 'ID client manquant.' });
      return;
    }
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      await upsertClientRecord(db, currentDbConfig.prefix, client);
      cacheManager.invalidateNamespace('sql_lists');
      res.json({ success: true, clientId: client.id });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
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
        res.status(500).json({ success: false, message: err.message });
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

  app.post('/api/v1/invoices', requireDbAuthIfUsersExist, requireCsrfToken, async (req: Request, res: Response) => {
    const invoice = req.body?.invoice || req.body;
    const ticket = req.body?.ticket;
    if (!invoice?.id) {
      res.status(400).json({ success: false, message: 'ID facture manquant.' });
      return;
    }
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      await ensureAllTables(db, currentDbConfig.prefix);
      await upsertInvoiceRecord(db, currentDbConfig.prefix, invoice, ticket);
      cacheManager.invalidateNamespace('sql_lists');
      cacheManager.invalidateNamespace('tracking');
      res.json({ success: true, invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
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

  app.get('/api/v1/database/export-phpmyadmin', (_req: Request, res: Response) => {
    const filePath = path.resolve(ROOT_DIR, 'public', 'savio_mysql_ovh_hostinger.sql');
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'application/sql');
      res.setHeader('Content-Disposition', 'attachment; filename="savio_ovh_hostinger.sql"');
      res.sendFile(filePath);
    } else {
      res.status(404).send('Fichier SQL introuvable');
    }
  });

  app.get('/api/v1/database/download-php-bridge', (_req: Request, res: Response) => {
    const filePath = path.resolve(ROOT_DIR, 'public', 'savio_api.php');
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'application/x-httpd-php');
      res.setHeader('Content-Disposition', 'attachment; filename="savio_api.php"');
      res.sendFile(filePath);
    } else {
      res.status(404).send('Fichier PHP bridge introuvable');
    }
  });
}
