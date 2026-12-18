/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SAVTicket, TicketStatus } from '@/src/types';
import {
  CheckCircle2,
  FileText,
  GripVertical,
  Lock,
  Printer,
  ShieldCheck,
} from 'lucide-react';

interface TicketsKanbanBoardProps {
  tickets: SAVTicket[];
  onSelectTicket: (ticket: SAVTicket) => void;
  onStatusChange: (ticketId: string, nextStatus: TicketStatus) => void;
  onOpenReceipt: (ticket: SAVTicket) => void;
  onOpenDevis: (ticket: SAVTicket) => void;
  onOpenTiime: (ticket: SAVTicket) => void;
}

const KANBAN_COLUMNS: Array<{
  id: TicketStatus;
  label: string;
  accentClass: string;
  badgeClass: string;
}> = [
  {
    id: 'received',
    label: 'Reçus',
    accentClass: 'border-t-slate-500',
    badgeClass: 'bg-slate-200 text-slate-800',
  },
  {
    id: 'diagnosing',
    label: 'En diagnostic',
    accentClass: 'border-t-blue-600',
    badgeClass: 'bg-blue-100 text-blue-800',
  },
  {
    id: 'to_order',
    label: 'À commander',
    accentClass: 'border-t-orange-500',
    badgeClass: 'bg-orange-100 text-orange-800',
  },
  {
    id: 'waiting_parts',
    label: 'Attente pièces',
    accentClass: 'border-t-amber-500',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  {
    id: 'repaired',
    label: 'Réparés',
    accentClass: 'border-t-purple-600',
    badgeClass: 'bg-purple-100 text-purple-800',
  },
  {
    id: 'ready',
    label: 'Prêts au retrait',
    accentClass: 'border-t-emerald-600',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
  {
    id: 'closed',
    label: 'Clôturés',
    accentClass: 'border-t-slate-700',
    badgeClass: 'bg-slate-300 text-slate-800',
  },
];

export const TicketsKanbanBoard: React.FC<TicketsKanbanBoardProps> = ({
  tickets,
  onSelectTicket,
  onStatusChange,
  onOpenReceipt,
  onOpenDevis,
  onOpenTiime,
}) => {
  const [draggingTicketId, setDraggingTicketId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TicketStatus | null>(null);

  const draggingTicket = draggingTicketId
    ? tickets.find((t) => t.id === draggingTicketId) || null
    : null;

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, ticket: SAVTicket) => {
    if (ticket.status === 'closed') {
      e.preventDefault();
      return;
    }
    setDraggingTicketId(ticket.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ticket.id);
  };

  const handleDragEnd = () => {
    setDraggingTicketId(null);
    setDragOverColumn(null);
  };

  const handleColumnDragOver = (e: React.DragEvent<HTMLDivElement>, colStatus: TicketStatus) => {
    if (!draggingTicket || draggingTicket.status === 'closed' || draggingTicket.status === colStatus) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== colStatus) {
      setDragOverColumn(colStatus);
    }
  };

  const handleColumnDragLeave = (e: React.DragEvent<HTMLDivElement>, colStatus: TicketStatus) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node) && dragOverColumn === colStatus) {
      setDragOverColumn(null);
    }
  };

  const handleColumnDrop = (e: React.DragEvent<HTMLDivElement>, colStatus: TicketStatus) => {
    e.preventDefault();
    const ticketId = e.dataTransfer.getData('text/plain') || draggingTicketId;
    setDragOverColumn(null);
    setDraggingTicketId(null);
    if (!ticketId) return;
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.status === 'closed' || ticket.status === colStatus) return;
    onStatusChange(ticketId, colStatus);
  };

  return (
    <div className="flex gap-3.5 overflow-x-auto pb-4 items-start">
      {KANBAN_COLUMNS.map((col) => {
        const colTickets = tickets.filter((t) => t.status === col.id);
        const isDropTarget =
          dragOverColumn === col.id &&
          Boolean(draggingTicket) &&
          draggingTicket?.status !== col.id;

        return (
          <div
            key={col.id}
            onDragOver={(e) => handleColumnDragOver(e, col.id)}
            onDragLeave={(e) => handleColumnDragLeave(e, col.id)}
            onDrop={(e) => handleColumnDrop(e, col.id)}
            className={`w-[260px] shrink-0 rounded-xl border border-t-4 ${col.accentClass} flex flex-col max-h-[calc(100vh-240px)] transition-all ${
              isDropTarget
                ? 'bg-blue-50/90 border-blue-400 ring-2 ring-blue-500/30 shadow-md'
                : 'bg-slate-100/80 border-slate-200'
            }`}
          >
            {/* Column Header */}
            <div className="px-3 py-2.5 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-white/70 rounded-t-lg shrink-0">
              <h2 className="text-xs font-bold text-slate-800 truncate">{col.label}</h2>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full tabular-nums ${col.badgeClass}`}
              >
                {colTickets.length}
              </span>
            </div>

            {/* Column Body */}
            <div className="p-2 space-y-2 overflow-y-auto flex-1">
              {col.id === 'closed' && (
                <div
                  className={`rounded-lg border border-dashed p-3 text-center text-[11px] transition-colors ${
                    isDropTarget
                      ? 'border-blue-400 bg-blue-100/50 text-blue-800 font-medium'
                      : 'border-slate-300 bg-white/60 text-slate-500'
                  }`}
                >
                  Pour clôturer un dossier, glissez-déposez-le ici.
                </div>
              )}

              {colTickets.length === 0 && col.id !== 'closed' && (
                <div className="py-6 text-center text-[11px] text-slate-400">
                  Aucun dossier
                </div>
              )}

              {colTickets.map((t) => {
                const isDragging = draggingTicketId === t.id;
                const isClosed = t.status === 'closed';
                const isHighlighted = t.urgency === 'urgent' || t.status === 'waiting_parts';
                const createdDate = new Date(t.createdAt);

                return (
                  <div
                    key={t.id}
                    draggable={!isClosed}
                    onDragStart={(e) => handleDragStart(e, t)}
                    onDragEnd={handleDragEnd}
                    onClick={() => onSelectTicket(t)}
                    title={
                      isClosed
                        ? 'Dossier clôturé (NF525) — déplacement verrouillé'
                        : 'Glisser pour changer le statut ou cliquer pour ouvrir'
                    }
                    className={`group rounded-lg border p-2.5 text-xs transition-all select-none ${
                      isClosed ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                    } ${
                      isDragging
                        ? 'opacity-45 scale-[0.98] ring-2 ring-blue-500 shadow-lg'
                        : 'hover:shadow-md hover:border-slate-300 shadow-2xs'
                    } ${
                      isHighlighted
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    {/* Card Top: Ticket Code & Drag/Lock icon */}
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-slate-900 text-[11px] truncate">
                          {t.code}
                        </span>
                        {t.urgency !== 'standard' && (
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 shrink-0">
                            {t.urgency}
                          </span>
                        )}
                      </div>
                      {isClosed ? (
                        <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                      ) : (
                        <GripVertical className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
                      )}
                    </div>

                    {/* Client */}
                    <div className="font-semibold text-slate-800 text-[11px] truncate">
                      {t.client.civility} {t.client.firstName} {t.client.lastName}
                    </div>

                    {/* Device */}
                    <div className="text-[11px] text-slate-700 font-medium truncate mt-0.5">
                      {t.device.brand} {t.device.model}
                    </div>

                    {/* Problem / Parts */}
                    <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5 leading-snug">
                      {t.reportedProblem}
                    </div>
                    {t.allocatedParts.length > 0 && (
                      <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                        Pièces : {t.allocatedParts.map((p) => p.partName).join(', ')}
                      </div>
                    )}

                    {/* Balance Pill */}
                    <div className="mt-2">
                      {t.balanceDue > 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums bg-rose-600 text-white">
                          Reste dû : {t.balanceDue.toFixed(2)} €
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600 text-white">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Soldé</span>
                        </span>
                      )}
                    </div>

                    {/* Footer: Timestamp & Quick Actions */}
                    <div
                      className="mt-2 pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[10px] text-slate-400 truncate">
                        {createdDate.toLocaleDateString('fr-FR')}{' '}
                        {createdDate.toLocaleTimeString('fr-FR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>

                      <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                        <button
                          type="button"
                          title="Reçu client & Étiquettes produit"
                          onClick={() => onOpenReceipt(t)}
                          className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors"
                        >
                          <Printer className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Devis & Signature"
                          onClick={() => onOpenDevis(t)}
                          className="p-1 text-slate-500 hover:text-blue-700 hover:bg-blue-100/70 rounded transition-colors"
                        >
                          <FileText className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Facture Normalisée"
                          onClick={() => onOpenTiime(t)}
                          className="p-1 text-slate-500 hover:text-emerald-700 hover:bg-emerald-100/70 rounded transition-colors"
                        >
                          <ShieldCheck className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
