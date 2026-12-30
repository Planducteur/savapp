/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import AdmZip from 'adm-zip';
import { Express, Request, Response } from 'express';
import {
  INSTALL_DIR,
  MODULES_DIR,
  ROOT_DIR,
  SAFE_TECH_NAME_REGEX,
  SAVAPP_SYNC_CONFIG_PATH,
  UNPACK_MODULES_DIR,
  UNPACK_PROJECT_DIR,
  validatePrefix,
  writeProtectedFile,
} from '../config/constants';
import { readCoreVersionInfo, writeCoreVersionInfo } from '../config/version';
import {
  currentDbConfig,
  DbAdapter,
  ensureAllTables,
  openConnection,
  requireAuthIfDbUsersExistOptional,
  requireRole,
} from '../classes/DatabaseManager';
import {
  copyDirContentsRecursive,
  parseModuleZipBuffer,
  readFilesystemModules,
  safeJsonParse,
  safeResolveUnder,
  sanitizeTechnicalName,
  sanitizeZipRelPath,
  validateZipSafety,
  verifyZipMagicBytes,
} from '../classes/ZipUtils';
import { cacheManager } from '../classes/CacheManager';
import { logger } from '../classes/Logger';
import {
  assertSafeOutboundUrl,
  decryptSecret,
  encryptSecret,
  extractClientIp,
  requireCsrfToken,
  stripPrototypePollution,
} from '../classes/SecurityGuard';

type ReleaseChannel = 'stable' | 'beta' | 'canary' | 'staging';
type TargetPlatform = 'universal' | 'win32' | 'darwin' | 'linux';

const DEFAULT_GITHUB_REPO = 'Planducteur/savapp-sync';
const DEFAULT_GITHUB_BRANCH = 'main';

interface StoredSyncRegistryConfig {
  registryUrl: string;
  githubRepo: string;
  apiKey: string;
  appId: string;
  channel: ReleaseChannel;
  platform: TargetPlatform;
  autoCheckOnBoot: boolean;
  lastCheckedAt: string | null;
  licenseKeys: Record<string, string>;
}

const VALID_CHANNELS = new Set<ReleaseChannel>(['stable', 'beta', 'canary', 'staging']);
const VALID_PLATFORMS = new Set<TargetPlatform>(['universal', 'win32', 'darwin', 'linux']);
const SAFE_MODULE_NAME_RE = /^[a-z0-9][a-z0-9_-]{1,63}$/i;
const SAFE_GITHUB_REPO_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

function getDefaultPlatform(): TargetPlatform {
  if (process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux') {
    return process.platform;
  }
  return 'universal';
}

function loadSyncConfig(): StoredSyncRegistryConfig {
  const envUrl = String(process.env.savapp_SYNC_REGISTRY_URL || '').trim().replace(/\/+$/, '');
  const envRepo = String(process.env.savapp_SYNC_GITHUB_REPO || DEFAULT_GITHUB_REPO).trim();
  const envApiKey = String(process.env.savapp_SYNC_API_KEY || '').trim();
  const envAppId = String(process.env.savapp_SYNC_APP_ID || 'savapp').trim() || 'savapp';
  const envChannelRaw = String(process.env.savapp_SYNC_CHANNEL || 'stable').trim() as ReleaseChannel;
  const envChannel: ReleaseChannel = VALID_CHANNELS.has(envChannelRaw) ? envChannelRaw : 'stable';

  const fallback: StoredSyncRegistryConfig = {
    registryUrl: envUrl,
    githubRepo: SAFE_GITHUB_REPO_RE.test(envRepo) ? envRepo : DEFAULT_GITHUB_REPO,
    apiKey: envApiKey,
    appId: envAppId,
    channel: envChannel,
    platform: 'universal',
    autoCheckOnBoot: true,
    lastCheckedAt: null,
    licenseKeys: {},
  };

  try {
    if (!fs.existsSync(SAVAPP_SYNC_CONFIG_PATH)) {
      return fallback;
    }
    const raw = fs.readFileSync(SAVAPP_SYNC_CONFIG_PATH, 'utf8');
    const envelope = JSON.parse(raw) as any;
    let parsed: Partial<StoredSyncRegistryConfig> = envelope;
    let needsMigration = true;
    if (envelope?.encrypted === true && typeof envelope.ciphertext === 'string') {
      const dec = decryptSecret(envelope.ciphertext);
      if (dec) {
        parsed = JSON.parse(dec) as Partial<StoredSyncRegistryConfig>;
        needsMigration = false;
      } else {
        return fallback;
      }
    }
    const loaded: StoredSyncRegistryConfig = {
      registryUrl: typeof parsed.registryUrl === 'string' ? parsed.registryUrl.trim().replace(/\/+$/, '') : fallback.registryUrl,
      githubRepo:
        typeof parsed.githubRepo === 'string' && SAFE_GITHUB_REPO_RE.test(parsed.githubRepo.trim())
          ? parsed.githubRepo.trim()
          : fallback.githubRepo,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : fallback.apiKey,
      appId: typeof parsed.appId === 'string' && parsed.appId.trim() ? parsed.appId.trim() : fallback.appId,
      channel: parsed.channel && VALID_CHANNELS.has(parsed.channel) ? parsed.channel : fallback.channel,
      platform: parsed.platform && VALID_PLATFORMS.has(parsed.platform) ? parsed.platform : fallback.platform,
      autoCheckOnBoot: parsed.autoCheckOnBoot !== undefined ? Boolean(parsed.autoCheckOnBoot) : true,
      lastCheckedAt: typeof parsed.lastCheckedAt === 'string' ? parsed.lastCheckedAt : null,
      licenseKeys:
        parsed.licenseKeys && typeof parsed.licenseKeys === 'object' && !Array.isArray(parsed.licenseKeys)
          ? { ...parsed.licenseKeys }
          : {},
    };
    if (needsMigration) {
      saveSyncConfig(loaded);
    }
    return loaded;
  } catch {
    return fallback;
  }
}

function saveSyncConfig(cfg: StoredSyncRegistryConfig): void {
  const envelope = {
    encrypted: true,
    version: 1,
    ciphertext: encryptSecret(JSON.stringify(cfg)),
    updatedAt: new Date().toISOString(),
  };
  writeProtectedFile(SAVAPP_SYNC_CONFIG_PATH, JSON.stringify(envelope, null, 2), 0o600);
}

function readLocalAppManifest(): { version: string; coreModules: string[]; raw: Record<string, any> } {
  const versionInfo = readCoreVersionInfo();
  const manifestPath = safeResolveUnder(INSTALL_DIR, 'savapp-manifest.json');
  const raw = fs.existsSync(manifestPath)
    ? safeJsonParse<Record<string, any>>(fs.readFileSync(manifestPath, 'utf8'), {})
    : {};
  return {
    version: versionInfo.version,
    coreModules: Array.isArray(raw.coreModules) ? raw.coreModules.map((m: any) => String(m)) : [],
    raw,
  };
}

function parseSemverParts(v: string): [number, number, number, string] | null {
  const cleaned = String(v || '').trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3]), match[4] || ''];
}

function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return String(a).localeCompare(String(b));
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  if (!pa[3] && pb[3]) return 1;
  if (pa[3] && !pb[3]) return -1;
  return pa[3].localeCompare(pb[3]);
}

function satisfiesSimpleSemverRange(version: string, range: string): boolean {
  const r = String(range || '*').trim();
  if (!r || r === '*' || r === 'latest') return true;
  if (r.startsWith('^')) {
    const min = r.slice(1).trim();
    const pv = parseSemverParts(version);
    const pm = parseSemverParts(min);
    if (!pv || !pm) return compareSemver(version, min) >= 0;
    return pv[0] === pm[0] && compareSemver(version, min) >= 0;
  }
  if (r.startsWith('~')) {
    const min = r.slice(1).trim();
    const pv = parseSemverParts(version);
    const pm = parseSemverParts(min);
    if (!pv || !pm) return compareSemver(version, min) >= 0;
    return pv[0] === pm[0] && pv[1] === pm[1] && compareSemver(version, min) >= 0;
  }
  if (r.startsWith('>=')) {
    return compareSemver(version, r.slice(2).trim()) >= 0;
  }
  return compareSemver(version, r) === 0;
}

function maskSecretPreview(secret: string): string {
  const s = String(secret || '').trim();
  if (!s) return '';
  if (s.length <= 8) return `${s.slice(0, 2)}••••`;
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

function extractRemoteErrorMessage(payload: any, fallback: string): string {
  if (!payload || typeof payload !== 'object') {
    return typeof payload === 'string' && payload.trim() ? payload.trim() : fallback;
  }
  const candidates = [payload.message, payload.error?.message, payload.error, payload.detail];
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim()) {
      return cand.trim();
    }
  }
  return fallback;
}

function buildRegistryHeaders(cfg: StoredSyncRegistryConfig, licenseKey?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'savapp-Enterprise-Sync/2.7',
  };
  if (cfg.apiKey) {
    headers['X-API-Key'] = cfg.apiKey;
    headers['Authorization'] = `Bearer ${cfg.apiKey}`;
  }
  if (licenseKey) {
    headers['X-License-Key'] = licenseKey;
  }
  return headers;
}

async function fetchRegistry(
  baseRegistryUrl: string,
  relPath: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<globalThis.Response> {
  const allowHttp = process.env.NODE_ENV !== 'production';
  const cleanBase = baseRegistryUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    throw new Error('URL du serveur savapp-sync non configurée.');
  }
  const targetUrl = /^https?:\/\//i.test(relPath) ? relPath : `${cleanBase}${relPath.startsWith('/') ? '' : '/'}${relPath}`;
  await assertSafeOutboundUrl(cleanBase, { allowHttp });
  const { url } = await assertSafeOutboundUrl(targetUrl, { allowHttp });

  const baseParsed = new URL(cleanBase);
  if (url.origin !== baseParsed.origin && /^https?:\/\//i.test(relPath)) {
    throw new Error(`Redirection vers un hôte tiers non autorisé (${url.origin}).`);
  }

  const { timeoutMs = 15000, ...rest } = init;
  return fetch(url.toString(), {
    ...rest,
    redirect: 'error',
    signal: rest.signal || AbortSignal.timeout(timeoutMs),
  });
}

async function safeGithubFetch(
  targetUrl: string,
  init: RequestInit & { timeoutMs?: number; allowRedirects?: number } = {}
): Promise<globalThis.Response> {
  const { timeoutMs = 15000, allowRedirects = 3, ...rest } = init;
  let currentUrl = targetUrl;
  for (let hop = 0; hop <= allowRedirects; hop++) {
    await assertSafeOutboundUrl(currentUrl, { allowHttp: false });
    const resp = await fetch(currentUrl, {
      ...rest,
      redirect: 'manual',
      headers: {
        'User-Agent': 'savapp-Enterprise-Sync/2.7',
        ...(rest.headers || {}),
      },
      signal: rest.signal || AbortSignal.timeout(timeoutMs),
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location || hop === allowRedirects) {
        return resp;
      }
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return resp;
  }
  throw new Error('Trop de redirections réseau.');
}

/**
 * Deterministic, zero-eval parser that extracts TS array literals (seededModulesSpec / releasesSpec)
 * from Planducteur/savapp-sync/server/store.ts cleanly into JSON.
 */
function extractBalancedBracketLiteral(source: string, markerRegex: RegExp): string | null {
  const m = markerRegex.exec(source);
  if (!m || m.index === undefined) return null;
  const eqIdx = source.indexOf('=', m.index + m[0].length - 1);
  if (eqIdx < 0) return null;
  const start = source.indexOf('[', eqIdx);
  if (start < 0) return null;

  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle || inDouble || inTemplate) {
      if (ch === '\\') {
        escaped = true;
      } else if (inSingle && ch === "'") {
        inSingle = false;
      } else if (inDouble && ch === '"') {
        inDouble = false;
      } else if (inTemplate && ch === '`') {
        inTemplate = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;
    else if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        return source.slice(start, i + 1);
      }
    }
  }
  return null;
}

function parseTsArrayLiteralSafely<T = any>(literal: string): T[] {
  const now = Date.now();
  let out = '';
  let i = 0;

  while (i < literal.length) {
    const ch = literal[i];
    const next = literal[i + 1];

    // Skip comments
    if (ch === '/' && next === '/') {
      while (i < literal.length && literal[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < literal.length && !(literal[i] === '*' && literal[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Single-quoted or template string -> JSON double-quoted string
    if (ch === "'" || ch === '`') {
      const quote = ch;
      i++;
      let strVal = '';
      while (i < literal.length) {
        const c = literal[i];
        if (c === '\\') {
          const esc = literal[i + 1] || '';
          if (esc === 'n') strVal += '\n';
          else if (esc === 'r') strVal += '\r';
          else if (esc === 't') strVal += '\t';
          else if (esc === "'" || esc === '"' || esc === '\\' || esc === '`') strVal += esc;
          else strVal += esc;
          i += 2;
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        strVal += c;
        i++;
      }
      out += JSON.stringify(strVal);
      continue;
    }

    // Double-quoted string -> preserve
    if (ch === '"') {
      let rawStr = '"';
      i++;
      while (i < literal.length) {
        const c = literal[i];
        rawStr += c;
        if (c === '\\') {
          rawStr += literal[i + 1] || '';
          i += 2;
          continue;
        }
        i++;
        if (c === '"') break;
      }
      out += rawStr;
      continue;
    }

    // Replace hoursAgo(N) helper calls with ISO timestamps
    if (literal.startsWith('hoursAgo(', i)) {
      const closeIdx = literal.indexOf(')', i + 9);
      if (closeIdx > 0) {
        const hoursNum = Number(literal.slice(i + 9, closeIdx).trim());
        const iso = new Date(now - (Number.isFinite(hoursNum) ? hoursNum : 0) * 3600_000).toISOString();
        out += JSON.stringify(iso);
        i = closeIdx + 1;
        continue;
      }
    }

    // Unquoted object key identifier followed by :
    if (/[A-Za-z_$]/.test(ch)) {
      let ident = '';
      let j = i;
      while (j < literal.length && /[A-Za-z0-9_$-]/.test(literal[j])) {
        ident += literal[j];
        j++;
      }
      let k = j;
      while (k < literal.length && /\s/.test(literal[k])) k++;
      if (literal[k] === ':') {
        out += JSON.stringify(ident);
        i = j;
        continue;
      }
      out += ident;
      i = j;
      continue;
    }

    out += ch;
    i++;
  }

  // Strip trailing commas before } or ]
  const jsonReady = out.replace(/,\s*([}\]])/g, '$1');
  const parsed = JSON.parse(jsonReady);
  return Array.isArray(parsed) ? parsed : [];
}

function buildModuleZipInMemory(params: {
  id?: string;
  name: string;
  displayName?: string;
  category?: string;
  author?: string;
  isCore?: boolean;
  hooks?: string[];
  config?: Record<string, unknown>;
  version: string;
  description: string;
  entryPoint?: string;
  dependencies?: Record<string, string>;
  minAppVersion?: string;
  extraFiles?: Record<string, Buffer>;
}): Buffer {
  const zip = new AdmZip();
  const techName = sanitizeTechnicalName(params.name);
  if (params.extraFiles && Object.keys(params.extraFiles).length > 0) {
    for (const [relPath, buf] of Object.entries(params.extraFiles)) {
      const cleanRel = relPath.replace(/^\/+/, '');
      if (cleanRel) {
        zip.addFile(cleanRel.startsWith(`${techName}/`) ? cleanRel : `${techName}/${cleanRel}`, buf);
      }
    }
    if (zip.getEntries().some((e) => e.entryName.endsWith('/manifest.json') || e.entryName === 'manifest.json')) {
      return zip.toBuffer();
    }
  }

  const hooksList = params.hooks && params.hooks.length > 0 ? params.hooks : ['actionTicketStatusChanged'];
  const manifest = {
    id: params.id || `mod_${techName.replace(/^savapp_/, '')}`,
    technicalName: techName,
    name: params.displayName || techName,
    version: params.version,
    description: params.description,
    author: params.author || 'sav.app Core Team',
    category: params.category || 'custom',
    enabled: true,
    isCore: Boolean(params.isCore),
    hooks: hooksList,
    config: params.config || {},
    dependencies: params.dependencies || {},
    minAppVersion: params.minAppVersion || '2.6.0',
  };

  const hooksJson: Record<string, { type: string; handler: string; message: string }> = {};
  for (const hookName of hooksList) {
    const pascal = hookName.charAt(0).toUpperCase() + hookName.slice(1);
    hooksJson[hookName] = {
      type: params.category || 'hook',
      handler: `hook${pascal}`,
      message: `Hook ${hookName} enregistré par ${techName}@${params.version}`,
    };
  }

  const entryFile = params.entryPoint || `${techName}.js`;
  const jsCode = `// Module sav.app ${techName} v${params.version}\nexport const moduleInfo = ${JSON.stringify(
    manifest,
    null,
    2
  )};\nexport function install(registerHook) {\n  return ${JSON.stringify(
    hooksList
  )}.every((h) => registerHook(h));\n}\n`;
  const readme = `# Module sav.app : ${manifest.name} (${params.version})\n\n${params.description}\n`;

  zip.addFile(`${techName}/manifest.json`, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
  zip.addFile(`${techName}/hooks.json`, Buffer.from(JSON.stringify(hooksJson, null, 2), 'utf8'));
  zip.addFile(`${techName}/${entryFile}`, Buffer.from(jsCode, 'utf8'));
  zip.addFile(`${techName}/README.md`, Buffer.from(readme, 'utf8'));
  return zip.toBuffer();
}

interface GithubSyncBundle {
  repo: string;
  discoveredLiveUrl: string | null;
  modules: any[];
  moduleSpecsByName: Record<string, any>;
  releases: any[];
  githubModuleTrees: Record<string, string[]>;
  fetchedAt: string;
}

async function fetchGithubRegistryBundle(repo: string): Promise<GithubSyncBundle> {
  const cacheKey = `gh_bundle_${repo}`;
  const cached = cacheManager.get<GithubSyncBundle>('sync_registry', cacheKey);
  if (cached) {
    return cached.payload;
  }

  // 1. Inspect repo metadata (auto-discover homepage URL if user deployed savapp-sync and set homepage!)
  let discoveredLiveUrl: string | null = null;
  let defaultBranch = DEFAULT_GITHUB_BRANCH;
  try {
    const repoRes = await safeGithubFetch(`https://api.github.com/repos/${repo}`, { timeoutMs: 8000 });
    if (repoRes.ok) {
      const repoJson = (await repoRes.json()) as any;
      if (repoJson?.default_branch) defaultBranch = String(repoJson.default_branch);
      const homepage = typeof repoJson?.homepage === 'string' ? repoJson.homepage.trim().replace(/\/+$/, '') : '';
      if (homepage && /^https:\/\//i.test(homepage)) {
        try {
          await assertSafeOutboundUrl(homepage, { allowHttp: false });
          const healthRes = await fetchRegistry(homepage, '/api/health', { timeoutMs: 4000 });
          if (healthRes.ok) discoveredLiveUrl = homepage;
        } catch {
          discoveredLiveUrl = null;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  const modules: any[] = [];
  const moduleSpecsByName: Record<string, any> = {};
  const releases: any[] = [];
  const githubModuleTrees: Record<string, string[]> = {};

  // 2. Check if server-data/registry.json or registry.json exists on GitHub
  let loadedFromJson = false;
  for (const regRel of ['server-data/registry.json', 'registry.json']) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(defaultBranch)}/${regRel}`;
      const res = await safeGithubFetch(rawUrl, { timeoutMs: 8000 });
      if (res.ok) {
        const regJson = (await res.json()) as any;
        if (Array.isArray(regJson?.modules)) {
          for (const m of regJson.modules) {
            modules.push(m);
            moduleSpecsByName[m.name] = m;
          }
        }
        if (Array.isArray(regJson?.releases)) {
          releases.push(...regJson.releases);
        }
        loadedFromJson = modules.length > 0 || releases.length > 0;
        if (loadedFromJson) break;
      }
    } catch {
      // ignore
    }
  }

  // 3. Parse seededModulesSpec & releasesSpec from server/store.ts on GitHub
  if (!loadedFromJson) {
    const storeUrl = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(defaultBranch)}/server/store.ts`;
    const storeRes = await safeGithubFetch(storeUrl, { timeoutMs: 12000 });
    if (storeRes.ok) {
      const storeCode = await storeRes.text();
      const modulesLiteral = extractBalancedBracketLiteral(storeCode, /const\s+seededModulesSpec\b/);
      if (modulesLiteral) {
        try {
          const specs = parseTsArrayLiteralSafely<any>(modulesLiteral);
          for (const spec of specs) {
            const versionsRaw = Array.isArray(spec.versions) ? [...spec.versions] : [];
            versionsRaw.sort((a, b) => compareSemver(String(b.version || '0.0.0'), String(a.version || '0.0.0')));
            const builtVersions = versionsRaw.map((v) => {
              const zipBuf = buildModuleZipInMemory({
                id: spec.id,
                name: spec.name,
                displayName: spec.displayName,
                category: spec.category,
                author: spec.author,
                isCore: spec.isCore,
                hooks: spec.hooks,
                config: spec.config,
                version: String(v.version || '1.0.0'),
                description: String(v.description || ''),
                entryPoint: `${spec.name}.js`,
                dependencies: v.dependencies || {},
                minAppVersion: v.minAppVersion || '2.6.0',
              });
              const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
              return {
                version: String(v.version || '1.0.0'),
                description: String(v.description || ''),
                entryPoint: `${spec.name}.js`,
                dependencies: v.dependencies || {},
                minAppVersion: v.minAppVersion || '2.6.0',
                fileName: `${spec.name}-${v.version}.zip`,
                sizeBytes: zipBuf.length,
                sha256,
                downloads: Number(v.downloads || 0),
                publishedAt: v.publishedAt || new Date().toISOString(),
                priceCents: v.priceCents ?? spec.priceCents,
                price: v.price ?? spec.price,
                isPaid: v.isPaid ?? spec.isPaid,
                currency: v.currency ?? spec.currency,
                checkoutUrl: v.checkoutUrl ?? spec.checkoutUrl,
              };
            });

            if (builtVersions.length > 0) {
              const totalDownloads = builtVersions.reduce((acc, item) => acc + item.downloads, 0);
              const modRecord = {
                id: spec.id,
                name: spec.name,
                displayName: spec.displayName || spec.name,
                category: spec.category || 'custom',
                author: spec.author || 'sav.app Core Team',
                isCore: Boolean(spec.isCore),
                hooks: spec.hooks || [],
                config: spec.config || {},
                latestVersion: builtVersions[0].version,
                versions: builtVersions,
                totalDownloads,
                updatedAt: builtVersions[0].publishedAt,
                priceCents: spec.priceCents,
                price: spec.price,
                isPaid: spec.isPaid,
                currency: spec.currency,
                checkoutUrl: spec.checkoutUrl,
              };
              modules.push(modRecord);
              moduleSpecsByName[spec.name] = modRecord;
            }
          }
        } catch {
          // fallback if parse fails
        }
      }

      const releasesLiteral = extractBalancedBracketLiteral(storeCode, /const\s+releasesSpec\b/);
      if (releasesLiteral) {
        try {
          const relSpecs = parseTsArrayLiteralSafely<any>(releasesLiteral);
          for (const rel of relSpecs) {
            releases.push({
              id: rel.id,
              appId: rel.appId || 'savapp',
              version: rel.version,
              channel: rel.channel || 'stable',
              platform: rel.platform || 'universal',
              mandatory: Boolean(rel.mandatory),
              yanked: false,
              releaseNotes: rel.releaseNotes || '',
              requiredModules: rel.requiredModules || {},
              fileName: `${rel.appId || 'savapp'}-${rel.version}-${rel.platform || 'universal'}.zip`,
              sizeBytes: 4096,
              sha256: '',
              downloads: Number(rel.downloads || 0),
              publishedAt: rel.publishedAt || new Date().toISOString(),
              downloadUrl: `github://${repo}/${defaultBranch}/${rel.id}`,
            });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // 4. Also check GitHub Releases & /modules/ directory in repo
  try {
    const ghRelRes = await safeGithubFetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, { timeoutMs: 8000 });
    if (ghRelRes.ok) {
      const ghReleases = (await ghRelRes.json()) as any[];
      if (Array.isArray(ghReleases)) {
        for (const r of ghReleases) {
          const tagVer = String(r.tag_name || '').replace(/^v/i, '').trim();
          if (!parseSemverParts(tagVer)) continue;
          const zipAsset = Array.isArray(r.assets)
            ? r.assets.find((a: any) => String(a.name || '').toLowerCase().endsWith('.zip'))
            : null;
          releases.push({
            id: `gh-${r.id}`,
            appId: 'savapp',
            version: tagVer,
            channel: r.prerelease ? 'beta' : 'stable',
            platform: 'universal',
            mandatory: false,
            yanked: Boolean(r.draft),
            releaseNotes: String(r.body || r.name || `Release ${r.tag_name}`).trim(),
            requiredModules: {},
            fileName: zipAsset?.name || `savapp-${tagVer}.zip`,
            sizeBytes: Number(zipAsset?.size || 0),
            sha256: '',
            downloads: Number(zipAsset?.download_count || 0),
            publishedAt: r.published_at || r.created_at || new Date().toISOString(),
            downloadUrl: zipAsset?.browser_download_url || r.zipball_url,
          });
        }
      }
    }
  } catch {
    // ignore
  }

  try {
    const treeRes = await safeGithubFetch(
      `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      { timeoutMs: 8000 }
    );
    if (treeRes.ok) {
      const treeJson = (await treeRes.json()) as any;
      const tree = Array.isArray(treeJson?.tree) ? treeJson.tree : [];
      for (const node of tree) {
        if (node?.type === 'blob' && typeof node?.path === 'string' && node.path.startsWith('modules/')) {
          const segs = node.path.slice('modules/'.length).split('/');
          if (segs.length >= 2) {
            const modDir = segs[0];
            if (!githubModuleTrees[modDir]) githubModuleTrees[modDir] = [];
            githubModuleTrees[modDir].push(node.path);
          }
        }
      }
      // Index any extra modules placed under /modules/<dir>/manifest.json in the GitHub repo
      for (const [modDir, paths] of Object.entries(githubModuleTrees)) {
        const manifestRel = paths.find((p) => p === `modules/${modDir}/manifest.json`);
        if (manifestRel && !moduleSpecsByName[modDir]) {
          try {
            const mRes = await safeGithubFetch(
              `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(defaultBranch)}/${manifestRel}`,
              { timeoutMs: 6000 }
            );
            if (mRes.ok) {
              const mJson = (await mRes.json()) as any;
              const ver = String(mJson.version || '1.0.0');
              const modRecord = {
                id: mJson.id || `mod_${modDir}`,
                name: mJson.technicalName || modDir,
                displayName: mJson.name || modDir,
                category: mJson.category || 'custom',
                author: mJson.author || 'sav.app Community',
                isCore: Boolean(mJson.isCore),
                hooks: Array.isArray(mJson.hooks) ? mJson.hooks : [],
                config: mJson.config || {},
                latestVersion: ver,
                versions: [
                  {
                    version: ver,
                    description: mJson.description || 'Module distribué via GitHub savapp-sync.',
                    entryPoint: `${modDir}.js`,
                    dependencies: mJson.dependencies || {},
                    minAppVersion: mJson.minAppVersion || '2.6.0',
                    fileName: `${modDir}-${ver}.zip`,
                    sizeBytes: 2048,
                    sha256: '',
                    downloads: 0,
                    publishedAt: new Date().toISOString(),
                  },
                ],
                totalDownloads: 0,
                updatedAt: new Date().toISOString(),
                priceCents: mJson.priceCents,
                price: mJson.price,
                isPaid: mJson.isPaid,
                currency: mJson.currency,
                checkoutUrl: mJson.checkoutUrl,
              };
              modules.push(modRecord);
              moduleSpecsByName[modRecord.name] = modRecord;
            }
          } catch {
            // ignore
          }
        }
      }
    }
  } catch {
    // ignore
  }

  const bundle: GithubSyncBundle = {
    repo,
    discoveredLiveUrl,
    modules,
    moduleSpecsByName,
    releases,
    githubModuleTrees,
    fetchedAt: new Date().toISOString(),
  };

  if (modules.length > 0 || releases.length > 0) {
    cacheManager.set('sync_registry', cacheKey, bundle, 180);
  }
  return bundle;
}

async function resolveActiveBackendSource(cfg: StoredSyncRegistryConfig): Promise<{
  mode: 'live' | 'github';
  liveUrl?: string;
  githubRepo: string;
  bundle?: GithubSyncBundle;
}> {
  if (cfg.registryUrl) {
    return { mode: 'live', liveUrl: cfg.registryUrl, githubRepo: cfg.githubRepo };
  }
  const bundle = await fetchGithubRegistryBundle(cfg.githubRepo || DEFAULT_GITHUB_REPO);
  if (bundle.discoveredLiveUrl) {
    return {
      mode: 'live',
      liveUrl: bundle.discoveredLiveUrl,
      githubRepo: cfg.githubRepo || DEFAULT_GITHUB_REPO,
      bundle,
    };
  }
  return {
    mode: 'github',
    githubRepo: cfg.githubRepo || DEFAULT_GITHUB_REPO,
    bundle,
  };
}

function normalizeRemoteModulePricing(mod: any, cfg: StoredSyncRegistryConfig) {
  const latestVerObj = Array.isArray(mod?.versions)
    ? mod.versions.find((v: any) => v.version === mod.latestVersion) || mod.versions[0]
    : null;

  const rawPriceCents =
    typeof mod?.priceCents === 'number'
      ? mod.priceCents
      : typeof latestVerObj?.priceCents === 'number'
      ? latestVerObj.priceCents
      : typeof mod?.price === 'number'
      ? Math.round(mod.price * 100)
      : typeof latestVerObj?.price === 'number'
      ? Math.round(latestVerObj.price * 100)
      : 0;

  const priceCents = Number.isFinite(rawPriceCents) && rawPriceCents > 0 ? Math.round(rawPriceCents) : 0;
  const isPaid = Boolean(mod?.isPaid || mod?.paid || mod?.requiresPayment || latestVerObj?.isPaid || priceCents > 0);
  const currency = String(mod?.currency || latestVerObj?.currency || 'EUR').toUpperCase();
  const hasStoredLicense = Boolean(cfg.licenseKeys?.[mod.name]);
  const licensed = !isPaid || Boolean(mod?.licensed || mod?.purchased || hasStoredLicense);
  const checkoutUrl =
    typeof mod?.checkoutUrl === 'string'
      ? mod.checkoutUrl
      : typeof mod?.paymentUrl === 'string'
      ? mod.paymentUrl
      : typeof latestVerObj?.checkoutUrl === 'string'
      ? latestVerObj.checkoutUrl
      : null;

  return { priceCents, isPaid, currency, licensed, checkoutUrl };
}

function resolveDependenciesLocally(
  modulesList: any[],
  requested: Record<string, string>,
  installed: Record<string, string>
) {
  const byName = new Map<string, any>(modulesList.map((m) => [String(m.name), m]));
  const visited = new Set<string>();
  const resolvedMap = new Map<string, any>();
  const unresolved: Array<{ name: string; range: string; reason: string }> = [];

  const visit = (name: string, range: string, requestedBy: string) => {
    const mod = byName.get(name);
    if (!mod) {
      unresolved.push({ name, range, reason: 'Module introuvable dans le catalogue.' });
      return;
    }
    const versions = Array.isArray(mod.versions) ? [...mod.versions] : [];
    versions.sort((a, b) => compareSemver(String(b.version), String(a.version)));
    const picked = versions.find((v) => satisfiesSimpleSemverRange(String(v.version), range)) || versions[0];
    if (!picked) {
      unresolved.push({ name, range, reason: 'Aucune version compatible.' });
      return;
    }

    if (!visited.has(name)) {
      visited.add(name);
      const deps = picked.dependencies && typeof picked.dependencies === 'object' ? picked.dependencies : {};
      for (const [depName, depRange] of Object.entries(deps)) {
        visit(depName, String(depRange || '*'), `${name}@${picked.version}`);
      }
    }

    const instVer = installed[name] || null;
    const action = !instVer
      ? 'download'
      : compareSemver(String(picked.version), instVer) > 0
      ? 'upgrade'
      : 'up_to_date';

    const prev = resolvedMap.get(name);
    resolvedMap.set(name, {
      name,
      version: picked.version,
      action,
      installedVersion: instVer,
      sha256: picked.sha256 || '',
      sizeBytes: Number(picked.sizeBytes || 0),
      entryPoint: picked.entryPoint || `${name}.js`,
      dependencies: picked.dependencies || {},
      downloadUrl: `github://savapp-sync/${name}/${picked.version}`,
      requestedBy: prev ? Array.from(new Set([...prev.requestedBy, requestedBy])) : [requestedBy],
    });
  };

  for (const [name, range] of Object.entries(requested)) {
    visit(name, range, 'app');
  }

  const resolved = Array.from(resolvedMap.values());
  const toDownload = resolved.filter((r) => r.action !== 'up_to_date');
  return {
    resolved,
    downloadCount: toDownload.length,
    totalDownloadBytes: toDownload.reduce((s, r) => s + (r.sizeBytes || 0), 0),
    unresolved,
    resolvedAt: new Date().toISOString(),
  };
}

function buildPublicConfig(cfg: StoredSyncRegistryConfig) {
  const manifest = readLocalAppManifest();
  return {
    registryUrl: cfg.registryUrl,
    githubRepo: cfg.githubRepo || DEFAULT_GITHUB_REPO,
    autoConnected: true,
    appId: cfg.appId,
    channel: cfg.channel,
    platform: cfg.platform,
    autoCheckOnBoot: cfg.autoCheckOnBoot,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyPreview: maskSecretPreview(cfg.apiKey),
    currentAppVersion: manifest.version,
    licensedModules: Object.keys(cfg.licenseKeys || {}),
    lastCheckedAt: cfg.lastCheckedAt,
  };
}

async function upsertModuleInSqlDb(moduleObj: any): Promise<void> {
  if (!currentDbConfig.connected) return;
  let db: DbAdapter | null = null;
  try {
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

async function installZipBufferAsModule(params: {
  zipBuffer: Buffer;
  expectedSha256?: string;
  cleanName: string;
  actorId?: string;
  ip?: string;
}): Promise<{
  ok: true;
  module: any;
  unpackDir: string;
  extractedFiles: string[];
  sha256: string;
  message: string;
} | {
  ok: false;
  status: number;
  message: string;
}> {
  const actualSha256 = crypto.createHash('sha256').update(params.zipBuffer).digest('hex');
  const expected = String(params.expectedSha256 || '').trim().toLowerCase();
  if (expected && actualSha256 !== expected) {
    return {
      ok: false,
      status: 422,
      message: `Contrôle d'intégrité SHA-256 échoué pour ${params.cleanName} (attendu ${expected.slice(0, 12)}…, reçu ${actualSha256.slice(0, 12)}…).`,
    };
  }

  let stagingJobDir: string | null = null;
  try {
    const { moduleObj, rootPrefix, fileEntries } = parseModuleZipBuffer(params.zipBuffer);
    fs.mkdirSync(UNPACK_MODULES_DIR, { recursive: true });
    fs.mkdirSync(MODULES_DIR, { recursive: true });

    const jobId = `sync_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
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

    const existingLocal = readFilesystemModules().find(
      (m) => m.technicalName === moduleObj.technicalName || m.id === moduleObj.id
    );
    const mergedModuleObj = {
      ...moduleObj,
      isCore: existingLocal?.isCore ?? moduleObj.isCore ?? false,
      enabled: existingLocal ? existingLocal.enabled : moduleObj.enabled,
      config: {
        ...(moduleObj.config || {}),
        ...(existingLocal?.config || {}),
      },
      source: 'zip' as const,
      installedFromSync: true,
      sha256: actualSha256,
    };

    const stagedManifestPath = safeResolveUnder(stagingJobDir, 'manifest.json');
    fs.writeFileSync(stagedManifestPath, JSON.stringify(mergedModuleObj, null, 2), 'utf8');
    if (!extractedFiles.includes('manifest.json')) extractedFiles.push('manifest.json');

    const targetModuleDir = safeResolveUnder(MODULES_DIR, mergedModuleObj.technicalName);
    copyDirContentsRecursive(stagingJobDir, targetModuleDir);

    await upsertModuleInSqlDb(mergedModuleObj);

    cacheManager.invalidateNamespace('modules');
    cacheManager.invalidateNamespace('architecture');
    cacheManager.invalidateNamespace('integrity');

    logger.info('SYNC_MODULE_INSTALLED', `Module ${mergedModuleObj.technicalName}@${mergedModuleObj.version} téléchargé et installé depuis savapp-sync`, {
      actorId: params.actorId,
      ip: params.ip,
    });

    const unpackDirRel = `/var/unpack/modules/${jobId}`;
    return {
      ok: true,
      module: mergedModuleObj,
      unpackDir: unpackDirRel,
      extractedFiles,
      sha256: actualSha256,
      message: `Module « ${mergedModuleObj.name} » v${mergedModuleObj.version} téléchargé (SHA-256 vérifié) et installé dans /modules/${mergedModuleObj.technicalName}/`,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 400,
      message: err?.message || 'Archive du module invalide ou rejetée.',
    };
  } finally {
    if (stagingJobDir && fs.existsSync(stagingJobDir)) {
      try {
        fs.rmSync(stagingJobDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}

async function downloadAndInstallModuleFromSource(params: {
  cfg: StoredSyncRegistryConfig;
  source: Awaited<ReturnType<typeof resolveActiveBackendSource>>;
  name: string;
  version?: string;
  explicitLicenseKey?: string;
  actorId?: string;
  ip?: string;
}): Promise<{
  ok: true;
  module: any;
  unpackDir: string;
  extractedFiles: string[];
  sha256: string;
  message: string;
} | {
  ok: false;
  status: number;
  paymentRequired?: boolean;
  checkoutUrl?: string | null;
  priceCents?: number;
  currency?: string;
  message: string;
}> {
  const { cfg, source, name, explicitLicenseKey } = params;
  const cleanName = name.trim().toLowerCase();
  if (!SAFE_MODULE_NAME_RE.test(cleanName)) {
    return { ok: false, status: 400, message: 'Nom technique de module invalide.' };
  }

  const licenseKey = explicitLicenseKey?.trim() || cfg.licenseKeys?.[cleanName] || '';

  if (source.mode === 'github') {
    const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
    const modMeta = bundle.moduleSpecsByName[cleanName];
    if (!modMeta) {
      return { ok: false, status: 404, message: `Module « ${cleanName} » introuvable dans ${source.githubRepo}.` };
    }
    const pricing = normalizeRemoteModulePricing(modMeta, cfg);
    if (pricing.isPaid && !pricing.licensed && !licenseKey) {
      return {
        ok: false,
        status: 402,
        paymentRequired: true,
        checkoutUrl: pricing.checkoutUrl,
        priceCents: pricing.priceCents,
        currency: pricing.currency,
        message: 'Ce module est payant. Veuillez finaliser le paiement ou saisir une clé de licence.',
      };
    }

    const targetVer =
      params.version && params.version.trim() && params.version.trim() !== 'latest'
        ? params.version.trim()
        : modMeta.latestVersion;
    const verMeta =
      (Array.isArray(modMeta.versions)
        ? modMeta.versions.find((v: any) => v.version === targetVer) || modMeta.versions[0]
        : null) || { version: targetVer, description: '' };

    // If /modules/<name>/ exists directly in GitHub repo, download real files; otherwise package from store spec
    const repoPaths = bundle.githubModuleTrees[cleanName];
    const extraFiles: Record<string, Buffer> = {};
    if (Array.isArray(repoPaths) && repoPaths.length > 0) {
      for (const rel of repoPaths.slice(0, 40)) {
        try {
          const fRes = await safeGithubFetch(
            `https://raw.githubusercontent.com/${source.githubRepo}/${DEFAULT_GITHUB_BRANCH}/${rel}`,
            { timeoutMs: 8000 }
          );
          if (fRes.ok) {
            const inner = rel.slice(`modules/${cleanName}/`.length);
            extraFiles[inner] = Buffer.from(await fRes.arrayBuffer());
          }
        } catch {
          // ignore individual file fetch error
        }
      }
    }

    const zipBuffer = buildModuleZipInMemory({
      id: modMeta.id,
      name: cleanName,
      displayName: modMeta.displayName,
      category: modMeta.category,
      author: modMeta.author,
      isCore: modMeta.isCore,
      hooks: modMeta.hooks,
      config: modMeta.config,
      version: String(verMeta.version || targetVer || '1.0.0'),
      description: String(verMeta.description || ''),
      entryPoint: verMeta.entryPoint || `${cleanName}.js`,
      dependencies: verMeta.dependencies || {},
      minAppVersion: verMeta.minAppVersion || '2.6.0',
      extraFiles: Object.keys(extraFiles).length > 0 ? extraFiles : undefined,
    });

    return installZipBufferAsModule({
      zipBuffer,
      cleanName,
      actorId: params.actorId,
      ip: params.ip,
    });
  }

  // Live savapp-sync server mode
  const liveUrl = source.liveUrl!;
  const headers = buildRegistryHeaders(cfg, licenseKey);

  let remoteModule: any = null;
  try {
    const metaRes = await fetchRegistry(liveUrl, `/api/modules/${encodeURIComponent(cleanName)}`, { headers });
    if (metaRes.ok) {
      const metaJson = (await metaRes.json()) as any;
      remoteModule = metaJson?.module || metaJson;
    } else if (metaRes.status === 404) {
      return { ok: false, status: 404, message: `Module « ${cleanName} » introuvable sur le serveur savapp-sync.` };
    }
  } catch (err: any) {
    return { ok: false, status: 502, message: err?.message || 'Impossible de contacter le serveur savapp-sync.' };
  }

  const targetVersion =
    params.version && params.version.trim() && params.version.trim() !== 'latest'
      ? params.version.trim()
      : remoteModule?.latestVersion || 'latest';

  const verMeta = Array.isArray(remoteModule?.versions)
    ? remoteModule.versions.find((v: any) => v.version === targetVersion) || remoteModule.versions[0]
    : null;

  const pricing = normalizeRemoteModulePricing(remoteModule || { name: cleanName }, cfg);

  const dlQuery = licenseKey ? `?licenseKey=${encodeURIComponent(licenseKey)}` : '';
  const dlPath = `/api/modules/${encodeURIComponent(cleanName)}/${encodeURIComponent(targetVersion)}/download${dlQuery}`;
  const dlRes = await fetchRegistry(liveUrl, dlPath, { headers, timeoutMs: 30000 });

  if (dlRes.status === 402 || dlRes.status === 403) {
    const errBody = await dlRes.json().catch(() => ({} as any));
    if (dlRes.status === 402 || errBody?.paymentRequired || errBody?.checkoutUrl || pricing.isPaid) {
      return {
        ok: false,
        status: 402,
        paymentRequired: true,
        checkoutUrl: errBody?.checkoutUrl || pricing.checkoutUrl || null,
        priceCents: typeof errBody?.priceCents === 'number' ? errBody.priceCents : pricing.priceCents,
        currency: errBody?.currency || pricing.currency,
        message: extractRemoteErrorMessage(errBody, 'Ce module est payant. Veuillez finaliser le paiement ou saisir une clé de licence.'),
      };
    }
    return { ok: false, status: dlRes.status, message: extractRemoteErrorMessage(errBody, 'Accès refusé par le serveur savapp-sync.') };
  }

  if (dlRes.status === 401) {
    return {
      ok: false,
      status: 401,
      message: 'Clé API client invalide ou manquante pour télécharger depuis savapp-sync (X-API-Key).',
    };
  }

  if (!dlRes.ok) {
    const errBody = await dlRes.json().catch(() => ({} as any));
    return {
      ok: false,
      status: dlRes.status,
      message: extractRemoteErrorMessage(errBody, `Échec téléchargement du module (${dlRes.status}).`),
    };
  }

  const zipBuffer = Buffer.from(await dlRes.arrayBuffer());
  const expectedSha256 = String(dlRes.headers.get('x-checksum-sha256') || verMeta?.sha256 || '').trim().toLowerCase();

  return installZipBufferAsModule({
    zipBuffer,
    expectedSha256,
    cleanName,
    actorId: params.actorId,
    ip: params.ip,
  });
}

export function registerSyncRegistryRoutes(app: Express) {
  // 1. Read saved savapp-sync configuration (auto-connected by default to Planducteur/savapp-sync)
  app.get(
    '/api/v1/sync-registry/config',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    async (_req: Request, res: Response) => {
      const cfg = loadSyncConfig();
      const source = await resolveActiveBackendSource(cfg).catch(() => ({
        mode: 'github' as const,
        githubRepo: cfg.githubRepo || DEFAULT_GITHUB_REPO,
      }));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        config: {
          ...buildPublicConfig(cfg),
          activeMode: source.mode,
          activeSourceLabel:
            source.mode === 'live' && 'liveUrl' in source && source.liveUrl
              ? source.liveUrl
              : `github.com/${source.githubRepo}`,
        },
      });
    }
  );

  // 2. Save optional custom savapp-sync override configuration
  app.put(
    '/api/v1/sync-registry/config',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      try {
        const body = stripPrototypePollution(req.body || {});
        const current = loadSyncConfig();

        const nextUrl =
          typeof body.registryUrl === 'string'
            ? body.registryUrl.trim().replace(/\/+$/, '')
            : current.registryUrl;

        if (nextUrl) {
          await assertSafeOutboundUrl(nextUrl, { allowHttp: process.env.NODE_ENV !== 'production' });
        }

        let nextApiKey = current.apiKey;
        if (body.clearApiKey === true) {
          nextApiKey = '';
        } else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
          nextApiKey = body.apiKey.trim();
        }

        const nextAppId =
          typeof body.appId === 'string' && SAFE_MODULE_NAME_RE.test(body.appId.trim())
            ? body.appId.trim().toLowerCase()
            : current.appId;

        const nextChannel: ReleaseChannel =
          typeof body.channel === 'string' && VALID_CHANNELS.has(body.channel as ReleaseChannel)
            ? (body.channel as ReleaseChannel)
            : current.channel;

        const nextPlatform: TargetPlatform =
          typeof body.platform === 'string' && VALID_PLATFORMS.has(body.platform as TargetPlatform)
            ? (body.platform as TargetPlatform)
            : current.platform;

        const updated: StoredSyncRegistryConfig = {
          ...current,
          registryUrl: nextUrl,
          apiKey: nextApiKey,
          appId: nextAppId,
          channel: nextChannel,
          platform: nextPlatform,
          autoCheckOnBoot:
            typeof body.autoCheckOnBoot === 'boolean' ? body.autoCheckOnBoot : current.autoCheckOnBoot,
        };

        saveSyncConfig(updated);
        cacheManager.invalidateNamespace('sync_registry');
        logger.info('SYNC_REGISTRY_CONFIG_UPDATED', `Configuration savapp-sync enregistrée (${updated.registryUrl || updated.githubRepo}, canal=${updated.channel})`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        res.json({
          success: true,
          config: buildPublicConfig(updated),
          message: 'Configuration savapp-sync enregistrée.',
        });
      } catch (err: any) {
        res.status(400).json({
          success: false,
          message: err?.message || 'Configuration savapp-sync invalide.',
        });
      }
    }
  );

  // 3. Test live connection (automatic GitHub repo or custom server URL)
  app.post(
    '/api/v1/sync-registry/test',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      const started = Date.now();
      try {
        const body = stripPrototypePollution(req.body || {});
        const saved = loadSyncConfig();
        const targetUrl =
          typeof body.registryUrl === 'string' ? body.registryUrl.trim().replace(/\/+$/, '') : saved.registryUrl;

        if (!targetUrl) {
          const bundle = await fetchGithubRegistryBundle(saved.githubRepo || DEFAULT_GITHUB_REPO);
          const latencyMs = Date.now() - started;
          res.json({
            success: true,
            latencyMs,
            service: `github.com/${bundle.repo}`,
            message: `Connexion automatique active avec ${bundle.repo} (${bundle.modules.length} modules, ${latencyMs} ms).`,
          });
          return;
        }

        const testApiKey =
          typeof body.apiKey === 'string' && body.apiKey.trim() ? body.apiKey.trim() : saved.apiKey;
        const tempCfg: StoredSyncRegistryConfig = {
          ...saved,
          registryUrl: targetUrl,
          apiKey: testApiKey,
        };
        const headers = buildRegistryHeaders(tempCfg);
        const healthRes = await fetchRegistry(targetUrl, '/api/health', { headers, timeoutMs: 8000 });
        if (!healthRes.ok) {
          res.status(502).json({
            success: false,
            message: `Le serveur a répondu avec le statut HTTP ${healthRes.status}.`,
          });
          return;
        }
        const healthData = await healthRes.json().catch(() => ({} as any));

        const manifest = readLocalAppManifest();
        const appId = typeof body.appId === 'string' && body.appId.trim() ? body.appId.trim() : saved.appId;
        const channel = typeof body.channel === 'string' && VALID_CHANNELS.has(body.channel) ? body.channel : saved.channel;
        const checkRes = await fetchRegistry(
          targetUrl,
          `/api/updates/check?appId=${encodeURIComponent(appId)}&currentVersion=${encodeURIComponent(manifest.version)}&channel=${encodeURIComponent(channel)}&platform=${encodeURIComponent(saved.platform)}`,
          { headers, timeoutMs: 8000 }
        );

        const latencyMs = Date.now() - started;
        if (checkRes.status === 401) {
          res.status(401).json({
            success: false,
            latencyMs,
            message: 'Serveur joignable, mais la clé API client (X-API-Key) est requise ou invalide.',
          });
          return;
        }

        res.json({
          success: true,
          latencyMs,
          service: healthData?.service || 'savapp-sync',
          status: healthData?.status || 'ok',
          message: `Connexion établie avec savapp-sync (${latencyMs} ms).`,
        });
      } catch (err: any) {
        res.status(502).json({
          success: false,
          latencyMs: Date.now() - started,
          message: err?.message || 'Impossible de joindre le serveur savapp-sync.',
        });
      }
    }
  );

  // 4. Search & browse module catalog (connects automatically to savapp-sync!)
  app.get(
    '/api/v1/sync-registry/catalog',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    async (req: Request, res: Response) => {
      try {
        const cfg = loadSyncConfig();
        const source = await resolveActiveBackendSource(cfg);
        const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
        const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

        let remoteModules: any[] = [];
        if (source.mode === 'live' && source.liveUrl) {
          const qs = new URLSearchParams();
          if (q) qs.set('q', q);
          if (category && category !== 'Tous') qs.set('category', category);
          const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
          const headers = buildRegistryHeaders(cfg);
          const resp = await fetchRegistry(source.liveUrl, `/api/modules${querySuffix}`, { headers, timeoutMs: 12000 });
          if (!resp.ok) {
            const errJson = await resp.json().catch(() => ({} as any));
            res.status(resp.status === 401 ? 401 : 502).json({
              success: false,
              message: extractRemoteErrorMessage(errJson, `Erreur du catalogue distant (${resp.status}).`),
            });
            return;
          }
          const data = (await resp.json()) as { modules?: any[] };
          remoteModules = Array.isArray(data?.modules) ? data.modules : [];
        } else {
          const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
          remoteModules = bundle.modules.filter((m) => {
            if (category && category !== 'Tous' && m.category !== category) return false;
            if (q) {
              const hay = `${m.name} ${m.displayName} ${m.category} ${m.author} ${m.versions?.[0]?.description || ''}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });
        }

        const localModules = readFilesystemModules();
        const localByTech = new Map<string, any>();
        for (const m of localModules) {
          if (m.technicalName) localByTech.set(String(m.technicalName).toLowerCase(), m);
          if (m.id) localByTech.set(String(m.id).toLowerCase(), m);
        }

        const enriched = remoteModules.map((mod) => {
          const localMatch = localByTech.get(String(mod.name || '').toLowerCase());
          const installedVersion = localMatch?.version ? String(localMatch.version) : null;
          const updateAvailable = Boolean(
            installedVersion && mod.latestVersion && compareSemver(String(mod.latestVersion), installedVersion) > 0
          );
          const pricing = normalizeRemoteModulePricing(mod, cfg);
          return {
            ...mod,
            installed: Boolean(localMatch),
            installedVersion,
            updateAvailable,
            ...pricing,
          };
        });

        res.json({
          success: true,
          sourceMode: source.mode,
          sourceLabel: source.mode === 'live' && source.liveUrl ? source.liveUrl : `github.com/${source.githubRepo}`,
          modules: enriched,
          total: enriched.length,
        });
      } catch (err: any) {
        res.status(502).json({
          success: false,
          message: err?.message || 'Erreur lors de la recherche dans le catalogue savapp-sync.',
        });
      }
    }
  );

  // 5. Check for core application updates AND module updates (automatic!)
  app.post(
    '/api/v1/sync-registry/check',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      try {
        const cfg = loadSyncConfig();
        const source = await resolveActiveBackendSource(cfg);
        const body = stripPrototypePollution(req.body || {});
        const channel: ReleaseChannel =
          typeof body.channel === 'string' && VALID_CHANNELS.has(body.channel as ReleaseChannel)
            ? (body.channel as ReleaseChannel)
            : cfg.channel;
        const platform: TargetPlatform =
          typeof body.platform === 'string' && VALID_PLATFORMS.has(body.platform as TargetPlatform)
            ? (body.platform as TargetPlatform)
            : cfg.platform === 'universal'
            ? getDefaultPlatform()
            : cfg.platform;

        const manifest = readLocalAppManifest();
        const fsModules = readFilesystemModules();
        const installedMap: Record<string, string> = {};
        const requestedModules: Record<string, string> = {};
        for (const m of fsModules) {
          if (m.technicalName && m.version) {
            installedMap[m.technicalName] = String(m.version);
            requestedModules[m.technicalName] = '*';
          }
        }
        for (const coreMod of manifest.coreModules) {
          if (!requestedModules[coreMod]) requestedModules[coreMod] = '*';
        }

        let updateData: any = null;
        let modulePlan: any = null;

        if (source.mode === 'live' && source.liveUrl) {
          const headers = buildRegistryHeaders(cfg);
          const checkUrl = `/api/updates/check?appId=${encodeURIComponent(cfg.appId)}&currentVersion=${encodeURIComponent(
            manifest.version
          )}&channel=${encodeURIComponent(channel)}&platform=${encodeURIComponent(platform)}`;
          const updateRes = await fetchRegistry(source.liveUrl, checkUrl, { headers, timeoutMs: 12000 });
          if (!updateRes.ok) {
            const errJson = await updateRes.json().catch(() => ({} as any));
            res.status(updateRes.status === 401 ? 401 : 502).json({
              success: false,
              message: extractRemoteErrorMessage(errJson, `Échec vérification mises à jour (${updateRes.status}).`),
            });
            return;
          }
          updateData = await updateRes.json();

          if (updateData?.latestRelease?.requiredModules && typeof updateData.latestRelease.requiredModules === 'object') {
            for (const [k, v] of Object.entries(updateData.latestRelease.requiredModules)) {
              requestedModules[k] = String(v || '*');
            }
          }

          try {
            const resolveRes = await fetchRegistry(source.liveUrl, '/api/modules/resolve', {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({ modules: requestedModules, installed: installedMap }),
              timeoutMs: 12000,
            });
            if (resolveRes.ok) {
              modulePlan = await resolveRes.json();
            }
          } catch {
            modulePlan = null;
          }
        } else {
          const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
          const matchingReleases = bundle.releases
            .filter(
              (r) =>
                !r.yanked &&
                r.appId === cfg.appId &&
                r.channel === channel &&
                (r.platform === 'universal' || r.platform === platform)
            )
            .sort((a, b) => compareSemver(String(b.version), String(a.version)));

          const latestRelease = matchingReleases[0] || null;
          const updateAvailable = Boolean(latestRelease && compareSemver(String(latestRelease.version), manifest.version) > 0);
          if (latestRelease?.requiredModules && typeof latestRelease.requiredModules === 'object') {
            for (const [k, v] of Object.entries(latestRelease.requiredModules)) {
              requestedModules[k] = String(v || '*');
            }
          }

          updateData = {
            appId: cfg.appId,
            currentVersion: manifest.version,
            channel,
            platform,
            updateAvailable,
            latestRelease,
            checkedAt: new Date().toISOString(),
          };
          modulePlan = resolveDependenciesLocally(bundle.modules, requestedModules, installedMap);
        }

        cfg.lastCheckedAt = new Date().toISOString();
        saveSyncConfig(cfg);

        res.json({
          success: true,
          sourceMode: source.mode,
          sourceLabel: source.mode === 'live' && source.liveUrl ? source.liveUrl : `github.com/${source.githubRepo}`,
          result: {
            ...updateData,
            modulePlan,
          },
        });
      } catch (err: any) {
        res.status(502).json({
          success: false,
          message: err?.message || 'Impossible de vérifier les mises à jour auprès de savapp-sync.',
        });
      }
    }
  );

  // 6. Download & install/update a module (with dependency resolution & paid protection)
  app.post(
    '/api/v1/sync-registry/modules/install',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      try {
        const cfg = loadSyncConfig();
        const source = await resolveActiveBackendSource(cfg);
        const body = stripPrototypePollution(req.body || {});
        const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
        const version = typeof body.version === 'string' ? body.version.trim() : 'latest';
        const licenseKey = typeof body.licenseKey === 'string' ? body.licenseKey.trim() : '';
        const resolveDeps = body.resolveDependencies !== false;

        if (!SAFE_MODULE_NAME_RE.test(name)) {
          res.status(400).json({ success: false, message: 'Nom technique de module invalide.' });
          return;
        }

        if (licenseKey) {
          cfg.licenseKeys = { ...(cfg.licenseKeys || {}), [name]: licenseKey };
          saveSyncConfig(cfg);
        }

        const installedList: any[] = [];
        const queue: Array<{ name: string; version?: string }> = [{ name, version }];

        if (resolveDeps) {
          const fsModules = readFilesystemModules();
          const installedMap: Record<string, string> = {};
          for (const m of fsModules) {
            if (m.technicalName && m.version) installedMap[m.technicalName] = String(m.version);
          }

          if (source.mode === 'live' && source.liveUrl) {
            try {
              const headers = buildRegistryHeaders(cfg, licenseKey || cfg.licenseKeys?.[name]);
              const resolveRes = await fetchRegistry(source.liveUrl, '/api/modules/resolve', {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  modules: { [name]: version === 'latest' ? '*' : version },
                  installed: installedMap,
                }),
                timeoutMs: 12000,
              });
              if (resolveRes.ok) {
                const plan = (await resolveRes.json()) as any;
                const depsToInstall = (plan?.resolved || []).filter(
                  (item: any) => item.action !== 'up_to_date' && item.name !== name
                );
                if (depsToInstall.length > 0) {
                  queue.unshift(
                    ...depsToInstall.map((d: any) => ({ name: String(d.name), version: String(d.version) }))
                  );
                }
              }
            } catch {
              // ignore
            }
          } else {
            const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
            const plan = resolveDependenciesLocally(
              bundle.modules,
              { [name]: version === 'latest' ? '*' : version },
              installedMap
            );
            const depsToInstall = plan.resolved.filter((item) => item.action !== 'up_to_date' && item.name !== name);
            if (depsToInstall.length > 0) {
              queue.unshift(
                ...depsToInstall.map((d) => ({ name: String(d.name), version: String(d.version) }))
              );
            }
          }
        }

        let primaryResult: any = null;
        for (const item of queue) {
          const outcome = await downloadAndInstallModuleFromSource({
            cfg,
            source,
            name: item.name,
            version: item.version,
            explicitLicenseKey: item.name === name ? licenseKey : undefined,
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
          });
          if (!outcome.ok) {
            res.status(outcome.status).json({
              success: false,
              paymentRequired: Boolean(outcome.paymentRequired),
              checkoutUrl: outcome.checkoutUrl || null,
              priceCents: outcome.priceCents || 0,
              currency: outcome.currency || 'EUR',
              moduleName: item.name,
              message: outcome.message,
            });
            return;
          }
          installedList.push(outcome.module);
          if (item.name === name) primaryResult = outcome;
        }

        res.json({
          success: true,
          module: primaryResult?.module || installedList[installedList.length - 1],
          installedModules: installedList,
          unpackDir: primaryResult?.unpackDir,
          sha256: primaryResult?.sha256,
          message:
            installedList.length > 1
              ? `${primaryResult?.message} (+${installedList.length - 1} dépendance(s) installée(s)).`
              : primaryResult?.message || 'Module installé depuis savapp-sync.',
        });
      } catch (err: any) {
        res.status(500).json({
          success: false,
          message: err?.message || 'Erreur lors de l’installation du module depuis savapp-sync.',
        });
      }
    }
  );

  // 7. Purchase / Checkout or License Activation for Paid Modules
  app.post(
    '/api/v1/sync-registry/modules/:name/purchase',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      try {
        const cfg = loadSyncConfig();
        const source = await resolveActiveBackendSource(cfg);
        const modName = String(req.params.name || '').trim().toLowerCase();
        if (!SAFE_MODULE_NAME_RE.test(modName)) {
          res.status(400).json({ success: false, message: 'Nom de module invalide.' });
          return;
        }

        const body = stripPrototypePollution(req.body || {});
        const licenseKey = typeof body.licenseKey === 'string' ? body.licenseKey.trim() : '';
        const version = typeof body.version === 'string' ? body.version.trim() : 'latest';
        const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
        const returnUrl = typeof body.returnUrl === 'string' ? body.returnUrl.trim() : '';

        if (licenseKey) {
          if (source.mode === 'live' && source.liveUrl) {
            const headers = buildRegistryHeaders(cfg, licenseKey);
            try {
              const verifyRes = await fetchRegistry(source.liveUrl, '/api/modules/verify-license', {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ moduleName: modName, name: modName, licenseKey }),
                timeoutMs: 8000,
              });
              if (verifyRes.status === 401 || verifyRes.status === 402 || verifyRes.status === 403) {
                const errJson = await verifyRes.json().catch(() => ({} as any));
                res.status(verifyRes.status).json({
                  success: false,
                  message: extractRemoteErrorMessage(errJson, 'Clé de licence refusée par savapp-sync.'),
                });
                return;
              }
            } catch {
              // optional
            }
          }

          cfg.licenseKeys = { ...(cfg.licenseKeys || {}), [modName]: licenseKey };
          saveSyncConfig(cfg);
          logger.info('SYNC_MODULE_LICENSE_SAVED', `Clé de licence enregistrée pour le module ${modName}`, {
            actorId: (req as any).sessionUser?.sub,
            ip: extractClientIp(req),
          });

          res.json({
            success: true,
            unlocked: true,
            message: `Licence enregistrée pour ${modName}.`,
          });
          return;
        }

        let remoteModule: any = null;
        if (source.mode === 'live' && source.liveUrl) {
          const headers = buildRegistryHeaders(cfg);
          try {
            const metaRes = await fetchRegistry(source.liveUrl, `/api/modules/${encodeURIComponent(modName)}`, { headers });
            if (metaRes.ok) {
              const metaJson = (await metaRes.json()) as any;
              remoteModule = metaJson?.module || metaJson;
            }
          } catch {
            // ignore
          }
          try {
            const checkoutRes = await fetchRegistry(source.liveUrl, '/api/modules/checkout', {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: modName,
                moduleName: modName,
                version,
                appId: cfg.appId,
                customerEmail,
                returnUrl,
              }),
              timeoutMs: 12000,
            });
            if (checkoutRes.ok) {
              const data = (await checkoutRes.json()) as any;
              if (data?.licenseKey) {
                cfg.licenseKeys = { ...(cfg.licenseKeys || {}), [modName]: String(data.licenseKey).trim() };
                saveSyncConfig(cfg);
                res.json({
                  success: true,
                  unlocked: true,
                  licenseKey: String(data.licenseKey).trim(),
                  message: data?.message || 'Paiement confirmé et licence activée.',
                });
                return;
              }
              if (data?.checkoutUrl && typeof data.checkoutUrl === 'string') {
                await assertSafeOutboundUrl(data.checkoutUrl, { allowHttp: process.env.NODE_ENV !== 'production' });
                res.json({
                  success: true,
                  checkoutUrl: data.checkoutUrl,
                  priceCents: data.priceCents ?? 0,
                  currency: data.currency ?? 'EUR',
                  message: 'Session de paiement prête. Finalisez le paiement puis cliquez sur Vérifier & Installer.',
                });
                return;
              }
            }
          } catch {
            // ignore
          }
        } else {
          const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
          remoteModule = bundle.moduleSpecsByName[modName] || null;
        }

        const pricing = normalizeRemoteModulePricing(remoteModule || { name: modName }, cfg);
        if (pricing.checkoutUrl) {
          await assertSafeOutboundUrl(pricing.checkoutUrl, { allowHttp: process.env.NODE_ENV !== 'production' });
          res.json({
            success: true,
            checkoutUrl: pricing.checkoutUrl,
            priceCents: pricing.priceCents,
            currency: pricing.currency,
            message: 'Lien de paiement disponible. Finalisez le paiement puis saisissez votre clé de licence.',
          });
          return;
        }

        res.json({
          success: false,
          checkoutUnavailable: true,
          priceCents: pricing.priceCents,
          currency: pricing.currency,
          message: 'Saisissez la clé de licence obtenue après paiement pour débloquer et installer ce module.',
        });
      } catch (err: any) {
        res.status(400).json({
          success: false,
          message: err?.message || 'Erreur lors de la préparation du paiement.',
        });
      }
    }
  );

  // 8. Download & Apply Application Core Update + Required Modules (Live or GitHub automatic!)
  app.post(
    '/api/v1/sync-registry/updates/apply',
    requireAuthIfDbUsersExistOptional,
    requireRole(['admin']),
    requireCsrfToken,
    async (req: Request, res: Response) => {
      let stagingJobDir: string | null = null;
      try {
        const cfg = loadSyncConfig();
        const source = await resolveActiveBackendSource(cfg);
        const body = stripPrototypePollution(req.body || {});
        const applyCoreFiles = Boolean(body.applyCoreFiles);
        const updateRequiredModules = body.updateRequiredModules !== false;
        const manifest = readLocalAppManifest();
        const platform = cfg.platform === 'universal' ? getDefaultPlatform() : cfg.platform;

        let release: any = null;
        let zipBuf: Buffer | null = null;
        let expectedSha256 = '';

        if (source.mode === 'live' && source.liveUrl) {
          const headers = buildRegistryHeaders(cfg);
          const checkUrl = `/api/updates/check?appId=${encodeURIComponent(cfg.appId)}&currentVersion=${encodeURIComponent(
            manifest.version
          )}&channel=${encodeURIComponent(cfg.channel)}&platform=${encodeURIComponent(platform)}`;
          const checkRes = await fetchRegistry(source.liveUrl, checkUrl, { headers, timeoutMs: 12000 });
          if (!checkRes.ok) {
            const errJson = await checkRes.json().catch(() => ({} as any));
            res.status(502).json({
              success: false,
              message: extractRemoteErrorMessage(errJson, `Impossible de récupérer la mise à jour (${checkRes.status}).`),
            });
            return;
          }
          const updateInfo = (await checkRes.json()) as any;
          release = updateInfo?.latestRelease;
          if (!release || !release.id) {
            res.status(404).json({ success: false, message: 'Aucune release applicative disponible pour ce canal.' });
            return;
          }
          const relDlPath = `/api/updates/download/${encodeURIComponent(release.id)}`;
          const pkgRes = await fetchRegistry(source.liveUrl, relDlPath, { headers, timeoutMs: 60000 });
          if (!pkgRes.ok) {
            const errJson = await pkgRes.json().catch(() => ({} as any));
            res.status(pkgRes.status === 401 ? 401 : 502).json({
              success: false,
              message: extractRemoteErrorMessage(errJson, `Échec téléchargement bundle applicatif (${pkgRes.status}).`),
            });
            return;
          }
          zipBuf = Buffer.from(await pkgRes.arrayBuffer());
          expectedSha256 = String(pkgRes.headers.get('x-checksum-sha256') || release.sha256 || '').trim().toLowerCase();
        } else {
          const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
          const matchingReleases = bundle.releases
            .filter(
              (r) =>
                !r.yanked &&
                r.appId === cfg.appId &&
                r.channel === cfg.channel &&
                (r.platform === 'universal' || r.platform === platform)
            )
            .sort((a, b) => compareSemver(String(b.version), String(a.version)));
          release = matchingReleases[0] || null;
          if (!release) {
            res.status(404).json({ success: false, message: 'Aucune release applicative disponible pour ce canal.' });
            return;
          }

          if (release.downloadUrl && /^https:\/\//i.test(release.downloadUrl)) {
            const pkgRes = await safeGithubFetch(release.downloadUrl, { timeoutMs: 60000 });
            if (pkgRes.ok) {
              const candidateBuf = Buffer.from(await pkgRes.arrayBuffer());
              if (candidateBuf.length >= 22 && candidateBuf[0] === 0x50 && candidateBuf[1] === 0x4b) {
                zipBuf = candidateBuf;
              }
            }
          }
        }

        let actualSha256 = '';
        let extractedCount = 0;
        const bundledModules: any[] = [];
        const jobId = `upd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

        if (zipBuf) {
          actualSha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
          if (expectedSha256 && actualSha256 !== expectedSha256) {
            res.status(422).json({
              success: false,
              message: `Empreinte SHA-256 invalide pour la mise à jour v${release.version}. Déploiement annulé par sécurité.`,
            });
            return;
          }

          verifyZipMagicBytes(zipBuf);
          const zip = new AdmZip(zipBuf);
          const entries = validateZipSafety(zip, { maxEntries: 3000, maxUncompressedBytes: 120 * 1024 * 1024 });
          const fileEntries = entries.filter((e) => !e.isDirectory);
          const relPaths = fileEntries.map((e) => sanitizeZipRelPath(e.entryName));

          let wrapperPrefix = '';
          if (
            !relPaths.includes('install/savapp-manifest.json') &&
            !relPaths.includes('package.json') &&
            !relPaths.includes('savapp-project.json')
          ) {
            const wrapped = relPaths.find(
              (p) => p.split('/').length === 2 && (p.endsWith('/package.json') || p.endsWith('/savapp-project.json'))
            );
            if (wrapped) wrapperPrefix = `${wrapped.split('/')[0]}/`;
          }
          const stripWrap = (p: string) => (wrapperPrefix && p.startsWith(wrapperPrefix) ? p.slice(wrapperPrefix.length) : p);

          fs.mkdirSync(UNPACK_PROJECT_DIR, { recursive: true });
          stagingJobDir = safeResolveUnder(UNPACK_PROJECT_DIR, jobId);
          fs.mkdirSync(stagingJobDir, { recursive: true });

          const archiveDest = safeResolveUnder(UNPACK_PROJECT_DIR, release.fileName || `savapp-v${release.version}.zip`);
          fs.writeFileSync(archiveDest, zipBuf);

          const safeCorePrefixes = ['dist/', 'assets/', 'public/', 'api/', 'classes/', 'install/'];
          if (applyCoreFiles) safeCorePrefixes.push('src/', 'server/');

          for (const entry of fileEntries) {
            const rel = stripWrap(sanitizeZipRelPath(entry.entryName));
            if (!rel) continue;
            if (
              rel === 'install/install.lock' ||
              rel === 'config/settings.inc.php' ||
              rel === 'config/core-checksums.json' ||
              rel === 'config/secrets-keyring.json' ||
              rel === 'config/oidc-sso.json' ||
              rel === 'config/savapp-sync.json' ||
              rel.startsWith('.env') ||
              rel.endsWith('.key') ||
              rel.endsWith('.pem') ||
              rel.startsWith('var/')
            ) {
              continue;
            }

            const stagedFile = safeResolveUnder(stagingJobDir, rel);
            fs.mkdirSync(path.dirname(stagedFile), { recursive: true });
            fs.writeFileSync(stagedFile, entry.getData());

            if (rel.startsWith('modules/')) {
              const sub = rel.slice('modules/'.length);
              const segs = sub.split('/').filter(Boolean);
              if (segs.length >= 2 && SAFE_TECH_NAME_REGEX.test(segs[0])) {
                const dest = safeResolveUnder(MODULES_DIR, sub);
                fs.mkdirSync(path.dirname(dest), { recursive: true });
                fs.copyFileSync(stagedFile, dest);
                extractedCount++;
                if (segs.length === 2 && segs[1] === 'manifest.json') {
                  const modJson = safeJsonParse<any>(fs.readFileSync(stagedFile, 'utf8'), null);
                  if (modJson && modJson.id && modJson.name) {
                    const fullMod = {
                      ...modJson,
                      technicalName: modJson.technicalName || segs[0],
                      installPath: `/modules/${segs[0]}`,
                    };
                    bundledModules.push(fullMod);
                    await upsertModuleInSqlDb(fullMod);
                  }
                }
              }
              continue;
            }

            if (safeCorePrefixes.some((pref) => rel.startsWith(pref)) || rel === 'index.php' || rel === 'version.json' || rel === 'CHANGELOG.md') {
              const dest = safeResolveUnder(ROOT_DIR, rel);
              fs.mkdirSync(path.dirname(dest), { recursive: true });
              fs.copyFileSync(stagedFile, dest);
              extractedCount++;
            }
          }
        }

        // Update root /version.json (single source of truth, persists even after /install is deleted)
        const currentManifestObj = readLocalAppManifest().raw;
        const nextVersion = release.version || readCoreVersionInfo().version;
        writeCoreVersionInfo({
          version: nextVersion,
          lastReleaseId: release.id,
          lastReleaseSha256: actualSha256 || undefined,
        });
        // Update install/savapp-manifest.json only if /install still exists
        if (fs.existsSync(INSTALL_DIR)) {
          const manifestDest = safeResolveUnder(INSTALL_DIR, 'savapp-manifest.json');
          const mergedManifest = {
            ...currentManifestObj,
            version: nextVersion,
            updatedAt: new Date().toISOString(),
            lastReleaseId: release.id,
            ...(actualSha256 ? { lastReleaseSha256: actualSha256 } : {}),
          };
          fs.writeFileSync(manifestDest, JSON.stringify(mergedManifest, null, 2), 'utf8');
        }

        // Synchronize required & installed modules from savapp-sync
        const updatedModules: any[] = [...bundledModules];
        const moduleErrors: Array<{ name: string; message: string; paymentRequired?: boolean }> = [];
        if (updateRequiredModules) {
          const fsMods = readFilesystemModules();
          const installedMap: Record<string, string> = {};
          const reqMods: Record<string, string> = {
            ...(release.requiredModules || {}),
          };
          for (const m of fsMods) {
            if (m.technicalName && m.version) {
              installedMap[m.technicalName] = String(m.version);
              if (!reqMods[m.technicalName]) reqMods[m.technicalName] = '*';
            }
          }

          let planItems: any[] = [];
          if (source.mode === 'live' && source.liveUrl) {
            try {
              const headers = buildRegistryHeaders(cfg);
              const resolveRes = await fetchRegistry(source.liveUrl, '/api/modules/resolve', {
                method: 'POST',
                headers: { ...headers, 'Content-Type': 'application/json' },
                body: JSON.stringify({ modules: reqMods, installed: installedMap }),
                timeoutMs: 12000,
              });
              if (resolveRes.ok) {
                const plan = (await resolveRes.json()) as any;
                planItems = plan?.resolved || [];
              }
            } catch {
              planItems = [];
            }
          } else {
            const bundle = source.bundle || (await fetchGithubRegistryBundle(source.githubRepo));
            planItems = resolveDependenciesLocally(bundle.modules, reqMods, installedMap).resolved;
          }

          for (const item of planItems) {
            if (item.action === 'up_to_date') continue;
            const outcome = await downloadAndInstallModuleFromSource({
              cfg,
              source,
              name: item.name,
              version: item.version,
              actorId: (req as any).sessionUser?.sub,
              ip: extractClientIp(req),
            });
            if (outcome.ok) {
              updatedModules.push(outcome.module);
            } else {
              moduleErrors.push({
                name: item.name,
                message: outcome.message,
                paymentRequired: outcome.paymentRequired,
              });
            }
          }
        }

        cacheManager.clearAll();
        logger.info('SYNC_APP_UPDATED', `Mise à jour sav.app v${release.version} appliquée depuis savapp-sync`, {
          actorId: (req as any).sessionUser?.sub,
          ip: extractClientIp(req),
        });

        res.json({
          success: true,
          appliedVersion: release.version,
          sha256: actualSha256,
          extractedCount,
          updatedModules,
          moduleErrors,
          unpackDir: `/var/unpack/project/${jobId}`,
          message: `sav.app mis à jour vers v${release.version}${
            updatedModules.length > 0 ? ` (${updatedModules.length} module(s) synchronisé(s))` : ''
          }.`,
        });
      } catch (err: any) {
        res.status(500).json({
          success: false,
          message: err?.message || 'Échec lors du téléchargement ou de l’application de la mise à jour.',
        });
      } finally {
        if (stagingJobDir && fs.existsSync(stagingJobDir)) {
          try {
            fs.rmSync(stagingJobDir, { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
      }
    }
  );
}
