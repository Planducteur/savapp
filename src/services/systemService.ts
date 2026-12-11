/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CacheStats,
  Client,
  IntegrityReport,
  InventoryItem,
  PaginatedResult,
  SAVTicket,
  SecurityPosture,
  SystemLogEntry,
} from '../types';
import { httpClient } from './httpClient';

export const systemService = {
  async getCacheStats(): Promise<CacheStats> {
    const res = await httpClient.json<{ success: boolean; cache: CacheStats }>('/api/v1/system/cache');
    return res.cache;
  },

  async clearCache(): Promise<{
    removedMemory: number;
    removedDiskFiles: number;
    clearedAt: string;
    cache: CacheStats;
    message: string;
  }> {
    return httpClient.json('/api/v1/system/cache/clear', { method: 'POST' });
  },

  async updateCacheConfig(config: { enabled?: boolean; defaultTtlSec?: number; env?: 'prod' | 'dev' }): Promise<CacheStats> {
    const res = await httpClient.json<{ success: boolean; cache: CacheStats }>('/api/v1/system/cache/config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
    return res.cache;
  },

  async getLogs(params: {
    channel?: 'all' | 'app' | 'security' | 'sql';
    level?: 'all' | 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<SystemLogEntry>> {
    const qs = new URLSearchParams();
    if (params.channel && params.channel !== 'all') qs.set('channel', params.channel);
    if (params.level && params.level !== 'all') qs.set('level', params.level);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return httpClient.json<PaginatedResult<SystemLogEntry> & { success: boolean }>(
      `/api/v1/system/logs${query ? `?${query}` : ''}`
    );
  },

  async clearLogs(channel: 'all' | 'app' | 'security' | 'sql' = 'all'): Promise<{ cleared: number; message: string }> {
    return httpClient.json(`/api/v1/system/logs?channel=${encodeURIComponent(channel)}`, {
      method: 'DELETE',
    });
  },

  async getIntegrityReport(refresh = false): Promise<IntegrityReport> {
    const res = await httpClient.json<{ success: boolean; report: IntegrityReport }>(
      `/api/v1/system/integrity${refresh ? '?refresh=1' : ''}`
    );
    return res.report;
  },

  async rebuildIntegrityBaseline(): Promise<{ filesCount: number; report: IntegrityReport; message: string }> {
    return httpClient.json('/api/v1/system/integrity/baseline', { method: 'POST' });
  },

  async getSecurityPosture(): Promise<SecurityPosture> {
    const res = await httpClient.json<{ success: boolean; security: SecurityPosture }>('/api/v1/system/security-status');
    return res.security;
  },

  async setInstallLock(locked: boolean): Promise<{ security: SecurityPosture; message: string }> {
    return httpClient.json<{ success: boolean; security: SecurityPosture; message: string }>(
      '/api/v1/system/install-lock',
      {
        method: 'POST',
        body: JSON.stringify({ locked }),
      }
    );
  },

  async resetRateLimits(): Promise<{ cleared: number; security: SecurityPosture; message: string }> {
    return httpClient.json<{ success: boolean; cleared: number; security: SecurityPosture; message: string }>(
      '/api/v1/system/rate-limit/reset',
      { method: 'POST' }
    );
  },

  async testWebhookAntiReplay(): Promise<{
    success: boolean;
    security: SecurityPosture;
    results: { validAccepted: boolean; replayBlockedCode?: string; expiredBlockedCode?: string };
    message: string;
  }> {
    return httpClient.json('/api/v1/system/crypto/webhook-test', { method: 'POST' });
  },

  async getTicketsPage(params: {
    page?: number;
    limit?: number;
    status?: string;
    search?: string;
    dbConfig?: Record<string, any> | null;
  }): Promise<PaginatedResult<SAVTicket>> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status', params.status);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    return httpClient.json(`/api/v1/tickets?${qs.toString()}`, {
      dbConfigHeader: params.dbConfig || undefined,
    });
  },

  async getClientsPage(params: {
    page?: number;
    limit?: number;
    search?: string;
    dbConfig?: Record<string, any> | null;
  }): Promise<PaginatedResult<Client>> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search?.trim()) qs.set('search', params.search.trim());
    return httpClient.json(`/api/v1/clients?${qs.toString()}`, {
      dbConfigHeader: params.dbConfig || undefined,
    });
  },

  async getInventoryPage(params: {
    page?: number;
    limit?: number;
    category?: string;
    search?: string;
    dbConfig?: Record<string, any> | null;
  }): Promise<PaginatedResult<InventoryItem>> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.category) qs.set('category', params.category);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    return httpClient.json(`/api/v1/inventory?${qs.toString()}`, {
      dbConfigHeader: params.dbConfig || undefined,
    });
  },
};
