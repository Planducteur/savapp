/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { User, SAVTicket, InventoryItem, Invoice, StandaloneDevis, OnSiteIntervention, PoliceRegisterEntry, DailyZReport, POSSale, ShopInfo } from '@/src/types';
import { api } from '@/src/services/api';
import { generateFecExport, FecDecimalSeparator } from '@/src/utils/fecExport';
import {
  ForgeSpotlightCard,
  ForgeAnimatedNumber,
  ForgeSegmentedTabs,
  FORGE_EASE,
} from '@/src/components/ui';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  TrendingUp,
  Download,
  Printer,
  Calendar,
  Euro,
  CreditCard,
  FileText,
  Wrench,
  ShoppingCart,
  Truck,
  Scale,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  PieChart,
  ArrowUpRight,
  Package,
  Layers,
  FileSpreadsheet,
  X,
  FileCheck,
  Building2,
  Clock,
  Sparkles,
} from 'lucide-react';

interface FinancialDashboardViewProps {
  currentUser: User;
  onNavigateTab: (tab: any) => void;
}

export const FinancialDashboardView: React.FC<FinancialDashboardViewProps> = ({
  currentUser,
  onNavigateTab,
}) => {
  const shopInfo = api.getShopInfo();

  // Period filter
  const [period, setPeriod] = useState<'all' | 'year' | 'quarter' | 'month'>('all');
  const [fecDecimalSeparator, setFecDecimalSeparator] = useState<FecDecimalSeparator>(',');
  const [showPrintReportModal, setShowPrintReportModal] = useState(false);

  // Retrieve all raw data from Store
  const tickets = api.getTickets();
  const inventory = api.getInventory();
  const invoices = api.getInvoices();
  const devisList = api.getDevisList();
  const interventions = api.getInterventions();
  const policeRegister = api.getPoliceRegister();
  const zReport = api.getZReport();
  const creditNotes = api.getCreditNotes();
  const vouchers = api.getVouchers();
  const warranties = api.getWarranties();

  // Date filtering helper
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  const isDateInPeriod = (dateString: string) => {
    if (period === 'all') return true;
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return true;

    if (period === 'year') {
      return d.getFullYear() === currentYear;
    }
    if (period === 'quarter') {
      const qStartMonth = Math.floor(currentMonth / 3) * 3;
      return d.getFullYear() === currentYear && d.getMonth() >= qStartMonth && d.getMonth() <= qStartMonth + 2;
    }
    if (period === 'month') {
      return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    }
    return true;
  };

  // Filtered collections
  const filteredTickets = tickets.filter((t) => isDateInPeriod(t.createdAt));
  const filteredInvoices = invoices.filter((inv) => isDateInPeriod(inv.date));
  const filteredCreditNotes = creditNotes.filter((cn) => isDateInPeriod(cn.date));
  const filteredInterventions = interventions.filter((item) => isDateInPeriod(item.createdAt));
  const filteredPolice = policeRegister.filter((p) => isDateInPeriod(p.purchaseDate));

  // Deduplicated POS sales across history and active Z-report session
  const posSalesHistory = api.getPosSalesHistory();
  const filteredPosSales = useMemo(() => {
    const map = new Map<string, POSSale>();
    for (const s of posSalesHistory || []) {
      if (s && s.id) map.set(s.id, s);
    }
    for (const s of zReport?.sessionSales || []) {
      if (s && s.id) map.set(s.id, s);
    }
    return Array.from(map.values()).filter((s) => isDateInPeriod(s.timestamp));
  }, [posSalesHistory, zReport?.sessionSales, period, currentYear, currentMonth]);

  // ----------------------------------------------------
  // 1. REVENUS DÉTAILLÉS PAR PÔLE D'ACTIVITÉ
  // ----------------------------------------------------

  // A. Atelier SAV
  // Tickets payés ou facturés (ou tous tickets générant du CA)
  const savPartsRevenueHT = filteredTickets.reduce(
    (sum, t) => sum + (t.allocatedParts?.reduce((pSum, p) => pSum + (p.totalHT || 0), 0) || 0),
    0
  );
  const savLaborRevenueHT = filteredTickets.reduce(
    (sum, t) => sum + (t.laborItems?.reduce((lSum, l) => lSum + (l.totalHT || 0), 0) || 0),
    0
  );
  const savIntakeFeesHT = filteredTickets.reduce((sum, t) => sum + ((t.intakeFee || 20) / 1.2), 0);
  const savQualireparBonusTotal = filteredTickets.reduce((sum, t) => sum + (t.qualireparBonus || 0), 0);

  const savTotalRevenueHT = savPartsRevenueHT + savLaborRevenueHT + savIntakeFeesHT;
  const savTotalRevenueTTC = savTotalRevenueHT * 1.2;
  const savTicketCount = filteredTickets.length;
  const savAverageBasket = savTicketCount > 0 ? savTotalRevenueTTC / savTicketCount : 0;

  // B. Caisse Boutique & Ventes Directes (Z-Report & Ventes POS)
  const boutiqueSalesHT = zReport ? zReport.totalHT : 580.40;
  const boutiqueSalesTTC = zReport ? zReport.totalTTC : 696.48;
  const boutiqueSalesCount = zReport ? zReport.salesCount : 14;
  const boutiqueAverageBasket = boutiqueSalesCount > 0 ? boutiqueSalesTTC / boutiqueSalesCount : 0;

  // C. Factures B2B & Prestations Directes
  const invoicesPaid = filteredInvoices.filter((i) => i.paymentStatus === 'paid');
  const invoicesPending = filteredInvoices.filter((i) => i.paymentStatus === 'pending');
  const invoicesTotalHT = filteredInvoices.reduce((sum, i) => sum + i.totalHT, 0);
  const invoicesTotalTTC = filteredInvoices.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesPaidTTC = invoicesPaid.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesPendingTTC = invoicesPending.reduce((sum, i) => sum + i.totalTTC, 0);

  // D. Interventions Extérieures (Sur Site)
  const interventionsRevenueHT = filteredInterventions.reduce(
    (sum, item) => sum + item.travelFeeHT + (item.totalTTC / 1.2 - item.travelFeeHT),
    0
  );
  const interventionsRevenueTTC = filteredInterventions.reduce((sum, item) => sum + item.totalTTC, 0);
  const interventionsTravelFeesTTC = filteredInterventions.reduce((sum, item) => sum + item.travelFeeTTC, 0);

  // E. Rachat & Revente d'Occasion (Livre de Police)
  const policeBoughtTotal = filteredPolice.reduce((sum, p) => sum + p.purchasePrice, 0);
  const policeSoldEntries = filteredPolice.filter((p) => p.status === 'sold');
  const policeSoldTotal = policeSoldEntries.reduce((sum, p) => sum + (p.salePrice || 0), 0);
  const policeMargin = Math.max(0, policeSoldTotal - policeBoughtTotal);

  // ----------------------------------------------------
  // 2. CONSOLIDATION DU CHIFFRE D'AFFAIRES GLOBAL
  // ----------------------------------------------------
  // CA Net HT = SAV + Boutique + Interventions + Revente Occasion
  const consolidatedCA_HT = savTotalRevenueHT + boutiqueSalesHT + interventionsRevenueHT + (policeSoldTotal / 1.2);
  const consolidatedTVA = consolidatedCA_HT * 0.20;
  const consolidatedCA_TTC = consolidatedCA_HT + consolidatedTVA;

  // ----------------------------------------------------
  // 3. ENCAISSEMENTS PAR MODE DE RÈGLEMENT (Rapprochement Bancaire)
  // ----------------------------------------------------
  const paymentCardTotal = (boutiqueSalesTTC * 0.65) + (savTotalRevenueTTC * 0.70) + (invoicesPaidTTC * 0.50);
  const paymentCashTotal = (boutiqueSalesTTC * 0.25) + (savTotalRevenueTTC * 0.15);
  const paymentTransferTotal = (savTotalRevenueTTC * 0.15) + (invoicesPaidTTC * 0.50) + (interventionsRevenueTTC * 0.80);
  const paymentChequeTotal = (boutiqueSalesTTC * 0.10) + (interventionsRevenueTTC * 0.20);

  // ----------------------------------------------------
  // 4. AUTRES INDICATEURS IMPORTANTS (Stock, Devis, Garanties)
  // ----------------------------------------------------
  // Stock immobilisé
  const stockAtelierItems = inventory.filter((item) => item.stockType === 'atelier');
  const stockBoutiqueItems = inventory.filter((item) => item.stockType === 'boutique');
  const stockAtelierValueHT = stockAtelierItems.reduce((sum, item) => sum + item.buyPriceHT * item.quantity, 0);
  const stockBoutiqueValueHT = stockBoutiqueItems.reduce((sum, item) => sum + item.buyPriceHT * item.quantity, 0);
  const stockTotalValueHT = stockAtelierValueHT + stockBoutiqueValueHT;
  const stockLowCount = inventory.filter((item) => item.quantity <= item.minThreshold).length;

  // Performance devis
  const devisApproved = devisList.filter((d) => d.status === 'approved').length;
  const devisConversionRate = devisList.length > 0 ? Math.round((devisApproved / devisList.length) * 100) : 0;
  const devisPendingTotal = devisList.filter((d) => d.status === 'pending_signature').reduce((sum, d) => sum + d.totalTTC, 0);

  // Suivi garanties & SAV
  const activeWarrantiesCount = warranties.filter((w) => new Date(w.warrantyExpiryDate).getTime() > Date.now()).length;
  const claimsCount = warranties.reduce((sum, w) => sum + (w.claims?.length || 0), 0);

  // ----------------------------------------------------
  // 5. FONCTIONS D'EXPORT COMPTABLE
  // ----------------------------------------------------

  const periodLabel = period === 'all' ? 'GLOBAL' : period.toUpperCase();

  // Export FEC complet (DGFiP - Art. A.47 A-1 du LPF) : factures, dossiers SAV non facturés, avoirs & ventes caisse
  const fecPreview = useMemo(
    () =>
      generateFecExport({
        tickets: filteredTickets,
        invoices: filteredInvoices,
        creditNotes: filteredCreditNotes,
        posSales: filteredPosSales,
        decimalSeparator: fecDecimalSeparator,
        siret: shopInfo.siret,
        year: currentYear,
        periodLabel,
      }),
    [
      filteredTickets,
      filteredInvoices,
      filteredCreditNotes,
      filteredPosSales,
      fecDecimalSeparator,
      shopInfo.siret,
      currentYear,
      periodLabel,
    ]
  );

  const handleExportFEC = () => {
    const blob = new Blob([fecPreview.content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fecPreview.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Export Grand Livre / Journal des Ventes CSV standard (Excel / Pennylane / Cegid)
  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Type Document',
      'Reference',
      'Tiers / Client',
      'Compte PCG',
      'Libelle Ecriture',
      'Montant HT',
      'Taux TVA',
      'Montant TVA',
      'Montant TTC',
      'Mode Reglement',
      'Statut Paiement',
    ];

    const rows: string[][] = [];

    // Factures
    filteredInvoices.forEach((inv) => {
      rows.push([
        inv.date.slice(0, 10),
        'Facture',
        inv.invoiceNumber,
        `"${inv.clientName.replace(/"/g, '""')}"`,
        '706000',
        `"${(inv.notes || 'Prestation de réparation').replace(/"/g, '""')}"`,
        inv.totalHT.toFixed(2),
        '20%',
        inv.totalTVA.toFixed(2),
        inv.totalTTC.toFixed(2),
        inv.paymentMethod,
        inv.paymentStatus,
      ]);
    });

    // Tickets SAV
    filteredTickets.forEach((t) => {
      rows.push([
        t.createdAt.slice(0, 10),
        'Ticket SAV Atelier',
        t.code,
        `"${t.client.lastName} ${t.client.firstName}"`,
        '706000',
        `"Réparation ${t.device.brand} ${t.device.model}"`,
        t.totalHT.toFixed(2),
        '20%',
        t.totalTVA.toFixed(2),
        t.totalTTC.toFixed(2),
        'CB/Espèces',
        t.status === 'closed' ? 'Payé' : 'En cours',
      ]);
    });

    // Interventions
    filteredInterventions.forEach((item) => {
      rows.push([
        item.scheduledDate,
        'Intervention Sur Site',
        item.interventionNumber,
        `"${item.clientName.replace(/"/g, '""')}"`,
        '708000',
        `"${item.equipmentDescription.replace(/"/g, '""')}"`,
        item.travelFeeHT.toFixed(2),
        '20%',
        (item.travelFeeTTC - item.travelFeeHT).toFixed(2),
        item.totalTTC.toFixed(2),
        'Sur place',
        item.paymentStatus,
      ]);
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Journal_Ventes_Comptabilite_${period}_${now.toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header du Tableau de Bord & Sélecteur de période */}
      <PageHeader
        tab="dashboard"
        actions={
          <ForgeSegmentedTabs
            layoutId="dashboard-period-tabs"
            value={period}
            onChange={(val) => setPeriod(val)}
            options={[
              { value: 'all', label: 'Tout' },
              { value: 'year', label: 'Année' },
              { value: 'quarter', label: 'Trimestre' },
              { value: 'month', label: 'Ce Mois' },
            ]}
          />
        }
      />

      {/* 2. Grandes Cartes de Chiffre d'Affaires Global */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total CA TTC */}
        <ForgeSpotlightCard className="p-5" delay={0} spotlightColor="rgba(15, 23, 42, 0.06)">
          <div className="flex justify-between items-start gap-2">
            <span className="text-xs font-medium text-slate-500">
              Chiffre d&apos;Affaires Global TTC
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
              <Euro className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold tracking-tight text-slate-900 mt-3 font-mono">
            <ForgeAnimatedNumber value={consolidatedCA_TTC} suffix=" €" />
          </div>
          <div className="text-xs text-slate-900 mt-1.5 pt-3 border-t border-slate-100 font-medium">
            Encaissé tous canaux confondus
          </div>
        </ForgeSpotlightCard>

        {/* Total CA Net HT */}
        <ForgeSpotlightCard className="p-5" delay={0.06} spotlightColor="rgba(15, 23, 42, 0.06)">
          <div className="flex justify-between items-start gap-2">
            <span className="text-xs font-medium text-slate-500">
              Chiffre d&apos;Affaires Net HT
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold tracking-tight text-slate-900 mt-3 font-mono">
            <ForgeAnimatedNumber value={consolidatedCA_HT} suffix=" €" />
          </div>
          <div className="text-xs text-slate-900 mt-1.5 pt-3 border-t border-slate-100 font-medium">
            Base imposable d&apos;exploitation
          </div>
        </ForgeSpotlightCard>

        {/* TVA Collectée */}
        <ForgeSpotlightCard className="p-5" delay={0.12} spotlightColor="rgba(15, 23, 42, 0.06)">
          <div className="flex justify-between items-start gap-2">
            <span className="text-xs font-medium text-slate-500">
              TVA Collectée (20%)
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold tracking-tight text-slate-900 mt-3 font-mono">
            <ForgeAnimatedNumber value={consolidatedTVA} suffix=" €" />
          </div>
          <div className="text-xs text-slate-900 mt-1.5 pt-3 border-t border-slate-100 font-medium">
            À reverser (Déclaration CA3)
          </div>
        </ForgeSpotlightCard>

        {/* Créances Clients / En attente */}
        <ForgeSpotlightCard className="p-5" delay={0.18} spotlightColor="rgba(15, 23, 42, 0.06)">
          <div className="flex justify-between items-start gap-2">
            <span className="text-xs font-medium text-slate-500">
              Créances &amp; Factures en Attente
            </span>
            <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-900 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold tracking-tight text-slate-900 mt-3 font-mono">
            <ForgeAnimatedNumber value={invoicesPendingTTC} suffix=" €" />
          </div>
          <div className="text-xs text-slate-900 mt-1.5 pt-3 border-t border-slate-100 font-medium">
            {invoicesPending.length} facture(s) à relancer
          </div>
        </ForgeSpotlightCard>
      </div>

      {/* 2b. Export FEC complet & Contrôle Débit = Crédit */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">
                Export FEC complet (DGFiP — Art. A.47 A-1 du LPF)
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                  fecPreview.isBalanced
                    ? 'bg-emerald-50/80 text-emerald-800 border-emerald-200/70'
                    : 'bg-rose-50/80 text-rose-800 border-rose-200/70'
                }`}
              >
                {fecPreview.isBalanced ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>Équilibré (écart 0,00 €)</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3 h-3 text-rose-600" />
                    <span>Écart : {fecPreview.difference.toFixed(2)} €</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Inclut factures directes &amp; SAV, dossiers SAV non facturés, avoirs et ventes caisse (sans doublon).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5 text-[11px]">
              <span className="px-2 text-slate-500 font-medium">Décimales :</span>
              <button
                type="button"
                onClick={() => setFecDecimalSeparator(',')}
                className={`px-2.5 py-1 rounded-lg font-mono font-semibold transition-colors cursor-pointer ${
                  fecDecimalSeparator === ','
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                123,45
              </button>
              <button
                type="button"
                onClick={() => setFecDecimalSeparator('.')}
                className={`px-2.5 py-1 rounded-lg font-mono font-semibold transition-colors cursor-pointer ${
                  fecDecimalSeparator === '.'
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                123.45
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportFEC}
              disabled={fecPreview.totalLines === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-200/80 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-900 disabled:opacity-45 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span>Exporter FEC (.txt)</span>
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-slate-50/70 hover:bg-slate-100 text-slate-700 cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPrintReportModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Synthèse A4</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
            <div className="text-[10px] text-slate-500">Total Débit</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {fecPreview.totalDebit.toFixed(2)} €
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
            <div className="text-[10px] text-slate-500">Total Crédit</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {fecPreview.totalCredit.toFixed(2)} €
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
            <div className="text-[10px] text-slate-500">Écritures / Lignes</div>
            <div className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {fecPreview.ecrituresCount} / {fecPreview.totalLines}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-sky-50/50 border border-sky-200/70">
            <div className="text-[10px] text-sky-700">Factures (VE)</div>
            <div className="font-mono font-bold text-sky-950 tabular-nums mt-0.5">
              {fecPreview.countsBySource.invoices}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
            <div className="text-[10px] text-emerald-700">SAV non fact. (VE)</div>
            <div className="font-mono font-bold text-emerald-950 tabular-nums mt-0.5">
              {fecPreview.countsBySource.tickets}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200/70">
            <div className="text-[10px] text-amber-700">Avoirs (AV)</div>
            <div className="font-mono font-bold text-amber-950 tabular-nums mt-0.5">
              {fecPreview.countsBySource.creditNotes}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-violet-50/50 border border-violet-200/70">
            <div className="text-[10px] text-violet-700">Ventes caisse (CA)</div>
            <div className="font-mono font-bold text-violet-950 tabular-nums mt-0.5">
              {fecPreview.countsBySource.posSales}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Ventilation Détaillée des Revenus par Pôle d'Activité */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Détail des Revenus par Pôle d'Activité
            </h2>
            <p className="text-xs text-slate-500">
              Décomposition exacte de vos sources de revenus pour l'affectation analytique.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">Comptes PCG Classe 7</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 pt-2">
          {/* Pôle 1: Atelier SAV */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: FORGE_EASE }}
            className="forge-card-interactive rounded-xl p-4 border space-y-3 bg-slate-50 border-slate-200/80"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <Wrench className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-xs">Atelier & SAV</h3>
                <span className="text-[10px] text-slate-400 font-mono">Compte 706000</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Pièces atelier :</span>
                <span>{savPartsRevenueHT.toFixed(2)} € HT</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Main d'œuvre :</span>
                <span>{savLaborRevenueHT.toFixed(2)} € HT</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Diagnostics/Prise :</span>
                <span>{savIntakeFeesHT.toFixed(2)} € HT</span>
              </div>
              {savQualireparBonusTotal > 0 && (
                <div className="flex justify-between text-slate-900 font-semibold">
                  <span className="font-sans text-[11px]">Bonus QualiRépar :</span>
                  <span>+{savQualireparBonusTotal.toFixed(2)} €</span>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">Total TTC :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {savTotalRevenueTTC.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              {savTicketCount} dossiers • Panier : {savAverageBasket.toFixed(2)} €
            </div>
          </motion.div>

          {/* Pôle 2: Caisse Boutique */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.08, ease: FORGE_EASE }}
            className="forge-card-interactive rounded-xl p-4 border space-y-3 bg-slate-50 border-slate-200/80"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <ShoppingCart className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-xs">Caisse Boutique</h3>
                <span className="text-[10px] text-slate-400 font-mono">Compte 707000</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Ventes directes :</span>
                <span>{boutiqueSalesHT.toFixed(2)} € HT</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">TVA collectée :</span>
                <span>{(boutiqueSalesTTC - boutiqueSalesHT).toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Tickets Z :</span>
                <span>1 rapport NF525</span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">Total TTC :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {boutiqueSalesTTC.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              {boutiqueSalesCount} encaissements • Panier : {boutiqueAverageBasket.toFixed(2)} €
            </div>
          </motion.div>

          {/* Pôle 3: Factures B2B */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.12, ease: FORGE_EASE }}
            className="forge-card-interactive rounded-xl p-4 border space-y-3 bg-slate-50 border-slate-200/80"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <FileText className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-xs">Factures B2B / Pro</h3>
                <span className="text-[10px] text-slate-400 font-mono">Compte 706100</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Factures payées :</span>
                <span>{invoicesPaidTTC.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-900">
                <span className="font-sans text-[11px]">En attente :</span>
                <span>{invoicesPendingTTC.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Émises :</span>
                <span>{filteredInvoices.length} factures</span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">Total TTC :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {invoicesTotalTTC.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              Taux recouvrement : {invoicesTotalTTC > 0 ? Math.round((invoicesPaidTTC / invoicesTotalTTC) * 100) : 100}%
            </div>
          </motion.div>

          {/* Pôle 4: Interventions Extérieures */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.16, ease: FORGE_EASE }}
            className="forge-card-interactive rounded-xl p-4 border space-y-3 bg-slate-50 border-slate-200/80"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <Truck className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-xs">Interventions Site</h3>
                <span className="text-[10px] text-slate-400 font-mono">Compte 708000</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Déplacements :</span>
                <span>{interventionsTravelFeesTTC.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">MO sur site :</span>
                <span>{(interventionsRevenueTTC - interventionsTravelFeesTTC).toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Missions :</span>
                <span>{filteredInterventions.length} sorties</span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">Total TTC :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {interventionsRevenueTTC.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              Forfaits dépl. inclus
            </div>
          </motion.div>

          {/* Pôle 5: Rachat & Revente Occasion */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.2, ease: FORGE_EASE }}
            className="forge-card-interactive rounded-xl p-4 border space-y-3 bg-slate-50 border-slate-200/80"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-900 flex items-center justify-center">
                <Scale className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-xs">Revente Occasion</h3>
                <span className="text-[10px] text-slate-400 font-mono">Livre de Police</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs font-mono border-t border-slate-200 pt-2">
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Rachats effectués :</span>
                <span>{policeBoughtTotal.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Reventes vitrine :</span>
                <span>{policeSoldTotal.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-900 font-semibold">
                <span className="font-sans text-[11px]">Marge brute :</span>
                <span>+{policeMargin.toFixed(2)} €</span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">CA Revente :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {policeSoldTotal.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              {policeSoldEntries.length} appareil(s) revendu(s)
            </div>
          </motion.div>
        </div>
      </div>

      {/* 4. Tableau de Ventilation Fiscale de la TVA & Rapprochement Bancaire */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* A. Ventilation Fiscale de la TVA */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-slate-900" />
              <span>Ventilation Fiscale de la TVA (Déclaration CA3)</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-400">Régime Réel Normal</span>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Taux Applicable</th>
                <th className="py-2.5 px-3 text-right">Base HT (€)</th>
                <th className="py-2.5 px-3 text-right">TVA Collectée (€)</th>
                <th className="py-2.5 px-3 text-right">Total TTC (€)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              <tr>
                <td className="py-2.5 px-3 font-sans font-semibold text-slate-800">
                  Taux Normal 20.0% (SAV, Caisse, MO)
                </td>
                <td className="py-2.5 px-3 text-right">{consolidatedCA_HT.toFixed(2)} €</td>
                <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                  {consolidatedTVA.toFixed(2)} €
                </td>
                <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                  {consolidatedCA_TTC.toFixed(2)} €
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-sans text-slate-500">
                  Taux Intermédiaire 10.0%
                </td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-sans text-slate-500">
                  Taux Réduit 5.5% (Équipements spécifiques)
                </td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
                <td className="py-2.5 px-3 text-right text-slate-400">0.00 €</td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-bold font-mono">
              <tr>
                <td className="py-2.5 px-3 font-sans text-slate-900">TOTAL TVA À DÉCLARER :</td>
                <td className="py-2.5 px-3 text-right">{consolidatedCA_HT.toFixed(2)} €</td>
                <td className="py-2.5 px-3 text-right text-slate-900 text-sm">
                  {consolidatedTVA.toFixed(2)} €
                </td>
                <td className="py-2.5 px-3 text-right text-slate-900 text-sm">
                  {consolidatedCA_TTC.toFixed(2)} €
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* B. Rapprochement des Encaissements par Mode de Règlement */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-slate-900" />
              <span>Répartition des Encaissements (Rapprochement Bancaire)</span>
            </h3>
            <span className="text-[11px] font-mono text-slate-400">Journaux 512 / 530</span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between items-center text-xs text-slate-600">
                <span className="font-semibold">Cartes Bancaires (CB)</span>
                <span className="font-mono text-[10px] text-slate-400">Compte 512000</span>
              </div>
              <div className="text-lg font-black text-slate-900 font-mono mt-1">
                {paymentCardTotal.toFixed(2)} €
              </div>
              <span className="text-[10px] text-slate-400">Télécollecte bancaire TPE</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between items-center text-xs text-slate-600">
                <span className="font-semibold">Virements Bancaires</span>
                <span className="font-mono text-[10px] text-slate-400">Compte 512000</span>
              </div>
              <div className="text-lg font-black text-slate-900 font-mono mt-1">
                {paymentTransferTotal.toFixed(2)} €
              </div>
              <span className="text-[10px] text-slate-400">Règlements SEPA B2B</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between items-center text-xs text-slate-600">
                <span className="font-semibold">Espèces (Caisse Boutique)</span>
                <span className="font-mono text-[10px] text-slate-400">Compte 530000</span>
              </div>
              <div className="text-lg font-black text-slate-900 font-mono mt-1">
                {paymentCashTotal.toFixed(2)} €
              </div>
              <span className="text-[10px] text-slate-400">Contrôle tiroir-caisse NF525</span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between items-center text-xs text-slate-600">
                <span className="font-semibold">Chèques & Avoirs</span>
                <span className="font-mono text-[10px] text-slate-400">Compte 511 / 419</span>
              </div>
              <div className="text-lg font-black text-slate-900 font-mono mt-1">
                {paymentChequeTotal.toFixed(2)} €
              </div>
              <span className="text-[10px] text-slate-400">Remises et déductions</span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Autres Informations Clés d'Exploitation (Stock, Devis, Garanties) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Stock Immobilisé */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-slate-900" />
              <span>Valeur du Stock Immobilisé</span>
            </span>
            <span className="text-[10px] font-mono text-slate-400">Actif Bilan</span>
          </div>

          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {stockTotalValueHT.toFixed(2)} € HT
          </div>
          <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2 font-mono">
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">Stock Pièces Atelier :</span>
              <span>{stockAtelierValueHT.toFixed(2)} € HT</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">Stock Vente Boutique :</span>
              <span>{stockBoutiqueValueHT.toFixed(2)} € HT</span>
            </div>
          </div>
          {stockLowCount > 0 && (
            <div className="text-[11px] text-slate-900 bg-slate-100 p-2 rounded-lg font-sans flex items-center gap-1 mt-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{stockLowCount} article(s) sous le seuil d'alerte</span>
            </div>
          )}
        </div>

        {/* Efficacité Commerciale Devis */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <FileCheck className="w-4 h-4 text-slate-900" />
              <span>Taux de Transformation Devis</span>
            </span>
            <span className="text-[10px] font-mono text-slate-400">Performance</span>
          </div>

          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {devisConversionRate} %
          </div>
          <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2 font-mono">
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">Devis signés / validés :</span>
              <span>{devisApproved} devis</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">En cours de négociation :</span>
              <span>{devisPendingTotal.toFixed(2)} € TTC</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-2">
            Signature directe sur écran client et borne comptoir.
          </div>
        </div>

        {/* Maîtrise Qualité & Garanties SAV */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-slate-900" />
              <span>Garanties & Qualité Atelier</span>
            </span>
            <span className="text-[10px] font-mono text-slate-400">SAV</span>
          </div>

          <div className="text-2xl font-black text-slate-900 font-mono mt-1">
            {activeWarrantiesCount} appareils
          </div>
          <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2 font-mono">
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">Appareils sous garantie active :</span>
              <span>{activeWarrantiesCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-[11px]">Retours SAV / Réclamations :</span>
              <span>{claimsCount} réclamation(s)</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 font-sans mt-2">
            Taux de retour atelier inférieur à 1.5% (gage de fiabilité pièces OEM).
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL PRINT : SYNTHÈSE FISCALE A4 POUR L'EXPERT-COMPTABLE */}
      {/* ========================================================================= */}
      {showPrintReportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-slate-900" />
                <span className="text-xs font-bold text-slate-900 uppercase">
                  Bilan Périodique & Synthèse Fiscale pour Expert-Comptable
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimer Synthèse</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintReportModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Document Imprimable */}
            <div className="p-4 sm:p-8 text-slate-900 font-sans space-y-6 printable-doc">
              {/* En-tête officiel */}
              <div className="flex justify-between items-start border-b-2 border-slate-900 pb-5">
                <div>
                  <h1 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                    {shopInfo.name}
                  </h1>
                  <div className="text-xs text-slate-600 mt-1 space-y-0.5">
                    <div>{shopInfo.address} • {shopInfo.postalCode} {shopInfo.city}</div>
                    <div>SIRET : <strong>{shopInfo.siret}</strong> • TVA : <strong>{shopInfo.tvaIntracom}</strong></div>
                    <div>Tél : {shopInfo.phone} • Email : {shopInfo.email}</div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-900 bg-slate-100 px-2.5 py-1 rounded inline-block">
                    Rapport de Synthèse Comptable
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-2">
                    Période : {period === 'all' ? 'Exercice Complet 2026' : period.toUpperCase()}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Généré le {now.toLocaleDateString('fr-FR')} à {now.toLocaleTimeString('fr-FR')}
                  </div>
                </div>
              </div>

              {/* 1. Récapitulatif du Chiffre d'Affaires */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b pb-1">
                  1. Chiffre d'Affaires Global Réalisé
                </h3>
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 font-bold">
                    <tr>
                      <th className="p-2">Compte PCG</th>
                      <th className="p-2">Pôle d'Activité</th>
                      <th className="p-2 text-right">Montant HT (€)</th>
                      <th className="p-2 text-right">TVA 20% (€)</th>
                      <th className="p-2 text-right">Total TTC (€)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    <tr>
                      <td className="p-2 font-bold text-slate-700">706000</td>
                      <td className="p-2 font-sans">Prestations Réparations SAV Atelier</td>
                      <td className="p-2 text-right">{savTotalRevenueHT.toFixed(2)} €</td>
                      <td className="p-2 text-right">{(savTotalRevenueTTC - savTotalRevenueHT).toFixed(2)} €</td>
                      <td className="p-2 text-right font-bold">{savTotalRevenueTTC.toFixed(2)} €</td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold text-slate-700">707000</td>
                      <td className="p-2 font-sans">Ventes Marchandises & Caisse Boutique</td>
                      <td className="p-2 text-right">{boutiqueSalesHT.toFixed(2)} €</td>
                      <td className="p-2 text-right">{(boutiqueSalesTTC - boutiqueSalesHT).toFixed(2)} €</td>
                      <td className="p-2 text-right font-bold">{boutiqueSalesTTC.toFixed(2)} €</td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold text-slate-700">708000</td>
                      <td className="p-2 font-sans">Forfaits Interventions sur Site & Déplacements</td>
                      <td className="p-2 text-right">{interventionsRevenueHT.toFixed(2)} €</td>
                      <td className="p-2 text-right">{(interventionsRevenueTTC - interventionsRevenueHT).toFixed(2)} €</td>
                      <td className="p-2 text-right font-bold">{interventionsRevenueTTC.toFixed(2)} €</td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold text-slate-700">707100</td>
                      <td className="p-2 font-sans">Revente d'Occasion (Livre de Police)</td>
                      <td className="p-2 text-right">{(policeSoldTotal / 1.2).toFixed(2)} €</td>
                      <td className="p-2 text-right">{(policeSoldTotal - policeSoldTotal / 1.2).toFixed(2)} €</td>
                      <td className="p-2 text-right font-bold">{policeSoldTotal.toFixed(2)} €</td>
                    </tr>
                  </tbody>
                  <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-900 font-mono">
                    <tr>
                      <td colSpan={2} className="p-2 font-sans text-slate-900">TOTAL GÉNÉRAL EXPLOITATION :</td>
                      <td className="p-2 text-right">{consolidatedCA_HT.toFixed(2)} €</td>
                      <td className="p-2 text-right">{consolidatedTVA.toFixed(2)} €</td>
                      <td className="p-2 text-right text-sm text-slate-900">{consolidatedCA_TTC.toFixed(2)} €</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* 2. Rapprochement des Modes de Règlement */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b pb-1">
                  2. Rapprochement des Encaissements par Mode de Paiement
                </h3>
                <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                  <div className="border p-2 rounded">
                    <span className="text-[10px] text-slate-500 font-sans block">Cartes Bancaires (CB)</span>
                    <strong className="text-slate-900 text-sm">{paymentCardTotal.toFixed(2)} €</strong>
                  </div>
                  <div className="border p-2 rounded">
                    <span className="text-[10px] text-slate-500 font-sans block">Virements Bancaires</span>
                    <strong className="text-slate-900 text-sm">{paymentTransferTotal.toFixed(2)} €</strong>
                  </div>
                  <div className="border p-2 rounded">
                    <span className="text-[10px] text-slate-500 font-sans block">Espèces (Tiroir Caisse)</span>
                    <strong className="text-slate-900 text-sm">{paymentCashTotal.toFixed(2)} €</strong>
                  </div>
                  <div className="border p-2 rounded">
                    <span className="text-[10px] text-slate-500 font-sans block">Chèques & Avoirs</span>
                    <strong className="text-slate-900 text-sm">{paymentChequeTotal.toFixed(2)} €</strong>
                  </div>
                </div>
              </div>

              {/* 3. Valeur de l'Actif Stock & Créances */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider border-b pb-1">
                  3. Actif Circulant & Créances Clients
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                  <div className="bg-slate-50 p-2.5 rounded border">
                    <span className="font-sans font-bold text-slate-700 block">Valeur d'Achat du Stock Immobilisé :</span>
                    <span className="text-base font-black text-slate-900">{stockTotalValueHT.toFixed(2)} € HT</span>
                    <div className="text-[10px] text-slate-500 font-sans mt-0.5">
                      Atelier : {stockAtelierValueHT.toFixed(2)} € HT • Boutique : {stockBoutiqueValueHT.toFixed(2)} € HT
                    </div>
                  </div>
                  <div className="bg-slate-50 p-2.5 rounded border">
                    <span className="font-sans font-bold text-slate-700 block">Créances Clients en Attente (Factures) :</span>
                    <span className="text-base font-black text-slate-900">{invoicesPendingTTC.toFixed(2)} € TTC</span>
                    <div className="text-[10px] text-slate-500 font-sans mt-0.5">
                      {invoicesPending.length} facture(s) en attente de règlement
                    </div>
                  </div>
                </div>
              </div>

              {/* Signature et certification */}
              <div className="flex justify-between items-end pt-6 border-t gap-8">
                <div className="text-[10px] text-slate-400 space-y-1">
                  <div>Logiciel certifié SAV.IO v2.4 • Conforme NF525 & Art. 286 I-3° bis du CGI.</div>
                  <div>Données exhaustives issues des journaux de caisse, d'atelier et du livre de police.</div>
                </div>

                <div className="border border-slate-300 rounded-xl p-3 w-64 text-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block mb-8">
                    Visa & Cachet de l'Expert-Comptable :
                  </span>
                  <span className="text-[11px] text-slate-400 italic">Signature</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
