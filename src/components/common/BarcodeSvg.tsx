/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  className?: string;
  barColor?: string;
}

// Standard Code 39 encoding table (1 = wide, 0 = narrow; alternating bar / space starting with bar)
export const CODE39_PATTERNS: Record<string, string> = {
  '0': '000110100',
  '1': '100100001',
  '2': '001100001',
  '3': '101100000',
  '4': '000110001',
  '5': '100110000',
  '6': '001110000',
  '7': '000100101',
  '8': '100100100',
  '9': '001100100',
  A: '100001001',
  B: '001001001',
  C: '101001000',
  D: '000011001',
  E: '100011000',
  F: '001011000',
  G: '000001101',
  H: '100001100',
  I: '001001100',
  J: '000011100',
  K: '100000011',
  L: '001000011',
  M: '101000010',
  N: '000010011',
  O: '100010010',
  P: '001010010',
  Q: '000000111',
  R: '100000110',
  S: '001000110',
  T: '000010110',
  U: '110000001',
  V: '011000001',
  W: '111000000',
  X: '010010001',
  Y: '110010000',
  Z: '011010000',
  '-': '010000101',
  '.': '110000100',
  ' ': '011000100',
  '$': '010101000',
  '/': '010100010',
  '+': '010001010',
  '%': '000101010',
  '*': '010010100',
};

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 38,
  className = '',
  barColor = '#0f172a',
}) => {
  const sanitized = String(value || 'SAV')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .split('')
    .filter((ch) => ch !== '*' && Boolean(CODE39_PATTERNS[ch]))
    .join('');

  const encoded = `*${sanitized || 'SAV'}*`;
  const narrow = 1.4;
  const wide = 3.2;
  const gap = 1.4;

  const rects: Array<{ x: number; width: number }> = [];
  let cursorX = 0;

  for (let c = 0; c < encoded.length; c++) {
    const pattern = CODE39_PATTERNS[encoded[c]] || CODE39_PATTERNS['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === '1' ? wide : narrow;
      if (i % 2 === 0) {
        rects.push({ x: cursorX, width: w });
      }
      cursorX += w;
    }
    if (c < encoded.length - 1) {
      cursorX += gap;
    }
  }

  const totalWidth = Math.max(cursorX, 40);

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${height}`}
      height={height}
      preserveAspectRatio="none"
      className={className}
      role="img"
      aria-label={`Code-barres ${value}`}
    >
      {rects.map((rect, idx) => (
        <rect
          key={idx}
          x={rect.x}
          y={0}
          width={rect.width}
          height={height}
          fill={barColor}
        />
      ))}
    </svg>
  );
};
