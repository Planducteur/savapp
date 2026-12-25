/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  SyncCatalogModule,
  SyncCheckResult,
  SyncRegistryConfig,
  SyncReleaseChannel,
  SyncTargetPlatform,
} from '@/src/types';
import { api } from '@/src/services/api';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  CloudDownload,
  CreditCard,
  ExternalLink,
  KeyRound,
  Lock,
  PackageCheck,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';

interface SyncStorePanelProps {
  mode: 'store' | 'updates';
  onModulesChanged: () => void;
  onOpenSettingsTab?: () => void;
}

function formatPrice(cents: number, currency = 'EUR'): string {
  const amount = (cents || 0) / 100;
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: currency || 'EUR',
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency || 'EUR'}`;
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 Ko';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function toDisplayText(val: unknown, fallback = 'Une erreur est survenue.'): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    if (typeof obj.error === 'string') return obj.error;
  }
  return fallback;
}

export const SyncStorePanel: React.FC<SyncStorePanelProps> = ({
  mode,
  onModulesChanged,
}) => {
  // Registry Config State (auto-connected by default)
  const [config, setConfig] = useState<SyncRegistryConfig | null>(null);
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);
  const [registryUrl, setRegistryUrl] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [appIdInput, setAppIdInput] = useState('savapp');
  const [channelInput, setChannelInput] = useState<SyncReleaseChannel>('stable');
  const [platformInput, setPlatformInput] = useState<SyncTargetPlatform>('universal');
  const [configSaving, setConfigSaving] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [activeSourceLabel, setActiveSourceLabel] = useState<string>('github.com/Planducteur/savapp-sync');

  // Store / Catalog State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tous');
  const [pricingFilter, setPricingFilter] = useState<'all' | 'free' | 'paid' | 'updates'>('all');
  const [catalogModules, setCatalogModules] = useState<SyncCatalogModule[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [busyModuleName, setBusyModuleName] = useState<string | null>(null);

  // Paid Module Checkout / License Modal
  const [payModalModule, setPayModalModule] = useState<{
    name: string;
    displayName: string;
    version: string;
    priceCents: number;
    currency: string;
    checkoutUrl?: string | null;
    description?: string;
  } | null>(null);
  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [customerEmailInput, setCustomerEmailInput] = useState(() => api.getShopInfo().email || '');
  const [payBusy, setPayBusy] = useState(false);
  const [payFeedback, setPayFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // App & Modules Update State
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateCheck, setUpdateCheck] = useState<SyncCheckResult | null>(null);
  const [updateRequiredModules, setUpdateRequiredModules] = useState(true);
  const [applyCoreFiles, setApplyCoreFiles] = useState(false);

  // Feedback Banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const loadAndAutoConnect = async () => {
    const res = await api.getSyncRegistryConfig();
    if (res.success && res.config) {
      setConfig(res.config);
      setRegistryUrl(res.config.registryUrl || '');
      setAppIdInput(res.config.appId || 'savapp');
      setChannelInput(res.config.channel || 'stable');
      setPlatformInput(res.config.platform || 'universal');
      if (res.config.activeSourceLabel) {
        setActiveSourceLabel(res.config.activeSourceLabel);
      }
      if (mode === 'store') {
        void fetchCatalog(searchQuery, selectedCategory);
      } else {
        void handleCheckUpdates(res.config.channel, res.config.platform);
      }
    } else {
      // Auto-load immediately even before config state settles
      if (mode === 'store') {
        void fetchCatalog(searchQuery, selectedCategory);
      } else {
        void handleCheckUpdates('stable', 'universal');
      }
    }
  };

  useEffect(() => {
    void loadAndAutoConnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const fetchCatalog = async (q = searchQuery, cat = selectedCategory) => {
    setCatalogLoading(true);
    const res = await api.searchSyncCatalog(q, cat);
    setCatalogLoading(false);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.message || 'Impossible de charger le catalogue.' });
      setCatalogModules([]);
      return;
    }
    if (res.sourceLabel) setActiveSourceLabel(res.sourceLabel);
    setCatalogModules(res.modules || []);
  };

  const handleSaveConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setConfigSaving(true);
    setFeedback(null);
    const res = await api.saveSyncRegistryConfig({
      registryUrl: registryUrl.trim(),
      apiKey: apiKeyInput.trim() || undefined,
      appId: appIdInput.trim() || 'savapp',
      channel: channelInput,
      platform: platformInput,
    });
    setConfigSaving(false);
    if (!res.success || !res.config) {
      setFeedback({ type: 'error', text: res.message || 'Erreur lors de la sauvegarde.' });
      return;
    }
    setConfig(res.config);
    setApiKeyInput('');
    setShowAdvancedConfig(false);
    setFeedback({ type: 'success', text: res.message || 'Paramètres mis à jour.' });
    if (mode === 'store') void fetchCatalog('', 'Tous');
    else void handleCheckUpdates(res.config.channel, res.config.platform);
  };

  const handleResetToAuto = async () => {
    setConfigSaving(true);
    const res = await api.saveSyncRegistryConfig({
      registryUrl: '',
      clearApiKey: true,
      appId: 'savapp',
      channel: 'stable',
      platform: 'universal',
    });
    setConfigSaving(false);
    if (res.success && res.config) {
      setConfig(res.config);
      setRegistryUrl('');
      setApiKeyInput('');
      setChannelInput('stable');
      setShowAdvancedConfig(false);
      setFeedback({ type: 'success', text: 'Reconnexion automatique sur Planducteur/savapp-sync activée.' });
      if (mode === 'store') void fetchCatalog('', 'Tous');
      else void handleCheckUpdates('stable', 'universal');
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setFeedback(null);
    const res = await api.testSyncRegistryConnection({
      registryUrl: registryUrl.trim(),
      apiKey: apiKeyInput.trim() || undefined,
      appId: appIdInput.trim() || 'savapp',
      channel: channelInput,
    });
    setTestingConn(false);
    setFeedback({
      type: res.success ? 'success' : 'error',
      text: res.message,
    });
  };

  const handleCheckUpdates = async (ch = channelInput, pl = platformInput) => {
    setCheckingUpdates(true);
    setFeedback(null);
    const res = await api.checkSyncUpdates({ channel: ch, platform: pl });
    setCheckingUpdates(false);
    if (!res.success || !res.result) {
      setFeedback({ type: 'error', text: res.message || 'Échec de vérification des mises à jour.' });
      return;
    }
    if (res.sourceLabel) setActiveSourceLabel(res.sourceLabel);
    setUpdateCheck(res.result);
  };

  const handleApplyAppUpdate = async () => {
    setApplyingUpdate(true);
    setFeedback(null);
    const res = await api.applySyncAppUpdate({
      applyCoreFiles,
      updateRequiredModules,
    });
    setApplyingUpdate(false);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.message || 'Échec de l’application de la mise à jour.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: res.message || `Application mise à jour vers v${res.appliedVersion}.`,
    });
    onModulesChanged();
    await loadAndAutoConnect();
  };

  const handleInstallCatalogModule = async (mod: SyncCatalogModule) => {
    if (mod.isPaid && !mod.licensed) {
      setPayModalModule({
        name: mod.name,
        displayName: mod.displayName || mod.name,
        version: mod.latestVersion,
        priceCents: mod.priceCents,
        currency: mod.currency || 'EUR',
        checkoutUrl: mod.checkoutUrl || null,
        description: mod.versions?.[0]?.description,
      });
      setPayFeedback(null);
      setLicenseKeyInput('');
      return;
    }

    setBusyModuleName(mod.name);
    setFeedback(null);
    const res = await api.installSyncModule({
      name: mod.name,
      version: mod.latestVersion,
      resolveDependencies: true,
    });
    setBusyModuleName(null);

    if (!res.success) {
      if (res.paymentRequired) {
        setPayModalModule({
          name: mod.name,
          displayName: mod.displayName || mod.name,
          version: mod.latestVersion,
          priceCents: res.priceCents || mod.priceCents || 0,
          currency: res.currency || mod.currency || 'EUR',
          checkoutUrl: res.checkoutUrl || mod.checkoutUrl || null,
          description: mod.versions?.[0]?.description,
        });
        setPayFeedback({ type: 'info', text: res.message || 'Paiement ou clé de licence requis.' });
        return;
      }
      setFeedback({ type: 'error', text: res.message || 'Impossible d’installer ce module.' });
      return;
    }

    setFeedback({
      type: 'success',
      text: res.message || `Module « ${mod.displayName || mod.name} » v${mod.latestVersion} installé.`,
    });
    onModulesChanged();
    await fetchCatalog();
  };

  const handleInstallResolvedModule = async (name: string, version: string) => {
    setBusyModuleName(name);
    setFeedback(null);
    const res = await api.installSyncModule({ name, version, resolveDependencies: true });
    setBusyModuleName(null);
    if (!res.success) {
      if (res.paymentRequired) {
        setPayModalModule({
          name,
          displayName: name,
          version,
          priceCents: res.priceCents || 0,
          currency: res.currency || 'EUR',
          checkoutUrl: res.checkoutUrl || null,
        });
        setPayFeedback({ type: 'info', text: res.message || 'Module payant : licence requise.' });
        return;
      }
      setFeedback({ type: 'error', text: res.message || `Erreur installation ${name}.` });
      return;
    }
    setFeedback({ type: 'success', text: res.message || `${name} v${version} installé.` });
    onModulesChanged();
    await handleCheckUpdates();
  };

  const handleStartOnlineCheckout = async () => {
    if (!payModalModule) return;
    setPayBusy(true);
    setPayFeedback(null);
    const res = await api.purchaseSyncModule(payModalModule.name, {
      version: payModalModule.version,
      customerEmail: customerEmailInput.trim(),
      returnUrl: window.location.href,
    });
    setPayBusy(false);

    if (res.unlocked) {
      setPayFeedback({ type: 'success', text: res.message });
      await handleVerifyAndInstallPaidModule(res.licenseKey);
      return;
    }
    if (res.checkoutUrl) {
      setPayModalModule((prev) => (prev ? { ...prev, checkoutUrl: res.checkoutUrl } : prev));
      setPayFeedback({ type: 'info', text: res.message });
      return;
    }
    setPayFeedback({
      type: res.checkoutUnavailable ? 'info' : 'error',
      text: res.message,
    });
  };

  const handleVerifyAndInstallPaidModule = async (overrideLicenseKey?: string) => {
    if (!payModalModule) return;
    const keyToUse = (overrideLicenseKey ?? licenseKeyInput).trim();
    if (keyToUse) {
      setPayBusy(true);
      const reg = await api.purchaseSyncModule(payModalModule.name, { licenseKey: keyToUse });
      if (!reg.success) {
        setPayBusy(false);
        setPayFeedback({ type: 'error', text: reg.message });
        return;
      }
    }

    setPayBusy(true);
    const installRes = await api.installSyncModule({
      name: payModalModule.name,
      version: payModalModule.version,
      licenseKey: keyToUse || undefined,
      resolveDependencies: true,
    });
    setPayBusy(false);

    if (!installRes.success) {
      setPayFeedback({
        type: 'error',
        text: installRes.message || 'Paiement non encore validé ou clé de licence invalide.',
      });
      return;
    }

    setPayModalModule(null);
    setLicenseKeyInput('');
    setFeedback({
      type: 'success',
      text: installRes.message || `Module payant « ${payModalModule.displayName} » activé et installé.`,
    });
    onModulesChanged();
    if (mode === 'store') await fetchCatalog();
    else await handleCheckUpdates();
  };

  const categories = useMemo(() => {
    const set = new Set<string>(['Tous']);
    catalogModules.forEach((m) => {
      if (m.category) set.add(m.category);
    });
    return Array.from(set);
  }, [catalogModules]);

  const filteredCatalog = useMemo(() => {
    return catalogModules.filter((m) => {
      if (selectedCategory !== 'Tous' && m.category !== selectedCategory) return false;
      if (pricingFilter === 'free' && m.isPaid) return false;
      if (pricingFilter === 'paid' && !m.isPaid) return false;
      if (pricingFilter === 'updates' && !m.updateAvailable) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const desc = m.versions?.[0]?.description || '';
        const hay = `${m.name} ${m.displayName} ${m.category} ${m.author} ${desc}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalogModules, selectedCategory, pricingFilter, searchQuery]);

  const renderConnectionStrip = () => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="font-semibold text-emerald-900">
            Connecté automatiquement à savapp-sync
          </span>
          <span className="font-mono text-[11px] text-emerald-700/80">
            ({activeSourceLabel})
          </span>
          {config && (
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800">
              sav.app v{config.currentAppVersion}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowAdvancedConfig((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 px-2.5 py-1 rounded-lg hover:bg-emerald-100/70 transition-colors"
        >
          <Settings2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>{showAdvancedConfig ? 'Masquer options' : 'Serveur personnalisé'}</span>
        </button>
      </div>

      {showAdvancedConfig && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                URL serveur personnalisé (optionnel — vide = automatique)
              </label>
              <input
                type="url"
                value={registryUrl}
                onChange={(e) => setRegistryUrl(e.target.value)}
                placeholder="Laisser vide pour connexion automatique à savapp-sync"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs focus:border-slate-900 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Clé API (optionnelle)
              </label>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={config?.hasApiKey ? `Configurée (${config.apiKeyPreview})` : 'Aucune requise'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs focus:border-slate-900 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Canal</label>
              <select
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value as SyncReleaseChannel)}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:border-slate-900 outline-none"
              >
                <option value="stable">stable</option>
                <option value="beta">beta</option>
                <option value="canary">canary</option>
                <option value="staging">staging</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {config?.registryUrl && (
              <button
                type="button"
                disabled={configSaving}
                onClick={handleResetToAuto}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
              >
                Revenir en mode automatique
              </button>
            )}
            <button
              type="button"
              disabled={testingConn}
              onClick={handleTestConnection}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold disabled:opacity-50"
            >
              {testingConn ? 'Test…' : 'Tester'}
            </button>
            <button
              type="submit"
              disabled={configSaving}
              className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold disabled:opacity-50"
            >
              {configSaving ? 'Enregistrement…' : 'Appliquer'}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {renderConnectionStrip()}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-slate-50 border-slate-200 text-slate-900'
              : feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-slate-50 border-slate-200 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{toDisplayText(feedback.text)}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STORE / CATALOG SEARCH VIEW */}
      {mode === 'store' && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void fetchCatalog(searchQuery, selectedCategory);
                    }}
                    placeholder="Rechercher un module (ex: SMS, Tiime, QualiRépar, caisse…)"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:border-slate-900 outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={catalogLoading}
                  onClick={() => fetchCatalog(searchQuery, selectedCategory)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} />
                  <span>Actualiser</span>
                </button>
              </div>

              <div className="flex items-center bg-slate-100 p-1 rounded-lg text-xs">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'free', label: 'Gratuits' },
                    { id: 'paid', label: 'Payants' },
                    { id: 'updates', label: 'Mises à jour' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPricingFilter(item.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      pricingFilter === item.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {categories.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      void fetchCatalog(searchQuery, cat);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {catalogLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Aucun module trouvé dans le catalogue pour cette recherche.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCatalog.map((mod) => {
                const latestMeta =
                  mod.versions?.find((v) => v.version === mod.latestVersion) || mod.versions?.[0];
                const isBusy = busyModuleName === mod.name;
                const needsPayment = mod.isPaid && !mod.licensed;

                return (
                  <div
                    key={mod.name}
                    className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {mod.displayName || mod.name}
                            </h3>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              v{mod.latestVersion}
                            </span>
                            {mod.installed && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                  mod.updateAvailable
                                    ? 'bg-slate-50 text-slate-900 border-slate-200'
                                    : 'bg-slate-50 text-slate-900 border-slate-200'
                                }`}
                              >
                                {mod.updateAvailable
                                  ? `Installé v${mod.installedVersion} → MàJ`
                                  : `Installé v${mod.installedVersion}`}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {mod.name} · {mod.author} · {mod.category}
                          </div>
                        </div>

                        {mod.isPaid ? (
                          <span
                            className={`shrink-0 inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                              mod.licensed
                                ? 'bg-slate-50 text-slate-900 border-slate-200'
                                : 'bg-slate-50 text-slate-900 border-slate-300'
                            }`}
                          >
                            {mod.licensed ? (
                              <>
                                <Unlock className="w-3 h-3" />
                                <span>Licence active</span>
                              </>
                            ) : (
                              <>
                                <CreditCard className="w-3 h-3" />
                                <span>{formatPrice(mod.priceCents, mod.currency)}</span>
                              </>
                            )}
                          </span>
                        ) : (
                          <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            Gratuit
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {latestMeta?.description || 'Extension compatible sav.app.'}
                      </p>

                      {latestMeta?.dependencies && Object.keys(latestMeta.dependencies).length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                          <span className="font-semibold">Dépendances :</span>
                          {Object.entries(latestMeta.dependencies).map(([dep, ver]) => (
                            <span
                              key={dep}
                              className="font-mono px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200"
                            >
                              {dep} ({ver})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
                      <div className="text-[11px] text-slate-400 font-mono">
                        {latestMeta ? formatBytes(latestMeta.sizeBytes) : ''} · {mod.totalDownloads || 0} téléch.
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleInstallCatalogModule(mod)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold text-xs transition-colors disabled:opacity-50 ${
                          needsPayment
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : mod.updateAvailable
                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                            : mod.installed
                            ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                      >
                        {isBusy ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : needsPayment ? (
                          <CreditCard className="w-3.5 h-3.5" />
                        ) : mod.updateAvailable ? (
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                        ) : mod.installed ? (
                          <PackageCheck className="w-3.5 h-3.5" />
                        ) : (
                          <CloudDownload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isBusy
                            ? 'Téléchargement…'
                            : needsPayment
                            ? `Payer (${formatPrice(mod.priceCents, mod.currency)})`
                            : mod.updateAvailable
                            ? `Mettre à jour → v${mod.latestVersion}`
                            : mod.installed
                            ? 'Réinstaller'
                            : 'Télécharger & Installer'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* UPDATES VIEW (CORE APP + INSTALLED MODULES) */}
      {mode === 'updates' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-slate-700" />
                <span>Mises à jour de l&apos;application sav.app &amp; des modules</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Synchronisation automatique avec savapp-sync sans écraser votre configuration (.env, /config/).
              </p>
            </div>

            <button
              type="button"
              disabled={checkingUpdates}
              onClick={() => handleCheckUpdates()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
              <span>{checkingUpdates ? 'Vérification…' : 'Vérifier les mises à jour'}</span>
            </button>
          </div>

          {checkingUpdates && !updateCheck ? (
            <div className="space-y-3">
              <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
            </div>
          ) : updateCheck ? (
            <div className="space-y-5">
              {/* Core Release Status */}
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  updateCheck.updateAvailable
                    ? 'bg-slate-50/70 border-slate-200'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">
                        {updateCheck.updateAvailable && updateCheck.latestRelease
                          ? `Mise à jour disponible : v${updateCheck.latestRelease.version}`
                          : `sav.app est à jour (v${updateCheck.currentVersion})`}
                      </span>
                      {updateCheck.latestRelease?.mandatory && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">
                          Obligatoire
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-slate-500">
                        Canal : {updateCheck.channel} · {updateCheck.platform}
                      </span>
                    </div>
                    {updateCheck.latestRelease && (
                      <p className="text-xs text-slate-700 whitespace-pre-line">
                        {updateCheck.latestRelease.releaseNotes || 'Nouvelle version publiée sur savapp-sync.'}
                      </p>
                    )}
                  </div>

                  {updateCheck.latestRelease && (
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={applyingUpdate}
                        onClick={handleApplyAppUpdate}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm"
                      >
                        <CloudDownload className={`w-4 h-4 ${applyingUpdate ? 'animate-pulse' : ''}`} />
                        <span>
                          {applyingUpdate
                            ? 'Téléchargement & installation…'
                            : updateCheck.updateAvailable
                            ? `Installer sav.app v${updateCheck.latestRelease.version}`
                            : `Réinstaller v${updateCheck.latestRelease.version}`}
                        </span>
                      </button>
                      {updateCheck.latestRelease.sha256 && (
                        <span className="text-[10px] font-mono text-slate-500">
                          {formatBytes(updateCheck.latestRelease.sizeBytes)} · SHA-256{' '}
                          {updateCheck.latestRelease.sha256.slice(0, 12)}…
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {updateCheck.latestRelease && (
                  <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={updateRequiredModules}
                        onChange={(e) => setUpdateRequiredModules(e.target.checked)}
                        className="rounded border-slate-300 text-slate-700"
                      />
                      <span>Mettre à jour automatiquement les modules requis</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={applyCoreFiles}
                        onChange={(e) => setApplyCoreFiles(e.target.checked)}
                        className="rounded border-slate-300 text-slate-700"
                      />
                      <span>Inclure les sources serveur/frontend (src/, server/) si présentes</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Modules Resolution Plan */}
              {updateCheck.modulePlan && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      État des modules ({updateCheck.modulePlan.resolved.length})
                    </h3>
                    <span className="text-[11px] font-mono text-slate-500">
                      {updateCheck.modulePlan.downloadCount} mise(s) à jour disponible(s)
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Module</th>
                          <th className="px-3.5 py-2.5 font-semibold">Installée</th>
                          <th className="px-3.5 py-2.5 font-semibold">Registre</th>
                          <th className="px-3.5 py-2.5 font-semibold">Statut</th>
                          <th className="px-3.5 py-2.5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {updateCheck.modulePlan.resolved.map((item) => {
                          const isBusy = busyModuleName === item.name;
                          return (
                            <tr key={item.name}>
                              <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900">
                                {item.name}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-slate-500">
                                {item.installedVersion ? `v${item.installedVersion}` : 'Non installé'}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-slate-800">
                                v{item.version}
                              </td>
                              <td className="px-3.5 py-2.5">
                                {item.action === 'up_to_date' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                                    À jour
                                  </span>
                                ) : item.action === 'upgrade' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                                    Mise à jour
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                                    À installer
                                  </span>
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                {item.action !== 'up_to_date' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleInstallResolvedModule(item.name, item.version)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold disabled:opacity-50"
                                  >
                                    <CloudDownload className="w-3 h-3" />
                                    <span>{isBusy ? 'Installation…' : 'Mettre à jour'}</span>
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
              Cliquez sur <strong>Vérifier les mises à jour</strong> pour actualiser l&apos;état depuis savapp-sync.
            </div>
          )}
        </div>
      )}

      {/* PAID MODULE PAYMENT & LICENSE MODAL */}
      {payModalModule && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Module payant : {payModalModule.displayName}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {payModalModule.name} v{payModalModule.version} ·{' '}
                    <strong className="text-slate-900">
                      {formatPrice(payModalModule.priceCents, payModalModule.currency)}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPayModalModule(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {payModalModule.description && (
              <p className="text-xs text-slate-600 leading-relaxed">{payModalModule.description}</p>
            )}

            {payFeedback && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  payFeedback.type === 'success'
                    ? 'bg-slate-50 border-slate-200 text-slate-900'
                    : payFeedback.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                {toDisplayText(payFeedback.text)}
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-slate-700" />
                <span>Option 1 : Payer en ligne via savapp-sync</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  E-mail de facturation / réception de licence
                </label>
                <input
                  type="email"
                  value={customerEmailInput}
                  onChange={(e) => setCustomerEmailInput(e.target.value)}
                  placeholder="contact@monatelier.fr"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {payModalModule.checkoutUrl ? (
                  <a
                    href={payModalModule.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Payer {formatPrice(payModalModule.priceCents, payModalModule.currency)}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={payBusy}
                    onClick={handleStartOnlineCheckout}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{payBusy ? 'Préparation…' : 'Démarrer le paiement'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-slate-700" />
                <span>Option 2 : Activer avec votre clé de licence</span>
              </div>
              <input
                type="text"
                value={licenseKeyInput}
                onChange={(e) => setLicenseKeyInput(e.target.value)}
                placeholder="Collez votre clé de licence (ex: savapp-LIC-...)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPayModalModule(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Fermer
              </button>
              <button
                type="button"
                disabled={payBusy}
                onClick={() => handleVerifyAndInstallPaidModule()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{payBusy ? 'Vérification…' : 'Vérifier & Installer le module'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
