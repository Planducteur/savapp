/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Invoice, OperationCategory, SAVTicket } from '@/src/types';
import { api } from '@/src/services/api';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  CreditCard,
  Banknote,
  SendHorizontal,
  Code,
  Download,
  FileCheck2,
  Building2,
  MapPin,
  Receipt,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { PrintDocumentButton } from '@/src/components/common/PrintDocument';

interface TicketInvoiceModalProps {
  ticket: SAVTicket;
  onClose: () => void;
  onInvoiceCreated: (updatedTicket: SAVTicket) => void;
  onNavigateToInvoices?: () => void;
  onNavigateToSync?: () => void;
}

const OPERATION_LABELS: Record<OperationCategory, { label: string; desc: string }> = {
  services: {
    label: 'Prestation de services',
    desc: 'Diagnostic, main-d’œuvre & réparation seule',
  },
  goods: {
    label: 'Livraison de biens',
    desc: 'Vente de matériel, pièces ou accessoires',
  },
  mixed: {
    label: 'Mixte (Biens & Services)',
    desc: 'Pièces détachées fournies + main-d’œuvre',
  },
};

const PAYMENT_LABELS: Record<Invoice['paymentMethod'], string> = {
  card: 'Carte Bancaire',
  cash: 'Espèces',
  transfer: 'Virement SEPA',
  cheque: 'Chèque',
  avoir: 'Avoir Client',
};

export const TicketInvoiceModal: React.FC<TicketInvoiceModalProps> = ({
  ticket,
  onClose,
  onInvoiceCreated,
  onNavigateToInvoices,
  onNavigateToSync,
}) => {
  const hasParts = ticket.allocatedParts.length > 0;
  const defaultOpCategory: OperationCategory = hasParts ? 'mixed' : 'services';

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash' | 'transfer' | 'cheque'>('card');
  const [operationCategory, setOperationCategory] = useState<OperationCategory>(defaultOpCategory);
  const [vatOnDebits, setVatOnDebits] = useState(false);
  const [buyerSiret, setBuyerSiret] = useState(ticket.client.siret || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');

  const [isIssuing, setIsIssuing] = useState(false);
  const [showXmlPreview, setShowXmlPreview] = useState(false);
  const [, setRefreshTick] = useState(0);

  const shopInfo = api.getShopInfo();
  const displayInvoice: Invoice | null = api.getTicketInvoice(ticket) || null;
  const isIssued = Boolean(displayInvoice);

  const facturXXml = useMemo(() => {
    if (!displayInvoice) return '';
    return api.generateFacturXXml(displayInvoice);
  }, [displayInvoice]);

  const vatRows = useMemo(() => {
    if (!displayInvoice) return [];
    const map = new Map<number, { baseHT: number; vat: number; ttc: number }>();
    for (const item of displayInvoice.items) {
      const prev = map.get(item.tvaRate) || { baseHT: 0, vat: 0, ttc: 0 };
      const vat = Number((item.totalTTC - item.totalHT).toFixed(2));
      map.set(item.tvaRate, {
        baseHT: Number((prev.baseHT + item.totalHT).toFixed(2)),
        vat: Number((prev.vat + vat).toFixed(2)),
        ttc: Number((prev.ttc + item.totalTTC).toFixed(2)),
      });
    }
    if (map.size === 0) {
      map.set(20, {
        baseHT: displayInvoice.totalHT,
        vat: displayInvoice.totalTVA,
        ttc: displayInvoice.totalTTC,
      });
    }
    return Array.from(map.entries());
  }, [displayInvoice]);

  const handleIssueNormalInvoice = () => {
    setIsIssuing(true);
    setTimeout(() => {
      const res = api.issueTicketInvoice(ticket.id, {
        paymentMethod,
        operationCategory,
        vatOnDebits,
        buyerSiret: buyerSiret.trim() || undefined,
        deliveryAddress: deliveryAddress.trim() || undefined,
      });
      setIsIssuing(false);
      onInvoiceCreated(res.ticket);
      setRefreshTick((v) => v + 1);
    }, 300);
  };

  const handleDownloadXml = () => {
    if (!displayInvoice || !facturXXml) return;
    const blob = new Blob([facturXXml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${displayInvoice.invoiceNumber}_facturx_en16931.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl my-8 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 print:hidden shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs shadow-xs">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Facture
                </h2>
                {displayInvoice && (
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-900">
                    {displayInvoice.invoiceNumber}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 bg-slate-100 overflow-y-auto space-y-6 flex-1">
          {!isIssued || !displayInvoice ? (
            /* STEP 1: EMIT STANDARD INVOICE INTO FACTURES */
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-start gap-3 p-4 bg-slate-50/70 border border-slate-200 rounded-lg">
                <ShieldCheck className="w-5 h-5 text-slate-900 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-900 space-y-1">
                  <p className="font-semibold text-slate-900">
                    Création d'une facture normale dans la rubrique Factures (format impots.gouv.fr)
                  </p>
                  <p className="text-slate-900 leading-relaxed">
                    La facture <span className="font-mono font-semibold">FAC-YYYY-XXXX</span> sera immédiatement créée et disponible dans votre rubrique <strong>Factures</strong>. Vous pourrez ensuite la synchroniser à tout moment vers Tiime, Indy, Pennylane ou une autre plateforme depuis la rubrique <strong>Synchronisation</strong>.
                  </p>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  Mode de règlement encaissé :
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      paymentMethod === 'card'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Carte Bancaire</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      paymentMethod === 'cash'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Espèces</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transfer')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      paymentMethod === 'transfer'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SendHorizontal className="w-4 h-4" />
                    <span>Virement SEPA</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cheque')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      paymentMethod === 'cheque'
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Receipt className="w-4 h-4" />
                    <span>Chèque</span>
                  </button>
                </div>
              </div>

              {/* 4 Nouvelles Mentions Obligatoires impots.gouv.fr */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Mentions Obligatoires E-Facturation (impots.gouv.fr)
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">Décret n°2022-1299</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    1. Catégorie de l'opération *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(['services', 'goods', 'mixed'] as OperationCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setOperationCategory(cat)}
                        className={`text-left p-2.5 rounded-lg border transition-colors ${
                          operationCategory === cat
                            ? 'bg-slate-50 border-slate-900 text-slate-900'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">{OPERATION_LABELS[cat].label}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{OPERATION_LABELS[cat].desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      <span>2. SIREN / SIRET Client (si professionnel B2B)</span>
                    </label>
                    <input
                      type="text"
                      value={buyerSiret}
                      onChange={(e) => setBuyerSiret(e.target.value)}
                      placeholder="Laisser vide si particulier"
                      className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>3. Adresse de livraison (si différente)</span>
                    </label>
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Identique à l'adresse de facturation si vide"
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-2.5 bg-white rounded-lg border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vatOnDebits}
                    onChange={(e) => setVatOnDebits(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-slate-700 focus:ring-slate-900"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-800 block">
                      4. Option pour le paiement de la TVA d'après les débits
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Cochez uniquement si votre entreprise a opté pour la TVA sur les débits.
                    </span>
                  </div>
                </label>
              </div>

              {/* Financial Recap */}
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-2 font-mono text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Prise en charge & Diag TTC :</span>
                  <span>{(ticket.intakeFee ?? 20).toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Montant Hors Taxes (HT) :</span>
                  <span>{ticket.totalHT.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>TVA Collectée :</span>
                  <span>{ticket.totalTVA.toFixed(2)} €</span>
                </div>
                {ticket.depositPaid > 0 && (
                  <div className="flex justify-between text-slate-900">
                    <span>Acompte déjà perçu :</span>
                    <span>-{ticket.depositPaid.toFixed(2)} €</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-slate-900 pt-2 border-t border-slate-300">
                  <span>Total Net Réglé :</span>
                  <span>{ticket.balanceDue.toFixed(2)} € TTC</span>
                </div>
              </div>

              {/* Issue Button */}
              <button
                type="button"
                disabled={isIssuing}
                onClick={handleIssueNormalInvoice}
                className="w-full py-3 px-4 rounded-lg bg-slate-900 hover:bg-slate-900 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
              >
                <FileCheck2 className="w-4 h-4" />
                <span>
                  {isIssuing
                    ? 'Création dans Factures en cours...'
                    : 'Créer la Facture Normale dans la rubrique Factures'}
                </span>
              </button>
            </div>
          ) : (
            /* STEP 2: ISSUED NORMAL INVOICE IN FACTURES */
            <div id="printable-invoice-content" className="bg-white p-6 sm:p-8 rounded-lg border border-slate-200 shadow-xs text-xs space-y-6 printable-doc">
              {/* Printable Invoice Sheet */}
              <div className="space-y-6">
                <div className="flex justify-between items-end border-b border-slate-200 pb-4 gap-4">
                  <div className="flex flex-col items-start gap-4">
                    {shopInfo.logoUrl && (
                      <img
                        src={shopInfo.logoUrl}
                        alt={shopInfo.name || 'Logo entreprise'}
                        className="h-20 w-auto max-w-[240px] object-contain shrink-0"
                      />
                    )}
                    <div>
                      <h1 className="text-base font-bold text-slate-900 tracking-wide uppercase">
                        {shopInfo.name || 'Mon Atelier SAV'}
                      </h1>
                      <p className="text-slate-600 mt-0.5">
                        {[shopInfo.address, `${shopInfo.postalCode} ${shopInfo.city}`.trim()]
                          .filter(Boolean)
                          .join(', ') || 'Adresse à configurer'}
                      </p>
                      <p className="text-slate-600 text-[11px] mt-0.5">
                        {[
                          shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
                          shopInfo.email ? `Email : ${shopInfo.email}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Téléphone et email à configurer dans Paramètres'}
                      </p>
                      {(shopInfo.legalForm || shopInfo.rcsCity) && (
                        <p className="text-slate-500 text-[11px] mt-0.5">
                          {[shopInfo.legalForm, shopInfo.rcsCity].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                        {shopInfo.siret ? `SIRET : ${shopInfo.siret}` : 'SIRET à configurer dans Paramètres'}
                      </p>
                      {shopInfo.tvaIntracom && (
                        <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                          TVA : {shopInfo.tvaIntracom}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-slate-900 font-mono">
                      N° {displayInvoice.invoiceNumber}
                    </div>
                    <div className="text-slate-500 mt-1">
                      Date d'émission : {new Date(displayInvoice.date).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-slate-500">
                      Échéance : {new Date(displayInvoice.dueDate).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-slate-700 font-semibold mt-0.5">
                      Règlement : {PAYMENT_LABELS[displayInvoice.paymentMethod]} (Acquittée)
                    </div>
                  </div>
                </div>

                {/* Buyer & Delivery & Operation Meta */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Facturé à (Acheteur) :
                    </span>
                    <p className="font-bold text-slate-900 text-sm">{displayInvoice.clientName}</p>
                    {displayInvoice.buyerSiret && (
                      <p className="font-mono text-[11px] text-slate-700">
                        SIREN / SIRET : {displayInvoice.buyerSiret}
                      </p>
                    )}
                    {displayInvoice.clientAddress && (
                      <p className="text-slate-600">{displayInvoice.clientAddress}</p>
                    )}
                    {displayInvoice.clientPhone && (
                      <p className="text-slate-600 font-mono">Tél : {displayInvoice.clientPhone}</p>
                    )}
                    {displayInvoice.clientEmail && (
                      <p className="text-slate-500">{displayInvoice.clientEmail}</p>
                    )}
                  </div>

                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 space-y-2">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Nature / Catégorie de l'opération :
                      </span>
                      <span className="font-semibold text-slate-900">
                        {OPERATION_LABELS[displayInvoice.operationCategory || 'services'].label}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Adresse de livraison :
                      </span>
                      <span className="text-slate-700">
                        {displayInvoice.deliveryAddress || 'Identique à l’adresse de facturation'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Référence Atelier :
                      </span>
                      <span className="font-mono text-slate-800">
                        {ticket.code} — {ticket.device.brand} {ticket.device.model}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Table of items */}
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-semibold">
                      <tr>
                        <th className="px-3 py-2">Désignation</th>
                        <th className="px-3 py-2 text-right">Qté</th>
                        <th className="px-3 py-2 text-right">P.U HT</th>
                        <th className="px-3 py-2 text-right">TVA</th>
                        <th className="px-3 py-2 text-right">Total HT</th>
                        <th className="px-3 py-2 text-right">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {displayInvoice.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-sans font-medium text-slate-900">
                            {item.description}
                          </td>
                          <td className="px-3 py-2 text-right">{item.quantity}</td>
                          <td className="px-3 py-2 text-right">{item.unitPriceHT.toFixed(2)} €</td>
                          <td className="px-3 py-2 text-right">{item.tvaRate}%</td>
                          <td className="px-3 py-2 text-right">{item.totalHT.toFixed(2)} €</td>
                          <td className="px-3 py-2 text-right font-bold">{item.totalTTC.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* TVA Breakdown & Totals */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-lg p-3">
                    <span className="font-bold text-slate-700 text-[11px] block mb-2">
                      Ventilation fiscale TVA :
                    </span>
                    <table className="w-full text-[11px] font-mono tabular-nums">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100">
                          <th className="pb-1 text-left">Taux</th>
                          <th className="pb-1 text-right">Base HT</th>
                          <th className="pb-1 text-right">TVA</th>
                          <th className="pb-1 text-right">TTC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vatRows.map(([rate, row]) => (
                          <tr key={rate}>
                            <td className="py-1">{rate.toFixed(2)} %</td>
                            <td className="text-right">{row.baseHT.toFixed(2)} €</td>
                            <td className="text-right">{row.vat.toFixed(2)} €</td>
                            <td className="text-right font-bold">{row.ttc.toFixed(2)} €</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs tabular-nums text-right">
                    <div className="flex justify-between text-slate-600">
                      <span>Total Net HT :</span>
                      <span>{displayInvoice.totalHT.toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Total TVA :</span>
                      <span>{displayInvoice.totalTVA.toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between font-bold text-sm text-slate-900 pt-1.5 border-t border-slate-300">
                      <span>Total TTC :</span>
                      <span>{displayInvoice.totalTTC.toFixed(2)} €</span>
                    </div>
                    {(displayInvoice.depositPaid || 0) > 0 && (
                      <div className="flex justify-between text-slate-900">
                        <span>Acompte déduit :</span>
                        <span>-{(displayInvoice.depositPaid || 0).toFixed(2)} €</span>
                      </div>
                    )}
                  </div>
                </div>


              </div>
            </div>
          )}

          {/* Raw Factur-X EN 16931 XML Inspector */}
          {showXmlPreview && facturXXml && (
            <div className="bg-slate-950 text-slate-500 p-4 rounded-lg font-mono text-[11px] border border-slate-800 shadow-inner overflow-x-auto whitespace-pre print:hidden">
              {facturXXml}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-t border-slate-200 bg-white print:hidden shrink-0">
          <div className="flex items-center gap-2">
            {isIssued && displayInvoice && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadXml}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger XML Factur-X</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowXmlPreview(!showXmlPreview)}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <Code className="w-4 h-4 text-slate-600" />
                  <span>{showXmlPreview ? 'Masquer XML' : 'Voir XML EN 16931'}</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {isIssued && displayInvoice && (
              <PrintDocumentButton
                targetId="printable-invoice-content"
                documentTitle={`Facture_${displayInvoice.invoiceNumber || ticket.code}`}
                pageSize="A4"
                label="Imprimer / PDF"
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg transition-colors cursor-pointer"
                iconClassName="w-4 h-4 text-slate-600"
              />
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-xs transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const TiimeInvoiceModal = TicketInvoiceModal;
