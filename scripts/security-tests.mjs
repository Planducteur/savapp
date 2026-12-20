#!/usr/bin/env node
/**
 * Automated security verification suite for SAV.IO:
 * - Public vs admin access control
 * - CSRF negative & positive checks on mutating routes
 * - Default mode: no bearer/access/refresh tokens returned in JSON bodies
 * - Security headers & strict CORS deny-by-default
 * - .htaccess vs Node CSP policy drift check
 * - Git hygiene check (no committed .env / keyring / install token / dist)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const BASE_URL = (process.env.SAVIO_TEST_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const ROOT = process.cwd();

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}\n        ${err?.message || err}`);
  }
}

async function req(urlPath, opts = {}) {
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    redirect: 'manual',
    ...opts,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, status: res.status, headers: res.headers, text, json };
}

function getSetCookies(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

function cookieHeaderFrom(headers) {
  return getSetCookies(headers)
    .map((c) => c.split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function assertNoJsonTokens(json, label) {
  if (!json || typeof json !== 'object') return;
  for (const key of ['token', 'accessToken', 'refreshToken', 'jwt']) {
    assert.equal(key in json, false, `${label} must not expose "${key}" in JSON response`);
  }
}

async function run() {
  console.log(`\nRunning SAV.IO security verification against ${BASE_URL}\n`);

  // 1. Minimal public health
  await test('GET /api/health returns minimal { status: "ok" }', async () => {
    const r = await req('/api/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { status: 'ok' });
  });

  await test('GET /api/v1/health returns minimal { status: "ok" }', async () => {
    const r = await req('/api/v1/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { status: 'ok' });
  });

  // 2. Protected admin / recon endpoints deny unauthenticated access (or fail closed with NO_DB in pre-install)
  const dbStatusResp = await req('/api/v1/database/status');
  const isPreInstallBootstrap =
    dbStatusResp.status === 200 &&
    dbStatusResp.json?.connected === false &&
    dbStatusResp.json?.configured === false &&
    dbStatusResp.json?.hasUsers === false;

  await test('GET /api/v1/database/status leaks no internal DB credentials or host details', async () => {
    if (isPreInstallBootstrap) {
      for (const key of ['host', 'port', 'database', 'user', 'password', 'engine', 'prefix']) {
        assert.equal(key in (dbStatusResp.json || {}), false, `Must not leak "${key}" in pre-install status`);
      }
      return;
    }
    assert.ok([401, 403, 503].includes(dbStatusResp.status), `Expected 401/403/503, got ${dbStatusResp.status}`);
  });

  await test('GET /api/v1/system/prerequisites protects runtime version when unauthenticated', async () => {
    const r = await req('/api/v1/system/prerequisites');
    if (isPreInstallBootstrap) {
      assert.equal(r.status, 200);
      assert.equal(r.json?.checks?.node?.version, undefined, 'Must not expose Node patch version pre-install');
      return;
    }
    assert.ok([401, 403, 503].includes(r.status), `Expected 401/403/503, got ${r.status}`);
  });

  for (const endpoint of [
    '/api/v1/system/architecture',
    '/api/v1/modules',
    '/api/v1/project/info',
    '/api/v1/hooks/displayHome',
  ]) {
    await test(`GET ${endpoint} denies unauthenticated access or fails closed (NO_DB)`, async () => {
      const r = await req(endpoint);
      if (isPreInstallBootstrap && r.status === 400 && r.json?.code === 'NO_DB') {
        assert.equal(r.json?.success, false);
        return;
      }
      assert.ok([401, 403, 503].includes(r.status), `Expected 401/403/503, got ${r.status}`);
    });
  }

  // 3. CSRF negative & positive tests + install routes auth boundary
  let csrfToken = '';
  let csrfCookie = '';

  await test('GET /api/v1/auth/csrf issues a CSRF token', async () => {
    const r = await req('/api/v1/auth/csrf');
    assert.equal(r.status, 200);
    assert.equal(typeof r.json?.csrfToken, 'string');
    assert.ok(r.json.csrfToken.length >= 20);
    csrfToken = r.json.csrfToken;
    csrfCookie = cookieHeaderFrom(r.headers);
  });

  for (const route of [
    '/api/v1/database/unlock-install',
    '/api/v1/database/abort-install',
    '/api/v1/system/cache/clear',
    '/api/v1/tickets/SAV-0001/tracking-token',
  ]) {
    await test(`POST ${route} rejects missing CSRF token`, async () => {
      const r = await req(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.ok(
        [401, 403].includes(r.status),
        `Expected 401/403 without CSRF, got ${r.status}`
      );
    });

    await test(`POST ${route} rejects forged CSRF token`, async () => {
      const r = await req(route, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': '0.deadbeef.s.forgedsignature',
        },
        body: '{}',
      });
      assert.ok(
        [401, 403].includes(r.status),
        `Expected 401/403 with forged CSRF, got ${r.status}`
      );
    });
  }

  await test('POST /api/v1/database/unlock-install with valid CSRF still denies unauthenticated caller', async () => {
    const r = await req('/api/v1/database/unlock-install', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
      body: '{}',
    });
    assert.ok([401, 403].includes(r.status), `Expected 401/403, got ${r.status}`);
    assert.notEqual(r.json?.code, 'CSRF_INVALID');
    assert.notEqual(r.json?.code, 'CSRF_MISSING');
  });

  await test('POST /api/v1/database/abort-install with valid CSRF still denies caller without install token', async () => {
    const r = await req('/api/v1/database/abort-install', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
      body: '{}',
    });
    assert.ok([401, 403, 503].includes(r.status), `Expected 401/403/503, got ${r.status}`);
    assert.notEqual(r.json?.code, 'CSRF_INVALID');
    assert.notEqual(r.json?.code, 'CSRF_MISSING');
  });

  await test('Positive CSRF check on POST /api/v1/auth/login passes CSRF middleware and returns no token in JSON', async () => {
    const r = await req('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
      body: JSON.stringify({ email: 'nobody@invalid.local', password: 'WrongPassword123!' }),
    });
    assert.notEqual(r.json?.code, 'CSRF_INVALID', 'Valid CSRF token should pass CSRF check');
    assert.notEqual(r.json?.code, 'CSRF_MISSING', 'Valid CSRF token should pass CSRF check');
    assertNoJsonTokens(r.json, 'POST /api/v1/auth/login');
  });

  // 4. Default mode: no JSON access/refresh tokens exposed
  await test('POST /api/v1/auth/refresh exposes no token in JSON when unauthenticated', async () => {
    const r = await req('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assertNoJsonTokens(r.json, 'POST /api/v1/auth/refresh');
  });

  await test('GET /api/v1/auth/session exposes no token in JSON', async () => {
    const r = await req('/api/v1/auth/session');
    assertNoJsonTokens(r.json, 'GET /api/v1/auth/session');
  });

  // 5. Security headers & CORS
  await test('Security headers are present on API responses', async () => {
    const r = await req('/api/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(r.headers.get('content-security-policy'), 'CSP header must be set');
    assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(r.headers.get('x-powered-by'), null);
  });

  await test('Strict CORS denies unknown cross-origin OPTIONS preflight with 403', async () => {
    const r = await req('/api/v1/auth/csrf', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  });

  // 6. Tracking token authz & non-reflection
  await test('POST /api/v1/tickets/:code/tracking-token denies unauthenticated caller or fails closed (NO_DB)', async () => {
    const r = await req('/api/v1/tickets/SAV-TEST1/tracking-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
      body: '{}',
    });
    const ok = [401, 403, 503].includes(r.status) || (isPreInstallBootstrap && r.status === 400 && r.json?.code === 'NO_DB');
    assert.ok(ok, `Expected 401/403/503 (or NO_DB pre-install), got ${r.status}`);
  });

  await test('DELETE /api/v1/tickets/:code/tracking-token denies unauthenticated caller or fails closed (NO_DB)', async () => {
    const r = await req('/api/v1/tickets/SAV-TEST1/tracking-token', {
      method: 'DELETE',
      headers: {
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
    });
    const ok = [401, 403, 503].includes(r.status) || (isPreInstallBootstrap && r.status === 400 && r.json?.code === 'NO_DB');
    assert.ok(ok, `Expected 401/403/503 (or NO_DB pre-install), got ${r.status}`);
  });

  await test('GET /api/v1/public/track/SAV-NONEXISTENT-9999 does not reflect code on miss', async () => {
    const marker = 'SAV-NONEXISTENT-9999';
    const r = await req(`/api/v1/public/track/${marker}`);
    assert.ok([403, 404, 503].includes(r.status), `Expected 403/404/503, got ${r.status}`);
    assert.equal(r.text.includes(marker), false, 'Error response must not reflect raw ticket code');
  });

  // 7. Policy drift check (.htaccess vs server/config/securityPolicy.ts)
  await test('.htaccess production CSP directives stay aligned with server/config/securityPolicy.ts', async () => {
    const htaccess = fs.readFileSync(path.join(ROOT, '.htaccess'), 'utf8');
    const policyTs = fs.readFileSync(path.join(ROOT, 'server', 'config', 'securityPolicy.ts'), 'utf8');
    const expectedDirectives = [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://recherche-entreprises.api.gouv.fr",
    ];
    for (const dir of expectedDirectives) {
      assert.ok(policyTs.includes(dir), `securityPolicy.ts missing directive: ${dir}`);
      assert.ok(htaccess.includes(dir), `.htaccess missing aligned directive: ${dir}`);
    }
    assert.ok(htaccess.includes("frame-ancestors 'self'"), '.htaccess must enforce frame-ancestors self');
    assert.ok(htaccess.includes('X-Frame-Options "SAMEORIGIN"'), '.htaccess must enforce SAMEORIGIN');
  });

  // 8. Git hygiene check (if inside a git repo)
  await test('Git does not track .env, keyring, install-unlock token, or dist/', async () => {
    let tracked = '';
    try {
      tracked = execSync('git ls-files', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return; // Skip if not in a git repository
    }
    const files = tracked.split(/\r?\n/).filter(Boolean);
    const forbidden = files.filter(
      (f) =>
        f === '.env' ||
        (f.startsWith('.env.') && f !== '.env.example') ||
        f === 'config/secrets-keyring.json' ||
        f === 'config/install-unlock.token' ||
        f.startsWith('dist/')
    );
    assert.deepEqual(forbidden, [], `Sensitive/build artifacts must not be tracked: ${forbidden.join(', ')}`);
  });

  console.log(`\nSecurity suite finished: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
