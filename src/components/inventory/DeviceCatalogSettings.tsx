/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Edit2,
  Layers,
  Package,
  Plus,
  RotateCcw,
  Smartphone,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { DeviceCategoryNode, StockCategoryDef, StockType } from '@/src/types';
import { api } from '@/src/services/api';

interface DeviceCatalogSettingsProps {
  onUpdated?: () => void;
  initialSection?: 'devices' | 'stock_categories';
  initialStockType?: StockType;
}

export const DeviceCatalogSettings: React.FC<DeviceCatalogSettingsProps> = ({
  onUpdated,
  initialSection = 'devices',
  initialStockType = 'boutique',
}) => {
  const [section, setSection] = useState<'devices' | 'stock_categories'>(initialSection);
  const [stockTypeTab, setStockTypeTab] = useState<StockType>(initialStockType);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setStockTypeTab(initialStockType);
  }, [initialStockType]);

  // ------------------------------------------------------------------
  // 1. Device Taxonomy State (Catégories > Marques > Modèles)
  // ------------------------------------------------------------------
  const [taxonomy, setTaxonomy] = useState<DeviceCategoryNode[]>(() => api.getDeviceTaxonomy());
  const [selectedCategory, setSelectedCategory] = useState<string>(() => taxonomy[0]?.name || '');
  const [selectedBrand, setSelectedBrand] = useState<string>(
    () => taxonomy[0]?.brands[0]?.name || ''
  );

  const [newCategoryName, setNewCategoryName] = useState('');
  const [newBrandName, setNewBrandName] = useState('');
  const [newModelName, setNewModelName] = useState('');

  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');

  const [editingBrand, setEditingBrand] = useState<string | null>(null);
  const [editingBrandValue, setEditingBrandValue] = useState('');

  const [editingModel, setEditingModel] = useState<string | null>(null);
  const [editingModelValue, setEditingModelValue] = useState('');

  const [confirmDeleteCat, setConfirmDeleteCat] = useState<string | null>(null);
  const [confirmDeleteBrand, setConfirmDeleteBrand] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // ------------------------------------------------------------------
  // 2. Stock Categories State (Boutique & Atelier)
  // ------------------------------------------------------------------
  const [stockHierarchy, setStockHierarchy] = useState<StockCategoryDef[]>(() =>
    api.getStockCategoryHierarchy(stockTypeTab)
  );
  const [selectedStockCategory, setSelectedStockCategory] = useState<string>(
    () => api.getStockCategoryHierarchy(stockTypeTab)[0]?.name || ''
  );
  const [newStockCategoryName, setNewStockCategoryName] = useState('');
  const [newStockSubCategoryName, setNewStockSubCategoryName] = useState('');
  const [editingStockCat, setEditingStockCat] = useState<string | null>(null);
  const [editingStockCatValue, setEditingStockCatValue] = useState('');
  const [editingStockSub, setEditingStockSub] = useState<string | null>(null);
  const [editingStockSubValue, setEditingStockSubValue] = useState('');
  const [confirmDeleteStockCat, setConfirmDeleteStockCat] = useState<string | null>(null);

  useEffect(() => {
    const loaded = api.getStockCategoryHierarchy(stockTypeTab);
    setStockHierarchy(loaded);
    setSelectedStockCategory(loaded[0]?.name || '');
    setEditingStockCat(null);
    setEditingStockSub(null);
    setConfirmDeleteStockCat(null);
  }, [stockTypeTab]);

  const [toast, setToast] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  // Device Taxonomy helpers
  const applyTaxonomy = (next: DeviceCategoryNode[], nextCat?: string, nextBrand?: string) => {
    setTaxonomy(next);
    const resolvedCat =
      nextCat !== undefined
        ? nextCat
        : next.some((c) => c.name === selectedCategory)
          ? selectedCategory
          : next[0]?.name || '';
    setSelectedCategory(resolvedCat);

    const catNode = next.find((c) => c.name === resolvedCat);
    const resolvedBrand =
      nextBrand !== undefined
        ? nextBrand
        : catNode?.brands.some((b) => b.name === selectedBrand)
          ? selectedBrand
          : catNode?.brands[0]?.name || '';
    setSelectedBrand(resolvedBrand);

    onUpdated?.();
  };

  const activeCategoryNode = useMemo(
    () => taxonomy.find((c) => c.name === selectedCategory) || null,
    [taxonomy, selectedCategory]
  );

  const activeBrandNode = useMemo(
    () => activeCategoryNode?.brands.find((b) => b.name === selectedBrand) || null,
    [activeCategoryNode, selectedBrand]
  );

  const totals = useMemo(() => {
    const categoriesCount = taxonomy.length;
    const brandsCount = taxonomy.reduce((sum, c) => sum + c.brands.length, 0);
    const modelsCount = taxonomy.reduce(
      (sum, c) => sum + c.brands.reduce((bSum, b) => bSum + b.models.length, 0),
      0
    );
    return { categoriesCount, brandsCount, modelsCount };
  }, [taxonomy]);

  // Stock Category helpers
  const applyStockHierarchy = (next: StockCategoryDef[], nextSelectedCat?: string) => {
    const cloned = next.map((c) => ({ ...c, subCategories: [...c.subCategories] }));
    api.saveStockCategoryHierarchy(cloned, stockTypeTab);
    setStockHierarchy(cloned);
    const resolvedCat =
      nextSelectedCat !== undefined
        ? nextSelectedCat
        : cloned.some((c) => c.name === selectedStockCategory)
          ? selectedStockCategory
          : cloned[0]?.name || '';
    setSelectedStockCategory(resolvedCat);
    onUpdated?.();
  };

  const activeStockCategoryNode = useMemo(
    () => stockHierarchy.find((c) => c.name === selectedStockCategory) || null,
    [stockHierarchy, selectedStockCategory]
  );

  const stockTotals = useMemo(() => {
    const categoriesCount = stockHierarchy.length;
    const subCategoriesCount = stockHierarchy.reduce((sum, c) => sum + c.subCategories.length, 0);
    return { categoriesCount, subCategoriesCount };
  }, [stockHierarchy]);

  // Device Category CRUD
  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    const next = api.addDeviceCategory(trimmed);
    const matched = next.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())?.name || trimmed;
    setNewCategoryName('');
    applyTaxonomy(next, matched, '');
    showNotice(`Catégorie « ${matched} » ajoutée.`);
  };

  const handleSaveCategoryRename = (oldName: string) => {
    const trimmed = editingCatValue.trim();
    if (!trimmed) return;
    const next = api.renameDeviceCategory(oldName, trimmed);
    setEditingCat(null);
    applyTaxonomy(next, selectedCategory === oldName ? trimmed : undefined);
    showNotice(`Catégorie renommée en « ${trimmed} ».`);
  };

  const handleDeleteCategory = (catName: string) => {
    const next = api.deleteDeviceCategory(catName);
    setConfirmDeleteCat(null);
    applyTaxonomy(next);
    showNotice(`Catégorie « ${catName} » supprimée.`);
  };

  // Device Brand CRUD
  const handleAddBrand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoryNode) return;
    const trimmed = newBrandName.trim();
    if (!trimmed) return;
    const next = api.addDeviceBrand(activeCategoryNode.name, trimmed);
    setNewBrandName('');
    const catNode = next.find((c) => c.name === activeCategoryNode.name);
    const matchedBrand =
      catNode?.brands.find((b) => b.name.toLowerCase() === trimmed.toLowerCase())?.name || trimmed;
    applyTaxonomy(next, activeCategoryNode.name, matchedBrand);
    showNotice(`Marque « ${matchedBrand} » ajoutée dans ${activeCategoryNode.name}.`);
  };

  const handleSaveBrandRename = (oldBrand: string) => {
    if (!activeCategoryNode) return;
    const trimmed = editingBrandValue.trim();
    if (!trimmed) return;
    const next = api.renameDeviceBrand(activeCategoryNode.name, oldBrand, trimmed);
    setEditingBrand(null);
    applyTaxonomy(
      next,
      activeCategoryNode.name,
      selectedBrand === oldBrand ? trimmed : undefined
    );
    showNotice(`Marque renommée en « ${trimmed} ».`);
  };

  const handleDeleteBrand = (brandName: string) => {
    if (!activeCategoryNode) return;
    const next = api.deleteDeviceBrand(activeCategoryNode.name, brandName);
    setConfirmDeleteBrand(null);
    applyTaxonomy(next, activeCategoryNode.name);
    showNotice(`Marque « ${brandName} » retirée de ${activeCategoryNode.name}.`);
  };

  // Device Model CRUD
  const handleAddModel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoryNode || !activeBrandNode) return;
    const trimmed = newModelName.trim();
    if (!trimmed) return;
    const next = api.addDeviceModel(activeCategoryNode.name, activeBrandNode.name, trimmed);
    setNewModelName('');
    applyTaxonomy(next, activeCategoryNode.name, activeBrandNode.name);
    showNotice(`Modèle « ${trimmed} » ajouté.`);
  };

  const handleSaveModelRename = (oldModel: string) => {
    if (!activeCategoryNode || !activeBrandNode) return;
    const trimmed = editingModelValue.trim();
    if (!trimmed) return;
    const next = api.renameDeviceModel(
      activeCategoryNode.name,
      activeBrandNode.name,
      oldModel,
      trimmed
    );
    setEditingModel(null);
    applyTaxonomy(next, activeCategoryNode.name, activeBrandNode.name);
    showNotice(`Modèle renommé en « ${trimmed} ».`);
  };

  const handleDeleteModel = (modelName: string) => {
    if (!activeCategoryNode || !activeBrandNode) return;
    const next = api.deleteDeviceModel(activeCategoryNode.name, activeBrandNode.name, modelName);
    applyTaxonomy(next, activeCategoryNode.name, activeBrandNode.name);
    showNotice(`Modèle « ${modelName} » supprimé.`);
  };

  const handleResetDefaults = () => {
    const next = api.resetDeviceTaxonomy();
    setConfirmReset(false);
    applyTaxonomy(next, next[0]?.name || '', next[0]?.brands[0]?.name || '');
    showNotice('Catalogue matériel réinitialisé avec les valeurs par défaut.');
  };

  // Stock Category CRUD
  const handleAddStockCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStockCategoryName.trim();
    if (!trimmed) return;
    const next = api.addStockCategory(trimmed, stockTypeTab);
    const matched =
      next.find((c) => c.name.toLowerCase() === trimmed.toLowerCase())?.name || trimmed;
    setNewStockCategoryName('');
    setStockHierarchy(next);
    setSelectedStockCategory(matched);
    onUpdated?.();
    showNotice(`Catégorie « ${matched} » ajoutée.`);
  };

  const handleSaveStockCategoryRename = (oldName: string) => {
    const trimmed = editingStockCatValue.trim();
    if (!trimmed) return;
    const exists = stockHierarchy.some(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase() && c.name !== oldName
    );
    if (exists) {
      setEditingStockCat(null);
      showNotice(`La catégorie « ${trimmed} » existe déjà.`);
      return;
    }
    const next = stockHierarchy.map((c) =>
      c.name === oldName ? { ...c, name: trimmed } : c
    );
    setEditingStockCat(null);
    applyStockHierarchy(next, selectedStockCategory === oldName ? trimmed : undefined);
    showNotice(`Catégorie renommée en « ${trimmed} ».`);
  };

  const handleDeleteStockCategory = (catName: string) => {
    const next = api.deleteStockCategory(catName, stockTypeTab);
    setConfirmDeleteStockCat(null);
    setStockHierarchy(next);
    setSelectedStockCategory(
      selectedStockCategory === catName ? next[0]?.name || '' : selectedStockCategory
    );
    onUpdated?.();
    showNotice(`Catégorie « ${catName} » supprimée.`);
  };

  const handleAddStockSubCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStockCategoryNode) return;
    const trimmed = newStockSubCategoryName.trim();
    if (!trimmed) return;
    const next = api.addStockSubCategory(activeStockCategoryNode.name, trimmed, stockTypeTab);
    setNewStockSubCategoryName('');
    setStockHierarchy(next);
    onUpdated?.();
    showNotice(`Sous-catégorie « ${trimmed} » ajoutée.`);
  };

  const handleSaveStockSubCategoryRename = (oldSub: string) => {
    if (!activeStockCategoryNode) return;
    const trimmed = editingStockSubValue.trim();
    if (!trimmed) return;
    const next = stockHierarchy.map((c) => {
      if (c.name !== activeStockCategoryNode.name) return c;
      const updatedSubs = Array.from(
        new Set(c.subCategories.map((s) => (s === oldSub ? trimmed : s)))
      );
      return { ...c, subCategories: updatedSubs };
    });
    setEditingStockSub(null);
    applyStockHierarchy(next, activeStockCategoryNode.name);
    showNotice(`Sous-catégorie renommée en « ${trimmed} ».`);
  };

  const handleDeleteStockSubCategory = (subName: string) => {
    if (!activeStockCategoryNode) return;
    const next = api.deleteStockSubCategory(activeStockCategoryNode.name, subName, stockTypeTab);
    setStockHierarchy(next);
    onUpdated?.();
    showNotice(`Sous-catégorie « ${subName} » supprimée.`);
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Top Section Switcher: Matériel & Modèles vs Catégories Stock Boutique */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setSection('devices')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              section === 'devices'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Matériel, Marques &amp; Modèles</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('stock_categories')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              section === 'stock_categories'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>Catégories Stock Boutique &amp; Atelier</span>
          </button>
        </div>

        {section === 'stock_categories' && (
          <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setStockTypeTab('boutique')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                stockTypeTab === 'boutique'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>Stock Boutique</span>
            </button>
            <button
              type="button"
              onClick={() => setStockTypeTab('atelier')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                stockTypeTab === 'atelier'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Stock Atelier</span>
            </button>
          </div>
        )}
      </div>

      {section === 'devices' ? (
        <>
          {/* Header Banner */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Catégories de matériel, Marques &amp; Modèles liés
                </h3>
                <p className="text-slate-500 text-xs mt-0.5 leading-relaxed">
                  Organisez vos catégories (Console, Smartphone, PC Portable...) et associez à chacune ses marques et modèles pour les listes déroulantes en Prise en charge.
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                    {totals.categoriesCount} catégories
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                    {totals.brandsCount} marques liées
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                    {totals.modelsCount} modèles
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start md:self-center shrink-0">
              {confirmReset ? (
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg text-xs">
                  <span className="text-amber-900 font-medium">Réinitialiser tout ?</span>
                  <button
                    type="button"
                    onClick={handleResetDefaults}
                    className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded font-semibold"
                  >
                    Oui
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2 py-1 bg-white border border-slate-200 text-slate-600 rounded"
                  >
                    Non
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser par défaut</span>
                </button>
              )}
            </div>
          </div>

          {/* 3-Column Linked Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Column 1: Catégories */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-slate-700" />
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide">
                    1. Catégories
                  </h4>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {taxonomy.length}
                </span>
              </div>

              <form onSubmit={handleAddCategory} className="p-3 border-b border-slate-100 flex gap-2">
                <input
                  type="text"
                  placeholder="Nouvelle catégorie (ex: Drone)..."
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-lg border border-slate-300 bg-white focus:border-blue-600 outline-none"
                />
                <button
                  type="submit"
                  disabled={!newCategoryName.trim()}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto flex-1">
                {taxonomy.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucune catégorie. Ajoutez-en une ci-dessus.
                  </div>
                ) : (
                  taxonomy.map((cat) => {
                    const isSelected = cat.name === selectedCategory;
                    const isEditing = editingCat === cat.name;
                    const isDeleting = confirmDeleteCat === cat.name;

                    return (
                      <div
                        key={cat.name}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                          isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={editingCatValue}
                              onChange={(e) => setEditingCatValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveCategoryRename(cat.name);
                                } else if (e.key === 'Escape') {
                                  setEditingCat(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 text-xs p-1.5 rounded border border-blue-400 bg-white outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCategoryRename(cat.name)}
                              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCat(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCategory(cat.name);
                                setSelectedBrand(cat.brands[0]?.name || '');
                                setConfirmDeleteCat(null);
                                setConfirmDeleteBrand(null);
                              }}
                              className="flex-1 text-left flex items-center justify-between gap-2 min-w-0"
                            >
                              <span
                                className={`text-xs truncate ${
                                  isSelected ? 'font-bold text-blue-800' : 'font-medium text-slate-800'
                                }`}
                              >
                                {cat.name}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                                  isSelected
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {cat.brands.length}
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {isDeleting ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(cat.name)}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded"
                                  >
                                    Suppr.
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCat(null)}
                                    className="px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded"
                                  >
                                    Annuler
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCat(cat.name);
                                      setEditingCatValue(cat.name);
                                    }}
                                    className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                    title="Renommer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCat(cat.name)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                    title="Supprimer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 ${
                                      isSelected ? 'text-blue-600' : 'text-slate-300'
                                    }`}
                                  />
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Column 2: Marques liées */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Tag className="w-4 h-4 text-blue-600 shrink-0" />
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide truncate">
                    2. Marques {activeCategoryNode ? `(${activeCategoryNode.name})` : ''}
                  </h4>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {activeCategoryNode?.brands.length || 0}
                </span>
              </div>

              <form onSubmit={handleAddBrand} className="p-3 border-b border-slate-100 flex gap-2">
                <input
                  type="text"
                  disabled={!activeCategoryNode}
                  placeholder={
                    activeCategoryNode
                      ? `Nouvelle marque (${activeCategoryNode.name})...`
                      : 'Sélectionnez une catégorie'
                  }
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-lg border border-slate-300 bg-white focus:border-blue-600 outline-none disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!activeCategoryNode || !newBrandName.trim()}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto flex-1">
                {!activeCategoryNode ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Sélectionnez une catégorie à gauche.
                  </div>
                ) : activeCategoryNode.brands.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucune marque associée à « {activeCategoryNode.name} ».
                  </div>
                ) : (
                  activeCategoryNode.brands.map((br) => {
                    const isSelected = br.name === selectedBrand;
                    const isEditing = editingBrand === br.name;
                    const isDeleting = confirmDeleteBrand === br.name;

                    return (
                      <div
                        key={br.name}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                          isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={editingBrandValue}
                              onChange={(e) => setEditingBrandValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveBrandRename(br.name);
                                } else if (e.key === 'Escape') {
                                  setEditingBrand(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 text-xs p-1.5 rounded border border-blue-400 bg-white outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveBrandRename(br.name)}
                              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBrand(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBrand(br.name);
                                setConfirmDeleteBrand(null);
                              }}
                              className="flex-1 text-left flex items-center justify-between gap-2 min-w-0"
                            >
                              <span
                                className={`text-xs truncate ${
                                  isSelected ? 'font-bold text-blue-800' : 'font-medium text-slate-800'
                                }`}
                              >
                                {br.name}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                                  isSelected
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {br.models.length}
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {isDeleting ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBrand(br.name)}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded"
                                  >
                                    Suppr.
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBrand(null)}
                                    className="px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded"
                                  >
                                    Annuler
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBrand(br.name);
                                      setEditingBrandValue(br.name);
                                    }}
                                    className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                    title="Renommer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBrand(br.name)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                    title="Supprimer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 ${
                                      isSelected ? 'text-blue-600' : 'text-slate-300'
                                    }`}
                                  />
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Column 3: Modèles liés */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide truncate">
                    3. Modèles {activeBrandNode ? `(${activeBrandNode.name})` : ''}
                  </h4>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {activeBrandNode?.models.length || 0}
                </span>
              </div>

              <form onSubmit={handleAddModel} className="p-3 border-b border-slate-100 flex gap-2">
                <input
                  type="text"
                  disabled={!activeBrandNode}
                  placeholder={
                    activeBrandNode
                      ? `Nouveau modèle ${activeBrandNode.name}...`
                      : 'Sélectionnez une marque'
                  }
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-lg border border-slate-300 bg-white focus:border-blue-600 outline-none disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!activeBrandNode || !newModelName.trim()}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto flex-1">
                {!activeBrandNode ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Sélectionnez une marque au centre pour gérer ses modèles.
                  </div>
                ) : activeBrandNode.models.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucun modèle enregistré pour {activeBrandNode.name} ({activeCategoryNode?.name}).
                  </div>
                ) : (
                  activeBrandNode.models.map((mod) => {
                    const isEditing = editingModel === mod;
                    return (
                      <div
                        key={mod}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors"
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={editingModelValue}
                              onChange={(e) => setEditingModelValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveModelRename(mod);
                                } else if (e.key === 'Escape') {
                                  setEditingModel(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 text-xs p-1.5 rounded border border-blue-400 bg-white outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveModelRename(mod)}
                              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingModel(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-xs font-medium text-slate-800 truncate flex-1">
                              {mod}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingModel(mod);
                                  setEditingModelValue(mod);
                                }}
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                title="Renommer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteModel(mod)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Header Banner for Stock Boutique & Atelier Categories */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  stockTypeTab === 'boutique'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-600'
                }`}
              >
                {stockTypeTab === 'boutique' ? (
                  <Store className="w-5 h-5" />
                ) : (
                  <Package className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {stockTypeTab === 'boutique'
                    ? 'Catégories & Sous-catégories — Stock Boutique'
                    : 'Catégories & Sous-catégories — Stock Atelier'}
                </h3>
                <p className="text-slate-500 text-xs mt-0.5 leading-relaxed">
                  {stockTypeTab === 'boutique'
                    ? 'Gérez les rayons de vente boutique (Coques, Verres Trempés, Chargeurs, Audio, Câbles...) utilisés dans le Stock et la Caisse POS.'
                    : 'Gérez les familles de pièces détachées atelier (Écrans, Batteries, Connecteurs, Micro-soudure...).'}
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                    {stockTotals.categoriesCount} catégories
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">
                    {stockTotals.subCategoriesCount} sous-catégories
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 2-Column Stock Category + Subcategory Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Column 1: Catégories */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Tag className="w-4 h-4 text-slate-700" />
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide">
                    1. Catégories ({stockTypeTab === 'boutique' ? 'Boutique' : 'Atelier'})
                  </h4>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {stockHierarchy.length}
                </span>
              </div>

              <form onSubmit={handleAddStockCategory} className="p-3 border-b border-slate-100 flex gap-2">
                <input
                  type="text"
                  placeholder={
                    stockTypeTab === 'boutique'
                      ? 'Nouvelle catégorie boutique (ex: Montres, Bagagerie...)'
                      : 'Nouvelle catégorie atelier (ex: Micro-soudure...)'
                  }
                  value={newStockCategoryName}
                  onChange={(e) => setNewStockCategoryName(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-lg border border-slate-300 bg-white focus:border-emerald-600 outline-none"
                />
                <button
                  type="submit"
                  disabled={!newStockCategoryName.trim()}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto flex-1">
                {stockHierarchy.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucune catégorie. Ajoutez-en une ci-dessus.
                  </div>
                ) : (
                  stockHierarchy.map((cat) => {
                    const isSelected = cat.name === selectedStockCategory;
                    const isEditing = editingStockCat === cat.name;
                    const isDeleting = confirmDeleteStockCat === cat.name;

                    return (
                      <div
                        key={cat.name}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                          isSelected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={editingStockCatValue}
                              onChange={(e) => setEditingStockCatValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveStockCategoryRename(cat.name);
                                } else if (e.key === 'Escape') {
                                  setEditingStockCat(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 text-xs p-1.5 rounded border border-emerald-400 bg-white outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStockCategoryRename(cat.name)}
                              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingStockCat(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStockCategory(cat.name);
                                setConfirmDeleteStockCat(null);
                              }}
                              className="flex-1 text-left flex items-center justify-between gap-2 min-w-0"
                            >
                              <span
                                className={`text-xs truncate ${
                                  isSelected ? 'font-bold text-emerald-800' : 'font-medium text-slate-800'
                                }`}
                              >
                                {cat.name}
                              </span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                                  isSelected
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {cat.subCategories.length}
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {isDeleting ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStockCategory(cat.name)}
                                    className="px-2 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded"
                                  >
                                    Suppr.
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStockCat(null)}
                                    className="px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded"
                                  >
                                    Annuler
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingStockCat(cat.name);
                                      setEditingStockCatValue(cat.name);
                                    }}
                                    className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                    title="Renommer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStockCat(cat.name)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                    title="Supprimer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 ${
                                      isSelected ? 'text-emerald-600' : 'text-slate-300'
                                    }`}
                                  />
                                </>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Column 2: Sous-catégories */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 text-emerald-600 shrink-0" />
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wide truncate">
                    2. Sous-catégories {activeStockCategoryNode ? `(${activeStockCategoryNode.name})` : ''}
                  </h4>
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {activeStockCategoryNode?.subCategories.length || 0}
                </span>
              </div>

              <form onSubmit={handleAddStockSubCategory} className="p-3 border-b border-slate-100 flex gap-2">
                <input
                  type="text"
                  disabled={!activeStockCategoryNode}
                  placeholder={
                    activeStockCategoryNode
                      ? `Nouvelle sous-catégorie (${activeStockCategoryNode.name})...`
                      : 'Sélectionnez une catégorie'
                  }
                  value={newStockSubCategoryName}
                  onChange={(e) => setNewStockSubCategoryName(e.target.value)}
                  className="flex-1 text-xs p-2 rounded-lg border border-slate-300 bg-white focus:border-emerald-600 outline-none disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!activeStockCategoryNode || !newStockSubCategoryName.trim()}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </form>

              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto flex-1">
                {!activeStockCategoryNode ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Sélectionnez une catégorie à gauche.
                  </div>
                ) : activeStockCategoryNode.subCategories.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Aucune sous-catégorie pour « {activeStockCategoryNode.name} ».
                  </div>
                ) : (
                  activeStockCategoryNode.subCategories.map((sub) => {
                    const isEditing = editingStockSub === sub;
                    return (
                      <div
                        key={sub}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors"
                      >
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={editingStockSubValue}
                              onChange={(e) => setEditingStockSubValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveStockSubCategoryRename(sub);
                                } else if (e.key === 'Escape') {
                                  setEditingStockSub(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 text-xs p-1.5 rounded border border-emerald-400 bg-white outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStockSubCategoryRename(sub)}
                              className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-700"
                              title="Valider"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingStockSub(null)}
                              className="p-1.5 bg-slate-200 text-slate-700 rounded hover:bg-slate-300"
                              title="Annuler"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-xs font-medium text-slate-800 truncate flex-1">
                              {sub}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStockSub(sub);
                                  setEditingStockSubValue(sub);
                                }}
                                className="p-1 text-slate-400 hover:text-blue-600 rounded"
                                title="Renommer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStockSubCategory(sub)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                                title="Supprimer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white border border-slate-700 px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};
