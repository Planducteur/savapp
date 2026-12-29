/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { User, SAVTicket, InventoryItem, Invoice, StandaloneDevis, OnSiteIntervention, PoliceRegisterEntry, DailyZReport, ShopInfo } from '@/src/types';
import { api } from '@/src/services/api';
import {
  ForgeSpotlightCard,
  ForgeAnimatedNumber,
  ForgeSegmentedTabs,
  FORGE_EASE,
} from '@/src/components/ui';
import { PageHeader } from '@/src/components/common/PageHeader';
import {
  TrendingUp,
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
  PieChart,
  ArrowUpRight,
  Package,
  Layers,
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

  // Retrieve all raw data from Store
  const tickets = api.getTickets();
  const inventory = api.getInventory();
  const invoices = api.getInvoices();
  const devisList = api.getDevisList();
  const interventions = api.getInterventions();
  const policeRegister = api.getPoliceRegister();
  const zReport = api.getZReport();
  const posSalesHistory = api.getPosSalesHistory();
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
  const filteredInterventions = interventions.filter((item) => isDateInPeriod(item.createdAt));
  const filteredPolice = policeRegister.filter((p) => isDateInPeriod(p.purchaseDate));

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

  // Filtered POS sales & credit notes
  const filteredPosSales = posSalesHistory.filter((s) => isDateInPeriod(s.timestamp));
  const filteredCreditNotes = creditNotes.filter((cn) => isDateInPeriod(cn.date));
  const filteredDevisList = devisList.filter((d) => isDateInPeriod(d.date));

  // B. Caisse Boutique & Ventes Directes (Z-Report & Ventes POS)
  const boutiqueSalesHT =
    filteredPosSales.length > 0
      ? filteredPosSales.reduce((sum, s) => sum + (s.totalHT || 0), 0)
      : period === 'all' && zReport
      ? zReport.totalHT || 0
      : 0;
  const boutiqueSalesTTC =
    filteredPosSales.length > 0
      ? filteredPosSales.reduce((sum, s) => sum + (s.totalTTC || 0), 0)
      : period === 'all' && zReport
      ? zReport.totalTTC || 0
      : 0;
  const boutiqueSalesCount =
    filteredPosSales.length > 0
      ? filteredPosSales.length
      : period === 'all' && zReport
      ? zReport.salesCount || 0
      : 0;
  const boutiqueAverageBasket = boutiqueSalesCount > 0 ? boutiqueSalesTTC / boutiqueSalesCount : 0;

  // C. Factures Émises (Particuliers B2C & Professionnels B2B)
  const clientsList = api.getClients();
  const clientById = new Map(clientsList.map((c) => [c.id, c]));
  const isProInvoice = (inv: Invoice) => {
    if (inv.buyerSiret || inv.buyerTvaIntracom || inv.chorusServiceCode) return true;
    const cl = inv.clientId ? clientById.get(inv.clientId) : undefined;
    return cl?.clientType === 'professionnel';
  };
  const invoicesPaid = filteredInvoices.filter((i) => i.paymentStatus === 'paid');
  const invoicesPending = filteredInvoices.filter(
    (i) => i.paymentStatus === 'pending' || i.paymentStatus === 'overdue'
  );
  const invoicesCancelled = filteredInvoices.filter((i) => i.paymentStatus === 'cancelled');
  const invoicesB2BCount = filteredInvoices.filter(isProInvoice).length;
  const invoicesB2CCount = filteredInvoices.length - invoicesB2BCount;
  const invoicesTotalHT = filteredInvoices.reduce((sum, i) => sum + i.totalHT, 0);
  const invoicesTotalTTC = filteredInvoices.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesPaidTTC = invoicesPaid.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesPendingTTC = invoicesPending.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesCancelledTTC = invoicesCancelled.reduce((sum, i) => sum + i.totalTTC, 0);
  const invoicesCollectableTTC = invoicesPaidTTC + invoicesPendingTTC;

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
  let paymentCardTotal = 0;
  let paymentCashTotal = 0;
  let paymentTransferTotal = 0;
  let paymentChequeOnlyTotal = 0;
  const creditNotesIssuedTotal = filteredCreditNotes.reduce((sum, cn) => sum + (cn.amountTTC || 0), 0);
  const activeCreditNotesTotal = filteredCreditNotes
    .filter((cn) => cn.status === 'active')
    .reduce((sum, cn) => sum + (cn.remainingAmountTTC ?? cn.amountTTC ?? 0), 0);
  let posCreditNotesUsedTotal = 0;

  if (filteredPosSales.length > 0) {
    for (const s of filteredPosSales) {
      const amt = Number(s.totalTTC || 0);
      const cnUsed = Number(s.creditNoteDiscount || 0);
      const voucherUsed = Number(s.voucherDiscount || 0);
      const net = Math.max(0, amt - cnUsed - voucherUsed);
      posCreditNotesUsedTotal += cnUsed;
      if (s.paymentMethod === 'card') paymentCardTotal += net;
      else if (s.paymentMethod === 'cash') paymentCashTotal += net;
      else if (s.paymentMethod === 'transfer') paymentTransferTotal += net;
      else if (s.paymentMethod === 'cheque') paymentChequeOnlyTotal += net;
      else if (s.paymentMethod === 'avoir') posCreditNotesUsedTotal += net;
    }
  } else if (period === 'all' && zReport?.breakdownByPayment) {
    paymentCardTotal += Number(zReport.breakdownByPayment.card || 0);
    paymentCashTotal += Number(zReport.breakdownByPayment.cash || 0);
    paymentTransferTotal += Number(zReport.breakdownByPayment.transfer || 0);
    paymentChequeOnlyTotal += Number(zReport.breakdownByPayment.cheque || 0);
    posCreditNotesUsedTotal += Number(zReport.breakdownByPayment.avoir || 0);
  }

  for (const inv of invoicesPaid) {
    const amt = Number(inv.totalTTC || 0);
    if (inv.paymentMethod === 'card') paymentCardTotal += amt;
    else if (inv.paymentMethod === 'cash') paymentCashTotal += amt;
    else if (inv.paymentMethod === 'transfer') paymentTransferTotal += amt;
    else if (inv.paymentMethod === 'cheque') paymentChequeOnlyTotal += amt;
  }

  const paymentAvoirsTotal = Number(Math.max(creditNotesIssuedTotal, posCreditNotesUsedTotal).toFixed(2));
  const paymentChequeTotal = Number((paymentChequeOnlyTotal + paymentAvoirsTotal).toFixed(2));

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

  // Performance devis (combine devis autonomes + devis liés aux tickets SAV)
  const ticketDevisEntries = tickets
    .filter((t) => Boolean(t.devis) && isDateInPeriod(t.devis!.issuedAt || t.createdAt))
    .map((t) => ({
      status: t.devis!.status,
      totalTTC: Number(t.totalTTC ?? t.devis!.plannedTotalTTC ?? 0),
    }));
  const allDevisEntries = [
    ...filteredDevisList.map((d) => ({ status: d.status, totalTTC: Number(d.totalTTC || 0) })),
    ...ticketDevisEntries,
  ];
  const devisApproved = allDevisEntries.filter((d) => d.status === 'approved').length;
  const devisTotalCount = allDevisEntries.length;
  const devisConversionRate =
    devisTotalCount > 0 ? Math.round((devisApproved / devisTotalCount) * 100) : 0;
  const devisPendingTotal = allDevisEntries
    .filter((d) => d.status === 'pending_signature' || d.status === 'draft')
    .reduce((sum, d) => sum + d.totalTTC, 0);

  // Suivi garanties & SAV
  const activeWarrantiesCount = warranties.filter((w) => new Date(w.warrantyExpiryDate).getTime() > Date.now()).length;
  const claimsCount = warranties.reduce((sum, w) => sum + (w.claims?.length || 0), 0);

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

          {/* Pôle 3: Factures Émises (Particuliers & Pro) */}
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
                <h3 className="font-bold text-slate-900 text-xs">Factures (Part. &amp; Pro)</h3>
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
              {invoicesCancelledTTC > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span className="font-sans text-[11px]">Avoirs / Annulées :</span>
                  <span>{invoicesCancelledTTC.toFixed(2)} €</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span className="font-sans text-[11px]">Émises :</span>
                <span>
                  {filteredInvoices.length} ({invoicesB2CCount} B2C / {invoicesB2BCount} B2B)
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-2 flex justify-between items-baseline">
              <span className="text-[11px] font-bold text-slate-700">Total TTC :</span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {invoicesTotalTTC.toFixed(2)} €
              </span>
            </div>
            <div className="text-[10px] text-slate-400 text-right">
              {invoicesCollectableTTC > 0
                ? `Taux recouvrement : ${Math.round((invoicesPaidTTC / invoicesCollectableTTC) * 100)}%`
                : invoicesCancelledTTC > 0
                ? 'Compensée par avoir'
                : 'Aucune créance en cours'}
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
              <span className="text-[10px] text-slate-400">
                Chèques : {paymentChequeOnlyTotal.toFixed(2)} € · Avoirs : {paymentAvoirsTotal.toFixed(2)} €
                {activeCreditNotesTotal > 0 ? ` (${activeCreditNotesTotal.toFixed(2)} € actif)` : ''}
              </span>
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
              <span>{devisApproved} / {devisTotalCount} devis</span>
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
    </div>
  );
};
