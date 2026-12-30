/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import versionData from '../../version.json';

function toShortVersion(semver: string): string {
  const clean = String(semver || '').trim().replace(/^v/i, '');
  const parts = clean.split('.');
  if (parts.length >= 2) {
    return `${parts[0]}.${parts[1]}`;
  }
  return clean || '0.0';
}

export const APP_BRAND_NAME: string = (versionData.name || 'SAV.APP').toUpperCase();
export const APP_VERSION: string = String(versionData.version || '2.7.0').trim();
export const APP_CHANNEL: string = String(versionData.channel || 'stable').trim();
export const APP_RELEASED_AT: string = String(versionData.releasedAt || '').trim();
export const APP_SHORT_VERSION: string = toShortVersion(APP_VERSION);
export const APP_FULL_VERSION: string = APP_CHANNEL ? `${APP_VERSION}-${APP_CHANNEL}` : APP_VERSION;
export const APP_COPYRIGHT: string =
  String(versionData.copyright || '').trim() || `${APP_BRAND_NAME} — Tous droits réservés`;
