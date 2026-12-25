/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileWarning,
  Globe,
  KeyRound,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  CacheStats,
  IntegrityReport,
  ScopedApiKeyItem,
  SecretRotationTarget,
  SecurityPosture,
  SecuritySessionItem,
  SsoConfigInfo,
  SystemLogEntry,
  UserRole,
} from '@/src/types';
import { api } from '@/src/services/api';
import { systemService } from '@/src/services/systemService';
import { AuditIntegrityModal } from '@/src/components/common/AuditIntegrityModal';
import { PaginationBar } from '@/src/components/common/PaginationBar';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function formatDateFr(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const SystemPerformanceSecurityPanel: React.FC = () => {
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [posture, setPosture] = useState<SecurityPosture | null>(null);
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [showAuditIntegrityModal, setShowAuditIntegrityModal] = useState(false);

  const [logs, setLogs] = useState<SystemLogEntry[]>([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsPage, setLogsPage] = useState(1);
  const [logsLimit, setLogsLimit] = useState(25);
  const [logChannel, setLogChannel] = useState<'all' | 'security' | 'app' | 'sql'>('all');
  const [logLevel, setLogLevel] = useState<'all' | 'SECURITY' | 'ERROR' | 'WARN' | 'INFO'>('all');
  const [logSearch, setLogSearch] = useState('');

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [updatingBaseline, setUpdatingBaseline] = useState(false);
  const [togglingInstallLock, setTogglingInstallLock] = useState(false);
  const [resettingRateLimits, setResettingRateLimits] = useState(false);
  const [testingWebhookReplay, setTestingWebhookReplay] = useState(false);
  const [rotatingSecrets, setRotatingSecrets] = useState(false);
  const [integrityShowAll, setIntegrityShowAll] = useState(false);

  const [sessions, setSessions] = useState<SecuritySessionItem[]>([]);
  const [apiKeys, setApiKeys] = useState<ScopedApiKeyItem[]>([]);
  const [newApiKeyName, setNewApiKeyName] = useState('');
  const [newApiKeyRole, setNewApiKeyRole] = useState<UserRole>('technician');
  const [newApiKeyScopes, setNewApiKeyScopes] = useState<string[]>(['tickets:read']);
  const [newApiKeyDays, setNewApiKeyDays] = useState(90);
  const [createdRawApiKey, setCreatedRawApiKey] = useState<string | null>(null);
  const [creatingApiKey, setCreatingApiKey] = useState(false);

  const [ssoConfig, setSsoConfig] = useState<SsoConfigInfo>({
    enabled: false,
    providerName: 'SSO Entreprise (OIDC)',
    issuer: '',
    clientId: '',
    hasClientSecret: false,
    redirectUri: '',
    scopes: 'openid email profile',
  });
  const [ssoClientSecretInput, setSsoClientSecretInput] = useState('');
  const [savingSso, setSavingSso] = useState(false);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadOverview = useCallback(async (forceIntegrity = false) => {
    setLoadingOverview(true);
    try {
      const [cacheRes, postureRes, integrityRes, sessRes, keysRes, ssoRes] = await Promise.all([
        systemService.getCacheStats(),
        systemService.getSecurityPosture(),
        systemService.getIntegrityReport(forceIntegrity),
        systemService.listSessions().catch(() => []),
        systemService.listApiKeys().catch(() => []),
        systemService.getSsoConfig().catch(() => null),
      ]);
      setCache(cacheRes);
      setPosture(postureRes);
      setIntegrity(integrityRes);
      setSessions(sessRes);
      setApiKeys(keysRes);
      if (ssoRes) setSsoConfig(ssoRes);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Impossible de charger les diagnostics système.' });
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await systemService.getLogs({
        channel: logChannel,
        level: logLevel,
        search: logSearch,
        page: logsPage,
        limit: logsLimit,
      });
      setLogs(res.items || []);
      setLogsTotal(res.total || 0);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la lecture des journaux /var/logs/.' });
    } finally {
      setLoadingLogs(false);
    }
  }, [logChannel, logLevel, logSearch, logsPage, logsLimit]);

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleClearCache = async () => {
    setClearingCache(true);
    setBanner(null);
    try {
      const res = await systemService.clearCache();
      setCache(res.cache);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Échec du vidage du cache.' });
    } finally {
      setClearingCache(false);
    }
  };

  const handleUpdateCacheConfig = async (patch: { enabled?: boolean; defaultTtlSec?: number; env?: 'prod' | 'dev' }) => {
    setBanner(null);
    try {
      const next = await systemService.updateCacheConfig(patch);
      setCache(next);
      setBanner({ type: 'success', text: `Configuration du cache mise à jour (${next.env}, TTL ${next.defaultTtlSec}s).` });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la mise à jour du cache.' });
    }
  };

  const handleVerifyIntegrity = async () => {
    setCheckingIntegrity(true);
    setBanner(null);
    try {
      const report = await systemService.getIntegrityReport(true);
      setIntegrity(report);
      setBanner({
        type: report.status === 'compromised' ? 'error' : 'success',
        text:
          report.status === 'healthy'
            ? `Intégrité Core & Modules vérifiée : ${report.summary.ok}/${report.summary.totalChecked} fichiers conformes.`
            : `${report.summary.modified} modifié(s), ${report.summary.missing} manquant(s), ${report.summary.newFiles} nouveau(x).`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur vérification intégrité.' });
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleRebuildBaseline = async () => {
    setUpdatingBaseline(true);
    setBanner(null);
    try {
      const res = await systemService.rebuildIntegrityBaseline();
      setIntegrity(res.report);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la régénération du manifeste SHA-256.' });
    } finally {
      setUpdatingBaseline(false);
    }
  };

  const handleClearLogs = async () => {
    setBanner(null);
    try {
      const res = await systemService.clearLogs(logChannel);
      setBanner({ type: 'success', text: res.message });
      setLogsPage(1);
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la purge des journaux.' });
    }
  };

  const handleToggleInstallLock = async () => {
    if (!posture) return;
    setTogglingInstallLock(true);
    setBanner(null);
    try {
      const res = await systemService.setInstallLock(!posture.installLocked);
      setPosture(res.security);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || "Impossible de modifier le verrou d'installation." });
    } finally {
      setTogglingInstallLock(false);
    }
  };

  const handleResetRateLimits = async () => {
    setResettingRateLimits(true);
    setBanner(null);
    try {
      const res = await systemService.resetRateLimits();
      setPosture(res.security);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la réinitialisation anti brute-force.' });
    } finally {
      setResettingRateLimits(false);
    }
  };

  const handleTestWebhookAntiReplay = async () => {
    setTestingWebhookReplay(true);
    setBanner(null);
    try {
      const res = await systemService.testWebhookAntiReplay();
      setPosture(res.security);
      setBanner({ type: res.success ? 'success' : 'error', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors du test HMAC-SHA512 anti-rejeu.' });
    } finally {
      setTestingWebhookReplay(false);
    }
  };

  const handleRotateSecrets = async (targets: 'all' | SecretRotationTarget[]) => {
    setRotatingSecrets(true);
    setBanner(null);
    try {
      const res = await systemService.rotateSecrets(targets);
      setPosture(res.security);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la rotation des secrets.' });
    } finally {
      setRotatingSecrets(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBanner(null);
    try {
      const res = await systemService.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setBanner({ type: 'success', text: res.message });
      await loadOverview(false);
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Impossible de révoquer la session.' });
    }
  };

  const handleToggleScope = (scope: string) => {
    setNewApiKeyScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newApiKeyName.trim()) return;
    setCreatingApiKey(true);
    setBanner(null);
    setCreatedRawApiKey(null);
    try {
      const res = await systemService.createApiKey({
        name: newApiKeyName.trim(),
        role: newApiKeyRole,
        scopes: newApiKeyScopes.length > 0 ? newApiKeyScopes : ['tickets:read'],
        expiresInDays: newApiKeyDays,
      });
      setCreatedRawApiKey(res.rawSecretOnce);
      setNewApiKeyName('');
      const nextList = await systemService.listApiKeys();
      setApiKeys(nextList);
      await loadOverview(false);
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur lors de la création de la clé API.' });
    } finally {
      setCreatingApiKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    setBanner(null);
    try {
      const res = await systemService.revokeApiKey(keyId);
      const nextList = await systemService.listApiKeys();
      setApiKeys(nextList);
      setBanner({ type: 'success', text: res.message });
      await loadOverview(false);
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Impossible de révoquer la clé API.' });
    }
  };

  const handleSaveSsoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSso(true);
    setBanner(null);
    try {
      const res = await systemService.saveSsoConfig({
        enabled: ssoConfig.enabled,
        providerName: ssoConfig.providerName,
        issuer: ssoConfig.issuer,
        clientId: ssoConfig.clientId,
        clientSecret: ssoClientSecretInput.trim() || undefined,
        redirectUri: ssoConfig.redirectUri,
        scopes: ssoConfig.scopes,
      });
      setSsoClientSecretInput('');
      const fresh = await systemService.getSsoConfig();
      setSsoConfig(fresh);
      setBanner({ type: 'success', text: res.message });
      await loadLogs();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Erreur sauvegarde configuration SSO OIDC.' });
    } finally {
      setSavingSso(false);
    }
  };

  const integrityRows = integrity
    ? integrityShowAll
      ? integrity.files
      : integrity.files.filter((f) => f.status !== 'ok').slice(0, 30)
    : [];

  return (
    <div className="space-y-6">
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm ${
            banner.type === 'success'
              ? 'border-slate-300 dark:border-slate-900 bg-slate-50 dark:bg-slate-900/30 text-slate-900 dark:text-slate-200'
              : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium underline underline-offset-2 shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Section 1 : Cache PrestaShop /var/cache/ */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Zap className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Cache Serveur &amp; Requêtes SQL (<span className="font-mono">/var/cache/</span>)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mise en cache hybride mémoire + disque, ETag HTTP et compression Brotli/Gzip
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadOverview(false)}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
            <button
              type="button"
              onClick={handleClearCache}
              disabled={clearingCache}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {clearingCache ? 'Vidage…' : 'Vider le cache'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Taux de succès (Hits)</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {cache ? `${cache.hitRate}%` : '—'}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
              {cache ? `${cache.hits} hits / ${cache.misses} miss` : ''}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Fichiers disque</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {cache ? cache.diskFiles : '—'}
            </div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
              {cache ? `${cache.memoryEntries} en RAM · ${formatBytes(cache.totalBytes)}` : ''}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Répertoire actif</div>
            <div className="mt-1 text-sm font-semibold font-mono text-slate-900 dark:text-white">
              {cache ? cache.cacheDir : '/var/cache/'}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <select
                value={cache?.env || 'dev'}
                onChange={(e) => handleUpdateCacheConfig({ env: e.target.value as 'prod' | 'dev' })}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-800 dark:text-slate-200"
              >
                <option value="prod">prod</option>
                <option value="dev">dev</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cache?.enabled ?? true}
                  onChange={(e) => handleUpdateCacheConfig({ enabled: e.target.checked })}
                  className="rounded border-slate-300 text-slate-700"
                />
                Actif
              </label>
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">TTL par défaut</div>
            <div className="mt-1 flex items-center gap-2">
              <select
                value={cache?.defaultTtlSec || 120}
                onChange={(e) => handleUpdateCacheConfig({ defaultTtlSec: Number(e.target.value) })}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              >
                <option value={30}>30 s</option>
                <option value={60}>60 s</option>
                <option value={120}>120 s</option>
                <option value={300}>5 min</option>
                <option value={900}>15 min</option>
              </select>
            </div>
            <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              Purge : {formatDateFr(cache?.lastClearedAt)}
            </div>
          </div>
        </div>

        {cache && Object.keys(cache.namespaces).length > 0 && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap gap-x-6 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {Object.entries(cache.namespaces).map(([ns, info]) => (
              <span key={ns}>
                <strong className="text-slate-800 dark:text-slate-200">{ns}</strong>: {info.files} ({formatBytes(info.bytes)})
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Section 2 : Durcissement & Posture de Sécurité */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Dispositifs de Sécurité &amp; Règles <span className="font-mono">.htaccess</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Protection des répertoires sensibles, jetons CSRF HMAC, anti brute-force et RBAC
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                Protection .htaccess (/config, /var, /install/sql, /server)
              </span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  posture?.htaccessExists && posture?.configProtected && posture?.varProtected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.htaccessExists ? 'Règles actives' : 'Manquant'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                Jetons CSRF liés à la session (X-CSRF-Token)
              </span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  posture?.csrfEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.csrfEnabled
                  ? `HMAC-SHA256 actif${posture.csrfRejectedCount ? ` · ${posture.csrfRejectedCount} refus` : ''}`
                  : 'Inactif'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                Anti brute-force &amp; limitation de débit par IP
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono font-medium ${
                    posture?.rateLimiterActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {posture?.rateLimiterActive
                    ? `${posture.trackedRateBuckets} IP suivie(s)${
                        posture.blockedAttemptsSession ? ` · ${posture.blockedAttemptsSession} bloq.` : ''
                      }`
                    : 'Inactif'}
                </span>
                {posture?.rateLimiterActive && (posture.trackedRateBuckets > 0 || (posture.blockedAttemptsSession ?? 0) > 0) && (
                  <button
                    type="button"
                    onClick={handleResetRateLimits}
                    disabled={resettingRateLimits}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {resettingRateLimits ? '…' : 'Réinitialiser'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                En-têtes HTTP de sécurité (CSP frame-ancestors, Nosniff, Referrer)
              </span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  posture?.securityHeadersEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.securityHeadersEnabled ? 'Appliqués' : 'Inactifs'}
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">Compression HTTP (Brotli / Gzip)</span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  posture?.compressionEnabled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.compressionEnabled
                  ? `Active (seuil 1 Ko${
                      posture.compressedResponsesCount ? ` · ${posture.compressedResponsesCount} rép.` : ''
                    })`
                  : 'Inactive'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">Contrôle d’accès par rôle (RBAC)</span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  posture?.rbacRoles?.length
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.rbacRoles?.length
                  ? `${posture.rbacRoles.join(' · ')}${posture.rbacRejectedCount ? ` · ${posture.rbacRejectedCount} refus` : ''}`
                  : '—'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                Verrouillage installeur (/install/install.lock)
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono font-medium ${
                    posture?.installLocked
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {posture?.installLocked ? 'Verrouillé' : 'Non verrouillé'}
                </span>
                {posture && (
                  <button
                    type="button"
                    onClick={handleToggleInstallLock}
                    disabled={togglingInstallLock}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    {togglingInstallLock ? '…' : posture.installLocked ? 'Déverrouiller' : 'Verrouiller'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-slate-700 dark:text-slate-300">
                Secret de session serveur (savapp_SESSION_SECRET)
              </span>
              <span
                className={`font-mono font-medium shrink-0 ${
                  !posture?.sessionSecretEphemeral
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {posture?.sessionSecretEphemeral
                  ? 'Éphémère (dev)'
                  : posture?.sessionSecretSource === 'keyfile'
                  ? 'Clé persistée (/config/app-secret.key)'
                  : 'Variable env dédiée'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="text-slate-700 dark:text-slate-300">
            Chiffrement &amp; Transport HTTPS{' '}
            <span className="text-slate-500 dark:text-slate-400">
              (Protection CSRF &amp; cookies HttpOnly)
            </span>
          </div>
          <span
            className={`font-mono font-medium shrink-0 ${
              typeof window !== 'undefined' && window.location.protocol === 'https:'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {typeof window !== 'undefined' && window.location.protocol === 'https:'
              ? 'HTTPS actif'
              : 'HTTP local'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="text-slate-700 dark:text-slate-300">
            Audit NF525 &amp; Chaîne d’intégrité{' '}
            <span className="text-slate-500 dark:text-slate-400">
              (Scellement SHA-256 déterministe Art. 286 CGI)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
              {api.getAuditLogs().length} événement(s) scellé(s)
            </span>
            <button
              type="button"
              onClick={() => setShowAuditIntegrityModal(true)}
              className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Vérifier
            </button>
          </div>
        </div>

        {posture?.cryptoArchitecture && (
          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Architecture Cryptographique Multi-Couches
              </div>
              <button
                type="button"
                onClick={handleTestWebhookAntiReplay}
                disabled={testingWebhookReplay}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                {testingWebhookReplay ? 'Test en cours…' : 'Tester HMAC-SHA512 + anti-rejeu (5 min)'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Client (.tsx)</div>
                <div className="font-mono font-medium text-slate-900 dark:text-slate-500 mt-0.5 truncate" title={posture.cryptoArchitecture.clientBoundary}>
                  {posture.cryptoArchitecture.clientBoundary}
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Mots de passe</div>
                <div className="font-mono font-medium text-slate-900 dark:text-slate-500 mt-0.5 truncate" title={posture.cryptoArchitecture.passwords}>
                  {posture.cryptoArchitecture.passwords}
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Sessions &amp; API</div>
                <div className="font-mono font-medium text-slate-900 dark:text-slate-500 mt-0.5 truncate" title={posture.cryptoArchitecture.sessions}>
                  {posture.cryptoArchitecture.sessions}
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Données sensibles SQL</div>
                <div className="font-mono font-medium text-slate-900 dark:text-slate-500 mt-0.5 truncate" title={posture.cryptoArchitecture.dbEncryption}>
                  {posture.cryptoArchitecture.dbEncryption}
                </div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Webhooks &amp; Anti-rejeu</div>
                <div className="font-mono font-medium text-slate-900 dark:text-slate-500 mt-0.5 truncate" title={posture.cryptoArchitecture.webhooks}>
                  {posture.cryptoArchitecture.webhooks}
                  {posture.cryptoArchitecture.replayBlockedCount > 0
                    ? ` · ${posture.cryptoArchitecture.replayBlockedCount} bloq.`
                    : ''}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 2B : Trousseau de Secrets & Rotation à Chaud (/config/secrets-keyring.json) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Trousseau de Secrets Versionné &amp; Rotation à Chaud (<span className="font-mono">/config/secrets-keyring.json</span>)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rotation sans coupure avec période de grâce multi-clés ·{' '}
                {posture?.keyring
                  ? `v${posture.keyring.version} · ${posture.keyring.rotationCount} rotation(s) · dernière : ${formatDateFr(posture.keyring.lastRotatedAt)}`
                  : 'Chargement…'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={rotatingSecrets}
            onClick={() => handleRotateSecrets('all')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rotatingSecrets ? 'animate-spin' : ''}`} />
            <span>{rotatingSecrets ? 'Rotation…' : 'Rotation complète des secrets'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 text-xs">
          {[
            { target: 'jwt' as SecretRotationTarget, label: 'Clé Signature JWT Ed25519', info: posture?.keyring?.jwt },
            { target: 'session' as SecretRotationTarget, label: 'Secret CSRF & Sessions', info: posture?.keyring?.session },
            { target: 'webhook' as SecretRotationTarget, label: 'Clé HMAC-SHA512 Webhooks', info: posture?.keyring?.webhook },
            { target: 'db_kek' as SecretRotationTarget, label: 'Clé Maître Chiffrement BDD', info: posture?.keyring?.dbKek },
          ].map((item) => (
            <div key={item.target} className="p-4 flex flex-col justify-between gap-2">
              <div>
                <div className="text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-white truncate">
                  kid: {item.info?.currentKid || '—'}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
                  {item.info ? `${item.info.activeCount} clé(s) active(s) en grâce` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={rotatingSecrets}
                onClick={() => handleRotateSecrets([item.target])}
                className="self-start px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Faire tourner
              </button>
            </div>
          ))}
        </div>

        {posture?.dbMetrics && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 flex flex-wrap gap-x-6 gap-y-1 text-xs font-mono text-slate-600 dark:text-slate-400">
            <span>Sessions actives : <strong className="text-slate-900 dark:text-white">{posture.dbMetrics.activeSessions}</strong></span>
            <span>Clés API actives : <strong className="text-slate-900 dark:text-white">{posture.dbMetrics.activeApiKeys}</strong></span>
            <span>Comptes 2FA : <strong className="text-slate-900 dark:text-white">{posture.dbMetrics.usersWith2FA}/{posture.dbMetrics.totalUsers}</strong></span>
            <span>Comptes verrouillés : <strong className={posture.dbMetrics.lockedAccounts > 0 ? 'text-rose-600' : 'text-slate-900 dark:text-white'}>{posture.dbMetrics.lockedAccounts}</strong></span>
            <span>RLS SQL : <strong className="text-slate-700">{posture.rlsEnabled ? 'Actif' : 'Inactif'}</strong></span>
          </div>
        )}
      </section>

      {/* Section 2C : Sessions Actives & Révocation */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <MonitorSmartphone className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Sessions Actives &amp; Refresh Tokens Persistés ({sessions.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Access Token Ed25519 (15 min) + Refresh Token rotatif HttpOnly (30 jours) avec détection de réutilisation
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {sessions.length === 0 ? (
            <div className="px-5 py-5 text-xs text-slate-500">Aucune session persistée active dans la base SQL.</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Utilisateur</th>
                  <th className="py-2.5 px-3 font-medium">IP</th>
                  <th className="py-2.5 px-3 font-medium">Dernière activité</th>
                  <th className="py-2.5 px-3 font-medium">Expiration</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>{s.userEmail || s.userId}</span>
                        {s.isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-50 text-slate-900 border border-slate-200 text-[10px] font-mono">
                            Actuelle
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate max-w-xs" title={s.userAgent}>
                        {s.userAgent || 'Navigateur inconnu'}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300">{s.ipAddress || '—'}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{formatDateFr(s.lastUsedAt)}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">{formatDateFr(s.expiresAt)}</td>
                    <td className="py-2 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="px-2.5 py-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold"
                      >
                        Révoquer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Section 2D : Clés API Scopées (Moindre Privilège) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Clés API Scopées (<span className="font-mono">X-API-Key</span> · Moindre Privilège)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Clés hachées SHA-256 côté serveur pour intégrations tierces et caisses externes
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/20 text-xs">
          {createdRawApiKey && (
            <div className="p-3 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 space-y-1.5">
              <div className="font-semibold">
                Clé API générée (affichée une seule fois — copiez-la maintenant) :
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdRawApiKey}
                  className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(createdRawApiKey)}
                  className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold"
                >
                  Copier
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleCreateApiKey} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newApiKeyName}
                onChange={(e) => setNewApiKeyName(e.target.value)}
                placeholder="Nom de l’intégration (ex: ERP Facturation)"
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
              <select
                value={newApiKeyRole}
                onChange={(e) => setNewApiKeyRole(e.target.value as UserRole)}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="technician">Rôle Technicien</option>
                <option value="receptionist">Rôle Réceptionniste</option>
                <option value="admin">Rôle Administrateur</option>
              </select>
              <select
                value={newApiKeyDays}
                onChange={(e) => setNewApiKeyDays(Number(e.target.value))}
                className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value={30}>Expire dans 30 jours</option>
                <option value={90}>Expire dans 90 jours</option>
                <option value={365}>Expire dans 1 an</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {['tickets:read', 'tickets:write', 'clients:read', 'clients:write', 'inventory:read', 'invoices:read'].map(
                  (scope) => (
                    <label key={scope} className="inline-flex items-center gap-1.5 cursor-pointer font-mono text-[11px]">
                      <input
                        type="checkbox"
                        checked={newApiKeyScopes.includes(scope)}
                        onChange={() => handleToggleScope(scope)}
                      />
                      <span>{scope}</span>
                    </label>
                  )
                )}
              </div>
              <button
                type="submit"
                disabled={creatingApiKey}
                className="px-3.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
              >
                {creatingApiKey ? 'Création…' : 'Créer une clé API'}
              </button>
            </div>
          </form>
        </div>

        <div className="overflow-x-auto">
          {apiKeys.length === 0 ? (
            <div className="px-5 py-4 text-xs text-slate-500">Aucune clé API configurée.</div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500">
                  <th className="py-2 px-4 font-medium">Nom / Préfixe</th>
                  <th className="py-2 px-3 font-medium">Rôle &amp; Scopes</th>
                  <th className="py-2 px-3 font-medium">Expiration</th>
                  <th className="py-2 px-4 font-medium text-right">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {apiKeys.map((k) => (
                  <tr key={k.id}>
                    <td className="py-2 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">{k.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{k.keyPrefix}…</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px]">
                      <span className="font-semibold">{k.role}</span> · {k.scopes.join(', ')}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500">{formatDateFr(k.expiresAt)}</td>
                    <td className="py-2 px-4 text-right">
                      {k.revokedAt ? (
                        <span className="font-mono text-slate-400">Révoquée</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRevokeApiKey(k.id)}
                          className="px-2.5 py-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold"
                        >
                          Révoquer
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Section 2E : SSO OIDC Entreprise (PKCE S256) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                SSO Entreprise OpenID Connect (OAuth2 PKCE S256)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connexion fédérée Keycloak, Microsoft Entra ID, Google Workspace ou Authentik
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveSsoConfig} className="p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={ssoConfig.enabled}
                onChange={(e) => setSsoConfig({ ...ssoConfig, enabled: e.target.checked })}
              />
              <span>Activer le bouton SSO OIDC sur l’écran de connexion</span>
            </label>
            <span className="font-mono text-[11px] text-slate-500">
              Callback : {typeof window !== 'undefined' ? `${window.location.origin}/api/v1/auth/sso/callback` : '/api/v1/auth/sso/callback'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Nom du fournisseur</label>
              <input
                type="text"
                value={ssoConfig.providerName}
                onChange={(e) => setSsoConfig({ ...ssoConfig, providerName: e.target.value })}
                placeholder="Microsoft Entra / Keycloak"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Issuer OIDC (HTTPS)</label>
              <input
                type="url"
                value={ssoConfig.issuer}
                onChange={(e) => setSsoConfig({ ...ssoConfig, issuer: e.target.value })}
                placeholder="https://idp.entreprise.fr/realms/savapp"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Client ID</label>
              <input
                type="text"
                value={ssoConfig.clientId}
                onChange={(e) => setSsoConfig({ ...ssoConfig, clientId: e.target.value })}
                placeholder="savapp-web-client"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                Client Secret {ssoConfig.hasClientSecret ? '(configuré — laisser vide pour conserver)' : '(optionnel en PKCE)'}
              </label>
              <input
                type="password"
                value={ssoClientSecretInput}
                onChange={(e) => setSsoClientSecretInput(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSso}
              className="px-4 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
            >
              {savingSso ? 'Validation OIDC…' : 'Enregistrer la configuration SSO'}
            </button>
          </div>
        </form>
      </section>

      {/* Section 3 : Contrôle d'intégrité Core & Modules (SHA-256) */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {integrity?.status === 'compromised' ? (
              <FileWarning className="w-5 h-5 text-rose-600 dark:text-rose-400" />
            ) : integrity?.status === 'warning' ? (
              <AlertTriangle className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-slate-700 dark:text-slate-500" />
            )}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Contrôle d&apos;Intégrité Core &amp; Modules (SHA-256)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {integrity
                  ? `${integrity.summary.ok}/${integrity.summary.totalChecked} conformes · ${integrity.summary.modified} modifiés · ${integrity.summary.missing} manquants · ${integrity.summary.newFiles} nouveaux`
                  : 'Chargement du contrôle…'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIntegrityShowAll((v) => !v)}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {integrityShowAll ? 'Anomalies seules' : 'Tout afficher'}
            </button>
            <button
              type="button"
              onClick={handleVerifyIntegrity}
              disabled={checkingIntegrity}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingIntegrity ? 'animate-spin' : ''}`} />
              Vérifier
            </button>
            <button
              type="button"
              onClick={handleRebuildBaseline}
              disabled={updatingBaseline}
              className="px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {updatingBaseline ? 'Mise à jour…' : 'Actualiser empreintes SHA-256'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {integrityRows.length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
              {integrity && integrity.summary.modified === 0 && integrity.summary.missing === 0 && integrity.summary.newFiles === 0
                ? 'Aucune altération détectée sur les fichiers Core, PHP et Modules surveillés.'
                : 'Aucun fichier à afficher pour ce filtre.'}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Fichier</th>
                  <th className="py-2.5 px-3 font-medium">Portée</th>
                  <th className="py-2.5 px-3 font-medium">État</th>
                  <th className="py-2.5 px-3 font-medium text-right">Taille</th>
                  <th className="py-2.5 px-4 font-medium">SHA-256</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {integrityRows.map((item) => (
                  <tr key={item.path} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4 font-mono text-slate-800 dark:text-slate-200">{item.path}</td>
                    <td className="py-2 px-3 font-mono text-slate-500 uppercase">{item.scope}</td>
                    <td className="py-2 px-3 font-mono font-semibold">
                      <span
                        className={
                          item.status === 'ok'
                            ? 'text-slate-700 dark:text-slate-500'
                            : item.status === 'new'
                            ? 'text-slate-700 dark:text-slate-500'
                            : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {item.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.sizeBytes !== undefined ? formatBytes(item.sizeBytes) : '—'}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-500 truncate max-w-[200px]">
                      {(item.actualHash || item.expectedHash || '—').slice(0, 16)}…
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Section 4 : Journaux /var/logs/ paginés */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-slate-600 dark:text-slate-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Journaux de Sécurité &amp; Système (<span className="font-mono">/var/logs/</span>)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Rotation automatique 2 Mo, masquage des secrets et filtrage multi-canaux
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={logChannel}
              onChange={(e) => {
                setLogChannel(e.target.value as any);
                setLogsPage(1);
              }}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous canaux</option>
              <option value="security">security.log</option>
              <option value="app">app.log</option>
              <option value="sql">sql.log</option>
            </select>

            <select
              value={logLevel}
              onChange={(e) => {
                setLogLevel(e.target.value as any);
                setLogsPage(1);
              }}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous niveaux</option>
              <option value="SECURITY">SECURITY</option>
              <option value="ERROR">ERROR</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
            </select>

            <input
              type="text"
              value={logSearch}
              onChange={(e) => {
                setLogSearch(e.target.value);
                setLogsPage(1);
              }}
              placeholder="Filtrer action, IP, détail…"
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 w-44"
            />

            <button
              type="button"
              onClick={loadLogs}
              disabled={loadingLogs}
              className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Actualiser
            </button>

            <button
              type="button"
              onClick={handleClearLogs}
              className="px-2.5 py-1.5 rounded-md border border-rose-300 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              Purger
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {loadingLogs && logs.length === 0 ? (
            <div className="p-5 space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-8 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
              Aucune entrée de journal correspondant aux filtres sélectionnés.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Horodatage</th>
                  <th className="py-2.5 px-3 font-medium">Niveau</th>
                  <th className="py-2.5 px-3 font-medium">Canal</th>
                  <th className="py-2.5 px-3 font-medium">Action</th>
                  <th className="py-2.5 px-3 font-medium">IP / Acteur</th>
                  <th className="py-2.5 px-4 font-medium">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateFr(entry.timestamp)}
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold whitespace-nowrap">
                      <span
                        className={
                          entry.level === 'SECURITY' || entry.level === 'ERROR'
                            ? 'text-rose-600 dark:text-rose-400'
                            : entry.level === 'WARN'
                            ? 'text-slate-700 dark:text-slate-500'
                            : 'text-slate-700 dark:text-slate-500'
                        }
                      >
                        {entry.level}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500">{entry.channel}</td>
                    <td className="py-2 px-3 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                      {entry.ip || '—'}
                      {entry.actorRole ? ` · ${entry.actorRole}` : ''}
                    </td>
                    <td className="py-2 px-4 text-slate-700 dark:text-slate-300 max-w-md truncate" title={entry.details}>
                      {entry.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <PaginationBar
          page={logsPage}
          pageSize={logsLimit}
          totalItems={logsTotal}
          onPageChange={setLogsPage}
          onPageSizeChange={(next) => {
            setLogsLimit(next);
            setLogsPage(1);
          }}
          itemLabel="entrées"
        />
      </section>

      <AuditIntegrityModal
        isOpen={showAuditIntegrityModal}
        onClose={() => setShowAuditIntegrityModal(false)}
      />
    </div>
  );
};
