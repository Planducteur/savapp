/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { CONFIG_DIR, ROOT_DIR } from '../config/constants';
import { readCoreVersionInfo } from '../config/version';
import { cacheManager } from './CacheManager';

export interface IntegrityFileItem {
  path: string;
  scope: 'core' | 'php' | 'module';
  status: 'ok' | 'modified' | 'missing' | 'new';
  expectedHash?: string;
  actualHash?: string;
  sizeBytes?: number;
}

export interface IntegrityReport {
  checkedAt: string;
  baselineExists: boolean;
  baselineUpdatedAt: string | null;
  status: 'healthy' | 'warning' | 'compromised';
  summary: {
    totalChecked: number;
    ok: number;
    modified: number;
    missing: number;
    newFiles: number;
  };
  files: IntegrityFileItem[];
}

const BASELINE_FILE = path.join(CONFIG_DIR, 'core-checksums.json');

function sha256File(absPath: string): { hash: string; sizeBytes: number } {
  const buf = fs.readFileSync(absPath);
  return {
    hash: crypto.createHash('sha256').update(buf).digest('hex'),
    sizeBytes: buf.length,
  };
}

function collectWatchedFiles(): Array<{ relPath: string; scope: 'core' | 'php' | 'module' }> {
  const watched: Array<{ relPath: string; scope: 'core' | 'php' | 'module' }> = [];

  const singleCoreFiles: Array<{ rel: string; scope: 'core' | 'php' }> = [
    { rel: 'server.ts', scope: 'core' },
    { rel: 'package.json', scope: 'core' },
    { rel: 'vite.config.ts', scope: 'core' },
    { rel: 'index.php', scope: 'php' },
    { rel: 'api/index.php', scope: 'php' },
    { rel: 'install/index.php', scope: 'php' },
    { rel: 'install/sql/schema.sql', scope: 'php' },
    { rel: 'public/savapp_api.php', scope: 'php' },
    { rel: 'classes/savappCore.php', scope: 'php' },
    { rel: 'src/App.tsx', scope: 'core' },
    { rel: 'src/services/api.ts', scope: 'core' },
    { rel: 'src/services/httpClient.ts', scope: 'core' },
  ];

  for (const item of singleCoreFiles) {
    if (fs.existsSync(path.join(ROOT_DIR, item.rel))) {
      watched.push({ relPath: item.rel, scope: item.scope });
    }
  }

  const walkDir = (subDir: string, scope: 'core' | 'php' | 'module', filterExt?: string[]) => {
    const abs = path.join(ROOT_DIR, subDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = `${subDir}/${entry.name}`;
      if (entry.isDirectory()) {
        walkDir(rel, scope, filterExt);
      } else if (entry.isFile()) {
        if (!filterExt || filterExt.some((ext) => entry.name.endsWith(ext))) {
          watched.push({ relPath: rel, scope });
        }
      }
    }
  };

  walkDir('server', 'core', ['.ts']);
  walkDir('modules', 'module', ['manifest.json', 'hooks.json']);

  const unique = new Map<string, { relPath: string; scope: 'core' | 'php' | 'module' }>();
  for (const w of watched) unique.set(w.relPath, w);
  return Array.from(unique.values()).sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export function buildAndSaveIntegrityBaseline(): { generatedAt: string; filesCount: number } {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
  const files = collectWatchedFiles();
  const checksums: Record<string, { hash: string; scope: 'core' | 'php' | 'module'; sizeBytes: number }> = {};
  for (const f of files) {
    const abs = path.join(ROOT_DIR, f.relPath);
    if (!fs.existsSync(abs)) continue;
    const { hash, sizeBytes } = sha256File(abs);
    checksums[f.relPath] = { hash, scope: f.scope, sizeBytes };
  }
  const generatedAt = new Date().toISOString();
  fs.writeFileSync(
    BASELINE_FILE,
    JSON.stringify({ version: readCoreVersionInfo().version, generatedAt, checksums }, null, 2),
    'utf8'
  );
  cacheManager.invalidateNamespace('integrity');
  return { generatedAt, filesCount: Object.keys(checksums).length };
}

export function runIntegrityCheck(forceRefresh = false): IntegrityReport {
  if (!forceRefresh) {
    const cached = cacheManager.get<IntegrityReport>('integrity', 'core_check');
    if (cached) return cached.payload;
  }

  if (!fs.existsSync(BASELINE_FILE)) {
    buildAndSaveIntegrityBaseline();
  }

  let baselineData: {
    generatedAt?: string;
    checksums?: Record<string, { hash: string; scope?: 'core' | 'php' | 'module'; sizeBytes?: number }>;
  } = {};

  try {
    baselineData = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  } catch {
    baselineData = {};
  }

  const expectedMap = baselineData.checksums || {};
  const currentFiles = collectWatchedFiles();
  const currentMap = new Map(currentFiles.map((f) => [f.relPath, f]));

  const items: IntegrityFileItem[] = [];
  let okCount = 0;
  let modifiedCount = 0;
  let missingCount = 0;
  let newCount = 0;

  for (const [relPath, expected] of Object.entries(expectedMap)) {
    const abs = path.join(ROOT_DIR, relPath);
    const scope = expected.scope || (relPath.startsWith('modules/') ? 'module' : relPath.endsWith('.php') ? 'php' : 'core');
    if (!fs.existsSync(abs)) {
      missingCount++;
      items.push({
        path: relPath,
        scope,
        status: 'missing',
        expectedHash: expected.hash,
      });
      continue;
    }
    const { hash, sizeBytes } = sha256File(abs);
    if (hash === expected.hash) {
      okCount++;
      items.push({
        path: relPath,
        scope,
        status: 'ok',
        expectedHash: expected.hash,
        actualHash: hash,
        sizeBytes,
      });
    } else {
      modifiedCount++;
      items.push({
        path: relPath,
        scope,
        status: 'modified',
        expectedHash: expected.hash,
        actualHash: hash,
        sizeBytes,
      });
    }
  }

  for (const [relPath, meta] of currentMap.entries()) {
    if (!expectedMap[relPath]) {
      const abs = path.join(ROOT_DIR, relPath);
      const { hash, sizeBytes } = sha256File(abs);
      newCount++;
      items.push({
        path: relPath,
        scope: meta.scope,
        status: 'new',
        actualHash: hash,
        sizeBytes,
      });
    }
  }

  // Sort deviations first so admins immediately spot modified/missing files
  const priority = { modified: 0, missing: 1, new: 2, ok: 3 };
  items.sort((a, b) => priority[a.status] - priority[b.status] || a.path.localeCompare(b.path));

  const status: IntegrityReport['status'] =
    missingCount > 0 || modifiedCount > 0 ? 'compromised' : newCount > 0 ? 'warning' : 'healthy';

  const report: IntegrityReport = {
    checkedAt: new Date().toISOString(),
    baselineExists: fs.existsSync(BASELINE_FILE),
    baselineUpdatedAt: baselineData.generatedAt || null,
    status,
    summary: {
      totalChecked: items.length,
      ok: okCount,
      modified: modifiedCount,
      missing: missingCount,
      newFiles: newCount,
    },
    files: items,
  };

  cacheManager.set('integrity', 'core_check', report, 60);
  return report;
}
