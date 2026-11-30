/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Wrench,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { SAVTicket, TicketStatus } from '../types';

interface PublicTrackingData {
  code: string;
  status: TicketStatus;
  urgency: string;
  createdAt: string;
  updatedAt: string;
  clientDisplay: string;
  device: {
    category: string;
    brand: string;
    model: string;
  };
  reportedProblem: string;
  intakeFee: number;
  totalTTC: number;
  depositPaid: number;
  balanceDue: number;
  devisStatus: string | null;
  publicNotes: Array<{
    id: string;
    timestamp: string;
    author: string;
    note: string;
  }>;
  history: Array<{
    timestamp: string;
    action: string;
    details?: string;
  }>;
}

interface PublicShopData {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  logoUrl?: string;
  openingHours?: string;
}

interface PublicTrackingViewProps {
  initialCode: string;
  onExitTracking: () => void;
}

const STEPS: Array<{ key: TicketStatus; label: string; desc: string }> = [
  { key: 'received', label: '1. Reçu', desc: 'Dossier enregistré' },
  { key: 'diagnosing', label: '2. Diagnostic', desc: 'Analyse en cours' },
  { key: 'to_order', label: '3. À commander', desc: 'Pièce à commander' },
  { key: 'waiting_parts', label: '4. Pièces', desc: 'Approvisionnement' },
  { key: 'repaired', label: '5. Réparé', desc: 'Contrôles qualité' },
  { key: 'ready', label: '6. Prêt', desc: 'Disponible au retrait' },
];

const STATUS_BADGE: Record<TicketStatus, { label: string; badgeClass: string }> = {
  received: {
    label: 'Reçu au comptoir',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  diagnosing: {
    label: 'Diagnostic en cours',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  to_order: {
    label: 'Pièce à commander',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  waiting_parts: {
    label: 'Attente de pièces',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  repaired: {
    label: 'Réparation terminée',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  ready: {
    label: 'Prêt pour retrait !',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  closed: {
    label: 'Restitué & Clôturé',
    badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
  },
};

function mapLocalTicketToPublic(t: SAVTicket): PublicTrackingData {
  const last = t.client?.lastName?.trim() || '';
  const maskedLast = last.length <= 1 ? last : `${last.charAt(0).toUpperCase()}${'*'.repeat(Math.min(4, last.length - 1))}`;
  const clientDisplay = t.client?.company
    ? t.client.company
    : [t.client?.civility, t.client?.firstName, maskedLast].filter(Boolean).join(' ');

  return {
    code: t.code,
    status: t.status,
    urgency: t.urgency || 'standard',
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    clientDisplay: clientDisplay || 'Client',
    device: {
      category: t.device.category,
      brand: t.device.brand,
      model: t.device.model,
    },
    reportedProblem: t.reportedProblem,
    intakeFee: Number(t.intakeFee ?? 20),
    totalTTC: Number(t.totalTTC ?? 0),
    depositPaid: Number(t.depositPaid ?? 0),
    balanceDue: Number(t.balanceDue ?? 0),
    devisStatus: t.devis?.status || null,
    publicNotes: (t.diagnosticNotes || [])
      .filter((n) => !n.internalOnly && !n.note.startsWith('[NOTE TECHNIQUE INTERNE]'))
      .map((n) => ({
        id: n.id,
        timestamp: n.timestamp,
        author: n.author,
        note: n.note,
      })),
    history: (t.history || []).map((h) => ({
      timestamp: h.timestamp,
      action: h.action,
      details: h.details,
    })),
  };
}

export const PublicTrackingView: React.FC<PublicTrackingViewProps> = ({
  initialCode,
  onExitTracking,
}) => {
  const [searchInput, setSearchInput] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [ticket, setTicket] = useState<PublicTrackingData | null>(null);
  const [shop, setShop] = useState<PublicShopData | null>(() => {
    const info = api.getShopInfo();
    return info?.name ? info : null;
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchTracking = useCallback(async (codeToFetch: string) => {
    const clean = codeToFetch.trim();
    if (!clean) {
      setTicket(null);
      setError('Veuillez saisir un numéro de dossier (ex : SAV-20261128-001).');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/v1/public/track/${encodeURIComponent(clean)}`);
      const data = await resp.json().catch(() => null);

      if (resp.ok && data?.success && data.ticket) {
        setTicket(data.ticket);
        if (data.shop) setShop(data.shop);
        setLastRefreshed(new Date());
        setLoading(false);
        return;
      }

      // Fallback to localStorage if DB is offline or ticket hasn't synced yet
      const localMatch = api
        .getTickets()
        .find((t) => t.code.toLowerCase() === clean.toLowerCase());
      if (localMatch) {
        setTicket(mapLocalTicketToPublic(localMatch));
        const info = api.getShopInfo();
        if (info?.name) setShop(info);
        setLastRefreshed(new Date());
        setLoading(false);
        return;
      }

      setTicket(null);
      setError(data?.message || `Aucun dossier trouvé pour « ${clean} ».`);
    } catch {
      const localMatch = api
        .getTickets()
        .find((t) => t.code.toLowerCase() === clean.toLowerCase());
      if (localMatch) {
        setTicket(mapLocalTicketToPublic(localMatch));
        setLastRefreshed(new Date());
      } else {
        setTicket(null);
        setError('Impossible de récupérer le dossier pour le moment.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTracking(activeCode);
    const interval = setInterval(() => {
      if (activeCode.trim()) fetchTracking(activeCode);
    }, 15000);
    return () => clearInterval(interval);
  }, [activeCode, fetchTracking]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const nextCode = searchInput.trim();
    if (!nextCode) return;
    setActiveCode(nextCode);
    const url = new URL(window.location.href);
    url.searchParams.set('track', nextCode);
    window.history.replaceState({}, '', url.toString());
  };

  const currentStepIndex = (() => {
    if (!ticket) return 0;
    if (ticket.status === 'closed') return 6;
    const idx = STEPS.findIndex((s) => s.key === ticket.status);
    return idx >= 0 ? idx : 0;
  })();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-900">
      {/* Top Shop Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {shop?.logoUrl ? (
              <img
                src={shop.logoUrl}
                alt={shop.name}
                className="w-10 h-10 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Wrench className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-bold text-sm sm:text-base text-slate-900 truncate">
                {shop?.name || 'Suivi Réparation Atelier'}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                {shop?.phone && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3" />
                    {shop.phone}
                  </span>
                )}
                {(shop?.address || shop?.city) && (
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {[shop.address, shop.postalCode, shop.city].filter(Boolean).join(' ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitTracking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Espace Atelier</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-6 space-y-5">
        {/* Search Bar */}
        <form
          onSubmit={handleSubmitSearch}
          className="bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Référence dossier (ex : SAV-20261128-001)"
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-600 outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shrink-0"
          >
            Consulter
          </button>
        </form>

        {/* Loading / Error */}
        {loading && !ticket ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2 shadow-2xs">
            <RefreshCw className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              Chargement du suivi pour {activeCode}...
            </p>
          </div>
        ) : error && !ticket ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3 shadow-2xs">
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-slate-900">{error}</div>
            <p className="text-xs text-slate-500">
              Vérifiez le numéro de ticket inscrit sur votre reçu de prise en charge.
            </p>
          </div>
        ) : ticket ? (
          <div className="space-y-5">
            {/* Main Status Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                      {ticket.code}
                    </span>
                    <span className="text-xs text-slate-500">
                      Déposé le {new Date(ticket.createdAt).toLocaleDateString('fr-FR')}
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-2 flex items-center gap-2">
                    <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
                    <span>
                      {ticket.device.brand} {ticket.device.model}
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {ticket.device.category} · Client : {ticket.clientDisplay}
                  </p>
                </div>

                <div className="flex flex-col sm:items-end gap-2">
                  <span
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
                      STATUS_BADGE[ticket.status]?.badgeClass || STATUS_BADGE.received.badgeClass
                    }`}
                  >
                    {STATUS_BADGE[ticket.status]?.label || ticket.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchTracking(activeCode)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-600"
                  >
                    <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                    <span>
                      Actualisé à {lastRefreshed.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                </div>
              </div>

              {/* 6-Step Progress */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                {STEPS.map((step, idx) => {
                  const isDone = currentStepIndex >= idx;
                  const isCurrent =
                    ticket.status === 'closed' ? idx === 5 : currentStepIndex === idx;
                  return (
                    <div key={step.key} className="space-y-1.5">
                      <div
                        className={`h-2.5 rounded-full transition-colors ${
                          isDone ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                      />
                      <div
                        className={`text-[11px] font-bold truncate ${
                          isCurrent
                            ? 'text-emerald-700'
                            : isDone
                              ? 'text-slate-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {step.label}
                      </div>
                      <div className="hidden sm:block text-[10px] text-slate-400 truncate">
                        {step.desc}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Ready Pickup Callout */}
              {ticket.status === 'ready' && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Votre appareil est prêt !</div>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Vous pouvez passer au comptoir avec ce numéro de dossier ou votre reçu pour le récupérer.
                      {shop?.openingHours ? ` Horaires : ${shop.openingHours}.` : ''}
                    </p>
                  </div>
                </div>
              )}

              {ticket.status === 'closed' && (
                <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 text-xs flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-slate-600 shrink-0" />
                  <span>Dossier clôturé : appareil restitué au client.</span>
                </div>
              )}

              {/* Reported issue & Devis & Financials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Panne déclarée
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">
                    {ticket.reportedProblem || 'Diagnostic initial en atelier'}
                  </p>
                  {ticket.devisStatus && (
                    <div className="pt-1.5 flex items-center gap-1.5 text-xs font-semibold">
                      <FileText className="w-3.5 h-3.5 text-blue-600" />
                      <span>
                        Devis :{' '}
                        {ticket.devisStatus === 'approved'
                          ? 'Signé et accepté'
                          : ticket.devisStatus === 'rejected'
                            ? 'Refusé'
                            : 'En attente de signature'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 font-mono text-xs">
                  <div className="font-sans text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Situation financière
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total estimé / facturé TTC :</span>
                    <span className="font-semibold text-slate-900">{ticket.totalTTC.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Acompte versé :</span>
                    <span>{ticket.depositPaid.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                    <span>Reste à régler :</span>
                    <span>{ticket.balanceDue.toFixed(2)} € TTC</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Public Diagnostic Notes */}
            {ticket.publicNotes.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-blue-600" />
                  <span>Notes & Avancement Technicien</span>
                </h3>
                <div className="space-y-2">
                  {ticket.publicNotes.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 rounded-xl bg-blue-50/50 border border-blue-100 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span className="font-semibold text-slate-700">{n.author}</span>
                        <span>
                          {new Date(n.timestamp).toLocaleDateString('fr-FR')} à{' '}
                          {new Date(n.timestamp).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-slate-800 whitespace-pre-wrap">{n.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Timeline History */}
            {ticket.history.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Historique du dossier</span>
                </h3>
                <div className="space-y-2.5">
                  {[...ticket.history].reverse().map((h, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 text-xs pb-2 border-b border-slate-100 last:border-none last:pb-0"
                    >
                      <div className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-900">{h.action}</div>
                        {h.details && <div className="text-slate-600 text-[11px]">{h.details}</div>}
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {new Date(h.timestamp).toLocaleDateString('fr-FR')} ·{' '}
                          {new Date(h.timestamp).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
};
