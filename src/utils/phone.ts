/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Strips spaces, dots, and dashes from a phone number while keeping an optional leading '+'.
 * Used for clean storage/search so formatting stays purely in the UI.
 */
export function normalizePhoneValue(raw: string): string {
  const trimmed = (raw || '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Formats a phone number for visual display in inputs and lists only.
 * - French 10-digit numbers (and partial typing): grouped in pairs -> "03 03 03 03 03"
 * - French international (+33...): "+33 6 12 34 56 78"
 * - Other international (+...): country prefix followed by grouped pairs
 */
export function formatPhoneDisplay(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return hasPlus ? '+' : '';

  if (hasPlus) {
    if (digits.startsWith('33')) {
      const rest = digits.slice(2, 11);
      const parts = ['+33'];
      if (rest.length > 0) parts.push(rest.slice(0, 1));
      for (let i = 1; i < rest.length; i += 2) {
        parts.push(rest.slice(i, i + 2));
      }
      return parts.join(' ');
    }
    const cc = digits.slice(0, 2);
    const rest = digits.slice(2);
    const groups = rest.match(/.{1,2}/g) || [];
    return `+${cc}${groups.length ? ' ' + groups.join(' ') : ''}`;
  }

  return (digits.match(/.{1,2}/g) || []).join(' ');
}
