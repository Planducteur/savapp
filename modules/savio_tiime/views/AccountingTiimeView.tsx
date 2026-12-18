/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  SAVTicket,
  SAVModule,
  Invoice,
  AccountingSyncPlatform,
  ModuleDashboardSchema,
} from '@/src/types';
import { api } from '@/src/services/api';
import {
  CheckCircle2,
  RefreshCw,
  PlugZap,
  Save,
  Code,
  FileCheck2,
  Trash2,
} from 'lucide-react';

interface AccountingTiimeViewProps {
  tickets: SAVTicket[];
  onOpenTiimeModal: (ticket: SAVTicket) => void;
  onDataUpdated?: () => void;
}

interface HookWidgetEntry {
  module: SAVModule;
  dashboardView: ModuleDashboardSchema | null;
}

export const AccountingTiimeView: React.FC<AccountingTiimeViewProps> = ({
  onDataUpdated,
}) => {
  const [widgets, setWidgets] = useState<HookWidgetEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedModId, setSelectedModId] = useState<string>('');
  const [configDraft, setConfigDraft] = useState<Record<string, any>>({});
  const [invoices, setInvoices] = useState<Invoice[]>(() => api.getInvoices());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [batchSyncing, setBatchSyncing] = useState(false);

  const loadHookWidgets = useCallback(async (preferredId?: string) => {
    setLoading(true);
    const activeWidgets = await api.getHookWidgets('displayDashboardAccounting');
    setWidgets(activeWidgets);
    setInvoices([...api.getInvoices()]);

    const target =
      activeWidgets.find((w) => w.module.id === (preferredId ?? selectedModId)) ||
      activeWidgets[0];
    setSelectedModId(target ? target.module.id : '');
    setConfigDraft(target ? { ...(target.module.config || {}) } : {});
    setLoading(false);
  }, [selectedModId]);

  useEffect(() => {
    void loadHookWidgets('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedWidget =
    widgets.find((w) => w.module.id === selectedModId) || widgets[0];
  const selectedMod = selectedWidget?.module;
  const schema = selectedWidget?.dashboardView || null;

  const handleSelectActiveModule = (modId: string) => {
    setSelectedModId(modId);
    const next = widgets.find((w) => w.module.id === modId);
    setConfigDraft(next ? { ...(next.module.config || {}) } : {});
    setStatusMessage(null);
  };

  const handleDeactivateModule = (modId: string) => {
    api.toggleModule(modId, false);
    setStatusMessage(null);
    onDataUpdated?.();
    void loadHookWidgets('');
  };

  const handleSaveModuleConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMod) return;
    const cleaned: Record<string, any> = { ...configDraft };
    for (const [k, v] of Object.entries(cleaned)) {
      if (typeof v === 'string') cleaned[k] = v.trim();
    }
    api.updateModuleConfig(selectedMod.id, cleaned);
    onDataUpdated?.();
    void loadHookWidgets(selectedMod.id);
    setStatusMessage(
      `Configuration enregistrée pour ${cleaned.label || selectedMod.name}.`
    );
  };

  const handleClearModuleConfig = () => {
    if (!selectedMod || !schema) return;
    const cleared: Record<string, any> = {};
    for (const field of schema.fields) {
      cleared[field.key] = field.type === 'boolean' ? false : field.type === 'number' ? 0 : '';
    }
    api.updateModuleConfig(selectedMod.id, cleared);
    onDataUpdated?.();
    void loadHookWidgets(selectedMod.id);
    setStatusMessage('Paramètres du module vidés.');
  };

  const handleSyncSingleInvoice = (invoiceId: string) => {
    if (!selectedMod) return;
    const res = api.syncInvoiceToPlatform(invoiceId, selectedMod.id);
    onDataUpdated?.();
    void loadHookWidgets(selectedMod.id);
    setStatusMessage(
      `Facture ${res.invoice.invoiceNumber} synchronisée vers ${res.record.platformLabel} (${res.record.externalId}).`
    );
  };

  const handleBatchSync = () => {
    if (!selectedMod) return;
    setBatchSyncing(true);
    setStatusMessage(null);
    setTimeout(() => {
      const count = api.syncAllPendingInvoicesToPlatform(selectedMod.id);
      setBatchSyncing(false);
      onDataUpdated?.();
      void loadHookWidgets(selectedMod.id);
      setStatusMessage(
        count > 0
          ? `${count} facture(s) synchronisée(s) via ${selectedMod.name}.`
          : `Toutes les factures existantes sont déjà synchronisées.`
      );
    }, 300);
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

  const selectedProvider = (selectedMod?.config?.provider || 'custom') as AccountingSyncPlatform;
  const pendingCount = selectedMod
    ? invoices.filter(
        (inv) =>
          !(inv.externalSyncs || []).some(
            (s) => s.platform === selectedProvider && s.status === 'synced'
          )
      ).length
    : 0;

  return (
    <div className="space-y-6">
      {/* Skeleton Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">
          Facturation Électronique & Synchronisation Plateformes
        </h1>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
          hook: displayDashboardAccounting
        </span>
      </div>

      {/* Pure Skeleton Slot — empty when no module is attached & active */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-400">
          Chargement du point d'accroche module...
        </div>
      ) : widgets.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <PlugZap className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold text-slate-700">
            Aucun module actif attaché
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Cette page est un squelette : activez un module dans « Modules & Hooks » pour injecter son interface et son code ici.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {widgets.length > 1 && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
              <label
                htmlFor="active-hook-module-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Module actif ({widgets.length})
              </label>
              <select
                id="active-hook-module-select"
                value={selectedMod?.id || ''}
                onChange={(e) => handleSelectActiveModule(e.target.value)}
                className="w-full max-w-md p-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
              >
                {widgets.map(({ module: m }) => (
                  <option key={m.id} value={m.id}>
                    {m.config?.label ? `${m.config.label} — ${m.name}` : m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {statusMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {selectedMod && (
            <>
              {/* Module-injected container rendered from /modules/<technicalName>/views/dashboard.json */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <PlugZap className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-bold text-slate-900">
                          {schema?.title || selectedMod.name}
                        </h2>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                          {selectedMod.installPath || `/modules/${selectedMod.technicalName}`} · v{selectedMod.version}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {schema?.subtitle || selectedMod.description}
                      </p>
                    </div>
                  </div>


                </div>

                {schema && schema.fields.length > 0 && (
                  <form
                    onSubmit={handleSaveModuleConfig}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                      {schema.fields
                        .filter((f) => f.type !== 'boolean')
                        .map((field) => (
                          <div key={field.key}>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              {field.label}
                            </label>
                            <input
                              type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'}
                              value={configDraft[field.key] ?? ''}
                              onChange={(e) =>
                                setConfigDraft((prev) => ({
                                  ...prev,
                                  [field.key]:
                                    field.type === 'number' ? Number(e.target.value) : e.target.value,
                                }))
                              }
                              placeholder={field.placeholder || ''}
                              className={`w-full p-2 rounded-lg border border-slate-300 bg-white text-xs ${
                                field.mono ? 'font-mono' : ''
                              }`}
                            />
                          </div>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-4">
                        {schema.fields
                          .filter((f) => f.type === 'boolean')
                          .map((field) => (
                            <label
                              key={field.key}
                              className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(configDraft[field.key])}
                                onChange={(e) =>
                                  setConfigDraft((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.checked,
                                  }))
                                }
                                className="rounded border-slate-300 text-blue-600"
                              />
                              <span>{field.label}</span>
                            </label>
                          ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleClearModuleConfig}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 rounded-lg text-xs font-medium transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Vider</span>
                        </button>
                        <button
                          type="submit"
                          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Enregistrer</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {schema?.capabilities?.invoiceSync && (
                <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-slate-700" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Synchronisation des factures ({configDraft.label || selectedMod.name})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-500 font-mono">
                      {invoices.length - pendingCount}/{invoices.length} synchronisée(s)
                    </span>
                  </div>

                  {invoices.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                      Aucune facture à synchroniser.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-lg overflow-x-auto">
                      <table className="w-full text-left text-xs font-mono tabular-nums">
                        <thead className="bg-slate-50 text-slate-600 font-sans font-semibold border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-3">N° Facture</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3 font-sans">Client</th>
                            <th className="py-2.5 px-3 text-right">Total TTC</th>
                            <th className="py-2.5 px-3 font-sans">Statut</th>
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
                                <td className="py-2.5 px-3 text-slate-500 text-[11px]">
                                  {new Date(inv.date).toLocaleDateString('fr-FR')}
                                </td>
                                <td className="py-2.5 px-3 font-sans text-slate-800">
                                  {inv.clientName}
                                </td>
                                <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                  {inv.totalTTC.toFixed(2)} €
                                </td>
                                <td className="py-2.5 px-3 font-sans">
                                  {syncedOnSelected ? (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold"
                                      title={`Réf. ${syncedOnSelected.externalId}`}
                                    >
                                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                      Synchronisée
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">En attente</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right font-sans">
                                  <div className="inline-flex items-center gap-1.5">
                                    {schema?.capabilities?.facturXXml && (
                                      <button
                                        type="button"
                                        onClick={() => handleDownloadFacturX(inv)}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md"
                                        title="Télécharger XML Factur-X EN 16931"
                                      >
                                        <Code className="w-3 h-3" />
                                        <span>XML</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleSyncSingleInvoice(inv.id)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                                        syncedOnSelected
                                          ? 'text-emerald-800 bg-white border-emerald-300 hover:bg-emerald-50'
                                          : 'text-white bg-slate-900 border-slate-900 hover:bg-slate-800'
                                      }`}
                                    >
                                      <RefreshCw className="w-3 h-3" />
                                      <span>{syncedOnSelected ? 'Re-synchro' : 'Synchroniser'}</span>
                                    </button>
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
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
