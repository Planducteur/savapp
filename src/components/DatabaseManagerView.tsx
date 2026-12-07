/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { DatabaseConfig, DatabaseEngine, DatabaseTableInfo, SqlExportOptions } from '../types';
import { api } from '../services/api';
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
  Globe,
  ShieldCheck,
  Zap,
  BookOpen,
  HelpCircle,
  KeyRound,
  Sliders,
  Copy,
  Sparkles,
  Filter,
  ArrowDownToLine,
  ArrowUpFromLine,
  Unplug,
  Trash2,
  FolderArchive,
} from 'lucide-react';

interface DatabaseManagerViewProps {
  onReopenInstaller: () => void;
}

export const DatabaseManagerView: React.FC<DatabaseManagerViewProps> = ({
  onReopenInstaller,
}) => {
  const [activeTab, setActiveTab] = useState<'hosting' | 'export_sql' | 'tables' | 'guides'>('hosting');
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>(() => api.getDatabaseConfig());
  const [tables, setTables] = useState<DatabaseTableInfo[]>(() => api.getDatabaseTables());
  const [selectedTable, setSelectedTable] = useState<DatabaseTableInfo>(tables[0]);
  const [syncTick, setSyncTick] = useState(0);

  // Formatted SQL Export States
  const [exportOptions, setExportOptions] = useState<SqlExportOptions>({
    targetHost: 'ovh',
    databaseName: dbConfig.database || 'savio_production',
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

  useEffect(() => {
    api.refreshServerDatabaseStatus().then(() => {
      setDbConfig(api.getDatabaseConfig());
      const updatedTables = api.getDatabaseTables();
      setTables(updatedTables);
      setSyncTick((t) => t + 1);
    });
    const onSynced = () => {
      setDbConfig(api.getDatabaseConfig());
      const updatedTables = api.getDatabaseTables();
      setTables(updatedTables);
      setSyncTick((t) => t + 1);
    };
    window.addEventListener('savio-db-synced', onSynced);
    return () => window.removeEventListener('savio-db-synced', onSynced);
  }, []);

  // SQL Dump & Restore States
  const [showSqlDumpPreview, setShowSqlDumpPreview] = useState(false);
  const [copiedDump, setCopiedDump] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [pasteSqlText, setPasteSqlText] = useState('');
  const [restoreMessage, setRestoreMessage] = useState<{
    type: 'success' | 'error';
    text: string;
    stats?: { clients: number; tickets: number; inventory: number; users: number; modules: number };
  } | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const projectZipInputRef = React.useRef<HTMLInputElement | null>(null);
  const [projectZipBusy, setProjectZipBusy] = useState(false);

  const handleExportProjectZip = async () => {
    setProjectZipBusy(true);
    const res = await api.exportProjectAsZip('shared');
    setProjectZipBusy(false);
    if (!res.success) {
      setRestoreMessage({
        type: 'error',
        text: res.message || 'Impossible de compiler et générer le package .zip mutualisé.',
      });
    } else {
      setRestoreMessage({
        type: 'success',
        text: 'Build compilé (HTML/JS/CSS sans .tsx) téléchargé avec /index.php, /install/, /modules/, /api/index.php et .htaccess prêt pour hébergeur mutualisé.',
      });
    }
  };

  const handleImportProjectZip = async (file: File) => {
    setProjectZipBusy(true);
    const res = await api.installProjectFromZip(file, {
      installModules: true,
      applyCoreFiles: false,
    });
    setProjectZipBusy(false);
    if (!res.success) {
      setRestoreMessage({
        type: 'error',
        text: res.message || 'Échec du déploiement du package projet .zip.',
      });
      return;
    }
    setRestoreMessage({
      type: 'success',
      text: res.message || 'Package projet déployé avec succès.',
    });
  };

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

  // Apply Hosting Presets for Connection
  const applyPreset = (preset: 'supabase' | 'ovh' | 'hostinger' | 'o2switch' | 'localhost') => {
    if (preset === 'supabase') {
      setDbConfig((prev) => ({
        ...prev,
        engine: 'postgresql',
        host: 'aws-0-eu-central-1.pooler.supabase.com',
        port: 5432,
        database: 'postgres',
        username: 'postgres.votreprojet',
        password: prev.password || '',
        connectionString: prev.connectionString || '',
        prefix: 'sav_',
        hostingPreset: 'supabase',
        ssl: true,
      }));
    } else if (preset === 'ovh') {
      setDbConfig((prev) => ({
        ...prev,
        engine: 'mysql',
        host: 'votrenom.mysql.db',
        port: 3306,
        database: 'votrenom_savio',
        username: 'votrenom_savio',
        password: prev.password || '',
        connectionString: '',
        prefix: 'sav_',
        hostingPreset: 'ovh',
        ssl: false,
      }));
    } else if (preset === 'hostinger') {
      setDbConfig((prev) => ({
        ...prev,
        engine: 'mysql',
        host: 'localhost',
        port: 3306,
        database: 'u123456789_savio',
        username: 'u123456789_savio',
        password: prev.password || '',
        connectionString: '',
        prefix: 'sav_',
        hostingPreset: 'hostinger',
        ssl: false,
      }));
    } else if (preset === 'o2switch') {
      setDbConfig((prev) => ({
        ...prev,
        engine: 'mariadb',
        host: 'localhost',
        port: 3306,
        database: 'cpuser_savio',
        username: 'cpuser_savio',
        password: prev.password || '',
        connectionString: '',
        prefix: 'sav_',
        hostingPreset: 'o2switch',
        ssl: false,
      }));
    } else {
      setDbConfig((prev) => ({
        ...prev,
        engine: 'mariadb',
        host: '127.0.0.1',
        port: 3306,
        database: 'savio_production',
        username: 'root',
        password: '',
        connectionString: '',
        prefix: 'sav_',
        hostingPreset: 'localhost',
        ssl: false,
      }));
    }
    setTestResult(null);
    setInitResult(null);
  };

  // Preset for Export Configuration
  const applyExportPreset = (preset: 'ovh' | 'hostinger' | 'standard') => {
    setExportOptions((prev) => ({
      ...prev,
      targetHost: preset,
      batchInserts: true,
      includeDropTable: true,
      includeCreateDb: false,
      databaseName:
        preset === 'ovh'
          ? (prev.databaseName || 'votrenom_savio')
          : preset === 'hostinger'
          ? (prev.databaseName || 'u123456789_savio')
          : (prev.databaseName || 'savio_production'),
    }));
  };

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
      message: 'Base de données déconnectée. Passage en mode stockage local.',
    });
  };

  const handlePurgeLocal = () => {
    api.purgeAllLocalData();
    setTables(api.getDatabaseTables());
    setSyncTick((t) => t + 1);
    setConfirmPurge(false);
    setSyncFeedback({
      type: 'success',
      message: 'Cache local vidé (clients, tickets, stocks et journaux remis à zéro).',
    });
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
    const safeDbName = (exportOptions.databaseName || 'savio').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `savio_export_${exportOptions.targetHost}_${safeDbName}_${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = () => {
    const jsonContent = api.exportFullJSONBackup();
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `savio_backup_complet_${new Date().toISOString().slice(0, 10)}.json`;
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
    a.download = `savio_mysql_ovh_hostinger_${new Date().toISOString().slice(0, 10)}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPhpBridge = () => {
    const a = document.createElement('a');
    a.href = '/api/v1/database/download-php-bridge';
    a.download = 'savio_api.php';
    a.click();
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

      {/* Hidden File Input for Project .zip install/update */}
      <input
        type="file"
        ref={projectZipInputRef}
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            handleImportProjectZip(file);
            e.target.value = '';
          }
        }}
      />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Base de Données & Export SQL Formaté
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
              OVH & Hostinger Ready
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
            <span>SGBD Relationnel : MySQL 8.0+ / MariaDB 11.x (Format phpMyAdmin & Node/PHP)</span>
            <span aria-hidden="true">·</span>
            <span>Préfixe : <code className="font-mono text-slate-700">{dbConfig.prefix}</code></span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={projectZipBusy}
            onClick={handleExportProjectZip}
            className="flex items-center gap-2 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
            title="Exporter l'application complète SAV.IO et ses modules dans une archive .zip installable"
          >
            <FolderArchive className="w-4 h-4" />
            <span>Exporter Projet (.zip)</span>
          </button>

          <button
            type="button"
            disabled={projectZipBusy}
            onClick={() => projectZipInputRef.current?.click()}
            className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 disabled:opacity-50 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
            title="Importer et déployer un package projet SAV.IO (.zip)"
          >
            <Upload className="w-4 h-4 text-blue-600" />
            <span>Déployer Projet (.zip)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('export_sql')}
            className="flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
            title="Exporter les données locales dans un dump SQL formaté pour OVH ou Hostinger"
          >
            <Download className="w-4 h-4" />
            <span>Exporter Dump SQL Formaté</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPhpBridge}
            className="flex items-center gap-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
            title="Télécharger la passerelle PHP pour hébergement mutualisé OVH ou Hostinger"
          >
            <Zap className="w-4 h-4" />
            <span>Passerelle PHP (api.php)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>Restaurer (.sql / .json)</span>
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('hosting')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'hosting'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Server className="w-4 h-4" />
          <span>Connexion Base Réelle (MySQL / MariaDB)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('export_sql')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'export_sql'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>Exporter Données (SQL Formaté)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tables')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'tables'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Table className="w-4 h-4" />
          <span>Schéma Relationnel & Tables ({tables.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('guides')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
            activeTab === 'guides'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Tutoriel phpMyAdmin & Déploiement</span>
        </button>
      </div>

      {/* Restoration Notification Banner */}
      {restoreMessage && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 ${
            restoreMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-3">
            {restoreMessage.type === 'success' ? (
              <FileCheck2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold text-sm">{restoreMessage.text}</div>
              {restoreMessage.stats && (
                <div className="text-xs text-emerald-800 mt-1 flex flex-wrap gap-3 font-mono">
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
                <Upload className="w-5 h-5 text-blue-600" />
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
              Sélectionnez un fichier <strong>.sql</strong> exporté depuis SAV.IO ou phpMyAdmin, ou collez le script SQL ci-dessous pour restaurer l'intégralité des données :
            </p>

            <button
              type="button"
              onClick={() => {
                fileInputRef.current?.click();
                setShowRestoreModal(false);
              }}
              className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 border-2 border-dashed border-slate-300 rounded-xl text-center text-xs font-semibold text-slate-700 transition-colors"
            >
              📁 Choisir un fichier .sql sur votre ordinateur
            </button>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ou collez le contenu du dump SQL :
              </label>
              <textarea
                rows={6}
                value={pasteSqlText}
                onChange={(e) => setPasteSqlText(e.target.value)}
                placeholder="-- SAVIO_SNAPSHOT_START:ey... ou INSERT INTO sav_clients..."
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
                className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
              >
                Restaurer les Données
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
          <div className="p-6 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white rounded-2xl shadow-md border border-slate-800 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 text-[11px] font-semibold mb-2 border border-blue-400/30">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Export Direct depuis le Stockage Local (LocalStorage)</span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Générateur de Dump SQL Formaté pour OVH & Hostinger
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  Exportez l'intégralité de vos clients, dossiers SAV, devis, stocks atelier et journaux NF525 actuellement enregistrés en local vers un script SQL 100% compatible <strong>phpMyAdmin</strong>, <strong>MySQL 8.0</strong> et <strong>MariaDB 11.x</strong>.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadCustomDump}
                  className="flex items-center justify-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger le Dump SQL (.sql)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadJsonBackup}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow-lg transition-all"
                  title="Exporter l'intégralité des données et paramètres en JSON pour migration rapide"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>Exporter JSON (.json)</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyCustomDump}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold border border-slate-700 transition-all"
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
                <span className="text-base font-bold text-blue-400 font-mono">{localStats.tickets}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Factures</span>
                <span className="text-base font-bold text-emerald-300 font-mono">{localStats.invoices}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Devis</span>
                <span className="text-base font-bold text-sky-300 font-mono">{localStats.devis}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Pièces & Stock</span>
                <span className="text-base font-bold text-emerald-400 font-mono">{localStats.inventory}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Ventes Caisse</span>
                <span className="text-base font-bold text-amber-400 font-mono">{localStats.salesCount}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-lg border border-slate-700/60">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block">Audit NF525</span>
                <span className="text-base font-bold text-purple-400 font-mono">{localStats.auditLogs}</span>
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
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600" />
                  <span>1. Choisissez le Profil de votre Hébergeur</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Chaque profil applique automatiquement les encodages, collations et directives recommandés pour phpMyAdmin :
                </p>
              </div>

              {/* Host Selector Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => applyExportPreset('ovh')}
                  className={`p-3.5 rounded-xl border text-left transition-all relative ${
                    exportOptions.targetHost === 'ovh'
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-blue-900">OVH Web Cloud</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-blue-200 text-blue-800 rounded font-bold font-mono">
                      MySQL 8 / MariaDB
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Optimisé pour phpMyAdmin OVH
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyExportPreset('hostinger')}
                  className={`p-3.5 rounded-xl border text-left transition-all relative ${
                    exportOptions.targetHost === 'hostinger'
                      ? 'border-purple-600 bg-purple-50/70 ring-2 ring-purple-500/20 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-purple-900">Hostinger hPanel</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-purple-200 text-purple-800 rounded font-bold font-mono">
                      MariaDB 10.11
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Packet compacté & batchs
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => applyExportPreset('standard')}
                  className={`p-3.5 rounded-xl border text-left transition-all relative ${
                    exportOptions.targetHost === 'standard'
                      ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-emerald-900">Standard Universel</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-emerald-200 text-emerald-800 rounded font-bold font-mono">
                      MySQL / MariaDB
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    o2switch, cPanel, Dédié, VPS
                  </div>
                </button>
              </div>

              {/* Database & Table Prefix Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nom de la Base Cible
                  </label>
                  <input
                    type="text"
                    value={exportOptions.databaseName}
                    onChange={(e) => setExportOptions({ ...exportOptions, databaseName: e.target.value })}
                    placeholder="ex: u123456789_savio ou nom_base"
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                      className="w-4 h-4 text-blue-600 rounded border-slate-300 mt-0.5"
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
                      className="w-4 h-4 text-blue-600 rounded border-slate-300 mt-0.5"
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
                      className="w-4 h-4 text-blue-600 rounded border-slate-300 mt-0.5"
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
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold"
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
                          ? 'border-blue-200 bg-blue-50/40'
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
                          className="w-4 h-4 text-blue-600 rounded border-slate-300 mt-0.5"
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
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger le Dump SQL Formaté (.sql)</span>
              </button>

              <button
                type="button"
                onClick={handleCopyCustomDump}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors"
              >
                {copiedCustomSql ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-600" />}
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
                  {copiedCustomSql ? <Check className="w-3 h-3 text-emerald-400" /> : <Code className="w-3 h-3" />}
                  <span>{copiedCustomSql ? 'Copié !' : 'Copier Tout'}</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-emerald-400 overflow-x-auto max-h-96 whitespace-pre leading-relaxed">
                {generatedSqlDump}
              </pre>
            </div>
          )}

          {/* Step-by-Step phpMyAdmin Import Reminder Card */}
          <div className="p-5 bg-blue-50/60 rounded-2xl border border-blue-200 text-xs text-blue-900 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-sm text-blue-950">
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>Comment importer ce fichier dans phpMyAdmin sur OVH ou Hostinger ?</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-blue-900/90 leading-relaxed pl-1">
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
          <div
            className={`p-5 rounded-2xl border shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              dbConfig.isConnected
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-amber-50/80 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  dbConfig.isConnected ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white'
                }`}
              >
                <Database className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm">
                    {dbConfig.isConnected
                      ? `Connecté à ${dbConfig.database} (${dbConfig.host}:${dbConfig.port})`
                      : 'Aucune base de données SQL connectée (Mode local)'}
                  </span>
                  {dbConfig.isConnected && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {dbConfig.syncStatus === 'syncing'
                        ? 'Synchronisation...'
                        : dbConfig.syncStatus === 'error'
                        ? 'Erreur synchro'
                        : 'Synchro auto active'}
                    </span>
                  )}
                </div>
                <p className="text-xs opacity-80 mt-0.5">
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

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {dbConfig.isConnected && (
                <>
                  <button
                    type="button"
                    disabled={isPulling}
                    onClick={handlePullFromDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <ArrowDownToLine className={`w-3.5 h-3.5 ${isPulling ? 'animate-pulse' : ''}`} />
                    <span>{isPulling ? 'Chargement...' : 'Charger depuis BDD (Pull)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handlePushToDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <ArrowUpFromLine className={`w-3.5 h-3.5 ${isSyncing ? 'animate-pulse' : ''}`} />
                    <span>{isSyncing ? 'Envoi...' : 'Envoyer vers BDD (Push)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDisconnectDb}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    <span>Déconnecter</span>
                  </button>
                </>
              )}

              {!confirmPurge ? (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vider cache local</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 bg-rose-100 border border-rose-300 px-2.5 py-1.5 rounded-lg text-xs">
                  <span className="font-semibold text-rose-900">Confirmer purge locale ?</span>
                  <button
                    type="button"
                    onClick={handlePurgeLocal}
                    className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded font-bold"
                  >
                    Oui
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="px-2 py-0.5 bg-white text-slate-700 rounded border border-slate-300"
                  >
                    Non
                  </button>
                </div>
              )}
            </div>
          </div>

          {syncFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center gap-2.5 ${
                syncFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {syncFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-medium">{syncFeedback.message}</span>
            </div>
          )}

          {/* Quick Presets Bar */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-blue-600" />
                  <span>Modèles de Configuration Rapide par Hébergeur</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choisissez Supabase (PostgreSQL) ou votre hébergeur MySQL / MariaDB pour pré-remplir les paramètres recommandés :
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-mono">
                Port : {dbConfig.engine === 'postgresql' ? '5432 / 6543' : '3306'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Supabase Preset */}
              <button
                type="button"
                onClick={() => applyPreset('supabase')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  dbConfig.hostingPreset === 'supabase' || dbConfig.host.includes('supabase')
                    ? 'border-emerald-500 bg-emerald-50/80 shadow-xs ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-emerald-950">Supabase</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-emerald-200 text-emerald-900 rounded font-bold font-mono">
                    PostgreSQL
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  SSL auto · Sans DB_SSL
                </div>
              </button>

              {/* OVH Preset */}
              <button
                type="button"
                onClick={() => applyPreset('ovh')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  dbConfig.hostingPreset === 'ovh' || dbConfig.host.includes('mysql.db')
                    ? 'border-blue-500 bg-blue-50/70 shadow-xs ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-blue-900">OVH Web Cloud</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-blue-200/70 text-blue-800 rounded font-bold font-mono">
                    xxx.mysql.db
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Mutualisé & Cloud Web
                </div>
              </button>

              {/* Hostinger Preset */}
              <button
                type="button"
                onClick={() => applyPreset('hostinger')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  dbConfig.hostingPreset === 'hostinger'
                    ? 'border-purple-500 bg-purple-50/70 shadow-xs ring-2 ring-purple-500/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-purple-900">Hostinger hPanel</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-purple-200/70 text-purple-800 rounded font-bold font-mono">
                    localhost
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Premium & Business Web
                </div>
              </button>

              {/* o2switch / cPanel */}
              <button
                type="button"
                onClick={() => applyPreset('o2switch')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  dbConfig.hostingPreset === 'o2switch'
                    ? 'border-amber-500 bg-amber-50/70 shadow-xs ring-2 ring-amber-500/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-amber-950">o2switch & cPanel</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-amber-200 text-amber-900 rounded font-bold font-mono">
                    localhost
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  MariaDB 10.x/11.x cPanel
                </div>
              </button>

              {/* Localhost / VPS */}
              <button
                type="button"
                onClick={() => applyPreset('localhost')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  dbConfig.hostingPreset === 'localhost' || dbConfig.host === '127.0.0.1'
                    ? 'border-slate-700 bg-slate-100 shadow-xs ring-2 ring-slate-700/20'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/80'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900">Serveur Dédié / VPS</span>
                  <span className="text-[10px] px-1.5 py-0.5 bg-slate-200 text-slate-800 rounded font-bold font-mono">
                    127.0.0.1
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Docker, Linux VPS, Root
                </div>
              </button>
            </div>
          </div>

          {/* Database Parameters Form */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <h3 className="font-bold text-slate-900 text-sm">
                  Paramètres de Connexion Base de Données Réelle
                </h3>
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
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <label className="block text-xs font-bold text-emerald-950">
                  URI de connexion Supabase / PostgreSQL (optionnel — remplace les champs séparés)
                </label>
                <input
                  type="password"
                  value={dbConfig.connectionString || ''}
                  onChange={(e) => setDbConfig({ ...dbConfig, connectionString: e.target.value })}
                  placeholder="postgresql://postgres.votreprojet:MOT_DE_PASSE@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-emerald-300 bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                />
                <p className="text-[11px] text-emerald-800">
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
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                  placeholder={dbConfig.engine === 'postgresql' ? 'postgres' : 'ex: u123456789_savio'}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                  placeholder={dbConfig.engine === 'postgresql' ? 'postgres ou postgres.ref' : 'ex: u123456789_savio'}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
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
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Ex: <code>sav_tickets</code>, <code>sav_clients</code>
                </span>
              </div>
            </div>

            {/* SSL Option */}
            {dbConfig.engine === 'postgresql' ? (
              <div className="flex items-center justify-between gap-3 p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 text-xs text-emerald-900">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    <strong>Chiffrement SSL / TLS géré automatiquement :</strong> sur Supabase & PostgreSQL, aucun paramètre <code className="font-mono">DB_SSL</code> n'est nécessaire.
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  id="ssl-toggle"
                  checked={!!dbConfig.ssl}
                  onChange={(e) => setDbConfig({ ...dbConfig, ssl: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                />
                <label htmlFor="ssl-toggle" className="text-xs text-slate-700 cursor-pointer">
                  <strong>Activer la connexion chiffrée SSL / TLS</strong> (Recommandé pour les connexions MySQL distantes hors réseau local)
                </label>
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
                  className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                >
                  <Database className={`w-4 h-4 ${isConnecting ? 'animate-pulse' : ''}`} />
                  <span>{isConnecting ? 'Connexion...' : 'Se Connecter & Synchroniser'}</span>
                </button>

                <button
                  type="button"
                  disabled={isTesting}
                  onClick={handleTestConnection}
                  className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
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
                  {isSaved ? <Check className="w-4 h-4 text-emerald-600" /> : <ShieldCheck className="w-4 h-4 text-slate-600" />}
                  <span>{isSaved ? 'Enregistrée !' : 'Mémoriser'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onReopenInstaller}
                  className="flex items-center gap-1.5 px-3 py-2 text-slate-500 hover:text-slate-800 text-xs font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Assistant d'installation</span>
                </button>
              </div>
            </div>

            {/* Test Connection Result Box */}
            {testResult && (
              <div
                className={`p-4 rounded-xl border text-xs leading-relaxed ${
                  testResult.success
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {testResult.success ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-bold text-sm">
                      {testResult.success ? 'Connexion SQL Réussie' : 'Échec de la Connexion SQL'}
                    </div>
                    <div>{testResult.message}</div>
                    {testResult.success && testResult.version && (
                      <div className="font-mono text-[11px] text-emerald-700 mt-1">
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
                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {initResult.success ? (
                  <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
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
                <Database className="w-4 h-4 text-blue-600" />
              </div>
              <span className="text-base font-bold text-slate-900 uppercase">
                {dbConfig.version || `${dbConfig.engine} (MySQL)`}
              </span>
              <span className={`text-[11px] block mt-0.5 font-sans font-medium ${dbConfig.isConnected ? 'text-emerald-700' : 'text-amber-700'}`}>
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
                <Layers className="w-4 h-4 text-purple-600" />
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
                <HardDrive className="w-4 h-4 text-emerald-600" />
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
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Connectée ({dbConfig.database})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                  <AlertCircle className="w-3 h-3 text-amber-600" />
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

              <button
                type="button"
                onClick={() => setShowRestoreModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span>Coller SQL</span>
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
                  {copiedDump ? <Check className="w-3 h-3 text-emerald-400" /> : <Code className="w-3 h-3" />}
                  <span>{copiedDump ? 'Copié !' : 'Copier SQL'}</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-emerald-400 overflow-x-auto max-h-60 whitespace-pre leading-relaxed">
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
                  <Table className="w-4 h-4 text-blue-600" />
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
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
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

      {/* =========================================================================
          TAB 3: TUTORIEL PHPMYADMIN & GUIDES PAS-À-PAS
      ========================================================================= */}
      {activeTab === 'guides' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Guide OVH */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm">
                  OVH
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Guide Configuration OVH Web Cloud</h3>
                  <span className="text-xs text-slate-500">Bases de Données MySQL & phpMyAdmin</span>
                </div>
              </div>

              <ol className="list-decimal list-inside space-y-2.5 text-xs text-slate-700 leading-relaxed">
                <li>
                  Connectez-vous à votre <strong>Espace Client OVHcloud</strong>.
                </li>
                <li>
                  Dans la colonne de gauche, cliquez sur <strong>Web Cloud</strong> &gt; <strong>Hébergements</strong> &gt; Votre domaine.
                </li>
                <li>
                  Allez sur l'onglet <strong>Bases de données</strong>, puis cliquez sur <strong>Créer une base de données</strong>.
                </li>
                <li>
                  Sélectionnez <strong>MySQL v.8</strong> ou <strong>MariaDB</strong>, définissez un nom d'utilisateur et un mot de passe sécurisé.
                </li>
                <li>
                  Notez l'adresse du serveur SQL (ex: <code>votreid.mysql.db</code>).
                </li>
                <li>
                  Cliquez sur les <strong>...</strong> à droite de la base &gt; <strong>Accéder à phpMyAdmin</strong>.
                </li>
                <li>
                  Dans phpMyAdmin, cliquez sur l'onglet <strong>Importer</strong>, sélectionnez le fichier <code>savio_export_ovh_*.sql</code> et validez !
                </li>
              </ol>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleDownloadCustomDump}
                  className="w-full py-2 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger le .SQL pour phpMyAdmin OVH</span>
                </button>
              </div>
            </div>

            {/* Guide Hostinger */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-sm">
                  HOST
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Guide Configuration Hostinger hPanel</h3>
                  <span className="text-xs text-slate-500">Bases de Données MySQL & phpMyAdmin</span>
                </div>
              </div>

              <ol className="list-decimal list-inside space-y-2.5 text-xs text-slate-700 leading-relaxed">
                <li>
                  Connectez-vous au <strong>Tableau de Bord Hostinger (hPanel)</strong>.
                </li>
                <li>
                  Accédez à la section <strong>Bases de données</strong> &gt; <strong>Gestion MySQL</strong>.
                </li>
                <li>
                  Renseignez le <strong>Nom de la base</strong> (ex: <code>u123456789_savio</code>), le <strong>Nom d'utilisateur</strong> et un <strong>Mot de passe</strong>.
                </li>
                <li>
                  Cliquez sur <strong>Créer</strong>.
                </li>
                <li>
                  Dans la liste des bases, cliquez sur le bouton <strong>Entrer dans phpMyAdmin</strong>.
                </li>
                <li>
                  Dans phpMyAdmin, cliquez sur l'onglet <strong>Importer</strong>, choisissez <code>savio_export_hostinger_*.sql</code> puis cliquez sur <strong>Exécuter</strong>.
                </li>
                <li>
                  Votre hôte MySQL sur Hostinger est <code>localhost</code> (ou l'adresse IP affichée dans la liste).
                </li>
              </ol>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleDownloadCustomDump}
                  className="w-full py-2 px-3 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger le .SQL pour phpMyAdmin Hostinger</span>
                </button>
              </div>
            </div>
          </div>

          {/* Deployment FAQ & Tips */}
          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
            <h4 className="font-bold text-xs text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-slate-600" />
              <span>Questions Fréquentes (FAQ Déploiement)</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
              <div className="space-y-1">
                <div className="font-bold text-slate-800">
                  Puis-je utiliser un hébergement mutualisé PHP sans Node.js (OVH, Hostinger) ?
                </div>
                <p>
                  Oui ! Utilisez le bouton <strong>Exporter Projet (.zip)</strong> : l'archive contient <code>index.php</code>, l'installeur <code>/install/index.php</code> (avec <code>schema.sql</code>), les dossiers de décompression <code>/var/unpack/</code>, <code>/modules/</code> et l'API PHP <code>/api/index.php</code> (ainsi que la passerelle autonome <code>savio_api.php</code>).
                </p>
              </div>

              <div className="space-y-1">
                <div className="font-bold text-slate-800">
                  Pourquoi mon hébergeur bloque-t-il la connexion directe au port 3306 ?
                </div>
                <p>
                  Par mesure de sécurité, OVH et Hostinger bloquent souvent les connexions distantes directes au port 3306 depuis l'extérieur. Dans ce cas, soit vous activez l'option "IP autorisée" dans leur panneau de contrôle, soit vous importez le dump SQL formaté directement dans phpMyAdmin.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
