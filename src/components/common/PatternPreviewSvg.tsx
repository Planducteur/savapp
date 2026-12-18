/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

interface PatternPreviewSvgProps {
  sequence?: number[];
  size?: number;
  className?: string;
}

const DOTS = [
  { id: 0, x: 0.2, y: 0.2 },
  { id: 1, x: 0.5, y: 0.2 },
  { id: 2, x: 0.8, y: 0.2 },
  { id: 3, x: 0.2, y: 0.5 },
  { id: 4, x: 0.5, y: 0.5 },
  { id: 5, x: 0.8, y: 0.5 },
  { id: 6, x: 0.2, y: 0.8 },
  { id: 7, x: 0.5, y: 0.8 },
  { id: 8, x: 0.8, y: 0.8 },
];

export const PatternPreviewSvg: React.FC<PatternPreviewSvgProps> = ({
  sequence,
  size = 48,
  className = '',
}) => {
  const safeSeq = Array.isArray(sequence)
    ? sequence.filter((n) => Number.isInteger(n) && n >= 0 && n <= 8)
    : [];

  const pathData =
    safeSeq.length > 1
      ? safeSeq
          .map((id, idx) => {
            const pt = DOTS[id];
            return `${idx === 0 ? 'M' : 'L'} ${pt.x * size} ${pt.y * size}`;
          })
          .join(' ')
      : '';

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={className}
      role="img"
      aria-label="Schéma de déverrouillage"
    >
      <rect width="100%" height="100%" fill="#f8fafc" rx="4" />
      {pathData && (
        <path
          d={pathData}
          stroke="#2563eb"
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {DOTS.map((d) => {
        const active = safeSeq.includes(d.id);
        return (
          <circle
            key={d.id}
            cx={d.x * size}
            cy={d.y * size}
            r={active ? 3.2 : 2}
            fill={active ? '#2563eb' : '#94a3b8'}
          />
        );
      })}
    </svg>
  );
};
