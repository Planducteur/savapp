/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { ROOT_DIR, VAR_CACHE_DIR, VAR_LOGS_DIR } from './server/config/constants';
import { autoConnectFromEnv } from './server/classes/DatabaseManager';
import { apiCompressionMiddleware, securityHeadersAndPathGuard } from './server/classes/SecurityGuard';
import { logger } from './server/classes/Logger';
import { registerPublicRoutes } from './server/controllers/PublicController';
import { registerDatabaseRoutes } from './server/controllers/DatabaseController';
import { registerAuthRoutes } from './server/controllers/AuthController';
import { registerModulesAndProjectRoutes } from './server/controllers/ModulesProjectController';
import { registerSystemRoutes } from './server/controllers/SystemController';
import { registerEmailRoutes } from './server/controllers/EmailController';
import { registerSyncRegistryRoutes } from './server/controllers/SyncRegistryController';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  // Ensure /var/cache and /var/logs directories exist at boot
  fs.mkdirSync(path.join(VAR_CACHE_DIR, isProduction ? 'prod' : 'dev'), { recursive: true });
  fs.mkdirSync(VAR_LOGS_DIR, { recursive: true });

  await autoConnectFromEnv();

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
  app.use('/api', apiCompressionMiddleware);

  // Register modular PrestaShop-style controllers
  registerPublicRoutes(app);
  registerDatabaseRoutes(app);
  registerAuthRoutes(app);
  registerModulesAndProjectRoutes(app);
  registerSystemRoutes(app);
  registerEmailRoutes(app);
  registerSyncRegistryRoutes(app);

  // Ensure /api/* never returns HTML error pages or falls through to Vite SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ success: false, message: 'Route API introuvable.' });
  });
  app.use('/api', (err: any, _req: Request, res: Response, _next: any) => {
    const status = Number(err?.status || err?.statusCode) || 500;
    res.status(status).json({
      success: false,
      message: err?.type === 'entity.parse.failed' ? 'Corps JSON invalide.' : err?.message || 'Erreur interne API.',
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
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info('SERVER_START', `SAV.IO server started on port ${PORT} (${isProduction ? 'production' : 'development'})`);
    console.log(`[SAV.IO] Server running on http://0.0.0.0:${PORT} (mode: ${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[SAV.IO] Failed to start server:', err);
});
