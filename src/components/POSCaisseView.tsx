/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { InventoryItem, POSSale, DailyZReport } from '../types';
import { api } from '../services/api';
import {
  ShoppingCart,
  Search,
  Barcode,
  Trash2,
  CreditCard,
  Banknote,
  SendHorizontal,
  FileSpreadsheet,
  CheckCircle2,
  Printer,
  X,
  Plus,
  Minus,
  Check,
  Sparkles,
} from 'lucide-react';

interface POSCaisseViewProps {
  onSaleCompleted: () => void;
}

export const POSCaisseView: React.FC<POSCaisseViewProps> = ({ onSaleCompleted }) => {
  const boutiqueItems = api.getInventory().filter((i) => i.stockType === 'boutique');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<Array<{ item: InventoryItem; quantity: number }>>([]);
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash' | 'transfer'>('card');
  const [cashGiven, setCashGiven] = useState<number>(0);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [lastSale, setLastSale] = useState<POSSale | null>(null);

  // Daily Z-Report State
  const [showZReportModal, setShowZReportModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState<number>(0);
  const zReport = api.getZReport();

  // Categories present in boutique stock
  const categories = ['all', ...Array.from(new Set(boutiqueItems.map((i) => i.category)))];

  const filteredItems = boutiqueItems.filter((item) => {
    if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.includes(q)
      );
    }
    return true;
  });

  const addToCart = (item: InventoryItem) => {
    if (item.quantity <= 0) {
      alert('Cet article est actuellement en rupture de stock.');
      return;
    }
    const existing = cart.find((c) => c.item.id === item.id);
    if (existing) {
      if (existing.quantity >= item.quantity) {
        alert('Quantité maximale en stock atteinte.');
        return;
      }
      setCart(
        cart.map((c) =>
          c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        )
      );
    } else {
      setCart([...cart, { item, quantity: 1 }]);
    }
  };

  const updateCartQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.item.id === itemId) {
            const newQty = c.quantity + delta;
            return newQty > 0 ? { ...c, quantity: newQty } : null;
          }
          return c;
        })
        .filter(Boolean) as Array<{ item: InventoryItem; quantity: number }>
    );
  };

  const removeFromCart = (itemId: string) => {
    setCart(cart.filter((c) => c.item.id !== itemId));
  };

  const clearCart = () => setCart([]);

  // Cart calculations
  const totalHT = cart.reduce((sum, c) => sum + c.item.sellPriceHT * c.quantity, 0);
  const totalTTC = cart.reduce((sum, c) => sum + c.item.sellPriceTTC * c.quantity, 0);
  const totalTVA = totalTTC - totalHT;
  const changeDue = Math.max(0, cashGiven - totalTTC);

  const handleProcessSale = () => {
    if (cart.length === 0) return;
    if (paymentMethod === 'cash' && cashGiven < totalTTC) {
      alert('Le montant remis en espèces est inférieur au total TTC.');
      return;
    }

    const sale = api.processPOSSale(cart, paymentMethod, paymentMethod === 'cash' ? cashGiven : undefined);
    setLastSale(sale);
    setCart([]);
    setShowCheckoutModal(false);
    onSaleCompleted();
  };

  const handleCloseZReport = () => {
    api.closeZReport(actualCashInput);
    setShowZReportModal(false);
    onSaleCompleted();
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Caisse Boutique & Vente Comptoir
          </h1>
          <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Terminal d'encaissement retail NF525</span>
            <span aria-hidden="true">·</span>
            <span>Déduction en temps réel du stock boutique</span>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setActualCashInput(zReport.cashClosingExpected);
              setShowZReportModal(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-600" />
            <span>Clôture Z / Rapport Journalier</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Products on Left, Cart on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (8 cols): Catalog & Search */}
        <div className="lg:col-span-8 space-y-4">
          {/* Search & Categories Bar */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Scanner code-barres (EAN) ou taper un nom d'accessoire..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            {/* Category tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'all' ? 'Tous les produits' : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredItems.map((item) => {
              const inCart = cart.find((c) => c.item.id === item.id)?.quantity || 0;
              const isOut = item.quantity <= 0;
              return (
                <button
                  type="button"
                  key={item.id}
                  disabled={isOut}
                  onClick={() => addToCart(item)}
                  className={`p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all ${
                    isOut
                      ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed'
                      : 'bg-white border-slate-200 hover:border-slate-400 hover:shadow-xs active:scale-[0.98]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1 mb-1">
                      <span className="text-[10px] text-slate-400 font-mono">{item.sku}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-semibold ${
                          item.quantity <= 3
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        Stock: {item.quantity}
                      </span>
                    </div>
                    <div className="font-semibold text-xs text-slate-900 line-clamp-2 leading-snug">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.category}</div>
                  </div>

                  <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100">
                    <span className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                      {item.sellPriceTTC.toFixed(2)} €
                    </span>
                    {inCart > 0 && (
                      <span className="text-xs font-bold text-white bg-slate-900 px-2 py-0.5 rounded-full font-mono">
                        ×{inCart}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column (4 cols): Active Cart & Checkout */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-2xs p-5 space-y-4 sticky top-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-slate-800" />
              <h2 className="text-sm font-bold text-slate-900">Panier en cours</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-rose-600 hover:text-rose-800 font-medium"
              >
                Vider
              </button>
            )}
          </div>

          {/* Cart Items list */}
          {cart.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 italic">
              Le panier est vide. Cliquez sur un article ou scannez un code-barres.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {cart.map(({ item, quantity }) => (
                <div
                  key={item.id}
                  className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{item.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {item.sellPriceTTC.toFixed(2)} € / u
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.id, -1)}
                      className="w-5 h-5 rounded bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center font-bold text-xs"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-bold font-mono tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.id, 1)}
                      className="w-5 h-5 rounded bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center font-bold text-xs"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Cart Totals */}
          <div className="p-3 bg-slate-100 rounded-lg space-y-1.5 font-mono text-xs tabular-nums border border-slate-200">
            <div className="flex justify-between text-slate-600">
              <span>Total HT :</span>
              <span>{totalHT.toFixed(2)} €</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>TVA (20%) :</span>
              <span>{totalTVA.toFixed(2)} €</span>
            </div>
            <div className="flex justify-between font-bold text-base text-slate-900 pt-1 border-t border-slate-300">
              <span>Total TTC :</span>
              <span>{totalTTC.toFixed(2)} €</span>
            </div>
          </div>

          {/* Checkout CTA */}
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => {
              setCashGiven(Math.ceil(totalTTC));
              setShowCheckoutModal(true);
            }}
            className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <span>Encaisser {totalTTC.toFixed(2)} € TTC</span>
          </button>
        </div>
      </div>

      {/* Checkout Modal */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Encaissement Vente Comptoir
              </h2>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="text-center p-4 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                <span className="text-slate-500 block text-xs mb-1">Montant à Encaisser</span>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {totalTTC.toFixed(2)} €
                </span>
                <span className="text-[11px] text-slate-400 block mt-1 font-sans">
                  dont {totalTVA.toFixed(2)} € de TVA
                </span>
              </div>

              {/* Payment selector */}
              <div>
                <label className="block text-slate-600 font-medium mb-1.5">Moyen de Paiement</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex flex-col items-center justify-center p-3 rounded-lg border font-medium ${
                      paymentMethod === 'card'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 mb-1" />
                    <span>Carte</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex flex-col items-center justify-center p-3 rounded-lg border font-medium ${
                      paymentMethod === 'cash'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4 mb-1" />
                    <span>Espèces</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transfer')}
                    className={`flex flex-col items-center justify-center p-3 rounded-lg border font-medium ${
                      paymentMethod === 'transfer'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SendHorizontal className="w-4 h-4 mb-1" />
                    <span>Virement</span>
                  </button>
                </div>
              </div>

              {/* Cash given & change calculator */}
              {paymentMethod === 'cash' && (
                <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 space-y-2">
                  <div>
                    <label className="block text-amber-900 font-medium mb-1">
                      Espèces remises par le client (€)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min={totalTTC}
                      value={cashGiven}
                      onChange={(e) => setCashGiven(Number(e.target.value))}
                      className="w-full p-2 text-base font-bold font-mono tabular-nums rounded border border-amber-300 bg-white text-slate-900"
                    />
                  </div>
                  <div className="flex justify-between font-bold text-amber-950 font-mono text-sm pt-1">
                    <span>Monnaie à rendre :</span>
                    <span>{changeDue.toFixed(2)} €</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleProcessSale}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold shadow-sm transition-colors"
              >
                Valider l'Encaissement & Imprimer Reçu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sale Success / Last Sale Receipt Dialog */}
      {lastSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm my-8 p-6 space-y-4 text-xs font-mono">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-emerald-600 font-bold">
                <CheckCircle2 className="w-5 h-5" />
                <span className="font-sans">Paiement Validé</span>
              </div>
              <button
                type="button"
                onClick={() => setLastSale(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-center space-y-0.5 border-b border-dashed border-slate-300 pb-3">
              <div className="font-bold text-sm">SAV.IO BOUTIQUE</div>
              <div className="text-[11px] text-slate-500">Ticket N° : {lastSale.saleNumber}</div>
              <div className="text-[10px] text-slate-400">
                {new Date(lastSale.timestamp).toLocaleString('fr-FR')}
              </div>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
              {lastSale.items.map((line, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="truncate max-w-[180px]">
                    {line.quantity}x {line.name}
                  </span>
                  <span>{line.totalTTC.toFixed(2)} €</span>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>Total HT :</span>
                <span>{lastSale.totalHT.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>TVA 20% :</span>
                <span>{lastSale.totalTVA.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-200">
                <span>Total Payé TTC :</span>
                <span>{lastSale.totalTTC.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                <span>Règlement :</span>
                <span>{lastSale.paymentMethod.toUpperCase()}</span>
              </div>
              {lastSale.changeGiven ? (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Monnaie rendue :</span>
                  <span>{lastSale.changeGiven.toFixed(2)} €</span>
                </div>
              ) : null}
            </div>

            <div className="pt-2 flex gap-2 font-sans">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-medium flex items-center justify-center gap-1.5 text-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer</span>
              </button>
              <button
                type="button"
                onClick={() => setLastSale(null)}
                className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-xs"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Z-Report Modal */}
      {showZReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Rapport Z - Clôture Journalière de Caisse
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowZReportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 font-mono space-y-2 tabular-nums">
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Date session :</span>
                  <span className="font-mono">{zReport.date}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Nombre de ventes réalisées :</span>
                  <span className="font-bold">{zReport.salesCount}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Chiffre d'affaires HT :</span>
                  <span>{zReport.totalHT.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Total TVA collectée :</span>
                  <span>{zReport.totalTVA.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-300">
                  <span>Chiffre d'affaires Total TTC :</span>
                  <span>{zReport.totalTTC.toFixed(2)} €</span>
                </div>
              </div>

              {/* Payment methods breakdown */}
              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5 font-mono tabular-nums">
                <span className="font-bold text-slate-800 text-[11px] font-sans block mb-1">
                  Ventilation par mode de règlement :
                </span>
                <div className="flex justify-between text-slate-600">
                  <span>Carte Bancaire :</span>
                  <span>{zReport.breakdownByPayment.card.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Espèces en caisse :</span>
                  <span>{zReport.breakdownByPayment.cash.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Virements reçus :</span>
                  <span>{zReport.breakdownByPayment.transfer.toFixed(2)} €</span>
                </div>
              </div>

              {/* Cash drawer reconciliation */}
              <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 space-y-2 font-mono">
                <div className="flex justify-between text-blue-900">
                  <span>Fond de caisse initial :</span>
                  <span>{zReport.cashOpeningDrawer.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-blue-950">
                  <span>Espèces théoriques attendues :</span>
                  <span>{zReport.cashClosingExpected.toFixed(2)} €</span>
                </div>

                <div className="pt-2 border-t border-blue-200">
                  <label className="block text-blue-900 font-sans font-medium mb-1">
                    Comptage physique des espèces (€)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(Number(e.target.value))}
                    className="w-full p-2 font-bold text-sm rounded border border-blue-300 bg-white text-slate-900 font-mono"
                  />
                  <div className="flex justify-between text-[11px] text-blue-800 mt-1">
                    <span>Écart de caisse constaté :</span>
                    <span
                      className={`font-bold ${
                        actualCashInput - zReport.cashClosingExpected === 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {(actualCashInput - zReport.cashClosingExpected).toFixed(2)} €
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowZReportModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleCloseZReport}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
                >
                  Valider Clôture Z & Sceller le Registre
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
