/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Client, DeviceCategory, DeviceBrand, SAVTicket } from '../types';
import { api } from '../services/api';
import { PatternLock } from './PatternLock';
import { CompanySearchBox } from './CompanySearchBox';
import {
  X,
  Plus,
  Check,
  Lock,
  Grid3X3,
  KeyRound,
  Tag,
  PackagePlus,
  Laptop,
  Tablet,
  Search,
  User,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  Building2,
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
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [isCreatingClient, setIsCreatingClient] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newClient, setNewClient] = useState({
    clientType: 'particulier' as 'particulier' | 'professionnel',
    civility: 'M.' as 'M.' | 'Mme',
    firstName: '',
    lastName: '',
    company: '',
    siret: '',
    phone: '',
    secondaryPhone: '',
    email: '',
    address: '',
    addressComplement: '',
    postalCode: '',
    city: '',
  });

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
    window.addEventListener('savio-taxonomy-updated', syncTaxonomy);
    return () => window.removeEventListener('savio-taxonomy-updated', syncTaxonomy);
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

  const filteredClients = clients.filter((c) => {
    if (!clientSearchQuery.trim()) return true;
    const q = clientSearchQuery.toLowerCase();
    const matchName = `${c.firstName} ${c.lastName}`.toLowerCase().includes(q);
    const matchPhone =
      c.phone.replace(/[\s.-]/g, '').includes(q.replace(/[\s.-]/g, '')) ||
      (c.secondaryPhone || '').replace(/[\s.-]/g, '').includes(q.replace(/[\s.-]/g, ''));
    const matchEmail = c.email?.toLowerCase().includes(q) || false;
    const matchCompany = c.company?.toLowerCase().includes(q) || false;
    const matchCity = c.city?.toLowerCase().includes(q) || false;
    const matchAddress = c.address?.toLowerCase().includes(q) || false;
    return matchName || matchPhone || matchEmail || matchCompany || matchCity || matchAddress;
  });

  const selectedClient = clients.find((c) => c.id === selectedClientId) || null;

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

    let clientId = selectedClientId;
    if (isCreatingClient) {
      if (newClient.clientType === 'professionnel') {
        if (!newClient.company.trim() || !newClient.phone.trim()) {
          setFormError('Veuillez renseigner la raison sociale (société) et le téléphone principal du client professionnel.');
          return;
        }
      } else {
        if (!newClient.firstName.trim() || !newClient.lastName.trim() || !newClient.phone.trim()) {
          setFormError('Veuillez renseigner au minimum le prénom, nom et téléphone du client.');
          return;
        }
      }
      const created = api.createClient({
        clientType: newClient.clientType,
        civility: newClient.civility,
        firstName: newClient.firstName.trim(),
        lastName: newClient.lastName.trim(),
        company: newClient.clientType === 'professionnel' ? (newClient.company.trim() || undefined) : undefined,
        siret: newClient.clientType === 'professionnel' ? (newClient.siret.trim() || undefined) : undefined,
        phone: newClient.phone.trim(),
        secondaryPhone: newClient.secondaryPhone.trim() || undefined,
        email: newClient.email.trim(),
        address: newClient.address.trim(),
        addressComplement: newClient.addressComplement.trim() || undefined,
        postalCode: newClient.postalCode.trim(),
        city: newClient.city.trim(),
        rgpdConsentDate: new Date().toISOString(),
      });
      clientId = created.id;
    } else {
      if (!clientId && filteredClients.length > 0) {
        clientId = filteredClients[0].id;
      }
      if (!clientId) {
        setFormError('Veuillez sélectionner un client ou créer un nouveau client.');
        return;
      }
    }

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <h2 className="text-base font-semibold text-slate-900">
            Prise en charge
          </h2>

          <div className="flex items-center gap-4">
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
        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Customer (with full Address in Quick Client creation) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                1. Identification du Client
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setIsCreatingClient(!isCreatingClient);
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 font-semibold"
                >
                  {isCreatingClient ? '← Choisir un client existant' : '+ Nouveau Client Rapide'}
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => window.open(window.location.pathname + '?mode=client', 'SAVIO_CUSTOMER_DISPLAY', 'width=1024,height=768')}
                  className="text-xs text-slate-600 hover:text-blue-700 font-medium flex items-center gap-1"
                  title="Ouvrir la saisie sur la tablette client"
                >
                  <Tablet className="w-3.5 h-3.5 text-blue-600" />
                  <span>Saisie sur Écran Client</span>
                </button>
              </div>
            </div>

            {isCreatingClient ? (
              <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                {/* Client Type Adaptive Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <span className="text-slate-600 font-semibold">Type de client</span>
                  <div className="inline-grid grid-cols-2 p-0.5 bg-slate-200/80 rounded-lg border border-slate-300/70">
                    <button
                      type="button"
                      onClick={() => setNewClient({ ...newClient, clientType: 'particulier' })}
                      className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                        newClient.clientType === 'particulier'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>Particulier</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewClient({ ...newClient, clientType: 'professionnel' })}
                      className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                        newClient.clientType === 'professionnel'
                          ? 'bg-white text-blue-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Professionnel</span>
                    </button>
                  </div>
                </div>

                {/* Adaptive Identity Section */}
                {newClient.clientType === 'professionnel' ? (
                  <>
                    <CompanySearchBox
                      variant="light"
                      label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                      placeholder="Nom de l'entreprise ou n° SIRET..."
                      onSelect={(company) => {
                        setNewClient((prev) => ({
                          ...prev,
                          company: company.commercialName || company.name || prev.company,
                          siret: company.siret || prev.siret,
                          address: company.address || prev.address,
                          addressComplement: company.addressComplement || prev.addressComplement,
                          postalCode: company.postalCode || prev.postalCode,
                          city: company.city || prev.city,
                          firstName: prev.firstName.trim() ? prev.firstName : company.dirigeantFirstName || '',
                          lastName: prev.lastName.trim() ? prev.lastName : company.dirigeantLastName || '',
                        }));
                      }}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-slate-600 mb-1">Société / Raison sociale *</label>
                        <input
                          type="text"
                          required
                          placeholder="ex: SAS Pixelune / Garage Martin"
                          value={newClient.company}
                          onChange={(e) => setNewClient({ ...newClient, company: e.target.value })}
                          className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">N° SIRET</label>
                        <input
                          type="text"
                          placeholder="ex: 123 456 789 00012"
                          value={newClient.siret}
                          onChange={(e) => setNewClient({ ...newClient, siret: e.target.value })}
                          className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-slate-600 mb-1">Civilité du référent</label>
                        <select
                          value={newClient.civility}
                          onChange={(e) => setNewClient({ ...newClient, civility: e.target.value as 'M.' | 'Mme' })}
                          className="w-full p-2 rounded-md border border-slate-300 bg-white"
                        >
                          <option value="M.">M.</option>
                          <option value="Mme">Mme</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Prénom du contact</label>
                        <input
                          type="text"
                          placeholder="ex: Jean"
                          value={newClient.firstName}
                          onChange={(e) => setNewClient({ ...newClient, firstName: e.target.value })}
                          className="w-full p-2 rounded-md border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Nom du contact</label>
                        <input
                          type="text"
                          placeholder="ex: Dupont"
                          value={newClient.lastName}
                          onChange={(e) => setNewClient({ ...newClient, lastName: e.target.value })}
                          className="w-full p-2 rounded-md border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-600 mb-1">Civilité</label>
                      <select
                        value={newClient.civility}
                        onChange={(e) => setNewClient({ ...newClient, civility: e.target.value as 'M.' | 'Mme' })}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white"
                      >
                        <option value="M.">M.</option>
                        <option value="Mme">Mme</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Prénom *</label>
                      <input
                        type="text"
                        required
                        placeholder="ex: Jean"
                        value={newClient.firstName}
                        onChange={(e) => setNewClient({ ...newClient, firstName: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Nom *</label>
                      <input
                        type="text"
                        required
                        placeholder="ex: Dupont"
                        value={newClient.lastName}
                        onChange={(e) => setNewClient({ ...newClient, lastName: e.target.value })}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                )}

                {/* Phone 1, Phone 2 & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <label className="block text-slate-600 mb-1">
                      {newClient.clientType === 'professionnel' ? 'Téléphone principal (Pro) *' : 'Téléphone 1 *'}
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="06 12 34 56 78"
                      value={newClient.phone}
                      onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">
                      {newClient.clientType === 'professionnel' ? 'Téléphone 2 (Direct / Mobile)' : 'Téléphone 2 (optionnel)'}
                    </label>
                    <input
                      type="tel"
                      placeholder="01 23 45 67 89"
                      value={newClient.secondaryPhone}
                      onChange={(e) => setNewClient({ ...newClient, secondaryPhone: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">
                      {newClient.clientType === 'professionnel' ? 'Email professionnel / facturation' : 'Email pour le devis'}
                    </label>
                    <input
                      type="email"
                      placeholder={newClient.clientType === 'professionnel' ? 'ex: contact@entreprise.fr' : 'ex: jean.dupont@email.fr'}
                      value={newClient.email}
                      onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>

                {/* Address & Address Complement */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-slate-600 mb-1">
                      {newClient.clientType === 'professionnel' ? 'Adresse du siège / établissement' : 'Adresse postale'}
                    </label>
                    <input
                      type="text"
                      placeholder="Numéro et nom de la voie (ex: 15 Rue de la Paix)"
                      value={newClient.address}
                      onChange={(e) => setNewClient({ ...newClient, address: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Complément d'adresse</label>
                    <input
                      type="text"
                      placeholder={
                        newClient.clientType === 'professionnel'
                          ? 'ex: ZA Nord, Bâtiment B, Service IT...'
                          : 'ex: Bâtiment A, Étage 3, Appt 12, Digicode...'
                      }
                      value={newClient.addressComplement}
                      onChange={(e) => setNewClient({ ...newClient, addressComplement: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <label className="block text-slate-600 mb-1">Code Postal</label>
                    <input
                      type="text"
                      placeholder="ex: 75001"
                      value={newClient.postalCode}
                      onChange={(e) => setNewClient({ ...newClient, postalCode: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-slate-600 mb-1">Ville</label>
                    <input
                      type="text"
                      placeholder="ex: Paris"
                      value={newClient.city}
                      onChange={(e) => setNewClient({ ...newClient, city: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Selected Client Card */}
                {selectedClient ? (
                  <div className="p-3.5 bg-blue-50/70 border border-blue-200/90 rounded-xl flex items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 shadow-2xs">
                        {selectedClient.clientType === 'professionnel' || selectedClient.company ? (
                          <Building2 className="w-4 h-4" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-900 text-sm">
                            {selectedClient.company
                              ? selectedClient.company
                              : `${selectedClient.civility} ${selectedClient.firstName} ${selectedClient.lastName}`}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-mono font-semibold border border-blue-200">
                            {selectedClient.loyaltyPoints} pts fidélité
                          </span>
                          {selectedClient.company && (selectedClient.firstName || selectedClient.lastName) && (
                            <span className="text-xs text-slate-600 font-medium">
                              ({selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 text-xs mt-1 font-mono">
                          <span className="font-semibold text-slate-800">📞 {selectedClient.phone}</span>
                          {selectedClient.secondaryPhone && (
                            <span className="font-semibold text-slate-700">📞 {selectedClient.secondaryPhone}</span>
                          )}
                          {selectedClient.email && <span className="font-sans text-slate-500">✉️ {selectedClient.email}</span>}
                          {(selectedClient.address || selectedClient.addressComplement) && (
                            <span className="font-sans text-slate-500">
                              📍 {selectedClient.address}
                              {selectedClient.addressComplement ? ` (${selectedClient.addressComplement})` : ''}
                              {selectedClient.city ? `, ${selectedClient.postalCode} ${selectedClient.city}` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId('');
                        setClientSearchQuery('');
                      }}
                      className="px-2.5 py-1 text-xs text-blue-700 hover:text-blue-900 bg-white hover:bg-blue-100 border border-blue-200 rounded-md font-medium transition-colors shrink-0"
                    >
                      Changer
                    </button>
                  </div>
                ) : (
                  /* Search Client Input & Autocomplete */
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="Rechercher client par nom, prénom, tél (ex: 06 12...), email, entreprise, ville..."
                        value={clientSearchQuery}
                        onChange={(e) => setClientSearchQuery(e.target.value)}
                        className="w-full text-xs pl-9 pr-8 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                      />
                      {clientSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setClientSearchQuery('')}
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Filtered Clients Dropdown List */}
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-sm">
                      {filteredClients.length > 0 ? (
                        filteredClients.slice(0, 8).map((c) => (
                          <button
                            type="button"
                            key={c.id}
                            onClick={() => {
                              setSelectedClientId(c.id);
                              setClientSearchQuery('');
                            }}
                            className={`w-full text-left p-2.5 hover:bg-blue-50/70 transition-colors flex items-center justify-between text-xs ${
                              selectedClientId === c.id ? 'bg-blue-50/90' : ''
                            }`}
                          >
                            <div>
                              <div className="font-bold text-slate-900">
                                {c.civility} {c.firstName} {c.lastName}{' '}
                                {c.company && <span className="text-slate-500 font-normal">({c.company})</span>}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2 mt-0.5">
                                <span className="font-semibold text-slate-700">{c.phone}</span>
                                {c.city && <span>· {c.postalCode} {c.city}</span>}
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-100/60 px-2 py-0.5 rounded">
                                {c.loyaltyPoints} pts
                              </span>
                            </div>
                          </button>
                        ))
                      ) : (
                        <div className="p-4 text-center text-xs text-slate-500 space-y-1">
                          <p>Aucun client trouvé pour « {clientSearchQuery} »</p>
                          <button
                            type="button"
                            onClick={() => {
                              setIsCreatingClient(true);
                              setNewClient((prev) => ({
                                ...prev,
                                lastName: clientSearchQuery.includes(' ')
                                  ? clientSearchQuery.split(' ').slice(1).join(' ')
                                  : clientSearchQuery,
                                firstName: clientSearchQuery.includes(' ')
                                  ? clientSearchQuery.split(' ')[0]
                                  : '',
                                phone: /^\d+$/.test(clientSearchQuery.replace(/\s+/g, '')) ? clientSearchQuery : '',
                              }));
                            }}
                            className="text-xs text-blue-600 hover:text-blue-800 font-bold underline"
                          >
                            + Créer la fiche de ce client maintenant
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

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
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-medium"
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
                      className="w-full text-xs p-2 rounded border border-blue-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewCategory}
                      className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700"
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
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-medium"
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
                      className="w-full text-xs p-2 rounded border border-blue-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewBrand}
                      className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700"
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
                    className="text-[11px] text-blue-600 hover:text-blue-800 font-medium"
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
                      className="w-full text-xs p-2 rounded border border-blue-300 bg-white"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddNewModel}
                      className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700"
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
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  État esthétique à l'arrivée *
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddAestheticCondition(!showAddAestheticCondition)}
                  className="text-[11px] text-blue-600 hover:text-blue-800 font-medium"
                >
                  + Ajouter un état
                </button>
              </div>

              {showAddAestheticCondition && (
                <div className="flex gap-1.5 mb-2 p-2 bg-blue-50 border border-blue-200 rounded-lg text-xs animate-fadeIn">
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
                    className="flex-1 p-2 rounded border border-blue-300 bg-white"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleAddNewAestheticCondition}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 shrink-0"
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
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Code d'Accès & Schéma de Déverrouillage
                </span>

                <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setUnlockType('none')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      unlockType === 'none'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aucun (Par défaut)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockType('pattern')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                      unlockType === 'pattern'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                    <span>Schéma Android (3x3)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockType('pin')}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md transition-colors ${
                      unlockType === 'pin'
                        ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Code PIN / MDP</span>
                  </button>
                </div>
              </div>

              {unlockType === 'none' && (
                <div className="p-3 bg-white rounded-lg border border-slate-200 text-slate-600 text-xs flex items-center justify-between">
                  <span>Aucun code d'accès ni schéma requis (appareil sans code ou déverrouillé avant dépôt).</span>
                  <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs text-slate-600">Accessoires laissés en dépôt</label>
                <button
                  type="button"
                  onClick={() => setShowAddAccessory(!showAddAccessory)}
                  className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                >
                  + Ajouter un accessoire personnalisé
                </button>
              </div>

              {showAddAccessory && (
                <div className="flex gap-2 mb-2 p-2 bg-blue-50 border border-blue-200 rounded-lg text-xs">
                  <input
                    type="text"
                    placeholder="ex: Sacoche de transport, Carte SD 128Go..."
                    value={newAccessoryName}
                    onChange={(e) => setNewAccessoryName(e.target.value)}
                    className="flex-1 p-1.5 rounded border border-blue-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewAccessory}
                    className="px-3 py-1 bg-blue-600 text-white rounded font-medium"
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
                  className="flex-1 text-xs p-2 rounded-md border border-slate-300 bg-white"
                />
                <button
                  type="button"
                  onClick={handleAddSymptom}
                  className="px-3 py-2 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-md transition-colors"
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
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              Annuler
            </button>

            <button
              type="submit"
              className="flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Valider & Générer Reçu Thermique</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
