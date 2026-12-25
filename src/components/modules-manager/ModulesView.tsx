/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { SAVModule, ModuleZipInspection, HookExecutionLog, SystemArchitectureInfo } from '@/src/types';
import { api } from '@/src/services/api';
import { SyncStorePanel } from './SyncStorePanel';
import {
  FORGE_EASE,
  ForgeModalShell,
  ForgeSegmentedTabs,
  ForgeSpotlightCard,
} from '@/src/components/ui';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  Sliders,
  Puzzle,
  FileCode,
  ShieldCheck,
  Printer,
  Sparkles,
  MessageSquare,
  KeyRound,
  X,
  Save,
  Upload,
  Download,
  Trash2,
  FolderArchive,
  CheckCircle2,
  AlertCircle,
  Activity,
  PackagePlus,
} from 'lucide-react';

interface ModulesViewProps {
  onModulesUpdated: () => void;
  onOpenComptabilite?: () => void;
  onOpenInterventions?: () => void;
}

const CONFIG_KEY_LABELS: Record<string, string> = {
  provider: 'Fournisseur / Connecteur',
  label: 'Nom affiché de la plateforme',
  apiUrl: 'URL API REST / Webhook',
  companyId: 'Identifiant Société / Workspace',
  apiKey: 'Clé API / Token Secret',
  autoSyncOnPayment: 'Synchronisation auto après encaissement',
  sandbox: 'Mode Sandbox (Test)',
  tvaRegime: 'Régime de TVA déclaré',
  defaultChargeTva: 'Taux TVA par défaut sur charges (%)',
  includePosInSalesJournal: 'Inclure les ventes comptoir dans le journal',
  autoVerifyIntegrityOnZip: 'Contrôle intégrité auto sur export ZIP',
  defaultSlot: 'Créneau horaire par défaut',
  baseLaborFeeTTC: 'Forfait main-d’œuvre de base (€ TTC)',
  defaultIntakeFeeTTC: 'Frais prise en charge transfert SAV (€ TTC)',
  autoCalculateDistance: 'Calcul automatique de la distance routière',
  paperWidth: 'Largeur papier thermique',
  density: 'Densité impression',
  autoCut: 'Coupe automatique',
  openDrawerOnCash: 'Ouvrir tiroir-caisse sur espèces',
  partnerId: 'ID Partenaire QualiRépar',
  defaultConsolesBonus: 'Bonus Consoles (€)',
  defaultSmartphonesBonus: 'Bonus Smartphones (€)',
  defaultLaptopsBonus: 'Bonus PC Portables (€)',
  enforceForAdmins: 'Obligatoire pour Administrateurs',
  allowTotpFallback: 'Autoriser TOTP de secours',
  hstsEnabled: 'HSTS activé',
  senderName: 'Nom expéditeur SMS',
  smsOnReady: 'SMS quand appareil prêt',
  smsOnEstimate: 'SMS lors d’envoi de devis',
  pointsPerEuro: 'Points par euro facturé',
  bonusOnFirstRepair: 'Bonus première réparation',
  webhookUrl: 'URL Webhook cible',
  notifyOnInvoice: 'Notifier lors de la facturation',
};

export const ModulesView: React.FC<ModulesViewProps> = ({ onModulesUpdated, onOpenComptabilite, onOpenInterventions }) => {
  const [modules, setModules] = useState<SAVModule[]>(api.getModules());
  const [hookLogs, setHookLogs] = useState<HookExecutionLog[]>(api.getHookLogs());
  const [activeTab, setActiveTab] = useState<'installed' | 'store' | 'updates' | 'hooks'>('installed');
  const [configModule, setConfigModule] = useState<SAVModule | null>(null);
  const [draftConfig, setDraftConfig] = useState<Record<string, any>>({});

  // ZIP Upload Modal state (PrestaShop-style "Upload a module")
  const [showZipModal, setShowZipModal] = useState(false);
  const [selectedZipFile, setSelectedZipFile] = useState<File | null>(null);
  const [zipInspection, setZipInspection] = useState<ModuleZipInspection | null>(null);
  const [zipInspecting, setZipInspecting] = useState(false);
  const [zipInstalling, setZipInstalling] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [zipFeedback, setZipFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    unpackDir?: string;
    files?: string[];
  } | null>(null);
  const [archInfo, setArchInfo] = useState<SystemArchitectureInfo | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmUninstallId, setConfirmUninstallId] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    api.syncModulesWithServer().then((synced) => {
      if (mounted) {
        setModules([...synced]);
      }
    });
    api.getSystemArchitecture().then((info) => {
      if (mounted && info) {
        setArchInfo(info);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshHookLogs = () => {
    setHookLogs([...api.getHookLogs()]);
  };

  const handleToggle = (moduleId: string) => {
    const updated = api.toggleModule(moduleId);
    setModules([...updated]);
    onModulesUpdated();
  };

  const openConfigModal = (mod: SAVModule) => {
    setConfigModule(mod);
    setDraftConfig({ ...(mod.config || {}) });
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configModule) return;
    api.updateModuleConfig(configModule.id, draftConfig);
    setModules([...api.getModules()]);
    setConfigModule(null);
    onModulesUpdated();
  };

  const handleSelectZipFile = async (file: File) => {
    setSelectedZipFile(file);
    setZipInspection(null);
    setZipFeedback(null);
    setZipInspecting(true);
    const res = await api.inspectModuleZip(file);
    setZipInspecting(false);
    if (!res.success || !res.inspection) {
      setZipFeedback({
        type: 'error',
        message: res.message || 'Archive .zip invalide.',
      });
      return;
    }
    setZipInspection(res.inspection);
  };

  const handleInstallZip = async () => {
    if (!selectedZipFile) return;
    setZipInstalling(true);
    setZipFeedback(null);
    const res = await api.installModuleFromZip(selectedZipFile);
    setZipInstalling(false);
    if (!res.success) {
      setZipFeedback({
        type: 'error',
        message: res.message || 'Échec de l’installation du module.',
      });
      return;
    }
    setModules([...api.getModules()]);
    onModulesUpdated();
    setZipFeedback({
      type: 'success',
      message: res.message || 'Module installé avec succès.',
      unpackDir: res.unpackDir,
      files: res.extractedFiles,
    });
    setBannerMessage({
      type: 'success',
      text: res.message || 'Nouveau module installé depuis l’archive .zip.',
    });
    setSelectedZipFile(null);
    setZipInspection(null);
  };

  const handleUninstallModule = async (mod: SAVModule) => {
    const res = await api.uninstallModule(mod.id);
    setConfirmUninstallId(null);
    if (!res.success) {
      setBannerMessage({
        type: 'error',
        text: res.message || 'Impossible de désinstaller ce module.',
      });
      return;
    }
    setModules([...api.getModules()]);
    onModulesUpdated();
    setBannerMessage({
      type: 'success',
      text:
        res.message ||
        `Module « ${mod.name} » supprimé ainsi que son dossier /modules/${mod.technicalName || mod.id}/. Vous pouvez le retélécharger depuis le Store Modules.`,
    });
  };

  const handleDownloadSampleZip = async () => {
    try {
      await api.downloadExampleModuleZip();
      setBannerMessage({
        type: 'success',
        text: 'Module exemple « savapp_loyalty_booster.zip » téléchargé. Vous pouvez maintenant l’importer via « Installer un module (.zip) ».',
      });
    } catch (err: any) {
      setBannerMessage({
        type: 'error',
        text: err?.message || 'Erreur lors du téléchargement du module exemple.',
      });
    }
  };

  const getModuleIcon = (category: SAVModule['category']) => {
    switch (category) {
      case 'accounting':
        return <ShieldCheck className="w-5 h-5 text-slate-700" />;
      case 'hardware':
        return <Printer className="w-5 h-5 text-slate-700" />;
      case 'compliance':
        return <Sparkles className="w-5 h-5 text-slate-700" />;
      case 'security':
        return <KeyRound className="w-5 h-5 text-slate-700" />;
      case 'notification':
        return <MessageSquare className="w-5 h-5 text-slate-700" />;
      default:
        return <Puzzle className="w-5 h-5 text-slate-700" />;
    }
  };

  const allHooks = Array.from(new Set(modules.flatMap((m) => m.hooks)));

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <PageHeader
        tab="modules"
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setZipFeedback(null);
                setSelectedZipFile(null);
                setZipInspection(null);
                setShowZipModal(true);
              }}
              className="btn-primary"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Installer un module (.zip)</span>
            </button>

            {/* Tab switcher */}
            <ForgeSegmentedTabs
              layoutId="modules-view-tabs"
              value={activeTab === 'updates' ? 'store' : activeTab}
              onChange={(next) => {
                if (next === 'hooks') refreshHookLogs();
                setActiveTab(next);
              }}
              options={[
                { value: 'installed', label: `Modules (${modules.length})` },
                { value: 'store', label: 'Boutique & Recherche' },
                { value: 'hooks', label: `Hooks (${allHooks.length})` },
              ]}
            />
          </>
        }
      />

      {/* Feedback Banner */}
      {bannerMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            bannerMessage.type === 'success'
              ? 'bg-slate-50 border-slate-200 text-slate-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="font-medium">{bannerMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeTab === 'store' ? (
        <SyncStorePanel
          mode="store"
          onModulesChanged={() => {
            setModules([...api.getModules()]);
            onModulesUpdated();
          }}
          onOpenSettingsTab={() => setActiveTab('updates')}
        />
      ) : activeTab === 'updates' ? (
        <SyncStorePanel
          mode="updates"
          onModulesChanged={() => {
            setModules([...api.getModules()]);
            onModulesUpdated();
          }}
        />
      ) : activeTab === 'installed' ? (
        /* Modules Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modules.map((mod, idx) => {
            const isZipModule = mod.source === 'zip';
            const canUninstall = mod.isCore === false || isZipModule;
            return (
              <ForgeSpotlightCard
                key={mod.id}
                delay={Math.min(idx * 0.05, 0.35)}
                className={`p-5 ${mod.enabled ? '' : 'bg-slate-50/70 opacity-85'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-lg bg-slate-100 shrink-0">
                      {getModuleIcon(mod.category)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-bold text-slate-900">{mod.name}</h2>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          v{mod.version}
                        </span>
                        {isZipModule ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-50 text-slate-900 border border-slate-200">
                            ZIP Installé
                          </span>
                        ) : mod.isCore ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                            Core
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-50 text-slate-900 border border-slate-200">
                            Module
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                        {mod.technicalName || mod.id} · {mod.author}
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                        {mod.description}
                      </p>
                    </div>
                  </div>

                  {/* Enable toggle switch */}
                  <button
                    type="button"
                    onClick={() => handleToggle(mod.id)}
                    className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors shrink-0 ${
                      mod.enabled ? 'bg-slate-900' : 'bg-slate-300'
                    }`}
                    title={mod.enabled ? 'Désactiver le module' : 'Activer le module'}
                  >
                    <div
                      className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                        mod.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Registered Hooks & Actions */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-400 font-mono">Hooks :</span>
                    {mod.hooks.map((h) => (
                      <span
                        key={h}
                        className="text-[10px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded"
                      >
                        {h}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    {mod.enabled &&
                      onOpenComptabilite &&
                      (mod.id === 'mod_comptabilite' ||
                        mod.technicalName === 'savapp_comptabilite' ||
                        mod.hooks.includes('displayComptabiliteModule')) && (
                        <button
                          type="button"
                          onClick={onOpenComptabilite}
                          className="flex items-center gap-1 text-[11px] font-semibold text-slate-900 hover:text-slate-900"
                        >
                          <PackagePlus className="w-3 h-3" />
                          <span>Ouvrir</span>
                        </button>
                      )}

                    {mod.enabled &&
                      onOpenInterventions &&
                      (mod.id === 'mod_interventions' ||
                        mod.technicalName === 'savapp_interventions' ||
                        mod.hooks.includes('displayInterventionsModule')) && (
                        <button
                          type="button"
                          onClick={onOpenInterventions}
                          className="flex items-center gap-1 text-[11px] font-semibold text-slate-900 hover:text-slate-900"
                        >
                          <PackagePlus className="w-3 h-3" />
                          <span>Ouvrir</span>
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => openConfigModal(mod)}
                      className="flex items-center gap-1 text-[11px] font-medium text-slate-700 hover:text-slate-900"
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Configurer</span>
                    </button>

                    {canUninstall && (
                      confirmUninstallId === mod.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUninstallModule(mod)}
                            className="text-[11px] font-semibold text-rose-600 hover:text-rose-800"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUninstallId(null)}
                            className="text-[11px] text-slate-400 hover:text-slate-600"
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmUninstallId(mod.id)}
                          className="flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-800"
                          title="Supprimer le module et tout son code sur le disque"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Supprimer</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </ForgeSpotlightCard>
            );
          })}
        </div>
      ) : (
        /* Hooks Pipeline Inspector + Live Execution Log */
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pipeline des Points d'Accroche Événementiels (Hooks Registry)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Visualisation des écouteurs déclenchés lors des cycles de vie SAV (Prise en charge, Diagnostic, Facturation, Caisse POS).
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {allHooks.map((hookName) => {
                const hookingModules = modules.filter(
                  (m) => m.enabled && m.hooks.includes(hookName)
                );
                return (
                  <div
                    key={hookName}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <FileCode className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="font-mono font-bold text-slate-900">{hookName}</span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-slate-500 text-[11px]">Attaché à :</span>
                      {hookingModules.length === 0 ? (
                        <span className="text-slate-400 italic">Aucun module actif</span>
                      ) : (
                        hookingModules.map((m) => (
                          <span
                            key={m.id}
                            className="font-medium bg-white border border-slate-200 px-2 py-0.5 rounded shadow-2xs text-slate-800 text-[11px]"
                          >
                            {m.name}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-slate-700" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Journal d'Exécution des Hooks (Hook::exec)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Traces temps réel des appels de hooks déclenchés par vos tickets, factures et ventes POS.
                  </p>
                </div>
              </div>
              {hookLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    api.clearHookLogs();
                    refreshHookLogs();
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Vider le journal
                </button>
              )}
            </div>

            {hookLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                Aucun événement hook enregistré pour le moment. Créez un ticket, émettez une facture ou passez une vente POS pour observer les hooks actifs.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {hookLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-slate-900">{log.hookName}</span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-slate-900">{log.moduleName}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">{log.details}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      {new Date(log.timestamp).toLocaleString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PrestaShop-style ZIP Module Upload Modal */}
      {showZipModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                  <FolderArchive className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Installer un module au format .zip
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Importez une archive contenant un fichier manifest.json (style PrestaShop)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowZipModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleSelectZipFile(file);
                    e.target.value = '';
                  }
                }}
              />

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleSelectZipFile(file);
                }}
                onClick={() => zipInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-slate-900 bg-slate-50'
                    : 'border-slate-300 bg-slate-50 hover:bg-slate-100/70'
                }`}
              >
                <Upload className="w-7 h-7 text-slate-700 mx-auto mb-2" />
                <div className="font-semibold text-slate-800">
                  {selectedZipFile
                    ? selectedZipFile.name
                    : 'Glissez-déposez votre fichier .zip ici ou cliquez pour parcourir'}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Taille max : 10 Mo · Format attendu : <code className="font-mono">mon_module.zip</code> avec <code className="font-mono">manifest.json</code>
                </p>
              </div>

              {zipInspecting && (
                <div className="p-3 rounded-lg bg-slate-100 text-slate-600 text-center font-medium">
                  Analyse et vérification de sécurité de l'archive .zip...
                </div>
              )}

              {zipInspection && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 text-sm">{zipInspection.name}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-900">
                      v{zipInspection.version}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Dossier cible : /modules/{zipInspection.technicalName}/ · Auteur : {zipInspection.author}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{zipInspection.description}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {zipInspection.hooks.map((h) => (
                      <span
                        key={h}
                        className="text-[10px] font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded text-slate-700"
                      >
                        {h}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500 pt-1">
                    {zipInspection.filesCount} fichier(s) vérifié(s) : {zipInspection.files.slice(0, 5).join(', ')}
                    {zipInspection.filesCount > 5 ? '…' : ''}
                  </div>
                </div>
              )}

              {zipFeedback && (
                <div
                  className={`p-3 rounded-xl border space-y-1 ${
                    zipFeedback.type === 'success'
                      ? 'bg-slate-50 border-slate-200 text-slate-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {zipFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{zipFeedback.message}</span>
                  </div>
                  {zipFeedback.unpackDir && (
                    <div className="text-[11px] font-mono text-slate-900 pl-5">
                      Sas de décompression : {zipFeedback.unpackDir}/
                    </div>
                  )}
                  {zipFeedback.files && zipFeedback.files.length > 0 && (
                    <div className="text-[11px] font-mono text-slate-900 pl-5">
                      Fichiers extraits : {zipFeedback.files.join(', ')}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleDownloadSampleZip}
                  className="text-slate-700 hover:text-slate-900 font-medium underline"
                >
                  Télécharger un module exemple .zip
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowZipModal(false)}
                    className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg font-medium"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    disabled={!selectedZipFile || !zipInspection || zipInstalling}
                    onClick={handleInstallZip}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-lg font-semibold flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{zipInstalling ? 'Installation...' : 'Installer le module'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Module Configuration Modal (Editable) */}
      <AnimatePresence>
      {configModule && (
        <ForgeModalShell
          onClose={() => setConfigModule(null)}
          panelClassName="max-w-lg"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Configuration : {configModule.name}
              </h2>
              <span className="text-xs text-slate-500 font-mono">
                v{configModule.version} · Auteur: {configModule.author}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConfigModule(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSaveConfig} className="p-6 space-y-4 text-xs">
            <div className="space-y-3">
              {Object.keys(draftConfig).length === 0 ? (
                <p className="text-slate-500 italic">Ce module ne nécessite aucun paramètre supplémentaire.</p>
              ) : (
                Object.entries(draftConfig).map(([key, value], idx) => {
                  const label = CONFIG_KEY_LABELS[key] || key;
                  const animProps = {
                    initial: { opacity: 0, y: 8 },
                    animate: { opacity: 1, y: 0 },
                    transition: {
                      duration: 0.24,
                      delay: Math.min(idx * 0.04, 0.28),
                      ease: FORGE_EASE,
                    },
                  };
                  if (key === 'provider') {
                    return (
                      <motion.div key={key} {...animProps}>
                        <label className="block font-semibold text-slate-600 mb-1">{label}</label>
                        <input
                          type="text"
                          disabled
                          value={String(value)}
                          className="w-full p-2 rounded-lg border border-slate-200 bg-slate-100 text-slate-500 font-mono"
                        />
                      </motion.div>
                    );
                  }
                  if (typeof value === 'boolean') {
                    return (
                      <motion.label
                        key={key}
                        {...animProps}
                        className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl border border-slate-200 cursor-pointer transition-colors"
                      >
                        <span className="font-semibold text-slate-800">{label}</span>
                        <span className="relative inline-flex items-center">
                          <input
                            type="checkbox"
                            checked={Boolean(value)}
                            onChange={(e) =>
                              setDraftConfig((prev) => ({ ...prev, [key]: e.target.checked }))
                            }
                            className="sr-only"
                          />
                          <span
                            className={`w-10 h-5.5 flex items-center rounded-full p-0.5 transition-colors duration-200 ${
                              value ? 'bg-[var(--forge-accent,#2563eb)]' : 'bg-slate-300'
                            }`}
                          >
                            <motion.span
                              layout
                              transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                              className={`bg-white w-4 h-4 rounded-full shadow-sm ${
                                value ? 'ml-auto' : 'mr-auto'
                              }`}
                            />
                          </span>
                        </span>
                      </motion.label>
                    );
                  }
                  if (typeof value === 'number') {
                    return (
                      <motion.div key={key} {...animProps}>
                        <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                        <input
                          type="number"
                          value={value}
                          onChange={(e) =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              [key]: parseFloat(e.target.value) || 0,
                            }))
                          }
                          className="w-full p-2 rounded-lg border border-slate-300 font-mono"
                        />
                      </motion.div>
                    );
                  }
                  return (
                    <motion.div key={key} {...animProps}>
                      <label className="block font-semibold text-slate-700 mb-1">{label}</label>
                      <input
                        type={key.toLowerCase().includes('key') ? 'password' : 'text'}
                        value={String(value ?? '')}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="w-full p-2 rounded-lg border border-slate-300 font-mono"
                      />
                    </motion.div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfigModule(null)}
                className="btn-secondary"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn-primary"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer</span>
              </button>
            </div>
          </form>
        </ForgeModalShell>
      )}
      </AnimatePresence>

    </div>
  );
};
