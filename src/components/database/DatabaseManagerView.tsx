/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { DatabaseConfig, DatabaseEngine, DatabaseTableInfo, SqlExportOptions } from '@/src/types';
import { api } from '@/src/services/api';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  Database,
  Server,
  Download,
  RefreshCw,
  Table,
  CheckCircle2,
  HardDrive,
  Layers,
  RotateCcw,
  Code,
  Check,
  Upload,
  AlertCircle,
  FileText,
  FileCheck2,
  ShieldCheck,
  Zap,
  BookOpen,
  KeyRound,
  Sliders,
  Copy,
  Sparkles,
  Filter,
  ArrowDownToLine,
  ArrowUpFromLine,
  Unplug,
  Trash2,
  Lock,
  Unlock,
  AlertTriangle,
  X,
  FolderOpen,
} from 'lucide-react';

export const DatabaseManagerView: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'hosting' | 'export_sql' | 'tables'>('hosting');
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>(() => api.getDatabaseConfig());
  const [tables, setTables] = useState<DatabaseTableInfo[]>(() => api.getDatabaseTables());
  const [selectedTable, setSelectedTable] = useState<DatabaseTableInfo>(tables[0]);
  const [syncTick, setSyncTick] = useState(0);

  // Formatted SQL Export States
  const [exportOptions, setExportOptions] = useState<SqlExportOptions>({
    targetHost: 'ovh',
    databaseName: dbConfig.database || 'savapp_production',
    tablePrefix: dbConfig.prefix || 'sav_',
    includeDropTable: true,
    includeCreateDb: false,
    batchInserts: true,
    engine: 'InnoDB',
    charset: 'utf8mb4',
    collation: 'utf8mb4_unicode_ci',
    tablesToExport: {
      clients: true,
      tickets: true,
      inventory: true,
      users: true,
      config: true,
      zReports: true,
      auditLogs: true,
      catalogs: true,
      modules: true,
    },
  });

  const [showLiveSqlPreview, setShowLiveSqlPreview] = useState(false);
  const [copiedCustomSql, setCopiedCustomSql] = useState(false);

  // Live Local Storage / Synced Record Counts
  const localStats = useMemo(() => {
    void syncTick;
    return {
      clients: api.getClients().length,
      tickets: api.getTickets().length,
      invoices: api.getInvoices().length,
      devis: api.getDevisList().length,
      expenses: api.getExpenses().length,
      inventory: api.getInventory().length,
      auditLogs: api.getAuditLogs().length,
      users: api.getUsers().length,
      modules: api.getModules().length,
      salesCount: api.getPosSalesHistory().length || api.getZReport().salesCount,
      catalogsCount: api.getCategories().length + api.getBrands().length + api.getAccessories().length,
    };
  }, [syncTick]);

  // Testing & Sync Action States
  const [isTesting, setIsTesting] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isPulling, setIsPulling] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    version?: string;
    latencyMs?: number;
    tableCount?: number;
  } | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [isInitializing, setIsInitializing] = useState(false);
  const [initResult, setInitResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isSaved, setIsSaved] = useState(false);

  const [dbStatus, setDbStatus] = useState<{
    connected: boolean;
    engine?: string;
    lastSyncedAt?: string;
    isSyncing?: boolean;
  }>(() => ({
    connected: Boolean(api.getDatabaseConfig().isConnected),
    engine: api.getDatabaseConfig().engine,
    lastSyncedAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    isSyncing: false,
  }));

  const checkDbStatus = React.useCallback(async () => {
    try {
      setDbStatus((prev) => ({ ...prev, isSyncing: true }));
      const res = await api.getDatabaseStatus();
      setDbStatus({
        connected: Boolean(res?.connected),
        engine: res?.engine,
        lastSyncedAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        isSyncing: false,
      });
    } catch {
      setDbStatus((prev) => ({ ...prev, connected: false, isSyncing: false }));
    }
  }, []);

  useEffect(() => {
    api.refreshServerDatabaseStatus().then(() => {
      setDbConfig(api.getDatabaseConfig());
      const updatedTables = api.getDatabaseTables();
      setTables(updatedTables);
      setSyncTick((t) => t + 1);
    });
    checkDbStatus();
    const interval = setInterval(checkDbStatus, 30000);
    const onSynced = () => {
      const cfg = api.getDatabaseConfig();
      setDbConfig(cfg);
      const updatedTables = api.getDatabaseTables();
      setTables(updatedTables);
      setSyncTick((t) => t + 1);
      setDbStatus({
        connected: Boolean(cfg.isConnected),
        engine: cfg.engine,
        lastSyncedAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        isSyncing: false,
      });
    };
    window.addEventListener('savapp-db-synced', onSynced);
    return () => {
      clearInterval(interval);
      window.removeEventListener('savapp-db-synced', onSynced);
    };
  }, [checkDbStatus]);

  // SQL Dump & Restore States
  const [showSqlDumpPreview, setShowSqlDumpPreview] = useState(false);
  const [copiedDump, setCopiedDump] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [dbParamsUnlocked, setDbParamsUnlocked] = useState(false);
  const [showDbUnlockConfirm, setShowDbUnlockConfirm] = useState(false);
  const [pasteSqlText, setPasteSqlText] = useState('');
  const [restoreMessage, setRestoreMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    stats?: { clients: number; tickets: number; inventory: number; users: number; modules: number };
  } | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Formatted SQL generated preview text
  const generatedSqlDump = useMemo(() => {
    return api.generateFormattedSqlDump(exportOptions);
  }, [exportOptions]);

  const generatedSqlLinesCount = useMemo(() => {
    return generatedSqlDump.split('\n').length;
  }, [generatedSqlDump]);

  const generatedSqlSizeKb = useMemo(() => {
    return (new Blob([generatedSqlDump]).size / 1024).toFixed(1);
  }, [generatedSqlDump]);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    setSyncFeedback(null);
    try {
      const res = await api.testDatabaseConnection(dbConfig);
      setTestResult({
        success: res.success,
        message: res.message,
        version: res.version,
        latencyMs: res.latencyMs,
        tableCount: res.tableCount,
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Impossible de contacter le serveur MySQL distant.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleConnectAndSync = async () => {
    setIsConnecting(true);
    setSyncFeedback(null);
    setTestResult(null);
    try {
      const res = await api.connectToDatabase(dbConfig, {
        initIfMissing: true,
        pullExisting: true,
      });
      if (res.success) {
        setDbConfig(api.getDatabaseConfig());
        setTables(api.getDatabaseTables());
        setSyncTick((t) => t + 1);
        setSyncFeedback({
          type: 'success',
          message: `${res.message} (${res.version || 'MySQL/MariaDB'}) — Données synchronisées.`,
        });
      } else {
        setSyncFeedback({
          type: 'error',
          message: res.message || 'Connexion à la base de données refusée.',
        });
      }
    } catch (err: any) {
      setSyncFeedback({
        type: 'error',
        message: err?.message || 'Erreur réseau lors de la connexion.',
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePullFromDb = async () => {
    setIsPulling(true);
    setSyncFeedback(null);
    try {
      const res = await api.pullFromDatabase();
      if (res.success) {
        setDbConfig(api.getDatabaseConfig());
        setTables(api.getDatabaseTables());
        setSyncTick((t) => t + 1);
        setSyncFeedback({
          type: 'success',
          message: 'Données chargées depuis la base MySQL/MariaDB avec succès.',
        });
      } else {
        setSyncFeedback({ type: 'error', message: res.message || 'Erreur lors du chargement.' });
      }
    } finally {
      setIsPulling(false);
    }
  };

  const handlePushToDb = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await api.syncToDatabase();
      if (res.success) {
        setDbConfig(api.getDatabaseConfig());
        setSyncTick((t) => t + 1);
        setSyncFeedback({
          type: 'success',
          message: 'Toutes les données locales ont été envoyées vers la base SQL distante.',
        });
      } else {
        setSyncFeedback({ type: 'error', message: res.message || 'Erreur lors de la synchronisation.' });
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDisconnectDb = async () => {
    await api.disconnectDatabase();
    setDbConfig(api.getDatabaseConfig());
    setSyncFeedback({
      type: 'success',
      message: 'Base de données déconnectée. Reconnectez une base SQL pour utiliser l’application.',
    });
  };

  const handleResetRemoteDb = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await api.resetRemoteDatabase();
      if (!res.success) {
        setConfirmPurge(false);
        setSyncFeedback({
          type: 'error',
          message: res.message || 'Impossible de réinitialiser la base SQL.',
        });
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleInitializeSchema = async () => {
    setIsInitializing(true);
    setInitResult(null);
    try {
      const res = await api.initRemoteDatabaseSchema(dbConfig);
      setInitResult({ success: res.success, message: res.message });
      const updatedTables = api.getDatabaseTables();
      setTables(updatedTables);
      setSyncTick((t) => t + 1);
    } catch (err: any) {
      setInitResult({ success: false, message: `Erreur d'initialisation : ${err.message}` });
    } finally {
      setIsInitializing(false);
    }
  };

  const handleSaveConfig = () => {
    api.saveDatabaseConfig(dbConfig);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  // Download Formatted SQL Dump for OVH / Hostinger
  const handleDownloadCustomDump = () => {
    const dumpContent = api.generateFormattedSqlDump(exportOptions);
    const blob = new Blob([dumpContent], { type: 'application/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeDbName = (exportOptions.databaseName || 'savapp').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `savapp_export_${exportOptions.targetHost}_${safeDbName}_${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = () => {
    const jsonContent = api.exportFullJSONBackup();
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `savapp_backup_complet_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCustomDump = () => {
    navigator.clipboard.writeText(generatedSqlDump);
    setCopiedCustomSql(true);
    setTimeout(() => setCopiedCustomSql(false), 2000);
  };

  const handleDownloadDump = () => {
    const dumpContent = api.generateSqlDump();
    const blob = new Blob([dumpContent], { type: 'application/sql' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `savapp_mysql_ovh_hostinger_${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyDump = () => {
    navigator.clipboard.writeText(api.generateSqlDump());
    setCopiedDump(true);
    setTimeout(() => setCopiedDump(false), 2000);
  };

  const triggerRestoreFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      executeRestore(content);
    };
    reader.readAsText(file);
  };

  const executeRestore = async (rawText: string) => {
    const result = api.restoreDatabaseFromDump(rawText);
    if (result.success) {
      const updatedConfig = api.getDatabaseConfig();
      const updatedTables = api.getDatabaseTables();
      setDbConfig(updatedConfig);
      setTables(updatedTables);
      setSelectedTable(updatedTables[0]);
      setSyncTick((t) => t + 1);
      if (updatedConfig.isConnected) {
        const syncRes = await api.syncToDatabase();
        setSyncFeedback(
          syncRes.success
            ? { type: 'success', message: 'Sauvegarde restaurée et synchronisée vers la base de données distante.' }
            : { type: 'error', message: syncRes.message || 'Restauration locale OK, mais échec de la synchronisation SQL.' }
        );
      }
      setRestoreMessage({
        type: 'success',
        text: result.message,
        stats: result.stats,
      });
      setShowRestoreModal(false);
      setPasteSqlText('');
    } else {
      setRestoreMessage({
        type: 'error',
        text: result.message,
      });
    }
  };

  const toggleAllTables = (selectAll: boolean) => {
    setExportOptions((prev) => ({
      ...prev,
      tablesToExport: {
        clients: selectAll,
        tickets: selectAll,
        inventory: selectAll,
        users: selectAll,
        config: selectAll,
        zReports: selectAll,
        auditLogs: selectAll,
        catalogs: selectAll,
        modules: selectAll,
      },
    }));
  };

  const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);

  return (
    <div className="space-y-6">
      {/* Hidden File Input for .sql / .json restore */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".sql,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            triggerRestoreFile(file);
            e.target.value = '';
          }
        }}
      />

      {/* Top Header */}
      <PageHeader
        tab="database"
        actions={
          <button
            type="button"
            onClick={checkDbStatus}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors shrink-0 cursor-pointer ${
              dbStatus.isSyncing
                ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                : dbStatus.connected
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
            }`}
            title={dbStatus.connected ? `Base de données active (${dbStatus.engine || 'SQL'}) — Synchronisé à ${dbStatus.lastSyncedAt} (cliquer pour vérifier)` : 'Base de données déconnectée (cliquer pour vérifier)'}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                dbStatus.isSyncing
                  ? 'bg-amber-500 animate-ping'
                  : dbStatus.connected
                  ? 'bg-emerald-500 ring-2 ring-emerald-500/20'
                  : 'bg-rose-500'
              }`}
            />
            <span>{dbStatus.isSyncing ? 'Synchro en cours...' : dbStatus.connected ? `DB OK (Sync ${dbStatus.lastSyncedAt})` : 'DB KO (Hors ligne)'}</span>
          </button>
        }
      />

      {/* Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-slate-200/80 px-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
        <button
          type="button"
          onClick={() => setActiveTab('hosting')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'hosting'
              ? 'border-slate-900 text-slate-700 bg-slate-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Server className="w-4 h-4" />
          <span>Connexion Base</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('export_sql')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'export_sql'
              ? 'border-slate-900 text-slate-700 bg-slate-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Sparkles className="w-4 h-4 text-slate-600" />
          <span>Export / Import</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tables')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'tables'
              ? 'border-slate-900 text-slate-700 bg-slate-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Table className="w-4 h-4" />
          <span>Schéma Relationnel & Tables ({tables.length})</span>
        </button>

      </div>

      {/* Restoration Notification Banner */}
      {restoreMessage && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
            restoreMessage.type === 'success'
              ? 'bg-slate-50 border-slate-200 text-slate-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {restoreMessage.type === 'success' ? (
              <FileCheck2 className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold text-sm">{restoreMessage.text}</div>
              {restoreMessage.stats && (
                <div className="text-xs text-slate-900 mt-1 flex flex-wrap gap-3 font-mono">
                  <span><strong>{restoreMessage.stats.tickets}</strong> dossiers SAV</span>
                  <span><strong>{restoreMessage.stats.clients}</strong> clients</span>
                  <span><strong>{restoreMessage.stats.inventory}</strong> pièces atelier & boutique</span>
                  <span><strong>{restoreMessage.stats.modules}</strong> modules actifs</span>
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRestoreMessage(null)}
            className="text-xs font-bold text-slate-500 hover:text-slate-800"
          >
            ×
          </button>
        </div>
      )}

      {/* Restore Modal / Direct Paste */}
      {showRestoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-slate-700" />
                <h3 className="font-bold text-slate-900 text-base">Restaurer une sauvegarde SQL</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRestoreModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ×
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Sélectionnez un fichier <strong>.sql</strong> exporté depuis sav.app ou phpMyAdmin, ou collez le script SQL ci-dessous pour restaurer l'intégralité des données :
            </p>

            <button
              type="button"
              onClick={() => {
                fileInputRef.current?.click();
                setShowRestoreModal(false);
              }}
              className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 border-2 border-dashed border-slate-300 rounded-xl text-center text-xs font-semibold text-slate-700 transition-colors flex items-center justify-center gap-2"
            >
              <FolderOpen className="w-4 h-4 text-slate-600" />
              <span>Choisir un fichier .sql sur votre ordinateur</span>
            </button>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ou collez le contenu du dump SQL :
              </label>
              <textarea
                rows={6}
                value={pasteSqlText}
                onChange={(e) => setPasteSqlText(e.target.value)}
                placeholder="-- savapp_SNAPSHOT_START:ey... ou INSERT INTO sav_clients..."
                className="w-full text-xs font-mono p-3 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowRestoreModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={!pasteSqlText.trim()}
                onClick={() => executeRestore(pasteSqlText)}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
              >
                Restaurer les Données
              </button>
            </div>
          </div>
        </div>
      )}

      {showDbUnlockConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Voulez-vous vraiment changer de base de données ?
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    À connaître avant d&apos;accéder aux paramètres de connexion
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDbUnlockConfirm(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-700 leading-relaxed bg-slate-50/70 border border-slate-200/80 rounded-xl p-4">
              <p className="font-semibold text-slate-900">
                Points importants à vérifier avant de continuer :
              </p>
              <ul className="space-y-1.5 list-disc pl-4 text-slate-700">
                <li>
                  <strong>Sauvegarde préalable recommandée :</strong> exportez d&apos;abord vos données (SQL ou JSON) depuis l&apos;onglet <strong>Export / Import</strong> pour éviter toute perte.
                </li>
                <li>
                  <strong>Impact sur la connexion active :</strong> modifier l&apos;hôte, la base ou les identifiants bascule l&apos;application vers un autre stockage et interrompt la synchronisation actuelle.
                </li>
                <li>
                  <strong>Prérequis techniques :</strong> munissez-vous de vos identifiants SQL exacts (hôte, port, nom de base, utilisateur, mot de passe) et vérifiez que le préfixe des tables (ex. <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">sav_</code>) correspond si vous reprenez une base existante.
                </li>
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDbUnlockConfirm(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Annuler et garder verrouillé</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDbParamsUnlocked(true);
                  setShowDbUnlockConfirm(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-xs transition-colors"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Oui, j&apos;ai compris — Déverrouiller</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 0: EXPORTER DONNÉES LOCALES (FORMATTED SQL DUMP EXPORTER)
      ========================================================================= */}
      {activeTab === 'export_sql' && (
        <div className="space-y-6">
          {/* Header Summary Card */}
          <div className="p-6 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-900 text-white rounded-2xl shadow-md border border-slate-800 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-500/20 text-slate-300 text-[11px] font-semibold mb-2 border border-slate-400/30">
                  <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                  <span>Export Direct depuis le Stockage Local (LocalStorage)</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Export &amp; Import de Base de Données
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  Exportez ou restaurez vos données (clients, dossiers SAV, stocks et journaux NF525) au format <strong>SQL</strong> ou <strong>JSON</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div className="inline-flex items-center rounded-xl border border-slate-700/80 bg-slate-800/90 shadow-sm overflow-hidden divide-x divide-slate-700/80">
                  <button
                    type="button"
                    onClick={handleDownloadCustomDump}
                    className="flex items-center justify-center gap-2 px-3.5 py-2.5 hover:bg-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    title="Exporter les données dans un dump SQL formaté pour OVH ou Hostinger"
                  >
                    <Download className="w-4 h-4 text-slate-300" />
                    <span>Exporter Dump SQL Formaté</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJsonBackup}
                    className="flex items-center justify-center gap-2 px-3.5 py-2.5 hover:bg-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    title="Exporter l'intégralité des données et paramètres en JSON pour migration rapide"
                  >
                    <FileCheck2 className="w-4 h-4 text-slate-300" />
                    <span>Exporter JSON (.json)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2 px-3.5 py-2.5 hover:bg-slate-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    title="Importer et restaurer une sauvegarde .sql ou .json"
                  >
                    <Upload className="w-4 h-4 text-slate-300" />
                    <span>Restaurer (.sql / .json)</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyCustomDump}
                  className="flex items-center justify-center gap-2 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold border border-slate-700/80 transition-all cursor-pointer"
                >
                  {copiedCustomSql ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedCustomSql ? 'Copié !' : 'Copier SQL'}</span>
                </button>
              </div>
            </div>

            {/* Live Data Badges Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-9 gap-2.5 pt-2 border-t border-slate-800/80">
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Clients RGPD</span>
                <span className="text-base font-bold text-white font-mono">{localStats.clients}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Dossiers SAV</span>
                <span className="text-base font-bold text-slate-500 font-mono">{localStats.tickets}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Factures</span>
                <span className="text-base font-bold text-slate-300 font-mono">{localStats.invoices}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Devis</span>
                <span className="text-base font-bold text-slate-300 font-mono">{localStats.devis}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Pièces & Stock</span>
                <span className="text-base font-bold text-slate-500 font-mono">{localStats.inventory}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Ventes Caisse</span>
                <span className="text-base font-bold text-slate-500 font-mono">{localStats.salesCount}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Audit NF525</span>
                <span className="text-base font-bold text-slate-300 font-mono">{localStats.auditLogs}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Utilisateurs</span>
                <span className="text-base font-bold text-slate-200 font-mono">{localStats.users}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Référentiel</span>
                <span className="text-base font-bold text-slate-300 font-mono">{localStats.catalogsCount}</span>
              </div>
            </div>
          </div>

          {/* Configuration Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Preset & Formatting Parameters (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-6">
              {/* Database & Table Prefix Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nom de la Base Cible
                  </label>
                  <input
                    type="text"
                    value={exportOptions.databaseName}
                    onChange={(e) => setExportOptions({ ...exportOptions, databaseName: e.target.value })}
                    placeholder="ex: u123456789_savapp ou nom_base"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Utilisé dans les commentaires d'en-tête et noms de fichier
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Préfixe des Tables
                  </label>
                  <input
                    type="text"
                    value={exportOptions.tablePrefix}
                    onChange={(e) => setExportOptions({ ...exportOptions, tablePrefix: e.target.value })}
                    placeholder="sav_"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Ex: <code>sav_clients</code>, <code>sav_tickets</code>
                  </span>
                </div>
              </div>

              {/* SQL Directives Toggles */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <span className="text-xs font-bold text-slate-800 block">
                  Directives & Optimisations SQL :
                </span>

                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg hover:bg-slate-50 cursor-pointer border border-slate-200">
                    <input
                      type="checkbox"
                      checked={exportOptions.batchInserts}
                      onChange={(e) => setExportOptions({ ...exportOptions, batchInserts: e.target.checked })}
                      className="w-4 h-4 text-slate-700 rounded border-slate-300 mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-800 block">
                        Insérer par lots groupés (Batch INSERT - 50 lignes par requête)
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        Recommandé pour OVH & Hostinger : réduit la taille du fichier et accélère l'import phpMyAdmin de plus de 80%.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg hover:bg-slate-50 cursor-pointer border border-slate-200">
                    <input
                      type="checkbox"
                      checked={exportOptions.includeDropTable}
                      onChange={(e) => setExportOptions({ ...exportOptions, includeDropTable: e.target.checked })}
                      className="w-4 h-4 text-slate-700 rounded border-slate-300 mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-800 block">
                        Générer <code>DROP TABLE IF EXISTS</code>
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        Supprime les anciennes tables éventuelles avant de réinsérer les données fraîches.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg hover:bg-slate-50 cursor-pointer border border-slate-200">
                    <input
                      type="checkbox"
                      checked={exportOptions.includeCreateDb}
                      onChange={(e) => setExportOptions({ ...exportOptions, includeCreateDb: e.target.checked })}
                      className="w-4 h-4 text-slate-700 rounded border-slate-300 mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-800 block">
                        Générer <code>CREATE DATABASE IF NOT EXISTS</code> & <code>USE</code>
                      </span>
                      <span className="text-[11px] text-slate-500 block">
                        Laissez décoché si votre base est déjà créée dans votre espace hébergeur (cas le plus courant sur hébergement mutualisé).
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Right Column: Tables to Export Selection (5 cols) */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <Filter className="w-4 h-4 text-slate-700" />
                    <span>2. Tables à Inclure dans l'Export</span>
                  </h3>
                  <span className="text-[11px] text-slate-500">Sélectionnez les données à exporter</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleAllTables(true)}
                    className="text-[11px] text-slate-700 hover:text-slate-900 font-semibold"
                  >
                    Tout cocher
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => toggleAllTables(false)}
                    className="text-[11px] text-slate-500 hover:text-slate-700"
                  >
                    Décocher
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {[
                  {
                    key: 'clients' as const,
                    label: 'Clients & Consentements RGPD',
                    count: localStats.clients,
                    desc: 'Coordonnées, adresses, fidélité et statuts RGPD',
                  },
                  {
                    key: 'tickets' as const,
                    label: 'Dossiers SAV & Diagnostics',
                    count: localStats.tickets,
                    desc: 'Appareils, pannes, devis, signatures et historique',
                  },
                  {
                    key: 'inventory' as const,
                    label: 'Stock Pièces Atelier & Boutique',
                    count: localStats.inventory,
                    desc: 'Pièces détachées, tarifs HT/TTC, stocks et seuils',
                  },
                  {
                    key: 'zReports' as const,
                    label: 'Encaissements Caisse & Clôtures Z',
                    count: localStats.salesCount,
                    desc: 'Journaux de caisse, TVA et clôtures quotidiennes',
                  },
                  {
                    key: 'auditLogs' as const,
                    label: 'Piste d\'Audit NF525 Scellée',
                    count: localStats.auditLogs,
                    desc: 'Traçabilité inaltérable avec chaînage SHA-256',
                  },
                  {
                    key: 'users' as const,
                    label: 'Comptes Utilisateurs & Techniciens',
                    count: localStats.users,
                    desc: 'Directeur, techniciens et réceptionnistes',
                  },
                  {
                    key: 'catalogs' as const,
                    label: 'Référentiels & Catalogues Modèles',
                    count: localStats.catalogsCount,
                    desc: 'Marques, modèles exacts et accessoires',
                  },
                  {
                    key: 'config' as const,
                    label: 'Paramètres du Magasin & TVA',
                    count: 9,
                    desc: 'Taux TVA 20%, frais de prise en charge et flags',
                  },
                  {
                    key: 'modules' as const,
                    label: 'Extensions & Modules Actifs',
                    count: localStats.modules,
                    desc: 'Configuration des plugins et hooks',
                  },
                ].map((item) => {
                  const isChecked = exportOptions.tablesToExport[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start justify-between p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        isChecked
                          ? 'border-slate-200 bg-slate-50/40'
                          : 'border-slate-200 bg-slate-50 opacity-60'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setExportOptions({
                              ...exportOptions,
                              tablesToExport: {
                                ...exportOptions.tablesToExport,
                                [item.key]: e.target.checked,
                              },
                            })
                          }
                          className="w-4 h-4 text-slate-700 rounded border-slate-300 mt-0.5"
                        />
                        <div>
                          <span className="text-xs font-bold text-slate-800 block">
                            {item.label}
                          </span>
                          <span className="text-[10px] text-slate-500 block leading-tight">
                            {item.desc}
                          </span>
                        </div>
                      </div>

                      <span className="font-mono text-xs font-bold text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 shrink-0">
                        {item.count}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Action & Preview Control Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleDownloadCustomDump}
                className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-sm transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger le Dump SQL Formaté (.sql)</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCustomDump}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors"
              >
                {copiedCustomSql ? <Check className="w-4 h-4 text-slate-700" /> : <Copy className="w-4 h-4 text-slate-600" />}
                <span>{copiedCustomSql ? 'SQL Copié !' : 'Copier'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLiveSqlPreview(!showLiveSqlPreview)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors"
              >
                <Code className="w-4 h-4 text-slate-600" />
                <span>{showLiveSqlPreview ? 'Masquer Aperçu' : 'Voir Aperçu Direct'}</span>
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
              <span>{generatedSqlLinesCount} lignes SQL générées</span>
              <span aria-hidden="true">·</span>
              <span>~{generatedSqlSizeKb} Ko</span>
            </div>
          </div>

          {/* Live Code Preview Drawer */}
          {showLiveSqlPreview && (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 shadow-inner space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-mono text-xs text-slate-400">
                  // Aperçu du Script SQL généré pour {exportOptions.targetHost.toUpperCase()} ({exportOptions.databaseName})
                </span>
                <button
                  type="button"
                  onClick={handleCopyCustomDump}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-mono"
                >
                  {copiedCustomSql ? <Check className="w-3 h-3 text-slate-500" /> : <Code className="w-3 h-3" />}
                  <span>{copiedCustomSql ? 'Copié !' : 'Copier Tout'}</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-500 overflow-x-auto max-h-96 whitespace-pre leading-relaxed">
                {generatedSqlDump}
              </pre>
            </div>
          )}

          {/* Step-by-Step phpMyAdmin Import Reminder Card */}
          <div className="p-5 bg-slate-50/60 rounded-2xl border border-slate-200 text-xs text-slate-900 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
              <BookOpen className="w-4 h-4 text-slate-700" />
              <span>Comment importer ce fichier dans phpMyAdmin sur OVH ou Hostinger ?</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-900/90 leading-relaxed pl-1">
              <li>Téléchargez le fichier <strong>.sql</strong> via le bouton ci-dessus.</li>
              <li>Connectez-vous à votre espace <strong>OVH Web Cloud</strong> ou <strong>Hostinger hPanel</strong> et ouvrez <strong>phpMyAdmin</strong>.</li>
              <li>Dans la colonne de gauche de phpMyAdmin, sélectionnez le nom de votre base de données.</li>
              <li>Cliquez sur l'onglet <strong>Importer</strong> en haut de la page.</li>
              <li>Choisissez le fichier téléchargé et cliquez sur le bouton <strong>Exécuter</strong> en bas de page.</li>
              <li>Vos clients, pièces atelier, dossiers SAV et configurations locales sont immédiatement migrés !</li>
            </ol>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 1: CONFIGURATION HÉBERGEMENT OVH / HOSTINGER (REAL DATABASE)
      ========================================================================= */}
      {activeTab === 'hosting' && (
        <div className="space-y-6">
          {/* Live Connection & Sync Status Banner */}
          {/* Live Connection & Sync Status Banner */}
          <div className="p-5 rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-900 text-white shadow-md flex flex-col xl:flex-row xl:items-center justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3 min-w-0 max-w-full flex-1">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-slate-800 border border-slate-700 text-white">
                <Database className="w-5 h-5 text-slate-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-white break-all sm:break-normal">
                    {dbConfig.isConnected
                      ? `Connecté à ${dbConfig.database} (${dbConfig.host}:${dbConfig.port})`
                      : 'Aucune base de données SQL connectée'}
                  </span>
                  {dbConfig.isConnected && (
                    <span
                      className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                        dbConfig.syncStatus === 'syncing'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : dbConfig.syncStatus === 'error'
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      }`}
                    >
                      {dbConfig.syncStatus === 'syncing'
                        ? 'Synchronisation...'
                        : dbConfig.syncStatus === 'error'
                        ? 'Erreur synchro'
                        : 'Synchro auto active'}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-0.5 text-slate-300 break-words">
                  {dbConfig.isConnected
                    ? `Moteur : ${dbConfig.version || dbConfig.engine} · Dernière synchro : ${
                        dbConfig.lastSyncAt
                          ? new Date(dbConfig.lastSyncAt).toLocaleString('fr-FR')
                          : 'À l\'instant'
                      }`
                    : 'Connectez votre instance Supabase (PostgreSQL) ou votre serveur MySQL / MariaDB ci-dessous.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              {dbConfig.isConnected && (
                <>
                  <button
                    type="button"
                    disabled={isPulling}
                    onClick={handlePullFromDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <ArrowDownToLine className={`w-3.5 h-3.5 text-sky-400 ${isPulling ? 'animate-pulse' : ''}`} />
                    <span>{isPulling ? 'Chargement...' : 'Charger depuis BDD (Pull)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handlePushToDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    <ArrowUpFromLine className={`w-3.5 h-3.5 ${isSyncing ? 'animate-pulse' : ''}`} />
                    <span>{isSyncing ? 'Envoi...' : 'Envoyer vers BDD (Push)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDisconnectDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    <span>Déconnecter</span>
                  </button>
                  {!confirmPurge ? (
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(true)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-amber-400" />
                      <span>Réinitialiser la BDD</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 bg-rose-950/80 border border-rose-800 px-2.5 py-1.5 rounded-lg text-xs max-w-full">
                      <span className="font-semibold text-rose-200">Tout effacer dans Supabase/SQL ?</span>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={handleResetRemoteDb}
                        className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-bold disabled:opacity-50 cursor-pointer"
                      >
                        Oui
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPurge(false)}
                        className="px-2 py-0.5 bg-slate-800 text-slate-200 rounded border border-slate-700 cursor-pointer"
                      >
                        Non
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {syncFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 ${
                syncFeedback.type === 'success'
                  ? 'bg-slate-50 border-slate-200 text-slate-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {syncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-medium">{syncFeedback.message}</span>
            </div>
          )}

          {/* Database Parameters Form (Blurred & Locked by default) */}
          <div className="relative bg-white p-6 rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {!dbParamsUnlocked && (
              <button
                type="button"
                onClick={() => setShowDbUnlockConfirm(true)}
                className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 bg-slate-900/15 backdrop-blur-xs hover:bg-slate-900/20 transition-colors cursor-pointer text-center group"
              >
                <div className="bg-white/95 border border-slate-200 rounded-2xl px-6 py-5 shadow-xl max-w-md space-y-2.5 group-hover:scale-[1.01] transition-transform">
                  <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto shadow-sm">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div className="font-bold text-slate-900 text-sm">
                    Paramètres de la base de données verrouillés
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Cliquez ici si vous souhaitez changer ou reconfigurer la base de données.
                  </p>
                </div>
              </button>
            )}

            <div
              className={`space-y-6 transition-all duration-300 ${
                !dbParamsUnlocked ? 'blur-md select-none pointer-events-none opacity-55' : ''
              }`}
              aria-hidden={!dbParamsUnlocked}
            >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Paramètres de Connexion Base de Données Réelle
                </h3>
                {dbParamsUnlocked && (
                  <button
                    type="button"
                    onClick={() => setDbParamsUnlocked(false)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                    title="Reverrouiller et masquer cette section"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Verrouiller</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                {[
                  { id: 'postgresql', label: 'Supabase / PostgreSQL' },
                  { id: 'mariadb', label: 'MariaDB' },
                  { id: 'mysql', label: 'MySQL' },
                ].map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => {
                      const isPg = eng.id === 'postgresql';
                      setDbConfig((prev) => ({
                        ...prev,
                        engine: eng.id as DatabaseEngine,
                        port: isPg ? (prev.port === 3306 ? 5432 : prev.port) : (prev.port === 5432 || prev.port === 6543 ? 3306 : prev.port),
                        database: isPg ? (prev.database || 'postgres') : (prev.database === 'postgres' ? '' : prev.database),
                        username: isPg ? (prev.username || 'postgres') : (prev.username === 'postgres' ? '' : prev.username),
                      }));
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      dbConfig.engine === eng.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
            </div>

            {dbConfig.engine === 'postgresql' && (
              <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-slate-900">
                  URI de connexion Supabase / PostgreSQL (optionnel — remplace les champs séparés)
                </label>
                <input
                  type="password"
                  value={dbConfig.connectionString || ''}
                  onChange={(e) => setDbConfig({ ...dbConfig, connectionString: e.target.value })}
                  placeholder="postgresql://postgres.votreprojet:MOT_DE_PASSE@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <p className="text-[11px] text-slate-900">
                  Dans Supabase : cliquez sur <strong>Connect</strong> en haut de votre projet, copiez l'URL <strong>Session Pooler</strong> (recommandé pour IPv4) ou <strong>Direct connection</strong>, puis collez-la ici. Aucune variable <code className="font-mono">DB_SSL</code> n'est nécessaire.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Host */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Serveur Hôte SQL {dbConfig.connectionString?.trim() ? '(optionnel si URI)' : '*'}
                </label>
                <input
                  type="text"
                  value={dbConfig.host}
                  onChange={(e) => setDbConfig({ ...dbConfig, host: e.target.value })}
                  placeholder={dbConfig.engine === 'postgresql' ? 'ex: aws-0-eu-central-1.pooler.supabase.com' : 'ex: votrenom.mysql.db ou localhost'}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {dbConfig.engine === 'postgresql'
                    ? 'Supabase : db.xxx.supabase.co ou *.pooler.supabase.com'
                    : <>OVH : <code>xxx.mysql.db</code> · Hostinger : <code>localhost</code></>}
                </span>
              </div>

              {/* Port */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Port SQL *
                </label>
                <input
                  type="number"
                  value={dbConfig.port}
                  onChange={(e) =>
                    setDbConfig({
                      ...dbConfig,
                      port: parseInt(e.target.value, 10) || (dbConfig.engine === 'postgresql' ? 5432 : 3306),
                    })
                  }
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {dbConfig.engine === 'postgresql' ? 'Supabase : 5432 ou 6543 (Pooler)' : 'Standard MySQL : 3306'}
                </span>
              </div>

              {/* Database Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom de la Base de Données {dbConfig.connectionString?.trim() ? '(optionnel si URI)' : '*'}
                </label>
                <input
                  type="text"
                  value={dbConfig.database}
                  onChange={(e) => setDbConfig({ ...dbConfig, database: e.target.value })}
                  placeholder={dbConfig.engine === 'postgresql' ? 'postgres' : 'ex: u123456789_savapp'}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  {dbConfig.engine === 'postgresql' ? 'Par défaut sur Supabase : postgres' : 'Créée au préalable dans votre manager'}
                </span>
              </div>

              {/* Username */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Utilisateur SQL {dbConfig.connectionString?.trim() ? '(optionnel si URI)' : '*'}
                </label>
                <input
                  type="text"
                  value={dbConfig.username}
                  onChange={(e) => setDbConfig({ ...dbConfig, username: e.target.value })}
                  placeholder={dbConfig.engine === 'postgresql' ? 'postgres ou postgres.ref' : 'ex: u123456789_savapp'}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mot de passe de la Base {dbConfig.connectionString?.trim() ? '(optionnel si URI)' : '*'}
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={dbConfig.password || ''}
                    onChange={(e) => setDbConfig({ ...dbConfig, password: e.target.value })}
                    placeholder="••••••••••••"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                  />
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-3 pointer-events-none" />
                </div>
              </div>

              {/* Table Prefix */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Préfixe des Tables
                </label>
                <input
                  type="text"
                  value={dbConfig.prefix}
                  onChange={(e) => setDbConfig({ ...dbConfig, prefix: e.target.value })}
                  placeholder="sav_"
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Ex: <code>sav_tickets</code>, <code>sav_clients</code>
                </span>
              </div>
            </div>

            {/* SSL Option */}
            {dbConfig.engine === 'postgresql' ? (
              <div className="space-y-2 p-3 bg-slate-50/60 rounded-xl border border-slate-200 text-xs text-slate-900">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
                  <span>
                    <strong>Chiffrement SSL / TLS géré automatiquement :</strong> sur Supabase & PostgreSQL, aucun paramètre <code className="font-mono">DB_SSL</code> n'est nécessaire.
                  </span>
                </div>
                <label htmlFor="ssl-allow-self-signed-pg" className="flex items-center gap-2 cursor-pointer text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    id="ssl-allow-self-signed-pg"
                    checked={dbConfig.sslRejectUnauthorized === false}
                    onChange={(e) =>
                      setDbConfig({
                        ...dbConfig,
                        sslRejectUnauthorized: e.target.checked ? false : true,
                      })
                    }
                    className="w-4 h-4 text-slate-700 rounded border-slate-300 focus:ring-slate-900"
                  />
                  <span>
                    Accepter les certificats SSL auto-signés (utile si erreur <em>self-signed certificate in certificate chain</em> avec Supabase Pooler ou un hébergeur mutualisé)
                  </span>
                </label>
              </div>
            ) : (
              <div className="space-y-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="ssl-toggle"
                    checked={!!dbConfig.ssl}
                    onChange={(e) => setDbConfig({ ...dbConfig, ssl: e.target.checked })}
                    className="w-4 h-4 text-slate-700 rounded border-slate-300 focus:ring-slate-900"
                  />
                  <label htmlFor="ssl-toggle" className="text-xs text-slate-700 cursor-pointer">
                    <strong>Activer la connexion chiffrée SSL / TLS</strong> (Recommandé pour les connexions MySQL distantes hors réseau local)
                  </label>
                </div>
                {Boolean(dbConfig.ssl) && (
                  <label htmlFor="ssl-allow-self-signed-mysql" className="flex items-center gap-2 cursor-pointer text-xs text-slate-600 pl-7">
                    <input
                      type="checkbox"
                      id="ssl-allow-self-signed-mysql"
                      checked={dbConfig.sslRejectUnauthorized === false}
                      onChange={(e) =>
                        setDbConfig({
                          ...dbConfig,
                          sslRejectUnauthorized: e.target.checked ? false : true,
                        })
                      }
                      className="w-4 h-4 text-slate-700 rounded border-slate-300 focus:ring-slate-900"
                    />
                    <span>Accepter les certificats SSL auto-signés</span>
                  </label>
                )}
              </div>
            )}

            {/* Test & Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    isConnecting ||
                    (!dbConfig.connectionString?.trim() &&
                      (!dbConfig.host.trim() || !dbConfig.database.trim() || !dbConfig.username.trim()))
                  }
                  onClick={handleConnectAndSync}
                  className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                >
                  <Database className={`w-4 h-4 ${isConnecting ? 'animate-pulse' : ''}`} />
                  <span>{isConnecting ? 'Connexion...' : 'Se Connecter & Synchroniser'}</span>
                </button>

                <button
                  type="button"
                  disabled={isTesting}
                  onClick={handleTestConnection}
                  className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isTesting ? 'animate-spin' : ''}`} />
                  <span>Tester la Connexion</span>
                </button>

                <button
                  type="button"
                  disabled={isInitializing}
                  onClick={handleInitializeSchema}
                  className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                  title="Exécute les CREATE TABLE IF NOT EXISTS sur la base distante"
                >
                  <Zap className={`w-4 h-4 ${isInitializing ? 'animate-spin' : ''}`} />
                  <span>Initialiser les Tables SQL</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors"
                >
                  {isSaved ? <Check className="w-4 h-4 text-slate-700" /> : <ShieldCheck className="w-4 h-4 text-slate-600" />}
                  <span>{isSaved ? 'Enregistrée !' : 'Mémoriser'}</span>
                </button>
              </div>

            </div>

            {/* Test Connection Result Box */}
            {testResult && (
              <div
                className={`p-4 rounded-xl border text-xs leading-relaxed ${
                  testResult.success
                    ? 'bg-slate-50 border-slate-200 text-slate-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {testResult.success ? (
                    <CheckCircle2 className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-bold text-sm">
                      {testResult.success ? 'Connexion SQL Réussie' : 'Échec de la Connexion SQL'}
                    </div>
                    <div>{testResult.message}</div>
                    {testResult.success && testResult.version && (
                      <div className="font-mono text-[11px] text-slate-900 mt-1">
                        Version : <strong>{testResult.version}</strong> · Latence : <strong>{testResult.latencyMs} ms</strong>
                        {testResult.tableCount !== undefined && (
                          <span> · Tables existantes : <strong>{testResult.tableCount}</strong></span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Schema Init Result Box */}
            {initResult && (
              <div
                className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 ${
                  initResult.success
                    ? 'bg-slate-50 border-slate-200 text-slate-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {initResult.success ? (
                  <CheckCircle2 className="w-5 h-5 text-slate-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold text-sm">Initialisation des Tables</div>
                  <div className="mt-0.5">{initResult.message}</div>
                </div>
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: SCHEMA RELATIONNEL & TABLES INSPECTOR
      ========================================================================= */}
      {activeTab === 'tables' && (
        <div className="space-y-6">
          {/* Database Metrics & Connection Status */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
              <div className="flex items-center justify-between text-slate-500 mb-1">
                <span className="text-xs font-sans">Moteur SGBD</span>
                <Database className="w-4 h-4 text-slate-700" />
              </div>
              <span className="text-base font-bold text-slate-900 uppercase">
                {dbConfig.version || `${dbConfig.engine} (MySQL)`}
              </span>
              <span className={`text-[11px] block mt-0.5 font-sans font-medium ${dbConfig.isConnected ? 'text-slate-900' : 'text-slate-900'}`}>
                {dbConfig.isConnected ? 'Connecté · Temps réel' : 'Hors ligne (Stockage local)'}
              </span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
              <div className="flex items-center justify-between text-slate-500 mb-1">
                <span className="text-xs font-sans">Hôte & Port</span>
                <Server className="w-4 h-4 text-slate-600" />
              </div>
              <span className="text-sm font-bold text-slate-900 truncate block">
                {dbConfig.host ? `${dbConfig.host}:${dbConfig.port}` : 'Non configuré'}
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5 font-sans">
                Base: {dbConfig.database || 'Locale'}
              </span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
              <div className="flex items-center justify-between text-slate-500 mb-1">
                <span className="text-xs font-sans">Tables Relationnelles</span>
                <Layers className="w-4 h-4 text-slate-700" />
              </div>
              <span className="text-xl font-bold text-slate-900 tabular-nums">
                {tables.length} tables
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5 font-sans">
                Préfixe : {dbConfig.prefix}*
              </span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
              <div className="flex items-center justify-between text-slate-500 mb-1">
                <span className="text-xs font-sans">Lignes de Données</span>
                <HardDrive className="w-4 h-4 text-slate-700" />
              </div>
              <span className="text-xl font-bold text-slate-900 tabular-nums">
                {totalRows} enregistrements
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5 font-sans">
                InnoDB · UTF-8 Unicode
              </span>
            </div>
          </div>

          {/* Connection Test Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-900">Statut de la base :</span>
              {dbConfig.isConnected ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 text-slate-900 border border-slate-200 font-medium">
                  <CheckCircle2 className="w-3 h-3 text-slate-700" />
                  Connectée ({dbConfig.database})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 text-slate-900 border border-slate-200 font-medium">
                  <AlertCircle className="w-3 h-3 text-slate-700" />
                  Mode local navigateur (Non connectée à MySQL)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSqlDumpPreview(!showSqlDumpPreview)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
              >
                <Code className="w-3.5 h-3.5 text-slate-500" />
                <span>{showSqlDumpPreview ? 'Masquer Aperçu SQL' : 'Aperçu Requêtes SQL'}</span>
              </button>
            </div>
          </div>

          {/* SQL Dump Preview drawer */}
          {showSqlDumpPreview && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 shadow-inner space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="font-mono text-xs text-slate-400">
                  // Extrait du Dump SQL de la Base de Données ({dbConfig.database})
                </span>
                <button
                  type="button"
                  onClick={handleCopyDump}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-mono"
                >
                  {copiedDump ? <Check className="w-3 h-3 text-slate-500" /> : <Code className="w-3 h-3" />}
                  <span>{copiedDump ? 'Copié !' : 'Copier SQL'}</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-500 overflow-x-auto max-h-60 whitespace-pre leading-relaxed">
                {api.generateSqlDump()}
              </pre>
            </div>
          )}

          {/* Table Browser & Schema Inspector Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Table List (4 cols) */}
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                Tables Système & Atelier ({tables.length})
              </span>

              <div className="space-y-1.5">
                {tables.map((t) => {
                  const isSelected = selectedTable.name === t.name;
                  return (
                    <button
                      type="button"
                      key={t.name}
                      onClick={() => setSelectedTable(t)}
                      className={`w-full text-left p-3 rounded-lg transition-colors flex items-center justify-between border ${
                        isSelected
                          ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div>
                        <div className="font-mono font-bold text-xs">{t.name}</div>
                        <div
                          className={`text-[11px] truncate max-w-[200px] mt-0.5 ${
                            isSelected ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {t.description}
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                            isSelected ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {t.rowCount} l.
                        </span>
                        <span
                          className={`block text-[10px] mt-0.5 ${
                            isSelected ? 'text-slate-400' : 'text-slate-400'
                          }`}
                        >
                          {t.size}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Table Columns Schema (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Table className="w-4 h-4 text-slate-700" />
                  <h2 className="text-base font-bold font-mono text-slate-900">
                    {selectedTable.name}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-1">{selectedTable.description}</p>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-slate-50 text-slate-600 font-sans font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Champ / Colonne</th>
                      <th className="py-2.5 px-3">Type SQL</th>
                      <th className="py-2.5 px-3 text-center">Clé</th>
                      <th className="py-2.5 px-3 text-right">Nullable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {selectedTable.columns.map((col) => (
                      <tr key={col.name} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold text-slate-900">{col.name}</td>
                        <td className="py-2 px-3 text-slate-600">{col.type}</td>
                        <td className="py-2 px-3 text-center">
                          {col.primaryKey && (
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-900 text-[10px] font-bold">
                              PRIMARY KEY
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right text-slate-500">
                          {col.nullable ? 'YES' : 'NO'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <span>
                  Moteur : <strong>InnoDB</strong> · Format : <strong>Dynamic</strong> · Encodage : <strong>utf8mb4_unicode_ci</strong>
                </span>
                <span className="font-mono text-slate-500 text-[11px]">
                  {selectedTable.rowCount} enregistrements indexés
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
