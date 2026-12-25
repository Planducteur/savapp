/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { SAVTicket } from '@/src/types';
import { X, Code, Check, Tag, ReceiptText, Plus, Minus } from 'lucide-react';
import { api } from '@/src/services/api';
import { ForgeSegmentedTabs } from '@/src/components/ui';
import { QrCodeSvg } from './QrCodeSvg';
import { BarcodeSvg } from './BarcodeSvg';
import { PatternPreviewSvg } from './PatternPreviewSvg';
import { PrintDocumentButton, PrintPageSize } from './PrintDocument';

interface ThermalReceiptModalProps {
  ticket: SAVTicket;
  onClose: () => void;
  initialTab?: 'receipt' | 'labels';
}

interface LabelEntry {
  id: string;
  kind: 'device' | 'accessory';
  title: string;
  identifier: string;
  passcodeText: string;
  notes: string;
  quantity: number;
  enabled: boolean;
}

function buildInitialLabels(ticket: SAVTicket): LabelEntry[] {
  const deviceName = [ticket.device.brand, ticket.device.model].filter(Boolean).join(' ').trim() || 'Appareil SAV';
  const passcodeText =
    ticket.device.unlockType === 'pattern' &&
    (ticket.device.unlockPatternSequence?.length || ticket.device.unlockPatternSvg)
      ? `Schéma ${ticket.device.unlockPatternSequence?.map((n) => n + 1).join('-') || 'tracé'}`
      : ticket.device.passcode || 'N/A';

  const entries: LabelEntry[] = [
    {
      id: 'device-main',
      kind: 'device',
      title: deviceName,
      identifier: ticket.device.serialNumber || ticket.code,
      passcodeText,
      notes: ticket.reportedProblem || 'N/A',
      quantity: 1,
      enabled: true,
    },
  ];

  const accessories = Array.isArray(ticket.device.accessoriesLeft)
    ? ticket.device.accessoriesLeft.filter((a) => String(a).trim().length > 0)
    : [];

  accessories.forEach((acc, idx) => {
    entries.push({
      id: `accessory-${idx}-${acc}`,
      kind: 'accessory',
      title: acc.trim(),
      identifier: ticket.code,
      passcodeText: 'N/A',
      notes: `Accessoire (${deviceName})`,
      quantity: 1,
      enabled: true,
    });
  });

  return entries;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({
  ticket,
  onClose,
  initialTab = 'receipt',
}) => {
  const [activeTab, setActiveTab] = useState<'receipt' | 'labels'>(initialTab);
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [labelFormat, setLabelFormat] = useState<'80mm' | '58mm'>('80mm');
  const [showRawEscPos, setShowRawEscPos] = useState(false);
  const [copied, setCopied] = useState(false);

  const [labelEntries, setLabelEntries] = useState<LabelEntry[]>(() => buildInitialLabels(ticket));
  const [binLocation, setBinLocation] = useState('');
  const [customAccessoryName, setCustomAccessoryName] = useState('');
  const [printCount, setPrintCount] = useState<number>(ticket.printCount || 0);
  const [lastPrintedAt, setLastPrintedAt] = useState<string | undefined>(ticket.lastPrintedAt);

  useEffect(() => {
    setLabelEntries(buildInitialLabels(ticket));
  }, [ticket.id, ticket.device.accessoriesLeft.join('|')]);

  useEffect(() => {
    setPrintCount(ticket.printCount || 0);
    setLastPrintedAt(ticket.lastPrintedAt);
  }, [ticket.id, ticket.printCount, ticket.lastPrintedAt]);

  const trackingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?track=${encodeURIComponent(ticket.code)}`
      : `/?track=${encodeURIComponent(ticket.code)}`;

  const clientFullName =
    [ticket.client.firstName, ticket.client.lastName].filter(Boolean).join(' ').trim() || 'Client SAV';

  const expandedLabels = useMemo(() => {
    const list: Array<{ entry: LabelEntry; copyNumber: number; entryCopyCount: number }> = [];
    for (const entry of labelEntries) {
      if (!entry.enabled || entry.quantity <= 0) continue;
      for (let i = 1; i <= entry.quantity; i++) {
        list.push({ entry, copyNumber: i, entryCopyCount: entry.quantity });
      }
    }
    return list;
  }, [labelEntries]);

  const deviceLabelsCount = useMemo(
    () =>
      labelEntries
        .filter((e) => e.enabled && e.kind === 'device')
        .reduce((acc, e) => acc + e.quantity, 0),
    [labelEntries]
  );

  const accessoryLabelsCount = useMemo(
    () =>
      labelEntries
        .filter((e) => e.enabled && e.kind === 'accessory')
        .reduce((acc, e) => acc + e.quantity, 0),
    [labelEntries]
  );

  const totalLabelsCount = expandedLabels.length;

  const updateLabelEntry = (id: string, patch: Partial<LabelEntry>) => {
    setLabelEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleAdjustQuantity = (id: string, delta: number) => {
    setLabelEntries((prev) =>
      prev.map((e) => {
        if (e.id !== id) return e;
        const nextQty = Math.max(0, Math.min(20, e.quantity + delta));
        return {
          ...e,
          quantity: nextQty,
          enabled: nextQty > 0,
        };
      })
    );
  };

  const handleAddCustomAccessoryLabel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customAccessoryName.trim();
    if (!cleaned) return;
    const deviceName = [ticket.device.brand, ticket.device.model].filter(Boolean).join(' ').trim() || 'Appareil SAV';
    setLabelEntries((prev) => [
      ...prev,
      {
        id: `accessory-custom-${Date.now()}`,
        kind: 'accessory',
        title: cleaned,
        identifier: ticket.code,
        passcodeText: 'N/A',
        notes: `Accessoire (${deviceName})`,
        quantity: 1,
        enabled: true,
      },
    ]);
    setCustomAccessoryName('');
  };

  const generateRawEscPos = () => {
    const shopName = (api.getShopInfo().name || 'ATELIER SAV').toUpperCase();
    const duplicateBlock =
      printCount >= 1
        ? `--------------------------------
         *** DUPLICATA ***
  Impression n° ${printCount + 1}${
            lastPrintedAt ? ` (Préc. ${new Date(lastPrintedAt).toLocaleString('fr-FR')})` : ''
          }
`
        : '';
    return `[ESC @]                     ; Initialiser imprimante
[ESC a 1]                   ; Centrer texte
================================
${shopName.padStart(Math.floor((32 + shopName.length) / 2), ' ')}
    RÉPARATION ÉLECTRONIQUE    
================================
${duplicateBlock}[ESC a 0]                   ; Aligner gauche
Date : ${new Date(ticket.createdAt).toLocaleDateString('fr-FR')} ${new Date(ticket.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
Ticket N° : ${ticket.code}
Tech : ${ticket.assignedTechnicianName}
--------------------------------
CLIENT :
${ticket.client.civility} ${ticket.client.firstName} ${ticket.client.lastName}
Tél : ${ticket.client.phone}
--------------------------------
APPAREIL :
Type  : ${ticket.device.category.toUpperCase()}
Marque: ${ticket.device.brand}
Modèle: ${ticket.device.model}
N°Sér : ${ticket.device.serialNumber || 'N/A'}
État  : ${ticket.device.aestheticCondition}
${ticket.device.unlockType === 'pattern' ? `Schéma: ${ticket.device.unlockPatternSequence?.map((n) => n + 1).join('-') || 'Tracé'}` : `PIN   : ${ticket.device.passcode || 'Aucun'}`}
--------------------------------
PANNE DÉCLARÉE :
${ticket.reportedProblem}
--------------------------------
[GS k 4 ${ticket.code}]     ; Code-Barres Code39
[GS ( k ... QR Tracking]    ; QR Code ${trackingUrl}
--------------------------------
Prise en charge : ${(ticket.intakeFee ?? 20).toFixed(2)} EUR
Acompte versé   : ${ticket.depositPaid.toFixed(2)} EUR
Reste estimé    : ${ticket.balanceDue.toFixed(2)} EUR
================================
Conservez ce ticket pour le
retrait de votre appareil.
Garantie pièces & MO : 90 jours.
================================
[GS V 0]                    ; Coupe papier automatique`;
  };

  const handleCopyRaw = () => {
    navigator.clipboard.writeText(generateRawEscPos());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const labelPrintExtraCss = useMemo(() => {
    return `
      #printable-labels-grid {
        display: flex !important;
        flex-direction: column !important;
        gap: 0 !important;
        width: 100% !important;
      }
      .printable-label-card {
        width: 100% !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        break-after: page !important;
        page-break-after: always !important;
        margin-bottom: 3mm !important;
      }
      .printable-label-card:last-child {
        break-after: auto !important;
        page-break-after: auto !important;
        margin-bottom: 0 !important;
      }
      .label-card-header {
        background-color: #000000 !important;
        color: #ffffff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .label-card-subbar {
        background-color: #f1f5f9 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    `;
  }, [labelFormat]);

  const activePrintPageSize: PrintPageSize =
    activeTab === 'receipt' ? paperWidth : labelFormat;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Impression Ticket & Étiquettes
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono">
                <span>{ticket.code}</span>
                <span>·</span>
                <span className="font-sans">{clientFullName}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Format selector per active tab */}
            {activeTab === 'receipt' ? (
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setPaperWidth('80mm')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    paperWidth === '80mm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  80 mm
                </button>
                <button
                  type="button"
                  onClick={() => setPaperWidth('58mm')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    paperWidth === '58mm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  58 mm
                </button>
              </div>
            ) : (
              <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setLabelFormat('80mm')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    labelFormat === '80mm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rouleau 80 mm
                </button>
                <button
                  type="button"
                  onClick={() => setLabelFormat('58mm')}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    labelFormat === '58mm'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rouleau 58 mm
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher Bar: Reçu Client vs Étiquettes Produit & Accessoires */}
        <div className="px-6 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <ForgeSegmentedTabs
            layoutId="thermal-modal-tabs"
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: 'receipt',
                label: 'Reçu Client',
                icon: <ReceiptText className="w-3.5 h-3.5" />,
              },
              {
                value: 'labels',
                label: `Étiquettes (${totalLabelsCount})`,
                icon: <Tag className="w-3.5 h-3.5" />,
              },
            ]}
          />

          {activeTab === 'receipt' ? (
            <button
              type="button"
              onClick={() => setShowRawEscPos((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                showRawEscPos
                  ? 'bg-slate-900 text-slate-500 border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Code className="w-3.5 h-3.5" />
              <span>{showRawEscPos ? 'Aperçu Visuel' : 'Code ESC/POS'}</span>
            </button>
          ) : (
            <div className="text-xs text-slate-600 font-medium">
              <span className="font-mono font-bold text-slate-900">{deviceLabelsCount}</span> produit +{' '}
              <span className="font-mono font-bold text-slate-900">{accessoryLabelsCount}</span> accessoire(s) ={' '}
              <span className="font-mono font-bold text-slate-900">{totalLabelsCount}</span> étiquette(s)
            </div>
          )}
        </div>

        {/* Content body */}
        <div className="p-6 bg-slate-100 flex flex-col items-center max-h-[65vh] overflow-y-auto space-y-5">
          {activeTab === 'receipt' ? (
            showRawEscPos ? (
              <div className="w-full bg-slate-950 text-slate-500 font-mono text-xs p-4 rounded-lg border border-slate-800 shadow-inner overflow-x-auto whitespace-pre">
                {generateRawEscPos()}
              </div>
            ) : (
              <div
                id="printable-receipt-content"
                className={`printable-receipt bg-white text-slate-900 font-mono text-xs p-6 shadow-md border border-slate-300 rounded-xs select-none transition-all ${
                  paperWidth === '80mm' ? 'w-[320px]' : 'w-[250px]'
                }`}
              >
                {/* Receipt Header */}
                <div className="text-center pb-3 border-b border-dashed border-slate-400">
                  {api.getShopInfo().logoUrl && (
                    <img
                      src={api.getShopInfo().logoUrl}
                      alt="Logo Atelier"
                      className="w-12 h-12 object-contain mx-auto mb-2 grayscale contrast-200"
                    />
                  )}
                  <div className="font-bold text-sm tracking-wide">{api.getShopInfo().name}</div>
                  {api.getShopInfo().legalForm && (
                    <div className="text-[9px] text-slate-500 font-sans">{api.getShopInfo().legalForm}</div>
                  )}
                  <div className="text-[11px] text-slate-600">Services Réparation & Électronique</div>
                  <div className="text-[10px] text-slate-500 mt-1">SIRET : {api.getShopInfo().siret}</div>
                  <div className="text-[10px] text-slate-500">
                    {api.getShopInfo().address}, {api.getShopInfo().city}
                  </div>
                  <div className="text-[10px] text-slate-500">Tél : {api.getShopInfo().phone}</div>
                </div>

                {/* Receipt Meta */}
                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                  <div className="flex justify-between items-center font-bold">
                    <span>TICKET PRISE EN CHARGE</span>
                    {printCount === 0 && (
                      <span className="text-[9px] font-semibold tracking-wider text-slate-500">
                        ORIGINAL
                      </span>
                    )}
                  </div>
                  {printCount >= 1 && (
                    <div className="my-1.5 border-2 border-slate-900 px-2 py-1 text-center text-slate-900">
                      <div className="text-xs font-black tracking-[0.2em]">DUPLICATA</div>
                      <div className="text-[9px] font-semibold">
                        Copie n° {printCount} · Impression n° {printCount + 1}
                      </div>
                      {lastPrintedAt && (
                        <div className="text-[9px] text-slate-700">
                          Préc. : {new Date(lastPrintedAt).toLocaleString('fr-FR')}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex justify-between text-slate-700">
                    <span>N° Ticket :</span>
                    <span className="font-bold">{ticket.code}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Date dépôt :</span>
                    <span>
                      {new Date(ticket.createdAt).toLocaleDateString('fr-FR')}{' '}
                      {new Date(ticket.createdAt).toLocaleTimeString('fr-FR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Technicien :</span>
                    <span>{ticket.assignedTechnicianName}</span>
                  </div>
                </div>

                {/* Client Info */}
                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-0.5">
                  <div className="font-bold text-slate-800">CLIENT :</div>
                  <div className="text-slate-900 font-semibold">
                    {ticket.client.civility} {ticket.client.firstName} {ticket.client.lastName}
                  </div>
                  <div className="text-slate-700">Tél : {ticket.client.phone}</div>
                  {ticket.client.company && (
                    <div className="text-slate-600 text-[10px]">Société : {ticket.client.company}</div>
                  )}
                </div>

                {/* Device Details */}
                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                  <div className="font-bold text-slate-800">APPAREIL CONFIÉ :</div>
                  <div className="text-slate-900 font-semibold">
                    {ticket.device.brand} {ticket.device.model}
                  </div>
                  <div className="text-slate-700">Catégorie : {ticket.device.category}</div>
                  {ticket.device.serialNumber && (
                    <div className="text-slate-700">N° Série : {ticket.device.serialNumber}</div>
                  )}
                  <div className="text-slate-700">État esthétique : {ticket.device.aestheticCondition}</div>
                  {ticket.device.unlockType === 'pattern' &&
                  (ticket.device.unlockPatternSequence?.length || ticket.device.unlockPatternSvg) ? (
                    <div className="py-1">
                      <span className="text-slate-700 block font-bold">Schéma de déverrouillage :</span>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="w-14 h-14 rounded border border-slate-300 bg-white p-0.5 overflow-hidden shrink-0 flex items-center justify-center">
                          <PatternPreviewSvg sequence={ticket.device.unlockPatternSequence} size={50} />
                        </div>
                        <span className="text-[10px] text-slate-600 font-mono">
                          {ticket.device.unlockPatternSequence?.map((n) => n + 1).join('→') || 'Enregistré'}
                        </span>
                      </div>
                    </div>
                  ) : ticket.device.passcode ? (
                    <div className="text-slate-700 font-mono">Code PIN : {ticket.device.passcode}</div>
                  ) : null}
                  {ticket.device.accessoriesLeft.length > 0 && (
                    <div className="text-slate-600 text-[10px]">
                      Accessoires remis : {ticket.device.accessoriesLeft.join(', ')}
                    </div>
                  )}
                </div>

                {/* Reported Problem */}
                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                  <div className="font-bold text-slate-800">SYMPTÔMES & PANNE :</div>
                  <div className="text-slate-700 leading-relaxed italic">
                    "{ticket.reportedProblem}"
                  </div>
                </div>

                {/* Financial Estimates */}
                <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>Prise en charge / Diag :</span>
                    <span>{(ticket.intakeFee ?? 20).toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Acompte versé au dépôt :</span>
                    <span className="font-bold">{ticket.depositPaid.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                    <span>Solde restant estimé :</span>
                    <span>{ticket.balanceDue.toFixed(2)} € TTC</span>
                  </div>
                </div>

                {/* QR Code & Real Code39 Barcode */}
                <div className="py-3 flex flex-col items-center text-center space-y-2">
                  <div className="w-full px-4 flex justify-center">
                    <BarcodeSvg value={ticket.code} height={36} className="w-full max-w-[210px]" barColor="#000000" />
                  </div>
                  <div className="text-[10px] tracking-widest font-bold">{ticket.code}</div>

                  {/* Real Scannable SVG QR Code */}
                  <div className="p-2 border border-slate-300 rounded bg-white inline-flex flex-col items-center mt-2">
                    <QrCodeSvg value={trackingUrl} size={96} />
                    <div className="text-[9px] font-semibold text-slate-700 mt-1">
                      Scanner pour suivre votre dossier
                    </div>
                  </div>
                </div>

                {/* Receipt Footer & Legal Notice */}
                <div className="pt-2 text-center text-[10px] text-slate-500 leading-tight border-t border-dashed border-slate-400">
                  <p className="font-semibold text-slate-700">
                    Présentation obligatoire de ce ticket lors du retrait.
                  </p>
                </div>
              </div>
            )
          ) : (
            <div className="w-full space-y-4">
              {/* Configuration Strip for Product + Accessories Labels */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Éléments à étiqueter (calcul automatique)
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      1 étiquette pour l'appareil principal + 1 étiquette par accessoire déposé par le client.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      Casier / BIN :
                    </label>
                    <input
                      type="text"
                      value={binLocation}
                      onChange={(e) => setBinLocation(e.target.value)}
                      placeholder="ex: B-12 ou N/A"
                      className="w-28 text-xs px-2.5 py-1.5 rounded-md border border-slate-300 bg-white font-mono focus:outline-none focus:ring-1 focus:ring-slate-900"
                    />
                  </div>
                </div>

                {/* Item Selection & Quantity Controls */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {labelEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white hover:bg-slate-50 text-xs"
                    >
                      <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={entry.enabled}
                          onChange={(ev) =>
                            updateLabelEntry(entry.id, {
                              enabled: ev.target.checked,
                              quantity: ev.target.checked ? Math.max(1, entry.quantity) : entry.quantity,
                            })
                          }
                          className="rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            entry.kind === 'device'
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-200 text-slate-800'
                          }`}
                        >
                          {entry.kind === 'device' ? 'Produit' : 'Accessoire'}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">{entry.title}</span>
                        <span className="text-[11px] font-mono text-slate-400 truncate hidden sm:inline">
                          {entry.identifier}
                        </span>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAdjustQuantity(entry.id, -1)}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          title="Diminuer le nombre d'étiquettes"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-mono font-bold text-slate-900 tabular-nums">
                          {entry.enabled ? entry.quantity : 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAdjustQuantity(entry.id, 1)}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                          title="Augmenter le nombre d'étiquettes"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Extra Accessory Sticker Inline */}
                <form onSubmit={handleAddCustomAccessoryLabel} className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={customAccessoryName}
                    onChange={(e) => setCustomAccessoryName(e.target.value)}
                    placeholder="Ajouter un accessoire supplémentaire à étiqueter (ex: Câble USB-C, Manette 2...)"
                    className="flex-1 text-xs px-3 py-1.5 rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={!customAccessoryName.trim()}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-md border border-slate-300 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                </form>
              </div>

              {/* Printable Label Preview Area */}
              {totalLabelsCount === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                  Cochez au moins un produit ou un accessoire pour générer les étiquettes à imprimer.
                </div>
              ) : (
                <div id="printable-labels-content" className="w-full flex justify-center">
                  <div
                    id="printable-labels-grid"
                    className="flex flex-col gap-3.5 items-center w-full"
                  >
                    {expandedLabels.map(({ entry, copyNumber, entryCopyCount }, idx) => (
                      <div
                        key={`${entry.id}-${copyNumber}-${idx}`}
                        className={`printable-label-card bg-white border-2 border-slate-900 rounded-xl overflow-hidden shadow-sm text-slate-900 font-sans ${
                          labelFormat === '80mm' ? 'w-[320px]' : 'w-[240px]'
                        }`}
                      >
                        {/* Solid Black Client Name Banner */}
                        <div className="label-card-header bg-black text-white text-center font-bold text-sm py-1.5 px-3 tracking-wide truncate">
                          {clientFullName}
                        </div>

                        {/* Light Gray Product / Accessory Sub-bar */}
                        <div className="label-card-subbar bg-slate-100 border-b border-slate-300 text-center font-semibold text-xs py-1 px-2.5 text-slate-900 truncate">
                          {entry.kind === 'accessory'
                            ? `Accessoire : ${entry.title} - ${entry.identifier}`
                            : `${entry.title} - ${entry.identifier}`}
                          {entryCopyCount > 1 ? ` (${copyNumber}/${entryCopyCount})` : ''}
                        </div>

                        {/* Label Body: Left Info + Right Barcode & BIN */}
                        <div className="p-2.5 flex items-center justify-between gap-3 text-[11px] leading-snug">
                          <div className="flex-1 min-w-0 space-y-0.5 text-slate-900">
                            <div className="truncate">
                              <span className="font-semibold">Contact :</span> {ticket.client.phone}
                            </div>
                            <div className="truncate">
                              <span className="font-semibold">Passcode :</span>{' '}
                              <span className="font-mono">{entry.passcodeText}</span>
                            </div>
                            <div className="line-clamp-2 break-words text-slate-800">
                              <span className="font-semibold">Notes :</span> {entry.notes}
                            </div>
                          </div>

                          <div className="shrink-0 flex flex-col items-center justify-center w-[98px]">
                            <BarcodeSvg
                              value={ticket.code}
                              height={34}
                              className="w-full"
                              barColor="#000000"
                            />
                            <div className="text-[10px] font-semibold text-slate-900 mt-1 font-mono tabular-nums text-center">
                              BIN : {binLocation.trim() || 'N/A'}
                            </div>
                            <div className="text-[9px] text-slate-500 font-mono tabular-nums">
                              {ticket.code} · {idx + 1}/{totalLabelsCount}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-white print:hidden">
          <div className="text-xs text-slate-500">
            {activeTab === 'receipt'
              ? `Format ticket client : ${paperWidth}`
              : `Format étiquettes : Rouleau ${labelFormat} (1 étiquette/coupe)`}
          </div>

          <div className="flex items-center gap-3">
            {activeTab === 'receipt' && showRawEscPos && (
              <button
                type="button"
                onClick={handleCopyRaw}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-slate-700" /> : <Code className="w-4 h-4" />}
                <span>{copied ? 'Copié !' : 'Copier Bytecode'}</span>
              </button>
            )}

            {activeTab === 'receipt' ? (
              <PrintDocumentButton
                targetId="printable-receipt-content"
                documentTitle={`Ticket_${ticket.code}${printCount >= 1 ? `_DUPLICATA_${printCount + 1}` : ''}`}
                pageSize={activePrintPageSize}
                label={printCount >= 1 ? 'Réimprimer (DUPLICATA)' : 'Imprimer Ticket Thermique'}
                printingLabel="Impression en cours..."
                onAfterPrint={() => {
                  const updated = api.recordTicketReceiptPrint(ticket.id);
                  if (updated) {
                    setPrintCount(updated.printCount || 0);
                    setLastPrintedAt(updated.lastPrintedAt);
                  }
                }}
                className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-75 rounded-lg shadow-sm transition-colors cursor-pointer"
                iconClassName="w-4 h-4"
              />
            ) : (
              <PrintDocumentButton
                targetId="printable-labels-content"
                documentTitle={`Etiquettes_${ticket.code}`}
                pageSize={activePrintPageSize}
                margin="2mm"
                extraCss={labelPrintExtraCss}
                disabled={totalLabelsCount === 0}
                label={`Imprimer ${totalLabelsCount} Étiquette${totalLabelsCount > 1 ? 's' : ''}`}
                printingLabel="Impression en cours..."
                className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-45 rounded-lg shadow-sm transition-colors cursor-pointer"
                iconClassName="w-4 h-4"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
