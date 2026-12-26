#!/usr/bin/env node
/**
 * Automated security verification suite for sav.app:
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

const BASE_URL = (process.env.savapp_TEST_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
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
  console.log(`\nRunning sav.app security verification against ${BASE_URL}\n`);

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

  await test('Strict CORS denies unknown cross-origin GET /api request with 403', async () => {
    const r = await req('/api/v1/auth/csrf', {
      method: 'GET',
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(r.status, 403);
    assert.equal(r.json?.code, 'CORS_FORBIDDEN');
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  });

  await test('Strict CORS denies unknown cross-origin POST /api request with 403', async () => {
    const r = await req('/api/v1/auth/login', {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    assert.equal(r.status, 403);
    assert.equal(r.json?.code, 'CORS_FORBIDDEN');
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

  await test('GET /api/v1/public/track/SAV-NONEXISTENT-9999 does not reflect code on miss and sends no-store', async () => {
    const marker = 'SAV-NONEXISTENT-9999';
    const r = await req(`/api/v1/public/track/${marker}`);
    assert.ok([403, 404, 503].includes(r.status), `Expected 403/404/503, got ${r.status}`);
    assert.equal(r.text.includes(marker), false, 'Error response must not reflect raw ticket code');
    assert.equal(r.headers.get('cache-control'), 'no-store', '/api/v1/public/track/:code must send Cache-Control: no-store');
    assert.equal(r.headers.get('pragma'), 'no-cache', '/api/v1/public/track/:code must send Pragma: no-cache');
  });

  await test('Tracking token is required by default, rejects ?t= query strings, and backfills existing tickets', async () => {
    const pubCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'PublicController.ts'), 'utf8');
    assert.ok(
      pubCtrl.includes("process.env.savapp_TRACK_REQUIRE_TOKEN !== 'false' || Boolean(storedHash)"),
      'PublicController must require tracking token by default'
    );
    assert.equal(pubCtrl.includes('req.query?.t'), false, 'PublicController must not accept tracking token via ?t= query parameter');
    assert.ok(pubCtrl.includes('#t='), 'Issued trackingPath must use URL fragment #t= instead of query string');
    assert.equal(pubCtrl.includes('&t='), false, 'Issued trackingPath must not pass token in query string');

    const trackView = fs.readFileSync(path.join(ROOT, 'src', 'components', 'customer', 'PublicTrackingView.tsx'), 'utf8');
    assert.equal(
      trackView.includes("URLSearchParams(window.location.search).get('t')"),
      false,
      'PublicTrackingView must not read tracking token from query string'
    );
    assert.ok(trackView.includes('window.location.hash'), 'PublicTrackingView must read tracking token from URL fragment');

    const dbMgr = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'DatabaseManager.ts'), 'utf8');
    assert.ok(dbMgr.includes('backfillMissingTrackingTokens'), 'DatabaseManager must backfill tracking_token_hash for existing tickets');

    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    assert.ok(envExample.includes('savapp_TRACK_REQUIRE_TOKEN="true"'), '.env.example must default savapp_TRACK_REQUIRE_TOKEN to true');
  });

  // 7. Policy drift & .htaccess hardening check
  await test('.htaccess production CSP and blocking rules stay aligned', async () => {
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
    for (const token of ['git', 'github', 'agents', 'claude', 'codex', 'opencode', 'impeccable', 'scripts', 'graphify-out', 'secrets-keyring', 'Dockerfile']) {
      assert.ok(htaccess.includes(token), `.htaccess must block ${token}`);
    }
  });

  await test('Legacy standalone bridge auth removed and PHP login gated with lockout/MFA parity', async () => {
    const bridgePhp = fs.readFileSync(path.join(ROOT, 'public', 'savapp_api.php'), 'utf8');
    assert.equal(bridgePhp.includes('standaloneRequireAdminBearer'), false, 'Legacy custom HMAC auth must be removed');
    assert.equal(bridgePhp.includes('getStandalonePDO'), false, 'Legacy standalone SQL probe must be removed');

    const apiPhp = fs.readFileSync(path.join(ROOT, 'api', 'index.php'), 'utf8');
    assert.ok(apiPhp.includes("getenv('savapp_ENABLE_PHP_LOGIN') === 'false'"), 'PHP login must support explicit opt-out via savapp_ENABLE_PHP_LOGIN=false');
    assert.ok(apiPhp.includes('ACCOUNT_LOCKED'), 'PHP login must enforce account lockout');
    assert.ok(apiPhp.includes('MFA_REQUIRED'), 'PHP login must block password-only bypass when 2FA is active');
  });

  await test('Sensitive API endpoints return Cache-Control: no-store and cap auth body size', async () => {
    for (const p of ['/api/v1/auth/csrf', '/api/v1/auth/session', '/api/v1/database/status']) {
      const r = await req(p);
      assert.equal(r.headers.get('cache-control'), 'no-store', `${p} must send Cache-Control: no-store`);
    }
    const bigBody = JSON.stringify({ email: 'a@b.local', password: 'x'.repeat(40000) });
    const bigResp = await req('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigBody,
    });
    assert.equal(bigResp.status, 413, `Expected 413 for oversized auth payload, got ${bigResp.status}`);
  });

  await test('Logger redacts tokens/keys/URL fragments with retention and prod config guard is wired', async () => {
    const loggerSrc = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'Logger.ts'), 'utf8');
    assert.ok(loggerSrc.includes('MAX_LOG_BACKUPS'), 'Logger must rotate multiple backups');
    assert.ok(loggerSrc.includes('MAX_LOG_AGE_MS'), 'Logger must enforce age-based retention');
    assert.ok(loggerSrc.includes('reset_token'), 'Logger must mask reset_token fragments');
    assert.ok(loggerSrc.includes('Bearer'), 'Logger must mask Bearer headers');

    const entrySrc = fs.readFileSync(path.join(ROOT, 'server', 'server-entry.ts'), 'utf8');
    assert.ok(entrySrc.includes('assertSafeProductionConfig'), 'server-entry must call assertSafeProductionConfig');
    assert.ok(entrySrc.includes('globalApiLimiter'), 'server-entry must mount global /api rate limiter');
  });

  await test('Arbitrary project_install_zip deployment is removed in both PHP and Node/TS', async () => {
    const apiPhp = fs.readFileSync(path.join(ROOT, 'api', 'index.php'), 'utf8');
    assert.ok(apiPhp.includes('PROJECT_DEPLOY_REMOVED'), 'api/index.php must disable project_install_zip with PROJECT_DEPLOY_REMOVED');
    const projIdx = apiPhp.indexOf("case 'project_install_zip':");
    const nextCaseIdx = apiPhp.indexOf("case 'clients':", projIdx);
    const projBlock = projIdx >= 0 && nextCaseIdx > projIdx ? apiPhp.slice(projIdx, nextCaseIdx) : '';
    assert.ok(projBlock.length > 0, 'project_install_zip case must exist as a 410 tombstone');
    assert.equal(projBlock.includes('copy('), false, 'project_install_zip must not copy any files');
    assert.equal(projBlock.includes('savapp_extract_to_unpack'), false, 'project_install_zip must not extract any ZIP');

    const modCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'ModulesProjectController.ts'), 'utf8');
    assert.ok(modCtrl.includes('PROJECT_DEPLOY_REMOVED'), 'ModulesProjectController must retire /api/v1/project/install-zip');
    assert.equal(modCtrl.includes("const safeCorePrefixes = ['install/', 'public/', 'api/', 'classes/']"), false, 'Must not allow core overwrite from ZIP');
  });

  await test('PHP files outside api/index.php are blocked and dist/ ships no savapp_api.php', async () => {
    const phpProbe = await req('/savapp_api.php');
    assert.equal(phpProbe.status, 403, `Expected 403 for direct /savapp_api.php request, got ${phpProbe.status}`);

    const htaccess = fs.readFileSync(path.join(ROOT, '.htaccess'), 'utf8');
    assert.ok(htaccess.includes('RewriteRule \\.(php|phtml|phar)$ - [F,L,NC]'), '.htaccess must block direct PHP execution outside api/index.php');

    const distPhp = path.join(ROOT, 'dist', 'savapp_api.php');
    assert.equal(fs.existsSync(distPhp), false, 'dist/savapp_api.php must not be emitted in production build');
  });

  await test('JSON access token exposure flag is permanently removed across TS, PHP, and .env.example', async () => {
    for (const rel of [
      'server/classes/SecurityGuard.ts',
      'server/controllers/AuthController.ts',
      'api/index.php',
      '.env.example',
    ]) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.equal(content.includes('savapp_ALLOW_JSON_BEARER_TOKEN'), false, `${rel} must not reference savapp_ALLOW_JSON_BEARER_TOKEN`);
      assert.equal(content.includes('shouldExposeJsonAccessToken'), false, `${rel} must not reference shouldExposeJsonAccessToken`);
    }
  });

  await test('Admin download endpoints require POST + CSRF and never serve raw PHP bridge source', async () => {
    for (const route of ['/api/v1/database/export-phpmyadmin', '/api/v1/database/download-php-bridge']) {
      const getResp = await req(route);
      assert.equal(getResp.status, 404, `GET ${route} must not be exposed`);

      const postNoCsrf = await req(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(postNoCsrf.status, 403, `POST ${route} without CSRF must return 403`);
    }
    const dbCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'DatabaseController.ts'), 'utf8');
    assert.ok(dbCtrl.includes('adminDownloadRateLimiter'), 'Admin downloads must be rate limited');
    assert.ok(dbCtrl.includes('PHP_BRIDGE_DOWNLOAD_REMOVED'), 'PHP bridge download must be retired');
    assert.equal(dbCtrl.includes('filename="savapp_api.php"'), false, 'Must not send savapp_api.php source directly');
  });

  await test('PHP health is minimal and system/architecture + unpack_status require admin auth', async () => {
    const apiPhp = fs.readFileSync(path.join(ROOT, 'api', 'index.php'), 'utf8');

    const healthIdx = apiPhp.indexOf("case 'health':");
    const unpackIdx = apiPhp.indexOf("case 'unpack_status':", healthIdx);
    const cacheClearIdx = apiPhp.indexOf("case 'cache_clear':", unpackIdx);
    const healthBlock = apiPhp.slice(healthIdx, unpackIdx);
    const unpackBlock = apiPhp.slice(unpackIdx, cacheClearIdx);

    assert.ok(healthBlock.includes("['status' => 'ok']"), 'PHP health must return minimal { status: ok }');
    assert.equal(healthBlock.includes('PHP_VERSION'), false, 'PHP health must not leak PHP_VERSION');
    assert.equal(healthBlock.includes('pdo_mysql'), false, 'PHP health must not leak extension state');

    assert.ok(unpackBlock.includes('savapp_php_require_mutation_auth($rootDir, $cfg, true)'), 'unpack_status must require admin');
    assert.ok(unpackBlock.includes('savapp_php_require_csrf'), 'unpack_status must require CSRF');

    const archIdx = apiPhp.indexOf("case 'system/architecture':");
    const archBlock = apiPhp.slice(archIdx, healthIdx);
    assert.ok(archBlock.includes('savapp_php_require_mutation_auth($rootDir, $cfg, true)'), 'PHP system/architecture must require admin');
  });

  await test('POST /api/v1/email/send enforces CSRF, admin/email:send scope, per-user rate limit, recipient check, 5 MB cap, magic-byte MIME check, and sanitized errors', async () => {
    const noCsrf = await req('/api/v1/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(noCsrf.status, 403, `POST /api/v1/email/send without CSRF must return 403, got ${noCsrf.status}`);
    assert.equal(noCsrf.headers.get('cache-control'), 'no-store', '/api/v1/email/send must send Cache-Control: no-store');

    const withCsrf = await req('/api/v1/email/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
        ...(csrfCookie ? { Cookie: csrfCookie } : {}),
      },
      body: JSON.stringify({ to: 'evil@external.example', subject: 'Test', text: 'Body' }),
    });
    const ok = [401, 403, 503].includes(withCsrf.status) || (isPreInstallBootstrap && withCsrf.status === 400 && withCsrf.json?.code === 'NO_DB');
    assert.ok(ok, `Unauthenticated /api/v1/email/send must deny or fail closed (NO_DB), got ${withCsrf.status}`);

    const emailCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'EmailController.ts'), 'utf8');
    assert.ok(emailCtrl.includes("requireRole(['admin'])"), 'EmailController must require admin role on /email/send');
    assert.ok(emailCtrl.includes("requireScope('email:send')"), 'EmailController must check email:send scope');
    assert.ok(emailCtrl.includes('emailSendRateLimiter'), 'EmailController must enforce dedicated rate limiter');
    assert.ok(emailCtrl.includes('5 * 1024 * 1024'), 'EmailController must cap attachments at 5 MB');
    assert.ok(emailCtrl.includes('detectRealAttachmentMime'), 'EmailController must inspect real attachment MIME bytes');
    assert.ok(emailCtrl.includes('isAllowedEmailRecipient'), 'EmailController must validate recipients strictly');
    assert.equal(emailCtrl.includes('return raw;'), false, 'formatFriendlyMailError must not return raw provider errors');
    assert.equal(emailCtrl.includes('errBody.slice(0, 120)'), false, 'Brevo/Resend verification must not leak raw upstream bodies');
  });

  await test('Verbose DB, mail, public, and PHP errors return generic codes and guard savapp_DEBUG in production', async () => {
    const secGuard = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'SecurityGuard.ts'), 'utf8');
    assert.ok(secGuard.includes('isDebugModeAllowed'), 'SecurityGuard must define isDebugModeAllowed()');
    assert.ok(secGuard.includes('savapp_ALLOW_UNSAFE_PROD_OVERRIDE'), 'Debug disclosure must require explicit override in production');

    const dbMgr = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'DatabaseManager.ts'), 'utf8');
    const diagStart = dbMgr.indexOf('export function formatDbDiagnostic(');
    const diagEnd = dbMgr.indexOf('export async function testDatabaseConnection(', diagStart);
    const diagBlock = dbMgr.slice(diagStart, diagEnd);
    assert.ok(diagBlock.includes('DB_CONNECTION_FAILED'), 'formatDbDiagnostic must return DB_CONNECTION_FAILED');
    assert.ok(diagBlock.includes('UPSTREAM_TIMEOUT'), 'formatDbDiagnostic must return UPSTREAM_TIMEOUT');
    assert.ok(diagBlock.includes('logger.security('), 'formatDbDiagnostic must log redacted details to security.log');
    assert.equal(diagBlock.includes('return msg'), false, 'formatDbDiagnostic must not return raw error messages');

    const emailCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'EmailController.ts'), 'utf8');
    assert.ok(emailCtrl.includes('MAIL_PROVIDER_ERROR'), 'EmailController must return MAIL_PROVIDER_ERROR');
    assert.ok(emailCtrl.includes('UPSTREAM_TIMEOUT'), 'EmailController must return UPSTREAM_TIMEOUT');

    const pubCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'PublicController.ts'), 'utf8');
    assert.ok(pubCtrl.includes('UPSTREAM_TIMEOUT'), 'PublicController must return UPSTREAM_TIMEOUT');
    assert.equal(pubCtrl.includes("Erreur lors de la recherche d'entreprise : ${err?.message"), false, 'Company search must not leak err.message');
    assert.equal(pubCtrl.includes('Erreur calcul distance : ${err?.message'), false, 'Geo distance must not leak err.message');

    const corePhp = fs.readFileSync(path.join(ROOT, 'classes', 'savappCore.php'), 'utf8');
    assert.ok(corePhp.includes('savapp_ALLOW_UNSAFE_PROD_OVERRIDE'), 'PHP savapp_public_error must guard savapp_DEBUG in production');
    assert.ok(corePhp.includes('$maxBackups = 3;'), 'PHP savapp_log must rotate multiple backups');
    assert.ok(corePhp.includes('Bearer'), 'PHP savapp_log must mask Bearer tokens');

    const apiPhp = fs.readFileSync(path.join(ROOT, 'api', 'index.php'), 'utf8');
    assert.ok(apiPhp.includes("savapp_log($rootDir, 'security', 'ERROR', 'PHP_API_EXCEPTION'"), 'PHP exceptions must log to security.log');
  });

  await test('config/ secrets enforce 0600 perms, encrypt oidc-sso/savapp-sync at rest, exclude config/ from ZIP, block via Apache/Nginx, and support 90d rotation + revocation', async () => {
    const configDir = path.join(ROOT, 'config');
    for (const f of ['app-secret.key', 'ed25519-private.pem', 'ed25519-public.pem', 'webhook-secret.key', 'secrets-keyring.json']) {
      const p = path.join(configDir, f);
      if (fs.existsSync(p)) {
        const mode = fs.statSync(p).mode & 0o777;
        assert.equal(mode, 0o600, `config/${f} must have mode 0600, got ${mode.toString(8)}`);
      }
    }

    const authCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'AuthController.ts'), 'utf8');
    assert.ok(authCtrl.includes('encryptSecret(JSON.stringify(inner))'), 'oidc-sso.json must be encrypted at rest with keyring');

    const syncCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'SyncRegistryController.ts'), 'utf8');
    assert.ok(syncCtrl.includes('encryptSecret(JSON.stringify(cfg))'), 'savapp-sync.json must be encrypted at rest with keyring');

    const zipUtils = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'ZipUtils.ts'), 'utf8');
    assert.ok(zipUtils.includes("normBase === 'config'"), 'addDirectoryToZip must exclude config/ directory');
    assert.ok(zipUtils.includes('savapp-sync.json'), 'sanitizeZipRelPath must block savapp-sync.json');

    const modCtrl = fs.readFileSync(path.join(ROOT, 'server', 'controllers', 'ModulesProjectController.ts'), 'utf8');
    assert.equal(modCtrl.includes("'api', 'var', 'config'"), false, 'export-zip must never archive config/');

    const htaccess = fs.readFileSync(path.join(ROOT, '.htaccess'), 'utf8');
    assert.ok(htaccess.includes('savapp-sync\\.json'), '.htaccess must block savapp-sync.json');
    assert.ok(htaccess.includes('oidc-sso\\.json'), '.htaccess must block oidc-sso.json');

    const nginxConf = fs.readFileSync(path.join(ROOT, 'deploy', 'nginx-savapp.conf'), 'utf8');
    assert.ok(nginxConf.includes('config|var'), 'Nginx config must block /config/');
    assert.ok(nginxConf.includes('savapp-sync'), 'Nginx config must block savapp-sync.json');

    const secGuard = fs.readFileSync(path.join(ROOT, 'server', 'classes', 'SecurityGuard.ts'), 'utf8');
    assert.ok(secGuard.includes('ensureKeyringAutoRotation'), 'SecurityGuard must define 90-day auto-rotation');
    assert.ok(secGuard.includes('revokeImmediately'), 'rotateApplicationSecrets must support immediate revocation');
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
