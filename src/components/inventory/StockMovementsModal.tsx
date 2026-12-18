import React, { useState, useMemo } from 'react';
import { X, Search, RotateCcw, ArrowDownUp, Download, Calendar } from 'lucide-react';
import { api } from '@/src/services/api';
import { StockMovement, InventoryItem, StockType } from '@/src/types';

interface StockMovementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  } catch {
    return dateStr;
  }
}

export const StockMovementsModal: React.FC<StockMovementsModalProps> = ({
  isOpen,
  onClose,
  inventory,
}) => {
  const [selectedArticleId, setSelectedArticleId] = useState<string>('all');
  const [selectedStock, setSelectedStock] = useState<string>('all');
  const [reasonSearch, setReasonSearch] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const movements: StockMovement[] = useMemo(() => {
    return api.getStockMovements();
  }, [isOpen]);

  const handleResetFilters = () => {
    setSelectedArticleId('all');
    setSelectedStock('all');
    setReasonSearch('');
    setStartDate('');
    setEndDate('');
  };

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      // Filter Article
      if (selectedArticleId !== 'all') {
        if (m.itemId !== selectedArticleId) return false;
      }
      // Filter Stock
      if (selectedStock !== 'all') {
        if (m.stockType !== (selectedStock as StockType)) return false;
      }
      // Filter Reason
      if (reasonSearch.trim()) {
        const query = reasonSearch.toLowerCase().trim();
        const matchesReason = (m.reason || '').toLowerCase().includes(query);
        const matchesItem = (m.itemName || '').toLowerCase().includes(query);
        const matchesSku = (m.itemSku || '').toLowerCase().includes(query);
        const matchesUser = (m.author || '').toLowerCase().includes(query);
        if (!matchesReason && !matchesItem && !matchesSku && !matchesUser) return false;
      }
      // Filter Date Du
      if (startDate) {
        const start = new Date(startDate).setHours(0, 0, 0, 0);
        const movDate = new Date(m.date).getTime();
        if (movDate < start) return false;
      }
      // Filter Date Au
      if (endDate) {
        const end = new Date(endDate).setHours(23, 59, 59, 999);
        const movDate = new Date(m.date).getTime();
        if (movDate > end) return false;
      }
      return true;
    });
  }, [movements, selectedArticleId, selectedStock, reasonSearch, startDate, endDate]);

  const handleExportCSV = () => {
    if (filteredMovements.length === 0) return;
    const headers = ['Date', 'Article', 'SKU', 'Stock', 'Motif', 'Variation', 'Stock après', 'Utilisateur'];
    const rows = filteredMovements.map((m) => [
      `"${formatDate(m.date)}"`,
      `"${(m.itemName || '').replace(/"/g, '""')}"`,
      `"${(m.itemSku || '').replace(/"/g, '""')}"`,
      `"${m.stockType === 'atelier' ? 'Atelier' : 'Boutique'}"`,
      `"${(m.reason || '').replace(/"/g, '""')}"`,
      m.quantityChange > 0 ? `+${m.quantityChange}` : `${m.quantityChange}`,
      m.quantityAfter,
      `"${(m.author || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `mouvements_stock_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="bg-slate-50 border border-slate-200 w-full max-w-6xl rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 border border-indigo-100 rounded-xl">
              <ArrowDownUp className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Mouvements de stock</h2>
              <p className="text-xs text-slate-500">
                Historique chronologique des entrées, sorties et ajustements de stock
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors shadow-2xs"
              title="Exporter les mouvements filtrés au format CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Exporter CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              title="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Filter Box matching image_628e6f93.png */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Field 1: Article */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Article</label>
                <select
                  value={selectedArticleId}
                  onChange={(e) => setSelectedArticleId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors shadow-2xs cursor-pointer"
                >
                  <option value="all">Tous les articles</option>
                  {inventory.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.name} ({inv.sku || `${inv.category} - ${inv.brand || ''}`})
                    </option>
                  ))}
                </select>
              </div>

              {/* Field 2: Stock */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Stock</label>
                <select
                  value={selectedStock}
                  onChange={(e) => setSelectedStock(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors shadow-2xs cursor-pointer"
                >
                  <option value="all">Tous</option>
                  <option value="atelier">Atelier</option>
                  <option value="boutique">Boutique</option>
                </select>
              </div>

              {/* Field 3: Motif contient */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Motif contient</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={reasonSearch}
                    onChange={(e) => setReasonSearch(e.target.value)}
                    placeholder="vente, ticket..."
                    className="w-full pl-9 pr-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors shadow-2xs"
                  />
                </div>
              </div>

              {/* Field 4: Du */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Du</label>
                <div className="relative">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors shadow-2xs"
                  />
                </div>
              </div>

              {/* Field 5: Au */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">Au</label>
                <div className="relative">
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors shadow-2xs"
                  />
                </div>
              </div>

              {/* Reset link right aligned */}
              <div className="flex items-end justify-end pb-1">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs font-medium text-slate-600 hover:text-indigo-600 transition-colors flex items-center gap-1.5 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser les filtres</span>
                </button>
              </div>
            </div>
          </div>

          {/* Table Container matching image_628e6f93.png */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Article</th>
                    <th className="py-3 px-4">Stock</th>
                    <th className="py-3 px-4">Motif</th>
                    <th className="py-3 px-4 text-center">Variation</th>
                    <th className="py-3 px-4 text-right">Stock après</th>
                    <th className="py-3 px-4 text-right">Utilisateur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Calendar className="w-8 h-8 text-slate-300" />
                          <p className="font-medium text-slate-500">Aucun mouvement trouvé pour ces critères.</p>
                          <p className="text-[11px] text-slate-400">
                            Modifiez les filtres ci-dessus ou réinitialisez la recherche.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((mov) => {
                      const isPositive = mov.quantityChange > 0;
                      const isNegative = mov.quantityChange < 0;

                      return (
                        <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                          {/* Date */}
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {formatDate(mov.date)}
                          </td>

                          {/* Article + SKU */}
                          <td className="py-3.5 px-4 min-w-[220px]">
                            <div className="font-semibold text-slate-900 leading-snug">{mov.itemName}</div>
                            {mov.itemSku && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                SKU : {mov.itemSku}
                              </div>
                            )}
                          </td>

                          {/* Stock badge */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                                mov.stockType === 'atelier'
                                  ? 'bg-slate-100 text-slate-700 border border-slate-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {mov.stockType === 'atelier' ? 'Atelier' : 'Boutique'}
                            </span>
                          </td>

                          {/* Motif */}
                          <td className="py-3.5 px-4 text-slate-600">
                            {mov.reason || 'initial'}
                          </td>

                          {/* Variation */}
                          <td className="py-3.5 px-4 text-center font-bold tabular-nums whitespace-nowrap">
                            <span
                              className={
                                isPositive
                                  ? 'text-emerald-600 font-semibold'
                                  : isNegative
                                  ? 'text-rose-600 font-semibold'
                                  : 'text-slate-500 font-semibold'
                              }
                            >
                              {isPositive ? `+${mov.quantityChange}` : mov.quantityChange}
                            </span>
                          </td>

                          {/* Stock après */}
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-800 tabular-nums">
                            {mov.quantityAfter}
                          </td>

                          {/* Utilisateur */}
                          <td className="py-3.5 px-4 text-right text-slate-600 whitespace-nowrap">
                            {mov.author || 'evi agolli'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer with summary */}
            <div className="px-4 py-3 bg-slate-50/60 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
              <span>{filteredMovements.length} mouvement(s) affiché(s)</span>
              <span>Total historique : {movements.length}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
