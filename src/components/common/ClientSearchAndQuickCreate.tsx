/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, Mail, MapPin, Phone, Search, User, UserPlus, X } from 'lucide-react';
import { Client, CompanyLookupResult } from '@/src/types';
import { api, computeFrTvaIntracom } from '@/src/services/api';
import { CompanySearchBox } from '@/src/components/clients/CompanySearchBox';
import {
  findClientByLoyaltyCode,
  getClientLoyaltyCode,
  isLoyaltyBarcodeFormat,
} from '@/src/utils/loyaltyCard';
import { formatPhoneDisplay, normalizePhoneValue } from '@/src/utils/phone';

export interface ClientSearchAndQuickCreateHandle {
  /** Validates and returns the selected client (or creates one if in quick-create mode). Returns null if validation fails. */
  resolveClient: () => Client | null;
  /** Returns whether the component is currently in quick-create mode. */
  isCreating: () => boolean;
  /** Resets search query, quick-create draft, error state, and closes quick-create mode. */
  reset: () => void;
}

export interface ClientSearchAndQuickCreateProps {
  selectedClient: Client | null;
  onSelectClient: (client: Client | null) => void;
  clients?: Client[];
  onClientCreated?: (client: Client) => void;
  label?: string;
  labelClassName?: string;
  createButtonLabel?: string;
  backToSearchLabel?: string;
  headerExtra?: React.ReactNode;
  submitMode?: 'inline' | 'parent';
  showInternalNotes?: boolean;
  showLoyaltyBadge?: boolean;
  autoFocusSearch?: boolean;
  searchPlaceholder?: string;
}

interface NewClientDraft {
  clientType: 'particulier' | 'professionnel';
  civility: 'M.' | 'Mme';
  firstName: string;
  lastName: string;
  company: string;
  siret: string;
  tvaIntracom: string;
  phone: string;
  secondaryPhone: string;
  email: string;
  address: string;
  addressComplement: string;
  postalCode: string;
  city: string;
  internalNotes: string;
}

const createEmptyDraft = (): NewClientDraft => ({
  clientType: 'particulier',
  civility: 'M.',
  firstName: '',
  lastName: '',
  company: '',
  siret: '',
  tvaIntracom: '',
  phone: '',
  secondaryPhone: '',
  email: '',
  address: '',
  addressComplement: '',
  postalCode: '',
  city: '',
  internalNotes: '',
});

export const getClientDisplayLabel = (c: Client): string => {
  if (c.company) {
    return `${c.company}${c.firstName || c.lastName ? ` (${`${c.firstName} ${c.lastName}`.trim()})` : ''}`;
  }
  return `${c.civility} ${c.firstName} ${c.lastName}`.trim();
};

export const ClientSearchAndQuickCreate = forwardRef<
  ClientSearchAndQuickCreateHandle,
  ClientSearchAndQuickCreateProps
>(
  (
    {
      selectedClient,
      onSelectClient,
      clients: externalClients,
      onClientCreated,
      label = 'Client',
      labelClassName = 'font-semibold text-slate-700',
      createButtonLabel = '+ Nouveau Client Rapide',
      backToSearchLabel = '← Choisir un client existant',
      headerExtra,
      submitMode = 'inline',
      showInternalNotes = false,
      showLoyaltyBadge = true,
      autoFocusSearch = false,
      searchPlaceholder = 'Rechercher client par nom, prénom, tél (ex: 06 12...), email, entreprise, ville...',
    },
    ref
  ) => {
    const [internalClients, setInternalClients] = useState<Client[]>(() => api.getClients());
    const [searchQuery, setSearchQuery] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [scanFeedback, setScanFeedback] = useState<string | null>(null);
    const [draft, setDraft] = useState<NewClientDraft>(createEmptyDraft);

    useEffect(() => {
      const handleStorage = () => {
        setInternalClients(api.getClients());
      };
      window.addEventListener('storage', handleStorage);
      return () => window.removeEventListener('storage', handleStorage);
    }, []);

    const clients = externalClients ?? internalClients;

    const filteredClients = useMemo(() => {
      const trimmed = searchQuery.trim();
      if (!trimmed) return [];
      const q = trimmed.toLowerCase();
      const qDigits = q.replace(/[\s.-]/g, '');

      return clients.filter((c) => {
        if (c.archived) return false;
        const fullName = `${c.civility} ${c.firstName} ${c.lastName}`.toLowerCase();
        const matchName = fullName.includes(q);
        const matchPhone =
          (c.phone || '').replace(/[\s.-]/g, '').includes(qDigits) ||
          (c.secondaryPhone || '').replace(/[\s.-]/g, '').includes(qDigits);
        const matchEmail = (c.email || '').toLowerCase().includes(q);
        const matchCompany = (c.company || '').toLowerCase().includes(q);
        const matchSiret = (c.siret || '').replace(/\s+/g, '').toLowerCase().includes(qDigits);
        const matchCity = (c.city || '').toLowerCase().includes(q);
        const matchAddress = (c.address || '').toLowerCase().includes(q);
        const matchLoyalty = getClientLoyaltyCode(c).toLowerCase().includes(q);
        return (
          matchName ||
          matchPhone ||
          matchEmail ||
          matchCompany ||
          matchSiret ||
          matchCity ||
          matchAddress ||
          matchLoyalty
        );
      });
    }, [clients, searchQuery]);

    const createClientFromDraft = (): Client | null => {
      setError(null);
      const isPro = draft.clientType === 'professionnel';

      if (isPro) {
        if (!draft.company.trim() || !draft.phone.trim()) {
          setError(
            'Veuillez renseigner la raison sociale (société) et le téléphone principal du client professionnel.'
          );
          return null;
        }
      } else {
        if (!draft.firstName.trim() || !draft.lastName.trim() || !draft.phone.trim()) {
          setError('Veuillez renseigner au minimum le prénom, le nom et le téléphone du client.');
          return null;
        }
      }

      const created = api.createClient({
        clientType: draft.clientType,
        civility: draft.civility,
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        company: isPro ? draft.company.trim() || undefined : undefined,
        siret: isPro ? draft.siret.trim() || undefined : undefined,
        tvaIntracom: isPro
          ? draft.tvaIntracom.trim() || computeFrTvaIntracom(draft.siret) || undefined
          : undefined,
        phone: draft.phone.trim(),
        secondaryPhone: draft.secondaryPhone.trim() || undefined,
        email: draft.email.trim(),
        address: draft.address.trim(),
        addressComplement: draft.addressComplement.trim() || undefined,
        postalCode: draft.postalCode.trim(),
        city: draft.city.trim(),
        internalNotes: showInternalNotes ? draft.internalNotes.trim() || undefined : undefined,
        rgpdConsentDate: new Date().toISOString(),
      });

      setInternalClients(api.getClients());
      onSelectClient(created);
      onClientCreated?.(created);
      setIsCreating(false);
      setSearchQuery('');
      setDraft(createEmptyDraft());
      setError(null);
      return created;
    };

    const resetState = () => {
      setSearchQuery('');
      setIsCreating(false);
      setError(null);
      setScanFeedback(null);
      setDraft(createEmptyDraft());
    };

    useImperativeHandle(ref, () => ({
      resolveClient: () => {
        if (isCreating) {
          return createClientFromDraft();
        }
        if (!selectedClient) {
          setError('Veuillez sélectionner un client ou créer un nouveau client.');
          return null;
        }
        setError(null);
        return selectedClient;
      },
      isCreating: () => isCreating,
      reset: resetState,
    }));

    const startCreateFromSearch = () => {
      const raw = searchQuery.trim();
      const isDigits = /^\+?[\d\s.-]{4,}$/.test(raw);
      const parts = raw.split(/\s+/).filter(Boolean);
      setIsCreating(true);
      setError(null);
      setDraft((prev) => ({
        ...prev,
        firstName: !isDigits && parts.length > 1 ? parts[0] : !isDigits ? raw : '',
        lastName: !isDigits && parts.length > 1 ? parts.slice(1).join(' ') : '',
        phone: isDigits ? raw : '',
      }));
    };

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label className={labelClassName}>{label}</label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setIsCreating((prev) => !prev);
              }}
              className="text-xs text-slate-700 hover:text-slate-900 font-semibold flex items-center gap-1 cursor-pointer"
            >
              {!isCreating && <UserPlus className="w-3.5 h-3.5 shrink-0" />}
              <span>{isCreating ? backToSearchLabel : createButtonLabel}</span>
            </button>
            {headerExtra && (
              <>
                <span className="text-slate-300">·</span>
                {headerExtra}
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-medium">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {scanFeedback && (
          <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200/70 text-emerald-800 text-xs flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{scanFeedback}</span>
          </div>
        )}

        {isCreating ? (
          <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs">
            {/* Type de client : Particulier / Professionnel */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <span className="text-slate-600 font-semibold">Type de client</span>
              <div className="inline-grid grid-cols-2 p-0.5 bg-slate-200/80 rounded-lg border border-slate-300/70">
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, clientType: 'particulier' }))}
                  className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                    draft.clientType === 'particulier'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Particulier</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, clientType: 'professionnel' }))}
                  className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                    draft.clientType === 'professionnel'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Professionnel</span>
                </button>
              </div>
            </div>

            {/* Identité adaptée au type de client */}
            {draft.clientType === 'professionnel' ? (
              <>
                <CompanySearchBox
                  variant="light"
                  label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                  placeholder="Nom de l'entreprise ou n° SIRET..."
                  onSelect={(company: CompanyLookupResult) => {
                    setDraft((prev) => ({
                      ...prev,
                      company: company.commercialName || company.name || prev.company,
                      siret: company.siret || prev.siret,
                      tvaIntracom:
                        company.tvaIntracom || computeFrTvaIntracom(company.siret || prev.siret) || prev.tvaIntracom,
                      address: company.address || prev.address,
                      addressComplement: company.addressComplement || prev.addressComplement,
                      postalCode: company.postalCode || prev.postalCode,
                      city: company.city || prev.city,
                      firstName: prev.firstName.trim() ? prev.firstName : company.dirigeantFirstName || '',
                      lastName: prev.lastName.trim() ? prev.lastName : company.dirigeantLastName || '',
                    }));
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">Société / Raison sociale *</label>
                    <input
                      type="text"
                      placeholder="ex: SAS Pixelune / Garage Martin"
                      value={draft.company}
                      onChange={(e) => setDraft((p) => ({ ...p, company: e.target.value }))}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">N° SIRET</label>
                    <input
                      type="text"
                      placeholder="ex: 123 456 789 00012"
                      value={draft.siret}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoTva = computeFrTvaIntracom(val);
                        setDraft((p) => ({
                          ...p,
                          siret: val,
                          tvaIntracom:
                            !p.tvaIntracom || p.tvaIntracom === computeFrTvaIntracom(p.siret)
                              ? autoTva
                              : p.tvaIntracom,
                        }));
                      }}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">N° TVA Intracom</label>
                    <input
                      type="text"
                      placeholder="ex: FR12345678901"
                      value={draft.tvaIntracom}
                      onChange={(e) => setDraft((p) => ({ ...p, tvaIntracom: e.target.value }))}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Civilité du référent</label>
                    <select
                      value={draft.civility}
                      onChange={(e) => setDraft((p) => ({ ...p, civility: e.target.value as 'M.' | 'Mme' }))}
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
                      value={draft.firstName}
                      onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Nom du contact</label>
                    <input
                      type="text"
                      placeholder="ex: Dupont"
                      value={draft.lastName}
                      onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))}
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
                    value={draft.civility}
                    onChange={(e) => setDraft((p) => ({ ...p, civility: e.target.value as 'M.' | 'Mme' }))}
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
                    placeholder="ex: Jean"
                    value={draft.firstName}
                    onChange={(e) => setDraft((p) => ({ ...p, firstName: e.target.value }))}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Nom *</label>
                  <input
                    type="text"
                    placeholder="ex: Dupont"
                    value={draft.lastName}
                    onChange={(e) => setDraft((p) => ({ ...p, lastName: e.target.value }))}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>
            )}

            {/* Téléphones & Email */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-slate-600 mb-1">
                  {draft.clientType === 'professionnel' ? 'Téléphone principal (Pro) *' : 'Téléphone 1 *'}
                </label>
                <input
                  type="tel"
                  placeholder="06 12 34 56 78"
                  value={formatPhoneDisplay(draft.phone)}
                  onChange={(e) => setDraft((p) => ({ ...p, phone: normalizePhoneValue(e.target.value) }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {draft.clientType === 'professionnel' ? 'Téléphone 2 (Direct / Mobile)' : 'Téléphone 2 (optionnel)'}
                </label>
                <input
                  type="tel"
                  placeholder="01 23 45 67 89"
                  value={formatPhoneDisplay(draft.secondaryPhone)}
                  onChange={(e) => setDraft((p) => ({ ...p, secondaryPhone: normalizePhoneValue(e.target.value) }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">
                  {draft.clientType === 'professionnel' ? 'Email professionnel / facturation' : 'Email'}
                </label>
                <input
                  type="email"
                  placeholder={draft.clientType === 'professionnel' ? 'ex: contact@entreprise.fr' : 'ex: jean.dupont@email.fr'}
                  value={draft.email}
                  onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>
            </div>

            {/* Adresse & Complément */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-slate-600 mb-1">
                  {draft.clientType === 'professionnel' ? 'Adresse du siège / établissement' : 'Adresse postale'}
                </label>
                <input
                  type="text"
                  placeholder="Numéro et nom de la voie (ex: 15 Rue de la Paix)"
                  value={draft.address}
                  onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Complément d'adresse</label>
                <input
                  type="text"
                  placeholder={
                    draft.clientType === 'professionnel'
                      ? 'ex: ZA Nord, Bâtiment B, Service IT...'
                      : 'ex: Bâtiment A, Étage 3, Appt 12, Digicode...'
                  }
                  value={draft.addressComplement}
                  onChange={(e) => setDraft((p) => ({ ...p, addressComplement: e.target.value }))}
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
                  value={draft.postalCode}
                  onChange={(e) => setDraft((p) => ({ ...p, postalCode: e.target.value }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-slate-600 mb-1">Ville</label>
                <input
                  type="text"
                  placeholder="ex: Paris"
                  value={draft.city}
                  onChange={(e) => setDraft((p) => ({ ...p, city: e.target.value }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>
            </div>

            {showInternalNotes && (
              <div>
                <label className="block text-slate-600 mb-1">Notes internes client</label>
                <textarea
                  rows={2}
                  placeholder="Observations sur le client..."
                  value={draft.internalNotes}
                  onChange={(e) => setDraft((p) => ({ ...p, internalNotes: e.target.value }))}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white resize-none"
                />
              </div>
            )}

            {submitMode === 'inline' && (
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setError(null);
                  }}
                  className="px-3 py-1.5 border border-slate-200 bg-white text-slate-600 rounded-lg text-[11px] font-semibold hover:bg-slate-100"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={createClientFromDraft}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold shadow-2xs"
                >
                  Créer & Sélectionner
                </button>
              </div>
            )}
          </div>
        ) : selectedClient ? (
          <div className="p-3.5 bg-slate-50/70 border border-slate-200/90 rounded-xl flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 shadow-2xs">
                {selectedClient.clientType === 'professionnel' || selectedClient.company ? (
                  <Building2 className="w-4 h-4" />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900 text-sm">
                    {selectedClient.company
                      ? selectedClient.company
                      : `${selectedClient.civility} ${selectedClient.firstName} ${selectedClient.lastName}`}
                  </span>
                  {showLoyaltyBadge && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-900 font-mono font-semibold border border-slate-200">
                      {selectedClient.loyaltyPoints} pts fidélité
                    </span>
                  )}
                  {selectedClient.company && (selectedClient.firstName || selectedClient.lastName) && (
                    <span className="text-xs text-slate-600 font-medium">
                      ({selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName})
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 text-xs mt-1 font-mono">
                  <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                    {formatPhoneDisplay(selectedClient.phone)}
                  </span>
                  {selectedClient.secondaryPhone && (
                    <span className="font-semibold text-slate-700 inline-flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-500 shrink-0" />
                      {selectedClient.secondaryPhone}
                    </span>
                  )}
                  {selectedClient.email && (
                    <span className="font-sans text-slate-500 inline-flex items-center gap-1">
                      <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                      {selectedClient.email}
                    </span>
                  )}
                  {(selectedClient.address || selectedClient.addressComplement || selectedClient.city) && (
                    <span className="font-sans text-slate-500 inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>
                        {selectedClient.address}
                        {selectedClient.addressComplement ? ` (${selectedClient.addressComplement})` : ''}
                        {selectedClient.postalCode || selectedClient.city
                          ? `, ${selectedClient.postalCode} ${selectedClient.city}`.trim()
                          : ''}
                      </span>
                    </span>
                  )}
                  {selectedClient.siret && (
                    <span className="text-slate-600">SIRET : {selectedClient.siret}</span>
                  )}
                  {(selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)) && (
                    <span className="text-slate-600">
                      TVA : {selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectClient(null);
                setSearchQuery('');
                setError(null);
                setScanFeedback(null);
              }}
              className="px-2.5 py-1 text-xs text-slate-900 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded-md font-medium transition-colors shrink-0"
            >
              Changer
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus={autoFocusSearch}
                placeholder={searchPlaceholder}
                value={searchQuery}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !searchQuery.trim()) return;
                  const matched = findClientByLoyaltyCode(clients, searchQuery);
                  if (matched) {
                    e.preventDefault();
                    onSelectClient(matched);
                    setSearchQuery('');
                    setError(null);
                    setScanFeedback(`Client identifié par carte fidélité (${getClientLoyaltyCode(matched)}).`);
                    setTimeout(() => setScanFeedback(null), 4000);
                  }
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  if (isLoyaltyBarcodeFormat(next)) {
                    const matched = findClientByLoyaltyCode(clients, next);
                    if (matched) {
                      onSelectClient(matched);
                      setSearchQuery('');
                      setError(null);
                      setScanFeedback(`Client identifié par carte fidélité (${getClientLoyaltyCode(matched)}).`);
                      setTimeout(() => setScanFeedback(null), 4000);
                      return;
                    }
                  }
                  setSearchQuery(next);
                  if (error) setError(null);
                  if (scanFeedback) setScanFeedback(null);
                }}
                className="w-full text-xs pl-9 pr-8 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Liste déroulante visible uniquement lors d'une saisie */}
            {searchQuery.trim().length > 0 && (
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-sm">
                {filteredClients.length > 0 ? (
                  filteredClients.slice(0, 8).map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => {
                        onSelectClient(c);
                        setSearchQuery('');
                        setError(null);
                      }}
                      className="w-full text-left p-2.5 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {c.civility} {c.firstName} {c.lastName}{' '}
                          {c.company && <span className="text-slate-500 font-normal">({c.company})</span>}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2 mt-0.5 truncate">
                          <span className="font-semibold text-slate-700">{formatPhoneDisplay(c.phone)}</span>
                          {c.city && (
                            <span className="truncate">
                              · {c.postalCode} {c.city}
                            </span>
                          )}
                          {!c.city && c.email && <span className="truncate font-sans">· {c.email}</span>}
                        </div>
                      </div>
                      {showLoyaltyBadge && (
                        <div className="text-right shrink-0">
                          <span className="text-[11px] font-mono font-bold text-slate-900 bg-slate-100/60 px-2 py-0.5 rounded">
                            {c.loyaltyPoints} pts
                          </span>
                        </div>
                      )}
                    </button>
                  ))
                ) : (
                  <div className="p-4 text-center text-xs text-slate-500 space-y-1">
                    <p>Aucun client trouvé pour « {searchQuery} »</p>
                    <button
                      type="button"
                      onClick={startCreateFromSearch}
                      className="text-xs text-slate-700 hover:text-slate-900 font-bold underline cursor-pointer"
                    >
                      + Créer la fiche de ce client maintenant
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

ClientSearchAndQuickCreate.displayName = 'ClientSearchAndQuickCreate';
