/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { SAVTicket, TicketStatus } from '@/src/types';
import { api } from '@/src/services/api';
import { PaginationBar } from '@/src/components/common/PaginationBar';
import { TicketsKanbanBoard } from './TicketsKanbanBoard';
import {
  Search,
  Plus,
  Printer,
  FileText,
  ShieldCheck,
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

const STATUS_STYLES: Record<TicketStatus, { bg: string; text: string; label: string }> = {
  received: { bg: 'bg-slate-100', text: 'text-slate-800', label: 'Reçu' },
  diagnosing: { bg: 'bg-blue-50', text: 'text-blue-800', label: 'En diagnostic' },
  to_order: { bg: 'bg-orange-50', text: 'text-orange-800', label: 'À commander' },
  waiting_parts: { bg: 'bg-amber-50', text: 'text-amber-800', label: 'Attente pièces' },
  repaired: { bg: 'bg-purple-50', text: 'text-purple-800', label: 'Réparé' },
  ready: { bg: 'bg-emerald-50', text: 'text-emerald-800', label: 'Prêt pour retrait' },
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
      const saved = localStorage.getItem('savio_tickets_view_mode');
      return saved === 'board' ? 'board' : 'list';
    } catch {
      return 'list';
    }
  });
  const [activeFilter, setActiveFilter] = useState<'all' | TicketStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);

  const handleViewModeChange = (nextMode: 'list' | 'board') => {
    setViewMode(nextMode);
    if (nextMode === 'board') {
      setActiveFilter('all');
    }
    try {
      localStorage.setItem('savio_tickets_view_mode', nextMode);
    } catch {
      // ignore storage errors
    }
  };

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Atelier SAV
          </h1>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
          {/* View Mode Toggle: En ligne vs En colonne */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => handleViewModeChange('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Affichage en ligne (liste)"
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>En ligne</span>
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'board'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Affichage en colonne (tableau glisser-déposer)"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>En colonne</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onNewTicket}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvelle Prise en Charge (&le; 45s)</span>
          </button>
        </div>
      </div>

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
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                {/* Search & Urgency row */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1 border-t border-slate-100">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher par N° ticket (SAV-...), nom client, téléphone, modèle..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900 transition-colors"
            />
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <select
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value)}
              className="text-xs py-2 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700"
            >
              <option value="all">Toutes urgences</option>
              <option value="standard">Standard (48-72h)</option>
              <option value="express">Express (24h)</option>
              <option value="urgent">Urgent (Jour même)</option>
            </select>
          </div>
        </div>
        {/* Status segmented buttons (shown in list mode) */}
        {viewMode === 'list' && (
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {STATUS_FILTERS.map((f) => {
              const count =
                f.id === 'all'
                  ? tickets.length
                  : tickets.filter((t) => t.status === f.id).length;
              return (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => setActiveFilter(f.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    activeFilter === f.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono tabular-nums ${
                      activeFilter === f.id
                        ? 'bg-slate-800 text-slate-200'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Tickets View: Board (Kanban) or List (Table) */}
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
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg inline-flex items-center gap-1.5 shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Créer un ticket</span>
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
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
                          <span className="inline-block mt-1 text-[10px] font-sans font-semibold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                            {t.urgency.toUpperCase()}
                          </span>
                        )}
                      </td>

                      {/* Client */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {t.client.civility} {t.client.firstName} {t.client.lastName}
                        </div>
                        <div className="text-slate-500 font-mono text-[11px]">
                          {t.client.phone}
                        </div>
                        {t.client.company && (
                          <div className="text-slate-400 text-[10px] truncate max-w-[140px]">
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
                          "{t.reportedProblem}"
                        </div>
                        <div className="text-slate-400 text-[10px] mt-0.5">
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
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                          {t.devis?.status === 'approved' && (
                            <span className="text-blue-700 font-medium">Devis signé</span>
                          )}
                          {(api.getTicketInvoice(t)?.invoiceNumber || t.invoiceNumber) && (
                            <span className="text-emerald-700 font-medium">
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
                          <div className="text-[10px] text-emerald-600 font-sans">
                            Bonus -{t.qualireparBonus}€
                          </div>
                        )}
                      </td>

                      {/* Balance Due */}
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div
                          className={`font-bold text-xs ${
                            t.balanceDue === 0 ? 'text-slate-400' : 'text-amber-800'
                          }`}
                        >
                          {t.balanceDue.toFixed(2)} €
                        </div>
                        {t.depositPaid > 0 && (
                          <div className="text-[10px] text-slate-500">
                            Acompte: {t.depositPaid.toFixed(2)} €
                          </div>
                        )}
                      </td>

                      {/* Quick Actions */}
                      <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Reçu client & Étiquettes produit"
                            onClick={() => onOpenReceipt(t)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            title="Devis & Signature"
                            onClick={() => onOpenDevis(t)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <FileText className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            title="Facture Normalisée (impots.gouv.fr / Factur-X)"
                            onClick={() => onOpenTiime(t)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                          >
                            <ShieldCheck className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
          />
        </div>
      )}
    </div>
  );
};
