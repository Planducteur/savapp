/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_ACCESS_TTL_MIN = 10;
export const MIN_ACCESS_TTL_MIN = 5;
export const MAX_ACCESS_TTL_MIN = 120;

export const COMMON_SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'X-XSS-Protection': '0',
  'X-SAVIO-NF525-Compliance': 'STRICT-ENFORCED',
});

export const CORS_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
export const CORS_ALLOW_HEADERS =
  'Content-Type, Authorization, X-CSRF-Token, X-API-Key, X-Install-Token, X-Tracking-Token';

export const PROD_CSP_DIRECTIVES: ReadonlyArray<string> = Object.freeze([
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://recherche-entreprises.api.gouv.fr",
]);

export const DEV_CSP_DIRECTIVES: ReadonlyArray<string> = Object.freeze([
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' ws: wss: https://recherche-entreprises.api.gouv.fr",
]);

export function buildCspHeader(opts: { isProduction: boolean; frameAncestors: string }): string {
  const base = opts.isProduction ? PROD_CSP_DIRECTIVES : DEV_CSP_DIRECTIVES;
  return `${base.join('; ')}; ${opts.frameAncestors};`;
}
