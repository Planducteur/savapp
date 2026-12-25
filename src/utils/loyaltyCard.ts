/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Client, ShopInfo } from '@/src/types';
import { CODE39_PATTERNS } from '@/src/components/common/BarcodeSvg';

/**
 * Generates a deterministic, 100% Code39-compatible loyalty barcode identifier
 * for a client (no underscores or special characters that Code39 would strip).
 * Example: SAV-CLI-098ZI63
 */
export function getClientLoyaltyCode(client: Pick<Client, 'id'>): string {
  const alnum = String(client.id || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const suffix = alnum.slice(-8) || '00000000';
  return `SAV-CLI-${suffix}`;
}

/**
 * Checks whether a scanned/typed string looks like a loyalty card barcode.
 */
export function isLoyaltyBarcodeFormat(raw: string): boolean {
  const cleaned = raw.trim().replace(/^\*+|\*+$/g, '').toUpperCase();
  return /^SAV-?CLI-?[A-Z0-9_-]{4,24}$/.test(cleaned);
}

/**
 * Resolves a Client from a scanned barcode or typed loyalty code.
 * Supports:
 * - Current Code39 format: SAV-CLI-098ZI63
 * - Scanners emitting start/stop asterisks: *SAV-CLI-098ZI63*
 * - Legacy displayed format with underscores: SAV-CLI-098_ZI63
 * - Exact client ID match
 */
export function findClientByLoyaltyCode(clients: Client[], rawInput: string): Client | null {
  const trimmed = String(rawInput || '').trim().replace(/^\*+|\*+$/g, '');
  if (trimmed.length < 4) return null;

  const upper = trimmed.toUpperCase();
  const compact = upper.replace(/[^A-Z0-9]/g, '');
  const looksLikeLoyalty = compact.startsWith('SAVCLI');

  for (const client of clients) {
    if (client.archived) continue;
    const canonical = getClientLoyaltyCode(client);
    if (upper === canonical) return client;

    if (upper === String(client.id || '').toUpperCase()) return client;

    const legacy = `SAV-CLI-${String(client.id || '').slice(-8).toUpperCase()}`;
    if (upper === legacy) return client;

    if (looksLikeLoyalty) {
      const canonicalCompact = canonical.replace(/[^A-Z0-9]/g, '');
      const legacyCompact = legacy.replace(/[^A-Z0-9]/g, '');
      if (compact === canonicalCompact || compact === legacyCompact) return client;
    }
  }

  return null;
}

export interface LoyaltyCardRenderParams {
  client: Client;
  shopInfo?: Partial<ShopInfo> | null;
  points?: number;
  expiresAt?: string | null;
}

/**
 * Renders a crisp, high-contrast PNG loyalty card with a real scannable
 * Code39 barcode (white quiet zones included for optical/phone-screen scanners).
 */
export function renderLoyaltyCardPngDataUrl({
  client,
  shopInfo,
  points,
  expiresAt,
}: LoyaltyCardRenderParams): { dataUrl: string; base64: string; filename: string; code: string } {
  const code = getClientLoyaltyCode(client);
  const displayPoints = Number(points ?? client.loyaltyPoints ?? 0);
  const discountEuro = (Math.floor(displayPoints / 20) * 1).toFixed(2).replace('.', ',');
  const fullName = [client.civility, client.firstName, client.lastName]
    .filter(Boolean)
    .join(' ')
    .trim() || client.company || 'Client Fidèle';
  const shopName = String(shopInfo?.name || 'Atelier SAV').trim();

  const scale = 2;
  const W = 520;
  const H = 310;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible de générer le visuel de la carte fidélité.');
  }
  ctx.scale(scale, scale);

  // Rounded dark card background
  const r = 24;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(W - r, 0);
  ctx.quadraticCurveTo(W, 0, W, r);
  ctx.lineTo(W, H - r);
  ctx.quadraticCurveTo(W, H, W - r, H);
  ctx.lineTo(r, H);
  ctx.quadraticCurveTo(0, H, 0, H - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, H, W, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.68, '#0f172a');
  grad.addColorStop(1, '#4c0519');
  ctx.fillStyle = grad;
  ctx.fill();

  // Top label & shop name
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText('CARTE FIDÉLITÉ ATELIER', 28, 34);

  ctx.fillStyle = '#fda4af';
  ctx.textAlign = 'right';
  ctx.font = 'bold 12px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText(shopName.slice(0, 28), W - 28, 34);
  ctx.textAlign = 'left';

  // Client name & points
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = '600 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText('TITULAIRE', 28, 72);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText(fullName.slice(0, 28), 28, 96);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.62)';
  ctx.font = '600 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText('POINTS CUMULÉS', W - 28, 72);

  ctx.fillStyle = '#fda4af';
  ctx.font = 'bold 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${displayPoints} pts`, W - 28, 98);

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '500 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  ctx.fillText(`Remise disponible : ${discountEuro} €`, W - 28, 118);
  ctx.textAlign = 'left';

  // High-contrast white barcode strip
  const boxX = 28;
  const boxY = 140;
  const boxW = W - 56;
  const boxH = 118;
  const br = 14;
  ctx.beginPath();
  ctx.moveTo(boxX + br, boxY);
  ctx.lineTo(boxX + boxW - br, boxY);
  ctx.quadraticCurveTo(boxX + boxW, boxY, boxX + boxW, boxY + br);
  ctx.lineTo(boxX + boxW, boxY + boxH - br);
  ctx.quadraticCurveTo(boxX + boxW, boxY + boxH, boxX + boxW - br, boxY + boxH);
  ctx.lineTo(boxX + br, boxY + boxH);
  ctx.quadraticCurveTo(boxX, boxY + boxH, boxX, boxY + boxH - br);
  ctx.lineTo(boxX, boxY + br);
  ctx.quadraticCurveTo(boxX, boxY, boxX + br, boxY);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Compute Code39 bars
  const sanitized = code
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split('')
    .filter((ch) => ch !== '*' && Boolean(CODE39_PATTERNS[ch]))
    .join('');
  const encoded = `*${sanitized}*`;
  const narrow = 1;
  const wide = 2.4;
  const gap = 1;

  let rawTotalWidth = 0;
  for (let c = 0; c < encoded.length; c++) {
    const pattern = CODE39_PATTERNS[encoded[c]] || CODE39_PATTERNS['-'];
    for (let i = 0; i < pattern.length; i++) {
      rawTotalWidth += pattern[i] === '1' ? wide : narrow;
    }
    if (c < encoded.length - 1) rawTotalWidth += gap;
  }

  const quietZone = 22;
  const maxBarWidth = boxW - quietZone * 2;
  const xScale = maxBarWidth / Math.max(rawTotalWidth, 1);
  const barTop = boxY + 14;
  const barHeight = 68;

  ctx.fillStyle = '#0f172a';
  let cursorX = 0;
  for (let c = 0; c < encoded.length; c++) {
    const pattern = CODE39_PATTERNS[encoded[c]] || CODE39_PATTERNS['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === '1' ? wide : narrow;
      if (i % 2 === 0) {
        ctx.fillRect(boxX + quietZone + cursorX * xScale, barTop, Math.max(w * xScale, 0.8), barHeight);
      }
      cursorX += w;
    }
    if (c < encoded.length - 1) cursorX += gap;
  }

  // Human-readable barcode number beneath bars
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(code, W / 2, boxY + 104);

  // Footer hint (with optional validity date)
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '500 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
  let footerText = 'Présentez ce code-barres en caisse ou lors de votre dépôt SAV.';
  if (expiresAt) {
    const expMs = Date.parse(expiresAt);
    if (Number.isFinite(expMs)) {
      const formatted = new Date(expMs).toLocaleDateString('fr-FR');
      footerText = `Points valables jusqu'au ${formatted} · Présentez ce code-barres en caisse ou SAV.`;
    }
  }
  ctx.fillText(footerText, W / 2, H - 20);

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const filename = `carte-fidelite-${code.toLowerCase()}.png`;
  return { dataUrl, base64, filename, code };
}

export function downloadLoyaltyCardPng(params: LoyaltyCardRenderParams): void {
  const { dataUrl, filename } = renderLoyaltyCardPngDataUrl(params);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
