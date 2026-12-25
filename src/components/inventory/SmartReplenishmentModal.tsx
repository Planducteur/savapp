/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Sparkles,
  Download,
  Copy,
  Check,
  PackageCheck,
  Truck,
  SlidersHorizontal,
  AlertTriangle,
  ArrowRight,
  Wrench,
  ShoppingCart,
} from 'lucide-react';
import { StockReplenishmentSuggestion, StockType } from '@/src/types';
import { api } from '@/src/services/api';
import { ForgeSegmentedTabs } from '@/src/components/ui';

interface SmartReplenishmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStockUpdated: () => void;
  defaultStockType?: StockType | 'all';
}

function csvSafeCell(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function formatEur(value: number): string {
  return `${value.toFixed(2)} €`;
}

const STATUS_META: Record<
  StockReplenishmentSuggestion['status'],
  { label: string; className: string }
> = {
  critical: {
    label: 'Critique',
    className: 'bg-rose-50/90 text-rose-800 border-rose-200/80',
  },
  reorder: {
    label: 'À commander',
    className: 'bg-amber-50/90 text-amber-800 border-amber-200/80',
  },
  adjust_thresholds: {
    label: 'Seuil à ajuster',
    className: 'bg-violet-50/90 text-violet-800 border-violet-200/80',
  },
  ok: {
    label: 'OK',
    className: 'bg-emerald-50/80 text-emerald-800 border-emerald-200/70',
  },
};

export const SmartReplenishmentModal: React.FC<SmartReplenishmentModalProps> = ({
  isOpen,
  onClose,
  onStockUpdated,
  defaultStockType = 'all',
}) => {
  const savedConfig = api.getStockReplenishmentConfig();

  const [activeTab, setActiveTab] = useState<'order' | 'thresholds'>('order');
  const [scope, setScope] = useState<'all' | StockType>(defaultStockType);
  const [lookbackDays, setLookbackDays] = useState<number>(savedConfig.lookbackDays);
  const [defaultLeadTimeDays, setDefaultLeadTimeDays] = useState<number>(
    savedConfig.defaultLeadTimeDays
  );
  const [targetCoverageDays, setTargetCoverageDays] = useState<number>(
    savedConfig.targetCoverageDays
  );
  const [showOnlyChanges, setShowOnlyChanges] = useState(false);

  const [selectedOrderIds, setSelectedOrderIds] = useState<Record<string, boolean>>({});
  const [orderQtyOverrides, setOrderQtyOverrides] = useState<Record<string, number>>({});
  const [version, setVersion] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedSupplier, setCopiedSupplier] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const cfg = api.getStockReplenishmentConfig();
    setLookbackDays(cfg.lookbackDays);
    setDefaultLeadTimeDays(cfg.defaultLeadTimeDays);
    setTargetCoverageDays(cfg.targetCoverageDays);
    setFeedback(null);
    setCopiedSupplier(null);
    setVersion((v) => v + 1);
  }, [isOpen]);

  const suggestions = useMemo(() => {
    if (!isOpen) return [];
    return api.getStockReplenishmentSuggestions({
      lookbackDays,
      defaultLeadTimeDays,
      targetCoverageDays,
      stockType: scope,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, lookbackDays, defaultLeadTimeDays, targetCoverageDays, scope, version]);

  useEffect(() => {
    if (!isOpen) return;
    const nextSelected: Record<string, boolean> = {};
    const nextQty: Record<string, number> = {};
    for (const s of suggestions) {
      if (s.recommendedOrderQty > 0) {
        nextSelected[s.item.id] = true;
        nextQty[s.item.id] = s.recommendedOrderQty;
      }
    }
    setSelectedOrderIds(nextSelected);
    setOrderQtyOverrides(nextQty);
  }, [isOpen, suggestions]);

  const flashFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  const reorderSuggestions = useMemo(
    () => suggestions.filter((s) => s.recommendedOrderQty > 0),
    [suggestions]
  );

  const adjustableSuggestions = useMemo(
    () => suggestions.filter((s) => s.thresholdChanged),
    [suggestions]
  );

  const thresholdRows = useMemo(() => {
    if (!showOnlyChanges) return suggestions;
    return suggestions.filter((s) => s.thresholdChanged || s.status !== 'ok');
  }, [suggestions, showOnlyChanges]);

  const summary = useMemo(() => {
    let selectedItems = 0;
    let totalUnits = 0;
    let totalCostHT = 0;
    for (const s of reorderSuggestions) {
      if (!selectedOrderIds[s.item.id]) continue;
      const qty = Math.max(0, Math.floor(orderQtyOverrides[s.item.id] ?? s.recommendedOrderQty));
      if (qty <= 0) continue;
      selectedItems += 1;
      totalUnits += qty;
      totalCostHT += qty * Math.max(0, s.item.buyPriceHT || 0);
    }
    return {
      selectedItems,
      totalUnits,
      totalCostHT,
      criticalCount: suggestions.filter((s) => s.status === 'critical').length,
      adjustableCount: adjustableSuggestions.length,
    };
  }, [reorderSuggestions, selectedOrderIds, orderQtyOverrides, suggestions, adjustableSuggestions]);

  const groupedBySupplier = useMemo(() => {
    const map = new Map<string, StockReplenishmentSuggestion[]>();
    for (const s of reorderSuggestions) {
      const supplierName = (s.item.supplier || '').trim() || 'Fournisseur non renseigné';
      const list = map.get(supplierName) || [];
      list.push(s);
      map.set(supplierName, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  }, [reorderSuggestions]);

  if (!isOpen) return null;

  const handleSaveConfig = () => {
    api.updateShopInfo({
      stockReplenishmentLookbackDays: lookbackDays,
      stockDefaultLeadTimeDays: defaultLeadTimeDays,
      stockTargetCoverageDays: targetCoverageDays,
    });
    flashFeedback('Paramètres d’analyse enregistrés pour la boutique.');
  };

  const handleApplyAllThresholds = () => {
    const ids = adjustableSuggestions.map((s) => s.item.id);
    if (ids.length === 0) return;
    const count = api.applySuggestedThresholds(ids, {
      lookbackDays,
      defaultLeadTimeDays,
      targetCoverageDays,
    });
    if (count > 0) {
      setVersion((v) => v + 1);
      onStockUpdated();
      flashFeedback(`Seuils min / max mis à jour sur ${count} article(s).`);
    }
  };

  const handleApplyOneThreshold = (itemId: string) => {
    const count = api.applySuggestedThresholds([itemId], {
      lookbackDays,
      defaultLeadTimeDays,
      targetCoverageDays,
    });
    if (count > 0) {
      setVersion((v) => v + 1);
      onStockUpdated();
      flashFeedback('Seuils min / max appliqués à l’article.');
    }
  };

  const buildLinesForSupplier = (items: StockReplenishmentSuggestion[]) =>
    items
      .filter((s) => selectedOrderIds[s.item.id])
      .map((s) => ({
        s,
        qty: Math.max(0, Math.floor(orderQtyOverrides[s.item.id] ?? s.recommendedOrderQty)),
      }))
      .filter((entry) => entry.qty > 0);

  const handleCopySupplierOrder = async (supplier: string, items: StockReplenishmentSuggestion[]) => {
    const lines = buildLinesForSupplier(items);
    if (lines.length === 0) return;
    const totalHT = lines.reduce((sum, l) => sum + l.qty * (l.s.item.buyPriceHT || 0), 0);
    const today = new Date().toLocaleDateString('fr-FR');
    const text = [
      `Bon de réassort — ${supplier} (${today})`,
      `Base d'analyse : ${lookbackDays} j · Délai : ${defaultLeadTimeDays} j · Couverture cible : ${targetCoverageDays} j`,
      '',
      ...lines.map(
        (l) =>
          `- ${l.s.item.sku || 'SANS-SKU'} | ${l.s.item.name} | Qté : ${l.qty} | PU HT : ${(l.s.item.buyPriceHT || 0).toFixed(2)} € | Total HT : ${(l.qty * (l.s.item.buyPriceHT || 0)).toFixed(2)} €`
      ),
      '',
      `Total estimé HT : ${totalHT.toFixed(2)} €`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSupplier(supplier);
      setTimeout(() => setCopiedSupplier((prev) => (prev === supplier ? null : prev)), 2500);
    } catch {
      flashFeedback('Impossible de copier dans le presse-papiers. Utilisez l’export CSV.');
    }
  };

  const handleExportCsv = (onlySupplier?: string) => {
    const rowsSource = onlySupplier
      ? groupedBySupplier.filter(([sup]) => sup === onlySupplier)
      : groupedBySupplier;

    const lines: string[] = [
      [
        'Fournisseur',
        'Stock',
        'SKU',
        'Article',
        'Stock actuel',
        'Min actuel',
        'Min suggéré',
        'Max suggéré',
        'Conso SAV',
        'Conso Caisse',
        'Qté à commander',
        'PU Achat HT',
        'Total HT',
      ]
        .map(csvSafeCell)
        .join(';'),
    ];

    for (const [supplier, items] of rowsSource) {
      for (const entry of buildLinesForSupplier(items)) {
        const s = entry.s;
        const unitCost = Math.max(0, s.item.buyPriceHT || 0);
        lines.push(
          [
            supplier,
            s.item.stockType,
            s.item.sku,
            s.item.name,
            s.item.quantity,
            s.item.minThreshold,
            s.suggestedMin,
            s.suggestedMax,
            s.usedInRepairs,
            s.soldInPos,
            entry.qty,
            unitCost.toFixed(2),
            (entry.qty * unitCost).toFixed(2),
          ]
            .map(csvSafeCell)
            .join(';')
        );
      }
    }

    if (lines.length === 1) {
      flashFeedback('Aucun article sélectionné à exporter.');
      return;
    }

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = onlySupplier
      ? `_${onlySupplier.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      : '';
    a.download = `reassort_fournisseur${slug}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    flashFeedback('Export CSV du réassort généré.');
  };

  const handleReceiveSupplier = (supplier: string, items: StockReplenishmentSuggestion[]) => {
    const lines = buildLinesForSupplier(items);
    if (lines.length === 0) return;
    const count = api.receiveSupplierRestock(
      lines.map((l) => ({ itemId: l.s.item.id, quantity: l.qty, supplier }))
    );
    if (count > 0) {
      setVersion((v) => v + 1);
      onStockUpdated();
      flashFeedback(`Réception enregistrée pour ${supplier} (${count} article(s)).`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
      <div className="bg-white w-full max-w-6xl max-h-[92vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-50 border border-violet-200/80 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-violet-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Réapprovisionnement intelligent
              </h2>
              <p className="text-xs text-slate-500">
                Seuils min / max calculés depuis les réparations SAV et ventes caisse, avec préparation des commandes fournisseurs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Bar */}
        <div className="px-6 py-3 bg-white border-b border-slate-100 flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>Paramètres :</span>
          </div>

          <label className="inline-flex items-center gap-1.5 text-slate-600">
            <span>Stock</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'all' | StockType)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium"
            >
              <option value="all">Atelier + Boutique</option>
              <option value="atelier">Atelier uniquement</option>
              <option value="boutique">Boutique uniquement</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-600">
            <span>Historique</span>
            <select
              value={lookbackDays}
              onChange={(e) => setLookbackDays(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium"
            >
              <option value={30}>30 jours</option>
              <option value={60}>60 jours</option>
              <option value={90}>90 jours</option>
              <option value={180}>180 jours</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-600">
            <span>Délai livr.</span>
            <select
              value={defaultLeadTimeDays}
              onChange={(e) => setDefaultLeadTimeDays(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium"
            >
              <option value={3}>3 j</option>
              <option value={5}>5 j</option>
              <option value={7}>7 j</option>
              <option value={14}>14 j</option>
              <option value={30}>30 j</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-600">
            <span>Couverture cible</span>
            <select
              value={targetCoverageDays}
              onChange={(e) => setTargetCoverageDays(Number(e.target.value))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-800 font-medium"
            >
              <option value={15}>15 j</option>
              <option value={30}>30 j</option>
              <option value={45}>45 j</option>
              <option value={60}>60 j</option>
            </select>
          </label>

          <button
            type="button"
            onClick={handleSaveConfig}
            className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100/80 hover:bg-slate-200/70 border border-slate-200 transition-colors cursor-pointer"
          >
            Enregistrer ces réglages
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="px-6 py-3 bg-slate-50/50 border-b border-slate-100 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-white border border-slate-200/80">
            <div className="text-[11px] text-slate-500">Articles à commander</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {summary.selectedItems}
              <span className="text-xs font-normal text-slate-400 ml-1">
                / {reorderSuggestions.length}
              </span>
            </div>
            {summary.criticalCount > 0 && (
              <div className="text-[11px] text-rose-700 font-medium mt-0.5">
                {summary.criticalCount} critique{summary.criticalCount > 1 ? 's' : ''}
              </div>
            )}
          </div>
          <div className="p-3 rounded-xl bg-white border border-slate-200/80">
            <div className="text-[11px] text-slate-500">Unités sélectionnées</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {summary.totalUnits}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Sur {groupedBySupplier.length} fournisseur{groupedBySupplier.length > 1 ? 's' : ''}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white border border-slate-200/80">
            <div className="text-[11px] text-slate-500">Budget estimé HT</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {formatEur(summary.totalCostHT)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">Prix d’achat HT</div>
          </div>
          <div className="p-3 rounded-xl bg-violet-50/50 border border-violet-200/70">
            <div className="text-[11px] text-violet-700">Seuils min/max à ajuster</div>
            <div className="text-lg font-bold text-violet-900 font-mono tabular-nums mt-0.5">
              {summary.adjustableCount}
            </div>
            <div className="text-[11px] text-violet-600 mt-0.5">
              Basés sur {lookbackDays} j d’activité
            </div>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div className="mx-6 mt-3 px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200/70 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {/* Tabs + Actions */}
        <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <ForgeSegmentedTabs
            layoutId="smart-replenishment-tabs"
            value={activeTab}
            onChange={(next) => setActiveTab(next)}
            options={[
              {
                value: 'order',
                icon: <Truck className="w-3.5 h-3.5" />,
                label: `Réassort fournisseur (${reorderSuggestions.length})`,
              },
              {
                value: 'thresholds',
                icon: <Sparkles className="w-3.5 h-3.5" />,
                label: `Suggestions Min / Max (${adjustableSuggestions.length})`,
              },
            ]}
          />

          <div className="flex items-center gap-2">
            {activeTab === 'order' ? (
              <button
                type="button"
                onClick={() => handleExportCsv()}
                disabled={summary.selectedItems === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-50/60 hover:bg-blue-100/70 text-blue-800 border border-blue-200/70 disabled:opacity-45 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter CSV global</span>
              </button>
            ) : (
              <>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 mr-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showOnlyChanges}
                    onChange={(e) => setShowOnlyChanges(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Modifications uniquement</span>
                </label>
                <button
                  type="button"
                  onClick={handleApplyAllThresholds}
                  disabled={adjustableSuggestions.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-violet-50/70 hover:bg-violet-100/80 text-violet-800 border border-violet-200/70 disabled:opacity-45 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Appliquer tous les seuils ({adjustableSuggestions.length})</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {activeTab === 'order' ? (
            groupedBySupplier.length === 0 ? (
              <div className="py-12 text-center bg-slate-50/60 rounded-2xl border border-slate-200/70">
                <PackageCheck className="w-9 h-9 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-800">
                  Aucun réassort nécessaire pour le moment
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Tous les articles sont au-dessus de leur seuil d’alerte et de leur couverture de sécurité. Vous pouvez consulter l’onglet Suggestions Min / Max pour affiner vos seuils.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedBySupplier.map(([supplier, items]) => {
                  const activeLines = buildLinesForSupplier(items);
                  const supplierTotalHT = activeLines.reduce(
                    (sum, l) => sum + l.qty * Math.max(0, l.s.item.buyPriceHT || 0),
                    0
                  );
                  const supplierUnits = activeLines.reduce((sum, l) => sum + l.qty, 0);

                  return (
                    <div
                      key={supplier}
                      className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Truck className="w-4 h-4 text-slate-600 shrink-0" />
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {supplier}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {activeLines.length}/{items.length} réf. · {supplierUnits} u. ·{' '}
                            <strong className="text-slate-800">{formatEur(supplierTotalHT)}</strong> HT
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCopySupplierOrder(supplier, items)}
                            disabled={activeLines.length === 0}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 disabled:opacity-45 cursor-pointer"
                          >
                            {copiedSupplier === supplier ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportCsv(supplier)}
                            disabled={activeLines.length === 0}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-blue-50/60 hover:bg-blue-100/70 text-blue-800 border border-blue-200/70 disabled:opacity-45 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>CSV</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReceiveSupplier(supplier, items)}
                            disabled={activeLines.length === 0}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-800 border border-emerald-200/70 disabled:opacity-45 cursor-pointer"
                          >
                            <PackageCheck className="w-3 h-3" />
                            <span>Réceptionner en stock</span>
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-white text-slate-500 border-b border-slate-100">
                            <tr>
                              <th className="py-2 px-3 w-8" />
                              <th className="py-2 px-3">Article / SKU</th>
                              <th className="py-2 px-3 text-center">Statut</th>
                              <th className="py-2 px-3 text-right">Stock</th>
                              <th className="py-2 px-3 text-right">Conso ({lookbackDays} j)</th>
                              <th className="py-2 px-3 text-center">Seuils min/max</th>
                              <th className="py-2 px-3 text-center">Qté cmd.</th>
                              <th className="py-2 px-3 text-right">PU HT</th>
                              <th className="py-2 px-3 text-right">Total HT</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {items.map((s) => {
                              const checked = Boolean(selectedOrderIds[s.item.id]);
                              const qty = Math.max(
                                0,
                                Math.floor(orderQtyOverrides[s.item.id] ?? s.recommendedOrderQty)
                              );
                              const meta = STATUS_META[s.status];
                              return (
                                <tr
                                  key={s.item.id}
                                  className={checked ? 'bg-white' : 'bg-slate-50/50 opacity-60'}
                                >
                                  <td className="py-2.5 px-3">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) =>
                                        setSelectedOrderIds((prev) => ({
                                          ...prev,
                                          [s.item.id]: e.target.checked,
                                        }))
                                      }
                                      className="rounded border-slate-300"
                                    />
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="font-semibold text-slate-900">
                                      {s.item.name}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400">
                                      {s.item.sku || 'SANS-SKU'} ·{' '}
                                      {s.item.stockType === 'atelier' ? 'Atelier' : 'Boutique'}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${meta.className}`}
                                    >
                                      {meta.label}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                    {s.item.quantity}
                                    {s.daysOfCover !== null && (
                                      <div className="text-[10px] font-normal text-slate-400">
                                        ~{s.daysOfCover} j
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                                    {s.totalConsumed}
                                    {s.totalConsumed > 0 && (
                                      <div className="text-[10px] text-slate-400 inline-flex items-center gap-1 justify-end w-full">
                                        <Wrench className="w-2.5 h-2.5" />
                                        {s.usedInRepairs}
                                        <ShoppingCart className="w-2.5 h-2.5 ml-1" />
                                        {s.soldInPos}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] text-slate-600">
                                    {s.suggestedMin} / {s.suggestedMax}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <input
                                      type="number"
                                      min={0}
                                      value={qty}
                                      onChange={(e) =>
                                        setOrderQtyOverrides((prev) => ({
                                          ...prev,
                                          [s.item.id]: Math.max(0, Number(e.target.value) || 0),
                                        }))
                                      }
                                      className="w-16 px-2 py-1 text-center font-mono tabular-nums rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
                                    />
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                                    {formatEur(s.item.buyPriceHT || 0)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                    {formatEur(qty * Math.max(0, s.item.buyPriceHT || 0))}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Article / Fournisseur</th>
                      <th className="py-2.5 px-3 text-right">Stock</th>
                      <th className="py-2.5 px-3 text-right">Conso ({lookbackDays} j)</th>
                      <th className="py-2.5 px-3 text-right">Rythme / j</th>
                      <th className="py-2.5 px-3 text-center">Actuel (min/max)</th>
                      <th className="py-2.5 px-3 text-center">Suggéré (min/max)</th>
                      <th className="py-2.5 px-3 text-center">Statut</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {thresholdRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-400">
                          Aucun article à afficher pour ce filtre.
                        </td>
                      </tr>
                    ) : (
                      thresholdRows.map((s) => {
                        const meta = STATUS_META[s.status];
                        return (
                          <tr key={s.item.id} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{s.item.name}</div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {s.item.sku || 'SANS-SKU'} ·{' '}
                                <span className="font-sans">
                                  {s.item.supplier || 'Non renseigné'}
                                </span>
                                {s.item.leadTimeDays ? ` · délai ${s.item.leadTimeDays} j` : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                              {s.item.quantity}
                              {s.daysOfCover !== null && (
                                <div className="text-[10px] font-normal text-slate-400">
                                  ~{s.daysOfCover} j
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {s.totalConsumed}
                              {s.totalConsumed > 0 && (
                                <div className="text-[10px] text-slate-400">
                                  {s.usedInRepairs} SAV · {s.soldInPos} POS
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {s.dailyVelocity > 0 ? s.dailyVelocity.toFixed(2) : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600">
                              {s.item.minThreshold} / {s.item.maxThreshold ?? '—'}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                              {s.totalConsumed > 0 ? (
                                <span className="inline-flex items-center gap-1 font-bold text-violet-800">
                                  <ArrowRight className="w-3 h-3 text-violet-400" />
                                  {s.suggestedMin} / {s.suggestedMax}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">
                                  Pas d’historique
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${meta.className}`}
                              >
                                {meta.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {s.thresholdChanged ? (
                                <button
                                  type="button"
                                  onClick={() => handleApplyOneThreshold(s.item.id)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-violet-50/70 hover:bg-violet-100/80 text-violet-800 border border-violet-200/70 cursor-pointer"
                                >
                                  Appliquer
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 bg-slate-50/60 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>
                  Les articles sans vente ni réparation sur la période conservent leur seuil manuel afin d’éviter toute mise à zéro accidentelle.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between gap-3">
          <div className="text-[11px] text-slate-500">
            Formule : <strong>Min</strong> = (rythme/j × délai livr.) + stock sécurité ·{' '}
            <strong>Max</strong> = (rythme/j × (délai + couverture)) + stock sécurité
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
