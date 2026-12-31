/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/src/services/api';
import { AgendaEvent, InventoryItem, OnSiteIntervention, SAVTicket } from '@/src/types';
import { formatPhoneDisplay } from '@/src/utils/phone';
import {
  Bell,
  PackageX,
  Clock,
  ShoppingBag,
  AlertTriangle,
  ChevronRight,
  CheckCircle2,
  CalendarClock,
  Truck,
} from 'lucide-react';
import { DashboardTab } from '@/src/components/layout/Sidebar';

interface OperationalAlertsButtonProps {
  onNavigateTab: (tab: DashboardTab) => void;
  onOpenTicket?: (ticket: SAVTicket) => void;
}

type AlertCategory = 'long_wait' | 'to_order' | 'stock' | 'rdv' | 'intervention';
type AlertSeverity = 'critical' | 'warning';

interface OperationalAlertItem {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  badge: string;
  title: string;
  subtitle: string;
  metric: string;
  sortWeight: number;
  ticket?: SAVTicket;
  inventoryItem?: InventoryItem;
  agendaEvent?: AgendaEvent;
  intervention?: OnSiteIntervention;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function formatElapsedDays(ms: number): string {
  const days = Math.max(0, Math.floor(ms / DAY_MS));
  if (days === 0) {
    const hours = Math.max(1, Math.floor(ms / HOUR_MS));
    return `${hours} h`;
  }
  return `${days} j`;
}

function formatUpcomingTime(targetMs: number, nowMs: number): string {
  const diffMs = targetMs - nowMs;
  if (diffMs < 0) {
    const lateHours = Math.max(1, Math.round(Math.abs(diffMs) / HOUR_MS));
    return lateHours >= 24 ? `-${Math.floor(lateHours / 24)} j` : `-${lateHours} h`;
  }
  if (diffMs < 2 * HOUR_MS) {
    const mins = Math.max(1, Math.round(diffMs / 60000));
    return mins < 60 ? `Dans ${mins} min` : `Dans ${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
  }
  const target = new Date(targetMs);
  const nowDate = new Date(nowMs);
  const timeStr = target.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const sameDay =
    target.getFullYear() === nowDate.getFullYear() &&
    target.getMonth() === nowDate.getMonth() &&
    target.getDate() === nowDate.getDate();
  if (sameDay) return `Auj. ${timeStr}`;

  const tomorrow = new Date(nowDate);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();
  if (isTomorrow) return `Dem. ${timeStr}`;

  return `${target.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${timeStr}`;
}

function parseInterventionStartMs(intervention: OnSiteIntervention): number | null {
  if (!intervention.scheduledDate) return null;
  const datePart = intervention.scheduledDate.slice(0, 10);
  const slotMatch = String(intervention.scheduledSlot || '').match(/(\d{1,2})\s*[h:]\s*(\d{2})?/i);
  const hour = slotMatch ? Math.min(23, Math.max(0, parseInt(slotMatch[1], 10))) : 9;
  const minute = slotMatch && slotMatch[2] ? Math.min(59, Math.max(0, parseInt(slotMatch[2], 10))) : 0;
  const isoCandidate = `${datePart}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
  const parsed = new Date(isoCandidate).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

export const OperationalAlertsButton: React.FC<OperationalAlertsButtonProps> = ({
  onNavigateTab,
  onOpenTicket,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const bump = () => setRevision((v) => v + 1);
    window.addEventListener('savapp-db-synced', bump);
    const timer = window.setInterval(bump, 30000);
    return () => {
      window.removeEventListener('savapp-db-synced', bump);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const tickets = api.getTickets();
  const inventory = api.getInventory();
  const agendaEvents = api.getAgendaEvents();
  const interventions = api.getInterventions();

  const {
    alerts,
    criticalCount,
  } = useMemo(() => {
    const now = Date.now();
    const list: OperationalAlertItem[] = [];

    // 1. Alertes pièces à commander & attente pièces
    for (const ticket of tickets) {
      if (ticket.status === 'to_order' || ticket.status === 'waiting_parts') {
        const createdMs = new Date(ticket.createdAt).getTime() || now;
        const updatedMs = new Date(ticket.updatedAt || ticket.createdAt).getTime() || createdMs;
        const ageMs = Math.max(0, now - createdMs);
        const waitDays = Math.floor(Math.max(0, now - updatedMs) / DAY_MS);
        const isVeryLong = waitDays >= 5 || Math.floor(ageMs / DAY_MS) >= 7;
        const clientName = `${ticket.client.firstName} ${ticket.client.lastName}`.trim();

        list.push({
          id: `order-${ticket.id}`,
          category: 'to_order',
          severity: ticket.status === 'to_order' || isVeryLong ? 'critical' : 'warning',
          badge:
            ticket.status === 'to_order'
              ? 'Pièce à commander'
              : isVeryLong
              ? 'Attente pièce longue'
              : 'Attente pièce',
          title: `${ticket.code} · ${ticket.device.brand} ${ticket.device.model}`,
          subtitle: `Client : ${clientName} (${formatPhoneDisplay(ticket.client.phone)})`,
          metric: formatElapsedDays(ageMs),
          sortWeight: (ticket.status === 'to_order' ? 300 : 200) + Math.floor(ageMs / DAY_MS),
          ticket,
        });
      }
    }

    // 2. Alertes clients en attente longue / attente très longue
    for (const ticket of tickets) {
      if (ticket.status === 'closed') continue;

      const createdMs = new Date(ticket.createdAt).getTime() || now;
      const updatedMs = new Date(ticket.updatedAt || ticket.createdAt).getTime() || createdMs;
      const totalAgeMs = Math.max(0, now - createdMs);
      const staleMs = Math.max(0, now - updatedMs);
      const totalDays = Math.floor(totalAgeMs / DAY_MS);
      const staleDays = Math.floor(staleMs / DAY_MS);

      const isUrgentDelayed = ticket.urgency === 'urgent' && totalDays >= 1;
      const isVeryLong = totalDays >= 7 || staleDays >= 5 || isUrgentDelayed;
      const isLongWait = totalDays >= 3 || staleDays >= 3;

      if (!isLongWait && !isVeryLong) continue;

      const clientName = `${ticket.client.firstName} ${ticket.client.lastName}`.trim();
      const statusText =
        ticket.status === 'ready'
          ? 'Prêt non retiré'
          : isVeryLong
          ? 'Attente très longue'
          : 'Attente longue';

      list.push({
        id: `wait-${ticket.id}`,
        category: 'long_wait',
        severity: isVeryLong ? 'critical' : 'warning',
        badge: statusText,
        title: `${clientName} · ${ticket.code}`,
        subtitle: `${ticket.device.brand} ${ticket.device.model} — ${ticket.reportedProblem}`,
        metric: formatElapsedDays(totalAgeMs),
        sortWeight: (isVeryLong ? 400 : 220) + totalDays,
        ticket,
      });
    }

    // 3. Alertes RDV en approche (dans les 48h ou en retard récent non clôturé)
    const interventionIds = new Set(interventions.map((i) => i.id));
    for (const event of agendaEvents) {
      if (event.status === 'completed' || event.status === 'cancelled') continue;
      if (event.interventionId && interventionIds.has(event.interventionId)) continue;
      const startMs = new Date(event.start).getTime();
      if (Number.isNaN(startMs)) continue;

      const diffMs = startMs - now;
      if (diffMs > 48 * HOUR_MS || diffMs < -24 * HOUR_MS) continue;

      const isLate = diffMs < 0;
      const isImminent = diffMs >= 0 && diffMs <= 3 * HOUR_MS;
      const badge =
        event.status === 'in_progress'
          ? 'RDV en cours'
          : isLate
          ? 'RDV dépassé'
          : isImminent
          ? 'RDV imminent'
          : 'RDV en approche';

      list.push({
        id: `rdv-${event.id}`,
        category: 'rdv',
        severity: isLate || isImminent ? 'critical' : 'warning',
        badge,
        title: `${event.title}`,
        subtitle: `${event.clientName}${event.clientPhone ? ` (${event.clientPhone})` : ''} · Tech : ${event.technicianName}`,
        metric: formatUpcomingTime(startMs, now),
        sortWeight: isLate ? 380 : isImminent ? 360 : 240,
        agendaEvent: event,
      });
    }

    // 4. Alertes Interventions sur site en approche (dans les 48h, en route ou en cours)
    for (const intervention of interventions) {
      if (intervention.status === 'completed' || intervention.status === 'cancelled') continue;

      const startMs = parseInterventionStartMs(intervention);
      const isActiveNow =
        intervention.status === 'en_route' || intervention.status === 'in_progress';

      let diffMs = 0;
      if (startMs !== null) {
        diffMs = startMs - now;
        if (!isActiveNow && (diffMs > 48 * HOUR_MS || diffMs < -24 * HOUR_MS)) {
          continue;
        }
      } else if (!isActiveNow) {
        continue;
      }

      const isLate = !isActiveNow && startMs !== null && diffMs < 0;
      const isImminent = !isActiveNow && startMs !== null && diffMs >= 0 && diffMs <= 3 * HOUR_MS;

      const badge =
        intervention.status === 'in_progress'
          ? 'Intervention en cours'
          : intervention.status === 'en_route'
          ? 'Technicien en route'
          : isLate
          ? 'Intervention en retard'
          : isImminent
          ? 'Intervention imminente'
          : 'Intervention en approche';

      list.push({
        id: `int-${intervention.id}`,
        category: 'intervention',
        severity: isLate || isImminent ? 'critical' : 'warning',
        badge,
        title: `${intervention.interventionNumber} · ${intervention.clientName}`,
        subtitle: `${intervention.equipmentDescription} — ${intervention.city} (${intervention.scheduledSlot})`,
        metric: isActiveNow
          ? intervention.scheduledSlot
          : startMs !== null
          ? formatUpcomingTime(startMs, now)
          : intervention.scheduledDate,
        sortWeight: isLate ? 390 : isImminent ? 365 : isActiveNow ? 310 : 245,
        intervention,
      });
    }

    // 5. Alertes stock (rupture / stock bas)
    for (const item of inventory) {
      if (item.quantity <= item.minThreshold) {
        const isOut = item.quantity <= 0;
        list.push({
          id: `stock-${item.id}`,
          category: 'stock',
          severity: isOut ? 'critical' : 'warning',
          badge: isOut ? 'Rupture stock' : 'Stock bas',
          title: item.name,
          subtitle: `${item.stockType === 'atelier' ? 'Atelier' : 'Boutique'} · SKU ${item.sku}`,
          metric: `${item.quantity} / min ${item.minThreshold}`,
          sortWeight: isOut ? 350 : 180 + (item.minThreshold - item.quantity),
          inventoryItem: item,
        });
      }
    }

    list.sort((a, b) => b.sortWeight - a.sortWeight);

    return {
      alerts: list,
      criticalCount: list.filter((a) => a.severity === 'critical').length,
    };
  }, [tickets, inventory, agendaEvents, interventions, revision]);

  const totalAlerts = alerts.length;

  const handleAlertClick = (alert: OperationalAlertItem) => {
    setIsOpen(false);
    if (alert.ticket) {
      if (onOpenTicket) {
        onOpenTicket(alert.ticket);
      } else {
        onNavigateTab('tickets');
      }
      return;
    }
    if (alert.agendaEvent) {
      onNavigateTab('agenda');
      return;
    }
    if (alert.intervention) {
      onNavigateTab('interventions');
      return;
    }
    if (alert.inventoryItem) {
      onNavigateTab('inventory');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setRevision((v) => v + 1);
          setIsOpen((prev) => !prev);
        }}
        className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 shadow-2xs ${
          criticalCount > 0
            ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border-rose-200'
            : totalAlerts > 0
            ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200'
            : 'text-slate-600 bg-white hover:bg-slate-50 border-slate-200 dark:text-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700'
        }`}
        title="Alertes stock, commandes, attentes longues, RDV et interventions en approche"
      >
        {criticalCount > 0 ? (
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
        ) : (
          <Bell className="w-4 h-4 shrink-0" />
        )}
        <span className="hidden sm:inline">Alertes</span>
        <span
          className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono font-bold tabular-nums leading-none ${
            criticalCount > 0
              ? 'bg-rose-600 text-white'
              : totalAlerts > 0
              ? 'bg-amber-600 text-white'
              : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-100'
          }`}
        >
          {totalAlerts}
        </span>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-[360px] sm:w-[440px] max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden">
          {/* Alerts Feed */}
          <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
            {alerts.length === 0 ? (
              <div className="py-8 px-4 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-800">
                  Aucune alerte active
                </p>
              </div>
            ) : (
              alerts.map((alert) => {
                const Icon =
                  alert.category === 'stock'
                    ? PackageX
                    : alert.category === 'to_order'
                    ? ShoppingBag
                    : alert.category === 'rdv'
                    ? CalendarClock
                    : alert.category === 'intervention'
                    ? Truck
                    : Clock;

                return (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => handleAlertClick(alert)}
                    className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start gap-3 group"
                  >
                    <div
                      className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        alert.severity === 'critical'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                            alert.severity === 'critical'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {alert.badge}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-slate-700 tabular-nums shrink-0">
                          {alert.metric}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-slate-900 truncate mt-1">
                        {alert.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {alert.subtitle}
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600 self-center shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
