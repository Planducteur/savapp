/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const LEGACY_AUTH_TOKEN_KEY = 'savapp_auth_token_v1';
const LEGACY_CSRF_TOKEN_KEY = 'savapp_csrf_token_v1';
const LEGACY_SESSION_TOKEN_KEY = 'savapp_auth_token_session';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface HttpClientOptions extends RequestInit {
  skipAuth?: boolean;
  skipCsrf?: boolean;
  dbConfigHeader?: Record<string, any> | null;
}

class HttpClientService {
  private authToken: string | null = null;
  private csrfToken: string | null = null;
  private csrfPromise: Promise<string | null> | null = null;
  private refreshPromise: Promise<{ token: string | null; user?: any } | null> | null = null;
  private usePhpFallback = false;

  private toPhpApiUrl(url: string): string | null {
    if (!url.startsWith('/api/v1/')) return null;
    const rest = url.slice('/api/v1/'.length);
    const qIdx = rest.indexOf('?');
    const route = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
    const qs = qIdx >= 0 ? rest.slice(qIdx + 1) : '';
    return `./api/index.php?route=${encodeURIComponent(route)}${qs ? '&' + qs : ''}`;
  }

  private isHtmlOr404(res: Response): boolean {
    if (res.status === 404) return true;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return ct.includes('text/html');
  }

  private async fetchWithPhpFallback(url: string, init: RequestInit): Promise<Response> {
    const phpUrl = this.toPhpApiUrl(url);
    if (this.usePhpFallback && phpUrl) {
      return fetch(phpUrl, init);
    }
    const res = await fetch(url, init);
    if (phpUrl && this.isHtmlOr404(res)) {
      this.usePhpFallback = true;
      return fetch(phpUrl, init);
    }
    return res;
  }

  constructor() {
    this.wipeBrowserTokenStorage();
  }

  private wipeBrowserTokenStorage(): void {
    try {
      localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
      localStorage.removeItem(LEGACY_CSRF_TOKEN_KEY);
      localStorage.removeItem('savapp_auth_token');
    } catch {
      // ignore storage restrictions
    }
    try {
      sessionStorage.removeItem(LEGACY_SESSION_TOKEN_KEY);
    } catch {
      // ignore storage restrictions
    }
  }

  getAuthToken(): string | null {
    return this.authToken;
  }

  setAuthToken(token: string | null): void {
    this.authToken = token;
    if (!token) {
      this.wipeBrowserTokenStorage();
    }
  }

  getCsrfToken(): string | null {
    return this.csrfToken;
  }

  setCsrfToken(token: string | null): void {
    this.csrfToken = token;
  }

  clearSessionTokens(): void {
    this.authToken = null;
    this.csrfToken = null;
    this.wipeBrowserTokenStorage();
  }

  async safeParseJson<T = any>(res: Response): Promise<T | null> {
    try {
      const text = await res.text();
      if (!text) return null;
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  async refreshAccessToken(): Promise<{ token: string | null; user?: any } | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    this.refreshPromise = (async () => {
      try {
        const res = await fetch('/api/v1/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (!res.ok) return null;
        const data = await this.safeParseJson<{ success?: boolean; token?: string; csrfToken?: string; user?: any }>(res);
        if (data?.success && (data?.token || data?.user)) {
          if (data.token) {
            this.setAuthToken(String(data.token));
          } else {
            this.setAuthToken(null);
          }
          if (data.csrfToken) {
            this.setCsrfToken(String(data.csrfToken));
          }
          return { token: data.token ? String(data.token) : null, user: data.user };
        }
        return null;
      } catch {
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }

  async ensureCsrfToken(forceRefresh = false, skipAuth = false): Promise<string | null> {
    const existing = this.getCsrfToken();
    const existingMode = existing ? existing.split('.')[2] : null;
    const hasBearer = Boolean(!skipAuth && this.getAuthToken());

    if (!forceRefresh && existing) {
      if (skipAuth && existingMode === 'u') {
        // Need an anonymous/same-origin CSRF token when Authorization is intentionally skipped
      } else if (hasBearer && existingMode && existingMode !== 'u') {
        // Refresh to user-bound CSRF token when authenticated
      } else {
        return existing;
      }
    }
    if (this.csrfPromise && !forceRefresh && !(skipAuth && existingMode === 'u')) {
      return this.csrfPromise;
    }

    this.csrfPromise = (async () => {
      try {
        const headers: Record<string, string> = {};
        if (!skipAuth) {
          const token = this.getAuthToken();
          if (token) headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await this.fetchWithPhpFallback('/api/v1/auth/csrf', {
          method: 'GET',
          credentials: 'include',
          headers,
        });
        if (!res.ok) return null;
        const data = await this.safeParseJson<{ csrfToken?: string }>(res);
        if (data?.csrfToken) {
          this.setCsrfToken(String(data.csrfToken));
          return this.csrfToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.csrfPromise = null;
      }
    })();

    return this.csrfPromise;
  }

  private isAuthRefreshExcludedUrl(url: string): boolean {
    return (
      url.includes('/api/v1/auth/login') ||
      url.includes('/api/v1/auth/refresh') ||
      url.includes('/api/v1/auth/2fa/challenge') ||
      url.includes('/api/v1/auth/magic-link/') ||
      url.includes('/api/v1/auth/password-reset/') ||
      url.includes('/api/v1/auth/sso/') ||
      url.includes('/api/v1/auth/passkey-login') ||
      url.includes('/api/v1/auth/logout')
    );
  }

  async request(url: string, options: HttpClientOptions = {}, _retriedRefresh = false): Promise<Response> {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    const skipAuth = Boolean(options.skipAuth);

    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const isBinary =
      typeof ArrayBuffer !== 'undefined' &&
      (options.body instanceof ArrayBuffer || ArrayBuffer.isView(options.body) || options.body instanceof Blob);

    if (!isFormData && !isBinary && options.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    if (!skipAuth) {
      const token = this.getAuthToken();
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    if (!options.skipCsrf && !SAFE_METHODS.has(method)) {
      let csrf = await this.ensureCsrfToken(false, skipAuth);
      if (!csrf) {
        csrf = await this.ensureCsrfToken(true, skipAuth);
      }
      if (csrf) {
        headers.set('X-CSRF-Token', csrf);
      }
    }

    if (options.dbConfigHeader && !headers.has('X-savapp-CONFIG')) {
      headers.set('X-savapp-CONFIG', JSON.stringify(options.dbConfigHeader));
    }

    const res = await this.fetchWithPhpFallback(url, {
      credentials: options.credentials || 'include',
      ...options,
      method,
      headers,
    });

    // If CSRF expired or server restarted with new ephemeral secret, refresh once automatically
    if (res.status === 403 && !options.skipCsrf && !SAFE_METHODS.has(method)) {
      try {
        const cloned = res.clone();
        const errPayload = await this.safeParseJson<{ code?: string }>(cloned);
        if (errPayload?.code === 'CSRF_INVALID' || errPayload?.code === 'CSRF_MISSING') {
          const freshCsrf = await this.ensureCsrfToken(true, skipAuth);
          if (freshCsrf) {
            headers.set('X-CSRF-Token', freshCsrf);
            return this.fetchWithPhpFallback(url, {
              credentials: options.credentials || 'include',
              ...options,
              method,
              headers,
            });
          }
        }
      } catch {
        // non-json error response
      }
    }

    if (
      res.status === 401 &&
      !skipAuth &&
      !_retriedRefresh &&
      !this.isAuthRefreshExcludedUrl(url)
    ) {
      const refreshed = await this.refreshAccessToken();
      if (refreshed && (refreshed.token || refreshed.user)) {
        const retryHeaders = new Headers(options.headers || {});
        if (!isFormData && !isBinary && options.body !== undefined && !retryHeaders.has('Content-Type')) {
          retryHeaders.set('Content-Type', 'application/json');
        }
        if (refreshed.token) {
          retryHeaders.set('Authorization', `Bearer ${refreshed.token}`);
        }
        if (!options.skipCsrf && !SAFE_METHODS.has(method) && this.getCsrfToken()) {
          retryHeaders.set('X-CSRF-Token', this.getCsrfToken()!);
        }
        return this.request(url, { ...options, headers: retryHeaders }, true);
      }
    }

    if (
      res.status === 401 &&
      !options.skipAuth &&
      !url.includes('/api/v1/auth/login') &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('savapp:auth-expired'));
    } else if ((res.status === 400 || res.status === 503) && typeof window !== 'undefined') {
      try {
        const cloned = res.clone();
        const errPayload = await this.safeParseJson<{ code?: string }>(cloned);
        if (errPayload?.code === 'NO_DB') {
          window.dispatchEvent(new CustomEvent('savapp:auth-expired'));
        }
      } catch {
        // ignore
      }
    }

    return res;
  }

  async json<T = any>(url: string, options: HttpClientOptions = {}): Promise<T> {
    const res = await this.request(url, options);
    const data = (await this.safeParseJson<any>(res)) || {};
    if (!res.ok) {
      const msg =
        (typeof data?.message === 'string' && data.message) ||
        (typeof data?.error === 'string' && data.error) ||
        (typeof data?.error?.message === 'string' && data.error.message) ||
        `Erreur HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data as T;
  }
}

export const httpClient = new HttpClientService();
