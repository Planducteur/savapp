/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { RotateCcw, Check, Lock } from 'lucide-react';

interface PatternLockProps {
  value?: number[];
  onChange?: (sequence: number[], svgDataUrl: string) => void;
  readOnly?: boolean;
  size?: number; // width & height in px
}

// 3x3 grid coordinates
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

export const PatternLock: React.FC<PatternLockProps> = ({
  value = [],
  onChange,
  readOnly = false,
  size = 200,
}) => {
  const [sequence, setSequence] = useState<number[]>(value);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentCoord, setCurrentCoord] = useState<{ x: number; y: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (value && value.length > 0) {
      setSequence(value);
    }
  }, [value]);

  const getSvgCoordinates = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const rect = svgRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  };

  const findNearestDot = (x: number, y: number, threshold = 0.12) => {
    return DOTS.find((dot) => {
      const dx = dot.x - x;
      const dy = dot.y - y;
      return Math.sqrt(dx * dx + dy * dy) < threshold;
    });
  };

  const generateSvgMarkup = (seq: number[]): string => {
    const points = seq.map((id) => DOTS[id]);
    const lines = points
      .map((p, i) => (i === 0 ? `M ${p.x * size} ${p.y * size}` : `L ${p.x * size} ${p.y * size}`))
      .join(' ');

    return `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="100%" height="100%" fill="%23f8fafc" rx="8"/><path d="${lines}" stroke="%232563eb" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${DOTS.map(
      (d) =>
        `<circle cx="${d.x * size}" cy="${d.y * size}" r="${seq.includes(d.id) ? 8 : 5}" fill="${
          seq.includes(d.id) ? '%232563eb' : '%2394a3b8'
        }"/>`
    ).join('')}</svg>`;
  };

  const handleStart = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    if (readOnly) return;
    setIsDrawing(true);
    const coords = getSvgCoordinates(e);
    const dot = findNearestDot(coords.x, coords.y);
    if (dot) {
      const newSeq = [dot.id];
      setSequence(newSeq);
      setCurrentCoord(coords);
    } else {
      setSequence([]);
      setCurrentCoord(coords);
    }
  };

  const handleMove = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    if (readOnly || !isDrawing) return;
    const coords = getSvgCoordinates(e);
    setCurrentCoord(coords);

    const dot = findNearestDot(coords.x, coords.y);
    if (dot && !sequence.includes(dot.id)) {
      const newSeq = [...sequence, dot.id];
      setSequence(newSeq);
      if (onChange) {
        onChange(newSeq, generateSvgMarkup(newSeq));
      }
    }
  };

  const handleEnd = () => {
    if (readOnly) return;
    setIsDrawing(false);
    setCurrentCoord(null);
    if (onChange && sequence.length > 0) {
      onChange(sequence, generateSvgMarkup(sequence));
    }
  };

  const handleClear = () => {
    setSequence([]);
    if (onChange) {
      onChange([], '');
    }
  };

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        className="relative bg-slate-50 border border-slate-300 rounded-xl overflow-hidden shadow-2xs touch-none"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          onMouseDown={handleStart}
          onMouseMove={handleMove}
          onMouseUp={handleEnd}
          onTouchStart={handleStart}
          onTouchMove={handleMove}
          onTouchEnd={handleEnd}
          className={`${readOnly ? 'cursor-default' : 'cursor-crosshair'} w-full h-full`}
        >
          {/* Background grid */}
          <rect width="100%" height="100%" fill="#f8fafc" />

          {/* Connected Lines */}
          {sequence.length > 1 && (
            <path
              d={sequence
                .map((id, index) => {
                  const pt = DOTS[id];
                  return `${index === 0 ? 'M' : 'L'} ${pt.x * size} ${pt.y * size}`;
                })
                .join(' ')}
              stroke="#2563eb"
              strokeWidth={size < 150 ? 3 : 4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}

          {/* Active drawing rubberband line */}
          {isDrawing && sequence.length > 0 && currentCoord && (
            <line
              x1={DOTS[sequence[sequence.length - 1]].x * size}
              y1={DOTS[sequence[sequence.length - 1]].y * size}
              x2={currentCoord.x * size}
              y2={currentCoord.y * size}
              stroke="#60a5fa"
              strokeWidth={size < 150 ? 2 : 3}
              strokeLinecap="round"
              strokeDasharray="4 4"
            />
          )}

          {/* 3x3 Dots */}
          {DOTS.map((dot) => {
            const isSelected = sequence.includes(dot.id);
            const isStart = sequence[0] === dot.id;
            return (
              <g key={dot.id}>
                {/* Outer ring if selected */}
                {isSelected && (
                  <circle
                    cx={dot.x * size}
                    cy={dot.y * size}
                    r={size < 150 ? 10 : 16}
                    fill="#3b82f6"
                    opacity={0.15}
                  />
                )}
                <circle
                  cx={dot.x * size}
                  cy={dot.y * size}
                  r={isSelected ? (size < 150 ? 5 : 7) : (size < 150 ? 3.5 : 5)}
                  fill={isSelected ? '#2563eb' : '#94a3b8'}
                  className="transition-all duration-100"
                />
                {isStart && (
                  <circle
                    cx={dot.x * size}
                    cy={dot.y * size}
                    r={size < 150 ? 2 : 3}
                    fill="#ffffff"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Sequence Label and Controls */}
      {!readOnly && (
        <div className="flex items-center justify-between w-full text-[11px] px-1">
          <span className="font-mono text-slate-600">
            {sequence.length > 0 ? (
              <span>Schéma : <strong>{sequence.map((n) => n + 1).join(' - ')}</strong></span>
            ) : (
              <span className="text-slate-400 italic">Reliez les points du schéma</span>
            )}
          </span>

          {sequence.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="flex items-center gap-1 text-slate-500 hover:text-rose-600 font-medium transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Effacer</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
