/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useState, useEffect } from 'react';
import { api } from './services/api';
import { SAVTicket, User, Client, InventoryItem } from './types';
import { Header } from './components/Header';
import { Sidebar, DashboardTab } from './components/Sidebar';
import { InstallerWizard } from './components/InstallerWizard';
import { LoginScreen } from './components/LoginScreen';
import { Shield } from 'lucide-react';

const lazyNamed = <M extends Record<string, any>, K extends keyof M>(
  loader: () => Promise<M>,
  exportName: K
): React.LazyExoticComponent<M[K]> =>
  React.lazy(async () => {
    try {
      const mod = await loader();
      sessionStorage.removeItem('savio_chunk_reload');
      return { default: mod[exportName] };
    } catch (err) {
      await new Promise((r) => setTimeout(r, 400));
      try {
        const mod = await loader();
        sessionStorage.removeItem('savio_chunk_reload');
        return { default: mod[exportName] };
      } catch {
        const alreadyReloaded = sessionStorage.getItem('savio_chunk_reload') === '1';
        if (!alreadyReloaded) {
          sessionStorage.setItem('savio_chunk_reload', '1');
          window.location.reload();
        }
        throw err;
      }
    }
  });

const TicketsView = lazyNamed(() => import('./components/TicketsView'), 'TicketsView');
const InventoryView = lazyNamed(() => import('./components/InventoryView'), 'InventoryView');
const POSCaisseView = lazyNamed(() => import('./components/POSCaisseView'), 'POSCaisseView');
const ClientsView = lazyNamed(() => import('./components/ClientsView'), 'ClientsView');
const AccountingTiimeView = lazyNamed(() => import('./components/AccountingTiimeView'), 'AccountingTiimeView');
const ModulesView = lazyNamed(() => import('./components/ModulesView'), 'ModulesView');
const DatabaseManagerView = lazyNamed(() => import('./components/DatabaseManagerView'), 'DatabaseManagerView');
const IntakeModal = lazyNamed(() => import('./components/IntakeModal'), 'IntakeModal');
const TicketDetailModal = lazyNamed(() => import('./components/TicketDetailModal'), 'TicketDetailModal');
const ThermalReceiptModal = lazyNamed(() => import('./components/ThermalReceiptModal'), 'ThermalReceiptModal');
const DevisSignatureModal = lazyNamed(() => import('./components/DevisSignatureModal'), 'DevisSignatureModal');
const TiimeInvoiceModal = lazyNamed(() => import('./components/TiimeInvoiceModal'), 'TiimeInvoiceModal');
const WebAuthnModal = lazyNamed(() => import('./components/WebAuthnModal'), 'WebAuthnModal');
const CustomerDisplayView = lazyNamed(() => import('./components/CustomerDisplayView'), 'CustomerDisplayView');
const PublicTrackingView = lazyNamed(() => import('./components/PublicTrackingView'), 'PublicTrackingView');
const SettingsView = lazyNamed(() => import('./components/SettingsView'), 'SettingsView');
const OperationsHubView = lazyNamed(() => import('./components/OperationsHubView'), 'OperationsHubView');
const FinancialDashboardView = lazyNamed(() => import('./components/FinancialDashboardView'), 'FinancialDashboardView');
const AccountingModuleView = lazyNamed(() => import('./components/AccountingModuleView'), 'AccountingModuleView');

const PageLoadingSkeleton: React.FC = () => (
  <div className="space-y-4 p-4 sm:p-6">
    <div className="h-8 w-56 rounded-lg bg-slate-200/80 animate-pulse" />
    <div className="h-36 rounded-xl border border-slate-200 bg-white animate-pulse" />
    <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />
  </div>
);

export default function App() {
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
    const extracted = {
      magicToken: params.get('magic_token') || undefined,
      resetToken: params.get('reset_token') || undefined,
      ssoCode: params.get('sso_code') || undefined,
      ssoError: params.get('sso_error') || undefined,
    };
    if (extracted.magicToken || extracted.resetToken || extracted.ssoCode || extracted.ssoError) {
      params.delete('magic_token');
      params.delete('reset_token');
      params.delete('sso_code');
      params.delete('sso_error');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
    }
    return extracted;
  });

  // Public QR code tracking route (?track=SAV-...)
  const [trackingCode, setTrackingCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('track') ? (params.get('track') || '') : null;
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

  // Collapsible Left Navigation Menu state (in memory only)
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(true);

  const handleToggleMenu = () => {
    setIsMenuOpen((prev) => !prev);
  };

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
  const reloadData = () => {
    setTickets([...api.getTickets()]);
    setClients([...api.getClients()]);
    setInventory([...api.getInventory()]);
    setCurrentUser(api.getCurrentUser());
    setModulesRevision((v) => v + 1);
  };

  const handleSwitchUser = (user: User) => {
    const updated = api.switchUser(user);
    setCurrentUser(updated);
    if (updated.role !== 'admin' && ['clients', 'database', 'modules'].includes(currentTab)) {
      setCurrentTab('tickets');
    }
  };

  const handleTabChange = (tab: DashboardTab) => {
    if (['clients', 'database', 'modules'].includes(tab) && currentUser.role !== 'admin') {
      return;
    }
    setCurrentTab(tab);
  };

  const handleTicketCreated = (newTicket: SAVTicket) => {
    reloadData();
    setShowIntakeModal(false);
    // Immediately open thermal receipt as specified in US-01
    setSelectedTicketReceipt(newTicket);
  };

  const handleTicketUpdated = (updatedTicket: SAVTicket) => {
    reloadData();
    setSelectedTicketDetail(updatedTicket);
  };

  useEffect(() => {
    const handleOpenWebAuthn = () => {
      setShowWebAuthnModal(true);
    };
    window.addEventListener('openWebAuthnModal', handleOpenWebAuthn);
    return () => {
      window.removeEventListener('openWebAuthnModal', handleOpenWebAuthn);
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

    window.addEventListener('savio-db-synced', handleSyncState);
    window.addEventListener('savio-auth-expired', handleAuthExpired);
    window.addEventListener('savio:auth-expired', handleAuthExpired);
    window.addEventListener('passkeyRegistered', handlePasskeyRegistered);

    api
      .refreshServerDatabaseStatus()
      .then(async (status) => {
        setInstallationChecked(true);
        if (!status.connected || !status.hasUsers) {
          setIsInstalled(false);
          setIsAuthenticated(false);
          reloadData();
          return;
        }
        setIsInstalled(true);
        const session = await api.verifyServerSession();
        if (!session.dbConnected || !session.hasUsers) {
          setIsInstalled(false);
          setIsAuthenticated(false);
          reloadData();
          return;
        }
        if (!session.authenticated) {
          api.setAuthenticated(false);
          setIsAuthenticated(false);
          reloadData();
          return;
        }
        await api.pullFromDatabase({ mergePending: false });
        setIsInstalled(api.isInstalled());
        setIsAuthenticated(api.isAuthenticated());
        reloadData();
      })
      .catch(() => {
        setInstallationChecked(true);
        setIsInstalled(false);
        setIsAuthenticated(false);
      });

    api.syncModulesWithServer().then(() => {
      setModulesRevision((v) => v + 1);
    });

    return () => {
      window.removeEventListener('savio-db-synced', handleSyncState);
      window.removeEventListener('savio-auth-expired', handleAuthExpired);
      window.removeEventListener('savio:auth-expired', handleAuthExpired);
      window.removeEventListener('passkeyRegistered', handlePasskeyRegistered);
    };
  }, []);

  const handleLogout = () => {
    api.logout();
    setIsAuthenticated(false);
  };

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

  // The server/database is the installation source of truth across browsers and private windows.
  if (!installationChecked) {
    return <PageLoadingSkeleton />;
  }

  // 1. If not yet installed, display the PrestaShop-style Installation Wizard
  if (!isInstalled) {
    return (
      <InstallerWizard
        onInstallationFinished={() => {
          setIsInstalled(true);
          setIsAuthenticated(false); // Move to login after install
          reloadData();
        }}
      />
    );
  }

  // 2. If Customer Display Mode is active (Borne / 2ème Affichage Client)
  if (isCustomerDisplay) {
    return (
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
    );
  }

  // 3. If installed but not authenticated (or confirming a password reset), display the Login Screen
  if (!isAuthenticated || Boolean(pendingAuthTokens.resetToken)) {
    return (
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
        }}
      />
    );
  }

  // 4. Main SAV.IO Authenticated Dashboard
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      {/* Top Bar Navigation: Only Toggle, Logo, Company name, Client display, Profile */}
      <Header
        isMenuOpen={isMenuOpen}
        onToggleMenu={handleToggleMenu}
        currentUser={currentUser}
        onSwitchUser={handleSwitchUser}
        onOpenWebAuthn={() => setShowWebAuthnModal(true)}
        onLogout={handleLogout}
        onOpenCustomerDisplay={() => setIsCustomerDisplay(true)}
        onNavigateTab={handleTabChange}
      />

      {/* Main Workspace Layout with Collapsible Left Menu */}
      <div className="flex-1 flex w-full">
        {/* Left Navigation Menu (Collapsible) */}
        <Sidebar
          isOpen={isMenuOpen}
          onClose={handleToggleMenu}
          currentTab={currentTab}
          onTabChange={handleTabChange}
          currentUser={currentUser}
          onNewTicket={() => setShowIntakeModal(true)}
          modulesRevision={modulesRevision}
        />

        {/* Main Viewport Container */}
        <main className="flex-1 min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Suspense fallback={<PageLoadingSkeleton />}>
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
          />
        )}

        {currentTab === 'inventory' && (
          <InventoryView onStockUpdated={reloadData} />
        )}

        {currentTab === 'pos' && (
          <POSCaisseView onSaleCompleted={reloadData} />
        )}

        {['invoices', 'devis', 'credit_notes', 'agenda', 'interventions', 'warranties', 'police_register'].includes(currentTab) && (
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

        {currentTab === 'clients' && currentUser.role === 'admin' && (
          <ClientsView
            clients={clients}
            tickets={tickets}
            onClientUpdated={reloadData}
            onSelectTicket={(t) => setSelectedTicketDetail(t)}
          />
        )}

        {currentTab === 'comptabilite' &&
          (api
            .getModules()
            .some(
              (m) =>
                m.enabled &&
                (m.id === 'mod_comptabilite' ||
                  m.technicalName === 'savio_comptabilite' ||
                  m.hooks.includes('displayComptabiliteModule'))
            ) ? (
            <AccountingModuleView onDataUpdated={reloadData} />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-md mx-auto my-12 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Module Comptabilité désactivé</h2>
              <p className="text-xs text-slate-500">
                Ce module n'est pas activé ou a été désinstallé. Activez ou installez le module{' '}
                <span className="font-mono font-semibold">savio_comptabilite</span> dans Modules &amp; Hooks.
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
          />
        )}

        {currentTab === 'settings' && (
          <SettingsView
            currentUser={currentUser}
            onUserDataUpdated={reloadData}
          />
        )}

        {['clients', 'database', 'modules'].includes(currentTab) && currentUser.role !== 'admin' && (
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
        />
      )}
      </Suspense>
    </div>
  );
}
