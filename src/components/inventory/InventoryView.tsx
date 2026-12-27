/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { InventoryItem, StockType, StockCategoryDef } from '@/src/types';
import { api } from '@/src/services/api';
import { PaginationBar } from '@/src/components/common/PaginationBar';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  ForgeSegmentedTabs,
  ForgeReveal,
} from '@/src/components/ui';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  ArrowRightLeft,
  Edit2,
  X,
  MapPin,
  ShieldCheck,
  ShieldAlert,
  Tag,
  Trash2,
  Sparkles,
  Filter,
  Layers,
  CornerDownRight,
  RotateCcw,
  ChevronDown,
  Smartphone,
  Cpu,
  ArrowDownUp,
  TrendingUp,
} from 'lucide-react';
import { StockMovementsModal } from './StockMovementsModal';
import { StockValuationModal } from './StockValuationModal';
import { DeviceCatalogSettings } from './DeviceCatalogSettings';
import { SmartReplenishmentModal } from './SmartReplenishmentModal';

interface InventoryViewProps {
  onStockUpdated: () => void;
}

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const parseMoneyInput = (raw: string): number | null => {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  if (normalized === '' || normalized === '.') return 0;
  if (!/^\d*\.?\d*$/.test(normalized)) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
};

interface InventoryPricingFieldsProps {
  buyPriceHT: number;
  sellPriceHT: number;
  tvaRate: number;
  detailedTvaLabels?: boolean;
  onChange: (patch: { buyPriceHT?: number; sellPriceHT?: number; tvaRate?: number }) => void;
}

const InventoryPricingFields: React.FC<InventoryPricingFieldsProps> = ({
  buyPriceHT,
  sellPriceHT,
  tvaRate,
  detailedTvaLabels = false,
  onChange,
}) => {
  const safeTva = Number.isFinite(tvaRate) ? tvaRate : 20;
  const factor = 1 + safeTva / 100;

  const [buyMode, setBuyMode] = useState<'ht' | 'ttc'>('ht');
  const [sellMode, setSellMode] = useState<'ht' | 'ttc'>('ht');

  const [buyHtText, setBuyHtText] = useState(() => String(round2(buyPriceHT || 0)));
  const [buyTtcText, setBuyTtcText] = useState(() => round2((buyPriceHT || 0) * factor).toFixed(2));
  const [sellHtText, setSellHtText] = useState(() => String(round2(sellPriceHT || 0)));
  const [sellTtcText, setSellTtcText] = useState(() => round2((sellPriceHT || 0) * factor).toFixed(2));

  const handleBuyHtChange = (raw: string) => {
    const val = parseMoneyInput(raw);
    if (val === null) return;
    setBuyMode('ht');
    setBuyHtText(raw);
    const ht = round2(val);
    setBuyTtcText(raw.trim() === '' ? '' : round2(ht * factor).toFixed(2));
    onChange({ buyPriceHT: ht });
  };

  const handleBuyTtcChange = (raw: string) => {
    const val = parseMoneyInput(raw);
    if (val === null) return;
    setBuyMode('ttc');
    setBuyTtcText(raw);
    const ht = round2(val / factor);
    setBuyHtText(raw.trim() === '' ? '' : ht.toFixed(2));
    onChange({ buyPriceHT: ht });
  };

  const handleSellHtChange = (raw: string) => {
    const val = parseMoneyInput(raw);
    if (val === null) return;
    setSellMode('ht');
    setSellHtText(raw);
    const ht = round2(val);
    setSellTtcText(raw.trim() === '' ? '' : round2(ht * factor).toFixed(2));
    onChange({ sellPriceHT: ht });
  };

  const handleSellTtcChange = (raw: string) => {
    const val = parseMoneyInput(raw);
    if (val === null) return;
    setSellMode('ttc');
    setSellTtcText(raw);
    const ht = round2(val / factor);
    setSellHtText(raw.trim() === '' ? '' : ht.toFixed(2));
    onChange({ sellPriceHT: ht });
  };

  const handleTvaChange = (nextTva: number) => {
    const nextFactor = 1 + nextTva / 100;
    const patch: { buyPriceHT?: number; sellPriceHT?: number; tvaRate: number } = {
      tvaRate: nextTva,
    };

    if (buyMode === 'ttc') {
      const ttc = parseMoneyInput(buyTtcText) ?? 0;
      const nextHt = round2(ttc / nextFactor);
      setBuyHtText(buyTtcText.trim() === '' ? '' : nextHt.toFixed(2));
      patch.buyPriceHT = nextHt;
    } else {
      const ht = parseMoneyInput(buyHtText) ?? 0;
      setBuyTtcText(buyHtText.trim() === '' ? '' : round2(ht * nextFactor).toFixed(2));
    }

    if (sellMode === 'ttc') {
      const ttc = parseMoneyInput(sellTtcText) ?? 0;
      const nextHt = round2(ttc / nextFactor);
      setSellHtText(sellTtcText.trim() === '' ? '' : nextHt.toFixed(2));
      patch.sellPriceHT = nextHt;
    } else {
      const ht = parseMoneyInput(sellHtText) ?? 0;
      setSellTtcText(sellHtText.trim() === '' ? '' : round2(ht * nextFactor).toFixed(2));
    }

    onChange(patch);
  };

  return (
    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-700">
          Tarification HT / TTC (calcul automatique)
        </span>
        <div className="flex items-center gap-2">
          <label className="text-slate-600 text-[11px]">Taux TVA</label>
          <select
            value={safeTva}
            onChange={(e) => handleTvaChange(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white font-mono text-xs"
          >
            <option value={20}>{detailedTvaLabels ? '20% (Normal)' : '20%'}</option>
            <option value={10}>{detailedTvaLabels ? '10% (Intermédiaire)' : '10%'}</option>
            <option value={5.5}>{detailedTvaLabels ? '5.5% (Réduit)' : '5.5%'}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-600">Prix Achat HT (€)</label>
            {buyMode === 'ttc' && (
              <span className="text-[10px] font-medium text-emerald-700">Auto</span>
            )}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={buyHtText}
            onChange={(e) => handleBuyHtChange(e.target.value)}
            placeholder="0.00"
            className={`w-full p-2 rounded-md border bg-white font-mono tabular-nums ${
              buyMode === 'ttc' ? 'border-emerald-200 text-slate-700' : 'border-slate-300 text-slate-900'
            }`}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-600">Prix Achat TTC (€)</label>
            {buyMode === 'ht' && (
              <span className="text-[10px] font-medium text-emerald-700">Auto</span>
            )}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={buyTtcText}
            onChange={(e) => handleBuyTtcChange(e.target.value)}
            placeholder="0.00"
            className={`w-full p-2 rounded-md border bg-white font-mono tabular-nums ${
              buyMode === 'ht' ? 'border-emerald-200 text-slate-700' : 'border-slate-300 text-slate-900'
            }`}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-600">Prix Vente HT (€)</label>
            {sellMode === 'ttc' && (
              <span className="text-[10px] font-medium text-emerald-700">Auto</span>
            )}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={sellHtText}
            onChange={(e) => handleSellHtChange(e.target.value)}
            placeholder="0.00"
            className={`w-full p-2 rounded-md border bg-white font-mono tabular-nums ${
              sellMode === 'ttc' ? 'border-emerald-200 text-slate-700' : 'border-slate-300 text-slate-900'
            }`}
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-600">Prix Vente TTC (€)</label>
            {sellMode === 'ht' && (
              <span className="text-[10px] font-medium text-emerald-700">Auto</span>
            )}
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={sellTtcText}
            onChange={(e) => handleSellTtcChange(e.target.value)}
            placeholder="0.00"
            className={`w-full p-2 rounded-md border bg-white font-mono tabular-nums ${
              sellMode === 'ht' ? 'border-emerald-200 text-slate-700' : 'border-slate-300 text-slate-900'
            }`}
          />
        </div>
      </div>
    </div>
  );
};

export const InventoryView: React.FC<InventoryViewProps> = ({ onStockUpdated }) => {
  const inventory = api.getInventory();
  const [activeStockType, setActiveStockType] = useState<StockType>('atelier');
  
  // 3-Tier Cascading Filter State: Catégorie -> Marque (Sous-catégorie 1) -> Modèle (Sous-catégorie 2)
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [selectedModel, setSelectedModel] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setPage(1);
  }, [activeStockType, selectedCategory, selectedBrand, selectedModel, searchQuery]);

  // Modals & UI States
  const [showAddModal, setShowAddModal] = useState(false);
  const [showMovementsModal, setShowMovementsModal] = useState(false);
  const [showValuationModal, setShowValuationModal] = useState(false);
  const [showDeviceCatalogModal, setShowDeviceCatalogModal] = useState(false);
  const [showReplenishmentModal, setShowReplenishmentModal] = useState(false);
  const [, setVersion] = useState(0);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

  // Custom inputs for Add modal
  const [customCategoryInput, setCustomCategoryInput] = useState(false);
  const [customBrandInput, setCustomBrandInput] = useState(false);
  const [customModelInput, setCustomModelInput] = useState(false);

  // Custom inputs for Edit modal
  const [customEditCategoryInput, setCustomEditCategoryInput] = useState(false);
  const [customEditBrandInput, setCustomEditBrandInput] = useState(false);
  const [customEditModelInput, setCustomEditModelInput] = useState(false);

  const itemsInStock = inventory.filter((i) => i.stockType === activeStockType);

  // 1. Categories list
  const rawCategories = api.getStockCategories(activeStockType);
  const allCategories = Array.from(
    new Set([...rawCategories, ...itemsInStock.map((i) => i.category).filter(Boolean)])
  );

  // 2. Brands list (Sous-catégorie 1 : Apple, Samsung, Nintendo, Sony, etc.)
  const rawBrands = api.getBrands();
  const allBrands = Array.from(
    new Set([
      'Apple',
      'Samsung',
      'Nintendo',
      'Sony',
      'Xiaomi',
      'Lenovo',
      'Microsoft',
      'Asus',
      'Universel',
      ...rawBrands,
      ...itemsInStock.map((i) => i.brand || i.subCategory).filter(Boolean) as string[],
    ])
  );

  // 3. Models list (Sous-catégorie 2 : iPhone 12, Samsung A26, Switch Lite, PS5...)
  const getModelsForBrand = (brandName: string): string[] => {
    const rawCatalogModels = api.getModels(brandName !== 'all' ? brandName : undefined);
    const inStockModels = itemsInStock
      .filter((i) => (brandName === 'all' ? true : (i.brand || i.subCategory) === brandName))
      .map((i) => i.model)
      .filter(Boolean) as string[];

    // Ensure user examples are always ready to select
    const presetExamples: Record<string, string[]> = {
      Apple: ['iPhone 12', 'iPhone 12 Pro', 'iPhone 13', 'iPhone 14', 'iPhone 15 Pro', 'iPad Air 5', 'MacBook Air M2'],
      Samsung: ['Samsung Galaxy A26', 'Galaxy A54 5G', 'Galaxy S23', 'Galaxy S24 Ultra', 'Galaxy Tab S9'],
      Nintendo: ['Switch Lite', 'Switch OLED', 'Switch Standard V2'],
      Sony: ['PlayStation 5', 'PlayStation 5 Slim', 'PlayStation 4 Pro', 'Xperia 1 V'],
      Lenovo: ['ThinkPad T14', 'ThinkPad P14s', 'IdeaPad 3'],
      Microsoft: ['Xbox Series X', 'Xbox Series S', 'Surface Pro 9'],
      Xiaomi: ['Redmi Note 13 Pro', 'Xiaomi 14', 'Poco X6 Pro'],
      Universel: ['Tous appareils', 'Accessoires Universels'],
    };

    const extras = brandName !== 'all' && presetExamples[brandName] ? presetExamples[brandName] : [];
    return Array.from(new Set([...extras, ...rawCatalogModels, ...inStockModels]));
  };

  const availableModels = getModelsForBrand(selectedBrand);

  // Low stock notice & smart reorder count
  const lowStockItems = inventory.filter((i) => i.quantity <= i.minThreshold);
  const reorderCount = api
    .getStockReplenishmentSuggestions()
    .filter((s) => s.recommendedOrderQty > 0).length;

  // 3-Tier Filtered Display List
  const displayedItems = itemsInStock.filter((item) => {
    // 1. Catégorie filter
    if (selectedCategory !== 'all' && item.category !== selectedCategory) {
      return false;
    }
    // 2. Marque filter (Sous-catégorie 1)
    const itemBrand = item.brand || item.subCategory;
    if (selectedBrand !== 'all' && itemBrand !== selectedBrand) {
      return false;
    }
    // 3. Modèle filter (Sous-catégorie 2)
    if (selectedModel !== 'all' && item.model !== selectedModel) {
      return false;
    }
    // Search query across all fields
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = item.name.toLowerCase().includes(q);
      const matchSku = item.sku.toLowerCase().includes(q);
      const matchBarcode = item.barcode.includes(q);
      const matchCategory = item.category.toLowerCase().includes(q);
      const matchBrand = itemBrand ? itemBrand.toLowerCase().includes(q) : false;
      const matchModel = item.model ? item.model.toLowerCase().includes(q) : false;
      const matchSupplier = item.supplier.toLowerCase().includes(q);
      const matchShelf = item.locationShelf ? item.locationShelf.toLowerCase().includes(q) : false;
      if (!matchName && !matchSku && !matchBarcode && !matchCategory && !matchBrand && !matchModel && !matchSupplier && !matchShelf) {
        return false;
      }
    }
    return true;
  });

  // Reset all filters
  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedBrand('all');
    setSelectedModel('all');
    setSearchQuery('');
  };

  // Default selection for New Item form
  const defaultCat = allCategories[0] || 'Écrans & Dalles';
  const defaultBrand = 'Apple';
  const defaultModel = 'iPhone 12';

  const [newItem, setNewItem] = useState({
    name: '',
    sku: '',
    barcode: '',
    category: defaultCat,
    subCategory: defaultBrand,
    brand: defaultBrand,
    model: defaultModel,
    stockType: 'atelier' as StockType,
    quantity: 10,
    minThreshold: 3,
    maxThreshold: undefined as number | undefined,
    leadTimeDays: undefined as number | undefined,
    buyPriceHT: 10,
    sellPriceHT: 25,
    tvaRate: 20 as 20 | 10 | 5.5,
    supplier: 'Grossiste Tech FR',
    locationShelf: 'Tiroir A-01',
    warrantyMonths: 12,
    warrantyTerms: 'Garantie atelier 12 mois pièces & MO',
  });

  const handleCreateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name.trim() || !newItem.sku.trim()) {
      alert('Veuillez renseigner le nom et le SKU de l\'article.');
      return;
    }

    const payload = {
      ...newItem,
      brand: newItem.brand || newItem.subCategory,
      subCategory: newItem.subCategory || newItem.brand,
    };

    api.createInventoryItem(payload);
    if (payload.brand && payload.model) {
      api.addModel(payload.model, payload.brand);
    }
    if (payload.brand) {
      api.addBrand(payload.brand);
    }

    setShowAddModal(false);
    setNewItem({
      name: '',
      sku: '',
      barcode: '',
      category: defaultCat,
      subCategory: defaultBrand,
      brand: defaultBrand,
      model: defaultModel,
      stockType: activeStockType,
      quantity: 10,
      minThreshold: 3,
      maxThreshold: undefined,
      leadTimeDays: undefined,
      buyPriceHT: 10,
      sellPriceHT: 25,
      tvaRate: 20,
      supplier: 'Grossiste Tech FR',
      locationShelf: 'Tiroir A-01',
      warrantyMonths: activeStockType === 'boutique' ? 24 : 12,
      warrantyTerms: activeStockType === 'boutique' ? 'Garantie légale de conformité 2 ans' : 'Garantie atelier 12 mois pièces & MO',
    });
    onStockUpdated();
  };

  const handleUpdateItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const updated = {
      ...editingItem,
      brand: editingItem.brand || editingItem.subCategory,
      subCategory: editingItem.subCategory || editingItem.brand,
    };
    api.updateInventoryItem(editingItem.id, updated);
    if (updated.brand && updated.model) {
      api.addModel(updated.model, updated.brand);
    }
    setEditingItem(null);
    onStockUpdated();
  };

  const handleQuickQtyChange = (itemId: string, delta: number) => {
    const item = inventory.find((i) => i.id === itemId);
    if (!item) return;
    const newQty = Math.max(0, item.quantity + delta);
    api.updateInventoryItem(itemId, { quantity: newQty });
    onStockUpdated();
  };

  const handleTransferStockType = (itemId: string) => {
    const item = inventory.find((i) => i.id === itemId);
    if (!item) return;
    const targetType: StockType = item.stockType === 'atelier' ? 'boutique' : 'atelier';
    api.updateInventoryItem(itemId, { stockType: targetType });
    onStockUpdated();
  };

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <PageHeader
        tab="inventory"
        icon={<Package className="w-5 h-5 text-slate-900" />}
        actions={
           <>
            <button
              type="button"
              onClick={() => setShowDeviceCatalogModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-50/50 hover:bg-emerald-100/60 active:scale-[0.985] text-emerald-800 border border-emerald-200/60 text-xs font-semibold rounded-xl shadow-2xs transition-all duration-150 min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
              title="Gérer les catégories de matériel, marques et modèles"
            >
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>Catégories &amp; Matériel</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMovementsModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-50/50 hover:bg-amber-100/60 active:scale-[0.985] text-amber-800 border border-amber-200/60 text-xs font-semibold rounded-xl shadow-2xs transition-all duration-150 min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
              title="Consulter l'historique des mouvements de stock"
            >
              <ArrowDownUp className="w-4 h-4 text-amber-600" />
              <span>Mouvements</span>
            </button>

            <button
              type="button"
              onClick={() => setShowValuationModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50/50 hover:bg-blue-100/60 active:scale-[0.985] text-blue-800 border border-blue-200/60 text-xs font-semibold rounded-xl shadow-2xs transition-all duration-150 min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
              title="Consulter la valorisation financière du stock"
            >
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <span>Valorisation</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReplenishmentModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-violet-50/60 hover:bg-violet-100/70 active:scale-[0.985] text-violet-800 border border-violet-200/70 text-xs font-semibold rounded-xl shadow-2xs transition-all duration-150 min-h-[40px] cursor-pointer whitespace-nowrap shrink-0"
              title="Analyser les ventes et réparations pour suggérer les seuils min/max et préparer le réassort fournisseur"
            >
              <Sparkles className="w-4 h-4 text-violet-600" />
              <span>Réassort intelligent</span>
              {reorderCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-violet-100 text-violet-800 border border-violet-200/80">
                  {reorderCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setNewItem({
                  ...newItem,
                  stockType: activeStockType,
                  category: allCategories[0] || 'Écrans & Dalles',
                  brand: 'Apple',
                  subCategory: 'Apple',
                  model: 'iPhone 12',
                  warrantyMonths: activeStockType === 'boutique' ? 24 : 12,
                  warrantyTerms: activeStockType === 'boutique' ? 'Garantie légale de conformité 2 ans' : 'Garantie atelier 12 mois pièces & MO',
                });
                setShowAddModal(true);
              }}
              className="btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Nouvel Article Stock</span>
            </button>
          </>
        }
      />

      {/* TOP FILTER BAR: SWITCHER + RECHERCHE + GÉRER + 3 LISTES DÉROULANTES CASCADES */}
      <ForgeReveal delay={0.04} className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5">
        {/* Row: [Stock Atelier | Stock Boutique] + [Barre de Recherche] + [Bouton Gérer] */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          {/* Dual Stock Switcher Tabs (Stock Atelier / Stock Boutique) - avant la barre de recherche */}
          <ForgeSegmentedTabs
            layoutId="inventory-stock-type-tabs"
            value={activeStockType}
            onChange={(next) => {
              setActiveStockType(next);
              handleResetFilters();
            }}
            className="shrink-0"
            options={[
              {
                value: 'atelier',
                icon: <Package className="w-3.5 h-3.5 text-slate-700" />,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>Stock Atelier</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono tabular-nums">
                      {inventory.filter((i) => i.stockType === 'atelier').length}
                    </span>
                  </span>
                ),
              },
              {
                value: 'boutique',
                icon: <Package className="w-3.5 h-3.5 text-slate-700" />,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>Stock Boutique</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono tabular-nums">
                      {inventory.filter((i) => i.stockType === 'boutique').length}
                    </span>
                  </span>
                ),
              },
            ]}
          />

          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Rechercher par nom, SKU, code-barres, catégorie, marque, modèle (ex: iPhone 12, Samsung A26, Switch Lite, Écran, Port HDMI...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 transition-all placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-600 rounded-md"
                title="Effacer la recherche"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3 Cascading Dropdowns: Catégorie -> Marque (Sous-catégorie 1) -> Modèle (Sous-catégorie 2) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center pt-1 border-t border-slate-100">
          {/* Label Indicator */}
          <div className="md:col-span-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 select-none">
            <Filter className="w-4 h-4 text-slate-700 shrink-0" />
            <span>FILTRES :</span>
          </div>

          {/* 1. Liste Déroulante : Catégorie */}
          <div className="md:col-span-3">
            <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              1. Catégorie
            </label>
            <div className="relative">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  Toutes les catégories ({itemsInStock.length})
                </option>
                {allCategories.map((cat) => {
                  const count = itemsInStock.filter((i) => i.category === cat).length;
                  return (
                    <option key={cat} value={cat}>
                      {cat} ({count})
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-2.5" />
            </div>
          </div>

          {/* 2. Liste Déroulante : Marque / Fabricant (Sous-Catégorie 1) */}
          <div className="md:col-span-3">
            <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              2. Marque / Fabricant
            </label>
            <div className="relative">
              <select
                value={selectedBrand}
                onChange={(e) => {
                  setSelectedBrand(e.target.value);
                  setSelectedModel('all'); // Reset model when brand changes
                }}
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  Toutes les marques
                  {selectedCategory !== 'all' ? ` (${itemsInStock.filter((i) => i.category === selectedCategory).length})` : ''}
                </option>
                {allBrands.map((brand) => {
                  const count = itemsInStock.filter((i) => {
                    if (selectedCategory !== 'all' && i.category !== selectedCategory) return false;
                    return (i.brand || i.subCategory) === brand;
                  }).length;
                  return (
                    <option key={brand} value={brand}>
                      {brand} ({count})
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-2.5" />
            </div>
          </div>

          {/* 3. Liste Déroulante : Modèle précis (Sous-Catégorie 2) */}
          <div className="md:col-span-3">
            <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              3. Modèle d'appareil
            </label>
            <div className="relative">
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  Tous les modèles
                  {selectedBrand !== 'all' ? ` (${selectedBrand})` : ''}
                </option>
                {availableModels.map((model) => {
                  const count = itemsInStock.filter((i) => {
                    if (selectedCategory !== 'all' && i.category !== selectedCategory) return false;
                    if (selectedBrand !== 'all' && (i.brand || i.subCategory) !== selectedBrand) return false;
                    return i.model === model;
                  }).length;
                  return (
                    <option key={model} value={model}>
                      ↳ {model} ({count})
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-2.5" />
            </div>
          </div>

          {/* Boutons Actions : Effacer Filtres */}
          <div className="md:col-span-1 flex items-center justify-end pt-4 md:pt-0">
            {(selectedCategory !== 'all' || selectedBrand !== 'all' || selectedModel !== 'all' || searchQuery) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100/80 border border-rose-200/80 transition-colors"
                title="Effacer tous les filtres"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Effacer</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Filters Badges & Breadcrumb */}
        {(selectedCategory !== 'all' || selectedBrand !== 'all' || selectedModel !== 'all' || searchQuery) && (
          <div className="pt-2 border-t border-slate-100 flex items-center gap-2 flex-wrap text-xs">
            <span className="text-slate-500 font-medium text-[11px]">Filtre(s) actif(s) :</span>

            {selectedCategory !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-900 border border-slate-200">
                <Tag className="w-3 h-3 text-slate-600" />
                <span>Catégorie : {selectedCategory}</span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="hover:text-slate-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {selectedBrand !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-900 border border-slate-200">
                <Cpu className="w-3 h-3 text-slate-600" />
                <span>Marque : {selectedBrand}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBrand('all');
                    setSelectedModel('all');
                  }}
                  className="hover:text-slate-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {selectedModel !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-900 border border-slate-200">
                <Smartphone className="w-3 h-3 text-slate-600" />
                <span>Modèle : {selectedModel}</span>
                <button
                  type="button"
                  onClick={() => setSelectedModel('all')}
                  className="hover:text-slate-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {searchQuery && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                <span>« {searchQuery} »</span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="hover:text-slate-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            <span className="text-slate-400 font-mono text-[11px] ml-auto">
              {displayedItems.length} article{displayedItems.length > 1 ? 's' : ''} trouvé{displayedItems.length > 1 ? 's' : ''}
            </span>
          </div>
        )}
      </ForgeReveal>



      {/* Stock Alerts Notice */}
      {lowStockItems.length > 0 && (
        <div className="p-4 bg-amber-50/60 border border-amber-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-900 space-y-1 min-w-0">
              <span className="font-bold">
                {lowStockItems.length} article(s) sous le seuil d'alerte de réapprovisionnement :
              </span>
              <div className="flex flex-wrap gap-2 pt-0.5">
                {lowStockItems.map((item) => (
                  <span
                    key={item.id}
                    className="font-medium bg-white/80 px-2 py-0.5 rounded border border-amber-200/80 font-mono"
                  >
                    {item.name} ({item.quantity} restant(s) / seuil {item.minThreshold}
                    {item.maxThreshold ? ` · max ${item.maxThreshold}` : ''})
                  </span>
                ))}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowReplenishmentModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-violet-50/80 hover:bg-violet-100/80 text-violet-800 border border-violet-200/80 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-600" />
            <span>Préparer le réassort</span>
          </button>
        </div>
      )}

      {/* Inventory Table with 3-Tier Classification */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Désignation / SKU</th>
                <th className="py-3 px-4">Catégorie &gt; Marque &gt; Modèle</th>
                <th className="py-3 px-4">Garantie</th>
                <th className="py-3 px-4">Emplacement / Fournisseur</th>
                <th className="py-3 px-4 text-right">Achat HT</th>
                <th className="py-3 px-4 text-right">Vente HT</th>
                <th className="py-3 px-4 text-right">TVA</th>
                <th className="py-3 px-4 text-right font-bold">Vente TTC</th>
                <th className="py-3 px-4 text-center">Quantité</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {displayedItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 font-sans">
                    <Package className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-medium text-slate-600">Aucun article ne correspond à votre sélection</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {selectedCategory !== 'all' || selectedBrand !== 'all' || selectedModel !== 'all'
                        ? 'Modifiez les listes déroulantes de Catégorie, Marque ou Modèle pour voir plus d\'articles.'
                        : 'Modifiez votre recherche ou ajoutez un nouvel article.'}
                    </p>
                    {(selectedCategory !== 'all' || selectedBrand !== 'all' || selectedModel !== 'all' || searchQuery) && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="mt-3 px-4 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition-colors"
                      >
                        Réinitialiser tous les filtres
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                displayedItems.slice((page - 1) * pageSize, page * pageSize).map((item) => {
                  const isLow = item.quantity <= item.minThreshold;
                  const months = item.warrantyMonths ?? (item.stockType === 'boutique' ? 24 : 12);
                  const itemBrand = item.brand || item.subCategory || 'Universel';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                      {/* Item Name & SKU */}
                      <td className="py-3 px-4 font-sans">
                        <div className="font-semibold text-slate-900 text-xs">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5">
                          <span>SKU: {item.sku}</span>
                          <span>·</span>
                          <span>EAN: {item.barcode}</span>
                        </div>
                      </td>

                      {/* 3-Tier Classification Badges: Catégorie > Marque > Modèle */}
                      <td className="py-3 px-4 font-sans text-slate-600">
                        <div className="space-y-1">
                          {/* 1. Catégorie badge */}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedCategory(item.category)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                                selectedCategory === item.category
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200/60'
                              }`}
                              title={`Filtrer par catégorie "${item.category}"`}
                            >
                              <Tag className="w-2.5 h-2.5" />
                              <span>{item.category}</span>
                            </button>

                            {/* 2. Marque badge */}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBrand(itemBrand);
                                setSelectedModel('all');
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                selectedBrand === itemBrand
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200/60'
                              }`}
                              title={`Filtrer par marque "${itemBrand}"`}
                            >
                              <span>{itemBrand}</span>
                            </button>
                          </div>

                          {/* 3. Modèle précis badge */}
                          {item.model && (
                            <div className="flex items-center gap-1 text-[11px] font-medium">
                              <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBrand(itemBrand);
                                  setSelectedModel(item.model || 'all');
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] transition-colors ${
                                  selectedModel === item.model
                                    ? 'bg-slate-900 text-white font-bold'
                                    : 'bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200/60 font-semibold'
                                }`}
                                title={`Filtrer par modèle "${item.model}"`}
                              >
                                <Smartphone className="w-2.5 h-2.5" />
                                <span>{item.model}</span>
                              </button>
                            </div>
                          )}

                          {item.compatibility && item.compatibility.length > 0 && (
                            <div className="text-[10px] text-slate-400 truncate max-w-xs pt-0.5">
                              Compat : {item.compatibility.join(', ')}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Warranty Column */}
                      <td className="py-3 px-4 font-sans">
                        {months === 0 ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              <ShieldAlert className="w-3 h-3 text-slate-400" />
                              <span>Sans garantie</span>
                            </span>
                            {item.warrantyTerms && (
                              <div className="text-[10px] text-slate-400 truncate max-w-[140px] mt-0.5" title={item.warrantyTerms}>
                                {item.warrantyTerms}
                              </div>
                            )}
                          </div>
                        ) : months >= 24 ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-50 text-slate-900 border border-slate-200">
                              <ShieldCheck className="w-3 h-3 text-slate-700 shrink-0" />
                              <span>{months} mois ({Math.round(months / 12)} ans)</span>
                            </span>
                            {item.warrantyTerms && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[140px] mt-0.5" title={item.warrantyTerms}>
                                {item.warrantyTerms}
                              </div>
                            )}
                          </div>
                        ) : months >= 12 ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-50 text-slate-900 border border-slate-200">
                              <ShieldCheck className="w-3 h-3 text-slate-700 shrink-0" />
                              <span>{months} mois (1 an)</span>
                            </span>
                            {item.warrantyTerms && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[140px] mt-0.5" title={item.warrantyTerms}>
                                {item.warrantyTerms}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-50 text-slate-900 border border-slate-200">
                              <ShieldCheck className="w-3 h-3 text-slate-700 shrink-0" />
                              <span>{months} mois</span>
                            </span>
                            {item.warrantyTerms && (
                              <div className="text-[10px] text-slate-500 truncate max-w-[140px] mt-0.5" title={item.warrantyTerms}>
                                {item.warrantyTerms}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Shelf & Supplier */}
                      <td className="py-3 px-4 font-sans text-slate-600">
                        {item.locationShelf && (
                          <div className="flex items-center gap-1 text-slate-700 font-mono text-[11px]">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            <span>{item.locationShelf}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-400">{item.supplier}</div>
                      </td>

                      {/* Buy Price HT */}
                      <td className="py-3 px-4 text-right text-slate-600">
                        {item.buyPriceHT.toFixed(2)} €
                      </td>

                      {/* Sell Price HT */}
                      <td className="py-3 px-4 text-right font-medium text-slate-900">
                        {item.sellPriceHT.toFixed(2)} €
                      </td>

                      {/* TVA Rate */}
                      <td className="py-3 px-4 text-right text-slate-500">
                        {item.tvaRate}%
                      </td>

                      {/* Sell Price TTC */}
                      <td className="py-3 px-4 text-right font-bold text-slate-900">
                        {item.sellPriceTTC.toFixed(2)} €
                      </td>

                      {/* Quantity with quick +/- buttons */}
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center gap-1.5 p-1 rounded-md bg-slate-100">
                          <button
                            type="button"
                            onClick={() => handleQuickQtyChange(item.id, -1)}
                            className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shadow-2xs"
                          >
                            -
                          </button>
                          <span
                            className={`min-w-8 font-bold text-xs ${
                              isLow ? 'text-slate-900' : 'text-slate-900'
                            }`}
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleQuickQtyChange(item.id, 1)}
                            className="w-5 h-5 rounded bg-white hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shadow-2xs"
                          >
                            +
                          </button>
                        </div>
                        {isLow ? (
                          <span className="block text-[9px] font-sans text-amber-800 font-semibold mt-0.5">
                            Alerte Seuil ({item.minThreshold}
                            {item.maxThreshold ? ` / max ${item.maxThreshold}` : ''})
                          </span>
                        ) : item.maxThreshold ? (
                          <span className="block text-[9px] font-sans text-slate-400 mt-0.5">
                            min {item.minThreshold} · max {item.maxThreshold}
                          </span>
                        ) : null}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right font-sans">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title={`Transférer vers ${item.stockType === 'atelier' ? 'Boutique' : 'Atelier'}`}
                            onClick={() => handleTransferStockType(item.id)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <ArrowRightLeft className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            title="Modifier l'article"
                            onClick={() => setEditingItem(item)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          pageSize={pageSize}
          totalItems={displayedItems.length}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          itemLabel="articles"
        />
      </div>

      {/* Add Item Modal with 3-Tier Classification */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-xl my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Ajouter un Article ({newItem.stockType === 'atelier' ? 'Stock Atelier' : 'Stock Boutique'})
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateItem} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Désignation de la pièce / produit *</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Écran OLED iPhone 12 Original Reconditionné"
                  value={newItem.name}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Code SKU *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: ATK-IPH12-OLED"
                    value={newItem.sku}
                    onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Code-barres / EAN13</label>
                  <input
                    type="text"
                    placeholder="ex: 3760288190012"
                    value={newItem.barcode}
                    onChange={(e) => setNewItem({ ...newItem, barcode: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              {/* 3-Tier Classification: Catégorie + Marque + Modèle */}
              <div className="p-3.5 bg-slate-50/90 rounded-xl border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-700" />
                  <span>Arborescence de Classification (Catégorie &gt; Marque &gt; Modèle)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* 1. Catégorie */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">1. Catégorie *</label>
                      <button
                        type="button"
                        onClick={() => setCustomCategoryInput(!customCategoryInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customCategoryInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customCategoryInput ? (
                      <input
                        type="text"
                        required
                        placeholder="ex: Écrans, Connecteurs..."
                        value={newItem.category}
                        onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                        autoFocus
                      />
                    ) : (
                      <select
                        value={newItem.category}
                        onChange={(e) => {
                          if (e.target.value === '__NEW__') {
                            setCustomCategoryInput(true);
                            setNewItem({ ...newItem, category: '' });
                          } else {
                            setNewItem({ ...newItem, category: e.target.value });
                          }
                        }}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        {allCategories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                        <option value="__NEW__">+ Nouvelle catégorie...</option>
                      </select>
                    )}
                  </div>

                  {/* 2. Marque (Sous-catégorie 1) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">2. Marque *</label>
                      <button
                        type="button"
                        onClick={() => setCustomBrandInput(!customBrandInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customBrandInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customBrandInput ? (
                      <input
                        type="text"
                        required
                        placeholder="ex: Apple, Samsung..."
                        value={newItem.brand}
                        onChange={(e) => setNewItem({ ...newItem, brand: e.target.value, subCategory: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                      />
                    ) : (
                      <select
                        value={newItem.brand}
                        onChange={(e) => {
                          if (e.target.value === '__NEW__') {
                            setCustomBrandInput(true);
                            setNewItem({ ...newItem, brand: '', subCategory: '' });
                          } else {
                            const b = e.target.value;
                            const mList = getModelsForBrand(b);
                            setNewItem({
                              ...newItem,
                              brand: b,
                              subCategory: b,
                              model: mList[0] || newItem.model,
                            });
                          }
                        }}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        {allBrands.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                        <option value="__NEW__">+ Nouvelle marque...</option>
                      </select>
                    )}
                  </div>

                  {/* 3. Modèle précis (Sous-catégorie 2) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">3. Modèle précis *</label>
                      <button
                        type="button"
                        onClick={() => setCustomModelInput(!customModelInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customModelInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customModelInput ? (
                      <input
                        type="text"
                        required
                        placeholder="ex: iPhone 12, Switch Lite..."
                        value={newItem.model}
                        onChange={(e) => setNewItem({ ...newItem, model: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                      />
                    ) : (
                      <select
                        value={newItem.model}
                        onChange={(e) => {
                          if (e.target.value === '__NEW__') {
                            setCustomModelInput(true);
                            setNewItem({ ...newItem, model: '' });
                          } else {
                            setNewItem({ ...newItem, model: e.target.value });
                          }
                        }}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        {getModelsForBrand(newItem.brand).map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                        <option value="__NEW__">+ Nouveau modèle...</option>
                      </select>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Emplacement Rayon / Tiroir</label>
                  <input
                    type="text"
                    placeholder="ex: Tiroir AT-04"
                    value={newItem.locationShelf}
                    onChange={(e) => setNewItem({ ...newItem, locationShelf: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Fournisseur</label>
                  <input
                    type="text"
                    placeholder="ex: MobileScreen Direct, ConsoleParts..."
                    value={newItem.supplier}
                    onChange={(e) => setNewItem({ ...newItem, supplier: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <InventoryPricingFields
                key={`add-${showAddModal ? 'open' : 'closed'}`}
                buyPriceHT={newItem.buyPriceHT}
                sellPriceHT={newItem.sellPriceHT}
                tvaRate={newItem.tvaRate}
                detailedTvaLabels
                onChange={(patch) =>
                  setNewItem((prev) => ({
                    ...prev,
                    ...(patch.buyPriceHT !== undefined ? { buyPriceHT: patch.buyPriceHT } : {}),
                    ...(patch.sellPriceHT !== undefined ? { sellPriceHT: patch.sellPriceHT } : {}),
                    ...(patch.tvaRate !== undefined ? { tvaRate: patch.tvaRate as 20 | 10 | 5.5 } : {}),
                  }))
                }
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Quantité initiale</label>
                  <input
                    type="number"
                    min="0"
                    value={newItem.quantity}
                    onChange={(e) => setNewItem({ ...newItem, quantity: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Seuil min</label>
                  <input
                    type="number"
                    min="0"
                    value={newItem.minThreshold}
                    onChange={(e) => setNewItem({ ...newItem, minThreshold: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Seuil max (opt.)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Auto"
                    value={newItem.maxThreshold ?? ''}
                    onChange={(e) =>
                      setNewItem({
                        ...newItem,
                        maxThreshold: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Délai livr. (j)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Défaut"
                    value={newItem.leadTimeDays ?? ''}
                    onChange={(e) =>
                      setNewItem({
                        ...newItem,
                        leadTimeDays: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Garantie */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-slate-700" />
                  <span>Garantie Pièce & Produit ({newItem.stockType === 'atelier' ? 'Atelier SAV' : 'Vente Boutique'})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Durée de garantie</label>
                    <select
                      value={newItem.warrantyMonths}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        let terms = newItem.warrantyTerms;
                        if (m === 0) terms = 'Consommable - Sans garantie';
                        else if (m === 3) terms = 'Garantie 3 mois atelier';
                        else if (m === 6) terms = 'Garantie 6 mois cycles / batterie';
                        else if (m === 12) terms = 'Garantie atelier 12 mois pièces & MO';
                        else if (m === 24) terms = 'Garantie légale de conformité 2 ans';
                        else if (m === 36) terms = 'Garantie constructeur 3 ans';
                        setNewItem({ ...newItem, warrantyMonths: m, warrantyTerms: terms });
                      }}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                    >
                      <option value={0}>0 mois (Sans garantie / Consommable)</option>
                      <option value={3}>3 mois (Occasion / Réparation simple)</option>
                      <option value={6}>6 mois (Batteries & Alimentation)</option>
                      <option value={12}>12 mois (1 an - Standard Réparation Atelier)</option>
                      <option value={24}>24 mois (2 ans - Vente Boutique / Neuf)</option>
                      <option value={36}>36 mois (3 ans - Garantie Premium Constructeur)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Mentions & Conditions</label>
                    <input
                      type="text"
                      placeholder="ex: Garantie 12 mois hors casse & oxydation"
                      value={newItem.warrantyTerms}
                      onChange={(e) => setNewItem({ ...newItem, warrantyTerms: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-white bg-slate-900 hover:bg-slate-800 rounded-lg font-medium transition-colors"
                >
                  Enregistrer l'Article
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Item Modal with 3-Tier Classification */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-xl my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Modifier l'Article ({editingItem.sku})
              </h2>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateItem} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Désignation</label>
                <input
                  type="text"
                  required
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Code SKU *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.sku}
                    onChange={(e) => setEditingItem({ ...editingItem, sku: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Code-barres / EAN13</label>
                  <input
                    type="text"
                    value={editingItem.barcode}
                    onChange={(e) => setEditingItem({ ...editingItem, barcode: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              {/* 3-Tier Classification Edit */}
              <div className="p-3.5 bg-slate-50/90 rounded-xl border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-700" />
                  <span>Arborescence (Catégorie &gt; Marque &gt; Modèle)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {/* Catégorie */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">1. Catégorie *</label>
                      <button
                        type="button"
                        onClick={() => setCustomEditCategoryInput(!customEditCategoryInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customEditCategoryInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customEditCategoryInput ? (
                      <input
                        type="text"
                        required
                        value={editingItem.category}
                        onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                      />
                    ) : (
                      <select
                        value={editingItem.category}
                        onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        {allCategories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Marque */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">2. Marque *</label>
                      <button
                        type="button"
                        onClick={() => setCustomEditBrandInput(!customEditBrandInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customEditBrandInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customEditBrandInput ? (
                      <input
                        type="text"
                        required
                        value={editingItem.brand || editingItem.subCategory || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, brand: e.target.value, subCategory: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                      />
                    ) : (
                      <select
                        value={editingItem.brand || editingItem.subCategory || 'Apple'}
                        onChange={(e) => {
                          const b = e.target.value;
                          const mList = getModelsForBrand(b);
                          setEditingItem({
                            ...editingItem,
                            brand: b,
                            subCategory: b,
                            model: mList[0] || editingItem.model,
                          });
                        }}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        {allBrands.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Modèle */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-semibold text-slate-700">3. Modèle précis *</label>
                      <button
                        type="button"
                        onClick={() => setCustomEditModelInput(!customEditModelInput)}
                        className="text-[10px] text-slate-700 hover:text-slate-900 font-semibold"
                      >
                        {customEditModelInput ? 'Liste' : '+ Créer'}
                      </button>
                    </div>
                    {customEditModelInput ? (
                      <input
                        type="text"
                        required
                        value={editingItem.model || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, model: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-400 bg-white text-slate-900 font-medium"
                      />
                    ) : (
                      <select
                        value={editingItem.model || ''}
                        onChange={(e) => setEditingItem({ ...editingItem, model: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      >
                        <option value="">(Sélectionner modèle)</option>
                        {getModelsForBrand(editingItem.brand || editingItem.subCategory || 'Apple').map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Affectation Stock</label>
                  <select
                    value={editingItem.stockType}
                    onChange={(e) => setEditingItem({ ...editingItem, stockType: e.target.value as StockType })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                  >
                    <option value="atelier">Stock Atelier (Pièces Réparation)</option>
                    <option value="boutique">Stock Boutique (Vente Comptoir)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Emplacement Rayon / Tiroir</label>
                  <input
                    type="text"
                    value={editingItem.locationShelf || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, locationShelf: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Fournisseur</label>
                  <input
                    type="text"
                    value={editingItem.supplier}
                    onChange={(e) => setEditingItem({ ...editingItem, supplier: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Modèles Compatibles</label>
                  <input
                    type="text"
                    placeholder="ex: iPhone 12, iPhone 12 Pro"
                    value={editingItem.compatibility ? editingItem.compatibility.join(', ') : ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        compatibility: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <InventoryPricingFields
                key={`edit-${editingItem.id}`}
                buyPriceHT={editingItem.buyPriceHT}
                sellPriceHT={editingItem.sellPriceHT}
                tvaRate={editingItem.tvaRate}
                onChange={(patch) =>
                  setEditingItem((prev) => (prev ? { ...prev, ...patch } : prev))
                }
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Quantité en Stock</label>
                  <input
                    type="number"
                    value={editingItem.quantity}
                    onChange={(e) => setEditingItem({ ...editingItem, quantity: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Seuil min</label>
                  <input
                    type="number"
                    min="0"
                    value={editingItem.minThreshold}
                    onChange={(e) => setEditingItem({ ...editingItem, minThreshold: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Seuil max (opt.)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Auto"
                    value={editingItem.maxThreshold ?? ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        maxThreshold: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Délai livr. (j)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Défaut"
                    value={editingItem.leadTimeDays ?? ''}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        leadTimeDays: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              {/* Garantie */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-slate-700" />
                  <span>Garantie Pièce & Produit ({editingItem.stockType === 'atelier' ? 'Atelier SAV' : 'Vente Boutique'})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Durée de garantie</label>
                    <select
                      value={editingItem.warrantyMonths ?? (editingItem.stockType === 'boutique' ? 24 : 12)}
                      onChange={(e) => {
                        const m = Number(e.target.value);
                        let terms = editingItem.warrantyTerms;
                        if (m === 0) terms = 'Consommable - Sans garantie';
                        else if (m === 3) terms = 'Garantie 3 mois atelier';
                        else if (m === 6) terms = 'Garantie 6 mois cycles / batterie';
                        else if (m === 12) terms = 'Garantie atelier 12 mois pièces & MO';
                        else if (m === 24) terms = 'Garantie légale de conformité 2 ans';
                        else if (m === 36) terms = 'Garantie constructeur 3 ans';
                        setEditingItem({ ...editingItem, warrantyMonths: m, warrantyTerms: terms });
                      }}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                    >
                      <option value={0}>0 mois (Sans garantie / Consommable)</option>
                      <option value={3}>3 mois (Occasion / Réparation simple)</option>
                      <option value={6}>6 mois (Batteries & Alimentation)</option>
                      <option value={12}>12 mois (1 an - Standard Réparation Atelier)</option>
                      <option value={24}>24 mois (2 ans - Vente Boutique / Neuf)</option>
                      <option value={36}>36 mois (3 ans - Garantie Premium Constructeur)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Mentions & Conditions</label>
                    <input
                      type="text"
                      placeholder="ex: Garantie 12 mois pièces & MO"
                      value={editingItem.warrantyTerms || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, warrantyTerms: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-white bg-slate-900 hover:bg-slate-800 rounded-lg font-medium transition-colors"
                >
                  Mettre à jour
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Mouvements de stock */}
      <StockMovementsModal
        isOpen={showMovementsModal}
        onClose={() => setShowMovementsModal(false)}
        inventory={inventory}
      />

      {/* Modal: Valorisation du stock */}
      <StockValuationModal
        isOpen={showValuationModal}
        onClose={() => setShowValuationModal(false)}
        inventory={inventory}
      />

      {/* Modal: Catégories & Matériel */}
      {showDeviceCatalogModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-50 rounded-2xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-slate-900">Catégories &amp; Matériel</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDeviceCatalogModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              <DeviceCatalogSettings
                initialSection={activeStockType === 'boutique' ? 'stock_categories' : 'devices'}
                initialStockType={activeStockType}
                onUpdated={() => {
                  setVersion((v) => v + 1);
                  onStockUpdated();
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Réapprovisionnement intelligent */}
      <SmartReplenishmentModal
        isOpen={showReplenishmentModal}
        onClose={() => setShowReplenishmentModal(false)}
        defaultStockType="all"
        onStockUpdated={() => {
          setVersion((v) => v + 1);
          onStockUpdated();
        }}
      />
    </div>
  );
};
