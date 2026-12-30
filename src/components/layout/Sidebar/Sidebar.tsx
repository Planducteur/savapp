/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { User } from '@/src/types';
import { api } from '@/src/services/api';
import { PAGE_NAV_LABELS } from '@/src/components/common/PageHeader';
import { motion } from 'motion/react';
import {
  Wrench,
  Package,
  ShoppingCart,
  Users,
  FileSpreadsheet,
  Settings,
  Database,
  Blocks,
  Plus,
  PanelLeftClose,
  Shield,
  Store,
  FileText,
  FileSignature,
  CreditCard,
  Calendar,
  Truck,
  ShieldCheck,
  Scale,
  LayoutDashboard,
  Calculator,
  RefreshCw,
  Pin,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

export type DashboardTab =
  | 'dashboard'
  | 'tickets'
  | 'inventory'
  | 'pos'
  | 'invoices'
  | 'devis'
  | 'credit_notes'
  | 'agenda'
  | 'interventions'
  | 'warranties'
  | 'police_register'
  | 'clients'
  | 'comptabilite'
  | 'accounting'
  | 'modules'
  | 'updates'
  | 'database'
  | 'settings'
  | 'settings_system'
  | 'settings_users'
  | 'settings_profile';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  currentUser: User;
  onNewTicket: () => void;
  modulesRevision?: number;
  isRail?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose: _onClose,
  currentTab,
  onTabChange,
  currentUser,
  modulesRevision: _modulesRevision,
  isRail = false,
}) => {
  if (!isOpen) return null;

  const isAdmin = currentUser.role === 'admin';
  const allModules = api.getModules();
  const activeSyncModules = allModules.filter(
    (m) =>
      m.enabled &&
      m.hooks.includes('displayDashboardAccounting')
  );
  const isComptabiliteModuleActive = allModules.some(
    (m) =>
      m.enabled &&
      (m.id === 'mod_comptabilite' ||
        m.technicalName === 'savapp_comptabilite' ||
        m.hooks.includes('displayComptabiliteModule'))
  );
  const isInterventionsModuleActive = allModules.some(
    (m) =>
      m.enabled &&
      (m.id === 'mod_interventions' ||
        m.technicalName === 'savapp_interventions' ||
        m.hooks.includes('displayInterventionsModule'))
  );

  // Collapsible & pinnable section states persisted in localStorage
  const [isOperationsPinned, setIsOperationsPinned] = React.useState(() => {
    try {
      return localStorage.getItem('savapp_sidebar_ops_pinned') === 'true';
    } catch {
      return false;
    }
  });

  const [isAdminPinned, setIsAdminPinned] = React.useState(() => {
    try {
      return localStorage.getItem('savapp_sidebar_admin_pinned') === 'true';
    } catch {
      return false;
    }
  });

  const [isOperationsOpen, setIsOperationsOpen] = React.useState(() => {
    try {
      return (
        localStorage.getItem('savapp_sidebar_ops_pinned') === 'true' ||
        localStorage.getItem('savapp_sidebar_ops_open') === 'true'
      );
    } catch {
      return false;
    }
  });

  const [isAdminOpen, setIsAdminOpen] = React.useState(() => {
    try {
      return (
        localStorage.getItem('savapp_sidebar_admin_pinned') === 'true' ||
        localStorage.getItem('savapp_sidebar_admin_open') === 'true'
      );
    } catch {
      return false;
    }
  });

  const toggleOperations = () => {
    if (isOperationsPinned) return;
    const next = !isOperationsOpen;
    setIsOperationsOpen(next);
    try {
      localStorage.setItem('savapp_sidebar_ops_open', String(next));
    } catch {}
  };

  const toggleAdmin = () => {
    if (isAdminPinned) return;
    const next = !isAdminOpen;
    setIsAdminOpen(next);
    try {
      localStorage.setItem('savapp_sidebar_admin_open', String(next));
    } catch {}
  };

  const toggleOperationsPin = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !isOperationsPinned;
    setIsOperationsPinned(next);
    if (next) {
      setIsOperationsOpen(true);
      try {
        localStorage.setItem('savapp_sidebar_ops_open', 'true');
      } catch {}
    }
    try {
      localStorage.setItem('savapp_sidebar_ops_pinned', String(next));
    } catch {}
  };

  const toggleAdminPin = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !isAdminPinned;
    setIsAdminPinned(next);
    if (next) {
      setIsAdminOpen(true);
      try {
        localStorage.setItem('savapp_sidebar_admin_open', 'true');
      } catch {}
    }
    try {
      localStorage.setItem('savapp_sidebar_admin_pinned', String(next));
    } catch {}
  };

  // Group 1: Activités Principales
  const mainItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ElementType;
  }> = [
    {
      id: 'dashboard',
      label: PAGE_NAV_LABELS.dashboard,
      icon: LayoutDashboard,
    },
    {
      id: 'tickets',
      label: PAGE_NAV_LABELS.tickets,
      icon: Wrench,
    },
    {
      id: 'inventory',
      label: PAGE_NAV_LABELS.inventory,
      icon: Package,
    },
    {
      id: 'pos',
      label: PAGE_NAV_LABELS.pos,
      icon: ShoppingCart,
    },
  ];

  // Group 2: Documents Commerciaux & Opérations
  const operationsItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ElementType;
  }> = [
    {
      id: 'invoices',
      label: PAGE_NAV_LABELS.invoices,
      icon: FileText,
    },
    {
      id: 'devis',
      label: PAGE_NAV_LABELS.devis,
      icon: FileSignature,
    },
    {
      id: 'credit_notes',
      label: PAGE_NAV_LABELS.credit_notes,
      icon: CreditCard,
    },
    {
      id: 'agenda',
      label: PAGE_NAV_LABELS.agenda,
      icon: Calendar,
    },
    ...(isInterventionsModuleActive
      ? [
          {
            id: 'interventions' as DashboardTab,
            label: PAGE_NAV_LABELS.interventions,
            icon: Truck,
          },
        ]
      : []),
    {
      id: 'warranties',
      label: PAGE_NAV_LABELS.warranties,
      icon: ShieldCheck,
    },
    {
      id: 'police_register',
      label: PAGE_NAV_LABELS.police_register,
      icon: Scale,
    },
  ];

  // Group 3: Administration & Connecteurs
  const adminItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ElementType;
    adminOnly?: boolean;
  }> = [
    {
      id: 'clients',
      label: PAGE_NAV_LABELS.clients,
      icon: Users,
      adminOnly: true,
    },
    ...(isComptabiliteModuleActive
      ? [
          {
            id: 'comptabilite' as DashboardTab,
            label: PAGE_NAV_LABELS.comptabilite,
            icon: Calculator,
          },
        ]
      : []),
    ...(activeSyncModules.length > 0
      ? [
          {
            id: 'accounting' as DashboardTab,
            label: PAGE_NAV_LABELS.accounting,
            icon: FileSpreadsheet,
          },
        ]
      : []),
    {
      id: 'settings_system',
      label: PAGE_NAV_LABELS.settings_system,
      icon: Settings,
      adminOnly: true,
    },
    {
      id: 'settings_users',
      label: PAGE_NAV_LABELS.settings_users,
      icon: Users,
    },
    {
      id: 'database',
      label: PAGE_NAV_LABELS.database,
      icon: Database,
      adminOnly: true,
    },
    {
      id: 'modules',
      label: PAGE_NAV_LABELS.modules,
      icon: Blocks,
      adminOnly: true,
    },
    {
      id: 'updates',
      label: PAGE_NAV_LABELS.updates,
      icon: RefreshCw,
      adminOnly: true,
    },
  ];

  const renderNavItem = (item: {
    id: DashboardTab;
    label: string;
    icon: React.ElementType;
  }) => {
    const isActive = currentTab === item.id;
    const IconComponent = item.icon;

    // Compute live badge count for atelier & SAV tickets if applicable
    const pendingTicketsCount =
      item.id === 'tickets'
        ? api.getTickets().filter((t) => t.status !== 'closed' && t.status !== 'ready').length
        : 0;

    if (isRail) {
      return (
        <button
          type="button"
          key={item.id}
          onClick={() => {
            onTabChange(item.id);
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              _onClose();
            }
          }}
          aria-current={isActive ? 'page' : undefined}
          aria-label={item.label}
          className={`w-10 h-10 mx-auto rounded-xl transition-colors flex items-center justify-center group relative cursor-pointer ${
            isActive
              ? 'text-white font-semibold'
              : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
          }`}
          title={item.label}
        >
          {isActive && (
            <motion.span
              layoutId="sidebar-active-rail"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 bg-slate-900 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.2)]"
            />
          )}
          <IconComponent className="w-4 h-4 relative z-10" />
          {pendingTicketsCount > 0 && (
            <span className="absolute -top-1 -right-1 z-20 px-1.5 py-0.2 bg-rose-600 text-white text-[11px] font-mono font-bold rounded-full tabular-nums">
              {pendingTicketsCount}
            </span>
          )}
        </button>
      );
    }

    return (
      <button
        type="button"
        key={item.id}
        onClick={() => {
          onTabChange(item.id);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            _onClose();
          }
        }}
        aria-current={isActive ? 'page' : undefined}
        aria-label={item.label}
        className={`w-full text-left p-2.5 rounded-xl transition-colors flex items-center gap-3 group relative cursor-pointer ${
          isActive
            ? 'text-white font-semibold'
            : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId="sidebar-active-bg"
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="absolute inset-0 bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-600 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.08)]"
          />
        )}
        <div
          className={`relative z-10 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            isActive
              ? 'bg-white/15 text-white'
              : 'bg-slate-100/90 text-slate-600 group-hover:bg-slate-200/80 group-hover:text-slate-900 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-slate-700 dark:group-hover:text-white'
          }`}
        >
          <IconComponent className="w-3.5 h-3.5" />
        </div>

        <div className="relative z-10 flex-1 min-w-0 flex items-center justify-between gap-2">
          <span className="text-xs truncate font-medium">{item.label}</span>
          {pendingTicketsCount > 0 && (
            <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold tabular-nums ${
              isActive ? 'bg-white/20 text-white' : 'bg-slate-50 text-slate-900 border border-slate-200'
            }`}>
              {pendingTicketsCount}
            </span>
          )}
        </div>
      </button>
    );
  };

  const shopInfo = api.getShopInfo();

  return (
    <>
      {/* Mobile Drawer Backdrop on < lg */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-40 lg:hidden transition-opacity"
        onClick={_onClose}
        aria-hidden="true"
      />

      <aside
        className={`fixed inset-y-0 left-0 z-50 lg:static lg:z-30 ${
          isRail ? 'w-16' : 'w-72 max-w-[85vw]'
        } shrink-0 bg-white/98 lg:bg-white/90 backdrop-blur-md border-r border-slate-200/80 flex flex-col transition-all duration-200 select-none shadow-2xl lg:shadow-none`}
      >
        {/* Mobile Header in Drawer with Close button */}
        <div className="flex lg:hidden items-center justify-between p-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            {shopInfo.logoUrl ? (
              <img
                src={shopInfo.logoUrl}
                alt={shopInfo.name || 'Logo entreprise'}
                className="w-7 h-7 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
            )}
            <span className="font-bold text-xs text-slate-800 truncate max-w-[170px]">
              {shopInfo.name || 'Menu Atelier'}
            </span>
          </div>
          <button
            type="button"
            onClick={_onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            title="Fermer le menu"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links (Scrollable) */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          {/* Section 1 : Atelier & Vente */}
          <div className="space-y-1">
            {!isRail && (
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                Principal
              </div>
            )}
            {mainItems.map(renderNavItem)}
          </div>

        {/* Section 2 : Documents & Suivi Opérations */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          {!isRail ? (
            <div className="sticky top-0 z-20 -mx-2.5 px-2.5 py-1 bg-white/95 backdrop-blur-sm flex items-center justify-between gap-1 group/sec">
              <button
                type="button"
                onClick={toggleOperations}
                title={isOperationsPinned ? 'Section épinglée' : undefined}
                className={`flex-1 flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold transition-colors rounded-md ${
                  isOperationsPinned
                    ? 'text-slate-800 cursor-default'
                    : 'text-slate-500 hover:text-slate-800 cursor-pointer'
                }`}
              >
                <span>Documents &amp; opérations</span>
                {!isOperationsPinned &&
                  (isOperationsOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  ))}
              </button>
              <button
                type="button"
                onClick={toggleOperationsPin}
                aria-pressed={isOperationsPinned}
                title={isOperationsPinned ? 'Désépingler cette section' : 'Épingler cette section'}
                aria-label={isOperationsPinned ? 'Désépingler cette section' : 'Épingler cette section'}
                className={`p-1 rounded-md transition-all cursor-pointer shrink-0 ${
                  isOperationsPinned
                    ? 'text-slate-900 bg-slate-100 hover:bg-slate-200'
                    : 'text-slate-400 opacity-70 hover:opacity-100 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Pin className={`w-3 h-3 transition-transform ${isOperationsPinned ? 'fill-current rotate-0' : 'rotate-45'}`} />
              </button>
            </div>
          ) : (
            <div className="my-1 border-t border-slate-200" />
          )}
          {(isRail || isOperationsOpen || isOperationsPinned) && (
            <div className="space-y-1 pt-1">{operationsItems.map(renderNavItem)}</div>
          )}
        </div>

        {/* Section 3 : Administration & Réglages */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          {!isRail ? (
            <div className="sticky top-0 z-20 -mx-2.5 px-2.5 py-1 bg-white/95 backdrop-blur-sm flex items-center justify-between gap-1 group/sec">
              <button
                type="button"
                onClick={toggleAdmin}
                title={isAdminPinned ? 'Section épinglée' : undefined}
                className={`flex-1 flex items-center justify-between px-2.5 py-1 text-[11px] font-semibold transition-colors rounded-md ${
                  isAdminPinned
                    ? 'text-slate-800 cursor-default'
                    : 'text-slate-500 hover:text-slate-800 cursor-pointer'
                }`}
              >
                <span>Administration &amp; config</span>
                {!isAdminPinned &&
                  (isAdminOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  ))}
              </button>
              <button
                type="button"
                onClick={toggleAdminPin}
                aria-pressed={isAdminPinned}
                title={isAdminPinned ? 'Désépingler cette section' : 'Épingler cette section'}
                aria-label={isAdminPinned ? 'Désépingler cette section' : 'Épingler cette section'}
                className={`p-1 rounded-md transition-all cursor-pointer shrink-0 ${
                  isAdminPinned
                    ? 'text-slate-900 bg-slate-100 hover:bg-slate-200'
                    : 'text-slate-400 opacity-70 hover:opacity-100 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Pin className={`w-3 h-3 transition-transform ${isAdminPinned ? 'fill-current rotate-0' : 'rotate-45'}`} />
              </button>
            </div>
          ) : (
            <div className="my-1 border-t border-slate-200" />
          )}
          {(isRail || isAdminOpen || isAdminPinned) && (
            <div className="space-y-1 pt-1">
              {adminItems.map((item) => {
                if (item.adminOnly && !isAdmin) return null;
                return renderNavItem(item);
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
    </>
  );
};
