/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { SAVTicket, TicketStatus } from '@/src/types';
import { api } from '@/src/services/api';
import { PaginationBar } from '@/src/components/common/PaginationBar';
import { PageHeader } from '@/src/components/common/PageHeader';
import { TicketsKanbanBoard } from './TicketsKanbanBoard';
import {
  ForgeSegmentedTabs,
  ForgeReveal,
} from '@/src/components/ui';
import { formatPhoneDisplay } from '@/src/utils/phone';
import {
  Search,
  Plus,
  Printer,
  FileText,
  Receipt,
  Filter,
  LayoutList,
  Columns3,
  AlertCircle,
  X,
} from 'lucide-react';

interface TicketsViewProps {
  tickets: SAVTicket[];
  onSelectTicket: (ticket: SAVTicket) => void;
  onOpenReceipt: (ticket: SAVTicket) => void;
  onOpenDevis: (ticket: SAVTicket) => void;
  onOpenTiime: (ticket: SAVTicket) => void;
  onNewTicket: () => void;
  onTicketsUpdated?: () => void;
}

const STATUS_FILTERS: Array<{ id: 'all' | TicketStatus; label: string }> = [
  { id: 'all', label: 'Tous les dossiers' },
  { id: 'received', label: 'Reçus' },
  { id: 'diagnosing', label: 'En diagnostic' },
  { id: 'to_order', label: 'À commander' },
  { id: 'waiting_parts', label: 'Attente pièces' },
  { id: 'repaired', label: 'Réparés' },
  { id: 'ready', label: 'Prêts au retrait' },
  { id: 'closed', label: 'Clôturés' },
];

const STATUS_DOTS: Record<string, string> = {
  all: '',
  received: 'bg-slate-400',
  diagnosing: 'bg-sky-500',
  to_order: 'bg-amber-500',
  waiting_parts: 'bg-orange-500',
  repaired: 'bg-indigo-500',
  ready: 'bg-emerald-500',
  closed: 'bg-purple-500',
};

const STATUS_STYLES: Record<TicketStatus, { bg: string; text: string; label: string }> = {
  received: { bg: 'bg-slate-100', text: 'text-slate-800', label: 'Reçu' },
  diagnosing: { bg: 'bg-blue-50', text: 'text-blue-700', label: 'En diagnostic' },
  to_order: { bg: 'bg-orange-50', text: 'text-orange-700', label: 'À commander' },
  waiting_parts: { bg: 'bg-amber-50', text: 'text-amber-800', label: 'Attente pièces' },
  repaired: { bg: 'bg-indigo-50', text: 'text-indigo-700', label: 'Réparé' },
  ready: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Prêt pour retrait' },
  closed: { bg: 'bg-slate-200', text: 'text-slate-700', label: 'Clôturé & Facturé' },
};

export const TicketsView: React.FC<TicketsViewProps> = ({
  tickets,
  onSelectTicket,
  onOpenReceipt,
  onOpenDevis,
  onOpenTiime,
  onNewTicket,
  onTicketsUpdated,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'board'>(() => {
    try {
      const saved = localStorage.getItem('savapp_tickets_view_mode');
      return saved === 'board' ? 'board' : 'list';
    } catch {
      return 'list';
    }
  });
  const [activeFilter, setActiveFilter] = useState<'all' | TicketStatus>(() => {
    try {
      return (localStorage.getItem('savapp_tickets_status_filter') as TicketStatus) || 'all';
    } catch {
      return 'all';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState<string>(() => {
    try {
      return localStorage.getItem('savapp_tickets_urgency_filter') || 'all';
    } catch {
      return 'all';
    }
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);

  // Bulk selection & Column customizer states
  const [selectedTicketIds, setSelectedTicketIds] = useState<Record<string, boolean>>({});
  const [visibleColumns, setVisibleColumns] = useState({
    date: true,
    client: true,
    device: true,
    progress: true,
    total: true,
    balance: true,
  });
  const [showColumnModal, setShowColumnModal] = useState(false);

  const handleViewModeChange = (nextMode: 'list' | 'board') => {
    setViewMode(nextMode);
    if (nextMode === 'board') {
      setActiveFilter('all');
    }
    try {
      localStorage.setItem('savapp_tickets_view_mode', nextMode);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('savapp_tickets_status_filter', activeFilter);
    } catch {}
  }, [activeFilter]);

  useEffect(() => {
    try {
      localStorage.setItem('savapp_tickets_urgency_filter', urgencyFilter);
    } catch {}
  }, [urgencyFilter]);

  const handleBoardStatusChange = (ticketId: string, nextStatus: TicketStatus) => {
    setBoardNotice(null);
    try {
      api.updateTicketStatus(ticketId, nextStatus);
      onTicketsUpdated?.();
    } catch (err: any) {
      setBoardNotice(err?.message || 'Impossible de modifier le statut de ce dossier.');
    }
  };

  useEffect(() => {
    setPage(1);
  }, [activeFilter, searchQuery, urgencyFilter]);

  const filteredTickets = tickets
    .filter((ticket) => {
      // Status filter
      if (activeFilter !== 'all' && ticket.status !== activeFilter) return false;

      // Urgency filter
      if (urgencyFilter !== 'all' && ticket.urgency !== urgencyFilter) return false;

      // Text search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCode = ticket.code.toLowerCase().includes(q);
        const matchClient =
          ticket.client.firstName.toLowerCase().includes(q) ||
          ticket.client.lastName.toLowerCase().includes(q) ||
          ticket.client.phone.includes(q);
        const matchDevice =
          ticket.device.model.toLowerCase().includes(q) ||
          ticket.device.brand.toLowerCase().includes(q) ||
          (ticket.device.serialNumber && ticket.device.serialNumber.toLowerCase().includes(q));
        const matchProblem = ticket.reportedProblem.toLowerCase().includes(q);
        if (!matchCode && !matchClient && !matchDevice && !matchProblem) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.code.localeCompare(a.code);
    });

  return (
    <div className="space-y-6">
      {/* Top Action Bar & Metrics */}
      <PageHeader
        tab="tickets"
        actions={
          <>
            {/* View Mode Toggle: En ligne vs En colonne */}
            <ForgeSegmentedTabs
              layoutId="tickets-view-mode-tabs"
              value={viewMode}
              onChange={(val) => handleViewModeChange(val)}
              options={[
                {
                  value: 'list',
                  label: 'En ligne',
                  icon: <LayoutList className="w-3.5 h-3.5" />,
                },
                {
                  value: 'board',
                  label: 'En colonne',
                  icon: <Columns3 className="w-3.5 h-3.5" />,
                },
              ]}
            />

            <button
              type="button"
              onClick={onNewTicket}
              className="btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Prise en charge</span>
            </button>
          </>
        }
      />

      {boardNotice && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{boardNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBoardNotice(null)}
            className="p-0.5 text-rose-500 hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Tabs & Search Bar */}
      <ForgeReveal delay={0.04} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-3">
        {/* Search & Urgency row */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher par N° ticket (SAV-...), nom client, téléphone, modèle..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              className="text-xs py-2 px-3 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 font-medium text-slate-700"
            >
              <option value="all">Toutes urgences</option>
              <option value="standard">Standard</option>
              <option value="urgent">Urgent</option>
              <option value="express">Express</option>
            </select>

            <span className="text-xs text-slate-500 whitespace-nowrap pl-1">
              {filteredTickets.length} dossier{filteredTickets.length > 1 ? 's' : ''} trouvé{filteredTickets.length > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        {/* Active Filter Chips & Result Counter */}
        {(activeFilter !== 'all' || urgencyFilter !== 'all' || searchQuery.trim() !== '') && (
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-slate-500">Filtres actifs :</span>
              {activeFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 text-slate-900 border border-slate-200 text-[11px] font-medium">
                  Statut : {STATUS_FILTERS.find((f) => f.id === activeFilter)?.label || activeFilter}
                  <button type="button" onClick={() => setActiveFilter('all')} className="hover:text-slate-900 font-bold ml-0.5">×</button>
                </span>
              )}
              {urgencyFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 text-slate-900 border border-slate-200 text-[11px] font-medium">
                  Urgence : {urgencyFilter}
                  <button type="button" onClick={() => setUrgencyFilter('all')} className="hover:text-slate-900 font-bold ml-0.5">×</button>
                </span>
              )}
              {searchQuery.trim() !== '' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium">
                  Recherche : &quot;{searchQuery}&quot;
                  <button type="button" onClick={() => setSearchQuery('')} className="hover:text-slate-900 font-bold ml-0.5">×</button>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveFilter('all');
                setUrgencyFilter('all');
                setSearchQuery('');
              }}
              className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline underline-offset-2"
            >
              Réinitialiser les filtres
            </button>
          </div>
        )}

        {/* Status segmented buttons (shown in list mode) */}
        {viewMode === 'list' && (
          <div className="pt-2.5 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/70 dark:bg-slate-800/90 dark:border-slate-700">
              {STATUS_FILTERS.map((f) => {
                const count =
                  f.id === 'all'
                    ? tickets.length
                    : tickets.filter((t) => t.status === f.id).length;
                const isActive = activeFilter === f.id;
                const dotClass = STATUS_DOTS[f.id];

                return (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => setActiveFilter(f.id)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors duration-150 cursor-pointer shrink-0 select-none ${
                      isActive
                        ? 'text-slate-900 font-semibold dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="tickets-status-filter-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 bg-white rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.08)] border border-slate-200/70 dark:bg-slate-950 dark:border-slate-600 pointer-events-none"
                      />
                    )}

                    {dotClass ? (
                      <span
                        className={`relative z-10 w-2 h-2 rounded-full shrink-0 transition-transform ${dotClass} ${
                          isActive ? 'scale-110 ring-2 ring-slate-900/10 dark:ring-white/20' : 'opacity-85'
                        }`}
                      />
                    ) : null}

                    <span className="relative z-10">{f.label}</span>

                    <span
                      className={`relative z-10 text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md min-w-[20px] text-center transition-colors ${
                        isActive
                          ? 'bg-slate-100 text-slate-800 border border-slate-200/80 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600 font-semibold'
                          : count > 0
                          ? 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-100 font-medium'
                          : 'bg-slate-200/50 text-slate-400 dark:bg-slate-700/80 dark:text-slate-300'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </ForgeReveal>

      {/* Tickets View: Board (Kanban) or List (Table / Mobile Cards) */}
      {viewMode === 'board' ? (
        <TicketsKanbanBoard
          tickets={filteredTickets}
          onSelectTicket={onSelectTicket}
          onStatusChange={handleBoardStatusChange}
          onOpenReceipt={onOpenReceipt}
          onOpenDevis={onOpenDevis}
          onOpenTiime={onOpenTiime}
        />
      ) : filteredTickets.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-slate-900">Aucun dossier SAV correspondant</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Modifiez vos filtres de recherche ou enregistrez un nouvel appareil à l'accueil atelier.
          </p>
          <button
            type="button"
            onClick={onNewTicket}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-xl inline-flex items-center gap-1.5 shadow-2xs min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>Créer un ticket</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Desktop Table View */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Dossier / Date</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Matériel & Panne</th>
                    <th className="py-3 px-4">État d'avancement</th>
                    <th className="py-3 px-4 text-right">Pièces / Total</th>
                    <th className="py-3 px-4 text-right">Reste Dû</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTickets.slice((page - 1) * pageSize, page * pageSize).map((t) => {
                    const statusStyle = STATUS_STYLES[t.status];
                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/80 transition-colors group cursor-pointer"
                        onClick={() => onSelectTicket(t)}
                      >
                        {/* Ticket Code & Date */}
                        <td className="py-3.5 px-4 font-mono">
                          <div className="font-bold text-slate-900 text-xs">
                            {t.code}
                          </div>
                          <div className="text-[11px] text-slate-500 font-sans mt-0.5">
                            {new Date(t.createdAt).toLocaleDateString('fr-FR')} {new Date(t.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                          {t.urgency !== 'standard' && (
                            <span className="inline-block mt-1 text-[11px] font-sans font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 capitalize">
                              {t.urgency}
                            </span>
                          )}
                        </td>

                        {/* Client */}
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {t.client.civility} {t.client.firstName} {t.client.lastName}
                          </div>
                          <div className="text-slate-500 font-mono text-[11px]">
                            {formatPhoneDisplay(t.client.phone)}
                          </div>
                          {t.client.company && (
                            <div className="text-slate-400 text-[11px] truncate max-w-[140px]">
                              {t.client.company}
                            </div>
                          )}
                        </td>

                        {/* Device & Reported Issue */}
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="font-medium text-slate-900 truncate">
                            {t.device.brand} {t.device.model}
                          </div>
                          <div className="text-slate-500 truncate text-[11px] mt-0.5 italic">
                            &quot;{t.reportedProblem}&quot;
                          </div>
                          <div className="text-slate-400 text-[11px] mt-0.5">
                            Tech : {t.assignedTechnicianName}
                          </div>
                        </td>

                        {/* Progression status */}
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${statusStyle.bg} ${statusStyle.text}`}
                          >
                            {statusStyle.label}
                          </span>
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                            {t.devis?.status === 'approved' && (
                              <span className="text-slate-900 font-medium">Devis signé</span>
                            )}
                            {(api.getTicketInvoice(t)?.invoiceNumber || t.invoiceNumber) && (
                              <span className="text-slate-900 font-medium">
                                · Facturé {api.getTicketInvoice(t)?.invoiceNumber || t.invoiceNumber}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Parts count & Total */}
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {t.totalTTC.toFixed(2)} € TTC
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {t.allocatedParts.length} pièce(s) allouée(s)
                          </div>
                          {Boolean(t.qualireparBonus && t.qualireparBonus > 0) && (
                            <div className="text-[11px] text-slate-700 font-sans">
                              Bonus -{t.qualireparBonus}€
                            </div>
                          )}
                        </td>

                        {/* Balance Due */}
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <div
                            className={`font-bold text-xs ${
                              t.balanceDue === 0 ? 'text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {t.balanceDue.toFixed(2)} €
                          </div>
                          {t.depositPaid > 0 && (
                            <div className="text-[11px] text-slate-500">
                              Acompte: {t.depositPaid.toFixed(2)} €
                            </div>
                          )}
                        </td>

                        {/* Quick Actions */}
                        <td className="py-3.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              title="Reçu client & Étiquettes produit"
                              onClick={() => onOpenReceipt(t)}
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer"
                            >
                              <Printer className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              title="Devis & Signature"
                              onClick={() => onOpenDevis(t)}
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer"
                            >
                              <FileText className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              title={t.invoiceNumber ? `Voir / Imprimer la Facture ${t.invoiceNumber}` : 'Créer / Voir la Facture'}
                              onClick={() => onOpenTiime(t)}
                              className={`p-2 rounded-lg transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer ${
                                t.invoiceNumber
                                  ? 'text-slate-900 hover:bg-slate-100'
                                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                              }`}
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card View (Optimized for Touch & Small Screens) */}
          <div className="space-y-3 block md:hidden">
            {filteredTickets.slice((page - 1) * pageSize, page * pageSize).map((t) => {
              const statusStyle = STATUS_STYLES[t.status];
              return (
                <div
                  key={t.id}
                  onClick={() => onSelectTicket(t)}
                  className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3 cursor-pointer hover:border-slate-300 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 text-sm">{t.code}</span>
                    <span className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${statusStyle.bg} ${statusStyle.text}`}>
                      {statusStyle.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="font-semibold text-slate-900 text-xs">
                      {t.client.civility} {t.client.firstName} {t.client.lastName} ({formatPhoneDisplay(t.client.phone)})
                    </div>
                    <div className="text-xs font-medium text-slate-700">
                      {t.device.brand} {t.device.model}
                    </div>
                    <div className="text-[11px] text-slate-500 italic truncate">
                      &quot;{t.reportedProblem}&quot;
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs font-mono">
                    <div>
                      <span className="font-bold text-slate-900">{t.totalTTC.toFixed(2)} € TTC</span>
                      {t.balanceDue > 0 && <span className="text-slate-900 ml-2">({t.balanceDue.toFixed(2)} € dus)</span>}
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(t)}
                        className="p-2 text-slate-600 hover:bg-slate-100 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                        title="Imprimer"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDevis(t)}
                        className="p-2 text-slate-700 hover:bg-slate-50 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
                        title="Devis"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenTiime(t)}
                        className={`p-2 hover:bg-slate-100 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center ${
                          t.invoiceNumber ? 'text-slate-900' : 'text-slate-600'
                        }`}
                        title={t.invoiceNumber ? `Voir / Imprimer la Facture ${t.invoiceNumber}` : 'Créer / Voir la Facture'}
                      >
                        <Receipt className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <PaginationBar
            page={page}
            pageSize={pageSize}
            totalItems={filteredTickets.length}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
            itemLabel="dossiers SAV"
            className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-5 py-3.5"
          />
        </div>
      )}
    </div>
  );
};
