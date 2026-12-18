/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Sparkles, Zap } from 'lucide-react';
import { SyncStorePanel } from '@/src/components/modules-manager/SyncStorePanel';
import { SystemPerformanceSecurityPanel } from './SystemPerformanceSecurityPanel';

interface UpdatesViewProps {
  onModulesChanged: () => void;
}

export const UpdatesView: React.FC<UpdatesViewProps> = ({ onModulesChanged }) => {
  const [activeTab, setActiveTab] = useState<'updates' | 'security_perf'>('updates');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">
          Mises à jour &amp; Sécurité
        </h1>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('updates')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'updates'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Mises à jour</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('security_perf')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
            activeTab === 'security_perf'
              ? 'border-blue-600 text-blue-600 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span>Performances &amp; Sécurité</span>
        </button>
      </div>

      {activeTab === 'updates' ? (
        <SyncStorePanel mode="updates" onModulesChanged={onModulesChanged} />
      ) : (
        <SystemPerformanceSecurityPanel />
      )}
    </div>
  );
};
