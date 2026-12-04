/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  FileSignature,
  FileText,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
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
  totalHT?: number;
  totalTVA?: number;
  totalTTC: number;
  depositPaid: number;
  balanceDue: number;
  allocatedParts?: Array<{
    partName: string;
    quantity: number;
    unitPriceHT: number;
    tvaRate: number;
    totalHT: number;
  }>;
  laborItems?: Array<{
    description: string;
    rateHT: number;
    tvaRate: number;
    totalHT: number;
  }>;
  devisStatus: string | null;
  devis?: {
    devisNumber: string;
    issuedAt: string;
    validUntil?: string;
    status: string;
    signedAt?: string | null;
    clientSignatureSvg?: string | null;
  } | null;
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
    totalHT: Number(t.totalHT ?? 0),
    totalTVA: Number(t.totalTVA ?? 0),
    totalTTC: Number(t.totalTTC ?? 0),
    depositPaid: Number(t.depositPaid ?? 0),
    balanceDue: Number(t.balanceDue ?? 0),
    allocatedParts: (t.allocatedParts || []).map((p) => ({
      partName: p.partName,
      quantity: Number(p.quantity || 1),
      unitPriceHT: Number(p.unitPriceHT || 0),
      tvaRate: Number(p.tvaRate ?? 20),
      totalHT: Number(p.totalHT || 0),
    })),
    laborItems: (t.laborItems || []).map((l) => ({
      description: l.description,
      rateHT: Number(l.rateHT || 0),
      tvaRate: Number(l.tvaRate ?? 20),
      totalHT: Number(l.totalHT || 0),
    })),
    devisStatus: t.devis?.status || null,
    devis: t.devis
      ? {
          devisNumber: t.devis.devisNumber,
          issuedAt: t.devis.issuedAt,
          validUntil: t.devis.validUntil,
          status: t.devis.status,
          signedAt: t.devis.signedAt || null,
          clientSignatureSvg: t.devis.clientSignatureSvg || null,
        }
      : null,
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

  // Mobile / QR Code Devis Signature State
  const signCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [isSigningDevis, setIsSigningDevis] = useState(false);
  const [signDevisError, setSignDevisError] = useState<string | null>(null);
  const [signDevisSuccess, setSignDevisSuccess] = useState(false);
  const isSignDevisMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('sign') === 'devis';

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

  const getCanvasPoint = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handleSignStart = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e, canvas);
    setIsDrawing(true);
    setHasDrawn(true);
    setSignDevisError(null);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleSignMove = (
    e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>
  ) => {
    if (!isDrawing) return;
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e, canvas);
    ctx.lineTo(x, y);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const handleSignEnd = () => {
    setIsDrawing(false);
  };

  const handleClearPublicSignature = () => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSubmitPublicDevisSignature = async () => {
    if (!ticket) return;
    const canvas = signCanvasRef.current;
    if (!canvas || !hasDrawn) {
      setSignDevisError('Veuillez tracer votre signature dans le cadre ci-dessus.');
      return;
    }

    const signatureData = canvas.toDataURL('image/png');
    setIsSigningDevis(true);
    setSignDevisError(null);

    let signedRemotely = false;
    try {
      const resp = await fetch(`/api/v1/public/track/${encodeURIComponent(ticket.code)}/sign-devis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signatureSvg: signatureData }),
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.success) {
        signedRemotely = true;
      } else if (resp.status !== 503 && data?.message) {
        setSignDevisError(data.message);
        setIsSigningDevis(false);
        return;
      }
    } catch {
      // Fall back to localStorage below if offline
    }

    // Also sync local storage if running on same device
    let signedLocally = false;
    const localMatch = api
      .getTickets()
      .find((t) => t.code.toLowerCase() === ticket.code.toLowerCase());
    if (localMatch) {
      if (!localMatch.devis) {
        api.generateDevis(localMatch.id);
      }
      api.signDevis(localMatch.id, signatureData);
      signedLocally = true;
    }

    if (!signedRemotely && !signedLocally) {
      setSignDevisError('Impossible d’enregistrer la signature pour le moment.');
      setIsSigningDevis(false);
      return;
    }

    setSignDevisSuccess(true);
    setIsSigningDevis(false);
    await fetchTracking(ticket.code);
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

            {/* Devis & Signature Électronique (QR Code / Mobile) */}
            {(ticket.devis || isSignDevisMode) && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <FileSignature className="w-4 h-4 text-blue-600" />
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider">
                      Devis de Réparation
                    </h3>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                    {ticket.devis?.devisNumber || `DEV-${ticket.code.replace('SAV-', '')}`}
                  </span>
                </div>

                {/* Devis lines table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-semibold">
                      <tr>
                        <th className="px-3 py-2">Prestation / Pièce</th>
                        <th className="px-3 py-2 text-right">Qté</th>
                        <th className="px-3 py-2 text-right">Total HT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      <tr>
                        <td className="px-3 py-2 font-sans text-slate-900">
                          Prise en charge atelier & diagnostic technique
                        </td>
                        <td className="px-3 py-2 text-right">1</td>
                        <td className="px-3 py-2 text-right">{(ticket.intakeFee / 1.2).toFixed(2)} €</td>
                      </tr>
                      {(ticket.allocatedParts || []).map((part, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-sans text-slate-900">{part.partName}</td>
                          <td className="px-3 py-2 text-right">{part.quantity}</td>
                          <td className="px-3 py-2 text-right">{part.totalHT.toFixed(2)} €</td>
                        </tr>
                      ))}
                      {(ticket.laborItems || []).map((labor, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-sans text-slate-900">{labor.description}</td>
                          <td className="px-3 py-2 text-right">1</td>
                          <td className="px-3 py-2 text-right">{labor.totalHT.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end">
                  <div className="w-full sm:w-64 space-y-1 font-mono text-xs tabular-nums bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="flex justify-between text-slate-600">
                      <span>Sous-total HT :</span>
                      <span>{(ticket.totalHT ?? ticket.totalTTC / 1.2).toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>TVA :</span>
                      <span>{(ticket.totalTVA ?? ticket.totalTTC - ticket.totalTTC / 1.2).toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                      <span>Total TTC :</span>
                      <span>{ticket.totalTTC.toFixed(2)} €</span>
                    </div>
                  </div>
                </div>

                {ticket.devis?.status === 'approved' || ticket.devisStatus === 'approved' || signDevisSuccess ? (
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Devis validé et signé électroniquement</span>
                      </div>
                      {ticket.devis?.signedAt && (
                        <div className="text-[11px] text-emerald-700 font-mono">
                          Horodatage : {new Date(ticket.devis.signedAt).toLocaleString('fr-FR')}
                        </div>
                      )}
                    </div>
                    {ticket.devis?.clientSignatureSvg && (
                      <img
                        src={ticket.devis.clientSignatureSvg}
                        alt="Signature client"
                        className="h-12 border border-emerald-300 rounded bg-white p-1"
                      />
                    )}
                  </div>
                ) : ticket.status !== 'closed' ? (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="text-xs font-bold text-slate-900">
                      Bon pour accord — Signer électroniquement ci-dessous :
                    </div>
                    {signDevisError && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <span>{signDevisError}</span>
                      </div>
                    )}
                    <div className="border-2 border-dashed border-slate-300 rounded-xl p-2 bg-slate-50 flex flex-col items-center">
                      <canvas
                        ref={signCanvasRef}
                        width={520}
                        height={140}
                        onMouseDown={handleSignStart}
                        onMouseMove={handleSignMove}
                        onMouseUp={handleSignEnd}
                        onMouseLeave={handleSignEnd}
                        onTouchStart={handleSignStart}
                        onTouchMove={handleSignMove}
                        onTouchEnd={handleSignEnd}
                        className="bg-white rounded-lg border border-slate-200 cursor-crosshair touch-none w-full max-w-lg h-32"
                      />
                      <span className="text-[11px] text-slate-400 mt-1.5">
                        Signez avec votre doigt ou la souris
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleClearPublicSignature}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Effacer</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSigningDevis}
                        onClick={handleSubmitPublicDevisSignature}
                        className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg shadow-2xs"
                      >
                        <Check className="w-4 h-4" />
                        <span>{isSigningDevis ? 'Enregistrement...' : 'Signer & Accepter le Devis'}</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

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
