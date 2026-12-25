/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { enforceConfigSecretPermissions, ROOT_DIR, VAR_CACHE_DIR, VAR_LOGS_DIR } from './config/constants';
import { autoConnectFromEnv, reencryptConnectedDatabase } from './classes/DatabaseManager';
import {
  apiCompressionMiddleware,
  assertSafeProductionConfig,
  createRateLimiter,
  ensureKeyringAutoRotation,
  publicErrorMessage,
  securityHeadersAndPathGuard,
  strictCorsMiddleware,
} from './classes/SecurityGuard';
import { logger } from './classes/Logger';
import { registerPublicRoutes } from './controllers/PublicController';
import { registerDatabaseRoutes } from './controllers/DatabaseController';
import { registerAuthRoutes } from './controllers/AuthController';
import { registerModulesAndProjectRoutes } from './controllers/ModulesProjectController';
import { registerSystemRoutes } from './controllers/SystemController';
import { registerEmailRoutes } from './controllers/EmailController';
import { registerSyncRegistryRoutes } from './controllers/SyncRegistryController';
import { registerWalletRoutes } from './controllers/WalletController';

const globalApiLimiter = createRateLimiter({
  name: 'global_api',
  windowMs: 60 * 1000,
  maxRequests: 300,
  blockDurationMs: 2 * 60 * 1000,
});

export async function startServer() {
  const app = express();
  const rawTrustProxy = (process.env.TRUST_PROXY || '').trim();
  const isHostedHttpsProxy =
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.RENDER) ||
    (process.env.APP_URL || '').trim().toLowerCase().startsWith('https://');
  const trustProxySetting: boolean | number | string =
    rawTrustProxy === 'true'
      ? true
      : rawTrustProxy === 'false'
      ? false
      : rawTrustProxy === ''
      ? isHostedHttpsProxy
        ? 1
        : false
      : /^\d+$/.test(rawTrustProxy)
      ? Number(rawTrustProxy)
      : rawTrustProxy;
  app.set('trust proxy', trustProxySetting);
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Ensure /var/cache and /var/logs directories exist at boot
  fs.mkdirSync(path.join(VAR_CACHE_DIR, isProduction ? 'prod' : 'dev'), { recursive: true });
  fs.mkdirSync(VAR_LOGS_DIR, { recursive: true });

  // Enforce 0600 permissions on config/ secrets & auto-rotate keys >= 90 days old
  enforceConfigSecretPermissions();
  ensureKeyringAutoRotation();

  // Refuse boot on dangerous production security flags unless explicitly overridden
  assertSafeProductionConfig(isProduction);

  await autoConnectFromEnv();
  await reencryptConnectedDatabase();

  // Periodically check automatic key rotation (default every 90 days) and re-encrypt DB fields seamlessly
  const rotationCheckIntervalMs = 6 * 60 * 60 * 1000;
  const rotationTimer = setInterval(async () => {
    try {
      const rotated = ensureKeyringAutoRotation();
      if (rotated.includes('db_kek')) {
        await reencryptConnectedDatabase();
      }
    } catch (err) {
      console.warn('[SAV.IO] Periodic key rotation/re-encryption failed:', err);
    }
  }, rotationCheckIntervalMs);
  if (typeof rotationTimer.unref === 'function') {
    rotationTimer.unref();
  }

  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '15mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(securityHeadersAndPathGuard(isProduction));
  app.use(strictCorsMiddleware());
  app.use('/api', globalApiLimiter);
  app.use(['/api/v1/auth', '/api/v1/database', '/api/v1/system', '/api/v1/public/track', '/api/v1/email', '/api/v1/wallet'], (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use('/api/v1/auth', (req: Request, res: Response, next) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > 32 * 1024) {
      res.status(413).json({ success: false, message: 'Payload d’authentification trop volumineux.' });
      return;
    }
    next();
  });
  app.use('/api/v1/public/track', (req: Request, res: Response, next) => {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > 512 * 1024) {
      res.status(413).json({ success: false, message: 'Payload trop volumineux.' });
      return;
    }
    next();
  });
  app.use('/api', apiCompressionMiddleware);

  // Register modular PrestaShop-style controllers
  registerPublicRoutes(app);
  registerDatabaseRoutes(app);
  registerAuthRoutes(app);
  registerModulesAndProjectRoutes(app);
  registerSystemRoutes(app);
  registerEmailRoutes(app);
  registerSyncRegistryRoutes(app);
  registerWalletRoutes(app);

  // Ensure /api/* never returns HTML error pages or falls through to Vite SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ success: false, message: 'Route API introuvable.' });
  });
  app.use('/api', (err: any, _req: Request, res: Response, _next: any) => {
    const status = Number(err?.status || err?.statusCode) || 500;
    res.status(status).json({
      success: false,
      message: err?.type === 'entity.parse.failed' ? 'Corps JSON invalide.' : publicErrorMessage(err, 'Erreur interne API.'),
    });
  });

  // Serve built static assets in production, or Vite SPA middleware in development
  if (isProduction) {
    app.use(
      express.static(path.resolve(ROOT_DIR, 'dist'), {
        etag: true,
        maxAge: '7d',
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(ROOT_DIR, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const bindHost = (process.env.SAVIO_BIND_HOST || '').trim() || '0.0.0.0';

  app.listen(PORT, bindHost, () => {
    logger.info('SERVER_START', `SAV.IO server started on ${bindHost}:${PORT} (${isProduction ? 'production' : 'development'})`);
    console.log(`[SAV.IO] Server running on http://${bindHost}:${PORT} (mode: ${isProduction ? 'production' : 'development'})`);
  });
}

// Auto-start server when executed
startServer().catch((err) => {
  console.error('[SAV.IO] Failed to start server:', err);
});
