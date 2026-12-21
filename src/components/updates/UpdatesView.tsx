/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Sparkles, Zap } from 'lucide-react';
import { SyncStorePanel } from '@/src/components/modules-manager/SyncStorePanel';
import { SystemPerformanceSecurityPanel } from './SystemPerformanceSecurityPanel';
import { ForgeUnderlineTabs, ForgeReveal, ForgeTextShimmer } from '@/src/components/ui';

interface UpdatesViewProps {
  onModulesChanged: () => void;
}

export const UpdatesView: React.FC<UpdatesViewProps> = ({ onModulesChanged }) => {
  const [activeTab, setActiveTab] = useState<'updates' | 'security_perf'>('updates');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-xl font-bold tracking-tight">
          <ForgeTextShimmer>Mises à jour &amp; Sécurité</ForgeTextShimmer>
        </h1>
      </div>

      <ForgeUnderlineTabs
        layoutId="updates-view-tabs"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'updates', label: 'Mises à jour', icon: <Sparkles className="w-4 h-4" /> },
          { value: 'security_perf', label: 'Performances & Sécurité', icon: <Zap className="w-4 h-4" /> },
        ]}
      />

      <ForgeReveal key={activeTab}>
        {activeTab === 'updates' ? (
          <SyncStorePanel mode="updates" onModulesChanged={onModulesChanged} />
        ) : (
          <SystemPerformanceSecurityPanel />
        )}
      </ForgeReveal>
    </div>
  );
};
