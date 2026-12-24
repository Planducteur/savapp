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
  ScopedApiKeyItem,
  SecretRotationTarget,
  SecurityPosture,
  SecuritySessionItem,
  SsoConfigInfo,
  SsoStatusInfo,
  SystemLogEntry,
  UserRole,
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

  async rotateSecrets(
    targets: 'all' | SecretRotationTarget[] = 'all'
  ): Promise<{ success: boolean; rotated: SecretRotationTarget[]; security: SecurityPosture; message: string }> {
    return httpClient.json('/api/v1/system/secrets/rotate', {
      method: 'POST',
      body: JSON.stringify({ targets }),
    });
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

  async removeInstaller(): Promise<{ success: boolean; removed: string[]; message: string }> {
    return httpClient.json<{ success: boolean; removed: string[]; message: string }>(
      '/api/v1/system/install/remove-installer',
      { method: 'POST', body: JSON.stringify({}) }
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

  async listSessions(): Promise<SecuritySessionItem[]> {
    const res = await httpClient.json<{ success: boolean; sessions: SecuritySessionItem[] }>('/api/v1/auth/sessions');
    return res.sessions || [];
  },

  async revokeSession(sessionId: string): Promise<{ success: boolean; message: string }> {
    return httpClient.json(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  async listApiKeys(): Promise<ScopedApiKeyItem[]> {
    const res = await httpClient.json<{ success: boolean; apiKeys: ScopedApiKeyItem[] }>('/api/v1/auth/api-keys');
    return res.apiKeys || [];
  },

  async createApiKey(payload: {
    name: string;
    role: UserRole;
    scopes: string[];
    expiresInDays?: number;
  }): Promise<{ success: boolean; apiKey: ScopedApiKeyItem; rawSecretOnce: string }> {
    return httpClient.json('/api/v1/auth/api-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async revokeApiKey(keyId: string): Promise<{ success: boolean; message: string }> {
    return httpClient.json(`/api/v1/auth/api-keys/${encodeURIComponent(keyId)}`, {
      method: 'DELETE',
    });
  },

  async unlockAccount(userId: string): Promise<{ success: boolean; message: string }> {
    return httpClient.json('/api/v1/auth/unlock-account', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  async adminCreateResetLink(userId: string): Promise<{ success: boolean; resetUrl: string; expiresAt: string }> {
    return httpClient.json('/api/v1/auth/admin-reset-link', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  async setup2FA(): Promise<{ success: boolean; secret: string; otpauthUri: string; qrDataUrl: string }> {
    return httpClient.json('/api/v1/auth/2fa/setup', { method: 'POST', body: '{}' });
  },

  async verify2FA(code: string): Promise<{ success: boolean; backupCodes: string[]; message: string }> {
    return httpClient.json('/api/v1/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  async disable2FA(payload: { code?: string; password?: string }): Promise<{ success: boolean; message: string }> {
    return httpClient.json('/api/v1/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getSsoStatus(): Promise<SsoStatusInfo> {
    const res = await httpClient.json<{ success: boolean } & SsoStatusInfo>('/api/v1/auth/sso/status', {
      skipAuth: true,
    });
    return {
      enabled: Boolean(res.enabled),
      providerName: res.providerName || 'SSO OIDC',
      issuerHost: res.issuerHost || '',
    };
  },

  async getSsoConfig(): Promise<SsoConfigInfo> {
    const res = await httpClient.json<{ success: boolean; config: SsoConfigInfo }>('/api/v1/auth/sso/config');
    return res.config;
  },

  async saveSsoConfig(config: {
    enabled: boolean;
    providerName: string;
    issuer: string;
    clientId: string;
    clientSecret?: string;
    redirectUri?: string;
    scopes?: string;
  }): Promise<{ success: boolean; message: string }> {
    return httpClient.json('/api/v1/auth/sso/config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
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
