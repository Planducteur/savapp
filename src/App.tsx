/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { api } from './services/api';
import { SAVTicket, User, Client, InventoryItem } from './types';
import type { DashboardTab } from './components/layout/Sidebar';
import { LoginScreen } from './components/auth/LoginScreen';
import { BrandMark } from './components/common/BrandMark';
import { Shield } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import {
  FORGE_EASE,
  ForgeNotifyProvider,
  ForgeGlobalSelectMenu,
  applyForgeSpectrum,
  getSavedForgeSpectrum,
} from './components/ui';

const lazyNamed = <M extends Record<string, any>, K extends keyof M>(
  loader: () => Promise<M>,
  exportName: K
): React.LazyExoticComponent<M[K]> =>
  React.lazy(async () => {
    try {
      const mod = await loader();
      sessionStorage.removeItem('savapp_chunk_reload');
      return { default: mod[exportName] };
    } catch (err) {
      await new Promise((r) => setTimeout(r, 400));
      try {
        const mod = await loader();
        sessionStorage.removeItem('savapp_chunk_reload');
        return { default: mod[exportName] };
      } catch {
        const alreadyReloaded = sessionStorage.getItem('savapp_chunk_reload') === '1';
        if (!alreadyReloaded) {
          sessionStorage.setItem('savapp_chunk_reload', '1');
          window.location.reload();
        }
        throw err;
      }
    }
  });

const moduleViewLoaders = import.meta.glob<Record<string, any>>('/modules/**/views/*.tsx');

const resolveModuleViewLoader = (moduleFilePath: string) => {
  const exact = moduleViewLoaders[moduleFilePath];
  if (exact) return exact;
  const normalized = moduleFilePath.replace(/\\/g, '/').toLowerCase();
  const viewFileName = normalized.split('/').pop() || '';
  const suffix = `/views/${viewFileName}`;
  const entry = Object.entries(moduleViewLoaders).find(([key]) => {
    const k = key.replace(/\\/g, '/').toLowerCase();
    return k === normalized || k.endsWith(suffix) || (viewFileName && k.endsWith(`/${viewFileName}`));
  });
  return entry ? entry[1] : undefined;
};

const lazyModuleView = <P extends Record<string, any> = any>(
  moduleFilePath: string,
  exportName: string,
  fallbackTitle: string
): React.LazyExoticComponent<React.ComponentType<P>> =>
  React.lazy(async () => {
    const loader = resolveModuleViewLoader(moduleFilePath);
    if (!loader) {
      return {
        default: (() => (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto my-8 space-y-2">
            <h2 className="text-base font-bold text-slate-900">{fallbackTitle}</h2>
            <p className="text-xs text-slate-500">
              La vue de ce module n&apos;est pas incluse dans le build compilé (<span className="font-mono">dist/</span>).
              Vérifiez que le dossier <span className="font-mono">{moduleFilePath.split('/views/')[0]}</span> est présent
              sur le disque puis relancez un build (<span className="font-mono">npm run build</span>) ou réimportez le package compilé.
            </p>
          </div>
        )) as React.ComponentType<P>,
      };
    }
    const mod = await loader();
    return { default: mod[exportName] as React.ComponentType<P> };
  });

const TicketsView = lazyNamed(() => import('./components/tickets/TicketsView'), 'TicketsView');
const InventoryView = lazyNamed(() => import('./components/inventory/InventoryView'), 'InventoryView');
const POSCaisseView = lazyNamed(() => import('./components/pos/POSCaisseView'), 'POSCaisseView');
const ClientsView = lazyNamed(() => import('./components/clients/ClientsView'), 'ClientsView');
const AccountingTiimeView = lazyModuleView<{
  tickets: SAVTicket[];
  onOpenTiimeModal: (ticket: SAVTicket) => void;
  onDataUpdated?: () => void;
}>(
  '/modules/savapp_tiime/views/AccountingTiimeView.tsx',
  'AccountingTiimeView',
  'Synchronisation Comptable'
);
const ModulesView = lazyNamed(() => import('./components/modules-manager/ModulesView'), 'ModulesView');
const DatabaseManagerView = lazyNamed(() => import('./components/database/DatabaseManagerView'), 'DatabaseManagerView');
const IntakeModal = lazyNamed(() => import('./components/tickets/IntakeModal'), 'IntakeModal');
const TicketDetailModal = lazyNamed(() => import('./components/tickets/TicketDetailModal'), 'TicketDetailModal');
const ThermalReceiptModal = lazyNamed(() => import('./components/common/ThermalReceiptModal'), 'ThermalReceiptModal');
const DevisSignatureModal = lazyNamed(() => import('./components/operations/DevisSignatureModal'), 'DevisSignatureModal');
const TiimeInvoiceModal = lazyModuleView<{
  ticket: SAVTicket;
  onClose: () => void;
  onInvoiceCreated: (updatedTicket: SAVTicket) => void;
  onNavigateToInvoices?: () => void;
  onNavigateToSync?: () => void;
}>(
  '/modules/savapp_tiime/views/TiimeInvoiceModal.tsx',
  'TiimeInvoiceModal',
  'Facturation & Synchro Tiime'
);
const WebAuthnModal = lazyNamed(() => import('./components/common/WebAuthnModal'), 'WebAuthnModal');
const CustomerDisplayView = lazyNamed(() => import('./components/customer/CustomerDisplayView'), 'CustomerDisplayView');
const PublicTrackingView = lazyNamed(() => import('./components/customer/PublicTrackingView'), 'PublicTrackingView');
const PublicLoyaltyCardView = lazyNamed(() => import('./components/clients/PublicLoyaltyCardView'), 'PublicLoyaltyCardView');
const SettingsView = lazyNamed(() => import('./components/settings/SettingsView'), 'SettingsView');
const OperationsHubView = lazyNamed(() => import('./components/operations/OperationsHubView'), 'OperationsHubView');
const FinancialDashboardView = lazyNamed(() => import('./components/dashboard/FinancialDashboardView'), 'FinancialDashboardView');
const AccountingModuleView = lazyModuleView<{
  onDataUpdated?: () => void;
}>(
  '/modules/savapp_comptabilite/views/AccountingModuleView.tsx',
  'AccountingModuleView',
  'Comptabilité & Dossier Expert-Comptable'
);
const InterventionsModuleView = lazyModuleView<{
  currentUser: User;
  onDataUpdated: () => void;
  onSelectTicket?: (ticket: SAVTicket) => void;
}>(
  '/modules/savapp_interventions/views/InterventionsModuleView.tsx',
  'InterventionsModuleView',
  'Interventions Extérieures & Sur Site'
);
const UpdatesView = lazyNamed(() => import('./components/updates/UpdatesView'), 'UpdatesView');
const installerWizardLoaders = import.meta.glob<Record<string, any>>('/install/InstallerWizard.tsx');

const InstallerWizard: React.LazyExoticComponent<
  React.ComponentType<{ onInstallationFinished: () => void }>
> = React.lazy(async () => {
  const loader = installerWizardLoaders['/install/InstallerWizard.tsx'];
  if (!loader) {
    return {
      default: (() => (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
          <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3 shadow-sm">
            <h1 className="text-base font-bold text-slate-900">Installateur supprimé</h1>
            <p className="text-xs text-slate-600">
              Le dossier <span className="font-mono font-semibold">install/</span> a été retiré pour des raisons de sécurité.
              Si l&apos;application n&apos;est pas encore installée ou connectée à la base de données, restaurez le dossier{' '}
              <span className="font-mono">install/</span> puis rechargez la page.
            </p>
          </div>
        </div>
      )) as React.ComponentType<{ onInstallationFinished: () => void }>,
    };
  }
  const mod = await loader();
  return { default: mod.InstallerWizard as React.ComponentType<{ onInstallationFinished: () => void }> };
});

const Header = lazyNamed(() => import('./components/layout/Header'), 'Header');
const Sidebar = lazyNamed(() => import('./components/layout/Sidebar'), 'Sidebar');
const MemoHeader = React.memo(Header);
const MemoSidebar = React.memo(Sidebar);

const PageLoadingSkeleton: React.FC = () => {
  const [shop, setShop] = useState(() => api.getShopInfo());

  useEffect(() => {
    const syncBrand = () => setShop(api.getShopInfo());
    window.addEventListener('savapp-brand-updated', syncBrand);
    window.addEventListener('savapp-db-synced', syncBrand);
    return () => {
      window.removeEventListener('savapp-brand-updated', syncBrand);
      window.removeEventListener('savapp-db-synced', syncBrand);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#070b14] flex flex-col items-center justify-center p-4 gap-3">
      {shop.logoUrl ? (
        <img
          src={shop.logoUrl}
          alt={shop.name || 'Logo entreprise'}
          className="w-11 h-11 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shadow-sm"
        />
      ) : (
        <div className="w-11 h-11 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 flex items-center justify-center p-2 shadow-lg">
          <BrandMark className="w-full h-full" />
        </div>
      )}
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
        Chargement de {shop.name || 'sav.app'}...
      </div>
    </div>
  );
};

export default function App() {
  useEffect(() => {
    applyForgeSpectrum(getSavedForgeSpectrum());
  }, []);

  // Global Lifecycle States: Installer -> Login -> Dashboard
  const [isInstalled, setIsInstalled] = useState<boolean>(() => api.isInstalled());
  const [installationChecked, setInstallationChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => api.isAuthenticated());
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [pendingAuthTokens, setPendingAuthTokens] = useState<{
    magicToken?: string;
    resetToken?: string;
    ssoCode?: string;
    ssoError?: string;
  }>(() => {
    const params = new URLSearchParams(window.location.search);
    const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
    const hashParams = new URLSearchParams(rawHash);
    const extracted = {
      magicToken: hashParams.get('magic_token') || params.get('magic_token') || undefined,
      resetToken: hashParams.get('reset_token') || params.get('reset_token') || undefined,
      ssoCode: params.get('sso_code') || undefined,
      ssoError: params.get('sso_error') || undefined,
    };
    if (extracted.magicToken || extracted.resetToken || extracted.ssoCode || extracted.ssoError) {
      params.delete('magic_token');
      params.delete('reset_token');
      params.delete('sso_code');
      params.delete('sso_error');
      hashParams.delete('magic_token');
      hashParams.delete('reset_token');
      const qs = params.toString();
      const nextHash = hashParams.toString();
      window.history.replaceState(
        {},
        '',
        window.location.pathname + (qs ? `?${qs}` : '') + (nextHash ? `#${nextHash}` : '')
      );
    }
    return extracted;
  });

  // Public QR code tracking route (?track=SAV-...)
  const [trackingCode, setTrackingCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('track') ? (params.get('track') || '') : null;
  });

  // Public mobile loyalty card route (?card=SIGNED_TOKEN)
  const [loyaltyCardToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('card');
    return val && val.trim() ? val.trim() : null;
  });

  // Customer Tablet / 2nd Display mode state
  const [isCustomerDisplay, setIsCustomerDisplay] = useState<boolean>(() => {
    return (
      window.location.search.includes('mode=client') ||
      window.location.search.includes('display=customer') ||
      window.location.hash.includes('client')
    );
  });

  const [currentTab, setCurrentTab] = useState<DashboardTab>('tickets');

  // Menu state: 'expanded' | 'rail' | 'hidden'
  const [isMenuOpen, setIsMenuOpen] = useState<'expanded' | 'rail' | 'hidden'>(() => {
    try {
      const saved = localStorage.getItem('savapp_sidebar_mode') as any;
      if (saved) {
        if (typeof window !== 'undefined' && window.innerWidth < 1024 && saved !== 'hidden') {
          return 'hidden';
        }
        return saved;
      }
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        return 'hidden';
      }
      return 'expanded';
    } catch {
      return 'expanded';
    }
  });

  const handleToggleMenu = useCallback(() => {
    setIsMenuOpen((prev) => {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
      if (isMobile) {
        const next = prev === 'hidden' ? 'expanded' : 'hidden';
        try {
          localStorage.setItem('savapp_sidebar_mode', next);
        } catch {}
        return next;
      }
      const next = prev === 'expanded' ? 'rail' : prev === 'rail' ? 'hidden' : 'expanded';
      try {
        localStorage.setItem('savapp_sidebar_mode', next);
      } catch {}
      return next;
    });
  }, []);

  const [currentUser, setCurrentUser] = useState<User>(() => api.getCurrentUser());
  const [tickets, setTickets] = useState<SAVTicket[]>(() => api.getTickets());
  const [clients, setClients] = useState<Client[]>(() => api.getClients());
  const [inventory, setInventory] = useState<InventoryItem[]>(() => api.getInventory());

  // Modal active states
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [selectedTicketDetail, setSelectedTicketDetail] = useState<SAVTicket | null>(null);
  const [selectedTicketReceipt, setSelectedTicketReceipt] = useState<SAVTicket | null>(null);
  const [selectedTicketDevis, setSelectedTicketDevis] = useState<SAVTicket | null>(null);
  const [selectedTicketTiime, setSelectedTicketTiime] = useState<SAVTicket | null>(null);
  const [showWebAuthnModal, setShowWebAuthnModal] = useState(false);
  const [modulesRevision, setModulesRevision] = useState(0);

  // Sync state helper
  const reloadData = useCallback(() => {
    setTickets([...api.getTickets()]);
    setClients([...api.getClients()]);
    setInventory([...api.getInventory()]);
    setCurrentUser(api.getCurrentUser());
    setModulesRevision((v) => v + 1);
  }, []);

  const handleSwitchUser = useCallback((user: User) => {
    const updated = api.switchUser(user);
    setCurrentUser(updated);
    if (updated.role !== 'admin') {
      setCurrentTab((prev) =>
        ['clients', 'database', 'modules', 'updates', 'settings_system'].includes(prev) ? 'tickets' : prev
      );
    }
  }, []);

  const handleTabChange = useCallback(
    (tab: DashboardTab) => {
      if (['clients', 'database', 'modules', 'updates', 'settings_system'].includes(tab) && currentUser.role !== 'admin') {
        return;
      }
      setCurrentTab(tab);
    },
    [currentUser.role]
  );

  const handleTicketCreated = useCallback(
    (newTicket: SAVTicket) => {
      reloadData();
      setShowIntakeModal(false);
      // Immediately open thermal receipt as specified in US-01
      setSelectedTicketReceipt(newTicket);
    },
    [reloadData]
  );

  const handleTicketUpdated = useCallback(
    (updatedTicket: SAVTicket) => {
      reloadData();
      setSelectedTicketDetail(updatedTicket);
    },
    [reloadData]
  );

  const handleOpenWebAuthnModal = useCallback(() => setShowWebAuthnModal(true), []);
  const handleOpenCustomerDisplay = useCallback(() => setIsCustomerDisplay(true), []);
  const handleOpenNewTicket = useCallback(() => setShowIntakeModal(true), []);
  const handleCloseSidebar = useCallback(() => setIsMenuOpen('hidden'), []);
  const handleOpenTicketFromHeader = useCallback(
    (ticket: SAVTicket) => {
      handleTabChange('tickets');
      setSelectedTicketDetail(ticket);
    },
    [handleTabChange]
  );
  const handleSidebarTabChange = useCallback(
    (tab: DashboardTab) => {
      handleTabChange(tab);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setIsMenuOpen('hidden');
      }
    },
    [handleTabChange]
  );

  const isInterventionsEnabled = useMemo(() => {
    void modulesRevision;
    return api
      .getModules()
      .some(
        (m) =>
          m.enabled &&
          (m.id === 'mod_interventions' ||
            m.technicalName === 'savapp_interventions' ||
            m.hooks.includes('displayInterventionsModule'))
      );
  }, [modulesRevision]);

  const isComptabiliteEnabled = useMemo(() => {
    void modulesRevision;
    return api
      .getModules()
      .some(
        (m) =>
          m.enabled &&
          (m.id === 'mod_comptabilite' ||
            m.technicalName === 'savapp_comptabilite' ||
            m.hooks.includes('displayComptabiliteModule'))
      );
  }, [modulesRevision]);

  useEffect(() => {
    const handleOpenWebAuthn = () => {
      setShowWebAuthnModal(true);
    };
    window.addEventListener('openWebAuthnModal', handleOpenWebAuthn);

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable;
      if (isInput) return;

      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setShowIntakeModal(true);
      }
      if (e.key === '/') {
        e.preventDefault();
        setCurrentTab('tickets');
        setTimeout(() => {
          const searchInput = document.querySelector('input[type="text"]') as HTMLInputElement;
          searchInput?.focus();
        }, 50);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);

    return () => {
      window.removeEventListener('openWebAuthnModal', handleOpenWebAuthn);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  useEffect(() => {
    const handleSyncState = () => {
      setIsInstalled(api.isInstalled());
      setIsAuthenticated(api.isAuthenticated());
      reloadData();
    };
    const handleAuthExpired = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      setAuthNotice(
        detail?.message ||
          'Session expirée ou non vérifiée. Veuillez vous reconnecter pour accéder à la base de données.'
      );
      api.setAuthenticated(false);
      setIsAuthenticated(false);
      api.refreshServerDatabaseStatus().then((status) => {
        if (!status.connected || !status.hasUsers) {
          setIsInstalled(false);
          reloadData();
        }
      });
    };
    const handlePasskeyRegistered = () => reloadData();
    const handleSyncError = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      setAuthNotice(
        detail?.message ||
          "Erreur d'enregistrement dans la base de données. Vos dernières modifications risquent de ne pas être sauvegardées."
      );
    };

    window.addEventListener('savapp-db-synced', handleSyncState);
    window.addEventListener('savapp-auth-expired', handleAuthExpired);
    window.addEventListener('savapp:auth-expired', handleAuthExpired);
    window.addEventListener('savapp-sync-error', handleSyncError);
    window.addEventListener('passkeyRegistered', handlePasskeyRegistered);

    api
      .verifyServerSession()
      .then(async (session) => {
        window.dispatchEvent(new Event('savapp-brand-updated'));
        setInstallationChecked(true);
        if (!session.dbConnected || !session.hasUsers) {
          setIsInstalled(false);
          setIsAuthenticated(false);
          reloadData();
          return;
        }
        setIsInstalled(true);
        if (!session.authenticated) {
          api.setAuthenticated(false);
          setIsAuthenticated(false);
          reloadData();
          return;
        }
        await api.pullFromDatabase({ mergePending: false });
        if (api.getCurrentUser()?.role === 'admin') {
          await api.syncModulesWithServer();
          setModulesRevision((v) => v + 1);
        }
        setIsInstalled(api.isInstalled());
        setIsAuthenticated(api.isAuthenticated());
        reloadData();
      })
      .catch(() => {
        setInstallationChecked(true);
        setIsInstalled(false);
        setIsAuthenticated(false);
      });

    return () => {
      window.removeEventListener('savapp-db-synced', handleSyncState);
      window.removeEventListener('savapp-auth-expired', handleAuthExpired);
      window.removeEventListener('savapp:auth-expired', handleAuthExpired);
      window.removeEventListener('savapp-sync-error', handleSyncError);
      window.removeEventListener('passkeyRegistered', handlePasskeyRegistered);
    };
  }, []);

  const handleLogout = useCallback(() => {
    void api.logout().finally(() => {
      setIsAuthenticated(false);
      reloadData();
    });
  }, [reloadData]);

  // 0. Public QR Code Online Tracking (?track=CODE) - no login or installation required
  if (trackingCode !== null) {
    return (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <PublicTrackingView
          initialCode={trackingCode}
          onExitTracking={() => {
            const url = new URL(window.location.href);
            url.searchParams.delete('track');
            window.history.replaceState({}, '', url.pathname + url.search);
            setTrackingCode(null);
          }}
        />
      </Suspense>
    );
  }

  // 0b. Public Mobile Loyalty Card Pass (?card=TOKEN) - no login required
  if (loyaltyCardToken !== null) {
    return (
      <Suspense fallback={<PageLoadingSkeleton />}>
        <PublicLoyaltyCardView token={loyaltyCardToken} />
      </Suspense>
    );
  }

  // Show a lightweight brand splash only while checking an unknown install state or active session;
  // returning logged-out users see LoginScreen immediately while verifyServerSession completes in background.
  if (!installationChecked && (!isInstalled || isAuthenticated)) {
    return <PageLoadingSkeleton />;
  }

  // 1. If not yet installed, display the Installation Wizard
  if (!isInstalled) {
    return (
      <MotionConfig reducedMotion="user">
        <ForgeGlobalSelectMenu />
        <Suspense fallback={<PageLoadingSkeleton />}>
          <InstallerWizard
            onInstallationFinished={() => {
              setIsInstalled(true);
              setIsAuthenticated(false); // Move to login after install
              reloadData();
            }}
          />
        </Suspense>
      </MotionConfig>
    );
  }

  // 2. If Customer Display Mode is active (Borne / 2ème Affichage Client)
  if (isCustomerDisplay) {
    return (
      <MotionConfig reducedMotion="user">
        <ForgeGlobalSelectMenu />
        <Suspense fallback={<PageLoadingSkeleton />}>
          <CustomerDisplayView
            onExitCustomerMode={() => {
              setIsCustomerDisplay(false);
              reloadData();
              if (window.location.search.includes('mode=client')) {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
          />
        </Suspense>
      </MotionConfig>
    );
  }

  // 3. If installed but not authenticated (or confirming a password reset), display the Login Screen
  if (!isAuthenticated || Boolean(pendingAuthTokens.resetToken)) {
    return (
      <MotionConfig reducedMotion="user">
        <ForgeNotifyProvider>
          <ForgeGlobalSelectMenu />
          <LoginScreen
            sessionNotice={authNotice}
            initialAuthTokens={pendingAuthTokens}
            onClearAuthTokens={() => setPendingAuthTokens({})}
            onRequireInstall={() => {
              setIsInstalled(false);
              setIsAuthenticated(false);
              reloadData();
            }}
            onLoginSuccess={(user) => {
              setAuthNotice(null);
              setPendingAuthTokens({});
              setCurrentUser(user);
              setIsAuthenticated(true);
              reloadData();
              void api
                .pullFromDatabase({ mergePending: false })
                .then((pulled) => {
                  if (!pulled.success) {
                    return api.pullFromDatabase({ mergePending: false });
                  }
                  return pulled;
                })
                .then((pulled) => {
                  if (pulled && !pulled.success) {
                    setAuthNotice(pulled.message || 'Impossible de charger les données existantes depuis la base SQL.');
                  }
                  reloadData();
                  if (user.role === 'admin') {
                    return api.syncModulesWithServer().then(() => setModulesRevision((v) => v + 1));
                  }
                })
                .catch(() => {});
            }}
          />
        </ForgeNotifyProvider>
      </MotionConfig>
    );
  }

  // 4. Main sav.app Authenticated Dashboard
  return (
    <MotionConfig reducedMotion="user">
    <ForgeNotifyProvider>
    <div className="min-h-screen forge-canvas-light flex flex-col text-slate-900">
      {/* Top Bar Navigation */}
      <Suspense fallback={null}>
        <MemoHeader
          isMenuOpen={isMenuOpen !== 'hidden'}
          onToggleMenu={handleToggleMenu}
          currentUser={currentUser}
          onSwitchUser={handleSwitchUser}
          onOpenWebAuthn={handleOpenWebAuthnModal}
          onLogout={handleLogout}
          onOpenCustomerDisplay={handleOpenCustomerDisplay}
          onNavigateTab={handleTabChange}
          onOpenTicket={handleOpenTicketFromHeader}
        />
      </Suspense>

      {/* Main Workspace Layout with Collapsible Left Menu */}
      <div className="flex-1 flex w-full relative min-w-0">
        {/* Left Navigation Menu (Collapsible / Rail) */}
        <Suspense fallback={null}>
          <MemoSidebar
            isOpen={isMenuOpen !== 'hidden'}
            isRail={isMenuOpen === 'rail'}
            onClose={handleCloseSidebar}
            currentTab={currentTab}
            onTabChange={handleSidebarTabChange}
            currentUser={currentUser}
            onNewTicket={handleOpenNewTicket}
            modulesRevision={modulesRevision}
          />
        </Suspense>

        {/* Main Viewport Container */}
        <main className="flex-1 min-w-0 w-full max-w-[1640px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 overflow-x-hidden">
        {authNotice && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              className="rounded px-2 py-0.5 text-rose-700 hover:bg-rose-100"
            >
              Fermer
            </button>
          </div>
        )}
        <Suspense fallback={<PageLoadingSkeleton />}>
        <motion.div
          key={currentTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: FORGE_EASE }}
        >
        {currentTab === 'dashboard' && (
          <FinancialDashboardView
            currentUser={currentUser}
            onNavigateTab={handleTabChange}
          />
        )}

        {currentTab === 'tickets' && (
          <TicketsView
            tickets={tickets}
            onSelectTicket={(t) => setSelectedTicketDetail(t)}
            onOpenReceipt={(t) => setSelectedTicketReceipt(t)}
            onOpenDevis={(t) => setSelectedTicketDevis(t)}
            onOpenTiime={(t) => setSelectedTicketTiime(t)}
            onNewTicket={() => setShowIntakeModal(true)}
            onTicketsUpdated={reloadData}
          />
        )}

        {currentTab === 'inventory' && (
          <InventoryView onStockUpdated={reloadData} />
        )}

        {currentTab === 'pos' && (
          <POSCaisseView onSaleCompleted={reloadData} />
        )}

        {['invoices', 'devis', 'credit_notes', 'agenda', 'warranties', 'police_register'].includes(currentTab) && (
          <OperationsHubView
            currentUser={currentUser}
            onDataUpdated={reloadData}
            activeSection={currentTab as any}
            onNavigateSection={(sec) => handleTabChange(sec)}
            onSelectTicket={(t) => {
              setSelectedTicketDetail(t);
              setCurrentTab('tickets');
            }}
          />
        )}

        {currentTab === 'interventions' &&
          (isInterventionsEnabled ? (
            <InterventionsModuleView
              currentUser={currentUser}
              onDataUpdated={reloadData}
              onSelectTicket={(t) => {
                setSelectedTicketDetail(t);
                setCurrentTab('tickets');
              }}
            />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-md mx-auto my-12 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Module Interventions Extérieures désactivé</h2>
              <p className="text-xs text-slate-500">
                Ce module n&apos;est pas activé ou a été désinstallé. Activez ou installez le module{' '}
                <span className="font-mono font-semibold">savapp_interventions</span> dans Modules &amp; Hooks.
              </p>
              <button
                type="button"
                onClick={() =>
                  setCurrentTab(currentUser.role === 'admin' ? 'modules' : 'tickets')
                }
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
              >
                {currentUser.role === 'admin' ? 'Ouvrir Modules & Hooks' : "Retour à l'Atelier SAV"}
              </button>
            </div>
          ))}

        {currentTab === 'clients' && currentUser.role === 'admin' && (
          <ClientsView
            clients={clients}
            tickets={tickets}
            onClientUpdated={reloadData}
            onSelectTicket={(t) => setSelectedTicketDetail(t)}
          />
        )}

        {currentTab === 'comptabilite' &&
          (isComptabiliteEnabled ? (
            <AccountingModuleView onDataUpdated={reloadData} />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-md mx-auto my-12 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Module Comptabilité désactivé</h2>
              <p className="text-xs text-slate-500">
                Ce module n'est pas activé ou a été désinstallé. Activez ou installez le module{' '}
                <span className="font-mono font-semibold">savapp_comptabilite</span> dans Modules &amp; Hooks.
              </p>
              <button
                type="button"
                onClick={() =>
                  setCurrentTab(currentUser.role === 'admin' ? 'modules' : 'tickets')
                }
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
              >
                {currentUser.role === 'admin' ? 'Ouvrir Modules & Hooks' : "Retour à l'Atelier SAV"}
              </button>
            </div>
          ))}

        {currentTab === 'accounting' && (
          <AccountingTiimeView
            tickets={tickets}
            onOpenTiimeModal={(t) => setSelectedTicketTiime(t)}
            onDataUpdated={reloadData}
          />
        )}

        {currentTab === 'database' && currentUser.role === 'admin' && <DatabaseManagerView />}

        {currentTab === 'modules' && currentUser.role === 'admin' && (
          <ModulesView
            onModulesUpdated={reloadData}
            onOpenComptabilite={() => setCurrentTab('comptabilite')}
            onOpenInterventions={() => setCurrentTab('interventions')}
          />
        )}

        {currentTab === 'updates' && currentUser.role === 'admin' && (
          <UpdatesView onModulesChanged={reloadData} />
        )}

        {currentTab === 'settings_system' && currentUser.role === 'admin' && (
          <SettingsView
            currentUser={currentUser}
            onUserDataUpdated={reloadData}
            section="system"
          />
        )}

        {(currentTab === 'settings_users' || currentTab === 'settings_profile' || currentTab === 'settings') && (
          <SettingsView
            currentUser={currentUser}
            onUserDataUpdated={reloadData}
            section={
              currentTab === 'settings_profile'
                ? 'profile'
                : currentTab === 'settings' && currentUser.role === 'admin'
                ? 'system'
                : 'users'
            }
          />
        )}

        {['clients', 'database', 'modules', 'updates', 'settings_system'].includes(currentTab) && currentUser.role !== 'admin' && (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-md mx-auto my-12 shadow-sm space-y-3">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Shield className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Accès Restreint Administrateur</h2>
            <p className="text-xs text-slate-500">
              Cette section (Fichier Clients & RGPD, Base de Données SQL, Modules) est accessible uniquement avec un compte Administrateur.
            </p>
            <button
              type="button"
              onClick={() => setCurrentTab('tickets')}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
            >
              Retour à l'Atelier SAV
            </button>
          </div>
        )}
        </motion.div>
        </Suspense>
      </main>
      </div>

      {/* Modals */}
      <Suspense fallback={null}>
      {showIntakeModal && (
        <IntakeModal
          onClose={() => setShowIntakeModal(false)}
          onTicketCreated={handleTicketCreated}
        />
      )}

      {selectedTicketDetail && (
        <TicketDetailModal
          ticket={selectedTicketDetail}
          onClose={() => setSelectedTicketDetail(null)}
          onUpdate={handleTicketUpdated}
          onOpenReceipt={() => setSelectedTicketReceipt(selectedTicketDetail)}
          onOpenDevis={() => setSelectedTicketDevis(selectedTicketDetail)}
          onOpenTiime={() => setSelectedTicketTiime(selectedTicketDetail)}
        />
      )}

      {selectedTicketReceipt && (
        <ThermalReceiptModal
          ticket={selectedTicketReceipt}
          onClose={() => setSelectedTicketReceipt(null)}
        />
      )}

      {selectedTicketDevis && (
        <DevisSignatureModal
          ticket={selectedTicketDevis}
          onClose={() => setSelectedTicketDevis(null)}
          onDevisSigned={(updated) => {
            reloadData();
            setSelectedTicketDevis(updated);
          }}
        />
      )}

      {selectedTicketTiime && (
        <TiimeInvoiceModal
          ticket={selectedTicketTiime}
          onClose={() => setSelectedTicketTiime(null)}
          onInvoiceCreated={(updated) => {
            reloadData();
            setSelectedTicketTiime(updated);
            if (selectedTicketDetail && selectedTicketDetail.id === updated.id) {
              setSelectedTicketDetail(updated);
            }
          }}
          onNavigateToInvoices={() => {
            setSelectedTicketTiime(null);
            setSelectedTicketDetail(null);
            handleTabChange('invoices');
          }}
          onNavigateToSync={() => {
            setSelectedTicketTiime(null);
            setSelectedTicketDetail(null);
            handleTabChange('accounting');
          }}
        />
      )}

      {showWebAuthnModal && (
        <WebAuthnModal
          user={currentUser}
          onClose={() => setShowWebAuthnModal(false)}
          onOpenProfileSettings={() => {
            setShowWebAuthnModal(false);
            handleTabChange('settings_profile');
          }}
        />
      )}
      </Suspense>
    </div>
    <ForgeGlobalSelectMenu />
    </ForgeNotifyProvider>
    </MotionConfig>
  );
}
