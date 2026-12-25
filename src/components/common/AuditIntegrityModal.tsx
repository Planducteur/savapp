/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  Info,
  Clock,
} from 'lucide-react';
import { api } from '@/src/services/api';
import { AuditChainVerificationReport } from '@/src/utils/sha256';

interface AuditIntegrityModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const REASON_LABELS: Record<
  AuditChainVerificationReport['brokenEntries'][number]['reason'],
  string
> = {
  missing_hash: 'Empreinte manquante',
  previous_hash_mismatch: 'Rupture de chaînage (lien précédent modifié)',
  digest_mismatch: 'Empreinte SHA-256 invalide (données altérées)',
};

export const AuditIntegrityModal: React.FC<AuditIntegrityModalProps> = ({ isOpen, onClose }) => {
  const [report, setReport] = useState<AuditChainVerificationReport | null>(null);

  const runVerification = () => {
    const next = api.verifyAuditIntegrity();
    setReport(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    runVerification();
  }, [isOpen]);

  if (!isOpen || !report) return null;

  const recentLogs = api.getAuditLogs().slice(0, 12);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs">
      <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                report.isValid
                  ? 'bg-emerald-50 border-emerald-200/80 text-emerald-700'
                  : 'bg-rose-50 border-rose-200/80 text-rose-700'
              }`}
            >
              {report.isValid ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Contrôle d’intégrité SHA-256 (Art. 286 CGI)
              </h2>
              <p className="text-xs text-slate-500">
                Vérification cryptographique du chaînage de la piste d’audit caisse &amp; SAV.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* Status Banner */}
          <div
            className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
              report.totalCount === 0
                ? 'bg-slate-50 border-slate-200 text-slate-800'
                : report.isValid
                ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-900'
                : 'bg-rose-50/80 border-rose-200/80 text-rose-900'
            }`}
          >
            <div className="space-y-0.5">
              <div className="text-sm font-bold flex items-center gap-2">
                {report.totalCount === 0 ? (
                  <>
                    <Info className="w-4 h-4 text-slate-500" />
                    <span>Journal d’audit vide</span>
                  </>
                ) : report.isValid ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Chaîne intègre — aucune altération détectée</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                    <span>
                      Rupture d’intégrité — {report.brokenEntries.length} anomalie
                      {report.brokenEntries.length > 1 ? 's' : ''} détectée
                      {report.brokenEntries.length > 1 ? 's' : ''}
                    </span>
                  </>
                )}
              </div>
              <div className="text-[11px] opacity-80 inline-flex items-center gap-1.5">
                <Clock className="w-3 h-3" />
                <span>Vérifié le {new Date(report.checkedAt).toLocaleString('fr-FR')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={runVerification}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-800 border border-slate-200/90 shadow-2xs cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Revérifier</span>
            </button>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">Total événements</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {report.totalCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
              <div className="text-[11px] text-emerald-700">Blocs SHA-256 v2</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                {report.verifiedV2Count}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200/70">
              <div className="text-[11px] text-blue-700">Historiques (pré-v2)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-blue-900 mt-0.5">
                {report.legacyCount}
              </div>
            </div>
            <div
              className={`p-3 rounded-xl border ${
                report.brokenEntries.length > 0
                  ? 'bg-rose-50/70 border-rose-200/80'
                  : 'bg-slate-50/70 border-slate-200/80'
              }`}
            >
              <div
                className={`text-[11px] ${
                  report.brokenEntries.length > 0 ? 'text-rose-700' : 'text-slate-500'
                }`}
              >
                Anomalies
              </div>
              <div
                className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                  report.brokenEntries.length > 0 ? 'text-rose-900' : 'text-slate-900'
                }`}
              >
                {report.brokenEntries.length}
              </div>
            </div>
          </div>

          {/* Broken Entries Detail */}
          {report.brokenEntries.length > 0 && (
            <div className="rounded-xl border border-rose-200/80 overflow-hidden bg-white">
              <div className="px-3.5 py-2 bg-rose-50/70 border-b border-rose-200/80 text-xs font-bold text-rose-900">
                Anomalies détectées
              </div>
              <div className="divide-y divide-rose-100 text-xs">
                {report.brokenEntries.map((err) => (
                  <div key={`${err.id}-${err.reason}`} className="px-3.5 py-2.5 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-rose-900">
                        {err.action}{' '}
                        <span className="font-mono text-[10px] text-rose-600">({err.id})</span>
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(err.timestamp).toLocaleString('fr-FR')}
                      </span>
                    </div>
                    <div className="text-[11px] text-rose-700">{REASON_LABELS[err.reason]}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Events Preview */}
          {recentLogs.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                Derniers événements chaînés ({recentLogs.length} sur {report.totalCount})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-1.5 px-3">Date</th>
                      <th className="py-1.5 px-3">Action</th>
                      <th className="py-1.5 px-3">Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentLogs.map((log) => {
                      const isV2 = log.hashVersion === 'v2' && log.integrityHash.startsWith('sha256:');
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/60">
                          <td className="py-1.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString('fr-FR')}
                          </td>
                          <td className="py-1.5 px-3 text-slate-900 font-medium truncate max-w-[200px]">
                            {log.action}
                          </td>
                          <td className="py-1.5 px-3">
                            <span
                              className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                                isV2
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200/70'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isV2 ? 'SHA-256 v2' : 'Historique'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {report.legacyCount > 0 && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Les {report.legacyCount} événement(s) antérieurs au passage en SHA-256 v2 sont conservés tels quels sans réécriture. Tous les nouveaux événements sont scellés par un vrai chaînage SHA-256 déterministe couvrant l’intégralité de leurs champs.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50/80 border-t border-slate-200 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
