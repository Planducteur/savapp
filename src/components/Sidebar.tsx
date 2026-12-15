/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { User } from '../types';
import { api } from '../services/api';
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
  | 'database'
  | 'settings';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  currentUser: User;
  onNewTicket: () => void;
  modulesRevision?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  currentTab,
  onTabChange,
  currentUser,
  modulesRevision: _modulesRevision,
}) => {
  if (!isOpen) return null;

  const isAdmin = currentUser.role === 'admin';
  const shopInfo = api.getShopInfo();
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

  // Group 1: Activités Principales
  const mainItems: Array<{
    id: DashboardTab;
    label: string;
    description: string;
    icon: React.ElementType;
    badge?: string;
  }> = [
    {
      id: 'dashboard',
      label: 'Tableau de Bord & CA',
      description: 'Revenus, TVA & export comptable',
      icon: LayoutDashboard,
      badge: 'Finances',
    },
    {
      id: 'tickets',
      label: 'Atelier & SAV',
      description: 'Tickets, diagnostics & réparations',
      icon: Wrench,
    },
    {
      id: 'inventory',
      label: 'Double Stock',
      description: 'Pièces détachées & Boutique',
      icon: Package,
    },
    {
      id: 'pos',
      label: 'Caisse Boutique',
      description: 'Encaissements rapides & NF525',
      icon: ShoppingCart,
    },
  ];

  // Group 2: Documents Commerciaux & Opérations (les 7 sections séparées)
  const operationsItems: Array<{
    id: DashboardTab;
    label: string;
    description: string;
    icon: React.ElementType;
    badge?: string;
  }> = [
    {
      id: 'invoices',
      label: 'Factures',
      description: 'Facturation atelier & caisse',
      icon: FileText,
    },
    {
      id: 'devis',
      label: 'Devis',
      description: 'Estimations & signatures devis',
      icon: FileSignature,
    },
    {
      id: 'credit_notes',
      label: 'Avoirs & Bons',
      description: 'Avoirs clients & cartes cadeaux',
      icon: CreditCard,
    },
    {
      id: 'agenda',
      label: 'Agenda & Planning',
      description: 'Rendez-vous & planning tech',
      icon: Calendar,
    },
    {
      id: 'interventions',
      label: 'Interventions Extérieures',
      description: 'Dépannages à domicile & sur site',
      icon: Truck,
    },
    {
      id: 'warranties',
      label: 'SAV & Garanties',
      description: 'Suivi des garanties & retours RMA',
      icon: ShieldCheck,
    },
    {
      id: 'police_register',
      label: 'Rachat (Livre Police)',
      description: 'Registre légal objets occasion',
      icon: Scale,
      badge: 'Légal',
    },
  ];

  // Group 3: Administration & Connecteurs
  const adminItems: Array<{
    id: DashboardTab;
    label: string;
    description: string;
    icon: React.ElementType;
    adminOnly?: boolean;
    badge?: string;
  }> = [
    {
      id: 'clients',
      label: 'Clients & RGPD',
      description: 'Fichier clients & fidélité',
      icon: Users,
      adminOnly: true,
      badge: 'Admin',
    },
    ...(isComptabiliteModuleActive
      ? [
          {
            id: 'comptabilite' as DashboardTab,
            label: 'Comptabilité',
            description: 'TVA, FEC, charges & dossier comptable',
            icon: Calculator,
            badge: 'Module',
          },
        ]
      : []),
    ...(activeSyncModules.length > 0
      ? [
          {
            id: 'accounting' as DashboardTab,
            label: 'Synchronisation',
            description: activeSyncModules
              .map((m) => m.config?.label || m.name)
              .join(', '),
            icon: FileSpreadsheet,
          },
        ]
      : []),
    {
      id: 'settings',
      label: 'Paramètres',
      description: 'Fiche entreprise & profil',
      icon: Settings,
    },
    {
      id: 'database',
      label: 'Base de Données',
      description: 'Exports SQL OVH / Hostinger',
      icon: Database,
      adminOnly: true,
      badge: 'SQL',
    },
    {
      id: 'modules',
      label: 'Modules & Hooks',
      description: 'Boutique, mises à jour & hooks',
      icon: Blocks,
      adminOnly: true,
      badge: 'Admin',
    },
  ];

  const renderNavItem = (item: {
    id: DashboardTab;
    label: string;
    description: string;
    icon: React.ElementType;
    badge?: string;
  }) => {
    const isActive = currentTab === item.id;
    const IconComponent = item.icon;

    return (
      <button
        type="button"
        key={item.id}
        onClick={() => onTabChange(item.id)}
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

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs truncate">{item.label}</span>
            {item.badge && (
              <span
                className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold uppercase tracking-tight shrink-0 ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800 group-hover:bg-amber-200'
                }`}
              >
                {item.badge}
              </span>
            )}
          </div>
          <div
            className={`text-[10px] truncate ${
              isActive ? 'text-slate-300' : 'text-slate-400'
            }`}
          >
            {item.description}
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col transition-all duration-200 z-30 select-none shadow-xs">
      {/* Sidebar Top: Action + Hide Menu Button */}
      <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 uppercase tracking-wider">
          <Store className="w-4 h-4 text-blue-600" />
          <span>Menu Atelier</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors flex items-center gap-1 text-xs"
          title="Masquer le menu de navigation"
        >
          <PanelLeftClose className="w-4 h-4" />
          <span className="text-[11px] font-medium hidden sm:inline">Masquer</span>
        </button>
      </div>

      

      {/* Navigation Links (Scrollable) */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
        {/* Section 1 : Atelier & Vente */}
        <div className="space-y-1">
          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Atelier & Vente
          </div>
          {mainItems.map(renderNavItem)}
        </div>

        {/* Section 2 : Documents & Suivi Opérations (7 séparés) */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Documents & Opérations
          </div>
          {operationsItems.map(renderNavItem)}
        </div>

        {/* Section 3 : Administration & Réglages */}
        <div className="space-y-1 pt-2 border-t border-slate-100">
          <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            Administration & Config
          </div>
          {adminItems.map((item) => {
            if (item.adminOnly && !isAdmin) return null;
            return renderNavItem(item);
          })}
        </div>
      </div>

      {/* Bottom status & Shop Info */}
      <div className="p-3 border-t border-slate-100 bg-slate-50/70">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-semibold text-slate-800 truncate">
              {shopInfo.name || 'SAV.IO Atelier'}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {shopInfo.city ? `${shopInfo.city} • En ligne` : 'Système opérationnel'}
            </div>
          </div>
          {isAdmin && (
            <span title="Mode Administrateur">
              <Shield className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </span>
          )}
        </div>
      </div>
    </aside>
  );
};
