/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compiledServer = path.resolve(__dirname, 'dist', 'server.mjs');

// In production, when compiled bundle is present, run it directly with Node.js
if (fs.existsSync(compiledServer) && (process.env.NODE_ENV === 'production' || !process.execArgv.some((a) => a.includes('tsx')))) {
  await import(`file://${compiledServer}`);
} else {
  // In dev mode (tsx server.ts)
  await import('./server/server-entry.ts');
}
