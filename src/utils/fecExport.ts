/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CreditNote, Invoice, POSSale, SAVTicket } from '@/src/types';

export type FecDecimalSeparator = ',' | '.';

export interface FecExportInput {
  tickets: SAVTicket[];
  invoices: Invoice[];
  creditNotes: CreditNote[];
  posSales: POSSale[];
  decimalSeparator: FecDecimalSeparator;
  siret?: string;
  year: number;
  periodLabel: string;
}

export interface FecExportResult {
  content: string;
  filename: string;
  totalLines: number;
  ecrituresCount: number;
  countsBySource: {
    invoices: number;
    tickets: number;
    creditNotes: number;
    posSales: number;
  };
  totalDebit: number;
  totalCredit: number;
  difference: number;
  isBalanced: boolean;
  unbalancedEcritures: string[];
  decimalSeparator: FecDecimalSeparator;
}

const FEC_HEADERS = [
  'JournalCode',
  'JournalLib',
  'EcritureNum',
  'EcritureDate',
  'CompteNum',
  'CompteLib',
  'CompteAuxNum',
  'CompteAuxLib',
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

function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100);
}

function centsToDecimal(cents: number, separator: FecDecimalSeparator): string {
  const safe = Math.abs(Math.round(cents));
  const fixed = (safe / 100).toFixed(2);
  return separator === ',' ? fixed.replace('.', ',') : fixed;
}

function cleanText(value: string | undefined | null): string {
  return String(value || '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function toFecDate(dateIso: string | undefined | null): string {
  if (!dateIso) return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const d = new Date(dateIso);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10).replace(/-/g, '');
  }
  const matched = String(dateIso).slice(0, 10).replace(/-/g, '');
  return /^\d{8}$/.test(matched) ? matched : new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

function getVatAccount(rate: number): { num: string; lib: string } {
  const rounded = Number(rate.toFixed(1));
  if (rounded === 10) return { num: '445720', lib: 'TVA collectée 10%' };
  if (rounded === 5.5) return { num: '445730', lib: 'TVA collectée 5,5%' };
  if (rounded === 0) return { num: '445700', lib: 'TVA non applicable / exonérée' };
  return { num: '445710', lib: `TVA collectée ${rounded}%` };
}

function getPosDebitAccount(method: POSSale['paymentMethod']): { num: string; lib: string } {
  switch (method) {
    case 'cash':
      return { num: '530000', lib: 'Caisse Boutique Espèces' };
    case 'cheque':
      return { num: '511200', lib: 'Chèques à encaisser' };
    case 'avoir':
    case 'voucher':
      return { num: '419800', lib: 'Avoirs et bons clients imputés' };
    case 'card':
    case 'transfer':
    case 'finance':
    case 'other':
    default:
      return { num: '512000', lib: 'Banque / Encaissements CB & Virement' };
  }
}

interface InternalLine {
  journalCode: string;
  journalLib: string;
  ecritureNum: string;
  date: string;
  compteNum: string;
  compteLib: string;
  compteAuxNum: string;
  compteAuxLib: string;
  pieceRef: string;
  ecritureLib: string;
  debitCents: number;
  creditCents: number;
  ecritureLet: string;
  dateLet: string;
}

/**
 * Builds a complete, balanced 18-column DGFiP FEC (Art. A.47 A-1 du LPF) covering:
 * - Invoices (direct, ticket-linked, POS-linked; non-cancelled)
 * - Uninvoiced SAV tickets (prevents double-counting when a ticket already has an invoice)
 * - Credit notes (avoirs)
 * - Uninvoiced POS cash register sales (deduplicated)
 */
export function generateFecExport(input: FecExportInput): FecExportResult {
  const { tickets, invoices, creditNotes, posSales, decimalSeparator, siret, year, periodLabel } =
    input;

  const lines: InternalLine[] = [];
  let ecritureSeq = 1;
  const countsBySource = {
    invoices: 0,
    tickets: 0,
    creditNotes: 0,
    posSales: 0,
  };

  const invoicedTicketIds = new Set<string>();
  const invoicedPosSaleIds = new Set<string>();

  const pushBalancedEntry = (entryLines: InternalLine[]) => {
    const nonZero = entryLines.filter((l) => l.debitCents !== 0 || l.creditCents !== 0);
    if (nonZero.length === 0) return false;
    lines.push(...nonZero);
    return true;
  };

  const addSignedLine = (
    target: InternalLine[],
    base: Omit<InternalLine, 'debitCents' | 'creditCents'>,
    amountCents: number,
    side: 'debit' | 'credit'
  ) => {
    if (amountCents === 0) return;
    if (amountCents > 0) {
      target.push({
        ...base,
        debitCents: side === 'debit' ? amountCents : 0,
        creditCents: side === 'credit' ? amountCents : 0,
      });
    } else {
      // DGFiP FEC expects unsigned amounts on the opposite column instead of negative values
      const absCents = Math.abs(amountCents);
      target.push({
        ...base,
        debitCents: side === 'credit' ? absCents : 0,
        creditCents: side === 'debit' ? absCents : 0,
      });
    }
  };

  // A. Factures émises (factures directes, factures SAV et factures issues de ventes caisse)
  const activeInvoices = invoices
    .filter((inv) => inv && inv.paymentStatus !== 'cancelled')
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  for (const inv of activeInvoices) {
    if (inv.ticketId) invoicedTicketIds.add(inv.ticketId);
    if (inv.posSaleId) invoicedPosSaleIds.add(inv.posSaleId);

    const ttcCents = roundCents(inv.totalTTC || 0);
    if (ttcCents === 0) continue;

    const ecritureNum = `VE-${String(ecritureSeq).padStart(6, '0')}`;
    const dateStr = toFecDate(inv.date);
    const pieceRef = cleanText(inv.invoiceNumber || inv.id);
    const clientName = cleanText(inv.clientName || 'Client');
    const auxNum = cleanText(inv.clientId || '411CLI');
    const letCode = inv.paymentStatus === 'paid' ? `L${String(ecritureSeq).padStart(5, '0')}` : '';
    const dateLet = inv.paymentStatus === 'paid' ? toFecDate(inv.paidAt || inv.date) : '';

    // Group HT/TVA by rate so multi-rate invoices stay exact
    const byRate = new Map<number, { htCents: number; tvaCents: number }>();
    if (Array.isArray(inv.items) && inv.items.length > 0) {
      for (const it of inv.items) {
        const rate = Number(it.tvaRate ?? 20);
        const lineHtCents = roundCents(it.totalHT ?? it.quantity * it.unitPriceHT);
        const lineTtcCents = roundCents(
          it.totalTTC ?? (lineHtCents / 100) * (1 + rate / 100)
        );
        const cur = byRate.get(rate) || { htCents: 0, tvaCents: 0 };
        cur.htCents += lineHtCents;
        cur.tvaCents += lineTtcCents - lineHtCents;
        byRate.set(rate, cur);
      }
    } else {
      const htCents = roundCents(inv.totalHT || 0);
      byRate.set(20, { htCents, tvaCents: ttcCents - htCents });
    }

    // Reconcile any rounding delta against the largest HT bucket so Debit === Credit strictly
    let sumCreditCents = 0;
    for (const v of byRate.values()) sumCreditCents += v.htCents + v.tvaCents;
    const delta = ttcCents - sumCreditCents;
    if (delta !== 0 && byRate.size > 0) {
      const firstKey = Array.from(byRate.keys())[0];
      const bucket = byRate.get(firstKey)!;
      bucket.htCents += delta;
    }

    const entry: InternalLine[] = [];
    const base = {
      journalCode: 'VE',
      journalLib: 'Journal des Ventes',
      ecritureNum,
      date: dateStr,
      compteAuxNum: '',
      compteAuxLib: '',
      pieceRef,
      ecritureLib: cleanText(`Facture ${pieceRef} - ${clientName}`),
      ecritureLet: '',
      dateLet: '',
    };

    const revenueAccount =
      inv.operationCategory === 'goods'
        ? { num: '707000', lib: 'Ventes de marchandises' }
        : inv.operationCategory === 'mixed'
        ? { num: '706100', lib: 'Ventes mixtes pièces et prestations' }
        : { num: '706000', lib: 'Prestations de services' };

    addSignedLine(
      entry,
      {
        ...base,
        compteNum: '411000',
        compteLib: 'Clients',
        compteAuxNum: auxNum,
        compteAuxLib: clientName,
        ecritureLet: letCode,
        dateLet,
      },
      ttcCents,
      'debit'
    );

    for (const [rate, sums] of byRate.entries()) {
      addSignedLine(
        entry,
        {
          ...base,
          compteNum: revenueAccount.num,
          compteLib: revenueAccount.lib,
          ecritureLib: cleanText(`${revenueAccount.lib} - ${pieceRef}`),
        },
        sums.htCents,
        'credit'
      );
      if (sums.tvaCents !== 0) {
        const vatAcc = getVatAccount(rate);
        addSignedLine(
          entry,
          {
            ...base,
            compteNum: vatAcc.num,
            compteLib: vatAcc.lib,
            ecritureLib: cleanText(`${vatAcc.lib} - ${pieceRef}`),
          },
          sums.tvaCents,
          'credit'
        );
      }
    }

    if (pushBalancedEntry(entry)) {
      countsBySource.invoices++;
      ecritureSeq++;
    }
  }

  // B. Dossiers SAV non facturés (évite tout doublon avec les factures déjà émises)
  const uninvoicedTickets = tickets
    .filter((t) => t && !invoicedTicketIds.has(t.id) && !t.invoiceId)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  for (const ticket of uninvoicedTickets) {
    const ttcCents = roundCents(ticket.totalTTC || 0);
    if (ttcCents === 0) continue;

    const htCents =
      ticket.totalHT !== undefined && ticket.totalHT !== null
        ? roundCents(ticket.totalHT)
        : Math.round(ttcCents / 1.2);
    const tvaCents = ttcCents - htCents;

    const ecritureNum = `VE-${String(ecritureSeq).padStart(6, '0')}`;
    const dateStr = toFecDate(ticket.createdAt);
    const pieceRef = cleanText(ticket.code);
    const clientName = cleanText(
      ticket.client?.company || `${ticket.client?.lastName || ''} ${ticket.client?.firstName || ''}`
    ) || 'Client SAV';
    const auxNum = cleanText(ticket.clientId || '411CLI');
    const deviceLabel = cleanText(`${ticket.device?.brand || ''} ${ticket.device?.model || ''}`);

    const entry: InternalLine[] = [];
    const base = {
      journalCode: 'VE',
      journalLib: 'Journal des Ventes SAV',
      ecritureNum,
      date: dateStr,
      compteAuxNum: '',
      compteAuxLib: '',
      pieceRef,
      ecritureLib: cleanText(`Réparation ${deviceLabel} - ${pieceRef}`),
      ecritureLet: '',
      dateLet: '',
    };

    addSignedLine(
      entry,
      {
        ...base,
        compteNum: '411000',
        compteLib: 'Clients - Ventes SAV',
        compteAuxNum: auxNum,
        compteAuxLib: clientName,
      },
      ttcCents,
      'debit'
    );
    addSignedLine(
      entry,
      {
        ...base,
        compteNum: '706000',
        compteLib: 'Prestations de services atelier',
        ecritureLib: cleanText(`Main d'oeuvre & pièces atelier - ${pieceRef}`),
      },
      htCents,
      'credit'
    );
    if (tvaCents !== 0) {
      addSignedLine(
        entry,
        {
          ...base,
          compteNum: '445710',
          compteLib: 'TVA collectée 20%',
          ecritureLib: cleanText(`TVA collectée 20% - ${pieceRef}`),
        },
        tvaCents,
        'credit'
      );
    }

    if (pushBalancedEntry(entry)) {
      countsBySource.tickets++;
      ecritureSeq++;
    }
  }

  // C. Avoirs clients (Journal AV - Ventes rectificatives)
  const sortedCreditNotes = [...creditNotes]
    .filter((cn) => cn && (cn.amountTTC || 0) > 0)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  for (const cn of sortedCreditNotes) {
    const ttcCents = roundCents(cn.amountTTC || 0);
    if (ttcCents === 0) continue;
    const htCents = Math.round(ttcCents / 1.2);
    const tvaCents = ttcCents - htCents;

    const ecritureNum = `AV-${String(ecritureSeq).padStart(6, '0')}`;
    const dateStr = toFecDate(cn.date);
    const pieceRef = cleanText(cn.creditNumber || cn.id);
    const clientName = cleanText(cn.clientName || 'Client');
    const auxNum = cleanText(cn.clientId || '411CLI');
    const refNote = cn.originalInvoiceNumber ? ` (sur ${cleanText(cn.originalInvoiceNumber)})` : '';

    const entry: InternalLine[] = [];
    const base = {
      journalCode: 'AV',
      journalLib: 'Journal des Avoirs',
      ecritureNum,
      date: dateStr,
      compteAuxNum: '',
      compteAuxLib: '',
      pieceRef,
      ecritureLib: cleanText(`Avoir ${pieceRef}${refNote} - ${cn.reason || clientName}`),
      ecritureLet: '',
      dateLet: '',
    };

    // Reversal: Debit 706000 (HT) + 445710 (TVA), Credit 411000 (TTC)
    addSignedLine(
      entry,
      {
        ...base,
        compteNum: '706000',
        compteLib: 'Avoirs sur prestations et ventes',
      },
      htCents,
      'debit'
    );
    if (tvaCents !== 0) {
      addSignedLine(
        entry,
        {
          ...base,
          compteNum: '445710',
          compteLib: 'TVA collectée 20% (avoir)',
        },
        tvaCents,
        'debit'
      );
    }
    addSignedLine(
      entry,
      {
        ...base,
        compteNum: '411000',
        compteLib: 'Clients - Avoirs',
        compteAuxNum: auxNum,
        compteAuxLib: clientName,
      },
      ttcCents,
      'credit'
    );

    if (pushBalancedEntry(entry)) {
      countsBySource.creditNotes++;
      ecritureSeq++;
    }
  }

  // D. Ventes Caisse Boutique (Journal CA - détaillées par ticket, sans doublon avec les factures)
  const uniquePosSales = new Map<string, POSSale>();
  for (const sale of posSales) {
    if (sale && sale.id && !invoicedPosSaleIds.has(sale.id)) {
      uniquePosSales.set(sale.id, sale);
    }
  }
  const sortedPosSales = Array.from(uniquePosSales.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  for (const sale of sortedPosSales) {
    const ttcCents = roundCents(sale.totalTTC || 0);
    if (ttcCents === 0) continue;

    const ecritureNum = `CA-${String(ecritureSeq).padStart(6, '0')}`;
    const dateStr = toFecDate(sale.timestamp);
    const pieceRef = cleanText(sale.saleNumber || sale.id);
    const clientName = cleanText(sale.clientName || 'Client Comptoir');
    const debitAcc = getPosDebitAccount(sale.paymentMethod);

    const byRate = new Map<number, { htCents: number; tvaCents: number }>();
    if (Array.isArray(sale.items) && sale.items.length > 0) {
      for (const it of sale.items) {
        const rate = Number(it.tvaRate ?? 20);
        const lineTtcCents = roundCents(it.totalTTC ?? it.quantity * it.unitPriceTTC);
        const lineHtCents = Math.round(lineTtcCents / (1 + rate / 100));
        const cur = byRate.get(rate) || { htCents: 0, tvaCents: 0 };
        cur.htCents += lineHtCents;
        cur.tvaCents += lineTtcCents - lineHtCents;
        byRate.set(rate, cur);
      }
    } else {
      const htCents = roundCents(sale.totalHT || 0);
      byRate.set(20, { htCents, tvaCents: ttcCents - htCents });
    }

    // Reconcile any discount or rounding delta into HT so every POS sale balances strictly
    let sumCreditCents = 0;
    for (const v of byRate.values()) sumCreditCents += v.htCents + v.tvaCents;
    const delta = ttcCents - sumCreditCents;
    if (delta !== 0 && byRate.size > 0) {
      const firstKey = Array.from(byRate.keys())[0];
      const bucket = byRate.get(firstKey)!;
      const ratio = 1 + firstKey / 100;
      const deltaHt = Math.round(delta / ratio);
      const deltaTva = delta - deltaHt;
      bucket.htCents += deltaHt;
      bucket.tvaCents += deltaTva;
    }

    const entry: InternalLine[] = [];
    const base = {
      journalCode: 'CA',
      journalLib: 'Journal de Caisse Boutique',
      ecritureNum,
      date: dateStr,
      compteAuxNum: '',
      compteAuxLib: '',
      pieceRef,
      ecritureLib: cleanText(`Vente caisse ${pieceRef} - ${clientName}`),
      ecritureLet: '',
      dateLet: '',
    };

    addSignedLine(
      entry,
      {
        ...base,
        compteNum: debitAcc.num,
        compteLib: debitAcc.lib,
      },
      ttcCents,
      'debit'
    );

    for (const [rate, sums] of byRate.entries()) {
      addSignedLine(
        entry,
        {
          ...base,
          compteNum: '707000',
          compteLib: 'Ventes de marchandises boutique',
          ecritureLib: cleanText(`Ventes boutique (${rate}%) - ${pieceRef}`),
        },
        sums.htCents,
        'credit'
      );
      if (sums.tvaCents !== 0) {
        const vatAcc = getVatAccount(rate);
        addSignedLine(
          entry,
          {
            ...base,
            compteNum: vatAcc.num,
            compteLib: vatAcc.lib,
            ecritureLib: cleanText(`${vatAcc.lib} - ${pieceRef}`),
          },
          sums.tvaCents,
          'credit'
        );
      }
    }

    if (pushBalancedEntry(entry)) {
      countsBySource.posSales++;
      ecritureSeq++;
    }
  }

  // Balance verification per EcritureNum and globally (in integer cents)
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  const balanceByEntry = new Map<string, { debit: number; credit: number }>();

  for (const l of lines) {
    totalDebitCents += l.debitCents;
    totalCreditCents += l.creditCents;
    const cur = balanceByEntry.get(l.ecritureNum) || { debit: 0, credit: 0 };
    cur.debit += l.debitCents;
    cur.credit += l.creditCents;
    balanceByEntry.set(l.ecritureNum, cur);
  }

  const unbalancedEcritures: string[] = [];
  for (const [num, sums] of balanceByEntry.entries()) {
    if (sums.debit !== sums.credit) unbalancedEcritures.push(num);
  }

  const rows = lines.map((l) =>
    [
      l.journalCode,
      l.journalLib,
      l.ecritureNum,
      l.date,
      l.compteNum,
      l.compteLib,
      l.compteAuxNum,
      l.compteAuxLib,
      l.pieceRef,
      l.date,
      l.ecritureLib,
      centsToDecimal(l.debitCents, decimalSeparator),
      centsToDecimal(l.creditCents, decimalSeparator),
      l.ecritureLet,
      l.dateLet,
      l.date,
      '',
      '',
    ].join('\t')
  );

  const cleanSiret = String(siret || '').replace(/\s+/g, '') || '00000000000000';
  const diffCents = Math.abs(totalDebitCents - totalCreditCents);

  return {
    content: [FEC_HEADERS.join('\t'), ...rows].join('\r\n'),
    filename: `FEC_${cleanSiret}_${year}_${periodLabel}.txt`,
    totalLines: lines.length,
    ecrituresCount: balanceByEntry.size,
    countsBySource,
    totalDebit: Number((totalDebitCents / 100).toFixed(2)),
    totalCredit: Number((totalCreditCents / 100).toFixed(2)),
    difference: Number((diffCents / 100).toFixed(2)),
    isBalanced: diffCents === 0 && unbalancedEcritures.length === 0,
    unbalancedEcritures,
    decimalSeparator,
  };
}
