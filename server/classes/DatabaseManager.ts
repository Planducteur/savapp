/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import pg from 'pg';
import { Request, Response, NextFunction } from 'express';
import { CONFIG_DIR, ENV_FILE_PATH, validatePrefix, writeProtectedFile } from '../config/constants';
import {
  decryptDbField,
  encryptDbField,
  extractAccessTokenFromRequest,
  extractClientIp,
  generateTrackingToken,
  getCurrentDbKekKid,
  hasInstallLockFile,
  hashPassword,
  hashSecretToken,
  hashTrackingToken,
  isEncryptedDbValue,
  isSessionIdRevokedInMemory,
  pickAllowedFields,
  publicErrorMessage,
  recordRbacRejection,
  reencryptDbField,
  removeInstallLock,
  stripPrototypePollution,
  verifyAuthToken,
  writeInstallLock,
} from './SecurityGuard';
import { safeJsonParse } from './ZipUtils';
import { logger } from './Logger';

export interface AuthenticatedActor {
  sub: string;
  email: string;
  role: 'admin' | 'technician' | 'receptionist' | string;
  sid?: string;
  authType?: 'bearer_or_cookie' | 'api_key';
  scopes?: string[];
}

export type SqlDialect = 'mysql' | 'postgresql';

export interface ActiveDbConfig {
  engine: SqlDialect;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  prefix: string;
  ssl?: boolean;
  sslRejectUnauthorized?: boolean;
  connected: boolean;
  version?: string;
  lastConnectedAt?: string;
}

export interface DbAdapter {
  engine: SqlDialect;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  end(): Promise<void>;
}

export function parseConnectionString(rawUrl: string): Partial<ActiveDbConfig> {
  let trimmed = rawUrl.trim();
  if (!trimmed) return {};
  trimmed = trimmed.replace(/^(DATABASE_URL|DIRECT_URL|SUPABASE_DB_URL|POSTGRES_URL)\s*=\s*/i, '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      "Format d'URL de connexion invalide. Exemple attendu : postgresql://postgres:motdepasse@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
    );
  }
  const proto = parsed.protocol.replace(':', '').toLowerCase();
  const isPg = proto.startsWith('postgres') || proto.startsWith('supabase');
  const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase() || '';
  const host = parsed.hostname;
  const isSupabase = host.includes('supabase');
  const decodedPassword = decodeURIComponent(parsed.password || '');

  if (decodedPassword === '[YOUR-PASSWORD]' || decodedPassword === 'YOUR-PASSWORD') {
    throw new Error('Remplacez [YOUR-PASSWORD] dans votre URL par le mot de passe réel de votre base de données Supabase.');
  }

  const sslRejectUnauthorized =
    sslMode === 'no-verify'
      ? false
      : sslMode === 'verify-ca' || sslMode === 'verify-full'
      ? true
      : undefined;

  return {
    engine: isPg ? 'postgresql' : 'mysql',
    host,
    port: parsed.port ? parseInt(parsed.port, 10) : isPg ? 5432 : 3306,
    user: decodeURIComponent(parsed.username || ''),
    password: decodedPassword,
    database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : isPg ? 'postgres' : '',
    ssl: isSupabase ? true : sslMode ? sslMode !== 'disable' : undefined,
    sslRejectUnauthorized,
  };
}

export function validateDbTargetHost(host: string, port?: number): void {
  const cleanHost = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!cleanHost) return;
  if (
    cleanHost === '0.0.0.0' ||
    cleanHost === '::' ||
    cleanHost === '::0' ||
    cleanHost === 'metadata.google.internal' ||
    cleanHost === 'metadata.goog' ||
    cleanHost === '169.254.169.254' ||
    cleanHost === '100.100.100.200' ||
    cleanHost.startsWith('169.254.') ||
    cleanHost.startsWith('fe80:') ||
    cleanHost.includes('\0') ||
    /[\s/@\\]/.test(cleanHost)
  ) {
    throw new Error("Hôte de base de données interdit pour des raisons de sécurité réseau.");
  }
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error('Port TCP invalide (1–65535 attendu).');
  }
}

export function resolveDbParams(input: any, fallback?: ActiveDbConfig): ActiveDbConfig {
  const rawConn = input?.connectionString ? String(input.connectionString).trim() : '';
  const fromUrl = rawConn ? parseConnectionString(rawConn) : {};

  const host = String(fromUrl.host || input?.host || fallback?.host || '').trim();
  const rawEngine = String(fromUrl.engine || input?.engine || fallback?.engine || '').toLowerCase();
  const rawPort = Number(fromUrl.port || input?.port || fallback?.port || 0);
  const isSupabaseHost = host.includes('supabase');
  const looksPg =
    rawEngine === 'postgresql' ||
    rawEngine === 'postgres' ||
    rawEngine === 'supabase' ||
    isSupabaseHost ||
    host.includes('neon.tech') ||
    rawPort === 5432 ||
    rawPort === 6543;

  const engine: SqlDialect =
    (rawEngine === 'mysql' || rawEngine === 'mariadb') && !isSupabaseHost
      ? 'mysql'
      : looksPg
      ? 'postgresql'
      : 'mysql';

  const port = rawPort || (engine === 'postgresql' ? 5432 : 3306);
  validateDbTargetHost(host, port);
  const user = String(
    fromUrl.user || input?.username || input?.user || fallback?.user || (engine === 'postgresql' && isSupabaseHost ? 'postgres' : '')
  ).trim();
  const rawPwd = fromUrl.password !== undefined && fromUrl.password !== '' ? fromUrl.password : input?.password;
  const password =
    rawPwd !== undefined && rawPwd !== '' && !String(rawPwd).includes('•') ? String(rawPwd) : fallback?.password ?? '';
  const database = String(
    fromUrl.database || input?.database || fallback?.database || (engine === 'postgresql' ? 'postgres' : '')
  ).trim();
  const prefix = validatePrefix(input?.prefix || fallback?.prefix || 'sav_');

  let ssl: boolean | undefined = fromUrl.ssl !== undefined ? fromUrl.ssl : input?.ssl;
  if (isSupabaseHost) {
    ssl = true;
  } else if (ssl === undefined && fallback?.ssl !== undefined) {
    ssl = fallback.ssl;
  }

  const rawRejectUnauth =
    fromUrl.sslRejectUnauthorized !== undefined
      ? fromUrl.sslRejectUnauthorized
      : input?.sslRejectUnauthorized !== undefined
      ? input.sslRejectUnauthorized
      : fallback?.sslRejectUnauthorized;
  const sslRejectUnauthorized =
    rawRejectUnauth === false || rawRejectUnauth === 'false'
      ? false
      : rawRejectUnauth === true || rawRejectUnauth === 'true'
      ? true
      : undefined;

  return {
    engine,
    host,
    port,
    user,
    password,
    database,
    prefix,
    ssl,
    sslRejectUnauthorized,
    connected: false,
  };
}

function buildInitialEnvConfig(): ActiveDbConfig {
  return {
    engine: 'postgresql',
    host: '',
    port: 5432,
    user: '',
    password: '',
    database: '',
    prefix: 'sav_',
    ssl: undefined,
    connected: false,
  };
}

export let currentDbConfig: ActiveDbConfig = buildInitialEnvConfig();
export let pendingInstallEnvCommit = false;

export function setPendingInstallEnvCommit(pending: boolean) {
  pendingInstallEnvCommit = pending;
}

export function setCurrentDbConfig(next: ActiveDbConfig) {
  currentDbConfig = next;
}

export function sanitizePublicDbStatus(cfg: ActiveDbConfig, extra: Record<string, any> = {}) {
  return {
    connected: cfg.connected,
    configured: Boolean(cfg.host && cfg.database && cfg.user),
    engine: cfg.engine,
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    database: cfg.database,
    prefix: cfg.prefix,
    ssl: Boolean(cfg.ssl),
    sslRejectUnauthorized:
      cfg.sslRejectUnauthorized ?? (process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'),
    hasPassword: Boolean(cfg.password),
    version: cfg.version,
    lastConnectedAt: cfg.lastConnectedAt,
    ...extra,
  };
}

export function qId(engine: SqlDialect, identifier: string): string {
  return engine === 'postgresql' ? `"${identifier}"` : `\`${identifier}\``;
}

export function ph(engine: SqlDialect, index: number): string {
  return engine === 'postgresql' ? `$${index}` : '?';
}

function buildDbSslOptions(cfg: ActiveDbConfig): { rejectUnauthorized: boolean; ca?: string } {
  const rejectUnauthorized =
    cfg.sslRejectUnauthorized ?? (process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false');
  const rawCa = (process.env.DB_SSL_CA || '').trim();
  let ca: string | undefined;
  if (rawCa) {
    if (rawCa.includes('-----BEGIN')) {
      ca = rawCa.replace(/\\n/g, '\n');
    } else if (fs.existsSync(rawCa)) {
      try {
        ca = fs.readFileSync(rawCa, 'utf8');
      } catch {
        ca = undefined;
      }
    }
  }
  return ca ? { rejectUnauthorized, ca } : { rejectUnauthorized };
}

function isSelfSignedCertError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    msg.includes('self-signed') ||
    msg.includes('self signed') ||
    msg.includes('unable to get local issuer certificate') ||
    msg.includes('unable to verify the first certificate')
  );
}

function canAutoRelaxSsl(cfg: ActiveDbConfig): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  if (cfg.sslRejectUnauthorized !== undefined) return false;
  if (process.env.DB_SSL_REJECT_UNAUTHORIZED === 'true') return false;
  if ((process.env.DB_SSL_CA || '').trim()) return false;
  return true;
}

async function openPgClientWithAutoSsl(
  cfg: ActiveDbConfig,
  useSsl: boolean,
  timeoutMs = 8000
): Promise<pg.Client> {
  try {
    return await openPgClient(cfg, useSsl, timeoutMs);
  } catch (err: any) {
    if (useSsl && isSelfSignedCertError(err) && canAutoRelaxSsl(cfg)) {
      logger.security(
        'WARN',
        'DB_SSL_AUTO_SELF_SIGNED',
        `Certificat SSL auto-signé détecté sur ${cfg.host}:${cfg.port} — reconnexion automatique avec rejectUnauthorized=false.`,
        { status: 'allowed' }
      );
      const relaxedCfg: ActiveDbConfig = { ...cfg, sslRejectUnauthorized: false };
      const client = await openPgClient(relaxedCfg, true, timeoutMs);
      cfg.sslRejectUnauthorized = false;
      return client;
    }
    throw err;
  }
}

async function openPgClient(cfg: ActiveDbConfig, useSsl: boolean, timeoutMs = 8000): Promise<pg.Client> {
  const client = new pg.Client({
    host: cfg.host.trim(),
    port: Number(cfg.port) || 5432,
    user: cfg.user.trim(),
    password: cfg.password ?? '',
    database: cfg.database.trim() || 'postgres',
    connectionTimeoutMillis: timeoutMs,
    ssl: useSsl ? buildDbSslOptions(cfg) : false,
  });
  await client.connect();
  return client;
}

const SUPABASE_POOLER_HOSTS = [
  'aws-0-eu-central-1.pooler.supabase.com',
  'aws-0-eu-west-3.pooler.supabase.com',
  'aws-0-eu-west-1.pooler.supabase.com',
  'aws-0-eu-west-2.pooler.supabase.com',
  'aws-0-us-east-1.pooler.supabase.com',
  'aws-0-us-west-1.pooler.supabase.com',
];

async function trySupabaseIpv4PoolerFallback(cfg: ActiveDbConfig): Promise<pg.Client | null> {
  const match = cfg.host.trim().match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
  if (!match) return null;
  const projectRef = match[1];
  const baseUser = cfg.user.trim() || 'postgres';
  const poolerUser = baseUser.includes('.') ? baseUser : `${baseUser}.${projectRef}`;

  for (const poolerHost of SUPABASE_POOLER_HOSTS) {
    try {
      const attemptCfg: ActiveDbConfig = { ...cfg, host: poolerHost, port: 5432, user: poolerUser, ssl: true };
      const client = await openPgClientWithAutoSsl(attemptCfg, true, 4500);
      cfg.host = poolerHost;
      cfg.port = 5432;
      cfg.user = poolerUser;
      cfg.ssl = true;
      if (attemptCfg.sslRejectUnauthorized !== undefined) {
        cfg.sslRejectUnauthorized = attemptCfg.sslRejectUnauthorized;
      }
      return client;
    } catch (poolErr: any) {
      const pMsg = String(poolErr?.message || '').toLowerCase();
      if (poolErr?.code === '28P01' || pMsg.includes('password authentication failed')) {
        poolErr.poolerHost = poolerHost;
        poolErr.poolerUser = poolerUser;
        throw poolErr;
      }
    }
  }
  return null;
}

export async function openConnection(cfg: ActiveDbConfig): Promise<DbAdapter> {
  if (!cfg.host || !cfg.database || !cfg.user) {
    throw new Error('Paramètres de connexion incomplets (Hôte, Base de données et Utilisateur requis).');
  }
  validateDbTargetHost(cfg.host, Number(cfg.port));

  if (cfg.engine === 'postgresql') {
    const isSupabase = cfg.host.includes('supabase');
    const isLocal = cfg.host === 'localhost' || cfg.host === '127.0.0.1';
    const initialSsl = isSupabase ? true : cfg.ssl !== undefined ? Boolean(cfg.ssl) : !isLocal;

    let client: pg.Client;
    try {
      client = await openPgClientWithAutoSsl(cfg, initialSsl);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      const isNetworkFailure =
        err?.code === 'ECONNREFUSED' ||
        err?.code === 'ENETUNREACH' ||
        err?.code === 'EHOSTUNREACH' ||
        err?.code === 'ETIMEDOUT' ||
        msg.includes('timeout');

      if (isSupabase && isNetworkFailure) {
        const poolerClient = await trySupabaseIpv4PoolerFallback(cfg);
        if (poolerClient) {
          client = poolerClient;
        } else {
          throw err;
        }
      } else {
        const canFallbackSsl =
          !isSupabase &&
          (msg.includes('ssl') || msg.includes('encryption') || msg.includes('pg_hba.conf') || err?.code === 'ECONNRESET');
        if (canFallbackSsl) {
          client = await openPgClientWithAutoSsl(cfg, !initialSsl);
          cfg.ssl = !initialSsl;
        } else {
          throw err;
        }
      }
    }

    return {
      engine: 'postgresql',
      async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
        const res = await client.query(sql, params);
        return res.rows as T[];
      },
      async beginTransaction() {
        await client.query('BEGIN');
      },
      async commit() {
        await client.query('COMMIT');
      },
      async rollback() {
        await client.query('ROLLBACK');
      },
      async end() {
        await client.end();
      },
    };
  }

  const isLocalMysql = cfg.host === 'localhost' || cfg.host === '127.0.0.1';
  const initialMysqlSsl = cfg.ssl !== undefined ? Boolean(cfg.ssl) : !isLocalMysql;
  let conn: mysql.Connection;
  try {
    conn = await mysql.createConnection({
      host: cfg.host.trim(),
      port: Number(cfg.port) || 3306,
      user: cfg.user.trim(),
      password: cfg.password ?? '',
      database: cfg.database.trim(),
      connectTimeout: 7000,
      ssl: initialMysqlSsl ? buildDbSslOptions(cfg) : undefined,
    });
    if (cfg.ssl === undefined) cfg.ssl = initialMysqlSsl;
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (initialMysqlSsl && isSelfSignedCertError(err) && canAutoRelaxSsl(cfg)) {
      logger.security(
        'WARN',
        'DB_SSL_AUTO_SELF_SIGNED',
        `Certificat SSL auto-signé détecté sur MySQL ${cfg.host}:${cfg.port} — reconnexion automatique avec rejectUnauthorized=false.`,
        { status: 'allowed' }
      );
      const relaxedCfg: ActiveDbConfig = { ...cfg, ssl: true, sslRejectUnauthorized: false };
      conn = await mysql.createConnection({
        host: cfg.host.trim(),
        port: Number(cfg.port) || 3306,
        user: cfg.user.trim(),
        password: cfg.password ?? '',
        database: cfg.database.trim(),
        connectTimeout: 7000,
        ssl: buildDbSslOptions(relaxedCfg),
      });
      cfg.ssl = true;
      cfg.sslRejectUnauthorized = false;
    } else if (
      cfg.ssl === undefined &&
      (msg.includes('ssl') || msg.includes('secure transport') || err?.code === 'HANDSHAKE_NO_SSL_SUPPORT')
    ) {
      conn = await mysql.createConnection({
        host: cfg.host.trim(),
        port: Number(cfg.port) || 3306,
        user: cfg.user.trim(),
        password: cfg.password ?? '',
        database: cfg.database.trim(),
        connectTimeout: 7000,
        ssl: !initialMysqlSsl ? buildDbSslOptions(cfg) : undefined,
      });
      cfg.ssl = !initialMysqlSsl;
    } else {
      throw err;
    }
  }

  return {
    engine: 'mysql',
    async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
      const [rows] = await conn.query(sql, params);
      return rows as T[];
    },
    async beginTransaction() {
      await conn.beginTransaction();
    },
    async commit() {
      await conn.commit();
    },
    async rollback() {
      await conn.rollback();
    },
    async end() {
      await conn.end();
    },
  };
}

export type DbErrorCode = 'DB_CONNECTION_FAILED' | 'DB_AUTH_FAILED' | 'UPSTREAM_TIMEOUT';

export function classifyDbErrorCode(err: any): DbErrorCode {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  if (code === 'ER_ACCESS_DENIED_ERROR' || code === '28P01' || code === '28000') {
    return 'DB_AUTH_FAILED';
  }
  if (code === 'ETIMEDOUT' || msg.includes('timeout')) {
    return 'UPSTREAM_TIMEOUT';
  }
  return 'DB_CONNECTION_FAILED';
}

export function formatDbDiagnostic(
  err: any,
  cfg: { host: string; port: number; user: string; database: string; engine?: SqlDialect }
): string {
  const rawCode = String(err?.code || 'UNKNOWN');
  const rawMsg = String(err?.message || 'Erreur inconnue de connexion à la base de données.');
  const publicCode = classifyDbErrorCode(err);

  // Write full redacted diagnostic only server-side in var/logs/security.log
  logger.security(
    'ERROR',
    publicCode,
    `Diagnostic SQL interne (${cfg.engine || 'sql'} ${cfg.host}:${cfg.port}/${cfg.database} code=${rawCode}) : ${rawMsg}`,
    { status: 'blocked' }
  );

  if (publicCode === 'DB_AUTH_FAILED') {
    return 'DB_AUTH_FAILED : Authentification base de données refusée.';
  }
  if (publicCode === 'UPSTREAM_TIMEOUT') {
    return 'UPSTREAM_TIMEOUT : Délai de connexion à la base de données dépassé.';
  }
  return 'DB_CONNECTION_FAILED : Impossible de communiquer avec la base de données.';
}

export async function testDatabaseConnection(cfg: ActiveDbConfig) {
  const startTime = Date.now();
  let db: DbAdapter | null = null;
  try {
    db = await openConnection(cfg);
    const versionSql =
      db.engine === 'postgresql'
        ? 'SELECT VERSION() as version, current_database() as db, NOW() as server_now'
        : 'SELECT VERSION() as version, DATABASE() as db, NOW() as server_now';

    const rows = await db.query(versionSql);
    const versionInfo = rows[0] || {};

    let tableCount = 0;
    let hasUsers = false;
    try {
      const tblSql =
        db.engine === 'postgresql'
          ? "SELECT count(*) as cnt FROM information_schema.tables WHERE table_schema = 'public'"
          : 'SELECT count(*) as cnt FROM information_schema.tables WHERE table_schema = ?';
      const tblParams = db.engine === 'postgresql' ? [] : [cfg.database.trim()];
      const tblRows = await db.query(tblSql, tblParams);
      tableCount = Number(tblRows[0]?.cnt || 0);
    } catch {
      // non-fatal
    }
    try {
      const p = validatePrefix(cfg.prefix);
      const uRows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}users`)}`);
      hasUsers = Number(uRows[0]?.cnt || 0) > 0;
    } catch {
      hasUsers = false;
    }

    const latencyMs = Date.now() - startTime;
    const shortVersion = String(
      versionInfo.version || (db.engine === 'postgresql' ? 'PostgreSQL (Supabase)' : 'MySQL / MariaDB')
    ).split(' on ')[0];
    return {
      success: true,
      engine: db.engine,
      latencyMs,
      version: shortVersion,
      database: versionInfo.db || cfg.database,
      tableCount,
      hasUsers,
      serverTime: versionInfo.server_now,
      message: `Connexion réelle établie (${db.engine === 'postgresql' ? 'PostgreSQL / Supabase' : 'MySQL'}) sur ${cfg.host}:${cfg.port}`,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    const publicCode = classifyDbErrorCode(err);
    return {
      success: false,
      engine: cfg.engine,
      code: publicCode,
      latencyMs,
      message: formatDbDiagnostic(err, cfg),
    };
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

async function safeAlterColumn(db: DbAdapter, sql: string) {
  try {
    await db.query(sql);
  } catch (err: any) {
    if (err.code === 'ER_DUP_FIELDNAME' || err.errno === 1060 || err.code === '42701') return;
    throw err;
  }
}

export async function ensureAllTables(db: DbAdapter, prefix: string): Promise<string[]> {
  const p = validatePrefix(prefix);
  const tableNames = [
    `${p}configuration`,
    `${p}users`,
    `${p}auth_sessions`,
    `${p}auth_tokens`,
    `${p}api_keys`,
    `${p}clients`,
    `${p}tickets`,
    `${p}inventory`,
    `${p}catalog_services`,
    `${p}invoices`,
    `${p}devis`,
    `${p}credit_notes`,
    `${p}vouchers`,
    `${p}agenda_events`,
    `${p}interventions`,
    `${p}warranties`,
    `${p}police_register`,
    `${p}pos_sales`,
    `${p}expenses`,
    `${p}stock_movements`,
    `${p}audit_trail_nf525`,
    `${p}modules`,
  ];

  if (db.engine === 'postgresql') {
    const pgStatements: string[] = [
      `CREATE TABLE IF NOT EXISTS "${p}configuration" ("name" VARCHAR(128) PRIMARY KEY, "value" TEXT DEFAULT NULL, "date_upd" TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      `CREATE TABLE IF NOT EXISTS "${p}users" ("id_user" VARCHAR(64) PRIMARY KEY, "first_name" VARCHAR(64) DEFAULT NULL, "last_name" VARCHAR(64) DEFAULT NULL, "name" VARCHAR(128) NOT NULL, "email" VARCHAR(128) NOT NULL UNIQUE, "password_hash" VARCHAR(255) DEFAULT NULL, "role" VARCHAR(32) NOT NULL DEFAULT 'technician', "title" VARCHAR(128) DEFAULT NULL, "phone" VARCHAR(64) DEFAULT NULL, "has_passkey" BOOLEAN DEFAULT FALSE, "has_totp_2fa" BOOLEAN DEFAULT FALSE, "failed_login_attempts" INTEGER NOT NULL DEFAULT 0, "locked_until" VARCHAR(64) DEFAULT NULL, "last_failed_login_at" VARCHAR(64) DEFAULT NULL, "totp_secret_enc" TEXT DEFAULT NULL, "totp_backup_codes_json" TEXT DEFAULT NULL, "totp_last_step" BIGINT NOT NULL DEFAULT 0, "password_updated_at" VARCHAR(64) DEFAULT NULL, "sso_subject" VARCHAR(191) DEFAULT NULL, "created_at" VARCHAR(64) DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}auth_sessions" ("id_session" VARCHAR(64) PRIMARY KEY, "id_user" VARCHAR(64) NOT NULL, "refresh_token_hash" VARCHAR(128) NOT NULL, "prev_refresh_hash" VARCHAR(128) DEFAULT NULL, "user_agent" VARCHAR(255) DEFAULT NULL, "ip_address" VARCHAR(64) DEFAULT NULL, "expires_at" VARCHAR(64) NOT NULL, "revoked_at" VARCHAR(64) DEFAULT NULL, "last_used_at" VARCHAR(64) NOT NULL, "created_at" VARCHAR(64) NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}auth_tokens" ("id_token" VARCHAR(64) PRIMARY KEY, "id_user" VARCHAR(64) NOT NULL, "purpose" VARCHAR(32) NOT NULL, "token_hash" VARCHAR(128) NOT NULL UNIQUE, "expires_at" VARCHAR(64) NOT NULL, "used_at" VARCHAR(64) DEFAULT NULL, "created_ip" VARCHAR(64) DEFAULT NULL, "created_at" VARCHAR(64) NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS "${p}revoked_tokens" ("id_token" VARCHAR(64) PRIMARY KEY, "id_user" VARCHAR(64) DEFAULT NULL, "sid" VARCHAR(64) DEFAULT NULL, "jti" VARCHAR(128) NOT NULL UNIQUE, "expires_at" VARCHAR(64) NOT NULL, "revoked_at" VARCHAR(64) NOT NULL, "created_at" VARCHAR(64) NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}api_keys" ("id_key" VARCHAR(64) PRIMARY KEY, "name" VARCHAR(128) NOT NULL, "key_prefix" VARCHAR(32) NOT NULL, "key_hash" VARCHAR(128) NOT NULL UNIQUE, "id_user" VARCHAR(64) NOT NULL, "role" VARCHAR(32) NOT NULL, "scopes_json" TEXT NOT NULL, "last_used_at" VARCHAR(64) DEFAULT NULL, "expires_at" VARCHAR(64) DEFAULT NULL, "revoked_at" VARCHAR(64) DEFAULT NULL, "created_at" VARCHAR(64) NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}clients" ("id_client" VARCHAR(64) PRIMARY KEY, "civility" VARCHAR(16) NOT NULL DEFAULT 'M.', "firstname" TEXT NOT NULL DEFAULT '', "lastname" TEXT NOT NULL DEFAULT '', "company" TEXT DEFAULT NULL, "email" TEXT NOT NULL DEFAULT '', "phone" TEXT NOT NULL DEFAULT '', "address" TEXT DEFAULT NULL, "postal_code" TEXT DEFAULT NULL, "city" TEXT DEFAULT NULL, "siret" TEXT DEFAULT NULL, "loyalty_points" INTEGER NOT NULL DEFAULT 0, "internal_notes" TEXT DEFAULT NULL, "rgpd_consent_date" VARCHAR(64) NOT NULL DEFAULT '', "is_anonymized" BOOLEAN NOT NULL DEFAULT FALSE, "archived" BOOLEAN NOT NULL DEFAULT FALSE, "created_at" VARCHAR(64) NOT NULL DEFAULT '', "extra_json" TEXT DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}tickets" ("id_ticket" VARCHAR(64) PRIMARY KEY, "code" VARCHAR(64) NOT NULL UNIQUE, "id_client" VARCHAR(64) NOT NULL, "client_json" TEXT DEFAULT NULL, "status" VARCHAR(32) NOT NULL, "urgency" VARCHAR(32) NOT NULL, "assigned_technician_id" VARCHAR(64) DEFAULT NULL, "assigned_technician_name" VARCHAR(128) DEFAULT NULL, "device_json" TEXT NOT NULL, "reported_problem" TEXT NOT NULL, "symptoms_json" TEXT NOT NULL, "diagnostic_notes_json" TEXT NOT NULL, "allocated_parts_json" TEXT NOT NULL, "labor_items_json" TEXT NOT NULL, "intake_fee" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "qualirepar_bonus" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "deposit_paid" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "total_ht" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "total_tva" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "total_ttc" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "balance_due" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "devis_json" TEXT DEFAULT NULL, "tiime_invoice_json" TEXT DEFAULT NULL, "invoice_id" VARCHAR(64) DEFAULT NULL, "invoice_number" VARCHAR(64) DEFAULT NULL, "applied_credits_json" TEXT DEFAULT NULL, "history_json" TEXT NOT NULL, "origin_intervention_id" VARCHAR(64) DEFAULT NULL, "origin_intervention_number" VARCHAR(64) DEFAULT NULL, "tracking_token_hash" VARCHAR(128) DEFAULT NULL, "tracking_token_created_at" VARCHAR(64) DEFAULT NULL, "created_at" VARCHAR(64) DEFAULT NULL, "updated_at" VARCHAR(64) DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}inventory" ("id_item" VARCHAR(64) PRIMARY KEY, "sku" VARCHAR(128) NOT NULL UNIQUE, "barcode" VARCHAR(64) DEFAULT NULL, "name" VARCHAR(191) NOT NULL, "category" VARCHAR(128) NOT NULL, "sub_category" VARCHAR(128) DEFAULT NULL, "brand" VARCHAR(128) DEFAULT NULL, "model" VARCHAR(128) DEFAULT NULL, "stock_type" VARCHAR(32) NOT NULL DEFAULT 'atelier', "quantity" INTEGER NOT NULL DEFAULT 0, "min_threshold" INTEGER NOT NULL DEFAULT 2, "buy_price_ht" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "sell_price_ht" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "tva_rate" NUMERIC(5,2) NOT NULL DEFAULT 20.00, "sell_price_ttc" NUMERIC(10,2) NOT NULL DEFAULT 0.00, "shelf_location" VARCHAR(128) DEFAULT NULL, "supplier" VARCHAR(128) DEFAULT NULL, "compatibility_json" TEXT DEFAULT NULL, "warranty_months" INTEGER DEFAULT NULL, "warranty_terms" TEXT DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}catalog_services" ("id_service" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}invoices" ("id_invoice" VARCHAR(64) PRIMARY KEY, "invoice_number" VARCHAR(64) NOT NULL, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}devis" ("id_devis" VARCHAR(64) PRIMARY KEY, "devis_number" VARCHAR(64) NOT NULL, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}credit_notes" ("id_credit" VARCHAR(64) PRIMARY KEY, "credit_number" VARCHAR(64) NOT NULL, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}vouchers" ("id_voucher" VARCHAR(64) PRIMARY KEY, "code" VARCHAR(64) NOT NULL, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}agenda_events" ("id_event" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}interventions" ("id_intervention" VARCHAR(64) PRIMARY KEY, "intervention_number" VARCHAR(64) NOT NULL, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}warranties" ("id_warranty" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}police_register" ("id_entry" VARCHAR(64) PRIMARY KEY, "entry_number" INTEGER NOT NULL DEFAULT 0, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}pos_sales" ("id_sale" VARCHAR(64) PRIMARY KEY, "sale_number" VARCHAR(64) NOT NULL, "timestamp" VARCHAR(64) NOT NULL, "cashier_name" VARCHAR(128) NOT NULL, "items_json" TEXT NOT NULL, "total_ht" NUMERIC(10,2) NOT NULL, "total_tva" NUMERIC(10,2) NOT NULL, "total_ttc" NUMERIC(10,2) NOT NULL, "payment_method" VARCHAR(32) NOT NULL, "payload_json" TEXT DEFAULT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}expenses" ("id_expense" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}stock_movements" ("id_movement" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}audit_trail_nf525" ("id_log" VARCHAR(96) PRIMARY KEY, "timestamp" VARCHAR(64) NOT NULL, "user_id" VARCHAR(64) NOT NULL, "user_name" VARCHAR(128) NOT NULL, "action" VARCHAR(96) NOT NULL, "entity_type" VARCHAR(32) NOT NULL, "entity_id" VARCHAR(96) NOT NULL, "details" TEXT NOT NULL, "integrity_hash" VARCHAR(191) NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS "${p}modules" ("id_module" VARCHAR(64) PRIMARY KEY, "payload_json" TEXT NOT NULL)`,
    ];
    for (const sql of pgStatements) await db.query(sql);

    const pgAlters = [
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "first_name" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "last_name" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "password_hash" VARCHAR(255) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "phone" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "failed_login_attempts" INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "locked_until" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "last_failed_login_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "totp_secret_enc" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "totp_backup_codes_json" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "totp_last_step" BIGINT NOT NULL DEFAULT 0`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "password_updated_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "sso_subject" VARCHAR(191) DEFAULT NULL`,
      `ALTER TABLE "${p}users" ADD COLUMN IF NOT EXISTS "created_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "company" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "postal_code" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "city" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "internal_notes" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "archived" BOOLEAN NOT NULL DEFAULT FALSE`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "created_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ADD COLUMN IF NOT EXISTS "extra_json" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "firstname" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "lastname" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "company" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "email" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "phone" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "address" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "postal_code" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "city" TYPE TEXT`,
      `ALTER TABLE "${p}clients" ALTER COLUMN "siret" TYPE TEXT`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "client_json" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "assigned_technician_id" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "assigned_technician_name" VARCHAR(128) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "qualirepar_bonus" NUMERIC(10,2) NOT NULL DEFAULT 0.00`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "origin_intervention_id" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "origin_intervention_number" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "invoice_id" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "invoice_number" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "applied_credits_json" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "tracking_token_hash" VARCHAR(128) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "tracking_token_created_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "created_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}tickets" ADD COLUMN IF NOT EXISTS "updated_at" VARCHAR(64) DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "sub_category" VARCHAR(128) DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "brand" VARCHAR(128) DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "model" VARCHAR(128) DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "compatibility_json" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "warranty_months" INTEGER DEFAULT NULL`,
      `ALTER TABLE "${p}inventory" ADD COLUMN IF NOT EXISTS "warranty_terms" TEXT DEFAULT NULL`,
      `ALTER TABLE "${p}pos_sales" ADD COLUMN IF NOT EXISTS "payload_json" TEXT DEFAULT NULL`,
    ];
    for (const sql of pgAlters) await safeAlterColumn(db, sql);

    await backfillMissingTrackingTokens(db, p);

    // Best-effort PostgreSQL Native Row-Level Security (defense-in-depth alongside app-level RLS)
    const rlsBlocks = [
      `ALTER TABLE "${p}tickets" ENABLE ROW LEVEL SECURITY`,
      `ALTER TABLE "${p}auth_sessions" ENABLE ROW LEVEL SECURITY`,
      `ALTER TABLE "${p}api_keys" ENABLE ROW LEVEL SECURITY`,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = '${p}tickets' AND policyname = 'savapp_tickets_rls') THEN CREATE POLICY savapp_tickets_rls ON "${p}tickets" USING (COALESCE(current_setting('app.current_user_role', true), '') IN ('', 'admin', 'receptionist', 'system') OR assigned_technician_id IS NULL OR assigned_technician_id = current_setting('app.current_user_id', true)); END IF; END $$;`,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = '${p}auth_sessions' AND policyname = 'savapp_sessions_rls') THEN CREATE POLICY savapp_sessions_rls ON "${p}auth_sessions" USING (COALESCE(current_setting('app.current_user_role', true), '') IN ('', 'admin', 'system') OR id_user = current_setting('app.current_user_id', true)); END IF; END $$;`,
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = '${p}api_keys' AND policyname = 'savapp_apikeys_rls') THEN CREATE POLICY savapp_apikeys_rls ON "${p}api_keys" USING (COALESCE(current_setting('app.current_user_role', true), '') IN ('', 'admin', 'system') OR id_user = current_setting('app.current_user_id', true)); END IF; END $$;`,
    ];
    for (const rlsSql of rlsBlocks) {
      try {
        await db.query(rlsSql);
      } catch {
        // Non-owner DB users or restricted PG roles may skip RLS DDL safely; app-level RLS enforces strictly.
      }
    }
    return tableNames;
  }

  const statements: string[] = [
    `CREATE TABLE IF NOT EXISTS \`${p}configuration\` (\`name\` VARCHAR(128) NOT NULL, \`value\` LONGTEXT DEFAULT NULL, \`date_upd\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (\`name\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}users\` (\`id_user\` VARCHAR(64) NOT NULL, \`first_name\` VARCHAR(64) DEFAULT NULL, \`last_name\` VARCHAR(64) DEFAULT NULL, \`name\` VARCHAR(128) NOT NULL, \`email\` VARCHAR(128) NOT NULL, \`password_hash\` VARCHAR(255) DEFAULT NULL, \`role\` VARCHAR(32) NOT NULL DEFAULT 'technician', \`title\` VARCHAR(128) DEFAULT NULL, \`phone\` VARCHAR(64) DEFAULT NULL, \`has_passkey\` TINYINT(1) DEFAULT 0, \`has_totp_2fa\` TINYINT(1) DEFAULT 0, \`failed_login_attempts\` INT(11) NOT NULL DEFAULT 0, \`locked_until\` VARCHAR(64) DEFAULT NULL, \`last_failed_login_at\` VARCHAR(64) DEFAULT NULL, \`totp_secret_enc\` TEXT DEFAULT NULL, \`totp_backup_codes_json\` TEXT DEFAULT NULL, \`totp_last_step\` BIGINT NOT NULL DEFAULT 0, \`password_updated_at\` VARCHAR(64) DEFAULT NULL, \`sso_subject\` VARCHAR(191) DEFAULT NULL, \`created_at\` VARCHAR(64) DEFAULT NULL, PRIMARY KEY (\`id_user\`), UNIQUE KEY \`uniq_email\` (\`email\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}auth_sessions\` (\`id_session\` VARCHAR(64) NOT NULL, \`id_user\` VARCHAR(64) NOT NULL, \`refresh_token_hash\` VARCHAR(128) NOT NULL, \`prev_refresh_hash\` VARCHAR(128) DEFAULT NULL, \`user_agent\` VARCHAR(255) DEFAULT NULL, \`ip_address\` VARCHAR(64) DEFAULT NULL, \`expires_at\` VARCHAR(64) NOT NULL, \`revoked_at\` VARCHAR(64) DEFAULT NULL, \`last_used_at\` VARCHAR(64) NOT NULL, \`created_at\` VARCHAR(64) NOT NULL, PRIMARY KEY (\`id_session\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}auth_tokens\` (\`id_token\` VARCHAR(64) NOT NULL, \`id_user\` VARCHAR(64) NOT NULL, \`purpose\` VARCHAR(32) NOT NULL, \`token_hash\` VARCHAR(128) NOT NULL, \`expires_at\` VARCHAR(64) NOT NULL, \`used_at\` VARCHAR(64) DEFAULT NULL, \`created_ip\` VARCHAR(64) DEFAULT NULL, \`created_at\` VARCHAR(64) NOT NULL, PRIMARY KEY (\`id_token\`), UNIQUE KEY \`uniq_token_hash\` (\`token_hash\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}revoked_tokens\` (\`id_token\` VARCHAR(64) NOT NULL, \`id_user\` VARCHAR(64) DEFAULT NULL, \`sid\` VARCHAR(64) DEFAULT NULL, \`jti\` VARCHAR(128) NOT NULL, \`expires_at\` VARCHAR(64) NOT NULL, \`revoked_at\` VARCHAR(64) NOT NULL, \`created_at\` VARCHAR(64) NOT NULL, PRIMARY KEY (\`id_token\`), UNIQUE KEY \`uniq_jti\` (\`jti\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}api_keys\` (\`id_key\` VARCHAR(64) NOT NULL, \`name\` VARCHAR(128) NOT NULL, \`key_prefix\` VARCHAR(32) NOT NULL, \`key_hash\` VARCHAR(128) NOT NULL, \`id_user\` VARCHAR(64) NOT NULL, \`role\` VARCHAR(32) NOT NULL, \`scopes_json\` TEXT NOT NULL, \`last_used_at\` VARCHAR(64) DEFAULT NULL, \`expires_at\` VARCHAR(64) DEFAULT NULL, \`revoked_at\` VARCHAR(64) DEFAULT NULL, \`created_at\` VARCHAR(64) NOT NULL, PRIMARY KEY (\`id_key\`), UNIQUE KEY \`uniq_key_hash\` (\`key_hash\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}clients\` (\`id_client\` VARCHAR(64) NOT NULL, \`civility\` VARCHAR(16) NOT NULL DEFAULT 'M.', \`firstname\` TEXT NOT NULL, \`lastname\` TEXT NOT NULL, \`company\` TEXT DEFAULT NULL, \`email\` TEXT NOT NULL, \`phone\` TEXT NOT NULL, \`address\` TEXT DEFAULT NULL, \`postal_code\` TEXT DEFAULT NULL, \`city\` TEXT DEFAULT NULL, \`siret\` TEXT DEFAULT NULL, \`loyalty_points\` INT(11) NOT NULL DEFAULT 0, \`internal_notes\` TEXT DEFAULT NULL, \`rgpd_consent_date\` VARCHAR(64) NOT NULL DEFAULT '', \`is_anonymized\` TINYINT(1) NOT NULL DEFAULT 0, \`archived\` TINYINT(1) NOT NULL DEFAULT 0, \`created_at\` VARCHAR(64) NOT NULL DEFAULT '', \`extra_json\` LONGTEXT DEFAULT NULL, PRIMARY KEY (\`id_client\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}tickets\` (\`id_ticket\` VARCHAR(64) NOT NULL, \`code\` VARCHAR(64) NOT NULL, \`id_client\` VARCHAR(64) NOT NULL, \`client_json\` LONGTEXT DEFAULT NULL, \`status\` VARCHAR(32) NOT NULL, \`urgency\` VARCHAR(32) NOT NULL, \`assigned_technician_id\` VARCHAR(64) DEFAULT NULL, \`assigned_technician_name\` VARCHAR(128) DEFAULT NULL, \`device_json\` LONGTEXT NOT NULL, \`reported_problem\` TEXT NOT NULL, \`symptoms_json\` LONGTEXT NOT NULL, \`diagnostic_notes_json\` LONGTEXT NOT NULL, \`allocated_parts_json\` LONGTEXT NOT NULL, \`labor_items_json\` LONGTEXT NOT NULL, \`intake_fee\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`qualirepar_bonus\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`deposit_paid\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`total_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`total_tva\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`total_ttc\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`balance_due\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`devis_json\` LONGTEXT DEFAULT NULL, \`tiime_invoice_json\` LONGTEXT DEFAULT NULL, \`invoice_id\` VARCHAR(64) DEFAULT NULL, \`invoice_number\` VARCHAR(64) DEFAULT NULL, \`applied_credits_json\` LONGTEXT DEFAULT NULL, \`history_json\` LONGTEXT NOT NULL, \`origin_intervention_id\` VARCHAR(64) DEFAULT NULL, \`origin_intervention_number\` VARCHAR(64) DEFAULT NULL, \`tracking_token_hash\` VARCHAR(128) DEFAULT NULL, \`tracking_token_created_at\` VARCHAR(64) DEFAULT NULL, \`created_at\` VARCHAR(64) DEFAULT NULL, \`updated_at\` VARCHAR(64) DEFAULT NULL, PRIMARY KEY (\`id_ticket\`), UNIQUE KEY \`uniq_code\` (\`code\`), INDEX \`idx_tickets_status_created\` (\`status\`, \`created_at\`), INDEX \`idx_tickets_assigned\` (\`assigned_technician_id\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}inventory\` (\`id_item\` VARCHAR(64) NOT NULL, \`sku\` VARCHAR(128) NOT NULL, \`barcode\` VARCHAR(64) DEFAULT NULL, \`name\` VARCHAR(191) NOT NULL, \`category\` VARCHAR(128) NOT NULL, \`sub_category\` VARCHAR(128) DEFAULT NULL, \`brand\` VARCHAR(128) DEFAULT NULL, \`model\` VARCHAR(128) DEFAULT NULL, \`stock_type\` VARCHAR(32) NOT NULL DEFAULT 'atelier', \`quantity\` INT(11) NOT NULL DEFAULT 0, \`min_threshold\` INT(11) NOT NULL DEFAULT 2, \`buy_price_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`sell_price_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`tva_rate\` DECIMAL(5,2) NOT NULL DEFAULT 20.00, \`sell_price_ttc\` DECIMAL(10,2) NOT NULL DEFAULT 0.00, \`shelf_location\` VARCHAR(128) DEFAULT NULL, \`supplier\` VARCHAR(128) DEFAULT NULL, \`compatibility_json\` LONGTEXT DEFAULT NULL, \`warranty_months\` INT(11) DEFAULT NULL, \`warranty_terms\` TEXT DEFAULT NULL, PRIMARY KEY (\`id_item\`), UNIQUE KEY \`uniq_sku\` (\`sku\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}catalog_services\` (\`id_service\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_service\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}invoices\` (\`id_invoice\` VARCHAR(64) NOT NULL, \`invoice_number\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_invoice\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}devis\` (\`id_devis\` VARCHAR(64) NOT NULL, \`devis_number\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_devis\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}credit_notes\` (\`id_credit\` VARCHAR(64) NOT NULL, \`credit_number\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_credit\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}vouchers\` (\`id_voucher\` VARCHAR(64) NOT NULL, \`code\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_voucher\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}agenda_events\` (\`id_event\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_event\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}interventions\` (\`id_intervention\` VARCHAR(64) NOT NULL, \`intervention_number\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_intervention\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}warranties\` (\`id_warranty\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_warranty\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}police_register\` (\`id_entry\` VARCHAR(64) NOT NULL, \`entry_number\` INT(11) NOT NULL DEFAULT 0, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_entry\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}pos_sales\` (\`id_sale\` VARCHAR(64) NOT NULL, \`sale_number\` VARCHAR(64) NOT NULL, \`timestamp\` VARCHAR(64) NOT NULL, \`cashier_name\` VARCHAR(128) NOT NULL, \`items_json\` LONGTEXT NOT NULL, \`total_ht\` DECIMAL(10,2) NOT NULL, \`total_tva\` DECIMAL(10,2) NOT NULL, \`total_ttc\` DECIMAL(10,2) NOT NULL, \`payment_method\` VARCHAR(32) NOT NULL, \`payload_json\` LONGTEXT DEFAULT NULL, PRIMARY KEY (\`id_sale\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}expenses\` (\`id_expense\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_expense\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}stock_movements\` (\`id_movement\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_movement\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}audit_trail_nf525\` (\`id_log\` VARCHAR(96) NOT NULL, \`timestamp\` VARCHAR(64) NOT NULL, \`user_id\` VARCHAR(64) NOT NULL, \`user_name\` VARCHAR(128) NOT NULL, \`action\` VARCHAR(96) NOT NULL, \`entity_type\` VARCHAR(32) NOT NULL, \`entity_id\` VARCHAR(96) NOT NULL, \`details\` TEXT NOT NULL, \`integrity_hash\` VARCHAR(191) NOT NULL, PRIMARY KEY (\`id_log\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS \`${p}modules\` (\`id_module\` VARCHAR(64) NOT NULL, \`payload_json\` LONGTEXT NOT NULL, PRIMARY KEY (\`id_module\`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) await db.query(sql);

  const mysqlAlters = [
    `ALTER TABLE \`${p}users\` ADD COLUMN \`first_name\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`last_name\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`password_hash\` VARCHAR(255) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`phone\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`failed_login_attempts\` INT(11) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`locked_until\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`last_failed_login_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`totp_secret_enc\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`totp_backup_codes_json\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`totp_last_step\` BIGINT NOT NULL DEFAULT 0`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`password_updated_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`sso_subject\` VARCHAR(191) DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` ADD COLUMN \`created_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}configuration\` MODIFY COLUMN \`name\` VARCHAR(128) NOT NULL`,
    `ALTER TABLE \`${p}configuration\` MODIFY COLUMN \`value\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}users\` MODIFY COLUMN \`id_user\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}users\` MODIFY COLUMN \`role\` VARCHAR(32) NOT NULL DEFAULT 'technician'`,
    `ALTER TABLE \`${p}users\` MODIFY COLUMN \`created_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`company\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`postal_code\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`city\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`internal_notes\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`archived\` TINYINT(1) NOT NULL DEFAULT 0`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`created_at\` VARCHAR(64) NOT NULL DEFAULT ''`,
    `ALTER TABLE \`${p}clients\` ADD COLUMN \`extra_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`id_client\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`civility\` VARCHAR(16) NOT NULL DEFAULT 'M.'`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`firstname\` TEXT NOT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`lastname\` TEXT NOT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`company\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`email\` TEXT NOT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`phone\` TEXT NOT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`address\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`postal_code\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`city\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`siret\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`rgpd_consent_date\` VARCHAR(64) NOT NULL DEFAULT ''`,
    `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`created_at\` VARCHAR(64) NOT NULL DEFAULT ''`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`client_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`assigned_technician_id\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`assigned_technician_name\` VARCHAR(128) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`qualirepar_bonus\` DECIMAL(10,2) NOT NULL DEFAULT 0.00`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`origin_intervention_id\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`origin_intervention_number\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`invoice_id\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`invoice_number\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`applied_credits_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`tracking_token_hash\` VARCHAR(128) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`tracking_token_created_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`created_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` ADD COLUMN \`updated_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`id_ticket\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`code\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`id_client\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`urgency\` VARCHAR(32) NOT NULL DEFAULT 'standard'`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`device_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`symptoms_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`diagnostic_notes_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`allocated_parts_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`labor_items_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`devis_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`tiime_invoice_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`history_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`created_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}tickets\` MODIFY COLUMN \`updated_at\` VARCHAR(64) DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`sub_category\` VARCHAR(128) DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`brand\` VARCHAR(128) DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`model\` VARCHAR(128) DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`compatibility_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`warranty_months\` INT(11) DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` ADD COLUMN \`warranty_terms\` TEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}inventory\` MODIFY COLUMN \`id_item\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}inventory\` MODIFY COLUMN \`sku\` VARCHAR(128) NOT NULL`,
    `ALTER TABLE \`${p}inventory\` MODIFY COLUMN \`stock_type\` VARCHAR(32) NOT NULL DEFAULT 'atelier'`,
    `ALTER TABLE \`${p}pos_sales\` ADD COLUMN \`payload_json\` LONGTEXT DEFAULT NULL`,
    `ALTER TABLE \`${p}pos_sales\` MODIFY COLUMN \`id_sale\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}pos_sales\` MODIFY COLUMN \`sale_number\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}pos_sales\` MODIFY COLUMN \`timestamp\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}pos_sales\` MODIFY COLUMN \`items_json\` LONGTEXT NOT NULL`,
    `ALTER TABLE \`${p}pos_sales\` MODIFY COLUMN \`payment_method\` VARCHAR(32) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`id_log\` VARCHAR(96) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`timestamp\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`user_id\` VARCHAR(64) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`action\` VARCHAR(96) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`entity_id\` VARCHAR(96) NOT NULL`,
    `ALTER TABLE \`${p}audit_trail_nf525\` MODIFY COLUMN \`integrity_hash\` VARCHAR(191) NOT NULL`,
  ];
  for (const sql of mysqlAlters) await safeAlterColumn(db, sql);

  await backfillMissingTrackingTokens(db, p);

  return tableNames;
}

export async function backfillMissingTrackingTokens(db: DbAdapter, prefix: string): Promise<number> {
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const selectSql = isPg
    ? `SELECT "id_ticket" FROM "${p}tickets" WHERE "tracking_token_hash" IS NULL OR TRIM("tracking_token_hash") = ''`
    : `SELECT \`id_ticket\` FROM \`${p}tickets\` WHERE \`tracking_token_hash\` IS NULL OR TRIM(\`tracking_token_hash\`) = ''`;

  let rows: any[] = [];
  try {
    rows = await db.query(selectSql);
  } catch {
    return 0;
  }

  let updated = 0;
  const nowIso = new Date().toISOString();
  for (const row of rows) {
    const idTicket = String(row?.id_ticket || '').trim();
    if (!idTicket) continue;
    const tokenHash = hashTrackingToken(generateTrackingToken());
    const updateSql = isPg
      ? `UPDATE "${p}tickets" SET "tracking_token_hash" = $1, "tracking_token_created_at" = $2 WHERE "id_ticket" = $3 AND ("tracking_token_hash" IS NULL OR TRIM("tracking_token_hash") = '')`
      : `UPDATE \`${p}tickets\` SET \`tracking_token_hash\` = ?, \`tracking_token_created_at\` = ? WHERE \`id_ticket\` = ? AND (\`tracking_token_hash\` IS NULL OR TRIM(\`tracking_token_hash\`) = '')`;
    await db.query(updateSql, [tokenHash, nowIso, idTicket]);
    updated++;
  }

  if (updated > 0) {
    logger.security(
      'SECURITY',
      'TRACKING_TOKEN_MIGRATION',
      `Migration : ${updated} fiche(s) existante(s) sécurisée(s) avec un tracking_token_hash aléatoire (256 bits).`,
      { status: 'ok' }
    );
  }
  return updated;
}

const savapp_TABLE_SHORT_NAMES = [
  'configuration',
  'users',
  'auth_sessions',
  'auth_tokens',
  'api_keys',
  'clients',
  'tickets',
  'inventory',
  'catalog_services',
  'invoices',
  'devis',
  'credit_notes',
  'vouchers',
  'agenda_events',
  'interventions',
  'warranties',
  'police_register',
  'pos_sales',
  'expenses',
  'stock_movements',
  'audit_trail_nf525',
  'modules',
] as const;

export async function dropAllsavappTables(db: DbAdapter, prefix: string): Promise<string[]> {
  const p = validatePrefix(prefix);
  const dropped: string[] = [];
  if (db.engine === 'mysql') {
    await db.query('SET FOREIGN_KEY_CHECKS = 0');
  }
  try {
    for (const shortName of [...savapp_TABLE_SHORT_NAMES].reverse()) {
      const fullName = `${p}${shortName}`;
      const cascade = db.engine === 'postgresql' ? ' CASCADE' : '';
      await db.query(`DROP TABLE IF EXISTS ${qId(db.engine, fullName)}${cascade}`);
      dropped.push(fullName);
    }
  } finally {
    if (db.engine === 'mysql') {
      try {
        await db.query('SET FOREIGN_KEY_CHECKS = 1');
      } catch {
        // ignore
      }
    }
  }
  return dropped;
}

const SENSITIVE_CLIENT_JSON_KEYS = [
  'firstName',
  'lastName',
  'company',
  'address',
  'postalCode',
  'city',
  'email',
  'phone',
  'secondaryPhone',
  'addressComplement',
  'siret',
  'internalNotes',
] as const;

export function encryptTicketClientJson(client: any): string {
  if (!client || typeof client !== 'object') return JSON.stringify(client || {});
  const clone: Record<string, any> = { ...client };
  for (const key of SENSITIVE_CLIENT_JSON_KEYS) {
    if (typeof clone[key] === 'string' && clone[key]) {
      clone[key] = encryptDbField(clone[key]);
    }
  }
  return JSON.stringify(clone);
}

export function decryptTicketClientJson(raw: any, fallback: any = {}): any {
  const parsed = typeof raw === 'string' ? safeJsonParse<any>(raw, fallback) : raw || fallback;
  if (!parsed || typeof parsed !== 'object') return fallback;
  const clone: Record<string, any> = { ...parsed };
  for (const key of SENSITIVE_CLIENT_JSON_KEYS) {
    if (typeof clone[key] === 'string' && clone[key]) {
      clone[key] = decryptDbField(clone[key]);
    }
  }
  return clone;
}

export function mapClientRow(c: any) {
  const decryptedExtraRaw = decryptDbField(c.extra_json);
  const extra = safeJsonParse<Record<string, any>>(decryptedExtraRaw, {});
  return {
    ...extra,
    id: c.id_client,
    civility: c.civility || 'M.',
    firstName: decryptDbField(c.firstname || ''),
    lastName: decryptDbField(c.lastname || ''),
    company: c.company ? decryptDbField(c.company) : undefined,
    email: decryptDbField(c.email || ''),
    phone: decryptDbField(c.phone || ''),
    address: decryptDbField(c.address || ''),
    postalCode: decryptDbField(c.postal_code || ''),
    city: decryptDbField(c.city || ''),
    siret: c.siret ? decryptDbField(c.siret) : undefined,
    loyaltyPoints: Number(c.loyalty_points || 0),
    internalNotes: c.internal_notes ? decryptDbField(c.internal_notes) : undefined,
    rgpdConsentDate: c.rgpd_consent_date,
    anonymized: Boolean(c.is_anonymized),
    archived: Boolean(c.archived),
    createdAt: c.created_at || c.rgpd_consent_date,
  };
}

export function mapInventoryRow(i: any) {
  return {
    id: i.id_item,
    sku: i.sku,
    barcode: i.barcode || undefined,
    name: i.name,
    category: i.category,
    subCategory: i.sub_category || undefined,
    brand: i.brand || undefined,
    model: i.model || undefined,
    stockType: i.stock_type,
    quantity: Number(i.quantity),
    minThreshold: Number(i.min_threshold),
    buyPriceHT: Number(i.buy_price_ht),
    sellPriceHT: Number(i.sell_price_ht),
    tvaRate: Number(i.tva_rate),
    sellPriceTTC: Number(i.sell_price_ttc),
    locationShelf: i.shelf_location || undefined,
    supplier: i.supplier || undefined,
    compatibility: safeJsonParse<string[]>(i.compatibility_json, []),
    warrantyMonths: i.warranty_months !== null && i.warranty_months !== undefined ? Number(i.warranty_months) : undefined,
    warrantyTerms: i.warranty_terms || undefined,
  };
}

export function mapTicketRow(t: any, clientsById?: Map<string, any>) {
  const fallbackClient = clientsById?.get(t.id_client) || {
    id: t.id_client,
    civility: 'M.' as const,
    firstName: 'Client',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    loyaltyPoints: 0,
    rgpdConsentDate: '',
    anonymized: false,
    createdAt: '',
  };
  return {
    id: t.id_ticket,
    code: t.code,
    clientId: t.id_client,
    client: decryptTicketClientJson(t.client_json, fallbackClient),
    device: safeJsonParse(t.device_json, { category: '', brand: '', model: '', accessoriesLeft: [] }),
    reportedProblem: t.reported_problem,
    symptoms: safeJsonParse(t.symptoms_json, []),
    urgency: t.urgency,
    status: t.status,
    assignedTechnicianId: t.assigned_technician_id || undefined,
    assignedTechnicianName: t.assigned_technician_name || undefined,
    diagnosticNotes: safeJsonParse(t.diagnostic_notes_json, []),
    allocatedParts: safeJsonParse(t.allocated_parts_json, []),
    laborItems: safeJsonParse(t.labor_items_json, []),
    intakeFee: Number(t.intake_fee || 0),
    qualireparBonus: Number(t.qualirepar_bonus || 0),
    depositPaid: Number(t.deposit_paid || 0),
    totalHT: Number(t.total_ht || 0),
    totalTVA: Number(t.total_tva || 0),
    totalTTC: Number(t.total_ttc || 0),
    balanceDue: Number(t.balance_due || 0),
    devis: safeJsonParse(t.devis_json, null),
    tiimeInvoice: safeJsonParse(t.tiime_invoice_json, null),
    invoiceId: t.invoice_id || undefined,
    invoiceNumber: t.invoice_number || undefined,
    appliedAdjustments: safeJsonParse(t.applied_credits_json, []),
    history: safeJsonParse(t.history_json, []),
    originInterventionId: t.origin_intervention_id || undefined,
    originInterventionNumber: t.origin_intervention_number || undefined,
    createdAt: t.created_at || new Date().toISOString(),
    updatedAt: t.updated_at || new Date().toISOString(),
  };
}

export async function pullFullStateFromDb(db: DbAdapter, prefix: string) {
  const p = validatePrefix(prefix);
  const q = (tbl: string) => qId(db.engine, `${p}${tbl}`);

  const pullPayloadTable = async (table: string): Promise<any[]> => {
    const rows = await db.query(`SELECT payload_json FROM ${q(table)}`);
    return rows.map((r) => safeJsonParse<any>(r.payload_json, null)).filter(Boolean);
  };

  // Une seule connexion PostgreSQL sérialise les requêtes : envoyer tout en parallèle
  // déclenche "client.query() when the client is already executing a query". On enchaîne.
  const configRows = await db.query(`SELECT name, value FROM ${q('configuration')}`);
  const userRows = await db.query(
    `SELECT id_user, first_name, last_name, name, email, role, title, phone, has_passkey, has_totp_2fa, failed_login_attempts, locked_until, created_at FROM ${q('users')}`
  );
  const clientRows = await db.query(`SELECT * FROM ${q('clients')}`);
  const invRows = await db.query(`SELECT * FROM ${q('inventory')}`);
  const ticketRows = await db.query(`SELECT * FROM ${q('tickets')}`);
  const catalogServices = await pullPayloadTable('catalog_services');
  const invoices = await pullPayloadTable('invoices');
  const devisList = await pullPayloadTable('devis');
  const creditNotes = await pullPayloadTable('credit_notes');
  const vouchers = await pullPayloadTable('vouchers');
  const agendaEvents = await pullPayloadTable('agenda_events');
  const interventions = await pullPayloadTable('interventions');
  const warranties = await pullPayloadTable('warranties');
  const policeRegister = await pullPayloadTable('police_register');
  const expenses = await pullPayloadTable('expenses');
  const stockMovements = await pullPayloadTable('stock_movements');
  const modules = await pullPayloadTable('modules');
  const posRows = await db.query(`SELECT * FROM ${q('pos_sales')} ORDER BY timestamp DESC`);
  const auditRows = await db.query(`SELECT * FROM ${q('audit_trail_nf525')} ORDER BY timestamp DESC`);

  const configMap: Record<string, string> = {};
  for (const r of configRows) configMap[r.name] = r.value;

  const users = userRows.map((u: any) => {
    const rawName = String(u.name || '').trim();
    const parts = rawName.split(/\s+/).filter(Boolean);
    const firstName = String(u.first_name ?? (parts[0] || '')).trim();
    const lastName = String(u.last_name ?? (parts.length > 1 ? parts.slice(1).join(' ') : '')).trim();
    return {
      id: u.id_user,
      firstName,
      lastName,
      name: [firstName, lastName].filter(Boolean).join(' ') || rawName,
      email: u.email,
      role: u.role,
      title: u.title || '',
      phone: u.phone || '',
      hasPasskey: Boolean(u.has_passkey),
      has2FA: Boolean(u.has_totp_2fa),
      failedLoginAttempts: Number(u.failed_login_attempts || 0),
      lockedUntil: u.locked_until || undefined,
      createdAt: u.created_at || undefined,
    };
  });

  const clients = clientRows.map(mapClientRow);
  const inventory = invRows.map(mapInventoryRow);
  const clientsById: Map<string, any> = new Map(clients.map((c: any) => [c.id, c]));
  const tickets = ticketRows.map((t: any) => mapTicketRow(t, clientsById));

  const invoicesByTicketId = new Map<string, any>();
  const invoicesById = new Map<string, any>();
  for (const inv of invoices) {
    if (!inv) continue;
    if (inv.id && !invoicesById.has(inv.id)) invoicesById.set(inv.id, inv);
    if (inv.ticketId && !invoicesByTicketId.has(inv.ticketId)) invoicesByTicketId.set(inv.ticketId, inv);
  }
  for (const ticket of tickets) {
    if (!ticket.invoiceId || !ticket.invoiceNumber) {
      const matchedInv =
        invoicesByTicketId.get(ticket.id) || (ticket.invoiceId ? invoicesById.get(ticket.invoiceId) : undefined);
      if (matchedInv) {
        ticket.invoiceId = matchedInv.id;
        ticket.invoiceNumber = matchedInv.invoiceNumber;
      }
    }
  }

  const posSalesHistory = posRows.map((s: any) => {
    const parsed = safeJsonParse<any>(s.payload_json, null);
    if (parsed && parsed.id) return parsed;
    return {
      id: s.id_sale,
      saleNumber: s.sale_number,
      timestamp: s.timestamp,
      cashierName: s.cashier_name,
      items: safeJsonParse(s.items_json, []),
      totalHT: Number(s.total_ht || 0),
      totalTVA: Number(s.total_tva || 0),
      totalTTC: Number(s.total_ttc || 0),
      paymentMethod: s.payment_method || 'card',
    };
  });

  const auditLogs = auditRows.map((a: any) => ({
    id: a.id_log,
    timestamp: a.timestamp,
    userId: a.user_id,
    userName: a.user_name,
    action: a.action,
    entityType: a.entity_type,
    entityId: a.entity_id,
    details: a.details,
    integrityHash: a.integrity_hash,
  }));

  return {
    users,
    clients,
    inventory,
    tickets,
    catalogServices,
    invoices,
    devisList,
    creditNotes,
    vouchers,
    agendaEvents,
    interventions,
    warranties,
    policeRegister,
    posSalesHistory,
    expenses,
    stockMovements,
    auditLogs,
    modules,
    shopInfo: safeJsonParse(configMap['SAV_SHOP_INFO_JSON'], null),
    tiimeConfig: (() => {
      const parsed = safeJsonParse<any>(configMap['SAV_TIIME_CONFIG_JSON'], null);
      if (parsed && typeof parsed.apiKey === 'string' && parsed.apiKey) {
        parsed.apiKey = decryptDbField(parsed.apiKey);
      }
      return parsed;
    })(),
    zReport: safeJsonParse(configMap['SAV_Z_REPORT_JSON'], null),
    zReportsHistory: safeJsonParse(configMap['SAV_Z_REPORTS_HISTORY_JSON'], null),
    heldCarts: safeJsonParse(configMap['SAV_POS_HELD_CARTS_JSON'], null),
    lastClosingFloat:
      configMap['SAV_POS_LAST_CLOSING_FLOAT'] !== undefined
        ? Number(configMap['SAV_POS_LAST_CLOSING_FLOAT'])
        : null,
    uninstalledModuleIds: safeJsonParse(configMap['SAV_UNINSTALLED_MODULES_JSON'], null),
    hookLogs: safeJsonParse(configMap['SAV_HOOK_LOGS_JSON'], null),
    catalogs: safeJsonParse(configMap['SAV_CATALOGS_JSON'], null),
  };
}

async function deleteMissingIds(db: DbAdapter, fullTable: string, pkCol: string, ids: string[]) {
  if (ids.length === 0) {
    // Sécurité anti-effacement : un tableau vide lors d'une synchro partielle ou d'un échec
    // d'hydratation ne doit jamais vider intégralement une table SQL (notamment sav_users).
    return;
  }
  const tbl = qId(db.engine, fullTable);
  const pk = qId(db.engine, pkCol);
  const placeholders = ids.map((_, idx) => ph(db.engine, idx + 1)).join(', ');
  await db.query(`DELETE FROM ${tbl} WHERE ${pk} NOT IN (${placeholders})`, ids);
}

export async function upsertUserRecord(
  db: DbAdapter,
  prefix: string,
  user: {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    name: string;
    email: string;
    passwordHash: string | null;
    role: string;
    title: string | null;
    phone: string | null;
    hasPasskey: boolean;
    has2FA: boolean;
    createdAt: string;
  }
) {
  const p = validatePrefix(prefix);
  const rawName = String(user.name || '').trim();
  const parts = rawName.split(/\s+/).filter(Boolean);
  const firstName =
    user.firstName !== undefined && user.firstName !== null
      ? String(user.firstName).trim().slice(0, 64)
      : (parts[0] || '').slice(0, 64);
  const lastName =
    user.lastName !== undefined && user.lastName !== null
      ? String(user.lastName).trim().slice(0, 64)
      : (parts.length > 1 ? parts.slice(1).join(' ') : '').slice(0, 64);
  const fullName = ([firstName, lastName].filter(Boolean).join(' ') || rawName).slice(0, 128);

  if (db.engine === 'postgresql') {
    await db.query(
      `INSERT INTO "${p}users" ("id_user", "first_name", "last_name", "name", "email", "password_hash", "role", "title", "phone", "has_passkey", "has_totp_2fa", "created_at")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT ("id_user") DO UPDATE SET
         "first_name" = EXCLUDED."first_name", "last_name" = EXCLUDED."last_name",
         "name" = EXCLUDED."name", "email" = EXCLUDED."email",
         "password_hash" = COALESCE(EXCLUDED."password_hash", "${p}users"."password_hash"),
         "role" = EXCLUDED."role", "title" = EXCLUDED."title", "phone" = EXCLUDED."phone",
         "has_passkey" = EXCLUDED."has_passkey", "has_totp_2fa" = EXCLUDED."has_totp_2fa"`,
      [
        user.id,
        firstName || null,
        lastName || null,
        fullName,
        user.email,
        user.passwordHash,
        user.role,
        user.title,
        user.phone,
        user.hasPasskey,
        user.has2FA,
        user.createdAt,
      ]
    );
  } else {
    await db.query(
      `INSERT INTO \`${p}users\` (\`id_user\`, \`first_name\`, \`last_name\`, \`name\`, \`email\`, \`password_hash\`, \`role\`, \`title\`, \`phone\`, \`has_passkey\`, \`has_totp_2fa\`, \`created_at\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         \`first_name\` = VALUES(\`first_name\`), \`last_name\` = VALUES(\`last_name\`),
         \`name\` = VALUES(\`name\`), \`email\` = VALUES(\`email\`),
         \`password_hash\` = COALESCE(VALUES(\`password_hash\`), \`password_hash\`),
         \`role\` = VALUES(\`role\`), \`title\` = VALUES(\`title\`), \`phone\` = VALUES(\`phone\`),
         \`has_passkey\` = VALUES(\`has_passkey\`), \`has_totp_2fa\` = VALUES(\`has_totp_2fa\`)`,
      [
        user.id,
        firstName || null,
        lastName || null,
        fullName,
        user.email,
        user.passwordHash,
        user.role,
        user.title,
        user.phone,
        user.hasPasskey ? 1 : 0,
        user.has2FA ? 1 : 0,
        user.createdAt,
      ]
    );
  }
}

export async function upsertConfigEntry(db: DbAdapter, prefix: string, name: string, value: string) {
  const p = validatePrefix(prefix);
  if (db.engine === 'postgresql') {
    await db.query(
      `INSERT INTO "${p}configuration" ("name", "value", "date_upd") VALUES ($1, $2, NOW())
       ON CONFLICT ("name") DO UPDATE SET "value" = EXCLUDED."value", "date_upd" = NOW()`,
      [name, value]
    );
  } else {
    await db.query(
      `INSERT INTO \`${p}configuration\` (\`name\`, \`value\`) VALUES (?, ?) ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)`,
      [name, value]
    );
  }
}

export async function readConfigEntry(db: DbAdapter, prefix: string, name: string): Promise<string | null> {
  const p = validatePrefix(prefix);
  const rows = await db.query(
    `SELECT ${qId(db.engine, 'value')} FROM ${qId(db.engine, `${p}configuration`)} WHERE ${qId(db.engine, 'name')} = ${ph(db.engine, 1)} LIMIT 1`,
    [name]
  );
  return rows[0]?.value ?? null;
}

export async function upsertClientRecord(db: DbAdapter, prefix: string, c: any) {
  if (!c?.id) return;
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const extra = {
    clientType: c.clientType,
    secondaryPhone: c.secondaryPhone,
    addressComplement: c.addressComplement,
    customFields: c.customFields,
    documents: c.documents,
    contacts: c.contacts,
    loyaltyPointsAdjustment: Number(c.loyaltyPointsAdjustment || 0),
    loyaltyHistory: Array.isArray(c.loyaltyHistory) ? c.loyaltyHistory : undefined,
  };
  const params = [
    String(c.id).slice(0, 64),
    String(c.civility || 'M.').slice(0, 16),
    c.firstName ? encryptDbField(String(c.firstName)) : '',
    c.lastName ? encryptDbField(String(c.lastName)) : '',
    c.company ? encryptDbField(String(c.company)) : null,
    c.email ? encryptDbField(String(c.email)) : '',
    c.phone ? encryptDbField(String(c.phone)) : '',
    c.address ? encryptDbField(String(c.address)) : '',
    c.postalCode ? encryptDbField(String(c.postalCode)) : null,
    c.city ? encryptDbField(String(c.city)) : null,
    c.siret ? encryptDbField(String(c.siret)) : null,
    Number(c.loyaltyPoints || 0),
    c.internalNotes ? encryptDbField(String(c.internalNotes)) : null,
    c.rgpdConsentDate || new Date().toISOString(),
    isPg ? Boolean(c.anonymized) : c.anonymized ? 1 : 0,
    isPg ? Boolean(c.archived) : c.archived ? 1 : 0,
    c.createdAt || new Date().toISOString(),
    encryptDbField(JSON.stringify(extra)),
  ];
  if (isPg) {
    await db.query(
      `INSERT INTO "${p}clients"
       ("id_client", "civility", "firstname", "lastname", "company", "email", "phone", "address", "postal_code", "city", "siret", "loyalty_points", "internal_notes", "rgpd_consent_date", "is_anonymized", "archived", "created_at", "extra_json")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       ON CONFLICT ("id_client") DO UPDATE SET
         "civility" = EXCLUDED."civility", "firstname" = EXCLUDED."firstname", "lastname" = EXCLUDED."lastname",
         "company" = EXCLUDED."company", "email" = EXCLUDED."email", "phone" = EXCLUDED."phone",
         "address" = EXCLUDED."address", "postal_code" = EXCLUDED."postal_code", "city" = EXCLUDED."city",
         "siret" = EXCLUDED."siret", "loyalty_points" = EXCLUDED."loyalty_points", "internal_notes" = EXCLUDED."internal_notes",
         "is_anonymized" = EXCLUDED."is_anonymized", "archived" = EXCLUDED."archived", "extra_json" = EXCLUDED."extra_json"`,
      params
    );
  } else {
    await db.query(
      `INSERT INTO \`${p}clients\`
       (\`id_client\`, \`civility\`, \`firstname\`, \`lastname\`, \`company\`, \`email\`, \`phone\`, \`address\`, \`postal_code\`, \`city\`, \`siret\`, \`loyalty_points\`, \`internal_notes\`, \`rgpd_consent_date\`, \`is_anonymized\`, \`archived\`, \`created_at\`, \`extra_json\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         \`civility\` = VALUES(\`civility\`), \`firstname\` = VALUES(\`firstname\`), \`lastname\` = VALUES(\`lastname\`),
         \`company\` = VALUES(\`company\`), \`email\` = VALUES(\`email\`), \`phone\` = VALUES(\`phone\`),
         \`address\` = VALUES(\`address\`), \`postal_code\` = VALUES(\`postal_code\`), \`city\` = VALUES(\`city\`),
         \`siret\` = VALUES(\`siret\`), \`loyalty_points\` = VALUES(\`loyalty_points\`), \`internal_notes\` = VALUES(\`internal_notes\`),
         \`is_anonymized\` = VALUES(\`is_anonymized\`), \`archived\` = VALUES(\`archived\`), \`extra_json\` = VALUES(\`extra_json\`)`,
      params
    );
  }
}

export async function upsertInvoiceRecord(db: DbAdapter, prefix: string, invoice: any, ticket?: any) {
  if (!invoice?.id) return;
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const invNumber = String(invoice.invoiceNumber || invoice.id).slice(0, 64);
  const payloadJson = JSON.stringify(invoice);

  if (isPg) {
    await db.query(
      `INSERT INTO "${p}invoices" ("id_invoice", "invoice_number", "payload_json")
       VALUES ($1, $2, $3)
       ON CONFLICT ("id_invoice") DO UPDATE SET "invoice_number" = EXCLUDED."invoice_number", "payload_json" = EXCLUDED."payload_json"`,
      [invoice.id, invNumber, payloadJson]
    );
    if (ticket?.id) {
      await db.query(
        `UPDATE "${p}tickets" SET "invoice_id" = $1, "invoice_number" = $2, "status" = $3, "balance_due" = $4, "device_json" = COALESCE($5, "device_json"), "history_json" = $6, "updated_at" = $7 WHERE "id_ticket" = $8`,
        [
          invoice.id,
          invNumber,
          ticket.status || 'closed',
          Number(ticket.balanceDue ?? 0),
          ticket.device ? JSON.stringify(ticket.device) : null,
          JSON.stringify(ticket.history || []),
          ticket.updatedAt || new Date().toISOString(),
          ticket.id,
        ]
      );
    }
  } else {
    await db.query(
      `INSERT INTO \`${p}invoices\` (\`id_invoice\`, \`invoice_number\`, \`payload_json\`)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE \`invoice_number\` = VALUES(\`invoice_number\`), \`payload_json\` = VALUES(\`payload_json\`)`,
      [invoice.id, invNumber, payloadJson]
    );
    if (ticket?.id) {
      await db.query(
        `UPDATE \`${p}tickets\` SET \`invoice_id\` = ?, \`invoice_number\` = ?, \`status\` = ?, \`balance_due\` = ?, \`device_json\` = COALESCE(?, \`device_json\`), \`history_json\` = ?, \`updated_at\` = ? WHERE \`id_ticket\` = ?`,
        [
          invoice.id,
          invNumber,
          ticket.status || 'closed',
          Number(ticket.balanceDue ?? 0),
          ticket.device ? JSON.stringify(ticket.device) : null,
          JSON.stringify(ticket.history || []),
          ticket.updatedAt || new Date().toISOString(),
          ticket.id,
        ]
      );
    }
  }
}

export async function upsertTicketRecord(db: DbAdapter, prefix: string, t: any) {
  if (!t?.id) return;
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const ticketId = String(t.id).slice(0, 64);
  const code = String(t.code || ticketId).slice(0, 64);
  const params = [
    ticketId,
    code,
    String(t.clientId || '').slice(0, 64),
    encryptTicketClientJson(t.client || {}),
    String(t.status || 'received').slice(0, 32),
    String(t.urgency || 'standard').slice(0, 32),
    t.assignedTechnicianId ? String(t.assignedTechnicianId).slice(0, 64) : null,
    t.assignedTechnicianName ? String(t.assignedTechnicianName).slice(0, 128) : null,
    JSON.stringify(t.device || {}),
    String(t.reportedProblem || ''),
    JSON.stringify(t.symptoms || []),
    JSON.stringify(t.diagnosticNotes || []),
    JSON.stringify(t.allocatedParts || []),
    JSON.stringify(t.laborItems || []),
    Number(t.intakeFee || 0),
    Number(t.qualireparBonus || 0),
    Number(t.depositPaid || 0),
    Number(t.totalHT || 0),
    Number(t.totalTVA || 0),
    Number(t.totalTTC || 0),
    Number(t.balanceDue || 0),
    t.devis ? JSON.stringify(t.devis) : null,
    t.tiimeInvoice ? JSON.stringify(t.tiimeInvoice) : null,
    t.invoiceId ? String(t.invoiceId).slice(0, 64) : null,
    t.invoiceNumber ? String(t.invoiceNumber).slice(0, 64) : null,
    JSON.stringify(t.appliedAdjustments || []),
    JSON.stringify(t.history || []),
    t.originInterventionId ? String(t.originInterventionId).slice(0, 64) : null,
    t.originInterventionNumber ? String(t.originInterventionNumber).slice(0, 64) : null,
    hashTrackingToken(generateTrackingToken()),
    new Date().toISOString(),
    t.createdAt || new Date().toISOString(),
    t.updatedAt || new Date().toISOString(),
  ];
  if (isPg) {
    await db.query(
      `INSERT INTO "${p}tickets" ("id_ticket", "code", "id_client", "client_json", "status", "urgency", "assigned_technician_id", "assigned_technician_name", "device_json", "reported_problem", "symptoms_json", "diagnostic_notes_json", "allocated_parts_json", "labor_items_json", "intake_fee", "qualirepar_bonus", "deposit_paid", "total_ht", "total_tva", "total_ttc", "balance_due", "devis_json", "tiime_invoice_json", "invoice_id", "invoice_number", "applied_credits_json", "history_json", "origin_intervention_id", "origin_intervention_number", "tracking_token_hash", "tracking_token_created_at", "created_at", "updated_at")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33)
       ON CONFLICT ("id_ticket") DO UPDATE SET
         "code" = EXCLUDED."code", "id_client" = EXCLUDED."id_client", "client_json" = EXCLUDED."client_json",
         "status" = EXCLUDED."status", "urgency" = EXCLUDED."urgency", "assigned_technician_id" = EXCLUDED."assigned_technician_id",
         "assigned_technician_name" = EXCLUDED."assigned_technician_name", "device_json" = EXCLUDED."device_json",
         "reported_problem" = EXCLUDED."reported_problem", "symptoms_json" = EXCLUDED."symptoms_json",
         "diagnostic_notes_json" = EXCLUDED."diagnostic_notes_json", "allocated_parts_json" = EXCLUDED."allocated_parts_json",
         "labor_items_json" = EXCLUDED."labor_items_json", "intake_fee" = EXCLUDED."intake_fee",
         "qualirepar_bonus" = EXCLUDED."qualirepar_bonus", "deposit_paid" = EXCLUDED."deposit_paid",
         "total_ht" = EXCLUDED."total_ht", "total_tva" = EXCLUDED."total_tva", "total_ttc" = EXCLUDED."total_ttc",
         "balance_due" = EXCLUDED."balance_due", "devis_json" = EXCLUDED."devis_json", "tiime_invoice_json" = EXCLUDED."tiime_invoice_json",
         "invoice_id" = EXCLUDED."invoice_id", "invoice_number" = EXCLUDED."invoice_number",
         "applied_credits_json" = EXCLUDED."applied_credits_json", "history_json" = EXCLUDED."history_json",
         "origin_intervention_id" = EXCLUDED."origin_intervention_id", "origin_intervention_number" = EXCLUDED."origin_intervention_number",
         "updated_at" = EXCLUDED."updated_at"`,
      params
    );
  } else {
    await db.query(
      `INSERT INTO \`${p}tickets\` (\`id_ticket\`, \`code\`, \`id_client\`, \`client_json\`, \`status\`, \`urgency\`, \`assigned_technician_id\`, \`assigned_technician_name\`, \`device_json\`, \`reported_problem\`, \`symptoms_json\`, \`diagnostic_notes_json\`, \`allocated_parts_json\`, \`labor_items_json\`, \`intake_fee\`, \`qualirepar_bonus\`, \`deposit_paid\`, \`total_ht\`, \`total_tva\`, \`total_ttc\`, \`balance_due\`, \`devis_json\`, \`tiime_invoice_json\`, \`invoice_id\`, \`invoice_number\`, \`applied_credits_json\`, \`history_json\`, \`origin_intervention_id\`, \`origin_intervention_number\`, \`tracking_token_hash\`, \`tracking_token_created_at\`, \`created_at\`, \`updated_at\`)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         \`code\` = VALUES(\`code\`), \`id_client\` = VALUES(\`id_client\`), \`client_json\` = VALUES(\`client_json\`),
         \`status\` = VALUES(\`status\`), \`urgency\` = VALUES(\`urgency\`), \`assigned_technician_id\` = VALUES(\`assigned_technician_id\`),
         \`assigned_technician_name\` = VALUES(\`assigned_technician_name\`), \`device_json\` = VALUES(\`device_json\`),
         \`reported_problem\` = VALUES(\`reported_problem\`), \`symptoms_json\` = VALUES(\`symptoms_json\`),
         \`diagnostic_notes_json\` = VALUES(\`diagnostic_notes_json\`), \`allocated_parts_json\` = VALUES(\`allocated_parts_json\`),
         \`labor_items_json\` = VALUES(\`labor_items_json\`), \`intake_fee\` = VALUES(\`intake_fee\`),
         \`qualirepar_bonus\` = VALUES(\`qualirepar_bonus\`), \`deposit_paid\` = VALUES(\`deposit_paid\`),
         \`total_ht\` = VALUES(\`total_ht\`), \`total_tva\` = VALUES(\`total_tva\`), \`total_ttc\` = VALUES(\`total_ttc\`),
         \`balance_due\` = VALUES(\`balance_due\`), \`devis_json\` = VALUES(\`devis_json\`), \`tiime_invoice_json\` = VALUES(\`tiime_invoice_json\`),
         \`invoice_id\` = VALUES(\`invoice_id\`), \`invoice_number\` = VALUES(\`invoice_number\`),
         \`applied_credits_json\` = VALUES(\`applied_credits_json\`), \`history_json\` = VALUES(\`history_json\`),
         \`origin_intervention_id\` = VALUES(\`origin_intervention_id\`), \`origin_intervention_number\` = VALUES(\`origin_intervention_number\`),
         \`updated_at\` = VALUES(\`updated_at\`)`,
      params
    );
  }
}

export function canActorAccessTicket(actor: AuthenticatedActor | undefined, ticket: any): boolean {
  if (!actor || actor.role === 'admin' || actor.role === 'receptionist') return true;
  if (actor.role === 'technician') {
    const assignedId = ticket?.assignedTechnicianId;
    return !assignedId || assignedId === actor.sub;
  }
  return false;
}

/**
 * Returns client IDs whose tickets are ALL assigned to other technicians
 * (i.e. client has at least one ticket, and zero tickets unassigned or assigned to actor.sub).
 * Admin and receptionist always get an empty set (full shop access).
 */
export async function getTechnicianRestrictedClientIds(
  db: DbAdapter,
  prefix: string,
  actor: AuthenticatedActor | undefined
): Promise<Set<string>> {
  const restricted = new Set<string>();
  if (!actor || actor.role !== 'technician') return restricted;
  const p = validatePrefix(prefix);
  const tbl = qId(db.engine, `${p}tickets`);
  const idCol = qId(db.engine, 'id_client');
  const techCol = qId(db.engine, 'assigned_technician_id');
  const rows = await db.query(
    `SELECT ${idCol} AS cid, ${techCol} AS tid FROM ${tbl} WHERE ${idCol} IS NOT NULL AND ${idCol} <> ''`
  );
  const stats = new Map<string, { hasAccessible: boolean; hasOther: boolean }>();
  for (const r of rows) {
    const cid = String(r.cid || '').trim();
    if (!cid) continue;
    const tid = r.tid ? String(r.tid).trim() : '';
    const entry = stats.get(cid) || { hasAccessible: false, hasOther: false };
    if (!tid || tid === actor.sub) {
      entry.hasAccessible = true;
    } else {
      entry.hasOther = true;
    }
    stats.set(cid, entry);
  }
  for (const [cid, st] of stats.entries()) {
    if (st.hasOther && !st.hasAccessible) {
      restricted.add(cid);
    }
  }
  return restricted;
}

export async function canActorAccessClient(
  db: DbAdapter,
  prefix: string,
  actor: AuthenticatedActor | undefined,
  clientId: string
): Promise<boolean> {
  if (!actor || actor.role === 'admin' || actor.role === 'receptionist') return true;
  if (actor.role !== 'technician') return false;
  const cid = String(clientId || '').trim();
  if (!cid) return false;
  const p = validatePrefix(prefix);
  const tbl = qId(db.engine, `${p}tickets`);
  const rows = await db.query(
    `SELECT ${qId(db.engine, 'assigned_technician_id')} AS tid FROM ${tbl} WHERE ${qId(db.engine, 'id_client')} = ${ph(db.engine, 1)}`,
    [cid]
  );
  if (rows.length === 0) return true;
  return rows.some((r: any) => {
    const tid = r.tid ? String(r.tid).trim() : '';
    return !tid || tid === actor.sub;
  });
}

export function redactClientForActor(actor: AuthenticatedActor | undefined, client: any) {
  if (!client || !actor || actor.role === 'admin' || actor.role === 'receptionist') return client;
  const copy = { ...client };
  delete copy.internalNotes;
  delete copy.loyaltyHistory;
  delete copy.documents;
  return copy;
}

export function redactTicketForActor(actor: AuthenticatedActor | undefined, ticket: any) {
  if (!ticket || !actor || actor.role === 'admin' || actor.role === 'receptionist') return ticket;
  const copy = { ...ticket };
  if (copy.client) {
    copy.client = redactClientForActor(actor, copy.client);
  }
  return copy;
}

export function redactFullStateForActor(actor: AuthenticatedActor | undefined, state: any) {
  if (!actor || actor.role === 'admin') return state;
  const isTech = actor.role === 'technician';
  return {
    ...state,
    users: Array.isArray(state.users)
      ? state.users.map((u: any) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          title: u.title || '',
          phone: u.id === actor.sub ? u.phone || '' : '',
          hasPasskey: Boolean(u.hasPasskey),
          has2FA: Boolean(u.has2FA),
          createdAt: u.createdAt,
        }))
      : [],
    clients: Array.isArray(state.clients) ? state.clients.map((c: any) => redactClientForActor(actor, c)) : [],
    tickets: Array.isArray(state.tickets)
      ? state.tickets.filter((t: any) => canActorAccessTicket(actor, t)).map((t: any) => redactTicketForActor(actor, t))
      : [],
    tiimeConfig: state.tiimeConfig
      ? { ...state.tiimeConfig, apiKey: '', configured: Boolean(state.tiimeConfig.apiKey) }
      : null,
    auditLogs: isTech && Array.isArray(state.auditLogs)
      ? state.auditLogs.filter((a: any) => a?.entityType !== 'rgpd' || a?.userId === actor.sub)
      : state.auditLogs,
  };
}

const ALLOWED_CLIENT_DTO_FIELDS = [
  'id',
  'civility',
  'firstName',
  'lastName',
  'company',
  'email',
  'phone',
  'secondaryPhone',
  'address',
  'addressComplement',
  'postalCode',
  'city',
  'siret',
  'clientType',
  'loyaltyPoints',
  'loyaltyPointsAdjustment',
  'loyaltyHistory',
  'internalNotes',
  'customFields',
  'documents',
  'contacts',
  'rgpdConsentDate',
  'anonymized',
  'archived',
  'createdAt',
] as const;

export function validateClientDto(raw: any): { valid: boolean; sanitized?: Record<string, any>; message?: string } {
  const cleaned = pickAllowedFields<Record<string, any>>(stripPrototypePollution(raw), ALLOWED_CLIENT_DTO_FIELDS);
  const firstName = String(cleaned.firstName || '').trim().slice(0, 128);
  const lastName = String(cleaned.lastName || '').trim().slice(0, 128);
  if (!cleaned.id || !firstName || !lastName) {
    return { valid: false, message: 'Identifiant, prénom et nom client requis.' };
  }
  const email = String(cleaned.email || '').trim().slice(0, 191);
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) {
    return { valid: false, message: 'Format e-mail client invalide.' };
  }
  return {
    valid: true,
    sanitized: {
      ...cleaned,
      id: String(cleaned.id).slice(0, 64),
      civility: ['M.', 'Mme', 'Autre', 'Soc.'].includes(String(cleaned.civility)) ? String(cleaned.civility) : 'M.',
      firstName,
      lastName,
      email,
      phone: String(cleaned.phone || '').slice(0, 64),
      loyaltyPoints: Math.max(0, Number(cleaned.loyaltyPoints || 0)),
    },
  };
}

const ALLOWED_INVOICE_DTO_FIELDS = [
  'id',
  'invoiceNumber',
  'ticketId',
  'ticketCode',
  'clientId',
  'clientName',
  'client',
  'items',
  'lines',
  'subtotalHT',
  'totalHT',
  'totalTVA',
  'totalTTC',
  'depositPaid',
  'balanceDue',
  'qualireparBonus',
  'paymentMethod',
  'payments',
  'status',
  'issuedAt',
  'createdAt',
  'dueDate',
  'notes',
  'isPaid',
  'paidAt',
  'appliedAdjustments',
  'tiimeId',
  'tiimeSynced',
] as const;

export function validateInvoiceDto(raw: any): { valid: boolean; sanitized?: Record<string, any>; message?: string } {
  const cleaned = pickAllowedFields<Record<string, any>>(stripPrototypePollution(raw), ALLOWED_INVOICE_DTO_FIELDS);
  if (!cleaned.id || !String(cleaned.id).trim()) {
    return { valid: false, message: 'Identifiant de facture requis.' };
  }
  const totalTTC = Number(cleaned.totalTTC ?? 0);
  const totalHT = Number(cleaned.totalHT ?? 0);
  const totalTVA = Number(cleaned.totalTVA ?? 0);
  if (!Number.isFinite(totalTTC) || !Number.isFinite(totalHT) || !Number.isFinite(totalTVA) || totalTTC < 0 || totalHT < 0) {
    return { valid: false, message: 'Montants de facture invalides.' };
  }
  return {
    valid: true,
    sanitized: {
      ...cleaned,
      id: String(cleaned.id).slice(0, 64),
      invoiceNumber: String(cleaned.invoiceNumber || cleaned.id).slice(0, 64),
      totalHT,
      totalTVA,
      totalTTC,
    },
  };
}

export async function syncFullStateToDb(
  db: DbAdapter,
  prefix: string,
  rawState: any,
  actor?: AuthenticatedActor
) {
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const state = stripPrototypePollution(rawState || {});
  const isAdmin = Boolean(actor && actor.role === 'admin');
  const canDeleteSensitive = isAdmin && state.fullSnapshot === true;

  await db.beginTransaction();
  try {
    if (isAdmin) {
      if (state.shopInfo) {
        await upsertConfigEntry(db, p, 'SAV_SHOP_INFO_JSON', JSON.stringify(state.shopInfo));
        await upsertConfigEntry(db, p, 'SAV_SHOP_NAME', state.shopInfo.name || 'sav.app');
      }
      if (state.tiimeConfig) {
        const tiimePayload = {
          ...state.tiimeConfig,
          apiKey: state.tiimeConfig.apiKey ? encryptDbField(String(state.tiimeConfig.apiKey)) : '',
        };
        await upsertConfigEntry(db, p, 'SAV_TIIME_CONFIG_JSON', JSON.stringify(tiimePayload));
      }
      if (state.zReport) await upsertConfigEntry(db, p, 'SAV_Z_REPORT_JSON', JSON.stringify(state.zReport));
      if (Array.isArray(state.zReportsHistory)) {
        await upsertConfigEntry(db, p, 'SAV_Z_REPORTS_HISTORY_JSON', JSON.stringify(state.zReportsHistory));
      }
      if (Array.isArray(state.uninstalledModuleIds)) {
        await upsertConfigEntry(db, p, 'SAV_UNINSTALLED_MODULES_JSON', JSON.stringify(state.uninstalledModuleIds));
      }
      if (Array.isArray(state.hookLogs)) {
        await upsertConfigEntry(db, p, 'SAV_HOOK_LOGS_JSON', JSON.stringify(state.hookLogs.slice(0, 200)));
      }
      if (state.catalogs) await upsertConfigEntry(db, p, 'SAV_CATALOGS_JSON', JSON.stringify(state.catalogs));
    }

    if (Array.isArray(state.heldCarts)) {
      await upsertConfigEntry(db, p, 'SAV_POS_HELD_CARTS_JSON', JSON.stringify(state.heldCarts));
    }
    if (typeof state.lastClosingFloat === 'number') {
      await upsertConfigEntry(db, p, 'SAV_POS_LAST_CLOSING_FLOAT', String(state.lastClosingFloat));
    }

    // Strict RBAC: ONLY admin can create, elevate roles, or delete users via sync
    if (isAdmin && Array.isArray(state.users)) {
      for (const u of state.users) {
        if (!u?.id || !u?.email) continue;
        await upsertUserRecord(db, p, {
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          name: u.name || '',
          email: u.email,
          passwordHash: u.password ? await hashPassword(String(u.password)) : null,
          role: ['admin', 'technician', 'receptionist'].includes(u.role) ? u.role : 'technician',
          title: u.title || null,
          phone: u.phone || null,
          hasPasskey: Boolean(u.hasPasskey),
          has2FA: Boolean(u.has2FA),
          createdAt: u.createdAt || new Date().toISOString(),
        });
      }
      if (canDeleteSensitive) {
        await deleteMissingIds(db, `${p}users`, 'id_user', state.users.map((u: any) => u.id).filter(Boolean));
      }
    }

    if (Array.isArray(state.clients)) {
      for (const c of state.clients) {
        const checked = validateClientDto(c);
        if (checked.valid && checked.sanitized) {
          await upsertClientRecord(db, p, checked.sanitized);
        }
      }
      if (canDeleteSensitive) {
        await deleteMissingIds(db, `${p}clients`, 'id_client', state.clients.map((c: any) => c.id).filter(Boolean));
      }
    }

    if (Array.isArray(state.inventory)) {
      for (const i of state.inventory) {
        if (!i?.id) continue;
        const params = [
          i.id,
          i.sku || i.id,
          i.barcode || null,
          i.name || '',
          i.category || '',
          i.subCategory || null,
          i.brand || null,
          i.model || null,
          i.stockType === 'boutique' ? 'boutique' : 'atelier',
          Number(i.quantity || 0),
          Number(i.minThreshold || 0),
          Number(i.buyPriceHT || 0),
          Number(i.sellPriceHT || 0),
          Number(i.tvaRate || 20),
          Number(i.sellPriceTTC || 0),
          i.locationShelf || null,
          i.supplier || null,
          JSON.stringify(i.compatibility || []),
          i.warrantyMonths ?? null,
          i.warrantyTerms || null,
        ];
        if (isPg) {
          await db.query(
            `INSERT INTO "${p}inventory" ("id_item", "sku", "barcode", "name", "category", "sub_category", "brand", "model", "stock_type", "quantity", "min_threshold", "buy_price_ht", "sell_price_ht", "tva_rate", "sell_price_ttc", "shelf_location", "supplier", "compatibility_json", "warranty_months", "warranty_terms")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
             ON CONFLICT ("id_item") DO UPDATE SET
               "sku" = EXCLUDED."sku", "barcode" = EXCLUDED."barcode", "name" = EXCLUDED."name", "category" = EXCLUDED."category",
               "sub_category" = EXCLUDED."sub_category", "brand" = EXCLUDED."brand", "model" = EXCLUDED."model",
               "stock_type" = EXCLUDED."stock_type", "quantity" = EXCLUDED."quantity", "min_threshold" = EXCLUDED."min_threshold",
               "buy_price_ht" = EXCLUDED."buy_price_ht", "sell_price_ht" = EXCLUDED."sell_price_ht", "tva_rate" = EXCLUDED."tva_rate",
               "sell_price_ttc" = EXCLUDED."sell_price_ttc", "shelf_location" = EXCLUDED."shelf_location", "supplier" = EXCLUDED."supplier",
               "compatibility_json" = EXCLUDED."compatibility_json", "warranty_months" = EXCLUDED."warranty_months", "warranty_terms" = EXCLUDED."warranty_terms"`,
            params
          );
        } else {
          await db.query(
            `INSERT INTO \`${p}inventory\` (\`id_item\`, \`sku\`, \`barcode\`, \`name\`, \`category\`, \`sub_category\`, \`brand\`, \`model\`, \`stock_type\`, \`quantity\`, \`min_threshold\`, \`buy_price_ht\`, \`sell_price_ht\`, \`tva_rate\`, \`sell_price_ttc\`, \`shelf_location\`, \`supplier\`, \`compatibility_json\`, \`warranty_months\`, \`warranty_terms\`)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               \`sku\` = VALUES(\`sku\`), \`barcode\` = VALUES(\`barcode\`), \`name\` = VALUES(\`name\`), \`category\` = VALUES(\`category\`),
               \`sub_category\` = VALUES(\`sub_category\`), \`brand\` = VALUES(\`brand\`), \`model\` = VALUES(\`model\`),
               \`stock_type\` = VALUES(\`stock_type\`), \`quantity\` = VALUES(\`quantity\`), \`min_threshold\` = VALUES(\`min_threshold\`),
               \`buy_price_ht\` = VALUES(\`buy_price_ht\`), \`sell_price_ht\` = VALUES(\`sell_price_ht\`), \`tva_rate\` = VALUES(\`tva_rate\`),
               \`sell_price_ttc\` = VALUES(\`sell_price_ttc\`), \`shelf_location\` = VALUES(\`shelf_location\`), \`supplier\` = VALUES(\`supplier\`),
               \`compatibility_json\` = VALUES(\`compatibility_json\`), \`warranty_months\` = VALUES(\`warranty_months\`), \`warranty_terms\` = VALUES(\`warranty_terms\`)`,
            params
          );
        }
      }
      if (canDeleteSensitive) {
        await deleteMissingIds(db, `${p}inventory`, 'id_item', state.inventory.map((i: any) => i.id).filter(Boolean));
      }
    }

    if (Array.isArray(state.tickets)) {
      for (const t of state.tickets) {
        if (!t?.id) continue;
        // Row-level authorization check for non-admin/non-receptionist writers
        if (actor && !canActorAccessTicket(actor, t)) continue;
        await upsertTicketRecord(db, p, t);
      }
      // Tickets have no delete UI and must never be wiped by a stale or partial sync payload.
    }

    const syncPayloadTable = async (
      table: string,
      pkCol: string,
      items: any[] | undefined,
      extraCol?: { name: string; getter: (item: any) => any },
      allowDelete = canDeleteSensitive
    ) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item?.id) continue;
        if (isPg) {
          if (extraCol) {
            await db.query(
              `INSERT INTO "${p}${table}" ("${pkCol}", "${extraCol.name}", "payload_json") VALUES ($1, $2, $3)
               ON CONFLICT ("${pkCol}") DO UPDATE SET "${extraCol.name}" = EXCLUDED."${extraCol.name}", "payload_json" = EXCLUDED."payload_json"`,
              [item.id, extraCol.getter(item), JSON.stringify(item)]
            );
          } else {
            await db.query(
              `INSERT INTO "${p}${table}" ("${pkCol}", "payload_json") VALUES ($1, $2)
               ON CONFLICT ("${pkCol}") DO UPDATE SET "payload_json" = EXCLUDED."payload_json"`,
              [item.id, JSON.stringify(item)]
            );
          }
        } else {
          if (extraCol) {
            await db.query(
              `INSERT INTO \`${p}${table}\` (\`${pkCol}\`, \`${extraCol.name}\`, \`payload_json\`) VALUES (?, ?, ?)
               ON DUPLICATE KEY UPDATE \`${extraCol.name}\` = VALUES(\`${extraCol.name}\`), \`payload_json\` = VALUES(\`payload_json\`)`,
              [item.id, extraCol.getter(item), JSON.stringify(item)]
            );
          } else {
            await db.query(
              `INSERT INTO \`${p}${table}\` (\`${pkCol}\`, \`payload_json\`) VALUES (?, ?)
               ON DUPLICATE KEY UPDATE \`payload_json\` = VALUES(\`payload_json\`)`,
              [item.id, JSON.stringify(item)]
            );
          }
        }
      }
      if (allowDelete) {
        await deleteMissingIds(db, `${p}${table}`, pkCol, items.map((x) => x.id).filter(Boolean));
      }
    };

    if (isAdmin) {
      await syncPayloadTable('catalog_services', 'id_service', state.catalogServices);
      await syncPayloadTable('modules', 'id_module', state.modules);
    }
    // NF525 & integrity protection: documents/logs without delete UI must never be deleted during sync.
    await syncPayloadTable('invoices', 'id_invoice', state.invoices, { name: 'invoice_number', getter: (i) => i.invoiceNumber || i.id }, false);
    await syncPayloadTable('devis', 'id_devis', state.devisList, { name: 'devis_number', getter: (d) => d.devisNumber || d.id }, false);
    await syncPayloadTable('credit_notes', 'id_credit', state.creditNotes, { name: 'credit_number', getter: (c) => c.creditNumber || c.id }, false);
    await syncPayloadTable('vouchers', 'id_voucher', state.vouchers, { name: 'code', getter: (v) => v.code || v.id }, false);
    await syncPayloadTable('agenda_events', 'id_event', state.agendaEvents);
    await syncPayloadTable('interventions', 'id_intervention', state.interventions, {
      name: 'intervention_number',
      getter: (i) => i.interventionNumber || i.id,
    }, false);
    await syncPayloadTable('warranties', 'id_warranty', state.warranties, undefined, false);
    await syncPayloadTable('police_register', 'id_entry', state.policeRegister, {
      name: 'entry_number',
      getter: (e) => Number(e.entryNumber || 0),
    });
    if (isAdmin || actor?.role === 'receptionist') {
      await syncPayloadTable('expenses', 'id_expense', state.expenses);
    }
    await syncPayloadTable('stock_movements', 'id_movement', state.stockMovements, undefined, false);

    if (Array.isArray(state.posSalesHistory)) {
      for (const s of state.posSalesHistory) {
        if (!s?.id) continue;
        const saleParams = [
          String(s.id).slice(0, 64),
          String(s.saleNumber || s.id).slice(0, 64),
          String(s.timestamp || new Date().toISOString()).slice(0, 64),
          String(s.cashierName || '').slice(0, 128),
          JSON.stringify(s.items || []),
          Number(s.totalHT || 0),
          Number(s.totalTVA || 0),
          Number(s.totalTTC || 0),
          String(s.paymentMethod || 'card').slice(0, 32),
          JSON.stringify(s),
        ];
        if (isPg) {
          await db.query(
            `INSERT INTO "${p}pos_sales" ("id_sale", "sale_number", "timestamp", "cashier_name", "items_json", "total_ht", "total_tva", "total_ttc", "payment_method", "payload_json")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             ON CONFLICT ("id_sale") DO UPDATE SET
               "sale_number" = EXCLUDED."sale_number", "timestamp" = EXCLUDED."timestamp", "cashier_name" = EXCLUDED."cashier_name",
               "items_json" = EXCLUDED."items_json", "total_ht" = EXCLUDED."total_ht", "total_tva" = EXCLUDED."total_tva",
               "total_ttc" = EXCLUDED."total_ttc", "payment_method" = EXCLUDED."payment_method", "payload_json" = EXCLUDED."payload_json"`,
            saleParams
          );
        } else {
          await db.query(
            `INSERT INTO \`${p}pos_sales\` (\`id_sale\`, \`sale_number\`, \`timestamp\`, \`cashier_name\`, \`items_json\`, \`total_ht\`, \`total_tva\`, \`total_ttc\`, \`payment_method\`, \`payload_json\`)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               \`sale_number\` = VALUES(\`sale_number\`), \`timestamp\` = VALUES(\`timestamp\`), \`cashier_name\` = VALUES(\`cashier_name\`),
               \`items_json\` = VALUES(\`items_json\`), \`total_ht\` = VALUES(\`total_ht\`), \`total_tva\` = VALUES(\`total_tva\`),
               \`total_ttc\` = VALUES(\`total_ttc\`), \`payment_method\` = VALUES(\`payment_method\`), \`payload_json\` = VALUES(\`payload_json\`)`,
            saleParams
          );
        }
      }
      // NF525 compliance: POS sales history must never be deleted during sync.
    }

    if (Array.isArray(state.auditLogs)) {
      for (const a of state.auditLogs) {
        if (!a?.id) continue;
        const params = [
          a.id,
          a.timestamp || new Date().toISOString(),
          a.userId || '',
          a.userName || '',
          a.action || '',
          a.entityType || 'rgpd',
          a.entityId || '',
          a.details || '',
          a.integrityHash || '',
        ];
        if (isPg) {
          await db.query(
            `INSERT INTO "${p}audit_trail_nf525" ("id_log", "timestamp", "user_id", "user_name", "action", "entity_type", "entity_id", "details", "integrity_hash")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT ("id_log") DO NOTHING`,
            params
          );
        } else {
          await db.query(
            `INSERT IGNORE INTO \`${p}audit_trail_nf525\` (\`id_log\`, \`timestamp\`, \`user_id\`, \`user_name\`, \`action\`, \`entity_type\`, \`entity_id\`, \`details\`, \`integrity_hash\`)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            params
          );
        }
      }
    }

    await db.commit();
  } catch (err) {
    await db.rollback();
    throw err;
  }
}

export async function getDbTableCounts(db: DbAdapter, prefix: string): Promise<Record<string, number>> {
  const p = validatePrefix(prefix);
  const tablePkChecks = [
    'users',
    'auth_sessions',
    'auth_tokens',
    'api_keys',
    'clients',
    'tickets',
    'inventory',
    'catalog_services',
    'invoices',
    'devis',
    'credit_notes',
    'vouchers',
    'agenda_events',
    'interventions',
    'warranties',
    'police_register',
    'pos_sales',
    'expenses',
    'stock_movements',
    'audit_trail_nf525',
    'modules',
  ];
  const counts: Record<string, number> = {};
  for (const tbl of tablePkChecks) {
    try {
      const rows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}${tbl}`)}`);
      counts[tbl] = Number(rows[0]?.cnt || 0);
    } catch {
      counts[tbl] = 0;
    }
  }
  return counts;
}

async function resolveAuthenticatedActorFromDb(
  req: Request,
  db: DbAdapter,
  p: string
): Promise<AuthenticatedActor | null> {
  // 1. Scoped Machine-to-Machine API Key (X-API-Key)
  const rawApiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
  if (rawApiKey) {
    const keyHash = hashSecretToken(rawApiKey);
    try {
      const rows = await db.query(
        `SELECT k.id_key, k.id_user, k.role, k.scopes_json, k.expires_at, k.revoked_at, u.email, u.locked_until
         FROM ${qId(db.engine, `${p}api_keys`)} k
         JOIN ${qId(db.engine, `${p}users`)} u ON u.id_user = k.id_user
         WHERE k.key_hash = ${ph(db.engine, 1)} LIMIT 1`,
        [keyHash]
      );
      const row = rows[0];
      if (!row || row.revoked_at) return null;
      if (row.expires_at && Date.now() > Date.parse(String(row.expires_at))) return null;
      if (row.locked_until && Date.now() < Date.parse(String(row.locked_until))) return null;
      await db
        .query(
          `UPDATE ${qId(db.engine, `${p}api_keys`)} SET last_used_at = ${ph(db.engine, 1)} WHERE id_key = ${ph(db.engine, 2)}`,
          [new Date().toISOString(), row.id_key]
        )
        .catch(() => {});
      return {
        sub: String(row.id_user),
        email: String(row.email),
        role: String(row.role),
        authType: 'api_key',
        scopes: safeJsonParse<string[]>(row.scopes_json, []),
      };
    } catch {
      return null;
    }
  }

  // 2. Bearer JWT or HttpOnly Cookie (savapp_access)
  const token = extractAccessTokenFromRequest(req);
  if (!token) return null;
  const session = await verifyAuthToken(token);
  if (!session?.sub) return null;

  if (session.sid) {
    if (isSessionIdRevokedInMemory(session.sid)) return null;
    try {
      const sRows = await db.query(
        `SELECT revoked_at, expires_at FROM ${qId(db.engine, `${p}auth_sessions`)} WHERE id_session = ${ph(db.engine, 1)} LIMIT 1`,
        [session.sid]
      );
      const sRow = sRows[0];
      if (!sRow || sRow.revoked_at || (sRow.expires_at && Date.now() > Date.parse(String(sRow.expires_at)))) {
        return null;
      }
    } catch {
      // Allow legacy tables pre-migration if auth_sessions doesn't exist yet
    }
  }

  const uRows = await db.query(
    `SELECT id_user, email, role, locked_until FROM ${qId(db.engine, `${p}users`)} WHERE id_user = ${ph(db.engine, 1)} LIMIT 1`,
    [String(session.sub)]
  );
  const uRow = uRows[0];
  if (!uRow) return null;
  if (uRow.locked_until && Date.now() < Date.parse(String(uRow.locked_until))) return null;

  return {
    sub: String(uRow.id_user),
    email: String(uRow.email),
    role: String(uRow.role),
    sid: session.sid,
    authType: 'bearer_or_cookie',
    scopes: ['*'],
  };
}

export async function requireDbAuthIfUsersExist(req: Request, res: Response, next: NextFunction) {
  if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
    res.status(400).json({ success: false, code: 'NO_DB', message: 'Aucune base de données active connectée.' });
    return;
  }
  let db: DbAdapter | null = null;
  try {
    db = await openConnection(currentDbConfig);
    const p = validatePrefix(currentDbConfig.prefix);
    let userCount = 0;
    try {
      const rows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}users`)}`);
      userCount = Number(rows[0]?.cnt || 0);
    } catch {
      userCount = 0;
    }

    if (userCount > 0) {
      const actor = await resolveAuthenticatedActorFromDb(req, db, p);
      if (!actor) {
        logger.security('WARN', 'AUTH_REQUIRED_REJECTED', `Accès non authentifié refusé sur ${req.method} ${req.path}`, {
          ip: extractClientIp(req),
        });
        res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED',
          message: 'Authentification requise pour modifier la base de données.',
        });
        return;
      }
      (req as any).sessionUser = actor;
    }
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, message: publicErrorMessage(err, "Erreur de vérification d'accès.") });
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

function isPreInstallBootstrap(): boolean {
  return !hasInstallLockFile() && !currentDbConfig.host && !currentDbConfig.database;
}

export async function requireAuthIfDbUsersExistOptional(req: Request, res: Response, next: NextFunction) {
  if (!ensureEnvFileStillExists() || !currentDbConfig.connected) {
    if (isPreInstallBootstrap()) {
      next();
      return;
    }
    res.status(503).json({
      success: false,
      code: 'NO_DB',
      message: 'Base de données déconnectée : accès refusé par sécurité (fail-closed).',
    });
    return;
  }
  let db: DbAdapter | null = null;
  try {
    db = await openConnection(currentDbConfig);
    const p = validatePrefix(currentDbConfig.prefix);
    let userCount = 0;
    try {
      const rows = await db.query(`SELECT COUNT(*) as cnt FROM ${qId(db.engine, `${p}users`)}`);
      userCount = Number(rows[0]?.cnt || 0);
    } catch {
      userCount = 0;
    }
    if (userCount > 0) {
      const actor = await resolveAuthenticatedActorFromDb(req, db, p);
      if (!actor) {
        logger.security('WARN', 'AUTH_REQUIRED_REJECTED', `Accès protégé refusé sur ${req.method} ${req.path}`, {
          ip: extractClientIp(req),
        });
        res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED',
          message: 'Authentification requise pour effectuer cette opération.',
        });
        return;
      }
      (req as any).sessionUser = actor;
    }
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, message: publicErrorMessage(err, "Erreur de vérification d'accès.") });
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

export function requireScope(requiredScope: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const actor = (req as any).sessionUser as AuthenticatedActor | undefined;
    if (!actor || actor.authType !== 'api_key') {
      next();
      return;
    }
    const scopes = Array.isArray(actor.scopes) ? actor.scopes : [];
    if (scopes.includes('*') || scopes.includes(requiredScope)) {
      next();
      return;
    }
    recordRbacRejection();
    logger.security(
      'WARN',
      'SCOPE_FORBIDDEN',
      `Scope '${requiredScope}' refusé sur ${req.method} ${req.path}`,
      { actorId: actor.sub, actorRole: actor.role, ip: extractClientIp(req), status: 'blocked' }
    );
    res.status(403).json({
      success: false,
      code: 'INSUFFICIENT_API_SCOPE',
      message: `Clé API non autorisée pour le scope '${requiredScope}'.`,
    });
  };
}

export function requireRole(allowedRoles: Array<'admin' | 'technician' | 'receptionist'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const sessionUser = (req as any).sessionUser;
    if (!sessionUser) {
      if (!currentDbConfig.connected && isPreInstallBootstrap()) {
        next();
        return;
      }
      recordRbacRejection();
      logger.security(
        'WARN',
        'AUTHZ_NO_SESSION',
        `Accès refusé sans session sur ${req.method} ${req.path}`,
        { ip: extractClientIp(req), status: 'blocked' }
      );
      res.status(currentDbConfig.connected ? 401 : 503).json({
        success: false,
        code: currentDbConfig.connected ? 'AUTH_REQUIRED' : 'NO_DB',
        message: currentDbConfig.connected ? 'Session requise.' : 'Base de données déconnectée : accès refusé par sécurité.',
      });
      return;
    }
    if (!allowedRoles.includes(sessionUser.role)) {
      recordRbacRejection();
      logger.security(
        'SECURITY',
        'RBAC_FORBIDDEN',
        `Rôle '${sessionUser.role}' refusé sur ${req.method} ${req.path}`,
        { actorId: sessionUser.sub, actorRole: sessionUser.role, ip: extractClientIp(req) }
      );
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: `Droits insuffisants (${allowedRoles.join(', ')} requis).`,
      });
      return;
    }
    next();
  };
}

const DB_ENV_KEYS = new Set([
  'DATABASE_URL',
  'DIRECT_URL',
  'SUPABASE_DB_URL',
  'POSTGRES_URL',
  'DB_ENGINE',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'DB_PREFIX',
  'DB_SSL',
  'DB_SSL_REJECT_UNAUTHORIZED',
]);

function formatEnvLineValue(val: string): string {
  const sanitized = String(val ?? '').replace(/[\r\n\0]/g, '');
  const escaped = sanitized.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

export function persistDbConfigToEnvFile(cfg: ActiveDbConfig): void {
  try {
    const existingLines = fs.existsSync(ENV_FILE_PATH)
      ? fs.readFileSync(ENV_FILE_PATH, 'utf8').split(/\r?\n/)
      : [];

    const preservedLines = existingLines.filter((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return false;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) return false;
      const key = trimmed.slice(0, eqIdx).trim();
      return !DB_ENV_KEYS.has(key);
    });

    const dbLines = [
      '# Configuration Base de Données sav.app (gérée par l’assistant d’installation)',
      `DB_ENGINE=${formatEnvLineValue(cfg.engine)}`,
      `DB_HOST=${formatEnvLineValue(cfg.host)}`,
      `DB_PORT=${formatEnvLineValue(String(Number(cfg.port) || (cfg.engine === 'postgresql' ? 5432 : 3306)))}`,
      `DB_USER=${formatEnvLineValue(cfg.user)}`,
      `DB_PASSWORD=${formatEnvLineValue(cfg.password ?? '')}`,
      `DB_NAME=${formatEnvLineValue(cfg.database)}`,
      `DB_PREFIX=${formatEnvLineValue(validatePrefix(cfg.prefix))}`,
      `DB_SSL=${formatEnvLineValue(cfg.ssl ? 'true' : 'false')}`,
      `DB_SSL_REJECT_UNAUTHORIZED=${formatEnvLineValue(
        (cfg.sslRejectUnauthorized ?? (process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'))
          ? 'true'
          : 'false'
      )}`,
    ];

    const outputLines = preservedLines.length > 0 ? [...preservedLines, '', ...dbLines, ''] : [...dbLines, ''];
    writeProtectedFile(ENV_FILE_PATH, outputLines.join('\n'), 0o600);
    pendingInstallEnvCommit = false;

    const legacySettings = path.join(CONFIG_DIR, 'settings.inc.php');
    if (fs.existsSync(legacySettings)) {
      fs.unlinkSync(legacySettings);
    }
  } catch (err) {
    console.warn('[sav.app] Failed to write .env:', err);
  }
}

export function deleteEnvDbFile(): void {
  try {
    pendingInstallEnvCommit = false;
    if (fs.existsSync(ENV_FILE_PATH)) {
      fs.unlinkSync(ENV_FILE_PATH);
    }
    const legacySettings = path.join(CONFIG_DIR, 'settings.inc.php');
    if (fs.existsSync(legacySettings)) {
      fs.unlinkSync(legacySettings);
    }
    removeInstallLock();
  } catch (err) {
    console.warn('[sav.app] Failed to delete .env:', err);
  }
}

export function ensureEnvFileStillExists(): boolean {
  if (pendingInstallEnvCommit && currentDbConfig.connected) {
    return true;
  }
  if (!fs.existsSync(ENV_FILE_PATH)) {
    currentDbConfig = buildInitialEnvConfig();
    return false;
  }
  return true;
}

export async function autoConnectFromEnv() {
  if (!fs.existsSync(ENV_FILE_PATH)) {
    currentDbConfig = buildInitialEnvConfig();
    return;
  }

  try {
    const parsed = dotenv.parse(fs.readFileSync(ENV_FILE_PATH, 'utf8'));
    const candidates = [
      parsed.DIRECT_URL,
      parsed.DATABASE_URL,
      parsed.SUPABASE_DB_URL,
      parsed.POSTGRES_URL,
    ].filter((v): v is string => Boolean(v && v.trim()));
    const envUrl = candidates.find((u) => !u.includes('[YOUR-PASSWORD]')) || candidates[0] || '';
    const envSsl = parsed.DB_SSL === 'true' ? true : parsed.DB_SSL === 'false' ? false : undefined;
    const envSslRejectUnauthorized =
      parsed.DB_SSL_REJECT_UNAUTHORIZED === 'false'
        ? false
        : parsed.DB_SSL_REJECT_UNAUTHORIZED === 'true'
        ? true
        : undefined;

    const resolved = resolveDbParams({
      connectionString: envUrl || undefined,
      engine: parsed.DB_ENGINE || undefined,
      host: parsed.DB_HOST || '',
      port: parsed.DB_PORT ? parseInt(parsed.DB_PORT, 10) : undefined,
      user: parsed.DB_USER || '',
      password: parsed.DB_PASSWORD || '',
      database: parsed.DB_NAME || '',
      prefix: parsed.DB_PREFIX || 'sav_',
      ssl: envSsl,
      sslRejectUnauthorized: envSslRejectUnauthorized,
    });

    if (resolved.host && resolved.database && resolved.user) {
      currentDbConfig = resolved;
    } else {
      currentDbConfig = buildInitialEnvConfig();
      return;
    }
  } catch (err) {
    console.warn('[sav.app] Failed to read .env:', err);
    currentDbConfig = buildInitialEnvConfig();
    return;
  }

  if (currentDbConfig.host && currentDbConfig.database && currentDbConfig.user) {
    try {
      const res = await testDatabaseConnection(currentDbConfig);
      if (res.success) {
        currentDbConfig.connected = true;
        currentDbConfig.engine = res.engine as SqlDialect;
        currentDbConfig.version = res.version;
        currentDbConfig.lastConnectedAt = new Date().toISOString();
        if (res.hasUsers && !hasInstallLockFile()) {
          writeInstallLock({
            dbEngine: currentDbConfig.engine,
            dbHost: currentDbConfig.host,
            dbPort: currentDbConfig.port,
            dbName: currentDbConfig.database,
            dbPrefix: currentDbConfig.prefix,
            lockedBy: 'auto-verify',
          });
        }
        logger.sql(
          'INFO',
          'DB_AUTOCONNECT',
          `Auto-connected to ${res.engine} (${currentDbConfig.host}/${currentDbConfig.database}) via .env`
        );
      }
    } catch (err) {
      console.warn('[sav.app] Auto-connect test via .env failed:', err);
    }
  }
}

export interface ReencryptionStats {
  clientsUpdated: number;
  ticketsUpdated: number;
  usersUpdated: number;
  configUpdated: number;
  failedFields: number;
  currentKid: string;
}

let activeReencryptionPromise: Promise<ReencryptionStats> | null = null;

async function ensureClientsPiiColumnsAreText(db: DbAdapter, p: string): Promise<void> {
  const isPg = db.engine === 'postgresql';
  const alters = isPg
    ? [
        `ALTER TABLE "${p}clients" ALTER COLUMN "firstname" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "lastname" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "company" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "email" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "phone" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "address" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "postal_code" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "city" TYPE TEXT`,
        `ALTER TABLE "${p}clients" ALTER COLUMN "siret" TYPE TEXT`,
      ]
    : [
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`firstname\` TEXT NOT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`lastname\` TEXT NOT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`company\` TEXT DEFAULT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`email\` TEXT NOT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`phone\` TEXT NOT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`address\` TEXT DEFAULT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`postal_code\` TEXT DEFAULT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`city\` TEXT DEFAULT NULL`,
        `ALTER TABLE \`${p}clients\` MODIFY COLUMN \`siret\` TEXT DEFAULT NULL`,
      ];
  for (const sql of alters) {
    await safeAlterColumn(db, sql);
  }
}

/**
 * Decrypts every encrypted value using the current or previous DB KEK and
 * re-encrypts it with the active DB KEK. Also encrypts any plaintext client PII.
 */
export async function reencryptAllDatabaseSecrets(
  db: DbAdapter,
  prefix: string
): Promise<ReencryptionStats> {
  const p = validatePrefix(prefix);
  const isPg = db.engine === 'postgresql';
  const q = (tbl: string) => qId(db.engine, `${p}${tbl}`);
  const stats: ReencryptionStats = {
    clientsUpdated: 0,
    ticketsUpdated: 0,
    usersUpdated: 0,
    configUpdated: 0,
    failedFields: 0,
    currentKid: getCurrentDbKekKid(),
  };

  await ensureClientsPiiColumnsAreText(db, p);

  // 1. Clients: all personal fields
  try {
    const clientRows = await db.query(
      `SELECT ${qId(db.engine, 'id_client')}, ${qId(db.engine, 'firstname')}, ${qId(db.engine, 'lastname')}, ${qId(db.engine, 'company')}, ${qId(db.engine, 'email')}, ${qId(db.engine, 'phone')}, ${qId(db.engine, 'address')}, ${qId(db.engine, 'postal_code')}, ${qId(db.engine, 'city')}, ${qId(db.engine, 'siret')}, ${qId(db.engine, 'internal_notes')}, ${qId(db.engine, 'extra_json')} FROM ${q('clients')}`
    );
    const clientPiiCols: Array<{ key: string; nullable: boolean }> = [
      { key: 'firstname', nullable: false },
      { key: 'lastname', nullable: false },
      { key: 'company', nullable: true },
      { key: 'email', nullable: false },
      { key: 'phone', nullable: false },
      { key: 'address', nullable: false },
      { key: 'postal_code', nullable: true },
      { key: 'city', nullable: true },
      { key: 'siret', nullable: true },
      { key: 'internal_notes', nullable: true },
      { key: 'extra_json', nullable: true },
    ];
    for (const row of clientRows) {
      let rowChanged = false;
      const nextVals: any[] = [];
      for (const col of clientPiiCols) {
        const raw = row[col.key];
        if (raw === null || raw === undefined || String(raw) === '') {
          nextVals.push(col.nullable ? null : '');
          continue;
        }
        const res = reencryptDbField(String(raw), { encryptPlaintext: true });
        if (res.changed) rowChanged = true;
        if (res.failed) stats.failedFields++;
        nextVals.push(res.value);
      }
      if (rowChanged) {
        nextVals.push(row.id_client);
        if (isPg) {
          await db.query(
            `UPDATE "${p}clients" SET "firstname" = $1, "lastname" = $2, "company" = $3, "email" = $4, "phone" = $5, "address" = $6, "postal_code" = $7, "city" = $8, "siret" = $9, "internal_notes" = $10, "extra_json" = $11 WHERE "id_client" = $12`,
            nextVals
          );
        } else {
          await db.query(
            `UPDATE \`${p}clients\` SET \`firstname\` = ?, \`lastname\` = ?, \`company\` = ?, \`email\` = ?, \`phone\` = ?, \`address\` = ?, \`postal_code\` = ?, \`city\` = ?, \`siret\` = ?, \`internal_notes\` = ?, \`extra_json\` = ? WHERE \`id_client\` = ?`,
            nextVals
          );
        }
        stats.clientsUpdated++;
      }
    }
  } catch (err) {
    console.warn('[sav.app] Re-encryption skipped for clients:', err);
  }

  // 2. Tickets: client_json snapshot (all SENSITIVE_CLIENT_JSON_KEYS)
  try {
    const ticketRows = await db.query(
      `SELECT ${qId(db.engine, 'id_ticket')}, ${qId(db.engine, 'client_json')} FROM ${q('tickets')}`
    );
    for (const row of ticketRows) {
      if (!row.client_json) continue;
      const parsed = safeJsonParse<Record<string, any> | null>(row.client_json, null);
      if (!parsed || typeof parsed !== 'object') continue;
      let rowChanged = false;
      const clone: Record<string, any> = { ...parsed };
      for (const key of SENSITIVE_CLIENT_JSON_KEYS) {
        if (typeof clone[key] === 'string' && clone[key]) {
          const res = reencryptDbField(clone[key], { encryptPlaintext: true });
          if (res.changed) {
            clone[key] = res.value;
            rowChanged = true;
          }
          if (res.failed) stats.failedFields++;
        }
      }
      if (rowChanged) {
        const nextJson = JSON.stringify(clone);
        if (isPg) {
          await db.query(`UPDATE "${p}tickets" SET "client_json" = $1 WHERE "id_ticket" = $2`, [nextJson, row.id_ticket]);
        } else {
          await db.query(`UPDATE \`${p}tickets\` SET \`client_json\` = ? WHERE \`id_ticket\` = ?`, [nextJson, row.id_ticket]);
        }
        stats.ticketsUpdated++;
      }
    }
  } catch (err) {
    console.warn('[sav.app] Re-encryption skipped for tickets:', err);
  }

  // 3. Users: 2FA secrets & backup codes
  try {
    const userRows = await db.query(
      `SELECT ${qId(db.engine, 'id_user')}, ${qId(db.engine, 'totp_secret_enc')}, ${qId(db.engine, 'totp_backup_codes_json')} FROM ${q('users')}`
    );
    for (const row of userRows) {
      let rowChanged = false;
      let nextSecret = row.totp_secret_enc;
      let nextCodes = row.totp_backup_codes_json;
      if (row.totp_secret_enc) {
        const res = reencryptDbField(String(row.totp_secret_enc), { encryptPlaintext: false });
        if (res.changed) {
          nextSecret = res.value;
          rowChanged = true;
        }
        if (res.failed) stats.failedFields++;
      }
      if (row.totp_backup_codes_json) {
        const res = reencryptDbField(String(row.totp_backup_codes_json), { encryptPlaintext: false });
        if (res.changed) {
          nextCodes = res.value;
          rowChanged = true;
        }
        if (res.failed) stats.failedFields++;
      }
      if (rowChanged) {
        if (isPg) {
          await db.query(
            `UPDATE "${p}users" SET "totp_secret_enc" = $1, "totp_backup_codes_json" = $2 WHERE "id_user" = $3`,
            [nextSecret, nextCodes, row.id_user]
          );
        } else {
          await db.query(
            `UPDATE \`${p}users\` SET \`totp_secret_enc\` = ?, \`totp_backup_codes_json\` = ? WHERE \`id_user\` = ?`,
            [nextSecret, nextCodes, row.id_user]
          );
        }
        stats.usersUpdated++;
      }
    }
  } catch (err) {
    console.warn('[sav.app] Re-encryption skipped for users:', err);
  }

  // 4. Configuration: encrypted secrets & embedded encrypted API keys (e.g. SAV_TIIME_CONFIG_JSON)
  try {
    const configRows = await db.query(
      `SELECT ${qId(db.engine, 'name')}, ${qId(db.engine, 'value')} FROM ${q('configuration')}`
    );
    for (const row of configRows) {
      const rawVal = row.value === null || row.value === undefined ? '' : String(row.value);
      if (!rawVal) continue;
      let nextVal = rawVal;
      let rowChanged = false;
      if (isEncryptedDbValue(rawVal)) {
        const res = reencryptDbField(rawVal, { encryptPlaintext: false });
        if (res.changed) {
          nextVal = res.value;
          rowChanged = true;
        }
        if (res.failed) stats.failedFields++;
      } else if (row.name === 'SAV_TIIME_CONFIG_JSON' || row.name === 'SAV_TIIME_CONFIG') {
        const parsed = safeJsonParse<Record<string, any> | null>(rawVal, null);
        if (parsed && typeof parsed === 'object' && typeof parsed.apiKey === 'string' && parsed.apiKey) {
          const res = reencryptDbField(parsed.apiKey, { encryptPlaintext: true });
          if (res.changed) {
            parsed.apiKey = res.value;
            nextVal = JSON.stringify(parsed);
            rowChanged = true;
          }
          if (res.failed) stats.failedFields++;
        }
      }
      if (rowChanged) {
        if (isPg) {
          await db.query(`UPDATE "${p}configuration" SET "value" = $1 WHERE "name" = $2`, [nextVal, row.name]);
        } else {
          await db.query(`UPDATE \`${p}configuration\` SET \`value\` = ? WHERE \`name\` = ?`, [nextVal, row.name]);
        }
        stats.configUpdated++;
      }
    }
  } catch (err) {
    console.warn('[sav.app] Re-encryption skipped for configuration:', err);
  }

  const totalUpdated = stats.clientsUpdated + stats.ticketsUpdated + stats.usersUpdated + stats.configUpdated;
  if (totalUpdated > 0 || stats.failedFields > 0) {
    logger.security(
      stats.failedFields > 0 ? 'WARN' : 'SECURITY',
      'DB_REENCRYPTED',
      `Rechiffrement BDD (${stats.currentKid}) : ${stats.clientsUpdated} client(s), ${stats.ticketsUpdated} ticket(s), ${stats.usersUpdated} utilisateur(s), ${stats.configUpdated} config(s)` +
        (stats.failedFields > 0 ? ` (${stats.failedFields} champ(s) verrouillé(s) par une ancienne clé introuvable)` : ''),
      { status: stats.failedFields > 0 ? 'warn' : 'ok' }
    );
  }

  return stats;
}

export async function reencryptConnectedDatabase(): Promise<ReencryptionStats | null> {
  if (!currentDbConfig.connected) return null;
  if (activeReencryptionPromise) return activeReencryptionPromise;
  activeReencryptionPromise = (async () => {
    let db: DbAdapter | null = null;
    try {
      db = await openConnection(currentDbConfig);
      return await reencryptAllDatabaseSecrets(db, currentDbConfig.prefix);
    } catch (err) {
      console.warn('[sav.app] Connected DB re-encryption failed:', err);
      return null as any;
    } finally {
      if (db) {
        try {
          await db.end();
        } catch {
          // ignore
        }
      }
      activeReencryptionPromise = null;
    }
  })();
  return activeReencryptionPromise;
}
