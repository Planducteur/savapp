/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  DatabaseConfig,
  DatabaseEngine,
  InstallerStep,
  SystemCheckItem,
  ShopPaymentMethod,
  PaymentMethodFamily,
} from '@/src/types';
import { api, DEFAULT_DB_CONFIG, DEFAULT_PAYMENT_METHODS } from '@/src/services/api';
import { systemService } from '@/src/services/systemService';
import { CompanySearchBox } from '@/src/components/clients/CompanySearchBox';
import {
  getPasswordRules,
  validateStrongPassword,
} from '@/src/utils/passwordPolicy';
import {
  APP_BRAND_NAME,
  APP_COPYRIGHT,
  APP_FULL_VERSION,
  APP_SHORT_VERSION,
} from '@/src/utils/appVersion';
import {
  useI18n,
  INSTALLER_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  type AppLanguage,
} from '@/src/i18n';
import {
  TERMS_OF_USE_BY_LANG,
  parseTermsMarkdown,
  tokenizeTermsInline,
} from '@/src/i18n/termsOfUse';
import {
  Server,
  Database,
  Globe,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Store,
  ShieldCheck,
  UserCheck,
  Terminal,
  Lock,
  Sparkles,
  Layers,
  Wrench,
  Check,
  CreditCard,
  Banknote,
  FileCheck,
  ArrowLeftRight,
  CalendarClock,
  Plus,
  Trash2,
  Image as ImageIcon,
  Upload,
  GripVertical,
  Wallet,
} from 'lucide-react';

interface InstallerWizardProps {
  onInstallationFinished: () => void;
}

const PRESET_LOGOS = [
  {
    id: 'circuit',
    label: 'Circuit Électronique',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%232563eb"/><path d="M30 50h40M50 30v40M35 35l30 30M35 65l30-30" stroke="%2393c5fd" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="50" r="14" fill="%231d4ed8" stroke="%23ffffff" stroke-width="3"/><circle cx="50" cy="50" r="5" fill="%2360a5fa"/></svg>',
  },
  {
    id: 'tools',
    label: 'Clé & Tournevis Pro',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%23059669"/><path d="M28 72l32-32m-6-6l8-8a6 6 0 018 8l-8 8m-34 24l-4 4 6 6 4-4" stroke="%23ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="68" cy="32" r="3" fill="%2334d399"/></svg>',
  },
  {
    id: 'smartphone',
    label: 'Smartphone & Tech',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%234f46e5"/><rect x="32" y="22" width="36" height="56" rx="8" fill="none" stroke="%23ffffff" stroke-width="4"/><circle cx="50" cy="70" r="3" fill="%23a5b4fc"/><path d="M44 28h12" stroke="%23a5b4fc" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'shield',
    label: 'Garantie & SAV Shield',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%237c3aed"/><path d="M50 22L28 32v22c0 16 11 26 22 30 11-4 22-14 22-30V32L50 22z" fill="%236d28d9" stroke="%23ffffff" stroke-width="4"/><path d="M40 52l7 7 15-15" fill="none" stroke="%23c4b5fd" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    id: 'lightning',
    label: 'Express Repair Flash',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%23d97706"/><path d="M54 20L32 52h18l-6 28 24-34H50l4-26z" fill="%23fef3c7" stroke="%23ffffff" stroke-width="3" stroke-linejoin="round"/></svg>',
  },
];

const getFamilyBadgeStyle = (family: PaymentMethodFamily) => {
  switch (family) {
    case 'card':
      return 'bg-blue-500/20 text-blue-300 border-blue-500/40';
    case 'cash':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'cheque':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'transfer':
      return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
    case 'finance':
      return 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/40';
    case 'other':
    default:
      return 'bg-slate-500/20 text-slate-300 border-slate-500/40';
  }
};

const getFamilyIcon = (family: PaymentMethodFamily) => {
  switch (family) {
    case 'card':
      return <CreditCard className="w-4 h-4 text-blue-400 shrink-0" />;
    case 'cash':
      return <Banknote className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'cheque':
      return <FileCheck className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'transfer':
      return <ArrowLeftRight className="w-4 h-4 text-purple-400 shrink-0" />;
    case 'finance':
      return <CalendarClock className="w-4 h-4 text-fuchsia-400 shrink-0" />;
    case 'other':
    default:
      return <Wallet className="w-4 h-4 text-slate-400 shrink-0" />;
  }
};

export const InstallerWizard: React.FC<InstallerWizardProps> = ({ onInstallationFinished }) => {
  const { language, setLanguage } = useI18n();
  const [languageChosen, setLanguageChosen] = useState<boolean>(false);
  const i18n = INSTALLER_TRANSLATIONS[language];
  const [currentStep, setCurrentStep] = useState<InstallerStep>('welcome');
  const [licenseAccepted, setLicenseAccepted] = useState(false);

  const handleSelectLanguage = (code: AppLanguage) => {
    setLanguage(code);
    setLanguageChosen(true);
  };

  const [systemChecks, setSystemChecks] = useState<SystemCheckItem[]>([]);
  const [checksLoading, setChecksLoading] = useState(false);

  const runLiveSystemChecks = React.useCallback(async () => {
    setChecksLoading(true);
    const browserSecure = typeof window !== 'undefined' && Boolean(window.isSecureContext);
    const webCryptoReady = typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
    const passkeyReady = typeof window !== 'undefined' && Boolean(window.PublicKeyCredential);

    const serverRes = await api.getSystemPrerequisites();
    if (!serverRes || !serverRes.checks) {
      const isReachable = Boolean(serverRes?.serverReachable);
      const isNoDbLocked = isReachable && (serverRes?.code === 'NO_DB' || serverRes?.status === 503);
      const isAuthProtected = isReachable && (serverRes?.status === 401 || serverRes?.status === 403);

      const checks: SystemCheckItem[] = [
        {
          id: 'api_server',
          label: 'Serveur API & Runtime PHP',
          required: 'Serveur joignable',
          current: isNoDbLocked
            ? 'Actif (BDD déconnectée — fail-closed)'
            : isAuthProtected
            ? 'Actif (session requise pour les détails)'
            : isReachable
            ? `Actif (HTTP ${serverRes?.status || 'erreur'})`
            : 'Serveur injoignable',
          status: isNoDbLocked || isAuthProtected ? 'warning' : 'error',
        },
        ...(isNoDbLocked
          ? [
              {
                id: 'db_reconnect',
                label: 'Verrou d’installation (install.lock) & BDD',
                required: 'Reconnexion ou nouvelle installation',
                current: 'À configurer à l’étape 3',
                status: 'warning' as const,
              },
            ]
          : []),
        {
          id: 'browser_crypto',
          label: 'Contexte sécurisé & WebCrypto navigateur',
          required: 'HTTPS ou localhost',
          current: browserSecure && webCryptoReady ? 'Actif' : 'Non sécurisé',
          status: browserSecure && webCryptoReady ? 'ok' : 'warning',
        },
        {
          id: 'fido2',
          label: 'Passkeys FIDO2 / WebAuthn (Optionnel)',
          required: 'Support navigateur',
          current: passkeyReady && browserSecure ? 'Disponible' : 'Non supporté (mot de passe actif)',
          status: passkeyReady && browserSecure ? 'ok' : 'warning',
        },
      ];
      setSystemChecks(checks);
      setChecksLoading(false);
      return;
    }

    const { node, sqlDrivers, crypto: srvCrypto, storage, transport } = serverRes.checks;
    const sqlLabelParts = [
      sqlDrivers.postgresql ? 'PostgreSQL' : null,
      sqlDrivers.mysql ? 'MySQL' : null,
    ].filter(Boolean);
    const isHttpsContext = Boolean(
      transport.https || (typeof window !== 'undefined' && window.location.protocol === 'https:')
    );

    const isPhpRuntime = (node as any).runtime === 'php' || serverRes.runtime === 'php';
    setSystemChecks([
      {
        id: 'node',
        label: isPhpRuntime ? 'Serveur API & Runtime PHP' : 'Serveur API & Runtime Node.js',
        required: isPhpRuntime ? 'PHP >= 8.0' : 'Node.js >= v18',
        current: node.ok
          ? node.version
            ? `${node.version} (Actif)`
            : isPhpRuntime
            ? 'PHP >= 8.0 (Actif)'
            : 'Node.js >= v18 (Actif)'
          : node.version
          ? `${node.version} (Obsolète)`
          : isPhpRuntime
          ? 'PHP < 8.0 (Obsolète)'
          : 'Node.js < v18 (Obsolète)',
        status: node.ok ? 'ok' : 'error',
      },
      {
        id: 'sql_drivers',
        label: isPhpRuntime
          ? 'Pilotes SQL (PDO MySQL / MariaDB)'
          : 'Pilotes SQL (Supabase / PostgreSQL & MySQL)',
        required: isPhpRuntime ? 'Extension pdo_mysql chargée' : 'pg & mysql2 chargés',
        current: sqlDrivers.ok
          ? `${sqlLabelParts.join(' & ')} prêts`
          : sqlLabelParts.length > 0
          ? `${sqlLabelParts.join(', ')} uniquement`
          : 'Pilotes manquants',
        status: sqlDrivers.ok ? 'ok' : sqlLabelParts.length > 0 ? 'warning' : 'error',
      },
      {
        id: 'crypto_https',
        label: 'Cryptographie & Transport sécurisé',
        required: 'SHA-256 / scrypt & HTTPS',
        current:
          srvCrypto.ok && (transport.ok || browserSecure)
            ? isHttpsContext
              ? 'HTTPS + SHA-256 vérifiés'
              : 'Localhost + SHA-256 vérifiés'
            : !srvCrypto.ok
            ? 'Crypto serveur indisponible'
            : 'Contexte HTTP non sécurisé',
        status: !srvCrypto.ok ? 'error' : transport.ok || browserSecure ? 'ok' : 'warning',
      },
      {
        id: 'storage',
        label: 'Journaux & cache serveur (/var/logs, /var/cache)',
        required: 'Droits écriture R/W',
        current: storage.ok
          ? 'Écriture vérifiée'
          : !storage.logsWritable && !storage.cacheWritable
          ? 'Lecture seule'
          : 'Écriture partielle',
        status: storage.ok ? 'ok' : 'warning',
      },
      {
        id: 'fido2',
        label: 'Passkeys FIDO2 / WebAuthn (Optionnel)',
        required: 'Support navigateur',
        current: passkeyReady && browserSecure ? 'Disponible' : 'Non supporté (mot de passe actif)',
        status: passkeyReady && browserSecure ? 'ok' : 'warning',
      },
    ]);
    setChecksLoading(false);
  }, []);

  useEffect(() => {
    if (currentStep === 'system_check') {
      runLiveSystemChecks();
    }
  }, [currentStep, runLiveSystemChecks]);

  // Sub-tabs in step 4 (Shop info, Logo, Payment methods)
  const [shopSubTab, setShopSubTab] = useState<'details' | 'logo' | 'payments'>('details');

  // Database settings state (real server connection, no hardcoded fake credentials)
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>({
    ...DEFAULT_DB_CONFIG,
    engine: 'postgresql',
    host: '',
    port: 5432,
    database: 'postgres',
    username: 'postgres',
    password: '',
    connectionString: '',
    prefix: 'sav_',
    seedDemoData: false,
  });
  const [useExistingDb, setUseExistingDb] = useState(false);
  const [installLockDetected, setInstallLockDetected] = useState<{
    lockedAt?: string;
    dbEngine?: string;
    dbHost?: string;
    dbPort?: number;
    dbName?: string;
    dbPrefix?: string;
  } | null>(null);
  const [unlockingInstall, setUnlockingInstall] = useState(false);

  const [dbTesting, setDbTesting] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
    version?: string;
    hasUsers?: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    api.refreshServerDatabaseStatus().then((status) => {
      if (!active) return;
      if (status.connected && status.hasUsers) {
        onInstallationFinished();
        return;
      }
      if (status.installLocked && status.installLockInfo) {
        const info = status.installLockInfo;
        setInstallLockDetected(info);
        setUseExistingDb(true);
        setDbConfig((prev) => ({
          ...prev,
          engine: (info.dbEngine as DatabaseEngine) || prev.engine,
          host: info.dbHost || prev.host,
          port: info.dbPort || prev.port,
          database: info.dbName || prev.database,
          prefix: info.dbPrefix || prev.prefix,
        }));
        setCurrentStep('database');
      }
    });
    return () => {
      active = false;
    };
  }, [onInstallationFinished]);

  // Shop info state (neutral empty defaults)
  const [shopInfo, setShopInfo] = useState<{
    name: string;
    legalForm: string;
    email: string;
    phone: string;
    address: string;
    postalCode: string;
    city: string;
    siret: string;
    defaultTvaRate: number;
    tiimeApiKey: string;
    logoUrl: string;
    paymentMethods: ShopPaymentMethod[];
  }>({
    name: '',
    legalForm: '',
    email: '',
    phone: '',
    address: '',
    postalCode: '',
    city: '',
    siret: '',
    defaultTvaRate: 20,
    tiimeApiKey: '',
    logoUrl: '',
    paymentMethods: DEFAULT_PAYMENT_METHODS,
  });
  const [shopError, setShopError] = useState<string | null>(null);

  // Payment methods management state in wizard
  const [newPaymentLabel, setNewPaymentLabel] = useState('');
  const [newPaymentFamily, setNewPaymentFamily] = useState<PaymentMethodFamily>('transfer');
  const [paymentToast, setPaymentToast] = useState<string | null>(null);

  const handleAddPaymentMethod = () => {
    if (!newPaymentLabel.trim()) return;
    const label = newPaymentLabel.trim();
    const familyBadgeMap: Record<PaymentMethodFamily, string> = {
      card: 'Carte',
      cash: 'Espèces',
      cheque: 'Chèque',
      transfer: 'Virement',
      finance: 'Financé',
      other: 'Autre',
    };
    const newMethod: ShopPaymentMethod = {
      id: `pm_${Date.now()}`,
      label,
      family: newPaymentFamily,
      enabled: true,
      isDefault: false,
      badge: familyBadgeMap[newPaymentFamily],
    };
    setShopInfo((prev) => ({
      ...prev,
      paymentMethods: [...prev.paymentMethods, newMethod],
    }));
    setNewPaymentLabel('');
    setPaymentToast(`Moyen « ${label} » ajouté.`);
    setTimeout(() => setPaymentToast(null), 3500);
  };

  const handleTogglePaymentMethod = (id: string) => {
    setShopInfo((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((pm) =>
        pm.id === id ? { ...pm, enabled: !pm.enabled } : pm
      ),
    }));
  };

  const handleSetDefaultPaymentMethod = (id: string) => {
    setShopInfo((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.map((pm) => ({
        ...pm,
        isDefault: pm.id === id,
      })),
    }));
  };

  const handleDeletePaymentMethod = (id: string) => {
    setShopInfo((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.filter((pm) => pm.id !== id),
    }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setShopInfo((prev) => ({ ...prev, logoUrl: event.target!.result as string }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Admin account state (empty until user enters real credentials)
  const [adminAccount, setAdminAccount] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
    enablePasskey: true,
  });
  const [adminError, setAdminError] = useState<string | null>(null);

  // Installation execution progress state
  const [installProgress, setInstallProgress] = useState(0);
  const [currentLog, setCurrentLog] = useState('');
  const [logs, setLogs] = useState<string[]>([]);
  const [installError, setInstallError] = useState<string | null>(null);

  const handleTestDatabase = async () => {
    setDbTesting(true);
    setDbTestResult(null);
    try {
      const res = await api.testDatabaseConnection(dbConfig);
      setDbTestResult(res);
      if (res.success) {
        setUseExistingDb(Boolean(res.hasUsers || installLockDetected));
      }
    } catch (e: any) {
      setDbTestResult({
        success: false,
        message: e?.message || 'Échec de connexion au serveur de base de données.',
      });
    } finally {
      setDbTesting(false);
    }
  };

  const isConfirmedExistingDb = Boolean(dbTestResult?.hasUsers || installLockDetected);

  const handleUnlockFreshInstall = async () => {
    setUnlockingInstall(true);
    try {
      const ok = await api.unlockInstallLock();
      if (ok) {
        setInstallLockDetected(null);
        setUseExistingDb(false);
        setDbTestResult(null);
        setCurrentStep('welcome');
      }
    } finally {
      setUnlockingInstall(false);
    }
  };

  const handleStartInstallation = async () => {
    setAdminError(null);
    if (!isConfirmedExistingDb && (!adminAccount.firstName.trim() || !adminAccount.lastName.trim())) {
      setAdminError('Veuillez saisir votre prénom et votre nom.');
      return;
    }
    if (!adminAccount.email.trim() || !adminAccount.email.includes('@')) {
      setAdminError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (!isConfirmedExistingDb) {
      const pwdCheck = validateStrongPassword(adminAccount.password);
      if (!pwdCheck.valid) {
        setAdminError(pwdCheck.message || 'Mot de passe administrateur trop faible.');
        return;
      }
    }
    if (isConfirmedExistingDb && !adminAccount.password) {
      setAdminError('Veuillez saisir le mot de passe du compte administrateur existant.');
      return;
    }
    if (!isConfirmedExistingDb && adminAccount.password !== adminAccount.confirmPassword) {
      setAdminError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    const hasRemoteDb = Boolean(
      dbConfig.connectionString?.trim() ||
        (dbConfig.host.trim() && dbConfig.database.trim() && dbConfig.username.trim())
    );

    setInstallError(null);
    setCurrentStep('progress');
    setInstallProgress(15);
    setCurrentLog('Initialisation...');
    setLogs(['> Initialisation du moteur d\'installation sav.app...']);

    if (hasRemoteDb) {
      setLogs((prev) => [
        ...prev,
        dbConfig.connectionString?.trim()
          ? `> Connexion au serveur ${dbConfig.engine.toUpperCase()} via URI Supabase / PostgreSQL...`
          : `> Connexion au serveur ${dbConfig.engine.toUpperCase()} (${dbConfig.host}:${dbConfig.port})...`,
      ]);
      setInstallProgress(40);
      setCurrentLog('Création du schéma SQL et des tables...');
    } else {
      setLogs((prev) => [
        ...prev,
        '> Mode local navigateur sélectionné (aucun serveur SQL distant renseigné).',
      ]);
      setInstallProgress(45);
    }

    const res = await api.runInstallation({
      dbConfig,
      shopInfo: {
        ...shopInfo,
        name: shopInfo.name.trim() || 'Mon Atelier SAV',
        language,
      },
      adminAccount: {
        ...adminAccount,
        firstName: adminAccount.firstName.trim() || 'Admin',
        lastName: adminAccount.lastName.trim() || 'sav.app',
      },
      useExistingDb,
    });

    if (!res.success) {
      setInstallError(res.message || 'Échec de connexion ou d\'initialisation de la base de données.');
      setCurrentLog('');
      setLogs((prev) => [...prev, `> ERREUR : ${res.message || 'Installation interrompue.'}`]);
      return;
    }

    setInstallProgress(85);
    setCurrentLog('Validation du compte administrateur et synchronisation...');
    setLogs((prev) => [
      ...prev,
      hasRemoteDb
        ? `> Tables '${dbConfig.prefix}*' initialisées sur '${dbConfig.database}'... OK`
        : '> Stockage local initialisé... OK',
      `> Compte super-administrateur créé pour ${adminAccount.email}... OK`,
    ]);

    await new Promise((r) => setTimeout(r, 300));
    setInstallProgress(100);
    setCurrentLog('');
    setLogs((prev) => [...prev, '> Installation terminée avec succès.']);

    // Retirer l'installeur PHP et son verrou après installation réussie
    try {
      await systemService.removeInstaller();
    } catch {
      // L'installeur peut rester si le retrait échoue (droits, fichier verrouillé)
    }

    await new Promise((r) => setTimeout(r, 250));
    setCurrentStep('complete');
  };

  const stepList = [
    { id: 'welcome', label: i18n.steps.welcome },
    { id: 'system_check', label: i18n.steps.system_check },
    { id: 'database', label: i18n.steps.database },
    { id: 'shop_info', label: i18n.steps.shop_info },
    { id: 'admin_account', label: i18n.steps.admin_account },
    { id: 'progress', label: i18n.steps.progress },
    { id: 'complete', label: i18n.steps.complete },
  ];

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-between text-slate-100 font-sans">
      {/* Top PrestaShop-like Installer Header */}
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-md px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white p-1 flex items-center justify-center shadow-sm overflow-hidden shrink-0">
              <img
                src="/favicon.svg"
                alt={APP_BRAND_NAME}
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white uppercase">
                  {APP_BRAND_NAME}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-blue-950 text-blue-400 border border-blue-800/80 font-mono">
                  {i18n.headerBadge} v{APP_SHORT_VERSION}
                </span>
              </div>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1.5" data-no-translate>
            {SUPPORTED_LANGUAGES.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => handleSelectLanguage(opt.code)}
                title={opt.nativeName}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  language === opt.code && languageChosen
                    ? 'bg-blue-600 text-white border border-blue-500'
                    : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-100 hover:border-slate-700'
                }`}
              >
                {opt.shortCode}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 my-auto">
        <div className="bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[560px]">
          {/* Stepper Navigation Sidebar */}
          <div className="md:col-span-4 bg-slate-900/60 p-6 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col justify-between">
            <div className="space-y-4">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                {i18n.sidebarTitle}
              </span>

              <nav className="space-y-1">
                {stepList.map((st, idx) => {
                  const isActive = currentStep === st.id;
                  const stepIndex = stepList.findIndex((s) => s.id === currentStep);
                  const isDone = stepIndex > idx;

                  return (
                    <div
                      key={st.id}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                          : isDone
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : isDone
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {isDone ? <Check className="w-3 h-3" /> : idx + 1}
                      </div>
                      <span>{st.label}</span>
                    </div>
                  );
                })}
              </nav>
            </div>

            <div className="pt-6 border-t border-slate-800/80 text-[11px] text-slate-500 space-y-1 font-mono">
              <div>{i18n.versionCore} : {APP_FULL_VERSION}</div>
            </div>
          </div>

          {/* Step Content Viewport */}
          <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-between bg-slate-950">
            {/* Step 1: Language Selection & License */}
            {currentStep === 'welcome' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    {i18n.welcome.title} {APP_BRAND_NAME}
                  </h2>
                </div>

                {/* Mandatory Language Selection BEFORE accepting license */}
                <div className="p-4 bg-slate-900 rounded-xl border border-slate-800 text-xs space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-slate-200">
                    <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>{i18n.welcome.chooseLanguageTitle}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {i18n.welcome.chooseLanguageHint}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" data-no-translate>
                    {SUPPORTED_LANGUAGES.map((opt) => {
                      const isSelected = languageChosen && language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => handleSelectLanguage(opt.code)}
                          className={`px-3 py-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                            isSelected
                              ? 'bg-blue-600/20 border-blue-500 text-white ring-1 ring-blue-500/40'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white'
                          }`}
                        >
                          <span className="text-lg leading-none" aria-hidden="true">{opt.flag}</span>
                          <span className="text-[11px] font-semibold">{opt.nativeName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* License Agreement (unlocked once a language is chosen) */}
                <div
                  className={`p-4 bg-slate-900 rounded-xl border border-slate-800 text-xs space-y-2 transition-opacity ${
                    languageChosen ? 'opacity-100' : 'opacity-60'
                  }`}
                >
                  <span className="font-semibold text-slate-200 block">
                    {i18n.welcome.licenseTitle}
                  </span>
                  <div
                    className="p-3.5 bg-slate-950 rounded-lg border border-slate-800/80 max-h-56 overflow-y-auto text-slate-300 text-[11px] leading-relaxed space-y-2"
                    data-no-translate
                  >
                    {parseTermsMarkdown(TERMS_OF_USE_BY_LANG[language] || TERMS_OF_USE_BY_LANG.fr).map((block, idx) => {
                      const renderInline = (value: string) =>
                        tokenizeTermsInline(value).map((tok, ti) =>
                          tok.kind === 'bold' ? (
                            <strong key={ti} className="font-semibold text-slate-100">
                              {tok.value}
                            </strong>
                          ) : tok.kind === 'code' ? (
                            <code
                              key={ti}
                              className="px-1 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-slate-200"
                            >
                              {tok.value}
                            </code>
                          ) : (
                            <React.Fragment key={ti}>{tok.value}</React.Fragment>
                          )
                        );

                      if (block.kind === 'h1') {
                        return (
                          <h4 key={idx} className="text-xs font-bold text-white tracking-tight">
                            {renderInline(block.text)}
                          </h4>
                        );
                      }
                      if (block.kind === 'h2') {
                        return (
                          <h5 key={idx} className="text-[11px] font-bold text-slate-100 pt-1">
                            {renderInline(block.text)}
                          </h5>
                        );
                      }
                      if (block.kind === 'hr') {
                        return <hr key={idx} className="border-slate-800 my-2" />;
                      }
                      if (block.kind === 'ul') {
                        return (
                          <ul key={idx} className="list-disc pl-4 space-y-1 text-slate-300">
                            {block.items.map((item, li) => (
                              <li key={li}>{renderInline(item)}</li>
                            ))}
                          </ul>
                        );
                      }
                      if (block.kind === 'ol') {
                        return (
                          <ol key={idx} className="list-decimal pl-4 space-y-1 text-slate-300">
                            {block.items.map((item, li) => (
                              <li key={li}>{renderInline(item)}</li>
                            ))}
                          </ol>
                        );
                      }
                      return (
                        <p key={idx} className="text-slate-400">
                          {renderInline(block.text)}
                        </p>
                      );
                    })}
                  </div>
                  {!languageChosen && (
                    <p className="text-[11px] text-amber-400 pt-1">
                      {i18n.welcome.languageRequiredHint}
                    </p>
                  )}
                  <label
                    className={`flex items-center gap-2 pt-2 text-xs ${
                      languageChosen ? 'text-slate-300 cursor-pointer' : 'text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!languageChosen}
                      checked={licenseAccepted}
                      onChange={(e) => setLicenseAccepted(e.target.checked)}
                      className="rounded bg-slate-800 border-slate-700 text-blue-600 disabled:opacity-50"
                    />
                    <span>{i18n.welcome.acceptLicense}</span>
                  </label>
                </div>

                <div className="flex justify-end pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={!languageChosen || !licenseAccepted}
                    onClick={() => setCurrentStep('system_check')}
                    className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold shadow-md transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>{i18n.welcome.continueBtn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: System Check */}
            {currentStep === 'system_check' && (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-white tracking-tight">
                      Vérification des Prérequis Réels
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Contrôle en direct du serveur, des pilotes SQL et de votre navigateur.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={checksLoading}
                    onClick={runLiveSystemChecks}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checksLoading ? 'animate-spin' : ''}`} />
                    <span>Revérifier</span>
                  </button>
                </div>

                <div className="border border-slate-800 rounded-xl overflow-hidden text-xs divide-y divide-slate-800/80">
                  {checksLoading && systemChecks.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 flex items-center justify-center gap-2 bg-slate-900/60">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
                      <span>Vérification en cours sur le serveur...</span>
                    </div>
                  ) : (
                    systemChecks.map((check) => (
                      <div
                        key={check.id}
                        className="flex items-center justify-between gap-3 p-3 bg-slate-900/60"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {check.status === 'ok' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : check.status === 'warning' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-200">{check.label}</div>
                            <div className="text-[11px] text-slate-500">Requis : {check.required}</div>
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold shrink-0 text-right ${
                            check.status === 'ok'
                              ? 'text-emerald-400'
                              : check.status === 'warning'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {check.current}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('welcome')}
                    className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Retour</span>
                  </button>

                  <button
                    type="button"
                    disabled={checksLoading || systemChecks.some((c) => c.status === 'error')}
                    onClick={() => setCurrentStep('database')}
                    className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                  >
                    <span>Configurer la Base de Données</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Database Configuration */}
            {currentStep === 'database' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    Connexion à votre Base de Données Réelle
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Compatible <strong>Supabase (PostgreSQL)</strong>, MySQL & MariaDB (OVH, Hostinger, o2switch, VPS).
                  </p>
                </div>

                {installLockDetected && (
                  <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-700/70 text-xs text-amber-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-semibold text-amber-300">
                          Installation précédente détectée (<code className="font-mono">install.lock</code>)
                        </div>
                        <p className="text-[11px] text-amber-200/80 leading-relaxed">
                          Base enregistrée : <strong className="font-mono">{installLockDetected.dbHost || 'SQL'} / {installLockDetected.dbName || 'postgres'}</strong>. Le fichier <code className="font-mono">.env</code> est manquant : saisissez simplement votre mot de passe SQL (ou URI) pour reconnecter l'atelier sans tout reconfigurer.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={unlockingInstall}
                      onClick={handleUnlockFreshInstall}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-700/60 text-amber-200 text-[11px] font-semibold shrink-0 disabled:opacity-50"
                    >
                      {unlockingInstall ? 'Déverrouillage...' : 'Nouvelle installation'}
                    </button>
                  </div>
                )}

                <div className="space-y-3 text-xs">
                  {/* Engine choice */}
                  <div>
                    <label className="block text-slate-400 mb-1">Moteur SQL supporté</label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'postgresql', label: 'Supabase / PostgreSQL' },
                        { id: 'mariadb', label: 'MariaDB 10 / 11' },
                        { id: 'mysql', label: 'MySQL 8.0+' },
                      ].map((eng) => (
                        <button
                          type="button"
                          key={eng.id}
                          onClick={() => {
                            const nextEngine = eng.id as DatabaseEngine;
                            const isPg = nextEngine === 'postgresql';
                            setDbConfig((prev) => ({
                              ...prev,
                              engine: nextEngine,
                              port: isPg
                                ? (prev.port === 3306 ? 5432 : prev.port)
                                : (prev.port === 5432 || prev.port === 6543 ? 3306 : prev.port),
                              database: isPg ? (prev.database || 'postgres') : (prev.database === 'postgres' ? '' : prev.database),
                              username: isPg ? (prev.username || 'postgres') : (prev.username === 'postgres' ? '' : prev.username),
                              hostingPreset: isPg ? 'supabase' : prev.hostingPreset,
                            }));
                          }}
                          className={`p-2 rounded-lg border text-center font-medium transition-colors ${
                            dbConfig.engine === eng.id
                              ? 'bg-blue-600 text-white border-blue-500'
                              : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                          }`}
                        >
                          {eng.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {dbConfig.engine === 'postgresql' && (
                    <div>
                      <label className="block text-slate-400 mb-1">
                        URI de connexion Supabase / PostgreSQL (optionnel)
                      </label>
                      <input
                        type="password"
                        value={dbConfig.connectionString || ''}
                        onChange={(e) => setDbConfig({ ...dbConfig, connectionString: e.target.value })}
                        placeholder="postgresql://postgres:MOT_DE_PASSE@db.xxxx.supabase.co:5432/postgres"
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                      <span className="text-[10px] text-slate-500 mt-1 block">
                        Collez l'URI Supabase (Connect → Connection string) ou renseignez les champs séparés ci-dessous. SSL géré automatiquement (sans DB_SSL).
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-slate-400 mb-1">Hôte du serveur (Host)</label>
                      <input
                        type="text"
                        value={dbConfig.host}
                        onChange={(e) => setDbConfig({ ...dbConfig, host: e.target.value })}
                        placeholder={dbConfig.engine === 'postgresql' ? 'ex: aws-0-eu-central-1.pooler.supabase.com' : 'ex: 127.0.0.1 ou xxx.mysql.db'}
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Port</label>
                      <input
                        type="number"
                        value={dbConfig.port}
                        onChange={(e) =>
                          setDbConfig({
                            ...dbConfig,
                            port: Number(e.target.value) || (dbConfig.engine === 'postgresql' ? 5432 : 3306),
                          })
                        }
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">Nom de la Base (Database)</label>
                      <input
                        type="text"
                        value={dbConfig.database}
                        onChange={(e) => setDbConfig({ ...dbConfig, database: e.target.value })}
                        placeholder={dbConfig.engine === 'postgresql' ? 'postgres' : 'ex: savapp_production'}
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Préfixe des tables</label>
                      <input
                        type="text"
                        value={dbConfig.prefix}
                        onChange={(e) => setDbConfig({ ...dbConfig, prefix: e.target.value })}
                        placeholder="sav_"
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1">Identifiant Utilisateur</label>
                      <input
                        type="text"
                        value={dbConfig.username}
                        onChange={(e) => setDbConfig({ ...dbConfig, username: e.target.value })}
                        placeholder={dbConfig.engine === 'postgresql' ? 'postgres ou postgres.projet' : 'ex: savapp_user'}
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Mot de passe BDD</label>
                      <input
                        type="password"
                        value={dbConfig.password || ''}
                        onChange={(e) => setDbConfig({ ...dbConfig, password: e.target.value })}
                        placeholder="••••••••"
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-[11px] text-emerald-400 font-medium">
                        {dbConfig.engine === 'postgresql'
                          ? 'SSL, certificats et base existante détectés automatiquement'
                          : 'Certificats SSL et base existante détectés automatiquement'}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={
                        dbTesting ||
                        (!dbConfig.connectionString?.trim() &&
                          (!dbConfig.host.trim() || !dbConfig.database.trim() || !dbConfig.username.trim()))
                      }
                      onClick={handleTestDatabase}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${dbTesting ? 'animate-spin' : ''}`} />
                      <span>{dbTesting ? 'Test en cours...' : 'Tester la connexion'}</span>
                    </button>
                  </div>

                  {dbTestResult && (
                    <div
                      className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                        dbTestResult.success
                          ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                          : 'bg-rose-950/60 border-rose-800 text-rose-300'
                      }`}
                    >
                      {dbTestResult.success ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-semibold">{dbTestResult.message}</div>
                        {dbTestResult.success && dbTestResult.version && (
                          <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                            Latence : {dbTestResult.latencyMs} ms · Version : {dbTestResult.version}
                          </div>
                        )}
                        {dbTestResult.success && dbTestResult.hasUsers && (
                          <div className="text-[11px] text-blue-300 mt-1">
                            Base déjà initialisée détectée : saisissez vos identifiants administrateur existants à l'étape 5 pour la reconnecter.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('system_check')}
                    className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Retour</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {(useExistingDb || isConfirmedExistingDb) ? (
                      <>
                        <button
                          type="button"
                          disabled={
                            !dbConfig.connectionString?.trim() &&
                            (!dbConfig.host.trim() || !dbConfig.database.trim() || !dbConfig.username.trim())
                          }
                          onClick={() => setCurrentStep('shop_info')}
                          className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-lg text-xs font-medium transition-colors"
                        >
                          <span>Atelier (optionnel)</span>
                        </button>
                        <button
                          type="button"
                          disabled={
                            !dbConfig.connectionString?.trim() &&
                            (!dbConfig.host.trim() || !dbConfig.database.trim() || !dbConfig.username.trim())
                          }
                          onClick={() => setCurrentStep('admin_account')}
                          className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                        >
                          <span>Passer à l'authentification Admin</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          !dbConfig.connectionString?.trim() &&
                          (!dbConfig.host.trim() || !dbConfig.database.trim() || !dbConfig.username.trim())
                        }
                        onClick={() => setCurrentStep('shop_info')}
                        className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                      >
                        <span>Informations Atelier</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step 4: Shop Info, Logo & Payment Methods */}
            {currentStep === 'shop_info' && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                      <span>Atelier, Identité Visuelle & Moyens de Paiement</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Personnalisez l'enseigne légale, le logo de caisse et les moyens d'encaissement client.
                    </p>
                  </div>
                </div>

                {/* 3 Sub-tabs Navigation */}
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950/70 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShopSubTab('details')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all ${
                      shopSubTab === 'details'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
                    }`}
                  >
                    <Store className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">1. Enseigne & Légal</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShopSubTab('logo')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all ${
                      shopSubTab === 'logo'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">2. Logo de l'Atelier</span>
                    {shopInfo.logoUrl && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Logo configuré" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShopSubTab('payments')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:px-3 rounded-lg text-xs font-semibold transition-all ${
                      shopSubTab === 'payments'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">3. Moyens de Paiement</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 font-mono hidden sm:inline">
                      {shopInfo.paymentMethods.filter((p) => p.enabled).length}
                    </span>
                  </button>
                </div>

                {/* Sub-tab 1: Enseigne & Coordonnées */}
                {shopSubTab === 'details' && (
                  <div className="space-y-3 text-xs animate-in fade-in duration-200">
                    {shopError && (
                      <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-xs">
                        {shopError}
                      </div>
                    )}
                    <CompanySearchBox
                      variant="dark"
                      label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                      placeholder="Nom de votre atelier ou n° SIRET..."
                      onSelect={(company) => {
                        setShopError(null);
                        setShopInfo((prev) => ({
                          ...prev,
                          name: company.commercialName || company.name || prev.name,
                          legalForm: company.legalForm || prev.legalForm,
                          siret: company.siret || prev.siret,
                          address: company.address || prev.address,
                          postalCode: company.postalCode || prev.postalCode,
                          city: company.city || prev.city,
                        }));
                      }}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2">
                        <label className="block text-slate-400 mb-1">Nom Commercial de l'Atelier / Enseigne *</label>
                        <input
                          type="text"
                          value={shopInfo.name}
                          onChange={(e) => {
                            setShopError(null);
                            setShopInfo({ ...shopInfo, name: e.target.value });
                          }}
                          placeholder="ex: Atelier Réparation Tech"
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-600"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Forme Juridique & Capital</label>
                        <input
                          type="text"
                          list="installer-legal-forms"
                          value={shopInfo.legalForm}
                          onChange={(e) => setShopInfo({ ...shopInfo, legalForm: e.target.value })}
                          placeholder="ex: SAS, SARL, SASU, Micro-entreprise"
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white"
                        />
                        <datalist id="installer-legal-forms">
                          <option value="SAS (Société par Actions Simplifiée)" />
                          <option value="SASU (Société par Actions Simplifiée Unipersonnelle)" />
                          <option value="SARL (Société à Responsabilité Limitée)" />
                          <option value="EURL (Entreprise Unipersonnelle à Responsabilité Limitée)" />
                          <option value="Micro-entreprise / Auto-entrepreneur" />
                          <option value="EI (Entreprise Individuelle)" />
                          <option value="SA (Société Anonyme)" />
                          <option value="SNC (Société en Nom Collectif)" />
                        </datalist>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Téléphone de l'Atelier</label>
                        <input
                          type="tel"
                          value={shopInfo.phone}
                          onChange={(e) => setShopInfo({ ...shopInfo, phone: e.target.value })}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Email Officiel</label>
                        <input
                          type="email"
                          value={shopInfo.email}
                          onChange={(e) => setShopInfo({ ...shopInfo, email: e.target.value })}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="block text-slate-400 mb-1">Adresse</label>
                        <input
                          type="text"
                          value={shopInfo.address}
                          onChange={(e) => setShopInfo({ ...shopInfo, address: e.target.value })}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Ville & CP</label>
                        <input
                          type="text"
                          value={`${shopInfo.postalCode} ${shopInfo.city}`}
                          onChange={(e) => {
                            const parts = e.target.value.split(' ');
                            setShopInfo({ ...shopInfo, postalCode: parts[0] || '', city: parts.slice(1).join(' ') || '' });
                          }}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Numéro SIRET (14 chiffres)</label>
                        <input
                          type="text"
                          value={shopInfo.siret}
                          onChange={(e) => setShopInfo({ ...shopInfo, siret: e.target.value })}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Taux TVA par défaut (%)</label>
                        <select
                          value={shopInfo.defaultTvaRate}
                          onChange={(e) => setShopInfo({ ...shopInfo, defaultTvaRate: Number(e.target.value) })}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono"
                        >
                          <option value={20}>20.00 % (Régime Normal France)</option>
                          <option value={10}>10.00 % (Intermédiaire)</option>
                          <option value={5.5}>5.50 % (Réduit)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-tab 2: Logo de l'Atelier */}
                {shopSubTab === 'logo' && (
                  <div className="space-y-4 text-xs animate-in fade-in duration-200">
                    <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col md:flex-row items-center gap-4">
                      {/* Logo Preview box */}
                      <div className="w-24 h-24 rounded-2xl bg-white/5 border border-slate-700/80 flex items-center justify-center p-2 relative overflow-hidden shrink-0 shadow-inner">
                        {shopInfo.logoUrl ? (
                          <img
                            src={shopInfo.logoUrl}
                            alt="Aperçu Logo"
                            className="max-w-full max-h-full object-contain"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-slate-500 text-center">
                            <ImageIcon className="w-7 h-7 text-slate-600 mb-1" />
                            <span className="text-[10px]">Aucun logo</span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 space-y-2 text-xs w-full">
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-white text-sm">Logo Officiel de l'Enseigne</h4>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-blue-950 text-blue-400 border border-blue-800/60">
                              Reçus 80mm & Devis PDF
                            </span>
                          </div>
                          <p className="text-slate-400 text-[11px] mt-0.5">
                            Téléversez votre propre image ou sélectionnez l'un des emblèmes professionnels ci-dessous.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <label className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Téléverser une image (PNG, JPG, SVG)</span>
                            <input
                              type="file"
                              accept="image/png, image/jpeg, image/svg+xml, image/webp"
                              onChange={handleLogoUpload}
                              className="hidden"
                            />
                          </label>

                          {shopInfo.logoUrl && (
                            <button
                              type="button"
                              onClick={() => setShopInfo((prev) => ({ ...prev, logoUrl: '' }))}
                              className="px-3 py-1.5 bg-slate-800 hover:bg-rose-950 hover:text-rose-300 text-slate-300 rounded-lg text-xs font-medium border border-slate-700 transition-colors flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Effacer le logo</span>
                            </button>
                          )}
                        </div>

                        <div className="pt-1">
                          <label className="block text-slate-400 text-[11px] mb-1">
                            Ou lien URL direct vers votre logo en ligne :
                          </label>
                          <input
                            type="url"
                            value={shopInfo.logoUrl}
                            onChange={(e) => setShopInfo({ ...shopInfo, logoUrl: e.target.value })}
                            placeholder="https://mon-atelier-reparation.fr/logo.png"
                            className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Preset gallery */}
                    <div className="space-y-2">
                      <label className="block text-slate-300 text-xs font-semibold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>Logos préconçus pour Atelier Électronique & Réparation (sélection rapide) :</span>
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        {PRESET_LOGOS.map((preset) => {
                          const isSelected = shopInfo.logoUrl === preset.svg;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setShopInfo((prev) => ({ ...prev, logoUrl: preset.svg }))}
                              className={`p-2.5 rounded-xl border text-left flex flex-col items-center gap-2 transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-950/70 border-blue-500 ring-2 ring-blue-500/40 shadow-sm'
                                  : 'bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-800/50'
                              }`}
                            >
                              <img
                                src={preset.svg}
                                alt={preset.label}
                                className="w-11 h-11 object-contain rounded-xl shadow-2xs"
                              />
                              <span className="text-[11px] font-semibold text-slate-300 text-center leading-tight truncate w-full">
                                {preset.label}
                              </span>
                              {isSelected ? (
                                <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                                  <Check className="w-3 h-3" /> Sélectionné
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">Choisir</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-tab 3: Moyens de Paiement (Identique au design de l'image utilisateur) */}
                {shopSubTab === 'payments' && (
                  <div className="space-y-4 text-xs animate-in fade-in duration-200">
                    {/* Header Card */}
                    <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-950/80 border border-emerald-800 text-emerald-400 flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            SECTION ACTIVE
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 font-medium">
                            Personnalisable
                          </span>
                        </div>
                        <h3 className="font-bold text-white text-sm mt-0.5">Moyens de paiement</h3>
                        <p className="text-slate-400 text-xs mt-0.5 leading-relaxed">
                          Personnalisez vos moyens d'encaissement client (caisse, factures — Stripe, PayPal, SumUp, Alma...) et vos modes de règlement.
                        </p>
                      </div>
                    </div>

                    {/* Main Payment Methods Card */}
                    <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-800 space-y-3">
                      <div className="flex items-start gap-2.5 border-b border-slate-800/80 pb-3">
                        <div className="w-7 h-7 rounded-lg bg-indigo-950/80 border border-indigo-800 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
                          <CreditCard className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-bold text-white text-xs">
                            Moyens de paiement — Encaissement client
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Personnalisez les moyens proposés en caisse et sur les factures (Stripe, PayPal, SumUp, Alma...). Le libellé exact apparaît sur les documents et exports.
                          </p>
                        </div>
                      </div>

                      {/* Payment Methods List */}
                      <div className="space-y-2">
                        {shopInfo.paymentMethods.map((method) => {
                          return (
                            <div
                              key={method.id}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                                method.enabled
                                  ? 'bg-slate-900/90 border-slate-700/80'
                                  : 'bg-slate-950/40 border-slate-800/60 opacity-60'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <GripVertical className="w-3.5 h-3.5 text-slate-600 cursor-grab shrink-0" />
                                <div className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700/60 flex items-center justify-center shrink-0">
                                  {getFamilyIcon(method.family)}
                                </div>
                                <span className="font-semibold text-white text-xs truncate">
                                  {method.label}
                                </span>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${getFamilyBadgeStyle(
                                    method.family
                                  )}`}
                                >
                                  {method.badge || method.family}
                                </span>
                                {method.isDefault && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md font-medium bg-slate-800 text-slate-300 border border-slate-700">
                                    Par défaut
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {!method.isDefault && method.enabled && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetDefaultPaymentMethod(method.id)}
                                    className="px-2 py-1 text-[10px] text-slate-400 hover:text-white rounded bg-slate-800 hover:bg-slate-700 border border-slate-700/60 transition-colors"
                                    title="Définir comme moyen de paiement par défaut"
                                  >
                                    Définir par défaut
                                  </button>
                                )}

                                {/* Toggle switch */}
                                <button
                                  type="button"
                                  onClick={() => handleTogglePaymentMethod(method.id)}
                                  className={`w-9 h-5 rounded-full p-0.5 transition-colors relative flex items-center ${
                                    method.enabled ? 'bg-emerald-600' : 'bg-slate-700'
                                  }`}
                                  title={method.enabled ? 'Désactiver' : 'Activer'}
                                >
                                  <div
                                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                      method.enabled ? 'translate-x-4' : 'translate-x-0'
                                    }`}
                                  />
                                </button>

                                {/* Delete custom method */}
                                {shopInfo.paymentMethods.length > 1 && !method.isDefault && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePaymentMethod(method.id)}
                                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors rounded"
                                    title="Supprimer ce moyen"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Quick Add Bar (Comme sur la capture d'écran) */}
                      <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-2 border-t border-slate-800/80">
                        <div className="relative flex-1">
                          <input
                            type="text"
                            value={newPaymentLabel}
                            onChange={(e) => setNewPaymentLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddPaymentMethod();
                              }
                            }}
                            placeholder="+ Ex : SumUp, PayPal, Alma 3x, Stripe..."
                            className="w-full text-xs p-2.5 bg-slate-900 border border-slate-700/80 rounded-xl text-white placeholder-slate-500 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                          />
                        </div>
                        <select
                          value={newPaymentFamily}
                          onChange={(e) => setNewPaymentFamily(e.target.value as PaymentMethodFamily)}
                          className="text-xs p-2.5 bg-slate-900 border border-slate-700/80 rounded-xl text-white font-medium focus:border-indigo-500 shrink-0"
                        >
                          <option value="card">Carte (TPE / Stripe / SumUp)</option>
                          <option value="cash">Espèces (Caisse)</option>
                          <option value="cheque">Chèque</option>
                          <option value="transfer">Virement</option>
                          <option value="finance">Financement (Alma 3x, Klarna)</option>
                          <option value="other">Autre moyen</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleAddPaymentMethod}
                          disabled={!newPaymentLabel.trim()}
                          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-md transition-colors shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Ajouter</span>
                        </button>
                      </div>

                      {/* NF525 Information Tip */}
                      <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400 flex items-start gap-2 mt-2">
                        <span className="shrink-0 text-base leading-none mt-0.5">💡</span>
                        <span>
                          <strong className="text-slate-300">La famille</strong> détermine le comportement en caisse (NF525), le rapport Z et la comptabilité. Pour les prestataires qui vous reversent les fonds (Alma, Stripe, PayPal...), choisissez <em>Financement</em> ou <em>Virement</em>.
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 4 Footer Navigation */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                  <div className="flex items-center gap-2">
                    {shopSubTab === 'details' ? (
                      <button
                        type="button"
                        onClick={() => setCurrentStep('database')}
                        className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Retour Base de données</span>
                      </button>
                    ) : shopSubTab === 'logo' ? (
                      <button
                        type="button"
                        onClick={() => setShopSubTab('details')}
                        className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Retour Coordonnées</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShopSubTab('logo')}
                        className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Retour Logo</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {shopSubTab === 'details' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!shopInfo.name.trim()) {
                            setShopError("Veuillez renseigner le nom commercial de l'atelier.");
                            return;
                          }
                          setShopError(null);
                          setShopSubTab('logo');
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                      >
                        <span>Choisir le Logo (2/3)</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}

                    {shopSubTab === 'logo' && (
                      <button
                        type="button"
                        onClick={() => setShopSubTab('payments')}
                        className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                      >
                        <span>Moyens de Paiement (3/3)</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}

                    {shopSubTab === 'payments' && (
                      <button
                        type="button"
                        onClick={() => setCurrentStep('admin_account')}
                        className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-md transition-colors"
                      >
                        <span>Créer le Compte Admin</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Step 5: Admin Account */}
            {currentStep === 'admin_account' && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    {isConfirmedExistingDb || useExistingDb
                      ? 'Connexion au Compte Administrateur Existant'
                      : 'Création du Compte Super-Administrateur'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {isConfirmedExistingDb || useExistingDb
                      ? 'Cette base contient déjà des comptes : saisissez les identifiants de votre compte administrateur pour régénérer .env et reconnecter vos données.'
                      : 'Cet utilisateur aura les droits complets sur les modules, la comptabilité et la gestion des accès.'}
                  </p>
                </div>

                <div className="space-y-3 text-xs">
                  {adminError && (
                    <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{adminError}</span>
                    </div>
                  )}

                  {!isConfirmedExistingDb && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Prénom *</label>
                        <input
                          type="text"
                          value={adminAccount.firstName}
                          onChange={(e) => setAdminAccount({ ...adminAccount, firstName: e.target.value })}
                          placeholder="Prénom"
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-600"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 mb-1">Nom de famille *</label>
                        <input
                          type="text"
                          value={adminAccount.lastName}
                          onChange={(e) => setAdminAccount({ ...adminAccount, lastName: e.target.value })}
                          placeholder="Nom"
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white placeholder-slate-600"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-slate-400 mb-1">Adresse E-mail de Connexion (Login) *</label>
                    <input
                      type="email"
                      value={adminAccount.email}
                      onChange={(e) => setAdminAccount({ ...adminAccount, email: e.target.value })}
                      placeholder="admin@mon-atelier.fr"
                      className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                    />
                  </div>

                  <div className={isConfirmedExistingDb ? '' : 'grid grid-cols-2 gap-3'}>
                    <div>
                      <label className="block text-slate-400 mb-1">Mot de passe Administrateur *</label>
                      <input
                        type="password"
                        value={adminAccount.password}
                        onChange={(e) => setAdminAccount({ ...adminAccount, password: e.target.value })}
                        placeholder={isConfirmedExistingDb ? 'Mot de passe actuel' : 'Min. 13 car. (Maj, min, chiffre, spécial)'}
                        className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                      />
                    </div>
                    {!isConfirmedExistingDb && (
                      <div>
                        <label className="block text-slate-400 mb-1">Confirmer mot de passe *</label>
                        <input
                          type="password"
                          value={adminAccount.confirmPassword}
                          onChange={(e) => setAdminAccount({ ...adminAccount, confirmPassword: e.target.value })}
                          placeholder="Confirmer"
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600"
                        />
                      </div>
                    )}
                  </div>

                  {!isConfirmedExistingDb && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 px-3 py-2.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px]">
                      {getPasswordRules(adminAccount.password).map((rule) => (
                        <div
                          key={rule.key}
                          className={`flex items-center gap-1.5 ${rule.met ? 'text-emerald-400' : 'text-slate-400'}`}
                        >
                          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.met ? 'text-emerald-400' : 'text-slate-600'}`} />
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {!isConfirmedExistingDb && (
                    <div className="p-3 bg-blue-950/40 border border-blue-900/60 rounded-xl space-y-1">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-blue-300">
                        <input
                          type="checkbox"
                          checked={adminAccount.enablePasskey}
                          onChange={(e) => setAdminAccount({ ...adminAccount, enablePasskey: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-blue-600"
                        />
                        <span>Activer l'enrôlement WebAuthn / Passkey (Touch ID / Face ID / Clé FIDO2)</span>
                      </label>
                      <p className="text-[11px] text-slate-400 pl-6">
                        Permet de vous connecter sans mot de passe depuis vos terminaux mobiles ou tablettes de comptoir.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(isConfirmedExistingDb || useExistingDb ? 'database' : 'shop_info')}
                    className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white text-xs font-medium"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Retour</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleStartInstallation}
                    className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold shadow-lg shadow-emerald-950/50 transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isConfirmedExistingDb || useExistingDb
                        ? 'Reconnecter sav.app'
                        : "Lancer l'Installation de sav.app"}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Step 6: Progress Bar & Terminal Logs */}
            {currentStep === 'progress' && (
              <div className="space-y-6 my-auto">
                <div className="text-center space-y-2">
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    {installError ? 'Erreur lors de l\'installation' : 'Installation en cours...'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Configuration des tables SQL, scellement NF525 et création du compte administrateur.
                  </p>
                </div>

                {/* Progress bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Progression</span>
                    <span className={`font-bold ${installError ? 'text-rose-400' : 'text-blue-400'}`}>{installProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-900 h-3 rounded-full overflow-hidden p-0.5 border border-slate-800">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${installError ? 'bg-rose-600' : 'bg-blue-600'}`}
                      style={{ width: `${installProgress}%` }}
                    />
                  </div>
                </div>

                {/* Console Log window */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 font-mono text-[11px] text-emerald-400 space-y-1 h-48 overflow-y-auto shadow-inner">
                  <div className="text-slate-500">// Console de déploiement sav.app</div>
                  {logs.map((log, index) => (
                    <div key={index} className={log.startsWith('> ERREUR') ? 'text-rose-400 font-semibold' : ''}>{log}</div>
                  ))}
                  {currentLog && !installError && <div className="text-blue-300 animate-pulse">&gt; {currentLog}</div>}
                </div>

                {installError && (
                  <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-800 text-xs text-rose-200 space-y-3">
                    <div className="flex items-start gap-2">
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-rose-300">Échec de la connexion ou de l'initialisation</div>
                        <div className="mt-0.5">{installError}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setCurrentStep('database')}
                        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-semibold"
                      >
                        Modifier la Base de Données
                      </button>
                      <button
                        type="button"
                        onClick={handleStartInstallation}
                        className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-semibold"
                      >
                        Réessayer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 7: Completed */}
            {currentStep === 'complete' && (
              <div className="space-y-6 text-center my-auto">
                <div className="w-16 h-16 rounded-2xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg">
                  <CheckCircle2 className="w-8 h-8" />
                </div>

                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Installation Terminée avec Succès !
                  </h2>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    La base de données <strong className="text-white font-mono">{dbConfig.database}</strong> est connectée et les tables sont prêtes.
                  </p>
                </div>

                <div className="p-4 bg-amber-950/40 border border-amber-900/60 rounded-xl text-xs text-amber-200 text-left space-y-1 max-w-lg mx-auto">
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sécurisation Obligatoire du Serveur</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-amber-300/80">
                    Par mesure de sécurité stricte (recommandation officielle PrestaShop / NF525), l'accès au dossier <code className="font-mono bg-amber-950 px-1 py-0.5 rounded">/install</code> est désormais verrouillé. Vous devez vous authentifier pour accéder à l'interface d'administration.
                  </p>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onInstallationFinished}
                    className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-blue-950/60 transition-colors inline-flex items-center gap-2"
                  >
                    <span>Accéder à la Page de Connexion (Login)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-3 text-center text-xs text-slate-600 font-mono">
        {APP_COPYRIGHT}
      </footer>

      {/* Payment Toast Notification */}
      {paymentToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-950/95 text-emerald-200 border border-emerald-600 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{paymentToast}</span>
        </div>
      )}
    </div>
  );
};
