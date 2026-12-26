/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AccountingExpense,
  AccountingIntegrityReport,
  CreditNote,
  DailyZReport,
  InventoryItem,
  Invoice,
  PCGChargeAccountOption,
  POSSale,
  ShopInfo,
  StockMovement,
} from '@/src/types';
import { api } from '@/src/services/api';

export const PCG_CHARGE_ACCOUNTS: PCGChargeAccountOption[] = [
  { code: '607000', label: 'Achats de marchandises (pièces, produits revendus)' },
  { code: '601000', label: 'Achats de matières et fournitures' },
  { code: '606300', label: 'Petit outillage et équipement' },
  { code: '606400', label: 'Fournitures administratives' },
  { code: '611000', label: 'Sous-traitance' },
  { code: '613200', label: 'Loyers' },
  { code: '615000', label: 'Entretien et réparations' },
  { code: '616000', label: "Primes d'assurance" },
  { code: '622600', label: 'Honoraires (comptable...)' },
  { code: '623000', label: 'Publicité' },
  { code: '625100', label: 'Déplacements' },
  { code: '626000', label: 'Téléphone, internet, poste' },
  { code: '627000', label: 'Services bancaires' },
  { code: '651000', label: 'Logiciels et abonnements' },
];

export const EXPENSE_TVA_RATES = [
  { value: 20, label: '20 %' },
  { value: 10, label: '10 %' },
  { value: 5.5, label: '5,5 %' },
  { value: 2.1, label: '2,1 %' },
  { value: 0, label: '0 % (Exonéré)' },
];

export interface TvaRateBucket {
  rate: number;
  baseHT: number;
  amountTVA: number;
  amountTTC: number;
}

export interface StockValuationSnapshot {
  date: string;
  totalValueHT: number;
  referenceCount: number;
  totalUnits: number;
  atelierValueHT: number;
  atelierUnits: number;
  boutiqueValueHT: number;
  boutiqueUnits: number;
  items: Array<{
    id: string;
    name: string;
    sku: string;
    stockType: 'atelier' | 'boutique';
    category: string;
    quantity: number;
    buyPriceHT: number;
    totalValueHT: number;
  }>;
}

export interface AccountingPeriodDataset {
  periodStart: string;
  periodEnd: string;
  invoices: Invoice[];
  creditNotes: CreditNote[];
  posSales: POSSale[];
  zReports: DailyZReport[];
  expenses: AccountingExpense[];
  caHT: number;
  tvaCollectee: number;
  totalTTCEncaisse: number;
  tvaByRate: TvaRateBucket[];
  paymentBreakdown: Array<{ key: string; label: string; amountTTC: number }>;
  produitsLines: Array<{ account: string; label: string; amountHT: number }>;
  chargesLines: Array<{ account: string; label: string; amountHT: number }>;
  totalProduitsHT: number;
  totalChargesHT: number;
  resultatHT: number;
  tvaDeductible: number;
  tvaNetAPayer: number;
}

const round2 = (n: number) => Number((Number.isFinite(n) ? n : 0).toFixed(2));

const inDateRange = (isoDate: string | undefined, start: string, end: string): boolean => {
  if (!isoDate) return false;
  const day = isoDate.slice(0, 10);
  return day >= start && day <= end;
};

export function computeStockSnapshotAtDate(
  inventory: InventoryItem[],
  movements: StockMovement[],
  targetDate: string
): StockValuationSnapshot {
  const today = new Date().toISOString().slice(0, 10);
  const isFutureOrToday = targetDate >= today;

  const deltaAfterDateByItem = new Map<string, number>();
  if (!isFutureOrToday) {
    for (const mov of movements) {
      const movDay = (mov.date || '').slice(0, 10);
      if (movDay > targetDate) {
        deltaAfterDateByItem.set(
          mov.itemId,
          (deltaAfterDateByItem.get(mov.itemId) || 0) + (mov.quantityChange || 0)
        );
      }
    }
  }

  let totalValueHT = 0;
  let referenceCount = 0;
  let totalUnits = 0;
  let atelierValueHT = 0;
  let atelierUnits = 0;
  let boutiqueValueHT = 0;
  let boutiqueUnits = 0;

  const valuedItems = inventory.map((item) => {
    const qtyAtDate = isFutureOrToday
      ? item.quantity
      : Math.max(0, item.quantity - (deltaAfterDateByItem.get(item.id) || 0));
    const lineValHT = round2(qtyAtDate * (item.buyPriceHT || 0));

    if (qtyAtDate > 0) {
      referenceCount += 1;
      totalUnits += qtyAtDate;
      totalValueHT = round2(totalValueHT + lineValHT);
      if (item.stockType === 'atelier') {
        atelierUnits += qtyAtDate;
        atelierValueHT = round2(atelierValueHT + lineValHT);
      } else {
        boutiqueUnits += qtyAtDate;
        boutiqueValueHT = round2(boutiqueValueHT + lineValHT);
      }
    }

    return {
      id: item.id,
      name: item.name,
      sku: item.sku,
      stockType: item.stockType,
      category: item.category,
      quantity: qtyAtDate,
      buyPriceHT: item.buyPriceHT || 0,
      totalValueHT: lineValHT,
    };
  });

  return {
    date: targetDate,
    totalValueHT,
    referenceCount,
    totalUnits,
    atelierValueHT,
    atelierUnits,
    boutiqueValueHT,
    boutiqueUnits,
    items: valuedItems,
  };
}

export function computeAccountingPeriodDataset(
  periodStart: string,
  periodEnd: string,
  shopInfo: ShopInfo
): AccountingPeriodDataset {
  const allInvoices = api.getInvoices();
  const allCreditNotes = api.getCreditNotes();
  const allPOSSales = api.getPOSSales();
  const allZReports = api.getAllZReports();
  const allExpenses = api.getExpenses();

  const invoices = allInvoices.filter((inv) => inDateRange(inv.date, periodStart, periodEnd));
  const creditNotes = allCreditNotes.filter((cn) => inDateRange(cn.date, periodStart, periodEnd));
  const posSales = allPOSSales.filter((s) => inDateRange(s.timestamp, periodStart, periodEnd));
  const zReports = allZReports.filter((z) => inDateRange(z.date, periodStart, periodEnd));
  const expenses = allExpenses.filter((e) => inDateRange(e.date, periodStart, periodEnd));

  // TVA by rate map (positive for invoices + POS, negative for credit notes)
  const rateBuckets = new Map<number, { baseHT: number; amountTVA: number; amountTTC: number }>();
  const addRateEntry = (rate: number, baseHT: number, amountTVA: number, amountTTC: number) => {
    const r = round2(rate);
    const prev = rateBuckets.get(r) || { baseHT: 0, amountTVA: 0, amountTTC: 0 };
    rateBuckets.set(r, {
      baseHT: round2(prev.baseHT + baseHT),
      amountTVA: round2(prev.amountTVA + amountTVA),
      amountTTC: round2(prev.amountTTC + amountTTC),
    });
  };

  let servicesHT = 0;
  let marchandisesHT = 0;

  // Invoices
  for (const inv of invoices) {
    if (inv.items && inv.items.length > 0) {
      for (const it of inv.items) {
        const tva = round2(it.totalTTC - it.totalHT);
        addRateEntry(it.tvaRate, it.totalHT, tva, it.totalTTC);
      }
    } else {
      const rate = inv.totalHT > 0 ? round2((inv.totalTVA / inv.totalHT) * 100) : shopInfo.defaultTvaRate || 20;
      addRateEntry(rate, inv.totalHT, inv.totalTVA, inv.totalTTC);
    }

    if (inv.operationCategory === 'goods') {
      marchandisesHT = round2(marchandisesHT + inv.totalHT);
    } else {
      servicesHT = round2(servicesHT + inv.totalHT);
    }
  }

  // POS sales
  for (const sale of posSales) {
    if (sale.items && sale.items.length > 0) {
      const grossTTC = sale.items.reduce((s, it) => s + it.totalTTC, 0);
      const ratio = grossTTC > 0 ? sale.totalTTC / grossTTC : 1;
      for (const it of sale.items) {
        const lineTTC = round2(it.totalTTC * ratio);
        const lineHT = round2(lineTTC / (1 + it.tvaRate / 100));
        const lineTVA = round2(lineTTC - lineHT);
        addRateEntry(it.tvaRate, lineHT, lineTVA, lineTTC);
        if (it.kind === 'service') {
          servicesHT = round2(servicesHT + lineHT);
        } else {
          marchandisesHT = round2(marchandisesHT + lineHT);
        }
      }
    } else {
      const rate = sale.totalHT > 0 ? round2((sale.totalTVA / sale.totalHT) * 100) : 20;
      addRateEntry(rate, sale.totalHT, sale.totalTVA, sale.totalTTC);
      marchandisesHT = round2(marchandisesHT + sale.totalHT);
    }
  }

  // Credit notes deduct from CA & TVA
  let avoirsHT = 0;
  for (const cn of creditNotes) {
    const linkedInv = cn.originalInvoiceId
      ? allInvoices.find((i) => i.id === cn.originalInvoiceId)
      : undefined;
    const rate =
      linkedInv && linkedInv.totalHT > 0
        ? round2((linkedInv.totalTVA / linkedInv.totalHT) * 100)
        : shopInfo.defaultTvaRate || 20;
    const cnHT = round2(cn.amountTTC / (1 + rate / 100));
    const cnTVA = round2(cn.amountTTC - cnHT);
    addRateEntry(rate, -cnHT, -cnTVA, -cn.amountTTC);
    avoirsHT = round2(avoirsHT + cnHT);
  }

  const tvaByRate: TvaRateBucket[] = Array.from(rateBuckets.entries())
    .filter(([, v]) => Math.abs(v.baseHT) > 0.001 || Math.abs(v.amountTTC) > 0.001)
    .sort((a, b) => b[0] - a[0])
    .map(([rate, v]) => ({
      rate,
      baseHT: v.baseHT,
      amountTVA: v.amountTVA,
      amountTTC: v.amountTTC,
    }));

  const caHT = round2(tvaByRate.reduce((s, r) => s + r.baseHT, 0));
  const tvaCollectee = round2(tvaByRate.reduce((s, r) => s + r.amountTVA, 0));

  // Total TTC encaissé (paid invoices + POS sales net of cash/card refunds)
  const paidInvoicesTTC = invoices
    .filter((inv) => inv.paymentStatus === 'paid')
    .reduce((sum, inv) => sum + inv.totalTTC, 0);
  const posCollectedTTC = posSales.reduce(
    (sum, sale) => sum + Math.max(0, sale.totalTTC - (sale.refundedAmount || 0)),
    0
  );
  const refundedInvoicesTTC = creditNotes
    .filter((cn) => cn.status === 'refunded')
    .reduce((sum, cn) => sum + cn.amountTTC, 0);
  const totalTTCEncaisse = round2(Math.max(0, paidInvoicesTTC + posCollectedTTC - refundedInvoicesTTC));

  // Ventilation par moyen de règlement (TTC)
  const paymentMap = new Map<string, { label: string; amountTTC: number }>();
  paymentMap.set('card', { label: 'Carte bancaire', amountTTC: 0 });
  paymentMap.set('cash', { label: 'Espèces', amountTTC: 0 });
  paymentMap.set('transfer', { label: 'Virement', amountTTC: 0 });

  for (const pm of shopInfo.paymentMethods || []) {
    if (pm.enabled) {
      const key = pm.family;
      if (!paymentMap.has(key)) {
        paymentMap.set(key, { label: pm.label, amountTTC: 0 });
      }
    }
  }

  const addPayment = (method: string, amount: number, customLabel?: string) => {
    const key = method || 'other';
    const existing = paymentMap.get(key) || {
      label:
        customLabel ||
        (key === 'cheque'
          ? 'Chèque'
          : key === 'finance'
          ? 'Financement'
          : key === 'avoir'
          ? 'Avoir'
          : key === 'voucher'
          ? "Bon d'achat"
          : 'Autre règlement'),
      amountTTC: 0,
    };
    paymentMap.set(key, {
      label: existing.label,
      amountTTC: round2(existing.amountTTC + amount),
    });
  };

  for (const inv of invoices) {
    if (inv.paymentStatus === 'paid') {
      addPayment(inv.paymentMethod, inv.totalTTC);
    }
  }
  for (const sale of posSales) {
    const netSale = round2(
      Math.max(0, sale.totalTTC - (sale.creditNoteDiscount || 0) - (sale.voucherDiscount || 0))
    );
    if (netSale > 0 && sale.paymentMethod !== 'avoir' && sale.paymentMethod !== 'voucher') {
      addPayment(sale.paymentMethod, netSale, sale.paymentMethodLabel);
    }
  }
  for (const cn of creditNotes) {
    if (cn.status === 'refunded' && cn.refundMethod) {
      addPayment(cn.refundMethod, -cn.amountTTC);
    }
  }

  const paymentBreakdown = Array.from(paymentMap.entries())
    .filter(([key, val]) => ['card', 'cash', 'transfer'].includes(key) || Math.abs(val.amountTTC) > 0.001)
    .map(([key, val]) => ({
      key,
      label: val.label,
      amountTTC: round2(val.amountTTC),
    }));

  // Compte de résultat simplifié
  const produitsLines: Array<{ account: string; label: string; amountHT: number }> = [];
  if (servicesHT > 0) {
    produitsLines.push({
      account: '706000',
      label: 'Prestations de services (atelier SAV & réparations)',
      amountHT: servicesHT,
    });
  }
  if (marchandisesHT > 0) {
    produitsLines.push({
      account: '707000',
      label: 'Ventes de marchandises & accessoires boutique',
      amountHT: marchandisesHT,
    });
  }
  if (avoirsHT > 0) {
    produitsLines.push({
      account: '709000',
      label: 'Avoirs et rabais accordés sur ventes',
      amountHT: -avoirsHT,
    });
  }
  const totalProduitsHT = round2(produitsLines.reduce((s, p) => s + p.amountHT, 0));

  const chargesByAccount = new Map<string, { label: string; amountHT: number }>();
  for (const exp of expenses) {
    const prev = chargesByAccount.get(exp.chargeAccount) || {
      label: exp.chargeAccountLabel,
      amountHT: 0,
    };
    chargesByAccount.set(exp.chargeAccount, {
      label: prev.label,
      amountHT: round2(prev.amountHT + exp.amountHT),
    });
  }
  const chargesLines = Array.from(chargesByAccount.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([account, data]) => ({
      account,
      label: data.label,
      amountHT: data.amountHT,
    }));

  const totalChargesHT = round2(chargesLines.reduce((s, c) => s + c.amountHT, 0));
  const resultatHT = round2(totalProduitsHT - totalChargesHT);
  const tvaDeductible = round2(expenses.reduce((s, e) => s + e.amountTVA, 0));
  const tvaNetAPayer = round2(tvaCollectee - tvaDeductible);

  return {
    periodStart,
    periodEnd,
    invoices,
    creditNotes,
    posSales,
    zReports,
    expenses,
    caHT,
    tvaCollectee,
    totalTTCEncaisse,
    tvaByRate,
    paymentBreakdown,
    produitsLines,
    chargesLines,
    totalProduitsHT,
    totalChargesHT,
    resultatHT,
    tvaDeductible,
    tvaNetAPayer,
  };
}

// --- Download helpers ---

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const csvCell = (val: string | number | undefined) =>
  `"${String(val ?? '').replace(/"/g, '""')}"`;

export function buildSalesJournalCSV(dataset: AccountingPeriodDataset): string {
  const headers = [
    'Date',
    'Source',
    'Numéro',
    'Client / Tiers',
    'Mode de règlement',
    'Statut',
    'Taux TVA (%)',
    'Base HT (€)',
    'Montant TVA (€)',
    'Total TTC (€)',
  ];
  const rows: string[][] = [];

  for (const inv of dataset.invoices) {
    if (inv.items && inv.items.length > 0) {
      const grouped = new Map<number, { ht: number; tva: number; ttc: number }>();
      for (const it of inv.items) {
        const cur = grouped.get(it.tvaRate) || { ht: 0, tva: 0, ttc: 0 };
        grouped.set(it.tvaRate, {
          ht: round2(cur.ht + it.totalHT),
          tva: round2(cur.tva + (it.totalTTC - it.totalHT)),
          ttc: round2(cur.ttc + it.totalTTC),
        });
      }
      grouped.forEach((vals, rate) => {
        rows.push([
          inv.date.slice(0, 10),
          'Facture',
          inv.invoiceNumber,
          csvCell(inv.clientName),
          inv.paymentMethod,
          inv.paymentStatus,
          String(rate),
          vals.ht.toFixed(2),
          vals.tva.toFixed(2),
          vals.ttc.toFixed(2),
        ]);
      });
    } else {
      rows.push([
        inv.date.slice(0, 10),
        'Facture',
        inv.invoiceNumber,
        csvCell(inv.clientName),
        inv.paymentMethod,
        inv.paymentStatus,
        '20',
        inv.totalHT.toFixed(2),
        inv.totalTVA.toFixed(2),
        inv.totalTTC.toFixed(2),
      ]);
    }
  }

  for (const cn of dataset.creditNotes) {
    const ht = round2(cn.amountTTC / 1.2);
    const tva = round2(cn.amountTTC - ht);
    rows.push([
      cn.date.slice(0, 10),
      'Avoir',
      cn.creditNumber,
      csvCell(cn.clientName),
      cn.refundMethod || 'avoir',
      cn.status,
      '20',
      (-ht).toFixed(2),
      (-tva).toFixed(2),
      (-cn.amountTTC).toFixed(2),
    ]);
  }

  for (const sale of dataset.posSales) {
    const rate = sale.totalHT > 0 ? round2((sale.totalTVA / sale.totalHT) * 100) : 20;
    rows.push([
      sale.timestamp.slice(0, 10),
      'Vente comptoir',
      sale.saleNumber,
      csvCell(sale.clientName || 'Client Comptoir'),
      sale.paymentMethodLabel || sale.paymentMethod,
      'paid',
      String(rate),
      sale.totalHT.toFixed(2),
      sale.totalTVA.toFixed(2),
      sale.totalTTC.toFixed(2),
    ]);
  }

  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}

export function downloadSalesJournalCSV(dataset: AccountingPeriodDataset) {
  const csv = buildSalesJournalCSV(dataset);
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `Journal_des_ventes_${dataset.periodStart}_au_${dataset.periodEnd}.csv`
  );
}

export function buildInvoicesAndCreditNotesCSV(dataset: AccountingPeriodDataset): string {
  const headers = [
    'Date',
    'Type',
    'Numéro',
    'Client',
    'SIRET Client',
    'Dossier SAV',
    'Montant HT (€)',
    'TVA (€)',
    'Montant TTC (€)',
    'Règlement',
    'Statut',
  ];
  const rows: string[][] = [];

  for (const inv of dataset.invoices) {
    rows.push([
      inv.date.slice(0, 10),
      'Facture',
      inv.invoiceNumber,
      csvCell(inv.clientName),
      csvCell(inv.buyerSiret || ''),
      csvCell(inv.ticketCode || ''),
      inv.totalHT.toFixed(2),
      inv.totalTVA.toFixed(2),
      inv.totalTTC.toFixed(2),
      inv.paymentMethod,
      inv.paymentStatus,
    ]);
  }

  for (const cn of dataset.creditNotes) {
    const ht = round2(cn.amountTTC / 1.2);
    const tva = round2(cn.amountTTC - ht);
    rows.push([
      cn.date.slice(0, 10),
      'Avoir',
      cn.creditNumber,
      csvCell(cn.clientName),
      '',
      csvCell(cn.originalInvoiceNumber || ''),
      (-ht).toFixed(2),
      (-tva).toFixed(2),
      (-cn.amountTTC).toFixed(2),
      cn.refundMethod || 'avoir',
      cn.status,
    ]);
  }

  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}

export function downloadInvoicesAndCreditNotesCSV(dataset: AccountingPeriodDataset) {
  const csv = buildInvoicesAndCreditNotesCSV(dataset);
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `Factures_et_avoirs_${dataset.periodStart}_au_${dataset.periodEnd}.csv`
  );
}

/**
 * Génère un fichier FEC conforme aux 18 colonnes DGFiP (Art. A47 A-1 du LPF).
 */
export function buildDGFiPFEC(dataset: AccountingPeriodDataset): string {
  const headers = [
    'JournalCode',
    'JournalLib',
    'EcritureNum',
    'EcritureDate',
    'CompteNum',
    'CompteLib',
    'CompAuxNum',
    'CompAuxLib',
    'PieceRef',
    'PieceDate',
    'EcritureLib',
    'Debit',
    'Credit',
    'EcritureLet',
    'DateLet',
    'ValidDate',
    'Montantdevise',
    'Idevise',
  ];

  const rows: string[] = [];
  let ecritureNum = 1;
  const fecDate = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
  const fmtAmt = (n: number) => Math.abs(round2(n)).toFixed(2).replace('.', ',');
  const cleanText = (s: string) => s.replace(/[\t|\r\n]+/g, ' ').trim();

  const pushLine = (cols: {
    jCode: string;
    jLib: string;
    num: number;
    date: string;
    compte: string;
    compteLib: string;
    auxNum?: string;
    auxLib?: string;
    ref: string;
    lib: string;
    debit: number;
    credit: number;
    lettrage?: string;
  }) => {
    const d = fecDate(cols.date);
    rows.push(
      [
        cols.jCode,
        cols.jLib,
        String(cols.num).padStart(6, '0'),
        d,
        cols.compte,
        cleanText(cols.compteLib),
        cleanText(cols.auxNum || ''),
        cleanText(cols.auxLib || ''),
        cleanText(cols.ref),
        d,
        cleanText(cols.lib),
        cols.debit > 0 ? fmtAmt(cols.debit) : '0,00',
        cols.credit > 0 ? fmtAmt(cols.credit) : '0,00',
        cols.lettrage || '',
        cols.lettrage ? d : '',
        d,
        '',
        '',
      ].join('\t')
    );
  };

  // 1. Factures (Journal VE + Règlement BQ/CA si payée)
  for (const inv of dataset.invoices) {
    const num = ecritureNum++;
    const auxNum = inv.clientId ? `C${inv.clientId.slice(-6).toUpperCase()}` : '411DIVERS';
    const letCode = inv.paymentStatus === 'paid' ? `L${num}` : '';

    pushLine({
      jCode: 'VE',
      jLib: 'Journal des Ventes',
      num,
      date: inv.date,
      compte: '411000',
      compteLib: 'Clients',
      auxNum,
      auxLib: inv.clientName,
      ref: inv.invoiceNumber,
      lib: `Facture ${inv.invoiceNumber} - ${inv.clientName}`,
      debit: inv.totalTTC,
      credit: 0,
      lettrage: letCode,
    });

    const prodAccount = inv.operationCategory === 'goods' ? '707000' : '706000';
    const prodLib = inv.operationCategory === 'goods' ? 'Ventes de marchandises' : 'Prestations de services';
    pushLine({
      jCode: 'VE',
      jLib: 'Journal des Ventes',
      num,
      date: inv.date,
      compte: prodAccount,
      compteLib: prodLib,
      ref: inv.invoiceNumber,
      lib: `Facture ${inv.invoiceNumber} HT`,
      debit: 0,
      credit: inv.totalHT,
    });

    if (inv.totalTVA > 0) {
      pushLine({
        jCode: 'VE',
        jLib: 'Journal des Ventes',
        num,
        date: inv.date,
        compte: '445710',
        compteLib: 'TVA collectée',
        ref: inv.invoiceNumber,
        lib: `TVA collectée ${inv.invoiceNumber}`,
        debit: 0,
        credit: inv.totalTVA,
      });
    }

    if (inv.paymentStatus === 'paid' && inv.totalTTC > 0) {
      const regNum = ecritureNum++;
      const isCash = inv.paymentMethod === 'cash';
      pushLine({
        jCode: isCash ? 'CA' : 'BQ',
        jLib: isCash ? 'Journal de Caisse' : 'Journal de Banque',
        num: regNum,
        date: inv.paidAt || inv.date,
        compte: isCash ? '530000' : '512000',
        compteLib: isCash ? 'Caisse' : 'Banque',
        ref: inv.invoiceNumber,
        lib: `Règlement ${inv.invoiceNumber} (${inv.paymentMethod})`,
        debit: inv.totalTTC,
        credit: 0,
      });
      pushLine({
        jCode: isCash ? 'CA' : 'BQ',
        jLib: isCash ? 'Journal de Caisse' : 'Journal de Banque',
        num: regNum,
        date: inv.paidAt || inv.date,
        compte: '411000',
        compteLib: 'Clients',
        auxNum,
        auxLib: inv.clientName,
        ref: inv.invoiceNumber,
        lib: `Solde client ${inv.invoiceNumber}`,
        debit: 0,
        credit: inv.totalTTC,
        lettrage: letCode,
      });
    }
  }

  // 2. Avoirs clients (Journal VE contre-passation)
  for (const cn of dataset.creditNotes) {
    const num = ecritureNum++;
    const ht = round2(cn.amountTTC / 1.2);
    const tva = round2(cn.amountTTC - ht);
    pushLine({
      jCode: 'VE',
      jLib: 'Journal des Ventes',
      num,
      date: cn.date,
      compte: '709000',
      compteLib: 'Rabais, remises et ristournes accordés',
      ref: cn.creditNumber,
      lib: `Avoir ${cn.creditNumber} - ${cn.clientName}`,
      debit: ht,
      credit: 0,
    });
    if (tva > 0) {
      pushLine({
        jCode: 'VE',
        jLib: 'Journal des Ventes',
        num,
        date: cn.date,
        compte: '445710',
        compteLib: 'TVA collectée',
        ref: cn.creditNumber,
        lib: `TVA sur avoir ${cn.creditNumber}`,
        debit: tva,
        credit: 0,
      });
    }
    pushLine({
      jCode: 'VE',
      jLib: 'Journal des Ventes',
      num,
      date: cn.date,
      compte: cn.status === 'refunded' ? (cn.refundMethod === 'cash' ? '530000' : '512000') : '411000',
      compteLib: cn.status === 'refunded' ? (cn.refundMethod === 'cash' ? 'Caisse' : 'Banque') : 'Clients',
      auxNum: cn.status === 'refunded' ? '' : '411DIVERS',
      auxLib: cn.status === 'refunded' ? '' : cn.clientName,
      ref: cn.creditNumber,
      lib: `Avoir client ${cn.creditNumber}`,
      debit: 0,
      credit: cn.amountTTC,
    });
  }

  // 3. Ventes comptoir POS (Journal CA)
  for (const sale of dataset.posSales) {
    const num = ecritureNum++;
    const isCash = sale.paymentMethod === 'cash';
    pushLine({
      jCode: 'CA',
      jLib: 'Journal de Caisse Comptoir',
      num,
      date: sale.timestamp,
      compte: isCash ? '530000' : '512000',
      compteLib: isCash ? 'Caisse' : 'Banque TPE / Encaissement',
      ref: sale.saleNumber,
      lib: `Ticket comptoir ${sale.saleNumber} (${sale.paymentMethodLabel || sale.paymentMethod})`,
      debit: sale.totalTTC,
      credit: 0,
    });
    pushLine({
      jCode: 'CA',
      jLib: 'Journal de Caisse Comptoir',
      num,
      date: sale.timestamp,
      compte: '707000',
      compteLib: 'Ventes de marchandises comptoir',
      ref: sale.saleNumber,
      lib: `Vente comptoir ${sale.saleNumber} HT`,
      debit: 0,
      credit: sale.totalHT,
    });
    if (sale.totalTVA > 0) {
      pushLine({
        jCode: 'CA',
        jLib: 'Journal de Caisse Comptoir',
        num,
        date: sale.timestamp,
        compte: '445710',
        compteLib: 'TVA collectée',
        ref: sale.saleNumber,
        lib: `TVA vente comptoir ${sale.saleNumber}`,
        debit: 0,
        credit: sale.totalTVA,
      });
    }
  }

  // 4. Charges et achats saisis (Journal AC + règlement BQ/CA)
  for (const exp of dataset.expenses) {
    const num = ecritureNum++;
    const ref = exp.supplierInvoiceNumber || `ACH-${exp.id.slice(-6).toUpperCase()}`;
    const letCode = `A${num}`;

    pushLine({
      jCode: 'AC',
      jLib: 'Journal des Achats',
      num,
      date: exp.date,
      compte: exp.chargeAccount,
      compteLib: exp.chargeAccountLabel,
      ref,
      lib: exp.label,
      debit: exp.amountHT,
      credit: 0,
    });

    if (exp.amountTVA > 0) {
      pushLine({
        jCode: 'AC',
        jLib: 'Journal des Achats',
        num,
        date: exp.date,
        compte: '445660',
        compteLib: 'TVA déductible sur autres biens et services',
        ref,
        lib: `TVA déductible ${exp.label}`,
        debit: exp.amountTVA,
        credit: 0,
      });
    }

    pushLine({
      jCode: 'AC',
      jLib: 'Journal des Achats',
      num,
      date: exp.date,
      compte: '401000',
      compteLib: 'Fournisseurs',
      auxNum: '401DIV',
      auxLib: exp.label,
      ref,
      lib: `Fournisseur ${exp.label}`,
      debit: 0,
      credit: exp.amountTTC,
      lettrage: letCode,
    });

    // Règlement fournisseur
    const regNum = ecritureNum++;
    const isCash = exp.paymentMethod === 'Espèces';
    pushLine({
      jCode: isCash ? 'CA' : 'BQ',
      jLib: isCash ? 'Journal de Caisse' : 'Journal de Banque',
      num: regNum,
      date: exp.date,
      compte: '401000',
      compteLib: 'Fournisseurs',
      auxNum: '401DIV',
      auxLib: exp.label,
      ref,
      lib: `Paiement ${exp.label} (${exp.paymentMethod})`,
      debit: exp.amountTTC,
      credit: 0,
      lettrage: letCode,
    });
    pushLine({
      jCode: isCash ? 'CA' : 'BQ',
      jLib: isCash ? 'Journal de Caisse' : 'Journal de Banque',
      num: regNum,
      date: exp.date,
      compte: isCash ? '530000' : '512000',
      compteLib: isCash ? 'Caisse' : 'Banque',
      ref,
      lib: `Règlement fournisseur (${exp.paymentMethod})`,
      debit: 0,
      credit: exp.amountTTC,
    });
  }

  return [headers.join('\t'), ...rows].join('\r\n');
}

export function downloadDGFiPFEC(dataset: AccountingPeriodDataset, shopInfo: ShopInfo) {
  const siren = (shopInfo.siret || '000000000').replace(/\s+/g, '').slice(0, 9) || '000000000';
  const closingYmd = dataset.periodEnd.replace(/-/g, '');
  const content = buildDGFiPFEC(dataset);
  triggerBlobDownload(
    new Blob([content], { type: 'text/plain;charset=utf-8;' }),
    `${siren}FEC${closingYmd}.txt`
  );
}

// --- Pure TypeScript ZIP Archive Builder (CRC32 + Store Method 0) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipBlob(entries: Array<{ name: string; content: string | Uint8Array }>): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, eocd];
  const totalBytes = allParts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(new ArrayBuffer(totalBytes));
  let pos = 0;
  for (const part of allParts) {
    out.set(part, pos);
    pos += part.length;
  }
  return new Blob([out.buffer], { type: 'application/zip' });
}

const escHtml = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

function buildPrintableInvoiceHTML(inv: Invoice, shopInfo: ShopInfo): string {
  const esc = escHtml;
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Facture ${esc(inv.invoiceNumber)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 32px; font-size: 12px; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 20px; }
  .title { font-size: 20px; font-weight: bold; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 8px; text-align: left; }
  th { background: #f8fafc; font-size: 11px; text-transform: uppercase; }
  .num { text-align: right; font-family: monospace; }
  .totals { margin-top: 20px; margin-left: auto; width: 260px; }
  .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
  .totals .grand { font-weight: bold; font-size: 14px; border-top: 2px solid #0f172a; padding-top: 8px; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div class="title">${esc(shopInfo.name)}</div>
      <div>${esc(shopInfo.address)} · ${esc(shopInfo.postalCode)} ${esc(shopInfo.city)}</div>
      <div>SIRET : ${esc(shopInfo.siret)} ${shopInfo.tvaIntracom ? `· TVA : ${esc(shopInfo.tvaIntracom)}` : ''}</div>
    </div>
    <div style="text-align:right">
      <div class="title">FACTURE ${esc(inv.invoiceNumber)}</div>
      <div>Date : ${esc(inv.date.slice(0, 10))}</div>
      <div>Règlement : ${esc(inv.paymentMethod)} (${esc(inv.paymentStatus)})</div>
    </div>
  </div>
  <div><strong>Client :</strong> ${esc(inv.clientName)} ${inv.buyerSiret ? `(SIRET : ${esc(inv.buyerSiret)})` : ''}</div>
  ${inv.clientAddress ? `<div>${esc(inv.clientAddress)}</div>` : ''}
  <table>
    <thead><tr><th>Désignation</th><th class="num">Qté</th><th class="num">PU HT</th><th class="num">TVA</th><th class="num">Total TTC</th></tr></thead>
    <tbody>
      ${inv.items
        .map(
          (it) =>
            `<tr><td>${esc(it.description)}</td><td class="num">${it.quantity}</td><td class="num">${it.unitPriceHT.toFixed(2)} €</td><td class="num">${it.tvaRate}%</td><td class="num">${it.totalTTC.toFixed(2)} €</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="totals">
    <div><span>Total HT</span><span>${inv.totalHT.toFixed(2)} €</span></div>
    <div><span>Total TVA</span><span>${inv.totalTVA.toFixed(2)} €</span></div>
    <div class="grand"><span>Total TTC</span><span>${inv.totalTTC.toFixed(2)} €</span></div>
  </div>
</body>
</html>`;
}

export function downloadAccountantZipBundle(
  dataset: AccountingPeriodDataset,
  stockSnapshot: StockValuationSnapshot,
  integrityReport: AccountingIntegrityReport,
  shopInfo: ShopInfo
) {
  const entries: Array<{ name: string; content: string | Uint8Array }> = [];

  // 1. Index Expert-Comptable
  const indexLines = [
    `DOSSIER COMPTABLE DE TRANSMISSION EXPERT-COMPTABLE`,
    `==================================================`,
    `Entreprise : ${shopInfo.name}`,
    `SIRET      : ${shopInfo.siret || 'Non renseigné'}`,
    `TVA Intra  : ${shopInfo.tvaIntracom || 'Non renseigné'}`,
    `Période    : du ${dataset.periodStart} au ${dataset.periodEnd}`,
    `Généré le  : ${new Date().toLocaleString('fr-FR')}`,
    ``,
    `SYNTHÈSE CHIFFRES CLÉS`,
    `----------------------`,
    `Chiffre d'affaires HT (avoirs déduits) : ${dataset.caHT.toFixed(2)} €`,
    `TVA collectée                          : ${dataset.tvaCollectee.toFixed(2)} €`,
    `Total TTC encaissé                     : ${dataset.totalTTCEncaisse.toFixed(2)} €`,
    `Charges saisies HT                     : ${dataset.totalChargesHT.toFixed(2)} €`,
    `TVA déductible sur achats              : ${dataset.tvaDeductible.toFixed(2)} €`,
    `TVA nette à payer (estimation CA3)     : ${dataset.tvaNetAPayer.toFixed(2)} €`,
    `Résultat d'exploitation estimé HT      : ${dataset.resultatHT.toFixed(2)} €`,
    `Valeur stock au ${stockSnapshot.date}  : ${stockSnapshot.totalValueHT.toFixed(2)} € (${stockSnapshot.totalUnits} unités)`,
    ``,
    `CONTRÔLE D'INTÉGRITÉ (NF525 & NUMÉROTATION)`,
    `-------------------------------------------`,
    ...integrityReport.checks.map((c) => `[${c.status.toUpperCase()}] ${c.label} : ${c.details}`),
    ``,
    `CONTENU DE L'ARCHIVE`,
    `--------------------`,
    `- 01_FEC_Ecritures_Comptables.txt (Format DGFiP 18 colonnes)`,
    `- 02_Journal_des_Ventes.csv`,
    `- 03_Factures_et_Avoirs.csv`,
    `- 04_Journal_de_Caisse_par_Jour.csv`,
    `- 05_Clotures_Z_NF525.csv & 05_Clotures_Z_Detail.json`,
    `- 06_Charges_et_Achats.csv`,
    `- 07_Declaration_TVA_CA3_Preparation.csv`,
    `- 08_Inventaire_Stock_${stockSnapshot.date}.csv`,
    `- Factures_HTML/ (Documents factures prêts pour impression PDF)`,
    `- FacturX_XML_Pros/ (Fichiers XML Factur-X EN16931 des factures clients pros)`,
  ];
  entries.push({ name: '00_INDEX_EXPERT_COMPTABLE.txt', content: indexLines.join('\r\n') });

  // 2. FEC
  entries.push({ name: '01_FEC_Ecritures_Comptables.txt', content: buildDGFiPFEC(dataset) });

  // 3. CSV Ventes & Factures
  entries.push({ name: '02_Journal_des_Ventes.csv', content: buildSalesJournalCSV(dataset) });
  entries.push({ name: '03_Factures_et_Avoirs.csv', content: buildInvoicesAndCreditNotesCSV(dataset) });

  // 4. Journal de caisse par jour
  const posByDay = new Map<string, { count: number; ht: number; tva: number; ttc: number; cash: number; card: number }>();
  for (const s of dataset.posSales) {
    const day = s.timestamp.slice(0, 10);
    const cur = posByDay.get(day) || { count: 0, ht: 0, tva: 0, ttc: 0, cash: 0, card: 0 };
    posByDay.set(day, {
      count: cur.count + 1,
      ht: round2(cur.ht + s.totalHT),
      tva: round2(cur.tva + s.totalTVA),
      ttc: round2(cur.ttc + s.totalTTC),
      cash: round2(cur.cash + (s.paymentMethod === 'cash' ? s.totalTTC : 0)),
      card: round2(cur.card + (s.paymentMethod === 'card' ? s.totalTTC : 0)),
    });
  }
  const caisseJourCsv =
    '\uFEFF' +
    [
      'Date;Nb Tickets;Total HT (€);TVA (€);Total TTC (€);Espèces (€);Carte bancaire (€)',
      ...Array.from(posByDay.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(
          ([day, d]) =>
            `${day};${d.count};${d.ht.toFixed(2)};${d.tva.toFixed(2)};${d.ttc.toFixed(2)};${d.cash.toFixed(2)};${d.card.toFixed(2)}`
        ),
    ].join('\r\n');
  entries.push({ name: '04_Journal_de_Caisse_par_Jour.csv', content: caisseJourCsv });

  // 5. Clôtures Z
  const zCsv =
    '\uFEFF' +
    [
      'ID;Date;Statut;Nb Ventes;Total HT (€);TVA (€);Total TTC (€);Fond Ouverture (€);Attendu Caisse (€);Compté Réel (€);Écart (€)',
      ...dataset.zReports.map(
        (z) =>
          `${z.id};${z.date};${z.status};${z.salesCount};${z.totalHT.toFixed(2)};${z.totalTVA.toFixed(2)};${z.totalTTC.toFixed(2)};${z.cashOpeningDrawer.toFixed(2)};${z.cashClosingExpected.toFixed(2)};${z.cashClosingActual.toFixed(2)};${z.discrepancy.toFixed(2)}`
      ),
    ].join('\r\n');
  entries.push({ name: '05_Clotures_Z_NF525.csv', content: zCsv });
  entries.push({ name: '05_Clotures_Z_Detail.json', content: JSON.stringify(dataset.zReports, null, 2) });

  // 6. Charges & Achats
  const expCsv =
    '\uFEFF' +
    [
      'Date;Libellé;N° Facture Fournisseur;Compte PCG;Intitulé Compte;Montant HT (€);Taux TVA;TVA Déductible (€);Total TTC (€);Mode Règlement',
      ...dataset.expenses.map((e) =>
        [
          e.date,
          csvCell(e.label),
          csvCell(e.supplierInvoiceNumber || ''),
          e.chargeAccount,
          csvCell(e.chargeAccountLabel),
          e.amountHT.toFixed(2),
          `${e.tvaRate}%`,
          e.amountTVA.toFixed(2),
          e.amountTTC.toFixed(2),
          e.paymentMethod,
        ].join(';')
      ),
    ].join('\r\n');
  entries.push({ name: '06_Charges_et_Achats.csv', content: expCsv });

  // 7. Préparation CA3
  const ca3Csv =
    '\uFEFF' +
    [
      'Rubrique TVA CA3;Base HT (€);Taux;Montant TVA (€)',
      ...dataset.tvaByRate.map(
        (r) => `TVA collectée ${r.rate}%;${r.baseHT.toFixed(2)};${r.rate}%;${r.amountTVA.toFixed(2)}`
      ),
      `Total TVA collectée;;${dataset.tvaCollectee.toFixed(2)}`,
      `TVA déductible sur biens et services (${dataset.expenses.length} dépenses);;${dataset.tvaDeductible.toFixed(2)}`,
      `Solde TVA nette à payer (ou crédit si négatif);;${dataset.tvaNetAPayer.toFixed(2)}`,
    ].join('\r\n');
  entries.push({ name: '07_Declaration_TVA_CA3_Preparation.csv', content: ca3Csv });

  // 8. Inventaire stock
  entries.push({
    name: `08_Inventaire_Stock_${stockSnapshot.date}.csv`,
    content: buildStockInventoryCSV(stockSnapshot),
  });

  // 9. Factures HTML + XML clients pros
  for (const inv of dataset.invoices) {
    entries.push({
      name: `Factures_HTML/${inv.invoiceNumber}.html`,
      content: buildPrintableInvoiceHTML(inv, shopInfo),
    });
    if (inv.buyerSiret || inv.buyerTvaIntracom) {
      entries.push({
        name: `FacturX_XML_Pros/${inv.invoiceNumber}_FacturX.xml`,
        content: api.generateFacturXXml(inv),
      });
    }
  }

  const zipBlob = createZipBlob(entries);
  triggerBlobDownload(
    zipBlob,
    `Dossier_Comptable_${dataset.periodStart}_au_${dataset.periodEnd}.zip`
  );
}

export function buildStockInventoryCSV(snapshot: StockValuationSnapshot): string {
  const headers = ['Référence SKU', 'Désignation', 'Stock', 'Catégorie', 'Quantité', 'PA Unitaire HT (€)', 'Valeur Totale HT (€)'];
  const rows = snapshot.items
    .filter((i) => i.quantity > 0)
    .map((i) => [
      csvCell(i.sku),
      csvCell(i.name),
      i.stockType === 'atelier' ? 'Atelier' : 'Boutique',
      csvCell(i.category),
      String(i.quantity),
      i.buyPriceHT.toFixed(2),
      i.totalValueHT.toFixed(2),
    ]);
  return '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}

export function downloadStockInventoryCSV(snapshot: StockValuationSnapshot) {
  triggerBlobDownload(
    new Blob([buildStockInventoryCSV(snapshot)], { type: 'text/csv;charset=utf-8;' }),
    `Inventaire_Stock_${snapshot.date}.csv`
  );
}

// --- Impression A4 sans window.open (via iframe caché) ---

export function printHtmlDocument(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe);
    }, 1000);
  }, 250);
}

export function printStockInventoryPDF(snapshot: StockValuationSnapshot, shopInfo: ShopInfo) {
  const rowsHtml = snapshot.items
    .filter((i) => i.quantity > 0)
    .map(
      (i) => `<tr>
        <td>${escHtml(i.sku)}</td>
        <td>${escHtml(i.name)}</td>
        <td>${i.stockType === 'atelier' ? 'Atelier' : 'Boutique'}</td>
        <td class="num">${i.quantity}</td>
        <td class="num">${i.buyPriceHT.toFixed(2)} €</td>
        <td class="num"><strong>${i.totalValueHT.toFixed(2)} €</strong></td>
      </tr>`
    )
    .join('');

  printHtmlDocument(`<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><title>Inventaire Stock au ${escHtml(snapshot.date)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px; }
  .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; }
  .card .lbl { font-size: 10px; color: #64748b; text-transform: uppercase; }
  .card .val { font-size: 18px; font-weight: bold; margin-top: 4px; font-family: monospace; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 7px; text-align: left; }
  th { background: #f8fafc; font-size: 11px; }
  .num { text-align: right; font-family: monospace; }
</style></head>
<body>
  <div class="header">
    <div><strong>${escHtml(shopInfo.name)}</strong><br/>SIRET : ${escHtml(shopInfo.siret || '-')}</div>
    <div style="text-align:right"><strong>INVENTAIRE VALORISÉ DU STOCK</strong><br/>Arrêté au ${escHtml(snapshot.date)}</div>
  </div>
  <div class="cards">
    <div class="card"><div class="lbl">Valeur du stock (achat HT)</div><div class="val">${snapshot.totalValueHT.toFixed(2)} €</div></div>
    <div class="card"><div class="lbl">Références en stock</div><div class="val">${snapshot.referenceCount}</div></div>
    <div class="card"><div class="lbl">Unités totales</div><div class="val">${snapshot.totalUnits}</div></div>
  </div>
  <table>
    <thead><tr><th>SKU</th><th>Article</th><th>Emplacement</th><th class="num">Qté</th><th class="num">PA HT</th><th class="num">Valeur HT</th></tr></thead>
    <tbody>${rowsHtml || '<tr><td colspan="6" style="text-align:center;color:#64748b">Aucun article en stock à cette date.</td></tr>'}</tbody>
  </table>
</body></html>`);
}

export function printIncomeStatementA4(
  dataset: AccountingPeriodDataset,
  stockSnapshot: StockValuationSnapshot,
  shopInfo: ShopInfo
) {
  const prodRows =
    dataset.produitsLines.length > 0
      ? dataset.produitsLines
          .map((p) => `<tr><td>${escHtml(p.account)} · ${escHtml(p.label)}</td><td class="num">${p.amountHT.toFixed(2)} €</td></tr>`)
          .join('')
      : `<tr><td style="color:#94a3b8;font-style:italic">Aucune opération.</td><td class="num">0.00 €</td></tr>`;

  const chargeRows =
    dataset.chargesLines.length > 0
      ? dataset.chargesLines
          .map((c) => `<tr><td>${escHtml(c.account)} · ${escHtml(c.label)}</td><td class="num">${c.amountHT.toFixed(2)} €</td></tr>`)
          .join('')
      : `<tr><td style="color:#94a3b8;font-style:italic">Aucune opération.</td><td class="num">0.00 €</td></tr>`;

  printHtmlDocument(`<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"><title>Synthèse Comptable A4</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 20px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; margin-top: 20px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  td { padding: 6px 4px; border-bottom: 1px solid #f1f5f9; }
  .total-row td { font-weight: bold; border-top: 1px solid #cbd5e1; border-bottom: none; padding-top: 8px; }
  .num { text-align: right; font-family: monospace; }
  .res { display: flex; justify-content: space-between; font-size: 15px; font-weight: bold; border-top: 2px solid #0f172a; padding-top: 10px; margin-top: 14px; }
  .tva-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 16px; }
  .tva-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; }
  .tva-box .lbl { font-size: 10px; color: #64748b; }
  .tva-box .val { font-size: 15px; font-weight: bold; font-family: monospace; margin-top: 4px; }
  .note { margin-top: 16px; font-size: 10px; color: #64748b; }
</style></head>
<body>
  <div class="header">
    <div><strong>${escHtml(shopInfo.name)}</strong><br/>${escHtml(shopInfo.address)} · ${escHtml(shopInfo.postalCode)} ${escHtml(shopInfo.city)}<br/>SIRET : ${escHtml(shopInfo.siret || '-')}</div>
    <div style="text-align:right"><strong>COMPTE DE RÉSULTAT SIMPLIFIÉ</strong><br/>Période : ${escHtml(dataset.periodStart)} au ${escHtml(dataset.periodEnd)}<br/>Stock arrêté au ${escHtml(stockSnapshot.date)} : ${stockSnapshot.totalValueHT.toFixed(2)} € HT</div>
  </div>

  <h2>PRODUITS (CHIFFRE D'AFFAIRES HT, AVOIRS DÉDUITS)</h2>
  <table><tbody>${prodRows}<tr class="total-row"><td>Total</td><td class="num">${dataset.totalProduitsHT.toFixed(2)} €</td></tr></tbody></table>

  <h2>CHARGES (DÉPENSES SAISIES, HT)</h2>
  <table><tbody>${chargeRows}<tr class="total-row"><td>Total</td><td class="num">${dataset.totalChargesHT.toFixed(2)} €</td></tr></tbody></table>

  <div class="res"><span>Résultat de la période</span><span style="font-family:monospace;color:${dataset.resultatHT >= 0 ? '#047857' : '#be123c'}">${dataset.resultatHT.toFixed(2)} €</span></div>

  <div class="tva-grid">
    <div class="tva-box"><div class="lbl">TVA collectée</div><div class="val">${dataset.tvaCollectee.toFixed(2)} €</div></div>
    <div class="tva-box"><div class="lbl">TVA déductible</div><div class="val">${dataset.tvaDeductible.toFixed(2)} €</div></div>
    <div class="tva-box"><div class="lbl">TVA à payer (estimation)</div><div class="val">${dataset.tvaNetAPayer.toFixed(2)} €</div></div>
  </div>
  <p class="note">Document préparatoire pour validation par l'expert-comptable. Basé uniquement sur les factures, avoirs, ventes comptoir et charges saisies : ni salaires, ni amortissements, ni variation de stock.</p>
</body></html>`);
}
