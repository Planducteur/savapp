/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { VAR_LOGS_DIR } from '../config/constants';

export type LogLevel = 'INFO' | 'WARN' | 'SECURITY' | 'ERROR';
export type LogChannel = 'app' | 'security' | 'sql';

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  channel: LogChannel;
  action: string;
  actorId?: string;
  actorRole?: string;
  ip?: string;
  status: string;
  details: string;
}

const MAX_LOG_BACKUPS = 3;
const MAX_LOG_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30-day retention

function ensureLogsDir() {
  if (!fs.existsSync(VAR_LOGS_DIR)) {
    fs.mkdirSync(VAR_LOGS_DIR, { recursive: true });
    try { fs.chmodSync(VAR_LOGS_DIR, 0o700); } catch { /* ignore */ }
  }
}

function getLogFilePath(channel: LogChannel): string {
  ensureLogsDir();
  return path.join(VAR_LOGS_DIR, `${channel}.log`);
}

// Set file permissions to 0600 after writing
function setLogFilePermissions(filePath: string) {
  try { fs.chmodSync(filePath, 0o600); } catch { /* ignore */ }
}

function pruneExpiredBackups(filePath: string) {
  const now = Date.now();
  for (let i = 1; i <= MAX_LOG_BACKUPS; i++) {
    const candidate = `${filePath}.${i}`;
    if (!fs.existsSync(candidate)) continue;
    try {
      const mtime = fs.statSync(candidate).mtimeMs;
      if (now - mtime > MAX_LOG_AGE_MS) {
        fs.unlinkSync(candidate);
      }
    } catch {
      // Non-fatal prune skip
    }
  }
}

function rotateIfNeeded(filePath: string) {
  // Daily rotation: keep one file per day for 30 days max.
  // If the file exists and is newer than 1 day, keep it (no rotation today).
  try {
    pruneExpiredBackups(filePath);
    if (!fs.existsSync(filePath)) return;
    const stats = fs.statSync(filePath);
    const oneDayMs = 24 * 60 * 60 * 1000;
    // If the file was modified less than a day ago, no rotation needed
    if (Date.now() - stats.mtimeMs < oneDayMs) {
      // Still enforce permissions on the existing file
      setLogFilePermissions(filePath);
      return;
    }
    // Rotate: move current to .1, shift backups
    const oldest = `${filePath}.${MAX_LOG_BACKUPS}`;
    if (fs.existsSync(oldest)) fs.unlinkSync(oldest);
    for (let i = MAX_LOG_BACKUPS - 1; i >= 1; i--) {
      const src = `${filePath}.${i}`;
      if (fs.existsSync(src)) fs.renameSync(src, `${filePath}.${i + 1}`);
    }
    fs.renameSync(filePath, `${filePath}.1`);
    // Enforce permissions on rotated file
    setLogFilePermissions(`${filePath}.1`);
  } catch {
    // Non-fatal rotation skip
  }
}

function maskSensitive(text: string): string {
  return String(text || '')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gi, '[CLÉ PRIVÉE MASQUÉE]')
    .replace(/\b(Bearer)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [MASQUÉ]')
    .replace(/(password|passwd|secret|token|authorization|api[-_]?key|set-cookie|cookie|x-csrf-token|x-install-token|x-tracking-token)["']?\s*[:=]\s*["']?[^"'\s,;&}]+/gi, '$1=[MASQUÉ]')
    .replace(/([#?&](?:reset_token|magic_token|token|t)=)[^&\s"'#]+/gi, '$1[MASQUÉ]')
    // Emails (PII) et clés API/tokens bruts (hex longs, JWT)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL MASQUÉ]')
    .replace(/\b[A-Za-z0-9\-._~+/]{64,}=*\b/g, '[CLÉ MASQUÉE]')
    .replace(/\b[0-9a-f]{64,}\b/g, '[HASH MASQUÉ]')
    .slice(0, 800);
}

class LoggerService {
  write(
    channel: LogChannel,
    level: LogLevel,
    action: string,
    details: string,
    meta?: { actorId?: string; actorRole?: string; ip?: string; status?: string }
  ): SystemLogEntry {
    const entry: SystemLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      channel,
      action: String(action || 'EVENT').slice(0, 80),
      actorId: meta?.actorId,
      actorRole: meta?.actorRole,
      ip: meta?.ip,
      status: meta?.status || (level === 'ERROR' || level === 'SECURITY' ? 'blocked' : 'ok'),
      details: maskSensitive(details),
    };

    try {
      const filePath = getLogFilePath(channel);
      rotateIfNeeded(filePath);
      fs.appendFileSync(filePath, JSON.stringify(entry) + '\n', 'utf8');
      // Enforce 0600 permissions on the log file after writing
      setLogFilePermissions(filePath);
    } catch {
      // Avoid crashing request handlers if filesystem is read-only
    }
    return entry;
  }

  info(action: string, details: string, meta?: { actorId?: string; actorRole?: string; ip?: string }) {
    return this.write('app', 'INFO', action, details, meta);
  }

  security(
    level: LogLevel,
    action: string,
    details: string,
    meta?: { actorId?: string; actorRole?: string; ip?: string; status?: string }
  ) {
    return this.write('security', level, action, details, meta);
  }

  sql(level: LogLevel, action: string, details: string, meta?: { actorId?: string; actorRole?: string; ip?: string }) {
    return this.write('sql', level, action, details, meta);
  }

  readLogs(opts: {
    channel?: LogChannel | 'all';
    level?: LogLevel | 'all';
    search?: string;
    page?: number;
    limit?: number;
  }) {
    ensureLogsDir();
    const channels: LogChannel[] =
      opts.channel && opts.channel !== 'all' ? [opts.channel] : ['security', 'app', 'sql'];

    let allEntries: SystemLogEntry[] = [];
    for (const ch of channels) {
      const filePath = getLogFilePath(ch);
      if (!fs.existsSync(filePath)) continue;
      try {
        const MAX_TAIL_BYTES = 512 * 1024;
        const size = fs.statSync(filePath).size;
        let raw = '';
        if (size > MAX_TAIL_BYTES) {
          const fd = fs.openSync(filePath, 'r');
          try {
            const buf = Buffer.alloc(MAX_TAIL_BYTES);
            fs.readSync(fd, buf, 0, MAX_TAIL_BYTES, size - MAX_TAIL_BYTES);
            raw = buf.toString('utf8');
            const firstNl = raw.indexOf('\n');
            if (firstNl >= 0) raw = raw.slice(firstNl + 1);
          } finally {
            fs.closeSync(fd);
          }
        } else {
          raw = fs.readFileSync(filePath, 'utf8');
        }
        const lines = raw.split('\n').filter(Boolean);
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line) as SystemLogEntry;
            if (parsed && parsed.timestamp) {
              allEntries.push(parsed);
            }
          } catch {
            // ignore malformed line
          }
        }
      } catch {
        // ignore read error
      }
    }

    allEntries.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

    // Mask sensitive fields before any filtering/return
    for (const e of allEntries) {
      e.details = maskSensitive(e.details || '');
      // Mask IP addresses and actor IDs — but keep raw for internal use;
      // we'll strip them in the response below.
      e.ip = maskSensitive(e.ip || '');
      e.actorId = maskSensitive(e.actorId || '');
      e.actorRole = maskSensitive(e.actorRole || '');
    }

    if (opts.level && opts.level !== 'all') {
      allEntries = allEntries.filter((e) => e.level === opts.level);
    }

    if (opts.search && opts.search.trim()) {
      const q = opts.search.trim().toLowerCase();
      allEntries = allEntries.filter(
        (e) =>
          e.action.toLowerCase().includes(q) ||
          e.details.toLowerCase().includes(q) ||
          (e.ip || '').toLowerCase().includes(q) ||
          (e.actorId || '').toLowerCase().includes(q)
      );
    }

    const total = allEntries.length;
    const limit = Math.min(100, Math.max(5, Number(opts.limit || 25)));
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(totalPages, Math.max(1, Number(opts.page || 1)));
    const offset = (page - 1) * limit;

    return {
      items: allEntries.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages,
      files: (['security', 'app', 'sql'] as LogChannel[]).map((ch) => {
        const p = getLogFilePath(ch);
        const exists = fs.existsSync(p);
        return {
          channel: ch,
          path: `/var/logs/${ch}.log`,
          sizeBytes: exists ? fs.statSync(p).size : 0,
        };
      }),
    };
  }

  clearChannel(channel: LogChannel | 'all') {
    ensureLogsDir();
    const channels: LogChannel[] = channel === 'all' ? ['security', 'app', 'sql'] : [channel];
    let cleared = 0;
    for (const ch of channels) {
      const p = getLogFilePath(ch);
      if (fs.existsSync(p)) {
        fs.writeFileSync(p, '', 'utf8');
        cleared++;
      }
      const rot = `${p}.1`;
      if (fs.existsSync(rot)) {
        fs.unlinkSync(rot);
      }
    }
    return cleared;
  }
}

export const logger = new LoggerService();
