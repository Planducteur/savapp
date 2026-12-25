/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { VAR_CACHE_DIR } from '../config/constants';

export type CacheEnv = 'prod' | 'dev';

export interface CacheEntryEnvelope<T = any> {
  key: string;
  namespace: string;
  createdAt: number;
  expiresAt: number;
  etag: string;
  payload: T;
}

const NO_DISK_NAMESPACES = new Set(['sql_status', 'sql_lists', 'tracking']);

class CacheManagerService {
  private memory = new Map<string, CacheEntryEnvelope>();
  private env: CacheEnv = process.env.NODE_ENV === 'production' ? 'prod' : 'dev';
  private defaultTtlSec = 120;
  private enabled = true;
  private hits = 0;
  private misses = 0;
  private lastClearedAt: string | null = null;
  private diskWritesSincePrune = new Map<string, number>();

  private getEnvDir(): string {
    const dir = path.join(VAR_CACHE_DIR, this.env);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  private getEntryPath(namespace: string, rawKey: string): { compositeKey: string; filePath: string; diskAllowed: boolean } {
    const cleanNs = namespace.replace(/[^a-zA-Z0-9_-]/g, '_');
    const hash = crypto.createHash('sha256').update(`${cleanNs}:${rawKey}`).digest('hex');
    const diskAllowed = !NO_DISK_NAMESPACES.has(cleanNs);
    const nsDir = path.join(this.getEnvDir(), cleanNs);
    if (diskAllowed && !fs.existsSync(nsDir)) {
      fs.mkdirSync(nsDir, { recursive: true });
    }
    return {
      compositeKey: `${cleanNs}:${hash}`,
      filePath: path.join(nsDir, `${hash}.json`),
      diskAllowed,
    };
  }

  get<T = any>(namespace: string, rawKey: string): CacheEntryEnvelope<T> | null {
    if (!this.enabled) return null;
    const { compositeKey, filePath, diskAllowed } = this.getEntryPath(namespace, rawKey);
    const now = Date.now();

    const memHit = this.memory.get(compositeKey);
    if (memHit) {
      if (memHit.expiresAt > now) {
        this.hits++;
        return memHit as CacheEntryEnvelope<T>;
      }
      this.memory.delete(compositeKey);
    }

    if (diskAllowed) {
      try {
        if (fs.existsSync(filePath)) {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CacheEntryEnvelope<T>;
          if (parsed && parsed.expiresAt > now) {
            this.memory.set(compositeKey, parsed);
            this.hits++;
            return parsed;
          }
          fs.unlinkSync(filePath);
        }
      } catch {
        // Corrupted cache entry ignored safely
      }
    }

    this.misses++;
    return null;
  }

  set<T = any>(namespace: string, rawKey: string, payload: T, ttlSec?: number): CacheEntryEnvelope<T> {
    const effectiveTtl = Math.max(5, ttlSec ?? this.defaultTtlSec);
    const serializedPayload = JSON.stringify(payload);
    const etag = `"savapp-${crypto.createHash('sha1').update(serializedPayload).digest('hex').slice(0, 16)}"`;
    const envelope: CacheEntryEnvelope<T> = {
      key: rawKey,
      namespace,
      createdAt: Date.now(),
      expiresAt: Date.now() + effectiveTtl * 1000,
      etag,
      payload,
    };

    if (!this.enabled) return envelope;

    const { compositeKey, filePath, diskAllowed } = this.getEntryPath(namespace, rawKey);
    this.memory.set(compositeKey, envelope);
    if (this.memory.size > 500) {
      const oldestKey = this.memory.keys().next().value;
      if (oldestKey) this.memory.delete(oldestKey);
    }

    if (diskAllowed) {
      const nsDir = path.dirname(filePath);
      const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
      const envelopeJson = `{"key":${JSON.stringify(rawKey)},"namespace":${JSON.stringify(namespace)},"createdAt":${envelope.createdAt},"expiresAt":${envelope.expiresAt},"etag":${JSON.stringify(etag)},"payload":${serializedPayload}}`;
      const writeCount = (this.diskWritesSincePrune.get(namespace) || 0) + 1;
      const shouldPrune = writeCount >= 50;
      this.diskWritesSincePrune.set(namespace, shouldPrune ? 0 : writeCount);

      void fs.promises
        .writeFile(tmpPath, envelopeJson, 'utf8')
        .then(() => fs.promises.rename(tmpPath, filePath))
        .then(async () => {
          if (!shouldPrune) return;
          const entries = (await fs.promises.readdir(nsDir)).filter((f) => f.endsWith('.json'));
          if (entries.length > 500) {
            const withMtime = await Promise.all(
              entries.map(async (f) => {
                const p = path.join(nsDir, f);
                const st = await fs.promises.stat(p);
                return { p, mtime: st.mtimeMs };
              })
            );
            withMtime.sort((a, b) => a.mtime - b.mtime);
            await Promise.all(
              withMtime.slice(0, withMtime.length - 500).map((old) => fs.promises.unlink(old.p).catch(() => {}))
            );
          }
        })
        .catch(() => {
          void fs.promises.unlink(tmpPath).catch(() => {});
        });
    }
    return envelope;
  }

  invalidateNamespace(namespace: string): number {
    const cleanNs = namespace.replace(/[^a-zA-Z0-9_-]/g, '_');
    let removed = 0;
    for (const k of Array.from(this.memory.keys())) {
      if (k.startsWith(`${cleanNs}:`)) {
        this.memory.delete(k);
        removed++;
      }
    }
    for (const envName of ['prod', 'dev'] as CacheEnv[]) {
      const nsDir = path.join(VAR_CACHE_DIR, envName, cleanNs);
      if (fs.existsSync(nsDir)) {
        try {
          const files = fs.readdirSync(nsDir);
          removed += files.length;
          fs.rmSync(nsDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
    }
    return removed;
  }

  clearAll(): { removedMemory: number; removedDiskFiles: number; clearedAt: string } {
    const removedMemory = this.memory.size;
    this.memory.clear();
    let removedDiskFiles = 0;

    if (fs.existsSync(VAR_CACHE_DIR)) {
      const countFilesRecursive = (dir: string): number => {
        let count = 0;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) count += countFilesRecursive(full);
          else if (entry.isFile() && entry.name.endsWith('.json')) count++;
        }
        return count;
      };
      removedDiskFiles = countFilesRecursive(VAR_CACHE_DIR);
      for (const envName of ['prod', 'dev'] as CacheEnv[]) {
        const envDir = path.join(VAR_CACHE_DIR, envName);
        if (fs.existsSync(envDir)) {
          fs.rmSync(envDir, { recursive: true, force: true });
        }
        fs.mkdirSync(envDir, { recursive: true });
      }
    }

    this.hits = 0;
    this.misses = 0;
    this.lastClearedAt = new Date().toISOString();
    return {
      removedMemory,
      removedDiskFiles,
      clearedAt: this.lastClearedAt,
    };
  }

  configure(opts: { enabled?: boolean; defaultTtlSec?: number; env?: CacheEnv }) {
    if (typeof opts.enabled === 'boolean') this.enabled = opts.enabled;
    if (typeof opts.defaultTtlSec === 'number' && opts.defaultTtlSec >= 5 && opts.defaultTtlSec <= 86400) {
      this.defaultTtlSec = Math.round(opts.defaultTtlSec);
    }
    if (opts.env === 'prod' || opts.env === 'dev') {
      this.env = opts.env;
    }
  }

  getStats() {
    let diskFiles = 0;
    let totalBytes = 0;
    const namespaces: Record<string, { files: number; bytes: number }> = {};

    const envDir = this.getEnvDir();
    if (fs.existsSync(envDir)) {
      for (const nsEntry of fs.readdirSync(envDir, { withFileTypes: true })) {
        if (!nsEntry.isDirectory()) continue;
        const nsPath = path.join(envDir, nsEntry.name);
        let nsFiles = 0;
        let nsBytes = 0;
        for (const f of fs.readdirSync(nsPath, { withFileTypes: true })) {
          if (f.isFile() && f.name.endsWith('.json')) {
            nsFiles++;
            nsBytes += fs.statSync(path.join(nsPath, f.name)).size;
          }
        }
        diskFiles += nsFiles;
        totalBytes += nsBytes;
        namespaces[nsEntry.name] = { files: nsFiles, bytes: nsBytes };
      }
    }

    const totalRequests = this.hits + this.misses;
    const hitRate = totalRequests > 0 ? Math.round((this.hits / totalRequests) * 100) : 0;

    return {
      enabled: this.enabled,
      env: this.env,
      cacheDir: `/var/cache/${this.env}`,
      defaultTtlSec: this.defaultTtlSec,
      memoryEntries: this.memory.size,
      diskFiles,
      totalBytes,
      hits: this.hits,
      misses: this.misses,
      hitRate,
      lastClearedAt: this.lastClearedAt,
      namespaces,
    };
  }
}

export const cacheManager = new CacheManagerService();
