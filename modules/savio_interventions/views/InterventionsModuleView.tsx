/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Client,
  OnSiteIntervention,
  SAVTicket,
  User,
} from '@/src/types';
import { api } from '@/src/services/api';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  ClientSearchAndQuickCreate,
  ClientSearchAndQuickCreateHandle,
  getClientDisplayLabel,
} from '@/src/components/common/ClientSearchAndQuickCreate';
import {
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';

export interface InterventionsModuleViewProps {
  currentUser: User;
  onDataUpdated: () => void;
  onSelectTicket?: (ticket: SAVTicket) => void;
}

const KNOWN_BRANDS = [
  'Apple',
  'Samsung',
  'Dell',
  'HP',
  'Lenovo',
  'Asus',
  'Acer',
  'Sony',
  'Microsoft',
  'LG',
  'Synology',
  'Netgear',
  'Nintendo',
  'Canon',
  'Epson',
  'Huawei',
  'Xiaomi',
];

function getModuleConfig() {
  const mod = api
    .getModules()
    .find(
      (m) =>
        m.id === 'mod_interventions' ||
        m.technicalName === 'savapp_interventions' ||
        m.hooks.includes('displayInterventionsModule')
    );
  const cfg = mod?.config || {};
  return {
    defaultSlot:
      typeof cfg.defaultSlot === 'string' && cfg.defaultSlot.trim()
        ? cfg.defaultSlot.trim()
        : '14h00 - 16h00',
    baseLaborFeeTTC:
      typeof cfg.baseLaborFeeTTC === 'number' && !Number.isNaN(cfg.baseLaborFeeTTC)
        ? Math.max(0, cfg.baseLaborFeeTTC)
        : 60,
    defaultIntakeFeeTTC:
      typeof cfg.defaultIntakeFeeTTC === 'number' && !Number.isNaN(cfg.defaultIntakeFeeTTC)
        ? Math.max(0, cfg.defaultIntakeFeeTTC)
        : 20,
    autoCalculateDistance: cfg.autoCalculateDistance !== false,
  };
}

export const InterventionsModuleView: React.FC<InterventionsModuleViewProps> = ({
  currentUser,
  onDataUpdated,
  onSelectTicket,
}) => {
  const moduleCfg = getModuleConfig();
  const shopInfo = api.getShopInfo();
  const savClients = api.getClients();
  const interventions = api.getInterventions();

  const [searchQuery, setSearchQuery] = useState('');
  const [showNewInterventionModal, setShowNewInterventionModal] = useState(false);
  const [alsoCreateTicket, setAlsoCreateTicket] = useState(false);

  const [interventionForm, setInterventionForm] = useState(() => {
    const initialTravel = api.calculateTravelFee(0, shopInfo);
    return {
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      addressComplement: '',
      accessInfo: '',
      postalCode: '',
      city: '',
      equipmentDescription: '',
      reportedIssue: '',
      scheduledDate: new Date().toISOString().slice(0, 10),
      scheduledSlot: moduleCfg.defaultSlot,
      distanceKm: 0,
      travelFeeHT: initialTravel.totalHT,
      travelFeeTTC: initialTravel.totalTTC,
      technicianId: currentUser.id,
      technicianName: currentUser.name,
    };
  });

  const [interventionSelectedClient, setInterventionSelectedClient] = useState<Client | null>(null);
  const interventionClientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);
  const [interventionFormError, setInterventionFormError] = useState<string | null>(null);
  const [interventionSameAddressAsClient, setInterventionSameAddressAsClient] = useState(true);
  const [interventionDistanceLoading, setInterventionDistanceLoading] = useState(false);
  const [interventionDistanceError, setInterventionDistanceError] = useState<string | null>(null);
  const [interventionDistanceMeta, setInterventionDistanceMeta] = useState<{
    durationMinutes: number;
    source: 'route' | 'estimated';
    destinationLabel: string;
  } | null>(null);

  const [interventionToConvert, setInterventionToConvert] = useState<OnSiteIntervention | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const [conversionForm, setConversionForm] = useState({
    category: 'Informatique',
    brand: 'Synology',
    model: '',
    reportedProblem: '',
    urgency: 'standard' as SAVTicket['urgency'],
    intakeFee: moduleCfg.defaultIntakeFeeTTC,
  });

  const applyInterventionDistanceKm = (km: number) => {
    const freshShop = api.getShopInfo();
    const calc = api.calculateTravelFee(km, freshShop);
    setInterventionForm((prev) => ({
      ...prev,
      distanceKm: calc.distanceKm,
      travelFeeHT: calc.totalHT,
      travelFeeTTC: calc.totalTTC,
    }));
  };

  const handleCalculateInterventionDistance = async (overrideDest?: {
    address: string;
    postalCode?: string;
    city?: string;
  }) => {
    setInterventionDistanceError(null);
    const dest = overrideDest || {
      address: interventionForm.clientAddress,
      postalCode: interventionForm.postalCode,
      city: interventionForm.city,
    };
    if (!dest.address.trim() && !dest.city?.trim()) {
      setInterventionDistanceError("Renseignez d'abord l'adresse d'intervention.");
      return;
    }

    setInterventionDistanceLoading(true);
    try {
      const result = await api.calculateDistanceFromShop(dest);
      applyInterventionDistanceKm(result.distanceKm);
      setInterventionDistanceMeta({
        durationMinutes: result.durationMinutes,
        source: result.source,
        destinationLabel: result.destinationLabel,
      });
    } catch (err: any) {
      setInterventionDistanceError(err?.message || 'Impossible de calculer la distance.');
      setInterventionDistanceMeta(null);
    } finally {
      setInterventionDistanceLoading(false);
    }
  };

  useEffect(() => {
    if (!moduleCfg.autoCalculateDistance) return;
    const addr = interventionForm.clientAddress.trim();
    const city = interventionForm.city.trim();
    if (addr.length >= 3 || city.length >= 2) {
      const timer = setTimeout(() => {
        void handleCalculateInterventionDistance();
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [
    moduleCfg.autoCalculateDistance,
    interventionForm.clientAddress,
    interventionForm.postalCode,
    interventionForm.city,
  ]);

  const syncInterventionAddressFromClient = (client: Client) => {
    setInterventionForm((prev) => ({
      ...prev,
      clientAddress: client.address || '',
      addressComplement: client.addressComplement || '',
      postalCode: client.postalCode || '',
      city: client.city || '',
    }));
    if (!moduleCfg.autoCalculateDistance) return;
    const freshShop = api.getShopInfo();
    if (
      [freshShop.address, freshShop.postalCode, freshShop.city].filter(Boolean).join(' ').trim().length >= 3 &&
      [client.address, client.postalCode, client.city].filter(Boolean).join(' ').trim().length >= 3
    ) {
      void handleCalculateInterventionDistance({
        address: client.address || '',
        postalCode: client.postalCode || '',
        city: client.city || '',
      });
    }
  };

  const handleSelectInterventionClient = (client: Client | null) => {
    setInterventionSelectedClient(client);
    setInterventionFormError(null);
    if (client && interventionSameAddressAsClient) {
      syncInterventionAddressFromClient(client);
    }
  };

  const handleCreateIntervention = (e: React.FormEvent) => {
    e.preventDefault();
    setInterventionFormError(null);

    if (!interventionSelectedClient) {
      setInterventionFormError('Veuillez sélectionner un client existant ou créer une fiche client.');
      return;
    }

    const resolvedClientName = getClientDisplayLabel(interventionSelectedClient);
    const useClientAddress =
      interventionSameAddressAsClient && Boolean(interventionSelectedClient.address?.trim());
    const resolvedAddress = useClientAddress
      ? interventionSelectedClient.address.trim()
      : interventionForm.clientAddress.trim();
    const resolvedAddressComplement = useClientAddress
      ? (interventionSelectedClient.addressComplement || '').trim()
      : interventionForm.addressComplement.trim();
    const resolvedPostalCode = useClientAddress
      ? interventionSelectedClient.postalCode || interventionForm.postalCode.trim()
      : interventionForm.postalCode.trim();
    const resolvedCity = useClientAddress
      ? interventionSelectedClient.city || interventionForm.city.trim()
      : interventionForm.city.trim();

    if (!resolvedAddress) {
      setInterventionFormError("Veuillez renseigner l'adresse de l'intervention.");
      return;
    }

    const created = api.createIntervention({
      scheduledDate: interventionForm.scheduledDate,
      scheduledSlot: interventionForm.scheduledSlot,
      clientId: interventionSelectedClient.id,
      clientName: resolvedClientName || 'Client Sur Site',
      clientPhone: interventionSelectedClient.phone,
      clientAddress: resolvedAddress,
      addressComplement: resolvedAddressComplement || undefined,
      accessInfo: interventionForm.accessInfo.trim() || undefined,
      postalCode: resolvedPostalCode,
      city: resolvedCity,
      technicianId: interventionForm.technicianId,
      technicianName: interventionForm.technicianName,
      equipmentDescription: interventionForm.equipmentDescription,
      reportedIssue: interventionForm.reportedIssue,
      distanceKm: Number(interventionForm.distanceKm) || 0,
      travelFeeHT: Number(interventionForm.travelFeeHT),
      travelFeeTTC: Number(interventionForm.travelFeeTTC),
      status: 'scheduled',
      totalTTC: Number(interventionForm.travelFeeTTC) + moduleCfg.baseLaborFeeTTC,
      paymentStatus: 'pending',
    });

    if (alsoCreateTicket) {
      const ticket = api.convertInterventionToTicket(created.id);
      if (onSelectTicket) {
        onSelectTicket(ticket);
      }
    }

    const resetTravel = api.calculateTravelFee(0, api.getShopInfo());
    setInterventionForm((prev) => ({
      ...prev,
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      addressComplement: '',
      accessInfo: '',
      postalCode: '',
      city: '',
      equipmentDescription: '',
      reportedIssue: '',
      scheduledSlot: moduleCfg.defaultSlot,
      distanceKm: 0,
      travelFeeHT: resetTravel.totalHT,
      travelFeeTTC: resetTravel.totalTTC,
    }));
    setInterventionSelectedClient(null);
    interventionClientPickerRef.current?.reset();
    setInterventionFormError(null);
    setInterventionDistanceError(null);
    setInterventionDistanceMeta(null);
    setInterventionSameAddressAsClient(true);
    setShowNewInterventionModal(false);
    setAlsoCreateTicket(false);
    onDataUpdated();
  };

  const handleOpenConvertModal = (item: OnSiteIntervention) => {
    const desc = item.equipmentDescription || '';
    const foundBrand =
      KNOWN_BRANDS.find((b) => desc.toLowerCase().includes(b.toLowerCase())) || 'Multimarque';

    let category = 'Informatique';
    const lowerDesc = desc.toLowerCase();
    if (
      lowerDesc.includes('pc') ||
      lowerDesc.includes('ordinateur') ||
      lowerDesc.includes('laptop') ||
      lowerDesc.includes('macbook') ||
      lowerDesc.includes('serveur') ||
      lowerDesc.includes('nas')
    ) {
      category = 'Informatique';
    } else if (
      lowerDesc.includes('iphone') ||
      lowerDesc.includes('smartphone') ||
      lowerDesc.includes('téléphone')
    ) {
      category = 'Téléphone';
    } else if (lowerDesc.includes('ipad') || lowerDesc.includes('tablette')) {
      category = 'Tablette';
    } else if (
      lowerDesc.includes('tv') ||
      lowerDesc.includes('téléviseur') ||
      lowerDesc.includes('son') ||
      lowerDesc.includes('audio')
    ) {
      category = 'Audio / TV';
    } else if (
      lowerDesc.includes('switch') ||
      lowerDesc.includes('console') ||
      lowerDesc.includes('playstation') ||
      lowerDesc.includes('xbox')
    ) {
      category = 'Console';
    }

    setConversionError(null);
    setConversionForm({
      category,
      brand: foundBrand,
      model: desc,
      reportedProblem: item.reportedIssue,
      urgency: 'standard',
      intakeFee: item.travelFeeTTC || moduleCfg.defaultIntakeFeeTTC,
    });
    setInterventionToConvert(item);
  };

  const handleConfirmConvert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!interventionToConvert) return;
    setConversionError(null);
    try {
      const ticket = api.convertInterventionToTicket(interventionToConvert.id, {
        category: conversionForm.category,
        brand: conversionForm.brand,
        model: conversionForm.model,
        reportedProblem: conversionForm.reportedProblem,
        urgency: conversionForm.urgency,
        intakeFee: Number(conversionForm.intakeFee),
      });

      onDataUpdated();
      setInterventionToConvert(null);

      if (onSelectTicket) {
        onSelectTicket(ticket);
      }
    } catch (err: any) {
      setConversionError(err?.message || "Erreur lors de la conversion de l'intervention en ticket.");
    }
  };

  const filteredInterventions = interventions.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      item.interventionNumber.toLowerCase().includes(q) ||
      item.clientName.toLowerCase().includes(q) ||
      item.clientAddress.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <PageHeader
        tab="interventions"
        actions={
          <button
            type="button"
            onClick={() => {
              const freshTravel = api.calculateTravelFee(
                interventionForm.distanceKm,
                api.getShopInfo()
              );
              setInterventionForm((prev) => ({
                ...prev,
                scheduledSlot: prev.scheduledSlot || moduleCfg.defaultSlot,
                travelFeeHT: freshTravel.totalHT,
                travelFeeTTC: freshTravel.totalTTC,
              }));
              setShowNewInterventionModal(true);
            }}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Planifier Intervention</span>
          </button>
        }
      />

      {/* Header KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <span className="text-[11px] font-semibold text-slate-500 uppercase block">
            Total Missions sur Site
          </span>
          <span className="text-xl font-extrabold text-slate-900 mt-1 block">
            {interventions.length} missions
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <span className="text-[11px] font-semibold text-slate-700 uppercase block">
            Planifiées &amp; En Route
          </span>
          <span className="text-xl font-extrabold text-slate-900 mt-1 block">
            {
              interventions.filter((i) =>
                ['scheduled', 'en_route', 'in_progress'].includes(i.status)
              ).length
            }
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <span className="text-[11px] font-semibold text-slate-700 uppercase block">
            Terminées avec Succès
          </span>
          <span className="text-xl font-extrabold text-slate-900 mt-1 block">
            {interventions.filter((i) => i.status === 'completed').length}
          </span>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-end">
        <div className="relative w-full sm:w-80 sm:ml-auto">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par numéro, client, adresse..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-slate-400 focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* List of Interventions */}
      <div className="space-y-3">
        {filteredInterventions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
            Aucune intervention extérieure enregistrée.
          </div>
        ) : (
          filteredInterventions.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded text-xs">
                    {item.interventionNumber}
                  </span>
                  <span className="text-xs text-slate-500">
                    Date : <strong>{item.scheduledDate}</strong> ({item.scheduledSlot})
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-900">
                    {item.status === 'scheduled' && 'Planifiée'}
                    {item.status === 'en_route' && 'Technicien En Route'}
                    {item.status === 'in_progress' && 'En Cours sur Site'}
                    {item.status === 'completed' && 'Terminée'}
                    {item.status === 'cancelled' && 'Annulée'}
                  </span>
                  {item.ticketCode && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-slate-100 text-slate-900 flex items-center gap-1 font-mono">
                      <Wrench className="w-3 h-3 text-slate-700" />
                      {item.ticketCode}
                    </span>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm">
                    {item.clientName} • {item.equipmentDescription}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Problème : <strong>{item.reportedIssue}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-500 flex-wrap">
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    <span>
                      {item.clientAddress}
                      {item.addressComplement ? ` (${item.addressComplement})` : ''},{' '}
                      {item.postalCode} {item.city}
                    </span>
                    <a
                      href={`https://maps.google.com/?q=${encodeURIComponent(
                        item.clientAddress + ' ' + item.city
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-700 hover:underline inline-flex items-center gap-0.5 text-[11px] ml-1"
                    >
                      GPS <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    <span>{item.clientPhone}</span>
                  </div>
                  <div>
                    Intervenant : <strong>{item.technicianName}</strong>
                  </div>
                </div>

                {item.accessInfo && (
                  <div className="text-[11px] text-slate-900 bg-slate-50/80 px-2.5 py-1.5 rounded-lg border border-slate-200/70 inline-block">
                    <strong>Info accès :</strong> {item.accessInfo}
                  </div>
                )}

                {item.diagnosticReport && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <strong>Rapport d&apos;intervention :</strong> {item.diagnosticReport}
                  </div>
                )}
              </div>

              {/* Actions & Financial */}
              <div className="flex flex-col sm:flex-row lg:flex-col items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0">
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block uppercase">
                    Forfait Déplacement + MO
                  </span>
                  <span className="text-lg font-mono font-bold text-slate-900">
                    {item.totalTTC.toFixed(2)} € TTC
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    Dont déplacement : {item.travelFeeTTC.toFixed(2)} € TTC
                    {typeof item.distanceKm === 'number' && item.distanceKm > 0
                      ? ` (${item.distanceKm} km)`
                      : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {item.ticketCode ? (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                      <span className="text-slate-900 font-semibold font-mono flex items-center gap-1">
                        <Wrench className="w-3.5 h-3.5 text-slate-700" />
                        Ticket : {item.ticketCode}
                      </span>
                      {onSelectTicket && (
                        <button
                          type="button"
                          onClick={() => {
                            const t = api
                              .getTickets()
                              .find(
                                (tkt) =>
                                  tkt.code === item.ticketCode || tkt.id === item.ticketId
                              );
                            if (t) onSelectTicket(t);
                          }}
                          className="text-slate-700 hover:text-slate-900 font-bold underline text-[11px] ml-1"
                        >
                          Ouvrir →
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenConvertModal(item)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs flex items-center gap-1.5"
                      title="Transférer cette intervention en atelier et ouvrir un dossier SAV complet"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Transformer en Ticket SAV</span>
                    </button>
                  )}

                  {item.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => {
                        api.updateInterventionStatus(
                          item.id,
                          'completed',
                          'Intervention sur site effectuée avec succès et validée par le client.',
                          'paid_on_site'
                        );
                        onDataUpdated();
                      }}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs"
                    >
                      Clôturer Intervention
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* MODAL : NOUVELLE INTERVENTION EXTÉRIEURE */}
      {showNewInterventionModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">
                Planifier une Intervention Sur Site
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowNewInterventionModal(false);
                  interventionClientPickerRef.current?.reset();
                  setInterventionFormError(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateIntervention} className="space-y-4 mt-4 text-xs">
              {interventionFormError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[11px] font-medium">
                  {interventionFormError}
                </div>
              )}

              <ClientSearchAndQuickCreate
                ref={interventionClientPickerRef}
                clients={savClients}
                selectedClient={interventionSelectedClient}
                onSelectClient={handleSelectInterventionClient}
                onClientCreated={() => onDataUpdated()}
                label="Client *"
                createButtonLabel="Nouveau client (Fiche complète)"
                backToSearchLabel="Rechercher un client existant"
                submitMode="inline"
                showInternalNotes
              />

              {/* Adresse d'intervention */}
              <div className="space-y-2.5 p-3 bg-slate-50/80 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Adresse de l&apos;Intervention *
                  </span>
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={interventionSameAddressAsClient}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setInterventionSameAddressAsClient(checked);
                        if (checked && interventionSelectedClient) {
                          syncInterventionAddressFromClient(interventionSelectedClient);
                        }
                      }}
                      className="rounded border-slate-300 text-slate-700 focus:ring-slate-900 cursor-pointer w-3.5 h-3.5"
                    />
                    <span>Même adresse que le client</span>
                  </label>
                </div>

                {interventionSameAddressAsClient &&
                  interventionSelectedClient &&
                  !interventionSelectedClient.address?.trim() && (
                    <div className="text-[11px] text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                      Aucune adresse postale renseignée sur la fiche de ce client. Veuillez la saisir
                      ci-dessous.
                    </div>
                  )}

                {(() => {
                  const lockedToClientAddress =
                    interventionSameAddressAsClient &&
                    Boolean(interventionSelectedClient?.address?.trim());
                  return (
                    <>
                      <div>
                        <input
                          type="text"
                          required
                          readOnly={lockedToClientAddress}
                          value={interventionForm.clientAddress}
                          onChange={(e) =>
                            setInterventionForm({
                              ...interventionForm,
                              clientAddress: e.target.value,
                            })
                          }
                          placeholder="Ex : Adresse complète du lieu d'intervention"
                          className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                            lockedToClientAddress
                              ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                              : 'bg-white'
                          }`}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">
                            Complément d&apos;adresse
                          </label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.addressComplement}
                            onChange={(e) =>
                              setInterventionForm({
                                ...interventionForm,
                                addressComplement: e.target.value,
                              })
                            }
                            placeholder="Ex : Bâtiment B, ZA Nord..."
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                              lockedToClientAddress
                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                : 'bg-white'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">
                            Info accès (digicode, étage, etc.)
                          </label>
                          <input
                            type="text"
                            value={interventionForm.accessInfo}
                            onChange={(e) =>
                              setInterventionForm({
                                ...interventionForm,
                                accessInfo: e.target.value,
                              })
                            }
                            placeholder="Ex : Digicode 4820A, 3e étage..."
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">
                            Code Postal
                          </label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.postalCode}
                            onChange={(e) =>
                              setInterventionForm({
                                ...interventionForm,
                                postalCode: e.target.value,
                              })
                            }
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl font-mono ${
                              lockedToClientAddress
                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                : 'bg-white'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">Ville</label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.city}
                            onChange={(e) =>
                              setInterventionForm({
                                ...interventionForm,
                                city: e.target.value,
                              })
                            }
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                              lockedToClientAddress
                                ? 'bg-slate-100 text-slate-600 cursor-not-allowed'
                                : 'bg-white'
                            }`}
                          />
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Équipements à Dépanner *
                </label>
                <input
                  type="text"
                  required
                  value={interventionForm.equipmentDescription}
                  onChange={(e) =>
                    setInterventionForm({
                      ...interventionForm,
                      equipmentDescription: e.target.value,
                    })
                  }
                  placeholder="Ex : Serveur NAS + 5 postes PC"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Panne Signalée</label>
                <textarea
                  rows={2}
                  value={interventionForm.reportedIssue}
                  onChange={(e) =>
                    setInterventionForm({
                      ...interventionForm,
                      reportedIssue: e.target.value,
                    })
                  }
                  placeholder="Description du dysfonctionnement..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={interventionForm.scheduledDate}
                    onChange={(e) =>
                      setInterventionForm({
                        ...interventionForm,
                        scheduledDate: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Créneau Horaire
                  </label>
                  <input
                    type="text"
                    value={interventionForm.scheduledSlot}
                    onChange={(e) =>
                      setInterventionForm({
                        ...interventionForm,
                        scheduledSlot: e.target.value,
                      })
                    }
                    placeholder={moduleCfg.defaultSlot}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Distance depuis la boutique & Calcul des frais de déplacement */}
              {(() => {
                const liveShop = api.getShopInfo();
                const travelBreakdown = api.calculateTravelFee(
                  interventionForm.distanceKm,
                  liveShop
                );
                const tvaRate = liveShop.defaultTvaRate ?? 20;
                return (
                  <div className="p-3.5 bg-slate-50/60 border border-slate-200/90 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-slate-700" />
                        <span>Kilomètres &amp; Frais de déplacement</span>
                      </span>
                      <button
                        type="button"
                        disabled={interventionDistanceLoading}
                        onClick={() => void handleCalculateInterventionDistance()}
                        className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 underline disabled:opacity-50"
                      >
                        {interventionDistanceLoading ? 'Calcul...' : 'Recalculer'}
                      </button>
                    </div>

                    {interventionDistanceError && (
                      <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px]">
                        {interventionDistanceError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Distance (km)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={interventionForm.distanceKm}
                          onChange={(e) => {
                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                            setInterventionDistanceMeta(null);
                            applyInterventionDistanceKm(val);
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono font-semibold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Frais de déplacement (€ TTC)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={interventionForm.travelFeeTTC}
                          onChange={(e) => {
                            const ttc = Math.max(0, parseFloat(e.target.value) || 0);
                            const ht =
                              Math.round((ttc / (1 + tvaRate / 100)) * 100) / 100;
                            setInterventionForm((prev) => ({
                              ...prev,
                              travelFeeTTC: ttc,
                              travelFeeHT: ht,
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Montant HT (€)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={`${interventionForm.travelFeeHT.toFixed(2)} € HT`}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-100 font-mono text-slate-600"
                        />
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span>
                        Zone {travelBreakdown.baseZoneKm} km :{' '}
                        <strong>{travelBreakdown.baseFeeTTC.toFixed(2)} €</strong>
                        {travelBreakdown.extraKm > 0 ? (
                          <>
                            {' '}
                            + {travelBreakdown.extraKm} km suppl. (
                            {travelBreakdown.extraFeeTTC.toFixed(2)} € /{' '}
                            {travelBreakdown.extraStepKm === 1
                              ? 'km'
                              : `${travelBreakdown.extraStepKm} km`}
                            ) ={' '}
                            <strong>+{travelBreakdown.extraSupplementTTC.toFixed(2)} €</strong>
                          </>
                        ) : (
                          ' (dans la zone incluse)'
                        )}
                      </span>
                      {interventionDistanceMeta && (
                        <span className="text-[10px] text-slate-900 font-medium">
                          ~{interventionDistanceMeta.durationMinutes} min de trajet (
                          {interventionDistanceMeta.source === 'route'
                            ? 'itinéraire routier'
                            : 'estimation'}
                          )
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl flex items-center gap-2.5">
                <input
                  type="checkbox"
                  id="alsoCreateTicketCheck"
                  checked={alsoCreateTicket}
                  onChange={(e) => setAlsoCreateTicket(e.target.checked)}
                  className="rounded border-slate-300 text-slate-700 focus:ring-slate-900 cursor-pointer w-4 h-4"
                />
                <label
                  htmlFor="alsoCreateTicketCheck"
                  className="text-xs text-slate-900 font-medium cursor-pointer"
                >
                  Ouvrir simultanément un <strong>Ticket SAV Atelier</strong> lié à cette
                  intervention
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewInterventionModal(false);
                    interventionClientPickerRef.current?.reset();
                    setInterventionFormError(null);
                    setInterventionDistanceError(null);
                    setInterventionDistanceMeta(null);
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold shadow-xs"
                >
                  Confirmer Mission
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL : TRANSFORMER INTERVENTION EN TICKET SAV */}
      {interventionToConvert && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Transformer en Ticket SAV Atelier
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Intervention {interventionToConvert.interventionNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInterventionToConvert(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmConvert} className="space-y-4 mt-4 text-xs">
              {conversionError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[11px] font-medium">
                  {conversionError}
                </div>
              )}

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Client &amp; Coordonnées
                </div>
                <div className="font-bold text-slate-900 text-sm">
                  {interventionToConvert.clientName}
                </div>
                <div className="text-slate-600 flex items-center gap-2 mt-0.5 flex-wrap">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono">{interventionToConvert.clientPhone}</span>
                  <span aria-hidden="true">·</span>
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    {interventionToConvert.clientAddress}, {interventionToConvert.city}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Catégorie Matériel *
                  </label>
                  <select
                    value={conversionForm.category}
                    onChange={(e) =>
                      setConversionForm({ ...conversionForm, category: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Informatique">Informatique / PC / Serveur</option>
                    <option value="Téléphone">Téléphone / Smartphone</option>
                    <option value="Tablette">Tablette</option>
                    <option value="Audio / TV">Audio / TV / Vidéo</option>
                    <option value="Console">Console de Jeux</option>
                    <option value="Matériel Réseau">Réseau &amp; NAS</option>
                    <option value="Matériel Électronique">Autre Matériel Électronique</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Marque *</label>
                  <input
                    type="text"
                    required
                    value={conversionForm.brand}
                    onChange={(e) =>
                      setConversionForm({ ...conversionForm, brand: e.target.value })
                    }
                    placeholder="Ex : Dell, Synology, Apple..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Modèle / Équipement *
                </label>
                <input
                  type="text"
                  required
                  value={conversionForm.model}
                  onChange={(e) =>
                    setConversionForm({ ...conversionForm, model: e.target.value })
                  }
                  placeholder="Ex : NAS DS920+, PC Portable..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Panne / Problème Constaté *
                </label>
                <textarea
                  rows={2}
                  required
                  value={conversionForm.reportedProblem}
                  onChange={(e) =>
                    setConversionForm({
                      ...conversionForm,
                      reportedProblem: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Degré d&apos;Urgence
                  </label>
                  <select
                    value={conversionForm.urgency}
                    onChange={(e) =>
                      setConversionForm({
                        ...conversionForm,
                        urgency: e.target.value as SAVTicket['urgency'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="standard">Standard (48h - 72h)</option>
                    <option value="express">Express (24h)</option>
                    <option value="urgent">Urgent (&lt; 4h)</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Prise en Charge / Déplacement (€ TTC)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={conversionForm.intakeFee}
                    onChange={(e) =>
                      setConversionForm({
                        ...conversionForm,
                        intakeFee: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl text-slate-600 text-[11px] leading-relaxed">
                Le dossier SAV sera créé immédiatement, le client sera synchronisé dans votre base,
                et l&apos;intervention restera liée au numéro de ticket.
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInterventionToConvert(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Générer le Ticket SAV Atelier</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
