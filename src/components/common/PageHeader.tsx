/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import type { DashboardTab } from '@/src/components/layout/Sidebar';
import type { ModuleDashboardSchema, SAVModule } from '@/src/types';
import { api } from '@/src/services/api';
import { ForgeTextShimmer } from '@/src/components/ui';

/**
 * Canonical page titles matching the sidebar navigation labels.
 * Single source of truth shared between Sidebar and PageHeader.
 */
export const PAGE_NAV_LABELS: Record<DashboardTab, string> = {
  dashboard: 'Revenus',
  tickets: 'Atelier & SAV',
  inventory: 'Double Stock',
  pos: 'Caisse Boutique',
  invoices: 'Factures',
  devis: 'Devis',
  credit_notes: 'Avoirs & Bons',
  agenda: 'Agenda & Planning',
  interventions: 'Interventions Extérieures',
  warranties: 'SAV & Garanties',
  police_register: 'Rachat (Livre Police)',
  clients: 'Clients',
  comptabilite: 'Comptabilité',
  accounting: 'Synchronisation',
  settings: 'Paramètres Système',
  settings_system: 'Paramètres Système',
  settings_users: 'Paramètres Utilisateurs',
  settings_profile: 'Paramètres Utilisateurs',
  database: 'Base de Données',
  modules: 'Modules',
  updates: 'Mises à jour & Sécurité',
};

/**
 * Global hook exposed on every PageHeader card so modules can inject header actions.
 */
export const GLOBAL_PAGE_HEADER_HOOK = 'displayPageHeader';

/**
 * Generates the page-specific module hook name for a given sidebar tab.
 * Examples:
 * - "dashboard" -> "displayHeaderDashboard"
 * - "tickets" -> "displayHeaderTickets"
 * - "credit_notes" -> "displayHeaderCreditNotes"
 */
export function getPageHeaderHookName(tab: DashboardTab): string {
  const pascal = tab
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `displayHeader${pascal}`;
}

interface PageHeaderHookWidget {
  module: SAVModule;
  dashboardView: ModuleDashboardSchema | null;
}

export interface PageHeaderProps {
  /** Active sidebar tab ID — resolves the canonical title & module hook name. */
  tab?: DashboardTab;
  /** Optional explicit title override (defaults to PAGE_NAV_LABELS[tab]). */
  title?: React.ReactNode;
  /** Optional leading icon rendered beside the title. */
  icon?: React.ReactNode;
  /** Optional inline metadata/badges rendered next to the title on the left side. */
  meta?: React.ReactNode;
  /** Page-specific buttons/controls rendered on the right half. */
  actions?: React.ReactNode;
  /** Optional explicit module hook name override. */
  hookName?: string;
  /** Apply ForgeTextShimmer to string titles (default: true). */
  shimmer?: boolean;
  /** Additional classes for the card wrapper. */
  className?: string;
  /** Optional children rendered in the right half (same slot as actions). */
  children?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  tab,
  title,
  icon,
  meta,
  actions,
  hookName,
  shimmer = true,
  className = '',
  children,
}) => {
  const resolvedTitle = title ?? (tab ? PAGE_NAV_LABELS[tab] : '');
  const pageHookName = hookName || (tab ? getPageHeaderHookName(tab) : undefined);
  const rightContent = actions ?? children;

  const [hookWidgets, setHookWidgets] = useState<PageHeaderHookWidget[]>([]);

  useEffect(() => {
    let cancelled = false;
    const hooksToCheck = [GLOBAL_PAGE_HEADER_HOOK, ...(pageHookName ? [pageHookName] : [])];

    Promise.all(hooksToCheck.map((name) => api.getHookWidgets(name)))
      .then((results) => {
        if (cancelled) return;
        const merged = new Map<string, PageHeaderHookWidget>();
        for (const list of results) {
          for (const widget of list) {
            if (!merged.has(widget.module.id)) {
              merged.set(widget.module.id, widget);
            }
          }
        }
        setHookWidgets(Array.from(merged.values()));
      })
      .catch(() => {
        if (!cancelled) setHookWidgets([]);
      });

    return () => {
      cancelled = true;
    };
  }, [pageHookName]);

  return (
    <div
      className={`bg-white rounded-2xl border border-slate-200/80 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${className}`}
      data-page-header={tab || undefined}
      data-page-header-hook={pageHookName || GLOBAL_PAGE_HEADER_HOOK}
    >
      {/* Left half: Title (synced with sidebar label) + optional icon & meta */}
      <div className="min-w-0 flex flex-wrap items-center gap-2.5">
        {icon && <span className="shrink-0 flex items-center">{icon}</span>}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {shimmer && typeof resolvedTitle === 'string' ? (
            <ForgeTextShimmer>{resolvedTitle}</ForgeTextShimmer>
          ) : (
            resolvedTitle
          )}
        </h1>
        {meta && <div className="flex flex-wrap items-center gap-2">{meta}</div>}
      </div>

      {/* Right half: Page-specific action buttons + module hook slot */}
      {(rightContent || hookWidgets.length > 0) && (
        <div
          className="flex items-center justify-start lg:justify-end gap-2.5 flex-wrap"
          data-page-header-actions={tab || undefined}
        >
          {hookWidgets.map(({ module: mod }) => (
            <span
              key={mod.id}
              data-module-hook-id={mod.id}
              title={mod.name}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
            >
              {mod.config?.label || mod.name}
            </span>
          ))}
          {rightContent}
        </div>
      )}
    </div>
  );
};
