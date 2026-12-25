/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { InventoryItem, SAVTicket, TicketStatus } from '@/src/types';
import { api } from '@/src/services/api';
import {
  X,
  Printer,
  FileText,
  CheckCircle2,
  Package,
  Wrench,
  Clock,
  Send,
  Lock,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  Search,
  Tablet,
  Truck,
  ExternalLink,
  Copy,
  Check,
  Tag,
  Percent,
  Ticket,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { QrCodeSvg } from '@/src/components/common/QrCodeSvg';
import { PatternPreviewSvg } from '@/src/components/common/PatternPreviewSvg';

interface TicketDetailModalProps {
  ticket: SAVTicket;
  onClose: () => void;
  onUpdate: (updatedTicket: SAVTicket) => void;
  onOpenReceipt: () => void;
  onOpenDevis: () => void;
  onOpenTiime?: () => void;
}

const STATUS_ORDER: TicketStatus[] = [
  'received',
  'diagnosing',
  'to_order',
  'waiting_parts',
  'repaired',
  'ready',
  'closed',
];

const STATUS_LABELS: Record<TicketStatus, { label: string; desc: string }> = {
  received: { label: 'Reçu au comptoir', desc: 'Prise en charge validée' },
  diagnosing: { label: 'En diagnostic', desc: 'Intervention sur banc technique' },
  to_order: { label: 'À commander', desc: 'Pièce à commander au fournisseur' },
  waiting_parts: { label: 'Attente pièces', desc: 'Commande fournisseur en cours' },
  repaired: { label: 'Réparé / Testé', desc: 'Contrôles qualité OK' },
  ready: { label: 'Prêt pour retrait', desc: 'Client notifié par SMS' },
  closed: { label: 'Clôturé & Facturé', desc: 'Appareil restitué et payé' },
};

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  ticket,
  onClose,
  onUpdate,
  onOpenReceipt,
  onOpenDevis,
  onOpenTiime,
}) => {
  const [trackingLinkCopied, setTrackingLinkCopied] = useState(false);
  const trackingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?track=${encodeURIComponent(ticket.code)}`
      : `/?track=${encodeURIComponent(ticket.code)}`;
  const inventory = api.getInventory().filter((i) => i.stockType === 'atelier');

  // Diagnostic Note form
  const [newNote, setNewNote] = useState('');
  const [isInternalOnly, setIsInternalOnly] = useState(false);
  const [sentToTablet, setSentToTablet] = useState(false);

  // Part Allocation form — smart filtering by deposited device
  const [partSearchQuery, setPartSearchQuery] = useState('');
  const [onlyCompatibleParts, setOnlyCompatibleParts] = useState(true);

  const normalizeText = (val?: string) =>
    String(val || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const buildModelAliases = (device: SAVTicket['device']): string[] => {
    const rawModel = normalizeText(device.model);
    if (!rawModel) return [];
    const baseModel = rawModel.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const cleaned = baseModel
      .replace(/\b(disc|digital|edition|standard|1to|2to|512go|256go|128go|64go|5g|4g|wifi)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const aliases = new Set<string>([rawModel, baseModel, cleaned].filter((s) => s.length >= 2));

    // Common hardware model aliases
    if (rawModel.includes('playstation 5') || rawModel.includes('ps5')) {
      aliases.add('playstation 5');
      aliases.add('ps5');
    }
    if (rawModel.includes('playstation 4') || rawModel.includes('ps4')) {
      aliases.add('playstation 4');
      aliases.add('ps4');
    }
    if (rawModel.includes('switch')) {
      aliases.add('switch');
      if (rawModel.includes('oled')) aliases.add('switch oled');
      if (rawModel.includes('lite')) aliases.add('switch lite');
    }
    if (rawModel.includes('xbox series')) {
      aliases.add('xbox series');
    }
    if (rawModel.includes('macbook')) {
      aliases.add('macbook');
      if (rawModel.includes('pro')) aliases.add('macbook pro');
      if (rawModel.includes('air')) aliases.add('macbook air');
    }
    if (rawModel.includes('ipad')) {
      aliases.add('ipad');
    }

    return Array.from(aliases);
  };

  const getCompatibilityScore = (item: InventoryItem): { score: number; reason?: string } => {
    const devBrand = normalizeText(ticket.device.brand);
    const devCategory = normalizeText(ticket.device.category);
    const modelAliases = buildModelAliases(ticket.device);

    const itemName = normalizeText(item.name);
    const itemCategory = normalizeText(item.category);
    const itemBrand = normalizeText(item.brand || item.subCategory);
    const itemModel = normalizeText(item.model);
    const itemCompatList = (item.compatibility || []).map((c) => normalizeText(c)).filter(Boolean);
    const itemCompatJoined = itemCompatList.join(' ');

    if (!devBrand && modelAliases.length === 0 && !devCategory) {
      return { score: 10, reason: 'Stock atelier' };
    }

    const isUniversal =
      itemCompatList.some((c) =>
        ['universel', 'universal', 'toutes marques', 'multimarque', 'all'].includes(c)
      ) ||
      itemBrand.includes('universel') ||
      itemCategory.includes('universel') ||
      itemCategory.includes('consommable') ||
      itemName.includes('universel');

    // Explicit brand mismatch check (e.g. Apple part for Sony console)
    if (!isUniversal && itemBrand && devBrand && itemBrand !== devBrand && !itemBrand.includes(devBrand) && !devBrand.includes(itemBrand)) {
      if (!itemCompatJoined.includes(devBrand) && !modelAliases.some((a) => itemCompatJoined.includes(a))) {
        return { score: 0 };
      }
    }

    // 1. Exact/strong model match on item.model, item.compatibility, or item.name
    for (const alias of modelAliases) {
      if (
        (itemModel && (itemModel === alias || itemModel.includes(alias) || alias.includes(itemModel))) ||
        itemCompatList.some((c) => c === alias || c.includes(alias) || alias.includes(c)) ||
        itemName.includes(alias)
      ) {
        return { score: 100, reason: `Modèle compatible (${ticket.device.model})` };
      }
    }

    // If item declares a specific different model of the same brand and did not match above, exclude it
    if (!isUniversal && itemModel && modelAliases.length > 0) {
      return { score: 0 };
    }

    // 2. Brand match (generic part for that brand, e.g. Apple / Sony / Nintendo)
    if (
      devBrand &&
      (itemBrand === devBrand ||
        itemBrand.includes(devBrand) ||
        itemName.includes(devBrand) ||
        itemCompatJoined.includes(devBrand))
    ) {
      return { score: 50, reason: `Marque ${ticket.device.brand}` };
    }

    // 3. Device category match (e.g. Console / Smartphone / Téléphone)
    const devCategoryAliases = [
      devCategory,
      ...(devCategory.includes('smartphone') ? ['telephone', 'mobile'] : []),
      ...(devCategory.includes('telephone') ? ['smartphone', 'mobile'] : []),
      ...(devCategory.includes('pc') ? ['ordinateur', 'laptop'] : []),
    ].filter(Boolean);

    if (
      devCategoryAliases.some(
        (cat) => itemCategory.includes(cat) || itemName.includes(cat) || itemCompatJoined.includes(cat)
      )
    ) {
      return { score: 25, reason: `Catégorie ${ticket.device.category}` };
    }

    // 4. Universal consumables / parts
    if (isUniversal) {
      return { score: 15, reason: 'Pièce / Consommable universel' };
    }

    return { score: 0 };
  };

  const compatibleParts = useMemo(() => {
    return inventory
      .map((item) => ({ item, ...getCompatibilityScore(item) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if ((b.item.quantity > 0 ? 1 : 0) !== (a.item.quantity > 0 ? 1 : 0)) {
          return (b.item.quantity > 0 ? 1 : 0) - (a.item.quantity > 0 ? 1 : 0);
        }
        return a.item.name.localeCompare(b.item.name);
      });
  }, [inventory, ticket.device]);

  const compatibleScoreById = useMemo(() => {
    const map = new Map<string, { score: number; reason?: string }>();
    for (const entry of compatibleParts) {
      map.set(entry.item.id, { score: entry.score, reason: entry.reason });
    }
    return map;
  }, [compatibleParts]);

  const basePartsPool = onlyCompatibleParts
    ? compatibleParts.map((x) => x.item)
    : [...inventory].sort((a, b) => {
        const sa = compatibleScoreById.get(a.id)?.score || 0;
        const sb = compatibleScoreById.get(b.id)?.score || 0;
        if (sb !== sa) return sb - sa;
        return a.name.localeCompare(b.name);
      });

  const filteredParts = basePartsPool.filter((item) => {
    if (!partSearchQuery.trim()) return true;
    const q = partSearchQuery.toLowerCase();
    const matchName = item.name.toLowerCase().includes(q);
    const matchSku = item.sku.toLowerCase().includes(q);
    const matchCategory = item.category.toLowerCase().includes(q);
    const matchBrand = (item.brand || item.subCategory || '').toLowerCase().includes(q);
    const matchModel = (item.model || '').toLowerCase().includes(q);
    const matchLocation = item.locationShelf?.toLowerCase().includes(q) || false;
    const matchCompat = item.compatibility?.some((c) => c.toLowerCase().includes(q)) || false;
    return matchName || matchSku || matchCategory || matchBrand || matchModel || matchLocation || matchCompat;
  });

  const [selectedPartId, setSelectedPartId] = useState(() => filteredParts[0]?.id || '');
  const [partQuantity, setPartQuantity] = useState(1);

  useEffect(() => {
    if (filteredParts.length === 0) {
      if (selectedPartId !== '') setSelectedPartId('');
    } else if (!filteredParts.some((p) => p.id === selectedPartId)) {
      setSelectedPartId(filteredParts[0].id);
    }
  }, [filteredParts, selectedPartId]);

  // Labor form
  const [laborDesc, setLaborDesc] = useState('');
  const [laborMinutes, setLaborMinutes] = useState(45);
  const [laborRateHT, setLaborRateHT] = useState(45);
  const [showLaborForm, setShowLaborForm] = useState(false);

  // Avoirs, Bons d'achat & Codes de réduction (focused financial card)
  const [showAdjustmentsPanel, setShowAdjustmentsPanel] = useState(false);
  const [adjustmentTab, setAdjustmentTab] = useState<'avoir' | 'bon_achat' | 'code_reduction'>('avoir');
  const [selectedCreditNoteId, setSelectedCreditNoteId] = useState('');
  const [creditNoteCodeInput, setCreditNoteCodeInput] = useState('');
  const [creditNoteAmountInput, setCreditNoteAmountInput] = useState('');
  const [selectedVoucherId, setSelectedVoucherId] = useState('');
  const [voucherCodeInput, setVoucherCodeInput] = useState('');
  const [voucherAmountInput, setVoucherAmountInput] = useState('');
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoMode, setPromoMode] = useState<'percent' | 'amount'>('percent');
  const [promoValueInput, setPromoValueInput] = useState('10');
  const [adjustmentFeedback, setAdjustmentFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const availableCreditNotes = api
    .getCreditNotes()
    .filter((cn) => cn.status === 'active' && cn.remainingAmountTTC > 0)
    .sort((a, b) => {
      const aMatch = a.clientId === ticket.clientId ? 1 : 0;
      const bMatch = b.clientId === ticket.clientId ? 1 : 0;
      return bMatch - aMatch;
    });

  const todayIsoDate = new Date().toISOString().slice(0, 10);
  const availableVouchers = api
    .getVouchers()
    .filter(
      (v) =>
        v.status === 'valid' &&
        v.remainingAmount > 0 &&
        (!v.expiresAt || v.expiresAt.slice(0, 10) >= todayIsoDate)
    );

  const handleApplyCreditNote = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustmentFeedback(null);
    try {
      const parsedAmount = creditNoteAmountInput ? parseFloat(creditNoteAmountInput) : undefined;
      const updated = api.applyTicketAdjustment(ticket.id, {
        type: 'avoir',
        referenceId: selectedCreditNoteId || undefined,
        code: creditNoteCodeInput.trim() || undefined,
        discountValue: parsedAmount,
      });
      setSelectedCreditNoteId('');
      setCreditNoteCodeInput('');
      setCreditNoteAmountInput('');
      setAdjustmentFeedback({ type: 'success', text: 'Avoir appliqué au décompte.' });
      onUpdate(updated);
    } catch (err: any) {
      setAdjustmentFeedback({ type: 'error', text: err.message || "Impossible d'appliquer cet avoir." });
    }
  };

  const handleApplyVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustmentFeedback(null);
    try {
      const parsedAmount = voucherAmountInput ? parseFloat(voucherAmountInput) : undefined;
      const updated = api.applyTicketAdjustment(ticket.id, {
        type: 'bon_achat',
        referenceId: selectedVoucherId || undefined,
        code: voucherCodeInput.trim() || undefined,
        discountValue: parsedAmount,
      });
      setSelectedVoucherId('');
      setVoucherCodeInput('');
      setVoucherAmountInput('');
      setAdjustmentFeedback({ type: 'success', text: "Bon d'achat appliqué au décompte." });
      onUpdate(updated);
    } catch (err: any) {
      setAdjustmentFeedback({ type: 'error', text: err.message || "Impossible d'appliquer ce bon d'achat." });
    }
  };

  const handleApplyPromoCode = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustmentFeedback(null);
    try {
      const parsedValue = promoValueInput ? parseFloat(promoValueInput) : undefined;
      const updated = api.applyTicketAdjustment(ticket.id, {
        type: 'code_reduction',
        code: promoCodeInput.trim() || undefined,
        discountMode: promoMode,
        discountValue: parsedValue,
      });
      setPromoCodeInput('');
      setAdjustmentFeedback({ type: 'success', text: 'Code de réduction appliqué.' });
      onUpdate(updated);
    } catch (err: any) {
      setAdjustmentFeedback({ type: 'error', text: err.message || 'Code de réduction invalide.' });
    }
  };

  const handleApplyPresetPromo = (code: string, mode: 'percent' | 'amount', value: number) => {
    setAdjustmentFeedback(null);
    try {
      const updated = api.applyTicketAdjustment(ticket.id, {
        type: 'code_reduction',
        code,
        discountMode: mode,
        discountValue: value,
      });
      setAdjustmentFeedback({ type: 'success', text: `Code ${code} appliqué.` });
      onUpdate(updated);
    } catch (err: any) {
      setAdjustmentFeedback({ type: 'error', text: err.message || 'Erreur application remise.' });
    }
  };

  const handleRemoveAdjustment = (adjustmentId: string) => {
    setAdjustmentFeedback(null);
    try {
      const updated = api.removeTicketAdjustment(ticket.id, adjustmentId);
      setAdjustmentFeedback({ type: 'success', text: 'Avantage retiré et solde recalculé.' });
      onUpdate(updated);
    } catch (err: any) {
      setAdjustmentFeedback({ type: 'error', text: err.message || 'Suppression impossible.' });
    }
  };

  const isTicketClosed = ticket.status === 'closed';
  const [showCloseConfirmModal, setShowCloseConfirmModal] = useState(false);
  const [closeActionError, setCloseActionError] = useState<string | null>(null);
  const [partActionFeedback, setPartActionFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const varianceSummary = api.getTicketPartsVarianceAndMargin(ticket.id);

  const handleReturnPartToStock = (partId: string, partName: string, currentQty: number) => {
    if (isTicketClosed) return;
    setPartActionFeedback(null);
    try {
      const updated = api.returnAllocatedPartToStock(
        ticket.id,
        partId,
        1,
        currentQty === 1 ? 'Pièce non utilisée' : 'Ajustement atelier'
      );
      setPartActionFeedback({
        type: 'success',
        text: `1x ${partName} retourné en stock et déduit du ticket.`,
      });
      onUpdate(updated);
    } catch (err: any) {
      setPartActionFeedback({
        type: 'error',
        text: err.message || 'Impossible de retourner cette pièce en stock.',
      });
    }
  };

  const handleSnapshotDevis = () => {
    setPartActionFeedback(null);
    try {
      const updated = api.snapshotTicketDevisParts(ticket.id);
      setPartActionFeedback({
        type: 'success',
        text: 'Référence des pièces du devis enregistrée.',
      });
      onUpdate(updated);
    } catch (err: any) {
      setPartActionFeedback({
        type: 'error',
        text: err.message || 'Impossible de figer le devis.',
      });
    }
  };

  const handleStatusChange = (newStatus: TicketStatus) => {
    if (isTicketClosed) return;
    if (newStatus === 'closed') {
      setCloseActionError(null);
      setShowCloseConfirmModal(true);
      return;
    }
    try {
      const updated = api.updateTicketStatus(
        ticket.id,
        newStatus,
        `Passage d'état vers ${STATUS_LABELS[newStatus].label}`
      );
      onUpdate(updated);
    } catch (err: any) {
      setCloseActionError(err.message || 'Modification impossible.');
    }
  };

  const handleConfirmCloseTicket = () => {
    try {
      const updated = api.updateTicketStatus(
        ticket.id,
        'closed',
        'Clôture définitive du dossier — Code de déverrouillage effacé (RGPD).'
      );
      setShowCloseConfirmModal(false);
      setCloseActionError(null);
      onUpdate(updated);
    } catch (err: any) {
      setCloseActionError(err.message || 'Impossible de clôturer ce ticket.');
    }
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTicketClosed || !newNote.trim()) return;

    const noteText = isInternalOnly ? `[NOTE TECHNIQUE INTERNE] ${newNote.trim()}` : newNote.trim();
    const updated = api.updateTicketStatus(ticket.id, ticket.status, noteText);
    setNewNote('');
    onUpdate(updated);
  };

  const handleAllocatePart = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTicketClosed || !selectedPartId) return;
    try {
      const updated = api.allocatePartToTicket(ticket.id, selectedPartId, partQuantity);
      onUpdate(updated);
    } catch (err: any) {
      setCloseActionError(err.message || "Erreur lors de l'allocation de pièce");
    }
  };

  const handleAddLabor = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTicketClosed || !laborDesc.trim()) return;
    const updated = api.addLaborToTicket(ticket.id, laborDesc.trim(), laborMinutes, laborRateHT);
    setShowLaborForm(false);
    setLaborDesc('');
    onUpdate(updated);
  };

  const selectedPart = inventory.find((i) => i.id === selectedPartId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-hidden">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-hidden flex flex-col">
        {/* Top Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-start justify-between gap-2 min-w-0 lg:flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                {ticket.code}
              </h2>
              {ticket.urgency !== 'standard' && (
                <span className="text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800 whitespace-nowrap">
                  URGENCE {ticket.urgency.toUpperCase()}
                </span>
              )}
              {ticket.originInterventionNumber && (
                <span className="text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded bg-slate-50 text-slate-900 border border-slate-200 inline-flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                  <span>Issu de l'Intervention {ticket.originInterventionNumber}</span>
                </span>
              )}

              <button
                type="button"
                disabled={isTicketClosed}
                onClick={() => {
                  if (isTicketClosed) return;
                  api.setActiveCustomerTicket(ticket.id);
                  setSentToTablet(true);
                  setTimeout(() => setSentToTablet(false), 3000);
                }}
                className={`hidden sm:inline-flex lg:ml-2 items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg shadow-2xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                  sentToTablet
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-900 bg-slate-50 border border-slate-200 hover:bg-slate-100'
                }`}
                title={
                  isTicketClosed
                    ? 'Dossier clôturé et verrouillé'
                    : 'Envoyer ce devis sur la tablette/deuxième écran face au client pour signature'
                }
              >
                <Tablet className="w-3.5 h-3.5 shrink-0" />
                <span>{sentToTablet ? '✓ Transmis sur Écran Client' : 'Écran Client'}</span>
              </button>
            </div>

            {/* Close button pinned top-right on mobile/tablet */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le ticket"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={isTicketClosed}
              onClick={() => {
                if (isTicketClosed) return;
                api.setActiveCustomerTicket(ticket.id);
                setSentToTablet(true);
                setTimeout(() => setSentToTablet(false), 3000);
              }}
              className={`sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg shadow-2xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                sentToTablet
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-900 bg-white border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Tablet className="w-3.5 h-3.5 shrink-0" />
              <span>{sentToTablet ? '✓ Transmis' : 'Écran Client'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenReceipt}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-2xs transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span>Reçu & Étiquettes</span>
            </button>

            <button
              type="button"
              onClick={onOpenDevis}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shadow-2xs transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <span>Devis & Signature</span>
            </button>

            <button
              type="button"
              onClick={onOpenTiime}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              title="Créer ou consulter la facture normale dans la rubrique Factures"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <span>
                {(() => {
                  const inv = api.getTicketInvoice(ticket);
                  const num = inv?.invoiceNumber || ticket.invoiceNumber;
                  return num ? `Facture ${num}` : 'Créer Facture';
                })()}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le ticket"
              className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors ml-2 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Workflow Ribbon */}
        <div className="px-3 sm:px-6 py-2 sm:py-2.5 bg-slate-100 border-b border-slate-200 overflow-x-auto shrink-0">
          <div className="flex items-center gap-1 min-w-max">
            {STATUS_ORDER.map((st, idx) => {
              const isCurrent = ticket.status === st;
              const isPast = STATUS_ORDER.indexOf(ticket.status) > idx;

              return (
                <React.Fragment key={st}>
                  <button
                    type="button"
                    disabled={isTicketClosed}
                    onClick={() => handleStatusChange(st)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                      isCurrent
                        ? 'bg-slate-900 text-white shadow-xs'
                        : isTicketClosed
                        ? 'text-slate-400 opacity-60 cursor-not-allowed'
                        : isPast
                        ? 'bg-slate-200/80 text-slate-800 hover:bg-slate-300'
                        : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/50'
                    }`}
                  >
                    {st === 'closed' && isTicketClosed ? (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      isPast && <CheckCircle2 className="w-3.5 h-3.5 text-slate-700" />
                    )}
                    <span>{STATUS_LABELS[st].label}</span>
                  </button>
                  {idx < STATUS_ORDER.length - 1 && (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
            {isTicketClosed && (
              <span className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-200 text-slate-700 text-[11px] font-semibold border border-slate-300">
                <Lock className="w-3 h-3 text-slate-600" />
                Verrouillé · Code effacé
              </span>
            )}
          </div>
        </div>

        {/* Modal Main Content - 2 Columns */}
        <div className="p-4 sm:p-6 flex-1 min-h-0 overflow-y-auto overflow-x-hidden grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          {/* Left Column (7 cols): Diagnostics, Parts Allocation, Labor */}
          <div className="lg:col-span-7 space-y-6">
            {/* Device & Issue Summary Card */}
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">


              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <span className="text-slate-500 block text-[11px]">Appareil & Client :</span>
                  <div className="text-sm font-bold text-slate-900">
                    {ticket.device.brand} {ticket.device.model}
                    {ticket.device.category && (
                      <span className="text-xs font-normal text-slate-500 ml-1.5 capitalize">
                        ({ticket.device.category})
                      </span>
                    )}
                  </div>
                  <div className="text-slate-700">
                    {ticket.client.civility} {ticket.client.firstName} {ticket.client.lastName} · {ticket.client.phone}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Déposé le {new Date(ticket.createdAt).toLocaleDateString('fr-FR')}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 block text-[11px]">Symptômes / Problème signalé :</span>
                  <div className="text-xs font-medium text-slate-900 bg-white p-2.5 rounded border border-slate-200 italic leading-relaxed">
                    "{ticket.reportedProblem}"
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-200">
                <div>
                  <span className="text-slate-500 block text-[11px]">N° Série / IMEI :</span>
                  <span className="font-mono text-slate-800 font-medium">{ticket.device.serialNumber || 'Non renseigné'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Code PIN / Schéma :</span>
                  {isTicketClosed && !ticket.device.passcode && !ticket.device.unlockPatternSvg ? (
                    <span className="inline-flex items-center gap-1 font-mono text-slate-900 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded text-[11px] mt-0.5">
                      <Lock className="w-3 h-3" />
                      Effacé (RGPD)
                    </span>
                  ) : ticket.device.unlockType === 'pattern' && (ticket.device.unlockPatternSequence?.length || ticket.device.unlockPatternSvg) ? (
                    <div className="flex items-center gap-2 mt-1">
                      <div className="w-10 h-10 rounded border border-slate-300 bg-white p-0.5 overflow-hidden shrink-0 flex items-center justify-center">
                        <PatternPreviewSvg sequence={ticket.device.unlockPatternSequence} size={36} />
                      </div>
                      <span className="font-mono text-[10px] text-slate-700">Schéma</span>
                    </div>
                  ) : (
                    <span className="font-mono text-slate-800 font-medium">{ticket.device.passcode || 'Aucun'}</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">État esthétique :</span>
                  <span className="text-slate-800 font-medium">{ticket.device.aestheticCondition}</span>
                </div>
              </div>

              {ticket.device.accessoriesLeft.length > 0 && (
                <div className="text-xs text-slate-600 pt-1 border-t border-slate-200">
                  <span className="font-medium text-slate-700">Accessoires en dépôt : </span>
                  {ticket.device.accessoriesLeft.join(', ')}
                </div>
              )}
            </div>

            {/* US-02: Allocate Spare Parts from Workshop Stock */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-slate-700" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Pièces Détachées Atelier (Stock Workshop)
                  </h3>
                </div>
                <span className="text-xs text-slate-500">Déduction automatique de stock</span>
              </div>

              {/* Allocate Part Form with Real-time Search */}
              {!isTicketClosed && (
              <form onSubmit={handleAllocatePart} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                {/* Search Bar */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder={`Chercher une pièce pour ${ticket.device.brand} ${ticket.device.model} (nom, SKU, rayon)...`}
                    value={partSearchQuery}
                    onChange={(e) => setPartSearchQuery(e.target.value)}
                    className="w-full text-xs pl-8 pr-7 py-2 rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  {partSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setPartSearchQuery('')}
                      className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Filter count & Device Compatibility Switch */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {filteredParts.length} pièce(s){' '}
                    {onlyCompatibleParts
                      ? `compatible(s) pour ${ticket.device.brand} ${ticket.device.model}`
                      : 'au total en stock atelier'}
                    {partSearchQuery ? ` pour "${partSearchQuery}"` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOnlyCompatibleParts((v) => !v)}
                    className={`px-2 py-0.5 rounded font-semibold border transition-colors ${
                      onlyCompatibleParts
                        ? 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                        : 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300'
                    }`}
                  >
                    {onlyCompatibleParts
                      ? `Filtré par appareil · Voir tout le stock (${inventory.length})`
                      : `Tout affiché · Filtrer pour ${ticket.device.brand} ${ticket.device.model} (${compatibleParts.length})`}
                  </button>
                </div>

                {/* Selection row & Qty */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <select
                      value={selectedPartId}
                      onChange={(e) => setSelectedPartId(e.target.value)}
                      className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-medium"
                    >
                      {filteredParts.length === 0 ? (
                        <option value="" disabled>
                          {onlyCompatibleParts
                            ? `Aucune pièce compatible trouvée pour ${ticket.device.brand} ${ticket.device.model}`
                            : 'Aucune pièce trouvée pour cette recherche'}
                        </option>
                      ) : (
                        filteredParts.map((item) => {
                          const matchInfo = compatibleScoreById.get(item.id);
                          return (
                            <option key={item.id} value={item.id}>
                              {matchInfo && !onlyCompatibleParts ? '★ ' : ''}
                              {item.name} — Reste: {item.quantity} | {item.sellPriceHT.toFixed(2)} € HT{' '}
                              {item.locationShelf ? `[${item.locationShelf}]` : ''}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>

                  <div className="w-20">
                    <input
                      type="number"
                      min="1"
                      max={selectedPart?.quantity || 1}
                      value={partQuantity}
                      onChange={(e) => setPartQuantity(Number(e.target.value))}
                      className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                      title="Quantité à allouer"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={!selectedPart || selectedPart.quantity === 0}
                      className="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                    >
                      + Allouer Pièce
                    </button>
                  </div>
                </div>

                {/* Selected Part Details Preview */}
                {selectedPart && (
                  <div className="flex flex-wrap items-center justify-between text-[11px] bg-white p-2 rounded border border-slate-200 text-slate-600 font-mono">
                    <span>SKU: <strong className="text-slate-900">{selectedPart.sku}</strong></span>
                    <span>Emplacement: <strong className="text-slate-900">{selectedPart.locationShelf || 'Atelier'}</strong></span>
                    <span>Stock: <strong className={selectedPart.quantity <= selectedPart.minThreshold ? 'text-slate-900' : 'text-slate-900'}>{selectedPart.quantity} restant(s)</strong></span>
                    <span>Prix: <strong className="text-slate-900">{selectedPart.sellPriceHT.toFixed(2)} € HT</strong> ({selectedPart.sellPriceTTC.toFixed(2)} € TTC)</span>
                  </div>
                )}
              </form>
              )}

              {partActionFeedback && (
                <div
                  className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                    partActionFeedback.type === 'success'
                      ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-800'
                      : 'bg-rose-50/80 border-rose-200/80 text-rose-800'
                  }`}
                >
                  <span>{partActionFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setPartActionFeedback(null)}
                    className="opacity-70 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Allocated Parts List */}
              {ticket.allocatedParts.length === 0 ? (
                <div className="text-xs text-slate-500 italic p-3 text-center border border-dashed border-slate-200 rounded-lg">
                  Aucune pièce prélevée pour ce ticket.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Pièce Atelier</th>
                        <th className="px-3 py-2 text-right">Qté</th>
                        <th className="px-3 py-2 text-right">P.U HT</th>
                        <th className="px-3 py-2 text-right">TVA</th>
                        <th className="px-3 py-2 text-right font-semibold">Total TTC</th>
                        {!isTicketClosed && <th className="px-3 py-2 text-right">Retour</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {ticket.allocatedParts.map((p) => (
                        <tr key={p.partId} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-sans font-medium text-slate-900">
                            {p.partName}
                            <span className="block text-[10px] text-slate-400 font-mono">{p.sku}</span>
                          </td>
                          <td className="px-3 py-2 text-right">{p.quantity}</td>
                          <td className="px-3 py-2 text-right">{p.unitPriceHT.toFixed(2)} €</td>
                          <td className="px-3 py-2 text-right text-slate-500">{p.tvaRate}%</td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">
                            {p.totalTTC.toFixed(2)} €
                          </td>
                          {!isTicketClosed && (
                            <td className="px-3 py-2 text-right font-sans">
                              <button
                                type="button"
                                onClick={() =>
                                  handleReturnPartToStock(p.partId, p.partName, p.quantity)
                                }
                                title="Retourner 1 unité en stock atelier"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-amber-50/70 hover:bg-amber-100/80 text-amber-800 border border-amber-200/70 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>-1 stock</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Suivi Pièces prévues (Devis) vs Réellement utilisées & Marge nette */}
              {varianceSummary && (varianceSummary.rows.length > 0 || varianceSummary.returnedTotalTTC > 0 || ticket.devis) && (
                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/90 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-slate-700" />
                      <h4 className="text-[11px] font-bold text-slate-900 uppercase tracking-wider">
                        Prévu devis vs réellement consommé &amp; marge
                      </h4>
                      {varianceSummary.isFullReturn && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-800 border border-rose-200/80">
                          Retour / avoir complet
                        </span>
                      )}
                      {!varianceSummary.isFullReturn && varianceSummary.returnedTotalTTC > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
                          Avoir / remboursement partiel
                        </span>
                      )}
                    </div>

                    {ticket.devis && !varianceSummary.hasDevisSnapshot && !isTicketClosed && (
                      <button
                        type="button"
                        onClick={handleSnapshotDevis}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-semibold bg-blue-50/70 hover:bg-blue-100/80 text-blue-800 border border-blue-200/70 cursor-pointer"
                      >
                        Figer la référence {ticket.devis.devisNumber}
                      </button>
                    )}
                  </div>

                  {/* Cost & Net Margin KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                      <div className="text-[10px] text-slate-500">Coût pièces HT</div>
                      <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {varianceSummary.partsCostHT.toFixed(2)} €
                      </div>
                      {varianceSummary.hasDevisSnapshot && varianceSummary.partsDeltaHT !== 0 && (
                        <div
                          className={`text-[10px] font-mono ${
                            varianceSummary.partsDeltaHT > 0 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          Écart devis : {varianceSummary.partsDeltaHT > 0 ? '+' : ''}
                          {varianceSummary.partsDeltaHT.toFixed(2)} € HT
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                      <div className="text-[10px] text-slate-500">CA net HT</div>
                      <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {varianceSummary.netRevenueHT.toFixed(2)} €
                      </div>
                      {varianceSummary.returnedTotalTTC > 0 && (
                        <div className="text-[10px] font-mono text-rose-700">
                          -{varianceSummary.returnedTotalTTC.toFixed(2)} € TTC avoir/remb.
                        </div>
                      )}
                    </div>

                    <div
                      className={`p-2.5 rounded-lg border ${
                        varianceSummary.netMarginHT < 0
                          ? 'bg-rose-50/60 border-rose-200/80'
                          : 'bg-emerald-50/50 border-emerald-200/70'
                      }`}
                    >
                      <div
                        className={`text-[10px] ${
                          varianceSummary.netMarginHT < 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        Marge nette HT
                      </div>
                      <div
                        className={`font-bold font-mono tabular-nums mt-0.5 ${
                          varianceSummary.netMarginHT < 0 ? 'text-rose-900' : 'text-emerald-900'
                        }`}
                      >
                        {varianceSummary.netMarginHT.toFixed(2)} €
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {varianceSummary.netRevenueHT > 0
                          ? `${varianceSummary.marginPercent.toFixed(1)} % du CA net`
                          : 'Aucune recette nette'}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white border border-slate-200/80">
                      <div className="text-[10px] text-slate-500">Écart pièces devis</div>
                      <div className="font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {varianceSummary.hasDevisSnapshot
                          ? `${varianceSummary.partsDeltaTTC > 0 ? '+' : ''}${varianceSummary.partsDeltaTTC.toFixed(2)} €`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {varianceSummary.hasDevisSnapshot
                          ? `Réf. ${varianceSummary.devisNumber || 'devis'}`
                          : 'Sans devis figé'}
                      </div>
                    </div>
                  </div>

                  {/* Variance Table (shown when devis snapshot exists) */}
                  {varianceSummary.hasDevisSnapshot && varianceSummary.rows.length > 0 && (
                    <div className="border border-slate-200/80 rounded-lg overflow-hidden bg-white">
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200/80">
                          <tr>
                            <th className="px-2.5 py-1.5">Pièce</th>
                            <th className="px-2.5 py-1.5 text-center">Devis</th>
                            <th className="px-2.5 py-1.5 text-center">Utilisé</th>
                            <th className="px-2.5 py-1.5 text-center">Écart</th>
                            <th className="px-2.5 py-1.5 text-right">Coût HT</th>
                            <th className="px-2.5 py-1.5 text-right">Statut</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                          {varianceSummary.rows.map((row) => {
                            const statusBadge =
                              row.status === 'added'
                                ? {
                                    label: 'Ajoutée',
                                    cls: 'bg-blue-50 text-blue-800 border-blue-200/70',
                                  }
                                : row.status === 'removed'
                                ? {
                                    label: 'Retournée',
                                    cls: 'bg-amber-50 text-amber-800 border-amber-200/70',
                                  }
                                : row.status === 'changed'
                                ? {
                                    label: 'Modifiée',
                                    cls: 'bg-violet-50 text-violet-800 border-violet-200/70',
                                  }
                                : {
                                    label: 'Conforme',
                                    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200/70',
                                  };
                            return (
                              <tr key={row.partId}>
                                <td className="px-2.5 py-1.5 font-sans text-slate-800">
                                  <span className="font-medium">{row.partName}</span>
                                  <span className="block text-[9px] font-mono text-slate-400">
                                    {row.sku}
                                  </span>
                                </td>
                                <td className="px-2.5 py-1.5 text-center text-slate-600">
                                  {row.plannedQty}
                                </td>
                                <td className="px-2.5 py-1.5 text-center font-semibold text-slate-900">
                                  {row.actualQty}
                                </td>
                                <td
                                  className={`px-2.5 py-1.5 text-center font-bold ${
                                    row.deltaQty > 0
                                      ? 'text-amber-700'
                                      : row.deltaQty < 0
                                      ? 'text-emerald-700'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {row.deltaQty > 0 ? `+${row.deltaQty}` : row.deltaQty}
                                </td>
                                <td className="px-2.5 py-1.5 text-right text-slate-600">
                                  {(row.actualQty * row.unitCostHT).toFixed(2)} €
                                </td>
                                <td className="px-2.5 py-1.5 text-right font-sans">
                                  <span
                                    className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border ${statusBadge.cls}`}
                                  >
                                    {statusBadge.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {varianceSummary.linkedCreditNotes.length > 0 && (
                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="font-semibold text-slate-700">Avoir(s) / remboursement(s) :</span>
                      {varianceSummary.linkedCreditNotes.map((cn) => (
                        <span
                          key={cn.id}
                          className="px-2 py-0.5 rounded bg-white border border-rose-200/70 font-mono text-[10px] text-rose-800"
                        >
                          {cn.creditNumber} (-{cn.amountTTC.toFixed(2)} € TTC)
                        </span>
                      ))}
                    </div>
                  )}

                  {varianceSummary.isFullReturn && varianceSummary.partsCostHT > 0 && (
                    <div className="text-[11px] text-rose-800 bg-rose-50/70 border border-rose-200/70 rounded-lg px-2.5 py-1.5">
                      Avoir / retour complet détecté : le CA net est ramené à 0,00 €. Si la pièce a été récupérée en bon état, utilisez <strong>-1 stock</strong> (avant clôture) pour annuler aussi son coût.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Labor (Main-d'œuvre) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-slate-700" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Main d'Œuvre & Prestations Techniques
                  </h3>
                </div>
                {!isTicketClosed && (
                  <button
                    type="button"
                    onClick={() => setShowLaborForm(!showLaborForm)}
                    className="text-xs text-slate-700 hover:text-slate-900 font-medium"
                  >
                    {showLaborForm ? 'Annuler' : '+ Ajouter prestation MO'}
                  </button>
                )}
              </div>

              {!isTicketClosed && showLaborForm && (
                <form onSubmit={handleAddLabor} className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Description de la prestation technique
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="ex: Micro-soudure port HDMI + réfection pads sous microscope"
                      value={laborDesc}
                      onChange={(e) => setLaborDesc(e.target.value)}
                      className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Durée (minutes)</label>
                      <input
                        type="number"
                        min="10"
                        step="5"
                        value={laborMinutes}
                        onChange={(e) => setLaborMinutes(Number(e.target.value))}
                        className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Montant Forfaitaire (€ HT)</label>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        value={laborRateHT}
                        onChange={(e) => setLaborRateHT(Number(e.target.value))}
                        className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
                  >
                    Enregistrer la Main-d'œuvre
                  </button>
                </form>
              )}

              {ticket.laborItems.length === 0 ? (
                <div className="text-xs text-slate-500 italic p-3 text-center border border-dashed border-slate-200 rounded-lg">
                  Aucune ligne de main d'œuvre saisie.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Prestation</th>
                        <th className="px-3 py-2 text-right">Durée</th>
                        <th className="px-3 py-2 text-right">Tarif HT</th>
                        <th className="px-3 py-2 text-right font-semibold">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {ticket.laborItems.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-sans font-medium text-slate-900">
                            {l.description}
                          </td>
                          <td className="px-3 py-2 text-right">{l.durationMinutes} min</td>
                          <td className="px-3 py-2 text-right">{l.rateHT.toFixed(2)} €</td>
                          <td className="px-3 py-2 text-right font-bold text-slate-900">
                            {l.totalTTC.toFixed(2)} €
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

          </div>

          {/* Right Column (5 cols): Financial Totals, Diagnostic Notes, etc. */}
          <div className="lg:col-span-5 space-y-6">
            {/* Live Financial Breakdown Card */}
            <div className="p-4 bg-slate-900 text-white rounded-xl shadow-sm space-y-4 font-mono">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-sans font-bold text-slate-300 uppercase tracking-wider">
                  Décompte Financier HT / TTC
                </span>
                <span className="text-xs text-slate-400">TVA 20.00%</span>
              </div>

              {(() => {
                const linkedInv = api.getTicketInvoice(ticket);
                const isTicketLocked = Boolean(linkedInv) || isTicketClosed;
                const adjustments = ticket.appliedAdjustments || [];
                const promoAdjustments = adjustments.filter((a) => a.type === 'code_reduction');
                const creditAdjustments = adjustments.filter(
                  (a) => a.type === 'avoir' || a.type === 'bon_achat'
                );

                return (
                  <>
                    <div className="space-y-2 text-xs tabular-nums">
                      <div className="flex justify-between text-slate-300">
                        <span>Prise en charge & Diagnostic (TTC) :</span>
                        <span>{(ticket.intakeFee ?? 20).toFixed(2)} €</span>
                      </div>

                      <div className="flex justify-between text-slate-300">
                        <span>Total Pièces HT :</span>
                        <span>
                          {ticket.allocatedParts
                            .reduce((acc, p) => acc + p.totalHT, 0)
                            .toFixed(2)}{' '}
                          €
                        </span>
                      </div>

                      <div className="flex justify-between text-slate-300">
                        <span>Total Main d'Œuvre HT :</span>
                        <span>
                          {ticket.laborItems
                            .reduce((acc, l) => acc + l.totalHT, 0)
                            .toFixed(2)}{' '}
                          €
                        </span>
                      </div>

                      {promoAdjustments.map((adj) => (
                        <div key={adj.id} className="flex items-center justify-between text-slate-300">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <Percent className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {adj.label} ({adj.discountMode === 'percent' ? `-${adj.discountValue}%` : 'Remise'})
                            </span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span>-{adj.amountTTC.toFixed(2)} €</span>
                            {!isTicketLocked && (
                              <button
                                type="button"
                                onClick={() => handleRemoveAdjustment(adj.id)}
                                title="Retirer ce code de réduction"
                                className="text-slate-400 hover:text-rose-300 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        </div>
                      ))}

                      <div className="flex justify-between font-semibold text-slate-100 pt-1 border-t border-slate-800">
                        <span>Total Net Hors Taxes (HT) :</span>
                        <span>{ticket.totalHT.toFixed(2)} €</span>
                      </div>

                      <div className="flex justify-between text-slate-400">
                        <span>TVA Collectée (20%) :</span>
                        <span>{ticket.totalTVA.toFixed(2)} €</span>
                      </div>

                      <div className="flex justify-between font-bold text-sm text-white pt-1 border-t border-slate-800">
                        <span>Total Général TTC :</span>
                        <span>{ticket.totalTTC.toFixed(2)} €</span>
                      </div>

                      {ticket.depositPaid > 0 && (
                        <div className="flex justify-between text-slate-300">
                          <span>Acompte déjà versé :</span>
                          <span>-{ticket.depositPaid.toFixed(2)} €</span>
                        </div>
                      )}

                      {creditAdjustments.map((adj) => (
                        <div key={adj.id} className="flex items-center justify-between text-slate-300">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <Tag className="w-3 h-3 shrink-0" />
                            <span className="truncate">{adj.label}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span>-{adj.amountTTC.toFixed(2)} €</span>
                            {!isTicketLocked && (
                              <button
                                type="button"
                                onClick={() => handleRemoveAdjustment(adj.id)}
                                title="Retirer et recréditer le solde"
                                className="text-slate-400 hover:text-rose-300 transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        </div>
                      ))}

                      <div className="flex justify-between font-bold text-base text-slate-300 pt-2 border-t border-slate-700">
                        <span>RESTE DÛ PAR LE CLIENT :</span>
                        <span>{ticket.balanceDue.toFixed(2)} €</span>
                      </div>
                    </div>

                    {/* Avoirs, Bons d'achat & Codes de réduction */}
                    <div className="pt-3 border-t border-slate-800 font-sans text-xs space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-bold text-slate-200 uppercase tracking-wider text-[11px]">
                          <Ticket className="w-3.5 h-3.5 text-slate-500" />
                          <span>Avoir, Bon d'achat & Code réduction</span>
                        </div>
                        {!isTicketLocked && (
                          <button
                            type="button"
                            onClick={() => setShowAdjustmentsPanel((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-slate-200 transition-colors"
                          >
                            <span>{showAdjustmentsPanel ? 'Masquer' : '+ Ajouter'}</span>
                            {showAdjustmentsPanel ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {adjustments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {adjustments.map((adj) => (
                            <span
                              key={adj.id}
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                adj.type === 'code_reduction'
                                  ? 'bg-slate-900/60 text-slate-200 border-slate-900/70'
                                  : adj.type === 'avoir'
                                  ? 'bg-slate-900/60 text-slate-200 border-slate-900/70'
                                  : 'bg-slate-900/60 text-slate-200 border-slate-900/70'
                              }`}
                            >
                              <span className="font-mono font-semibold">{adj.code}</span>
                              <span>(-{adj.amountTTC.toFixed(2)} €)</span>
                              {!isTicketLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveAdjustment(adj.id)}
                                  title="Retirer"
                                  className="hover:text-rose-300 transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}

                      {isTicketLocked ? (
                        <p className="text-[11px] text-slate-400 italic">
                          Dossier déjà facturé ({linkedInv?.invoiceNumber}) : les remises et avoirs sont verrouillés.
                        </p>
                      ) : (
                        showAdjustmentsPanel && (
                          <div className="p-2.5 bg-slate-800/80 border border-slate-700/80 rounded-lg space-y-2.5">
                            {/* Mode Tabs */}
                            <div className="grid grid-cols-3 gap-1 bg-slate-900/80 p-1 rounded-md">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustmentTab('avoir');
                                  setAdjustmentFeedback(null);
                                }}
                                className={`py-1 px-1.5 rounded text-[11px] font-semibold transition-colors ${
                                  adjustmentTab === 'avoir'
                                    ? 'bg-slate-900 text-white'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Avoir
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustmentTab('bon_achat');
                                  setAdjustmentFeedback(null);
                                }}
                                className={`py-1 px-1.5 rounded text-[11px] font-semibold transition-colors ${
                                  adjustmentTab === 'bon_achat'
                                    ? 'bg-slate-900 text-white'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Bon d'achat
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustmentTab('code_reduction');
                                  setAdjustmentFeedback(null);
                                }}
                                className={`py-1 px-1.5 rounded text-[11px] font-semibold transition-colors ${
                                  adjustmentTab === 'code_reduction'
                                    ? 'bg-slate-900 text-white'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                Code promo
                              </button>
                            </div>

                            {adjustmentTab === 'avoir' && (
                              <form onSubmit={handleApplyCreditNote} className="space-y-2">
                                {availableCreditNotes.length > 0 && (
                                  <select
                                    value={selectedCreditNoteId}
                                    onChange={(e) => {
                                      const id = e.target.value;
                                      setSelectedCreditNoteId(id);
                                      const cn = availableCreditNotes.find((c) => c.id === id);
                                      if (cn) {
                                        setCreditNoteCodeInput(cn.creditNumber);
                                        setCreditNoteAmountInput(
                                          Math.min(cn.remainingAmountTTC, ticket.balanceDue).toFixed(2)
                                        );
                                      }
                                    }}
                                    className="w-full text-xs p-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                                  >
                                    <option value="">-- Choisir un avoir actif ({availableCreditNotes.length}) --</option>
                                    {availableCreditNotes.map((cn) => (
                                      <option key={cn.id} value={cn.id}>
                                        {cn.creditNumber} · {cn.clientName} (Dispo: {cn.remainingAmountTTC.toFixed(2)} €)
                                      </option>
                                    ))}
                                  </select>
                                )}

                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="N° Avoir (ex: AV-2026-0001)"
                                    value={creditNoteCodeInput}
                                    onChange={(e) => {
                                      setCreditNoteCodeInput(e.target.value.toUpperCase());
                                      setSelectedCreditNoteId('');
                                    }}
                                    className="flex-1 min-w-0 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono placeholder:text-slate-500"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    placeholder="€ max"
                                    value={creditNoteAmountInput}
                                    onChange={(e) => setCreditNoteAmountInput(e.target.value)}
                                    className="w-20 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono tabular-nums placeholder:text-slate-500"
                                    title="Montant à imputer (laisser vide pour le maximum disponible)"
                                  />
                                  <button
                                    type="submit"
                                    disabled={(!creditNoteCodeInput.trim() && !selectedCreditNoteId) || ticket.balanceDue <= 0}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-500 disabled:opacity-40 text-white rounded transition-colors shrink-0"
                                  >
                                    Appliquer
                                  </button>
                                </div>

                                {availableCreditNotes.length === 0 && (
                                  <p className="text-[10px] text-slate-400">
                                    Aucun avoir actif en attente. Saisissez un numéro AV-... ou émettez un avoir depuis Factures.
                                  </p>
                                )}
                              </form>
                            )}

                            {adjustmentTab === 'bon_achat' && (
                              <form onSubmit={handleApplyVoucher} className="space-y-2">
                                {availableVouchers.length > 0 && (
                                  <select
                                    value={selectedVoucherId}
                                    onChange={(e) => {
                                      const id = e.target.value;
                                      setSelectedVoucherId(id);
                                      const v = availableVouchers.find((item) => item.id === id);
                                      if (v) {
                                        setVoucherCodeInput(v.code);
                                        setVoucherAmountInput(
                                          Math.min(v.remainingAmount, ticket.balanceDue).toFixed(2)
                                        );
                                      }
                                    }}
                                    className="w-full text-xs p-1.5 rounded bg-slate-900 border border-slate-700 text-white"
                                  >
                                    <option value="">-- Choisir un bon d'achat ({availableVouchers.length}) --</option>
                                    {availableVouchers.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.code} · Dispo: {v.remainingAmount.toFixed(2)} € (exp. {v.expiresAt.slice(0, 10)})
                                      </option>
                                    ))}
                                  </select>
                                )}

                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Code bon d'achat (ex: BON-1234)"
                                    value={voucherCodeInput}
                                    onChange={(e) => {
                                      setVoucherCodeInput(e.target.value.toUpperCase());
                                      setSelectedVoucherId('');
                                    }}
                                    className="flex-1 min-w-0 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono placeholder:text-slate-500"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    placeholder="€ max"
                                    value={voucherAmountInput}
                                    onChange={(e) => setVoucherAmountInput(e.target.value)}
                                    className="w-20 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono tabular-nums placeholder:text-slate-500"
                                    title="Montant à déduire"
                                  />
                                  <button
                                    type="submit"
                                    disabled={(!voucherCodeInput.trim() && !selectedVoucherId) || ticket.balanceDue <= 0}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-500 disabled:opacity-40 text-white rounded transition-colors shrink-0"
                                  >
                                    Appliquer
                                  </button>
                                </div>

                                {availableVouchers.length === 0 && (
                                  <p className="text-[10px] text-slate-400">
                                    Aucun bon d'achat valide disponible. Créez-en dans Factures / Avoirs &amp; Bons.
                                  </p>
                                )}
                              </form>
                            )}

                            {adjustmentTab === 'code_reduction' && (
                              <form onSubmit={handleApplyPromoCode} className="space-y-2">
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Code promo (ex: PROMO10)"
                                    value={promoCodeInput}
                                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                                    className="flex-1 min-w-0 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono placeholder:text-slate-500"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    value={promoValueInput}
                                    onChange={(e) => setPromoValueInput(e.target.value)}
                                    className="w-16 text-xs px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono tabular-nums"
                                  />
                                  <select
                                    value={promoMode}
                                    onChange={(e) => setPromoMode(e.target.value as 'percent' | 'amount')}
                                    className="w-14 text-xs px-1.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-semibold"
                                  >
                                    <option value="percent">%</option>
                                    <option value="amount">€</option>
                                  </select>
                                  <button
                                    type="submit"
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-500 text-white rounded transition-colors shrink-0"
                                  >
                                    Appliquer
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[10px] text-slate-400 mr-1">Raccourcis :</span>
                                  {[
                                    { code: 'PROMO10', mode: 'percent' as const, value: 10, label: 'PROMO10 (-10%)' },
                                    { code: 'PROMO15', mode: 'percent' as const, value: 15, label: 'PROMO15 (-15%)' },
                                    { code: 'REMISE10', mode: 'amount' as const, value: 10, label: '-10 €' },
                                    { code: 'REMISE20', mode: 'amount' as const, value: 20, label: '-20 €' },
                                  ].map((preset) => (
                                    <button
                                      key={preset.code}
                                      type="button"
                                      onClick={() => handleApplyPresetPromo(preset.code, preset.mode, preset.value)}
                                      className="px-1.5 py-0.5 text-[10px] font-semibold bg-slate-900 hover:bg-slate-900/60 text-slate-200 border border-slate-700 rounded transition-colors"
                                    >
                                      {preset.label}
                                    </button>
                                  ))}
                                </div>
                              </form>
                            )}

                            {adjustmentFeedback && (
                              <div
                                className={`text-[11px] px-2 py-1 rounded ${
                                  adjustmentFeedback.type === 'error'
                                    ? 'bg-rose-950/70 text-rose-200 border border-rose-800/70'
                                    : 'bg-slate-900/70 text-slate-200 border border-slate-900/70'
                                }`}
                              >
                                {adjustmentFeedback.text}
                              </div>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Diagnostic Notes History & Input */}
            <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-700" />
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Notes de Diagnostic & Suivi Atelier
                  </h3>
                </div>
              </div>

              {/* Add Note Form */}
              {!isTicketClosed && (
                <form onSubmit={handleAddNote} className="space-y-2">
                  <div className="relative">
                    <textarea
                      rows={2}
                      placeholder="Saisir une observation technique ou compte-rendu d'intervention..."
                      value={newNote}
                      onChange={(e) => setNewNote(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isInternalOnly}
                        onChange={(e) => setIsInternalOnly(e.target.checked)}
                        className="rounded text-slate-900"
                      />
                      <Lock className="w-3 h-3 text-slate-400" />
                      <span>Note interne (masquée sur le reçu client)</span>
                    </label>

                    <button
                      type="submit"
                      className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      <span>Ajouter Note</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Notes Stream */}
              <div className="space-y-2 pt-1 max-h-48 overflow-y-auto">
                {ticket.diagnosticNotes.map((note) => (
                  <div
                    key={note.id}
                    className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                      note.internalOnly
                        ? 'bg-slate-50/70 border-slate-200 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>{note.author}</span>
                      <span>{new Date(note.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · {new Date(note.timestamp).toLocaleDateString('fr-FR')}</span>
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">{note.note}</p>
                  </div>
                ))}
              </div>
            </div>




          </div>
        </div>
      </div>

      {/* Confirmation Modal for Permanent Ticket Closure */}
      {showCloseConfirmModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">Clôturer ce ticket ?</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseConfirmModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p className="text-sm font-semibold text-slate-900">
                Il ne sera plus modifiable et le code de déverrouillage sera effacé.
              </p>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Conséquences irréversibles (NF525 &amp; RGPD) :</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  <li>Le dossier <strong>{ticket.code}</strong> passera en lecture seule définitive (statut, pièces, main-d'œuvre, notes et remises verrouillés).</li>
                  <li>Le code PIN / mot de passe / schéma de déverrouillage de l'appareil sera définitivement supprimé.</li>
                </ul>
              </div>
              {closeActionError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {closeActionError}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCloseConfirmModal(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmCloseTicket}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Confirmer la clôture</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
