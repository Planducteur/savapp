/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { InventoryItem, StockType, StockCategoryDef } from '@/src/types';
import { api } from '@/src/services/api';
import { PaginationBar } from '@/src/components/common/PaginationBar';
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

interface InventoryViewProps {
  onStockUpdated: () => void;
}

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
  const [showManageModal, setShowManageModal] = useState(false);
  const [showMovementsModal, setShowMovementsModal] = useState(false);
  const [showValuationModal, setShowValuationModal] = useState(false);
  const [showDeviceCatalogModal, setShowDeviceCatalogModal] = useState(false);
  const [manageTab, setManageTab] = useState<'categories' | 'brandsModels'>('brandsModels');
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

  // Management inputs
  const [newCatInput, setNewCatInput] = useState('');
  const [newBrandInput, setNewBrandInput] = useState('');
  const [newModelInput, setNewModelInput] = useState<{ [brand: string]: string }>({});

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

  // Low stock notice
  const lowStockItems = inventory.filter((i) => i.quantity <= i.minThreshold);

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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Package className="w-5 h-5 text-indigo-600" />
            <span>Gestion du Stock</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDeviceCatalogModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-200/90 rounded-xl text-xs font-semibold shadow-2xs transition-colors"
            title="Gérer les catégories de matériel, marques et modèles"
          >
            <Layers className="w-4 h-4 text-blue-600" />
            <span>Catégories &amp; Matériel</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMovementsModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-200/90 rounded-xl text-xs font-semibold shadow-2xs transition-colors"
            title="Consulter l'historique des mouvements de stock"
          >
            <ArrowDownUp className="w-4 h-4 text-indigo-600" />
            <span>Mouvements</span>
          </button>

          <button
            type="button"
            onClick={() => setShowValuationModal(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border border-slate-200/90 rounded-xl text-xs font-semibold shadow-2xs transition-colors"
            title="Consulter la valorisation financière du stock"
          >
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span>Valorisation</span>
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
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Nouvel Article Stock</span>
          </button>
        </div>
      </div>

      {/* TOP FILTER BAR: SWITCHER + RECHERCHE + GÉRER + 3 LISTES DÉROULANTES CASCADES */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5">
        {/* Row: [Stock Atelier | Stock Boutique] + [Barre de Recherche] + [Bouton Gérer] */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          {/* Dual Stock Switcher Tabs (Stock Atelier / Stock Boutique) - avant la barre de recherche */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200/60 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveStockType('atelier');
                handleResetFilters();
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
                activeStockType === 'atelier'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-indigo-600" />
              <span>Stock Atelier</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono tabular-nums">
                {inventory.filter((i) => i.stockType === 'atelier').length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveStockType('boutique');
                handleResetFilters();
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all ${
                activeStockType === 'boutique'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-emerald-600" />
              <span>Stock Boutique</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 font-mono tabular-nums">
                {inventory.filter((i) => i.stockType === 'boutique').length}
              </span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Rechercher par nom, SKU, code-barres, catégorie, marque, modèle (ex: iPhone 12, Samsung A26, Switch Lite, Écran, Port HDMI...)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all placeholder:text-slate-400"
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

          {/* Bouton Gérer Catégories / Marques / Modèles - après la barre de recherche */}
          <button
            type="button"
            onClick={() => setShowManageModal(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition-colors shrink-0 whitespace-nowrap"
          >
            <Layers className="w-4 h-4 text-indigo-600" />
            <span>Gérer Catégories / Marques / Modèles</span>
          </button>
        </div>

        {/* 3 Cascading Dropdowns: Catégorie -> Marque (Sous-catégorie 1) -> Modèle (Sous-catégorie 2) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center pt-1 border-t border-slate-100">
          {/* Label Indicator */}
          <div className="md:col-span-2 flex items-center gap-1.5 text-xs font-bold text-slate-700 select-none">
            <Filter className="w-4 h-4 text-indigo-600 shrink-0" />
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
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  📁 Toutes les catégories ({itemsInStock.length})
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
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  🏷️ Toutes les marques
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
                className="w-full text-xs py-2 pl-3 pr-8 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-white focus:bg-white text-slate-800 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all appearance-none cursor-pointer"
              >
                <option value="all">
                  📱 Tous les modèles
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
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                <Tag className="w-3 h-3 text-indigo-500" />
                <span>Catégorie : {selectedCategory}</span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className="hover:text-indigo-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {selectedBrand !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                <Cpu className="w-3 h-3 text-blue-500" />
                <span>Marque : {selectedBrand}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBrand('all');
                    setSelectedModel('all');
                  }}
                  className="hover:text-blue-900 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {selectedModel !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                <Smartphone className="w-3 h-3 text-violet-500" />
                <span>Modèle : {selectedModel}</span>
                <button
                  type="button"
                  onClick={() => setSelectedModel('all')}
                  className="hover:text-violet-900 ml-0.5"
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
      </div>



      {/* Stock Alerts Notice */}
      {lowStockItems.length > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <span className="font-bold">
              {lowStockItems.length} article(s) sous le seuil d'alerte de réapprovisionnement :
            </span>
            <div className="flex flex-wrap gap-2 pt-0.5">
              {lowStockItems.map((item) => (
                <span
                  key={item.id}
                  className="font-medium bg-amber-100/80 px-2 py-0.5 rounded border border-amber-300 font-mono"
                >
                  {item.name} ({item.quantity} restant(s) / seuil {item.minThreshold})
                </span>
              ))}
            </div>
          </div>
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
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/60'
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
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200/60'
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
                                    ? 'bg-violet-600 text-white font-bold'
                                    : 'bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-200/60 font-semibold'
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
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                              <ShieldCheck className="w-3 h-3 text-purple-600 shrink-0" />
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
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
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
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                              <ShieldCheck className="w-3 h-3 text-blue-600 shrink-0" />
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
                              isLow ? 'text-amber-800' : 'text-slate-900'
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
                        {isLow && (
                          <span className="block text-[9px] font-sans text-amber-700 font-semibold mt-0.5">
                            Alerte Seuil ({item.minThreshold})
                          </span>
                        )}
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
                  <Layers className="w-4 h-4 text-indigo-600" />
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Prix Achat HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newItem.buyPriceHT}
                    onChange={(e) => setNewItem({ ...newItem, buyPriceHT: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Prix Vente HT (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newItem.sellPriceHT}
                    onChange={(e) => setNewItem({ ...newItem, sellPriceHT: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Taux TVA</label>
                  <select
                    value={newItem.tvaRate}
                    onChange={(e) => setNewItem({ ...newItem, tvaRate: Number(e.target.value) as 20 | 10 | 5.5 })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  >
                    <option value={20}>20% (Normal)</option>
                    <option value={10}>10% (Intermédiaire)</option>
                    <option value={5.5}>5.5% (Réduit)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Quantité initiale en stock</label>
                  <input
                    type="number"
                    min="0"
                    value={newItem.quantity}
                    onChange={(e) => setNewItem({ ...newItem, quantity: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Seuil d'alerte stock</label>
                  <input
                    type="number"
                    min="1"
                    value={newItem.minThreshold}
                    onChange={(e) => setNewItem({ ...newItem, minThreshold: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Garantie */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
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
                  className="px-4 py-2 text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg font-medium transition-colors"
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
                  <Layers className="w-4 h-4 text-indigo-600" />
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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
                        className="text-[10px] text-indigo-600 hover:text-indigo-800 font-semibold"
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
                        className="w-full p-2 rounded-md border border-indigo-400 bg-white text-slate-900 font-medium"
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

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Prix Achat HT</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.buyPriceHT}
                    onChange={(e) => setEditingItem({ ...editingItem, buyPriceHT: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Prix Vente HT</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItem.sellPriceHT}
                    onChange={(e) => setEditingItem({ ...editingItem, sellPriceHT: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Taux TVA</label>
                  <select
                    value={editingItem.tvaRate}
                    onChange={(e) => setEditingItem({ ...editingItem, tvaRate: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  >
                    <option value={20}>20%</option>
                    <option value={10}>10%</option>
                    <option value={5.5}>5.5%</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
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
                  <label className="block text-slate-600 mb-1">Seuil Alerte</label>
                  <input
                    type="number"
                    value={editingItem.minThreshold}
                    onChange={(e) => setEditingItem({ ...editingItem, minThreshold: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              {/* Garantie */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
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
                  className="px-4 py-2 text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg font-medium transition-colors"
                >
                  Mettre à jour
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category / Brand / Model Management Modal */}
      {showManageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Gestion des Catégories, Marques & Modèles
                  </h2>
                  <p className="text-xs text-slate-500">
                    Structurez la hiérarchie à 3 niveaux : Catégorie &gt; Marque &gt; Modèle
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowManageModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/50 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sub-nav Tabs */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2">
              <button
                type="button"
                onClick={() => setManageTab('brandsModels')}
                className={`flex items-center gap-2 py-2.5 px-4 text-xs font-bold border-b-2 transition-colors ${
                  manageTab === 'brandsModels'
                    ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Marques & Modèles d'appareils ({allBrands.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setManageTab('categories')}
                className={`flex items-center gap-2 py-2.5 px-4 text-xs font-bold border-b-2 transition-colors ${
                  manageTab === 'categories'
                    ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-lg'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Tag className="w-4 h-4" />
                <span>Catégories de Pièces ({allCategories.length})</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto text-xs">
              {manageTab === 'brandsModels' ? (
                <div className="space-y-4">
                  {/* Add Brand Form */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex gap-2">
                    <input
                      type="text"
                      placeholder="Ajouter une nouvelle marque (ex: Google, Huawei, Dyson...)"
                      value={newBrandInput}
                      onChange={(e) => setNewBrandInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newBrandInput.trim()}
                      onClick={() => {
                        api.addBrand(newBrandInput.trim());
                        setNewBrandInput('');
                        setVersion((v) => v + 1);
                      }}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajouter Marque</span>
                    </button>
                  </div>

                  {/* Brands & their Models Tree */}
                  <div className="space-y-3">
                    {allBrands.map((b) => {
                      const mList = getModelsForBrand(b);
                      const curVal = newModelInput[b] || '';
                      return (
                        <div key={b} className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
                          <div className="flex items-center justify-between p-3 bg-slate-50 border-b border-slate-200">
                            <div className="flex items-center gap-2 font-bold text-slate-900 text-xs">
                              <Cpu className="w-4 h-4 text-blue-600" />
                              <span>{b}</span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                {mList.length} modèle{mList.length > 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>

                          <div className="p-3 space-y-2.5">
                            {/* Models chips */}
                            <div className="flex flex-wrap gap-1.5">
                              {mList.map((m) => (
                                <span
                                  key={m}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 text-slate-800 border border-slate-200"
                                >
                                  <Smartphone className="w-3 h-3 text-slate-400" />
                                  <span>{m}</span>
                                </span>
                              ))}
                            </div>

                            {/* Add model to brand */}
                            <div className="flex gap-2 pt-1">
                              <input
                                type="text"
                                placeholder={`Ajouter un modèle à ${b} (ex: iPhone 12, Switch Lite...)`}
                                value={curVal}
                                onChange={(e) =>
                                  setNewModelInput({ ...newModelInput, [b]: e.target.value })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (curVal.trim()) {
                                      api.addModel(curVal.trim(), b);
                                      setNewModelInput({ ...newModelInput, [b]: '' });
                                      setVersion((v) => v + 1);
                                    }
                                  }
                                }}
                                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                              <button
                                type="button"
                                disabled={!curVal.trim()}
                                onClick={() => {
                                  api.addModel(curVal.trim(), b);
                                  setNewModelInput({ ...newModelInput, [b]: '' });
                                  setVersion((v) => v + 1);
                                }}
                                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Ajouter</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Add Category Form */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex gap-2">
                    <input
                      type="text"
                      placeholder="Ajouter une nouvelle catégorie de pièce (ex: Micro-soudure, Diagnostic...)"
                      value={newCatInput}
                      onChange={(e) => setNewCatInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newCatInput.trim()}
                      onClick={() => {
                        api.addStockCategory(newCatInput.trim(), activeStockType);
                        setNewCatInput('');
                        setVersion((v) => v + 1);
                      }}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-semibold disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ajouter Catégorie</span>
                    </button>
                  </div>

                  {/* Categories list */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {allCategories.map((cat) => {
                      const count = itemsInStock.filter((i) => i.category === cat).length;
                      return (
                        <div
                          key={cat}
                          className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <Tag className="w-3.5 h-3.5 text-indigo-500" />
                            <span className="font-semibold text-slate-800">{cat}</span>
                          </div>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {count} art.
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end px-6 py-3.5 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowManageModal(false)}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              >
                Fermer
              </button>
            </div>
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
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center">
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
                onUpdated={() => {
                  setVersion((v) => v + 1);
                  onStockUpdated();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
