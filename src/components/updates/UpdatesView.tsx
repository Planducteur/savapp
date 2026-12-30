/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { RefreshCw, Zap } from 'lucide-react';
import { SyncStorePanel } from '@/src/components/modules-manager/SyncStorePanel';
import { SystemPerformanceSecurityPanel } from './SystemPerformanceSecurityPanel';
import { ForgeUnderlineTabs, ForgeReveal } from '@/src/components/ui';
import { PageHeader } from '@/src/components/common/PageHeader';

interface UpdatesViewProps {
  onModulesChanged: () => void;
}

export const UpdatesView: React.FC<UpdatesViewProps> = ({ onModulesChanged }) => {
  const [activeTab, setActiveTab] = useState<'updates' | 'security_perf'>('updates');

  return (
    <div className="space-y-6">
      <PageHeader tab="updates" />

      <ForgeUnderlineTabs
        layoutId="updates-view-tabs"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { value: 'updates', label: 'Mises à jour', icon: <RefreshCw className="w-4 h-4" /> },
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
