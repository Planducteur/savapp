/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { User } from '@/src/types';
import { api } from '@/src/services/api';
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
  Sparkles,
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
        m.technicalName === 'savio_comptabilite' ||
        m.hooks.includes('displayComptabiliteModule'))
  );

  // Collapsible section states persisted in localStorage
  const [isOperationsOpen, setIsOperationsOpen] = React.useState(() => {
    try {
      return localStorage.getItem('savio_sidebar_ops_open') === 'true';
    } catch {
      return false;
    }
  });

  const [isAdminOpen, setIsAdminOpen] = React.useState(() => {
    try {
      return localStorage.getItem('savio_sidebar_admin_open') === 'true';
    } catch {
      return false;
    }
  });

  const toggleOperations = () => {
    const next = !isOperationsOpen;
    setIsOperationsOpen(next);
    try {
      localStorage.setItem('savio_sidebar_ops_open', String(next));
    } catch {}
  };

  const toggleAdmin = () => {
    const next = !isAdminOpen;
    setIsAdminOpen(next);
    try {
      localStorage.setItem('savio_sidebar_admin_open', String(next));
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
      label: 'Revenus',
      icon: LayoutDashboard,
    },
    {
      id: 'tickets',
      label: 'Atelier & SAV',
      icon: Wrench,
    },
    {
      id: 'inventory',
      label: 'Double Stock',
      icon: Package,
    },
    {
      id: 'pos',
      label: 'Caisse Boutique',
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
      label: 'Factures',
      icon: FileText,
    },
    {
      id: 'devis',
      label: 'Devis',
      icon: FileSignature,
    },
    {
      id: 'credit_notes',
      label: 'Avoirs & Bons',
      icon: CreditCard,
    },
    {
      id: 'agenda',
      label: 'Agenda & Planning',
      icon: Calendar,
    },
    {
      id: 'interventions',
      label: 'Interventions Extérieures',
      icon: Truck,
    },
    {
      id: 'warranties',
      label: 'SAV & Garanties',
      icon: ShieldCheck,
    },
    {
      id: 'police_register',
      label: 'Rachat (Livre Police)',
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
      label: 'Clients',
      icon: Users,
      adminOnly: true,
    },
    ...(isComptabiliteModuleActive
      ? [
          {
            id: 'comptabilite' as DashboardTab,
            label: 'Comptabilité',
            icon: Calculator,
          },
        ]
      : []),
    ...(activeSyncModules.length > 0
      ? [
          {
            id: 'accounting' as DashboardTab,
            label: 'Synchronisation',
            icon: FileSpreadsheet,
          },
        ]
      : []),
    {
      id: 'settings_system',
      label: 'Paramètres Système',
      icon: Settings,
      adminOnly: true,
    },
    {
      id: 'settings_users',
      label: 'Paramètres Utilisateurs',
      icon: Users,
    },
    {
      id: 'database',
      label: 'Base de Données',
      icon: Database,
      adminOnly: true,
    },
    {
      id: 'modules',
      label: 'Modules',
      icon: Blocks,
      adminOnly: true,
    },
    {
      id: 'updates',
      label: 'Mises à jour & Sécurité',
      icon: Sparkles,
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
          onClick={() => onTabChange(item.id)}
          aria-current={isActive ? 'page' : undefined}
          aria-label={item.label}
          className={`w-10 h-10 mx-auto rounded-xl transition-all flex items-center justify-center group relative ${
            isActive
              ? 'bg-slate-900 text-white shadow-xs font-semibold'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
          title={item.label}
        >
          <IconComponent className="w-4 h-4" />
          {pendingTicketsCount > 0 && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-rose-600 text-white text-[9px] font-mono font-bold rounded-full">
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
        onClick={() => onTabChange(item.id)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={item.label}
        className={`w-full text-left p-2.5 rounded-xl transition-all flex items-center gap-3 group relative ${
          isActive
            ? 'bg-slate-900 text-white shadow-xs font-semibold'
            : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        <div
          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            isActive
              ? 'bg-white/15 text-white'
              : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200 group-hover:text-slate-900'
          }`}
        >
          <IconComponent className="w-3.5 h-3.5" />
        </div>

        <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
          <span className="text-xs truncate font-medium">{item.label}</span>
          {pendingTicketsCount > 0 && (
            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums ${
              isActive ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'
            }`}>
              {pendingTicketsCount}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <aside className={`${isRail ? 'w-16' : 'w-64'} shrink-0 bg-white border-r border-slate-200 flex flex-col transition-all duration-200 z-30 select-none shadow-xs`}>
      {/* Navigation Links (Scrollable) */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {/* Section 1 : Atelier & Vente */}
        <div className="space-y-1">
          {!isRail && (
            <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Principal
            </div>
          )}
          {mainItems.map(renderNavItem)}
        </div>

        {/* Section 2 : Documents & Suivi Opérations */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          {!isRail ? (
            <button
              type="button"
              onClick={toggleOperations}
              className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider hover:text-slate-700 transition-colors"
            >
              <span>Documents & Opérations</span>
              <span className="text-[11px] font-mono">{isOperationsOpen ? '▼' : '▶'}</span>
            </button>
          ) : (
            <div className="my-1 border-t border-slate-200" />
          )}
          {(isRail || isOperationsOpen) && <div className="space-y-1 pt-1">{operationsItems.map(renderNavItem)}</div>}
        </div>

        {/* Section 3 : Administration & Réglages */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          {!isRail ? (
            <button
              type="button"
              onClick={toggleAdmin}
              className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider hover:text-slate-700 transition-colors"
            >
              <span>Administration & Config</span>
              <span className="text-[11px] font-mono">{isAdminOpen ? '▼' : '▶'}</span>
            </button>
          ) : (
            <div className="my-1 border-t border-slate-200" />
          )}
          {(isRail || isAdminOpen) && (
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
  );
};
