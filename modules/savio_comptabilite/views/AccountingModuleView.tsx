/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Package,
  Plus,
  Printer,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '@/src/services/api';
import { generateFecExport, FecDecimalSeparator } from '@/src/utils/fecExport';
import { PageHeader } from '@/src/components/common/PageHeader';
import { AccountingIntegrityReport, ExpensePaymentMethod } from '@/src/types';
import {
  computeAccountingPeriodDataset,
  computeStockSnapshotAtDate,
  downloadAccountantZipBundle,
  downloadDGFiPFEC,
  downloadInvoicesAndCreditNotesCSV,
  downloadSalesJournalCSV,
  downloadStockInventoryCSV,
  EXPENSE_TVA_RATES,
  PCG_CHARGE_ACCOUNTS,
  printIncomeStatementA4,
  printStockInventoryPDF,
} from '../utils/accountingExports';

interface AccountingModuleViewProps {
  onDataUpdated?: () => void;
}

const formatEuro = (val: number) => `${(Number.isFinite(val) ? val : 0).toFixed(2)} €`;

const toIsoDate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const AccountingModuleView: React.FC<AccountingModuleViewProps> = ({
  onDataUpdated,
}) => {
  const today = new Date();
  const todayIso = toIsoDate(today);
  const currentYear = today.getFullYear();
  const firstOfMonthIso = `${currentYear}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  const prevYearCloseIso = `${currentYear - 1}-12-31`;

  // Period filter state
  const [periodStart, setPeriodStart] = useState<string>(firstOfMonthIso);
  const [periodEnd, setPeriodEnd] = useState<string>(todayIso);
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [selectedYear, setSelectedYear] = useState<string>('');
  const [quickMode, setQuickMode] = useState<'month' | 'quarter' | 'year'>('month');

  // Stock valuation date
  const [stockDate, setStockDate] = useState<string>(todayIso);

  // Integrity check result & feedback
  const [integrityReport, setIntegrityReport] = useState<AccountingIntegrityReport | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [fecDecimalSeparator, setFecDecimalSeparator] = useState<FecDecimalSeparator>(',');

  const accountingModule = api
    .getModules()
    .find((m) => m.id === 'mod_comptabilite' || m.technicalName === 'savapp_comptabilite');
  const modConfig = accountingModule?.config || {};

  // Charges & achats form state
  const [showExpenseForm, setShowExpenseForm] = useState<boolean>(true);
  const [expDate, setExpDate] = useState<string>(todayIso);
  const [expLabel, setExpLabel] = useState<string>('');
  const [expInvoiceNum, setExpInvoiceNum] = useState<string>('');
  const [expAccount, setExpAccount] = useState<string>(PCG_CHARGE_ACCOUNTS[0].code);
  const [expAmountHT, setExpAmountHT] = useState<string>('');
  const [expTvaRate, setExpTvaRate] = useState<number>(Number(modConfig.defaultChargeTva ?? 20));
  const [expPaymentMethod, setExpPaymentMethod] = useState<ExpensePaymentMethod>('Carte');
  const [expError, setExpError] = useState<string | null>(null);
  const [revision, setRevision] = useState<number>(0);

  const shopInfo = api.getShopInfo();
  const inventory = api.getInventory();
  const stockMovements = api.getStockMovements();

  const dataset = useMemo(
    () => computeAccountingPeriodDataset(periodStart, periodEnd, shopInfo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [periodStart, periodEnd, revision]
  );

  const stockSnapshot = useMemo(
    () => computeStockSnapshotAtDate(inventory, stockMovements, stockDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stockDate, inventory.length, stockMovements.length, revision]
  );

  // Export FEC complet (DGFiP — Art. A.47 A-1 du LPF) : factures, dossiers SAV non facturés, avoirs & ventes caisse
  const fecPreview = useMemo(() => {
    const tickets = api.getTickets().filter((t) => {
      const day = (t.createdAt || '').slice(0, 10);
      return day >= periodStart && day <= periodEnd;
    });
    return generateFecExport({
      tickets,
      invoices: dataset.invoices,
      creditNotes: dataset.creditNotes,
      posSales: dataset.posSales,
      decimalSeparator: fecDecimalSeparator,
      siret: shopInfo.siret,
      year: Number(periodStart.slice(0, 4)) || currentYear,
      periodLabel: `${periodStart}_${periodEnd}`,
    });
  }, [dataset.invoices, dataset.creditNotes, dataset.posSales, fecDecimalSeparator, shopInfo.siret, periodStart, periodEnd, currentYear, revision]);

  const handleExportCompleteFEC = () => {
    const blob = new Blob([fecPreview.content], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fecPreview.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notifyExport(`Export FEC complet téléchargé (${fecPreview.filename}).`);
  };

  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear - 2, currentYear - 1, currentYear, currentYear + 1]);
    return Array.from(years).sort((a, b) => b - a);
  }, [currentYear]);

  // Period handlers
  const handleMonthChange = (val: string) => {
    setSelectedMonth(val);
    setSelectedYear('');
    if (!val) return;
    const [yStr, mStr] = val.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!y || !m) return;
    const lastDay = new Date(y, m, 0).getDate();
    setPeriodStart(`${yStr}-${mStr}-01`);
    setPeriodEnd(`${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`);
    setQuickMode('month');
  };

  const handleYearChange = (val: string) => {
    setSelectedYear(val);
    setSelectedMonth('');
    if (!val) return;
    setPeriodStart(`${val}-01-01`);
    setPeriodEnd(`${val}-12-31`);
    setQuickMode('year');
  };

  const handleQuickMode = (mode: 'month' | 'quarter' | 'year') => {
    setQuickMode(mode);
    setSelectedMonth('');
    setSelectedYear('');
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    if (mode === 'month') {
      const lastDay = new Date(y, m + 1, 0).getDate();
      setPeriodStart(`${y}-${String(m + 1).padStart(2, '0')}-01`);
      setPeriodEnd(`${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    } else if (mode === 'quarter') {
      const qStart = Math.floor(m / 3) * 3;
      const qEnd = qStart + 2;
      const lastDay = new Date(y, qEnd + 1, 0).getDate();
      setPeriodStart(`${y}-${String(qStart + 1).padStart(2, '0')}-01`);
      setPeriodEnd(`${y}-${String(qEnd + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`);
    } else {
      setPeriodStart(`${y}-01-01`);
      setPeriodEnd(`${y}-12-31`);
    }
  };

  const parsedHT = Math.max(0, parseFloat(expAmountHT.replace(',', '.')) || 0);
  const liveExpenseTTC = Number((parsedHT * (1 + expTvaRate / 100)).toFixed(2));

  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    setExpError(null);
    if (!expLabel.trim()) {
      setExpError('Veuillez renseigner le libellé (fournisseur, objet).');
      return;
    }
    if (parsedHT <= 0) {
      setExpError('Le montant HT doit être supérieur à 0 €.');
      return;
    }
    const accountObj = PCG_CHARGE_ACCOUNTS.find((a) => a.code === expAccount) || PCG_CHARGE_ACCOUNTS[0];
    api.createExpense({
      date: expDate || todayIso,
      label: expLabel,
      supplierInvoiceNumber: expInvoiceNum,
      chargeAccount: accountObj.code,
      chargeAccountLabel: accountObj.label,
      amountHT: parsedHT,
      tvaRate: expTvaRate,
      paymentMethod: expPaymentMethod,
    });
    setExpLabel('');
    setExpInvoiceNum('');
    setExpAmountHT('');
    setRevision((v) => v + 1);
    onDataUpdated?.();
  };

  const handleDeleteExpense = (id: string) => {
    api.deleteExpense(id);
    setRevision((v) => v + 1);
    onDataUpdated?.();
  };

  const notifyExport = (message: string) => {
    setExportNotice(message);
    setTimeout(() => {
      setExportNotice((cur) => (cur === message ? null : cur));
    }, 4500);
  };

  const handleRunIntegrity = () => {
    const report = api.verifyAccountingIntegrity(periodStart, periodEnd);
    setIntegrityReport(report);
  };

  const handleExportZip = () => {
    const report = integrityReport || api.verifyAccountingIntegrity(periodStart, periodEnd);
    setIntegrityReport(report);
    downloadAccountantZipBundle(dataset, stockSnapshot, report, shopInfo);
    notifyExport(`Dossier ZIP généré pour l'expert-comptable (${periodStart} au ${periodEnd}).`);
  };

  // Readiness checklist items for the Expert-Comptable
  const hasSiret = Boolean(shopInfo.siret && shopInfo.siret.replace(/\s+/g, '').length >= 9);
  const hasOpenZWithSales = dataset.zReports.some((z) => z.status === 'open' && z.salesCount > 0);
  const readinessChecks = [
    {
      label: 'Identité légale (SIRET & TVA)',
      ok: hasSiret,
      detail: hasSiret ? shopInfo.siret : 'À compléter dans Paramètres',
    },
    {
      label: 'Clôtures de caisse Z effectuées',
      ok: !hasOpenZWithSales,
      detail: hasOpenZWithSales
        ? 'Une session caisse active doit être clôturée'
        : `${dataset.zReports.length} clôture(s) Z sur la période`,
    },
    {
      label: 'Justificatifs charges & achats saisis',
      ok: dataset.expenses.length > 0,
      detail: `${dataset.expenses.length} dépense(s) ventilée(s) en PCG`,
    },
    {
      label: 'Archive FEC & Dossier ZIP prêts',
      ok: hasSiret && !hasOpenZWithSales,
      detail: 'Prêt pour révision et validation cabinet',
    },
  ];

  return (
    <div className="space-y-5">
      {/* En-tête compact + Barre de filtre période */}
      <PageHeader
        tab="comptabilite"
        actions={
          exportNotice ? (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{exportNotice}</span>
            </div>
          ) : undefined
        }
      />

      {/* 1. Barre de sélection de période */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Du</label>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => {
                setPeriodStart(e.target.value);
                setSelectedMonth('');
                setSelectedYear('');
              }}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Au</label>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => {
                setPeriodEnd(e.target.value);
                setSelectedMonth('');
                setSelectedYear('');
              }}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Mois</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Année</label>
            <select
              value={selectedYear}
              onChange={(e) => handleYearChange(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            >
              <option value="">Choisir...</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70">
            {(
              [
                { id: 'month', label: 'Mois' },
                { id: 'quarter', label: 'Trimestre' },
                { id: 'year', label: 'Année' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleQuickMode(btn.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  quickMode === btn.id
                    ? 'bg-white text-slate-900 border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. 3 Cartes KPI principales */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Chiffre d'affaires HT</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {formatEuro(dataset.caHT)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
            {dataset.invoices.length} facture(s) · {dataset.posSales.length} vente(s) comptoir ·{' '}
            {dataset.creditNotes.length} avoir(s)
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">TVA collectée</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {formatEuro(dataset.tvaCollectee)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">À déclarer</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Total TTC encaissé</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {formatEuro(dataset.totalTTCEncaisse)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1.5">Factures + ventes comptoir</div>
        </div>
      </div>

      {/* 3. TVA par taux */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-3">TVA par taux</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 font-semibold">
              <tr>
                <th className="py-2 pr-4">Taux</th>
                <th className="py-2 px-4 text-right">Base HT</th>
                <th className="py-2 px-4 text-right">TVA</th>
                <th className="py-2 pl-4 text-right">TTC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {dataset.tvaByRate.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400 font-sans">
                    Aucune opération sur la période.
                  </td>
                </tr>
              ) : (
                dataset.tvaByRate.map((row) => (
                  <tr key={row.rate} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4 font-sans font-semibold text-slate-800">
                      {row.rate.toFixed(row.rate % 1 === 0 ? 0 : 1)} %
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-700">{formatEuro(row.baseHT)}</td>
                    <td className="py-2.5 px-4 text-right text-slate-700">{formatEuro(row.amountTVA)}</td>
                    <td className="py-2.5 pl-4 text-right font-semibold text-slate-900">
                      {formatEuro(row.amountTTC)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Ventilation par moyen de règlement (TTC) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Ventilation par moyen de règlement (TTC)</h2>
        <div className="divide-y divide-slate-100">
          {dataset.paymentBreakdown.map((pm) => (
            <div key={pm.key} className="flex items-center justify-between py-2 text-xs">
              <span className="text-slate-700">{pm.label}</span>
              <span className="font-mono tabular-nums text-slate-900 font-medium">
                {formatEuro(pm.amountTTC)}
              </span>
            </div>
          ))}
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={handleRunIntegrity}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-slate-600" />
            <span>Vérifier l'intégrité (factures et caisse)</span>
          </button>
        </div>

        {integrityReport && (
          <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">
                Résultat du contrôle d'intégrité ({integrityReport.periodStart} au{' '}
                {integrityReport.periodEnd})
              </span>
              <span
                className={`font-semibold ${
                  integrityReport.overallStatus === 'valid'
                    ? 'text-slate-900'
                    : integrityReport.overallStatus === 'warning'
                    ? 'text-slate-900'
                    : 'text-rose-700'
                }`}
              >
                {integrityReport.overallStatus === 'valid'
                  ? 'Conforme'
                  : integrityReport.overallStatus === 'warning'
                  ? 'Points à vérifier'
                  : 'Anomalie détectée'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {integrityReport.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 flex items-start gap-2.5 text-xs"
                >
                  {chk.status === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  ) : chk.status === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">{chk.label}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{chk.details}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 5. Exports pour le comptable */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Exports pour le comptable</h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            Période choisie : du {periodStart} au {periodEnd}.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => {
              downloadSalesJournalCSV(dataset);
              notifyExport('Journal des ventes (CSV) téléchargé.');
            }}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-slate-700 shrink-0" />
              <span>Journal des ventes (CSV)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
              Factures, avoirs et ventes comptoir, TVA par taux.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadInvoicesAndCreditNotesCSV(dataset);
              notifyExport('Export Factures et avoirs (CSV) téléchargé.');
            }}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <FileText className="w-4 h-4 text-slate-700 shrink-0" />
              <span>Factures et avoirs (CSV)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
              Sans les ventes comptoir.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              downloadDGFiPFEC(dataset, shopInfo);
              notifyExport('Fichier des Écritures Comptables (FEC) téléchargé.');
            }}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <BookOpen className="w-4 h-4 text-slate-700 shrink-0" />
              <span>Écritures comptables (FEC)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
              Ventes, règlements, avoirs et achats saisis. Fichier partiel, à compléter par ton comptable.
            </p>
          </button>

          <button
            type="button"
            onClick={handleExportZip}
            className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50/70 transition-colors"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Archive className="w-4 h-4 text-slate-700 shrink-0" />
              <span>Dossier ZIP (PDF)</span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
              Factures et avoirs en PDF (XML des clients pros), journal de caisse par jour, clôtures Z et un index.
            </p>
          </button>
        </div>

        {/* Export FEC complet & Contrôle Débit = Crédit */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900">
                  Export FEC complet (DGFiP — Art. A.47 A-1 du LPF)
                </h3>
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
                onClick={handleExportCompleteFEC}
                disabled={fecPreview.totalLines === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-indigo-200/80 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-900 disabled:opacity-45 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600" />
                <span>Exporter FEC (.txt)</span>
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
      </div>

      {/* 6. Préparation Déclaration TVA (CA3) & Validation Expert-Comptable */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Préparation Déclaration TVA (CA3)</h2>
            <span className="text-[11px] font-mono text-slate-500">
              {String(modConfig.tvaRegime || 'Réel Normal (CA3)')}
            </span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            <div className="flex justify-between py-2">
              <span className="text-slate-600">Opérations imposables HT (Ligne A1)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatEuro(dataset.caHT)}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-600">TVA brute collectée (Ligne 08–11)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatEuro(dataset.tvaCollectee)}
              </span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-slate-600">TVA déductible sur biens & services (Ligne 20)</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                -{formatEuro(dataset.tvaDeductible)}
              </span>
            </div>
            <div className="flex justify-between py-2.5 font-bold">
              <span className="text-slate-900">
                {dataset.tvaNetAPayer >= 0 ? 'TVA nette à payer (Ligne 32)' : 'Crédit de TVA à reporter (Ligne 25)'}
              </span>
              <span
                className={`font-mono tabular-nums ${
                  dataset.tvaNetAPayer >= 0 ? 'text-slate-900' : 'text-slate-900'
                }`}
              >
                {formatEuro(Math.abs(dataset.tvaNetAPayer))}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-slate-700" />
              <span>Checklist remise Expert-Comptable</span>
            </h2>
            <span className="text-[11px] font-mono text-slate-500">Prêt à valider</span>
          </div>
          <div className="space-y-2">
            {readinessChecks.map((item) => (
              <div
                key={item.label}
                className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0 text-xs"
              >
                <div className="flex items-start gap-2">
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-medium text-slate-800">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.detail}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 7. Charges et achats */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            Charges et achats ({dataset.expenses.length})
          </h2>
          <button
            type="button"
            onClick={() => setShowExpenseForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter une dépense</span>
          </button>
        </div>

        {showExpenseForm && (
          <form
            onSubmit={handleCreateExpense}
            className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums"
                  required
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Libellé (fournisseur, objet)
                </label>
                <input
                  type="text"
                  value={expLabel}
                  onChange={(e) => setExpLabel(e.target.value)}
                  placeholder="Ex : Mobilax - Écrans iPhone, EDF, Loyer atelier..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  N° de facture fournisseur
                </label>
                <input
                  type="text"
                  value={expInvoiceNum}
                  onChange={(e) => setExpInvoiceNum(e.target.value)}
                  placeholder="Ex : FA-2026-4410"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 font-mono"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Compte de charge
                </label>
                <select
                  value={expAccount}
                  onChange={(e) => setExpAccount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  {PCG_CHARGE_ACCOUNTS.map((acc) => (
                    <option key={acc.code} value={acc.code}>
                      {acc.code} · {acc.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Montant HT (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={expAmountHT}
                  onChange={(e) => setExpAmountHT(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">TVA</label>
                <select
                  value={expTvaRate}
                  onChange={(e) => setExpTvaRate(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  {EXPENSE_TVA_RATES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Réglé par</label>
                <select
                  value={expPaymentMethod}
                  onChange={(e) => setExpPaymentMethod(e.target.value as ExpensePaymentMethod)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-900"
                >
                  <option value="Carte">Carte</option>
                  <option value="Virement">Virement</option>
                  <option value="Prélèvement">Prélèvement</option>
                  <option value="Espèces">Espèces</option>
                  <option value="Chèque">Chèque</option>
                </select>
              </div>
            </div>

            {expError && <p className="text-xs text-rose-600 font-medium">{expError}</p>}

            <div className="flex items-center justify-between pt-1">
              <div className="text-xs font-mono tabular-nums text-slate-700">
                Total TTC : <strong>{formatEuro(liveExpenseTTC)}</strong>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-900 text-white text-xs font-semibold transition-colors"
              >
                Enregistrer
              </button>
            </div>
          </form>
        )}

        {dataset.expenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs italic text-slate-400">
            Aucune dépense sur la période.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 font-semibold">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3">Libellé</th>
                  <th className="py-2 px-3">Facture fourn.</th>
                  <th className="py-2 px-3">Compte PCG</th>
                  <th className="py-2 px-3">Règlement</th>
                  <th className="py-2 px-3 text-right">HT</th>
                  <th className="py-2 px-3 text-right">TVA</th>
                  <th className="py-2 px-3 text-right">TTC</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dataset.expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-3 font-mono tabular-nums text-slate-600">{exp.date}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{exp.label}</td>
                    <td className="py-2 px-3 font-mono text-slate-500">
                      {exp.supplierInvoiceNumber || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-600">
                      <span className="font-mono text-slate-800">{exp.chargeAccount}</span> ·{' '}
                      {exp.chargeAccountLabel}
                    </td>
                    <td className="py-2 px-3 text-slate-600">{exp.paymentMethod}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {formatEuro(exp.amountHT)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                      {formatEuro(exp.amountTVA)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatEuro(exp.amountTTC)}
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                        title="Supprimer cette dépense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 8. Inventaire du stock (fin d'année) */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Package className="w-4 h-4 text-slate-700" />
          <h2>Inventaire du stock (fin d'année)</h2>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Stock au</label>
            <input
              type="date"
              value={stockDate}
              onChange={(e) => setStockDate(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-900 font-mono tabular-nums"
            />
          </div>

          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => setStockDate(prevYearCloseIso)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors font-mono tabular-nums ${
                stockDate === prevYearCloseIso
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              31/12/{currentYear - 1}
            </button>
            <button
              type="button"
              onClick={() => setStockDate(todayIso)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                stockDate === todayIso
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aujourd'hui
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              downloadStockInventoryCSV(stockSnapshot);
              notifyExport(`Inventaire stock CSV au ${stockSnapshot.date} téléchargé.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => printStockInventoryPDF(stockSnapshot, shopInfo)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Valeur du stock (achat HT)</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {formatEuro(stockSnapshot.totalValueHT)}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Références en stock</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {stockSnapshot.referenceCount}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs font-medium text-slate-500">Unités</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {stockSnapshot.totalUnits}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 font-mono tabular-nums">
          Atelier : {formatEuro(stockSnapshot.atelierValueHT)} ({stockSnapshot.atelierUnits} unités)
          {stockSnapshot.boutiqueUnits > 0 &&
            ` · Boutique : ${formatEuro(stockSnapshot.boutiqueValueHT)} (${stockSnapshot.boutiqueUnits} unités)`}
        </div>
      </div>

      {/* 9. Compte de résultat simplifié */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">Compte de résultat simplifié</h2>
          </div>
          <button
            type="button"
            onClick={() => printIncomeStatementA4(dataset, stockSnapshot, shopInfo)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Synthèse A4</span>
          </button>
        </div>

        {/* PRODUITS */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-900 uppercase tracking-wider border-b-2 border-slate-900 pb-1.5">
            PRODUITS (CHIFFRE D'AFFAIRES HT, AVOIRS DÉDUITS)
          </div>
          {dataset.produitsLines.length === 0 ? (
            <div className="text-xs italic text-slate-400 py-1.5 border-b border-slate-100">
              Aucune opération.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dataset.produitsLines.map((p) => (
                <div key={p.account} className="flex justify-between py-1.5 text-xs">
                  <span className="text-slate-700">
                    <span className="font-mono text-slate-500">{p.account}</span> · {p.label}
                  </span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatEuro(p.amountHT)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between pt-1 text-xs font-bold text-slate-900">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatEuro(dataset.totalProduitsHT)}</span>
          </div>
        </div>

        {/* CHARGES */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-900 uppercase tracking-wider border-b-2 border-slate-900 pb-1.5">
            CHARGES (DÉPENSES SAISIES, HT)
          </div>
          {dataset.chargesLines.length === 0 ? (
            <div className="text-xs italic text-slate-400 py-1.5 border-b border-slate-100">
              Aucune opération.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dataset.chargesLines.map((c) => (
                <div key={c.account} className="flex justify-between py-1.5 text-xs">
                  <span className="text-slate-700">
                    <span className="font-mono text-slate-500">{c.account}</span> · {c.label}
                  </span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatEuro(c.amountHT)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between pt-1 text-xs font-bold text-slate-900">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatEuro(dataset.totalChargesHT)}</span>
          </div>
        </div>

        {/* RÉSULTAT */}
        <div className="border-t-2 border-slate-900 pt-3 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-900">Résultat de la période</span>
          <span
            className={`text-base font-bold font-mono tabular-nums ${
              dataset.resultatHT >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatEuro(dataset.resultatHT)}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-[11px] text-slate-500">TVA collectée</div>
            <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {formatEuro(dataset.tvaCollectee)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-[11px] text-slate-500">TVA déductible</div>
            <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {formatEuro(dataset.tvaDeductible)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-300 p-3">
            <div className="text-[11px] text-slate-500">TVA à payer (estimation)</div>
            <div className="text-sm font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              {formatEuro(dataset.tvaNetAPayer)}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          Basé uniquement sur les factures, avoirs, ventes comptoir et charges saisies : ni salaires, ni amortissements, ni variation de stock.
        </p>
      </div>

      {/* 10. Factures émises & Ventes comptoir */}
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <FileText className="w-4 h-4 text-slate-700" />
            <h2>Factures émises ({dataset.invoices.length})</h2>
          </div>

          {dataset.invoices.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 py-7 text-center text-xs italic text-slate-400">
              Aucune facture sur la période.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">N° Facture</th>
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-4">Règlement</th>
                    <th className="py-2.5 px-4">Statut</th>
                    <th className="py-2.5 px-4 text-right">HT</th>
                    <th className="py-2.5 px-4 text-right">TVA</th>
                    <th className="py-2.5 px-4 text-right">TTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                        {inv.date.slice(0, 10)}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">{inv.clientName}</td>
                      <td className="py-2.5 px-4 text-slate-600 capitalize">{inv.paymentMethod}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-[11px] font-semibold ${
                            inv.paymentStatus === 'paid'
                              ? 'text-slate-900'
                              : inv.paymentStatus === 'cancelled'
                              ? 'text-rose-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {inv.paymentStatus === 'paid'
                            ? 'Payée'
                            : inv.paymentStatus === 'cancelled'
                            ? 'Annulée / Avoir'
                            : inv.paymentStatus === 'overdue'
                            ? 'En retard'
                            : 'En attente'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatEuro(inv.totalHT)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatEuro(inv.totalTVA)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatEuro(inv.totalTTC)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShoppingCart className="w-4 h-4 text-slate-700" />
            <h2>Ventes comptoir ({dataset.posSales.length})</h2>
          </div>

          {dataset.posSales.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-200 py-7 text-center text-xs italic text-slate-400">
              Aucune vente comptoir sur la période.
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">N° Ticket</th>
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-4">Moyen de paiement</th>
                    <th className="py-2.5 px-4 text-right">HT</th>
                    <th className="py-2.5 px-4 text-right">TVA</th>
                    <th className="py-2.5 px-4 text-right">TTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.posSales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                        {sale.timestamp.slice(0, 10)}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {sale.saleNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800">
                        {sale.clientName || 'Client Comptoir'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {sale.paymentMethodLabel || sale.paymentMethod}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatEuro(sale.totalHT)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {formatEuro(sale.totalTVA)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatEuro(sale.totalTTC)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
