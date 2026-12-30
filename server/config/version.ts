/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { INSTALL_DIR, ROOT_DIR } from './constants';

export interface CoreVersionInfo {
  name: string;
  version: string;
  channel: string;
  releasedAt?: string;
  copyright: string;
  fullVersion: string;
  shortVersion: string;
}

export const VERSION_FILE_PATH = path.resolve(ROOT_DIR, 'version.json');

function safeReadJson(filePath: string): Record<string, any> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function toShortVersion(semver: string): string {
  const clean = String(semver || '').trim().replace(/^v/i, '');
  const parts = clean.split('.');
  if (parts.length >= 2) {
    return `${parts[0]}.${parts[1]}`;
  }
  return clean || '0.0';
}

export function readCoreVersionInfo(): CoreVersionInfo {
  const rootMeta = safeReadJson(VERSION_FILE_PATH);
  const legacyManifest = safeReadJson(path.resolve(INSTALL_DIR, 'savapp-manifest.json'));
  const name =
    (typeof rootMeta?.name === 'string' && rootMeta.name.trim()) ||
    'SAV.APP';
  const version =
    (typeof rootMeta?.version === 'string' && rootMeta.version.trim()) ||
    (typeof legacyManifest?.version === 'string' && legacyManifest.version.trim()) ||
    '2.7.0';
  const channel =
    (typeof rootMeta?.channel === 'string' && rootMeta.channel.trim()) ||
    'stable';
  const releasedAt =
    typeof rootMeta?.releasedAt === 'string' && rootMeta.releasedAt.trim()
      ? rootMeta.releasedAt.trim()
      : undefined;
  const copyright =
    (typeof rootMeta?.copyright === 'string' && rootMeta.copyright.trim()) ||
    `${name.toUpperCase()} — Tous droits réservés`;

  return {
    name,
    version,
    channel,
    releasedAt,
    copyright,
    fullVersion: channel ? `${version}-${channel}` : version,
    shortVersion: toShortVersion(version),
  };
}

export function writeCoreVersionInfo(patch: {
  version: string;
  channel?: string;
  releasedAt?: string;
  lastReleaseId?: string;
  lastReleaseSha256?: string;
}): void {
  const current = safeReadJson(VERSION_FILE_PATH) || {};
  const next: Record<string, any> = {
    name: typeof current.name === 'string' && current.name.trim() ? current.name.trim() : 'SAV.APP',
    version: patch.version.trim(),
    channel:
      (typeof patch.channel === 'string' && patch.channel.trim()) ||
      (typeof current.channel === 'string' && current.channel.trim()) ||
      'stable',
    releasedAt: patch.releasedAt || new Date().toISOString().slice(0, 10),
    copyright:
      typeof current.copyright === 'string' && current.copyright.trim()
        ? current.copyright.trim()
        : 'SAV.APP — Tous droits réservés',
  };
  if (patch.lastReleaseId) next.lastReleaseId = patch.lastReleaseId;
  if (patch.lastReleaseSha256) next.lastReleaseSha256 = patch.lastReleaseSha256;
  fs.writeFileSync(VERSION_FILE_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
}
