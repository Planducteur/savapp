/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Client, DeviceCategory, DeviceBrand, SAVTicket } from '@/src/types';
import { api } from '@/src/services/api';
import { PatternLock } from '@/src/components/common/PatternLock';
import {
  ClientSearchAndQuickCreate,
  ClientSearchAndQuickCreateHandle,
} from '@/src/components/common/ClientSearchAndQuickCreate';
import {
  X,
  Check,
  Grid3X3,
  KeyRound,
  AlertCircle,
} from 'lucide-react';

interface IntakeModalProps {
  onClose: () => void;
  onTicketCreated: (ticket: SAVTicket) => void;
}

export const IntakeModal: React.FC<IntakeModalProps> = ({ onClose, onTicketCreated }) => {
  const [clients, setClients] = useState<Client[]>(() => api.getClients());

  useEffect(() => {
    const handleStorage = () => {
      const updated = api.getClients();
      setClients(updated);
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Categories, Brands & Models from linked hierarchical catalog
  const [categories, setCategories] = useState<string[]>(() => api.getCategories());
  const initialCat = categories[0] || 'Console';
  const [category, setCategory] = useState<string>(initialCat);
  const [brands, setBrands] = useState<string[]>(() => api.getBrands(initialCat));
  const initialBrand = api.getBrands(initialCat)[0] || '';
  const [brand, setBrand] = useState<string>(initialBrand);
  const [modelList, setModelList] = useState<string[]>(() => api.getModels(initialBrand, initialCat));
  const [model, setModel] = useState<string>(() => api.getModels(initialBrand, initialCat)[0] || '');
  const [accessoriesList, setAccessoriesList] = useState<string[]>(() => api.getAccessories());

  // Quick addition states
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showAddCategory, setShowAddCategory] = useState(false);

  const [newBrandName, setNewBrandName] = useState('');
  const [showAddBrand, setShowAddBrand] = useState(false);

  const [newAccessoryName, setNewAccessoryName] = useState('');
  const [showAddAccessory, setShowAddAccessory] = useState(false);

  // Client Selection & Search
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const clientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Device extra states
  const [showAddModel, setShowAddModel] = useState(false);
  const [newModelName, setNewModelName] = useState('');
  const [serialNumber, setSerialNumber] = useState('');

  // Unlock mode: PIN vs Pattern Lock vs None (Default to none)
  const [unlockType, setUnlockType] = useState<'pin' | 'pattern' | 'none'>('none');
  const [passcode, setPasscode] = useState('');
  const [patternSequence, setPatternSequence] = useState<number[]>([]);
  const [patternSvg, setPatternSvg] = useState<string>('');

  // Aesthetic conditions catalog & dropdown
  const [aestheticConditionsList, setAestheticConditionsList] = useState<string[]>(() =>
    api.getAestheticConditions()
  );
  const [aestheticCondition, setAestheticCondition] = useState<string>("Rayures d'usage normales");
  const [showAddAestheticCondition, setShowAddAestheticCondition] = useState(false);
  const [newAestheticConditionName, setNewAestheticConditionName] = useState('');
  const [accessoriesLeft, setAccessoriesLeft] = useState<string[]>(["Câble d'alimentation"]);

  // Issue & Pricing
  const [reportedProblem, setReportedProblem] = useState('');
  const [symptomInput, setSymptomInput] = useState('');
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [urgency, setUrgency] = useState<'standard' | 'express' | 'urgent'>('standard');

  // Prise en charge 20€ par défaut & Acompte 0€ par défaut
  const [intakeFee, setIntakeFee] = useState<number>(20);
  const [depositPaid, setDepositPaid] = useState<number>(0);

  const toggleAccessory = (acc: string) => {
    if (accessoriesLeft.includes(acc)) {
      setAccessoriesLeft(accessoriesLeft.filter((a) => a !== acc));
    } else {
      setAccessoriesLeft([...accessoriesLeft, acc]);
    }
  };

  useEffect(() => {
    const syncTaxonomy = () => {
      const nextCats = api.getCategories();
      setCategories(nextCats);
      const activeCat = nextCats.includes(category) ? category : nextCats[0] || '';
      if (activeCat !== category) setCategory(activeCat);
      const nextBrands = api.getBrands(activeCat);
      setBrands(nextBrands);
      const activeBrand = nextBrands.includes(brand) ? brand : nextBrands[0] || '';
      if (activeBrand !== brand) setBrand(activeBrand);
      const nextModels = api.getModels(activeBrand, activeCat);
      setModelList(nextModels);
      if (!nextModels.includes(model)) {
        setModel(nextModels[0] || '');
      }
    };
    window.addEventListener('savapp-taxonomy-updated', syncTaxonomy);
    return () => window.removeEventListener('savapp-taxonomy-updated', syncTaxonomy);
  }, [category, brand, model]);

  const handleCategoryChange = (newCategory: string) => {
    setCategory(newCategory);
    setShowAddBrand(false);
    setShowAddModel(false);
    const linkedBrands = api.getBrands(newCategory);
    setBrands(linkedBrands);
    const nextBrand = linkedBrands[0] || '';
    setBrand(nextBrand);
    const linkedModels = nextBrand ? api.getModels(nextBrand, newCategory) : [];
    setModelList(linkedModels);
    setModel(linkedModels[0] || '');
  };

  const handleAddNewCategory = () => {
    const trimmed = newCategoryName.trim();
    if (trimmed) {
      const updated = api.addCategory(trimmed);
      setCategories(updated);
      handleCategoryChange(trimmed);
      setNewCategoryName('');
      setShowAddCategory(false);
    }
  };

  const handleBrandChange = (newBrand: string) => {
    setBrand(newBrand);
    setShowAddModel(false);
    const models = newBrand ? api.getModels(newBrand, category) : [];
    setModelList(models);
    if (models.length > 0) {
      setModel(models.includes(model) ? model : models[0]);
    } else {
      setModel('');
    }
  };

  const handleAddNewBrand = () => {
    const trimmed = newBrandName.trim();
    if (trimmed) {
      const updated = api.addBrand(trimmed, category);
      setBrands(updated);
      handleBrandChange(trimmed);
      setNewBrandName('');
      setShowAddBrand(false);
    }
  };

  const handleAddNewModel = () => {
    const trimmed = newModelName.trim();
    if (trimmed) {
      const targetBrand = brand || 'Autre';
      if (!brand) {
        const updatedBrands = api.addBrand(targetBrand, category);
        setBrands(updatedBrands);
        setBrand(targetBrand);
      }
      const updated = api.addModel(trimmed, targetBrand, category);
      setModelList(updated);
      setModel(trimmed);
      setNewModelName('');
      setShowAddModel(false);
    }
  };

  const handleAddNewAccessory = () => {
    if (newAccessoryName.trim()) {
      const updated = api.addAccessory(newAccessoryName.trim());
      setAccessoriesList(updated);
      setAccessoriesLeft([...accessoriesLeft, newAccessoryName.trim()]);
      setNewAccessoryName('');
      setShowAddAccessory(false);
    }
  };

  const handleAddSymptom = () => {
    if (symptomInput.trim() && !symptoms.includes(symptomInput.trim())) {
      setSymptoms([...symptoms, symptomInput.trim()]);
      setSymptomInput('');
    }
  };

  const handleAddNewAestheticCondition = () => {
    if (newAestheticConditionName.trim()) {
      const updated = api.addAestheticCondition(newAestheticConditionName.trim());
      setAestheticConditionsList(updated);
      setAestheticCondition(newAestheticConditionName.trim());
      setNewAestheticConditionName('');
      setShowAddAestheticCondition(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const resolvedClient = clientPickerRef.current?.resolveClient();
    if (!resolvedClient) {
      return;
    }
    const clientId = resolvedClient.id;

    if (!reportedProblem.trim()) {
      setFormError('Veuillez décrire le problème ou la panne constatée.');
      return;
    }

    const ticket = api.createTicket({
      clientId,
      device: {
        category,
        brand,
        model: model.trim() || `${brand} Appareil`,
        serialNumber: serialNumber.trim(),
        passcode: unlockType === 'pin' ? passcode.trim() : undefined,
        unlockType,
        unlockPatternSequence: unlockType === 'pattern' ? patternSequence : undefined,
        unlockPatternSvg: unlockType === 'pattern' ? patternSvg : undefined,
        aestheticCondition: aestheticCondition || "Rayures d'usage normales",
        accessoriesLeft,
      },
      reportedProblem: reportedProblem.trim(),
      symptoms: symptoms.length > 0 ? symptoms : ['Diagnostic initial requis'],
      urgency,
      intakeFee: Number(intakeFee) || 20,
      depositPaid: Number(depositPaid) || 0,
    });

    onTicketCreated(ticket);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4 overflow-hidden">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <h2 className="text-base font-semibold text-slate-900 truncate">
            Prise en charge
          </h2>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 sm:space-y-6 flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Customer (Search & Quick Full Client Creation) */}
          <ClientSearchAndQuickCreate
            ref={clientPickerRef}
            clients={clients}
            selectedClient={selectedClient}
            onSelectClient={(client) => {
              setFormError(null);
              setSelectedClient(client);
            }}
            onClientCreated={() => setClients(api.getClients())}
            label="1. Identification du Client"
            labelClassName="text-xs font-bold text-slate-800 uppercase tracking-wider"
            createButtonLabel="+ Nouveau Client Rapide"
            backToSearchLabel="← Choisir un client existant"
            submitMode="parent"
            autoFocusSearch
          />

          {/* Section 2: Device with Linked Cascading Dropdowns (Catégorie -> Marque -> Modèle) */}
          <div className="space-y-4">
            <label className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
              2. Matériel & Diagnostic Matériel
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Catégorie Dropdown */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-600 font-semibold">Catégorie *</label>
                  <button
                    type="button"
                    onClick={() => setShowAddCategory(!showAddCategory)}
                    className="text-[11px] text-slate-700 hover:text-slate-900 font-medium"
                  >
                    + Ajouter
                  </button>
                </div>

                {showAddCategory ? (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      placeholder="Ex: Drone, Montre..."
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewCategory();
                        }
                      }}
                      className="w-full text-xs p-2 rounded border border-slate-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewCategory}
                      className="px-2.5 py-1 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-medium"
                    required
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Marque Dropdown (filtered by Catégorie) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-600 font-semibold">Marque *</label>
                  <button
                    type="button"
                    onClick={() => setShowAddBrand(!showAddBrand)}
                    className="text-[11px] text-slate-700 hover:text-slate-900 font-medium"
                  >
                    + Ajouter
                  </button>
                </div>

                {showAddBrand ? (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      placeholder={`Marque (${category})...`}
                      value={newBrandName}
                      onChange={(e) => setNewBrandName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewBrand();
                        }
                      }}
                      className="w-full text-xs p-2 rounded border border-slate-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewBrand}
                      className="px-2.5 py-1 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <select
                    value={brand}
                    onChange={(e) => handleBrandChange(e.target.value)}
                    className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-medium"
                    required
                  >
                    <option value="">
                      {brands.length === 0 ? `-- Aucune marque (${category}) --` : `-- Choisir marque (${category}) --`}
                    </option>
                    {brands.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Modèle Dropdown (filtered by Catégorie + Marque) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-slate-600 font-semibold">Modèle Exact *</label>
                  <button
                    type="button"
                    onClick={() => setShowAddModel(!showAddModel)}
                    className="text-[11px] text-slate-700 hover:text-slate-900 font-medium"
                  >
                    + Ajouter
                  </button>
                </div>

                {showAddModel ? (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      placeholder={`Modèle ${brand || category}...`}
                      value={newModelName}
                      onChange={(e) => setNewModelName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddNewModel();
                        }
                      }}
                      className="w-full text-xs p-2 rounded border border-slate-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewModel}
                      className="px-2.5 py-1 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <select
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white"
                    required
                  >
                    <option value="">
                      {modelList.length === 0
                        ? `-- Aucun modèle (${brand || category}) --`
                        : `-- Sélectionner un modèle (${brand}) --`}
                    </option>
                    {modelList.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    {model && !modelList.includes(model) && (
                      <option value={model}>{model} (Personnalisé)</option>
                    )}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">N° de Série / IMEI</label>
                <input
                  type="text"
                  placeholder="Optionnel"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono"
                />
              </div>
            </div>

            {/* Condition: Liste déroulante avec bouton rapide d'ajout */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  État esthétique à l'arrivée *
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddAestheticCondition(!showAddAestheticCondition)}
                  className="text-[11px] text-slate-700 hover:text-slate-900 font-medium shrink-0"
                >
                  + Ajouter un état
                </button>
              </div>

              {showAddAestheticCondition && (
                <div className="flex gap-1.5 mb-2 p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs animate-fadeIn">
                  <input
                    type="text"
                    placeholder="Nouvel état esthétique (ex: Châssis plié, Bouton Power enfoncé...)"
                    value={newAestheticConditionName}
                    onChange={(e) => setNewAestheticConditionName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNewAestheticCondition();
                      }
                    }}
                    className="flex-1 min-w-0 p-2 rounded border border-slate-300 bg-white"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleAddNewAestheticCondition}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800 shrink-0"
                  >
                    OK
                  </button>
                </div>
              )}

              <select
                value={aestheticCondition}
                onChange={(e) => setAestheticCondition(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                required
              >
                {aestheticConditionsList.map((cond) => (
                  <option key={cond} value={cond}>
                    {cond}
                  </option>
                ))}
                {aestheticCondition && !aestheticConditionsList.includes(aestheticCondition) && (
                  <option value={aestheticCondition}>{aestheticCondition} (Personnalisé)</option>
                )}
              </select>
            </div>

            {/* Interactive Unlock Mode: Pattern vs PIN vs None */}
            <div className="p-3 sm:p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <span className="text-xs font-bold text-slate-800 leading-snug">
                  Code d'Accès & Schéma de Déverrouillage
                </span>

                <div className="grid grid-cols-3 sm:flex items-center bg-slate-200/70 p-0.5 rounded-lg text-[11px] sm:text-xs font-medium gap-0.5 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setUnlockType('none')}
                    className={`flex items-center justify-center px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md transition-colors whitespace-nowrap ${
                      unlockType === 'none'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span className="sm:hidden">Aucun</span>
                    <span className="hidden sm:inline">Aucun (Par défaut)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockType('pattern')}
                    className={`flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md transition-colors whitespace-nowrap ${
                      unlockType === 'pattern'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Schéma</span>
                    <span className="hidden sm:inline">Schéma Android (3x3)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockType('pin')}
                    className={`flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md transition-colors whitespace-nowrap ${
                      unlockType === 'pin'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">Code PIN</span>
                    <span className="hidden sm:inline">Code PIN / MDP</span>
                  </button>
                </div>
              </div>

              {unlockType === 'none' && (
                <div className="p-3 bg-white rounded-lg border border-slate-200 text-slate-600 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="leading-relaxed">Aucun code d'accès ni schéma requis (appareil sans code ou déverrouillé avant dépôt).</span>
                  <span className="text-[10px] text-slate-900 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 font-semibold whitespace-nowrap self-start sm:self-center shrink-0">
                    ✓ Par défaut
                  </span>
                </div>
              )}

              {unlockType === 'pattern' && (
                <div className="flex flex-col items-center p-3 bg-white rounded-lg border border-slate-200">
                  <span className="text-[11px] text-slate-500 mb-2">
                    Tracez le schéma de déverrouillage de l'appareil client ci-dessous :
                  </span>
                  <PatternLock
                    value={patternSequence}
                    onChange={(seq, svg) => {
                      setPatternSequence(seq);
                      setPatternSvg(svg);
                    }}
                    size={180}
                  />
                </div>
              )}

              {unlockType === 'pin' && (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Code PIN ou mot de passe de session
                  </label>
                  <input
                    type="text"
                    placeholder="ex: 1234, motdepasse..."
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              )}
            </div>

            {/* Accessories Checklist + Custom Addition */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5">
                <label className="block text-xs text-slate-600">Accessoires laissés en dépôt</label>
                <button
                  type="button"
                  onClick={() => setShowAddAccessory(!showAddAccessory)}
                  className="text-[11px] sm:text-xs text-slate-700 hover:text-slate-900 font-medium text-left shrink-0"
                >
                  + Ajouter un accessoire personnalisé
                </button>
              </div>

              {showAddAccessory && (
                <div className="flex gap-2 mb-2 p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                  <input
                    type="text"
                    placeholder="ex: Sacoche de transport, Carte SD 128Go..."
                    value={newAccessoryName}
                    onChange={(e) => setNewAccessoryName(e.target.value)}
                    className="flex-1 min-w-0 p-1.5 rounded border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewAccessory}
                    className="px-3 py-1 bg-slate-900 text-white rounded font-medium shrink-0"
                  >
                    Ajouter
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {accessoriesList.map((acc) => {
                  const active = accessoriesLeft.includes(acc);
                  return (
                    <button
                      type="button"
                      key={acc}
                      onClick={() => toggleAccessory(acc)}
                      className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900 font-medium'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {active && '✓ '}
                      {acc}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 3: Problem description & Pricing */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
              3. Panne Constatée & Facturation
            </label>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Description de la panne (figurera sur le reçu client) *
              </label>
              <textarea
                required
                rows={2}
                placeholder="ex: Port HDMI arraché, plus aucun signal vidéo, voyant blanc fixe."
                value={reportedProblem}
                onChange={(e) => setReportedProblem(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            {/* Symptoms Tags */}
            <div>
              <label className="block text-xs text-slate-600 mb-1">Symptômes techniques constatés</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="ex: Écran noir, surchauffe..."
                  value={symptomInput}
                  onChange={(e) => setSymptomInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSymptom();
                    }
                  }}
                  className="flex-1 min-w-0 text-xs p-2 rounded-md border border-slate-300 bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddSymptom}
                  className="px-3 py-2 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md transition-colors shrink-0"
                >
                  Ajouter
                </button>
              </div>

              {symptoms.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {symptoms.map((s, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 text-xs bg-slate-100 text-slate-800 px-2 py-0.5 rounded border border-slate-200"
                    >
                      <span>{s}</span>
                      <button
                        type="button"
                        onClick={() => setSymptoms(symptoms.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Urgency & Prise en Charge 20€ par défaut & Acompte 0€ par défaut */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Délai d'intervention</label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as 'standard' | 'express' | 'urgent')}
                  className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white"
                >
                  <option value="standard">Standard (48h - 72h)</option>
                  <option value="express">Express 24h (+15 €)</option>
                  <option value="urgent">Urgent Prioritaire Jour Même (+30 €)</option>
                </select>
              </div>

              {/* User requested: Frais de prise en charge 20€ par défaut */}
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Prise en Charge / Diagnostic (€)
                </label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={intakeFee}
                  onChange={(e) => setIntakeFee(Number(e.target.value))}
                  className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums font-bold text-slate-900"
                />
                <span className="text-[10px] text-slate-400">20.00 € TTC par défaut</span>
              </div>

              {/* User requested: Acompte versé 0€ par défaut */}
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Acompte versé au dépôt (€)
                </label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={depositPaid}
                  onChange={(e) => setDepositPaid(Number(e.target.value))}
                  className="w-full text-xs p-2 rounded-md border border-slate-300 bg-white font-mono tabular-nums font-bold text-slate-900"
                />
                <span className="text-[10px] text-slate-400">0.00 € par défaut</span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 sm:border-transparent hover:bg-slate-50 sm:hover:bg-transparent transition-colors"
            >
              Annuler
            </button>

            <button
              type="submit"
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition-colors"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>Valider & Générer Reçu Thermique</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
