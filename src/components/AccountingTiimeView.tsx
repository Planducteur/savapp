/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  SAVTicket,
  AuditLogEntry,
  SAVModule,
  Invoice,
  AccountingSyncPlatform,
} from '../types';
import { api } from '../services/api';
import {
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Lock,
  Download,
  FileCheck2,
  Hash,
  PlugZap,
  Save,
  Code,
  AlertCircle,
} from 'lucide-react';

interface AccountingTiimeViewProps {
  tickets: SAVTicket[];
  onOpenTiimeModal: (ticket: SAVTicket) => void;
  onDataUpdated?: () => void;
}

const OP_CATEGORY_LABEL: Record<string, string> = {
  services: 'Prestation de services',
  goods: 'Livraison de biens',
  mixed: 'Mixte (Biens & Services)',
};

export const AccountingTiimeView: React.FC<AccountingTiimeViewProps> = ({
  tickets,
  onOpenTiimeModal,
  onDataUpdated,
}) => {
  const [connectors, setConnectors] = useState<SAVModule[]>(() => api.getAccountingConnectors());
  const [selectedModId, setSelectedModId] = useState<string>(connectors[0]?.id || 'mod_tiime');
  const [invoices, setInvoices] = useState<Invoice[]>(() => api.getInvoices());
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => api.getAuditLogs());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [batchSyncing, setBatchSyncing] = useState(false);

  const selectedMod = connectors.find((m) => m.id === selectedModId) || connectors[0];

  const [configDraft, setConfigDraft] = useState<{
    label: string;
    apiUrl: string;
    companyId: string;
    apiKey: string;
    sandbox: boolean;
  }>(() => ({
    label: selectedMod?.config?.label || '',
    apiUrl: selectedMod?.config?.apiUrl || '',
    companyId: selectedMod?.config?.companyId || '',
    apiKey: selectedMod?.config?.apiKey || '',
    sandbox: Boolean(selectedMod?.config?.sandbox),
  }));

  const refreshState = () => {
    setConnectors([...api.getAccountingConnectors()]);
    setInvoices([...api.getInvoices()]);
    setAuditLogs([...api.getAuditLogs()]);
    onDataUpdated?.();
  };

  const handleSelectConnector = (mod: SAVModule) => {
    setSelectedModId(mod.id);
    setConfigDraft({
      label: mod.config?.label || mod.name,
      apiUrl: mod.config?.apiUrl || '',
      companyId: mod.config?.companyId || '',
      apiKey: mod.config?.apiKey || '',
      sandbox: Boolean(mod.config?.sandbox),
    });
    setStatusMessage(null);
  };

  const handleToggleConnector = (modId: string) => {
    api.toggleModule(modId);
    refreshState();
  };

  const handleSaveConnectorConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMod) return;
    api.updateModuleConfig(selectedMod.id, {
      label: configDraft.label.trim() || selectedMod.config?.label || selectedMod.name,
      apiUrl: configDraft.apiUrl.trim(),
      companyId: configDraft.companyId.trim(),
      apiKey: configDraft.apiKey.trim(),
      sandbox: configDraft.sandbox,
    });
    refreshState();
    setStatusMessage(`Configuration enregistrée pour ${configDraft.label || selectedMod.name}.`);
  };

  const handleSyncSingleInvoice = (invoiceId: string) => {
    if (!selectedMod) return;
    if (!selectedMod.enabled) {
      api.toggleModule(selectedMod.id, true);
    }
    const res = api.syncInvoiceToPlatform(invoiceId, selectedMod.id);
    refreshState();
    setStatusMessage(
      `Facture ${res.invoice.invoiceNumber} synchronisée vers ${res.record.platformLabel} (${res.record.externalId}).`
    );
  };

  const handleBatchSync = () => {
    if (!selectedMod) return;
    setBatchSyncing(true);
    setStatusMessage(null);
    setTimeout(() => {
      if (!selectedMod.enabled) {
        api.toggleModule(selectedMod.id, true);
      }
      const count = api.syncAllPendingInvoicesToPlatform(selectedMod.id);
      setBatchSyncing(false);
      refreshState();
      setStatusMessage(
        count > 0
          ? `${count} facture(s) normalisée(s) synchronisée(s) vers ${configDraft.label || selectedMod.name}.`
          : `Toutes les factures existantes sont déjà synchronisées avec ${configDraft.label || selectedMod.name}.`
      );
    }, 450);
  };

  const handleDownloadFacturX = (inv: Invoice) => {
    const xml = api.generateFacturXXml(inv);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}_facturx_en16931.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportAuditTrail = () => {
    const data = {
      exportDate: new Date().toISOString(),
      reglementation: 'NF525 / BOFIP Anti-Fraude TVA & Factur-X EN 16931 (impots.gouv.fr)',
      cryptographicChain: 'SHA-256 Sequential Block Hash Chain',
      recordsCount: auditLogs.length,
      auditLogs,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `piste_audit_nf525_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Closed tickets without a normal invoice yet
  const uninvoicedClosedTickets = tickets.filter(
    (t) => t.status === 'closed' && !api.getTicketInvoice(t) && !t.invoiceNumber
  );

  // Totals across issued normal invoices
  const totalHT = invoices.reduce((sum, inv) => sum + inv.totalHT, 0);
  const totalTVA = invoices.reduce((sum, inv) => sum + inv.totalTVA, 0);
  const totalTTC = invoices.reduce((sum, inv) => sum + inv.totalTTC, 0);

  const selectedProvider = (selectedMod?.config?.provider || 'tiime') as AccountingSyncPlatform;
  const pendingForSelectedCount = invoices.filter(
    (inv) => !(inv.externalSyncs || []).some((s) => s.platform === selectedProvider && s.status === 'synced')
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Facturation Électronique & Synchronisation Plateformes
            </h1>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              impots.gouv.fr · Factur-X EN 16931
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span>Factures normalisées autonomes (FAC-...)</span>
            <span aria-hidden="true">·</span>
            <span>Synchronisation optionnelle après émission vers Tiime, Indy, Pennylane ou PDP</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportAuditTrail}
          className="flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors self-start sm:self-auto"
        >
          <Download className="w-4 h-4" />
          <span>Exporter Audit NF525 (JSON)</span>
        </button>
      </div>

      {/* Accounting Platform Connectors (Tiime, Indy, Pennylane, Autre Plateforme / PDP) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
              <PlugZap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Modules de Synchronisation Comptable (Tiime, Indy, Pennylane, Autre Plateforme)
              </h2>
              <p className="text-xs text-slate-500">
                Activez et configurez votre plateforme pour y pousser vos factures déjà émises (à l'unité ou en lot).
              </p>
            </div>
          </div>

          {selectedMod && (
            <button
              type="button"
              disabled={batchSyncing}
              onClick={handleBatchSync}
              className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${batchSyncing ? 'animate-spin' : ''}`} />
              <span>
                {batchSyncing
                  ? 'Synchronisation...'
                  : `Synchroniser vers ${configDraft.label || selectedMod.config?.label} (${pendingForSelectedCount})`}
              </span>
            </button>
          )}
        </div>

        {/* Connector Switcher Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {connectors.map((mod) => {
            const isSelected = mod.id === selectedMod?.id;
            const provider = (mod.config?.provider || 'custom') as AccountingSyncPlatform;
            const syncedCount = invoices.filter((inv) =>
              (inv.externalSyncs || []).some((s) => s.platform === provider && s.status === 'synced')
            ).length;

            return (
              <div
                key={mod.id}
                onClick={() => handleSelectConnector(mod)}
                className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-2 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/50 shadow-2xs'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">
                    {mod.config?.label || mod.name}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                    {syncedCount}/{invoices.length} synchronisée(s)
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleConnector(mod.id);
                  }}
                  className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    mod.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                  title={mod.enabled ? 'Module activé' : 'Module désactivé'}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                      mod.enabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {statusMessage && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Selected Connector Config Form */}
        {selectedMod && (
          <form onSubmit={handleSaveConnectorConfig} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Nom de la plateforme
                </label>
                <input
                  type="text"
                  value={configDraft.label}
                  onChange={(e) => setConfigDraft({ ...configDraft, label: e.target.value })}
                  placeholder="Tiime, Indy, Pennylane, PDP..."
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Endpoint API REST
                </label>
                <input
                  type="text"
                  value={configDraft.apiUrl}
                  onChange={(e) => setConfigDraft({ ...configDraft, apiUrl: e.target.value })}
                  placeholder="https://api..."
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Identifiant Société / Dossier
                </label>
                <input
                  type="text"
                  value={configDraft.companyId}
                  onChange={(e) => setConfigDraft({ ...configDraft, companyId: e.target.value })}
                  placeholder="ID entreprise / Workspace"
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Clé API / Token Secret
                </label>
                <input
                  type="password"
                  value={configDraft.apiKey}
                  onChange={(e) => setConfigDraft({ ...configDraft, apiKey: e.target.value })}
                  placeholder="sk_live_..."
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={configDraft.sandbox}
                  onChange={(e) => setConfigDraft({ ...configDraft, sandbox: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Mode Bac à Sable (Sandbox / Test PDP)</span>
              </label>

              <button
                type="submit"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Enregistrer Connecteur</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Financial Metrics & TVA Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
          <span className="text-xs font-sans text-slate-500 block mb-1">Chiffre d'Affaires HT Facturé</span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{totalHT.toFixed(2)} €</span>
          <span className="text-[11px] text-slate-400 block mt-1 font-sans">
            {invoices.length} facture(s) normalisée(s) émise(s)
          </span>
        </div>

        <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
          <span className="text-xs font-sans text-slate-500 block mb-1">TVA Collectée Totale</span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{totalTVA.toFixed(2)} €</span>
          <span className="text-[11px] text-slate-400 block mt-1 font-sans">
            Ventilation multi-taux Factur-X
          </span>
        </div>

        <div className="p-5 bg-white rounded-xl border border-slate-200 shadow-2xs font-mono">
          <span className="text-xs font-sans text-slate-500 block mb-1">Total TTC Émis</span>
          <span className="text-2xl font-bold text-emerald-800 tabular-nums">{totalTTC.toFixed(2)} €</span>
          <span className="text-[11px] text-emerald-700 block mt-1 font-sans">
            Conforme Art. 289 CGI & impots.gouv.fr
          </span>
        </div>
      </div>

      {/* Uninvoiced closed tickets reminder if any */}
      {uninvoicedClosedTickets.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-950">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{uninvoicedClosedTickets.length} dossier(s) clôturé(s)</strong> sans facture normalisée émise.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {uninvoicedClosedTickets.slice(0, 4).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onOpenTiimeModal(t)}
                className="px-2.5 py-1 bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-lg text-[11px] font-mono font-semibold"
              >
                Facturer {t.code}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Normal Electronic Invoices Registry Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-blue-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Registre des Factures Normalisées Factur-X ({invoices.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Cible active pour synchro : <strong>{configDraft.label || selectedMod?.name}</strong>
          </span>
        </div>

        {invoices.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 italic border border-dashed border-slate-200 rounded-lg">
            Aucune facture normalisée n'a encore été émise depuis l'atelier, la caisse ou les factures directes.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead className="bg-slate-50 text-slate-600 font-sans font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">N° Facture</th>
                  <th className="py-2.5 px-3">Origine</th>
                  <th className="py-2.5 px-3">Date Émission</th>
                  <th className="py-2.5 px-3">Client & Catégorie</th>
                  <th className="py-2.5 px-3 text-right">Montant HT</th>
                  <th className="py-2.5 px-3 text-right">TVA</th>
                  <th className="py-2.5 px-3 text-right font-bold">Total TTC</th>
                  <th className="py-2.5 px-3 font-sans">Synchro Modules</th>
                  <th className="py-2.5 px-3 text-right font-sans">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const syncedOnSelected = (inv.externalSyncs || []).find(
                    (s) => s.platform === selectedProvider && s.status === 'synced'
                  );

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {inv.ticketCode || (inv.posSaleId ? `Caisse ${inv.posSaleId}` : 'Directe')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                        {new Date(inv.date).toLocaleDateString('fr-FR')}
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="text-slate-900 font-medium">{inv.clientName}</div>
                        <div className="text-[10px] text-slate-500">
                          {OP_CATEGORY_LABEL[inv.operationCategory || 'services']}
                          {inv.vatOnDebits ? ' · TVA débits' : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600">{inv.totalHT.toFixed(2)} €</td>
                      <td className="py-2.5 px-3 text-right text-slate-600">{inv.totalTVA.toFixed(2)} €</td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                        {inv.totalTTC.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <div className="flex flex-wrap gap-1">
                          {(inv.externalSyncs || []).length === 0 ? (
                            <span className="text-[10px] text-slate-400 italic">Locale uniquement</span>
                          ) : (
                            (inv.externalSyncs || []).map((s) => (
                              <span
                                key={s.platform}
                                className="inline-flex items-center gap-1 text-[10px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-semibold"
                                title={`Réf. ${s.externalId} (${new Date(s.syncedAt).toLocaleString('fr-FR')})`}
                              >
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                {s.platformLabel}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-sans">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDownloadFacturX(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                            title="Télécharger XML Factur-X EN 16931"
                          >
                            <Code className="w-3 h-3" />
                            <span>XML</span>
                          </button>

                          {selectedMod && (
                            <button
                              type="button"
                              onClick={() => handleSyncSingleInvoice(inv.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border ${
                                syncedOnSelected
                                  ? 'text-emerald-800 bg-white border-emerald-300 hover:bg-emerald-50'
                                  : 'text-white bg-slate-900 border-slate-900 hover:bg-slate-800'
                              }`}
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>
                                {syncedOnSelected ? 'Re-synchro' : `Sync ${configDraft.label || selectedMod.config?.label}`}
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* NF525 Cryptographic Audit Trail Log */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Journal d'Événements Inaltérable (Piste d'Audit Fiable NF525)
            </h2>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
            <Hash className="w-3.5 h-3.5 text-slate-400" />
            <span>Chaînage cryptographique SHA-256</span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-72">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-50 text-slate-600 font-sans font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Horodatage UTC</th>
                <th className="py-2.5 px-3">Opérateur</th>
                <th className="py-2.5 px-3">Action Enregistrée</th>
                <th className="py-2.5 px-3">Détails Opération</th>
                <th className="py-2.5 px-3">Empreinte Cryptographique (Hash)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 text-slate-500">
                    {new Date(log.timestamp).toLocaleString('fr-FR')}
                  </td>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">{log.userName}</td>
                  <td className="py-2 px-3 font-bold text-slate-900">{log.action}</td>
                  <td className="py-2 px-3 font-sans text-slate-600 truncate max-w-xs">{log.details}</td>
                  <td className="py-2 px-3 text-[10px] text-slate-400 truncate max-w-[200px]" title={log.integrityHash}>
                    {log.integrityHash}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
