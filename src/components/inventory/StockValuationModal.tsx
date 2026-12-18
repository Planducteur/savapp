import React, { useMemo } from 'react';
import { X, TrendingUp, Download, PieChart, Layers } from 'lucide-react';
import { InventoryItem } from '@/src/types';

interface StockValuationModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
}

function formatCurrency(amount: number): string {
  return `${amount.toFixed(2)} €`;
}

export const StockValuationModal: React.FC<StockValuationModalProps> = ({
  isOpen,
  onClose,
  inventory,
}) => {
  // Global valuation metrics
  const stats = useMemo(() => {
    let distinctArticles = 0;
    let totalUnits = 0;
    let totalVenteHT = 0;
    let totalVenteTTC = 0;
    let totalAchatHT = 0;

    // Atelier metrics
    let atelierArticles = 0;
    let atelierUnits = 0;
    let atelierVenteHT = 0;
    let atelierVenteTTC = 0;
    let atelierAchatHT = 0;

    // Boutique metrics
    let boutiqueArticles = 0;
    let boutiqueUnits = 0;
    let boutiqueVenteHT = 0;
    let boutiqueVenteTTC = 0;
    let boutiqueAchatHT = 0;

    // Category mapping
    const categoryMap = new Map<
      string,
      {
        category: string;
        articles: number;
        units: number;
        venteHT: number;
        venteTTC: number;
        achatHT: number;
      }
    >();

    inventory.forEach((item) => {
      const qty = item.quantity || 0;
      const sellHT = (item.sellPriceHT || 0) * qty;
      const sellTTC = (item.sellPriceTTC || (item.sellPriceHT || 0) * (1 + (item.tvaRate || 20) / 100)) * qty;
      const buyHT = (item.buyPriceHT || 0) * qty;

      distinctArticles += 1;
      totalUnits += qty;
      totalVenteHT += sellHT;
      totalVenteTTC += sellTTC;
      totalAchatHT += buyHT;

      if (item.stockType === 'atelier') {
        atelierArticles += 1;
        atelierUnits += qty;
        atelierVenteHT += sellHT;
        atelierVenteTTC += sellTTC;
        atelierAchatHT += buyHT;
      } else {
        boutiqueArticles += 1;
        boutiqueUnits += qty;
        boutiqueVenteHT += sellHT;
        boutiqueVenteTTC += sellTTC;
        boutiqueAchatHT += buyHT;
      }

      const catKey = (item.category || 'Non classé').trim();
      const existing = categoryMap.get(catKey) || {
        category: catKey,
        articles: 0,
        units: 0,
        venteHT: 0,
        venteTTC: 0,
        achatHT: 0,
      };

      existing.articles += 1;
      existing.units += qty;
      existing.venteHT += sellHT;
      existing.venteTTC += sellTTC;
      existing.achatHT += buyHT;
      categoryMap.set(catKey, existing);
    });

    const totalMargeHT = totalVenteHT - totalAchatHT;
    const atelierMargeHT = atelierVenteHT - atelierAchatHT;
    const boutiqueMargeHT = boutiqueVenteHT - boutiqueAchatHT;

    const categories = Array.from(categoryMap.values()).map((c) => ({
      ...c,
      margeHT: c.venteHT - c.achatHT,
    })).sort((a, b) => b.venteHT - a.venteHT);

    return {
      distinctArticles,
      totalUnits,
      totalVenteHT,
      totalVenteTTC,
      totalAchatHT,
      totalMargeHT,
      atelier: {
        articles: atelierArticles,
        units: atelierUnits,
        venteHT: atelierVenteHT,
        venteTTC: atelierVenteTTC,
        achatHT: atelierAchatHT,
        margeHT: atelierMargeHT,
      },
      boutique: {
        articles: boutiqueArticles,
        units: boutiqueUnits,
        venteHT: boutiqueVenteHT,
        venteTTC: boutiqueVenteTTC,
        achatHT: boutiqueAchatHT,
        margeHT: boutiqueMargeHT,
      },
      categories,
    };
  }, [inventory]);

  const handleExportCSV = () => {
    if (stats.categories.length === 0) return;
    const headers = ['Catégorie', 'Articles', 'Unités', 'Vente HT', 'Vente TTC', 'Achat HT', 'Marge HT'];
    const rows = stats.categories.map((c) => [
      `"${c.category.replace(/"/g, '""')}"`,
      c.articles,
      c.units,
      c.venteHT.toFixed(2),
      c.venteTTC.toFixed(2),
      c.achatHT.toFixed(2),
      c.margeHT.toFixed(2),
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `valorisation_stock_${new Date().toISOString().slice(0, 10)}.csv`);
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
            <div className="p-2 bg-emerald-50 border border-emerald-100 rounded-xl">
              <TrendingUp className="w-5 h-5 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">Valorisation du stock</h2>
              <p className="text-xs text-slate-500">
                Synthèse financière globale, ventilation par type de stock et par catégorie
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors shadow-2xs"
              title="Exporter le tableau de valorisation au format CSV"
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
          {/* 4 TOP KPI CARDS matching image_b02e2ff7.png */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: ARTICLES EN STOCK */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Articles en stock
              </span>
              <div className="mt-3">
                <div className="text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
                  {stats.distinctArticles}
                </div>
                <div className="text-xs text-slate-500 mt-1 font-medium">
                  {stats.totalUnits} unités
                </div>
              </div>
            </div>

            {/* Card 2: VALEUR VENTE HT */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Valeur vente HT
              </span>
              <div className="mt-3">
                <div className="text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
                  {formatCurrency(stats.totalVenteHT)}
                </div>
              </div>
            </div>

            {/* Card 3: VALEUR VENTE TTC */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Valeur vente TTC
              </span>
              <div className="mt-3">
                <div className="text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight font-mono">
                  {formatCurrency(stats.totalVenteTTC)}
                </div>
              </div>
            </div>

            {/* Card 4: MARGE POTENTIELLE HT */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Marge potentielle HT
              </span>
              <div className="mt-3">
                <div className="text-2xl lg:text-3xl font-extrabold text-emerald-600 tracking-tight font-mono">
                  {formatCurrency(stats.totalMargeHT)}
                </div>
                <div className="text-xs text-slate-500 mt-1 font-medium">
                  Achat : {formatCurrency(stats.totalAchatHT)}
                </div>
              </div>
            </div>
          </div>

          {/* 2 BREAKDOWN CARDS: Stock Atelier & Stock Boutique matching image_b02e2ff7.png */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card A: Stock Atelier (pièces) */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>Stock Atelier (pièces)</span>
                </h3>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {stats.atelier.articles} article(s) · {stats.atelier.units} unité(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 pt-1">
                <div>
                  <div className="text-[11px] text-slate-500">Valeur vente HT</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.atelier.venteHT)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Valeur vente TTC</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.atelier.venteTTC)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Valeur achat HT</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.atelier.achatHT)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Marge potentielle HT</div>
                  <div className="text-sm font-bold text-emerald-600 font-mono mt-0.5">
                    {formatCurrency(stats.atelier.margeHT)}
                  </div>
                </div>
              </div>
            </div>

            {/* Card B: Stock Boutique (vente) */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span>Stock Boutique (vente)</span>
                </h3>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {stats.boutique.articles} article(s) · {stats.boutique.units} unité(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-y-3.5 gap-x-4 pt-1">
                <div>
                  <div className="text-[11px] text-slate-500">Valeur vente HT</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.boutique.venteHT)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Valeur vente TTC</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.boutique.venteTTC)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Valeur achat HT</div>
                  <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">
                    {formatCurrency(stats.boutique.achatHT)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Marge potentielle HT</div>
                  <div className="text-sm font-bold text-emerald-600 font-mono mt-0.5">
                    {formatCurrency(stats.boutique.margeHT)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* BOTTOM TABLE: VALORISATION PAR CATÉGORIE matching image_b02e2ff7.png */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-500" />
                <span>Valorisation par catégorie</span>
              </h3>
              <span className="text-xs text-slate-500">
                {stats.categories.length} catégorie(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold text-slate-700">
                    <th className="py-3 px-4">Catégorie</th>
                    <th className="py-3 px-4 text-center">Articles</th>
                    <th className="py-3 px-4 text-center">Unités</th>
                    <th className="py-3 px-4 text-right">Vente HT</th>
                    <th className="py-3 px-4 text-right">Vente TTC</th>
                    <th className="py-3 px-4 text-right">Achat HT</th>
                    <th className="py-3 px-4 text-right">Marge HT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {stats.categories.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <PieChart className="w-8 h-8 text-slate-300" />
                          <p className="font-medium text-slate-500">Aucun article en stock actuellement.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    stats.categories.map((cat) => (
                      <tr key={cat.category} className="hover:bg-slate-50/80 transition-colors">
                        {/* Catégorie */}
                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          {cat.category}
                        </td>

                        {/* Articles */}
                        <td className="py-3.5 px-4 text-center font-mono font-medium text-slate-700">
                          {cat.articles}
                        </td>

                        {/* Unités */}
                        <td className="py-3.5 px-4 text-center font-mono font-medium text-slate-700">
                          {cat.units}
                        </td>

                        {/* Vente HT */}
                        <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-900">
                          {formatCurrency(cat.venteHT)}
                        </td>

                        {/* Vente TTC */}
                        <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-900">
                          {formatCurrency(cat.venteTTC)}
                        </td>

                        {/* Achat HT */}
                        <td className="py-3.5 px-4 text-right font-mono font-medium text-slate-700">
                          {formatCurrency(cat.achatHT)}
                        </td>

                        {/* Marge HT */}
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-600">
                          {formatCurrency(cat.margeHT)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
