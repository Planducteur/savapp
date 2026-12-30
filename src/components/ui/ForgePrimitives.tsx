/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useSpring, useTransform } from 'motion/react';

export const FORGE_EASE = [0.16, 1, 0.3, 1] as const;

/* -------------------------------------------------------------------------- */
/* 1. Spotlight Card                                                          */
/* -------------------------------------------------------------------------- */

interface ForgeSpotlightCardProps
  extends Omit<
    React.HTMLAttributes<HTMLDivElement>,
    'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'
  > {
  children: React.ReactNode;
  variant?: 'light' | 'dark';
  spotlightColor?: string;
  delay?: number;
  disableLift?: boolean;
}

export const ForgeSpotlightCard: React.FC<ForgeSpotlightCardProps> = ({
  children,
  className = '',
  variant = 'light',
  spotlightColor,
  delay = 0,
  disableLift = false,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [hovering, setHovering] = useState(false);

  const glow =
    spotlightColor ||
    (variant === 'dark'
      ? 'var(--forge-glow-dark, rgba(59, 130, 246, 0.24))'
      : 'var(--forge-glow-light, rgba(15, 23, 42, 0.06))');

  const borderGlow =
    variant === 'dark'
      ? 'var(--forge-accent, rgba(96, 165, 250, 0.85))'
      : 'var(--forge-accent, #2563eb)';

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) {
      setCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
    onMouseMove?.(e);
  };

  const baseClass =
    variant === 'dark'
      ? 'bg-slate-950/95 border border-slate-800/90 text-slate-100 rounded-2xl shadow-2xl'
      : 'bg-white border border-slate-200/80 text-slate-900 rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_14px_30px_-14px_rgba(15,23,42,0.16)]';

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 12, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.34, delay, ease: FORGE_EASE }}
      whileHover={
        disableLift
          ? undefined
          : { y: -3, transition: { duration: 0.18, ease: FORGE_EASE } }
      }
      whileTap={rest.onClick ? { scale: 0.992 } : undefined}
      onMouseMove={handleMove}
      onMouseEnter={(e) => {
        setHovering(true);
        onMouseEnter?.(e);
      }}
      onMouseLeave={(e) => {
        setHovering(false);
        onMouseLeave?.(e);
      }}
      className={`group relative overflow-hidden transition-shadow duration-200 ${baseClass} ${className}`}
      {...rest}
    >
      {/* Ambient cursor-tracking spotlight fill */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px transition-opacity duration-200"
        style={{
          opacity: hovering ? 1 : 0,
          background: `radial-gradient(280px circle at ${coords.x}px ${coords.y}px, ${glow}, transparent 68%)`,
        }}
      />
      {/* Cursor-tracking illuminated border ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] p-[1.5px] transition-opacity duration-200"
        style={{
          opacity: hovering ? 0.75 : 0,
          background: `radial-gradient(220px circle at ${coords.x}px ${coords.y}px, ${borderGlow}, transparent 62%)`,
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />
      {/* Subtle top sheen accent line on hover */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: `linear-gradient(90deg, transparent, ${borderGlow}, transparent)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Reveal & Animated Number                                                */
/* -------------------------------------------------------------------------- */

interface ForgeRevealProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

export const ForgeReveal: React.FC<ForgeRevealProps> = ({
  children,
  delay = 0,
  className = '',
}) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.32, delay, ease: FORGE_EASE }}
    className={className}
  >
    {children}
  </motion.div>
);

interface ForgeAnimatedNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}

export const ForgeAnimatedNumber: React.FC<ForgeAnimatedNumberProps> = ({
  value,
  decimals = 2,
  suffix = '',
  className = '',
}) => {
  const spring = useSpring(value, { stiffness: 120, damping: 24, mass: 0.6 });
  const display = useTransform(spring, (current) => {
    const safe = Number.isFinite(current) ? current : 0;
    return `${safe.toFixed(decimals)}${suffix}`;
  });

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return <motion.span className={`tabular-nums ${className}`}>{display}</motion.span>;
};

/* -------------------------------------------------------------------------- */
/* 3. Text Shimmer                                                            */
/* -------------------------------------------------------------------------- */

interface ForgeTextShimmerProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'light' | 'dark';
}

export const ForgeTextShimmer: React.FC<ForgeTextShimmerProps> = ({
  children,
  className = '',
  variant = 'light',
}) => (
  <span
    className={`forge-text-shimmer ${
      variant === 'dark' ? 'forge-text-shimmer-dark' : 'forge-text-shimmer-light'
    } ${className}`}
  >
    {children}
  </span>
);

/* -------------------------------------------------------------------------- */
/* 4. Animated Tabs (Segmented Pill + Underline)                              */
/* -------------------------------------------------------------------------- */

export interface ForgeSegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
}

interface ForgeSegmentedTabsProps<T extends string> {
  options: Array<ForgeSegmentOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  dark?: boolean;
  className?: string;
}

export function ForgeSegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  dark = false,
  className = '',
}: ForgeSegmentedTabsProps<T>) {
  return (
    <div
      className={`flex flex-wrap sm:inline-flex items-center gap-1 sm:gap-0.5 p-1 rounded-xl text-xs font-medium max-w-full ${
        dark
          ? 'bg-slate-900 border border-slate-800'
          : 'bg-slate-100/90 border border-slate-200/70 dark:bg-slate-800/90 dark:border-slate-700'
      } ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              dark
                ? active
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
                : active
                ? 'text-slate-900 font-semibold dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className={
                  dark
                    ? 'absolute inset-0 bg-slate-800 rounded-lg shadow-sm border border-slate-700/70'
                    : 'absolute inset-0 bg-white rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-slate-950 dark:border dark:border-slate-600'
                }
              />
            )}
            {opt.icon && <span className="relative z-10 flex items-center">{opt.icon}</span>}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface ForgeUnderlineTabsProps<T extends string> {
  options: Array<ForgeSegmentOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  className?: string;
}

export function ForgeUnderlineTabs<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = '',
}: ForgeUnderlineTabsProps<T>) {
  return (
    <div
      className={`flex flex-wrap items-center gap-1 sm:gap-1 bg-white rounded-2xl border border-slate-200/80 p-1.5 sm:px-3 sm:py-0 shadow-[0_1px_2px_rgba(15,23,42,0.03)] max-w-full ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`forge-underline-tab relative inline-flex items-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-4 sm:py-3 rounded-xl sm:rounded-none text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-slate-100 text-[var(--forge-accent,#0f172a)] dark:bg-slate-800 dark:text-white sm:bg-transparent sm:dark:bg-transparent'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 sm:hover:bg-transparent dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/50 sm:dark:hover:bg-transparent'
            }`}
          >
            {opt.icon && <span className="relative z-10 flex items-center shrink-0">{opt.icon}</span>}
            <span className="relative z-10">{opt.label}</span>
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                className="hidden sm:block absolute bottom-0 left-2 right-2 h-0.5 rounded-full dark:bg-white"
                style={{ backgroundColor: 'var(--forge-accent, #0f172a)' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Animated OTP Input                                                      */
/* -------------------------------------------------------------------------- */

interface ForgeAnimatedOtpProps {
  value: string;
  onChange: (next: string) => void;
  length?: number;
  variant?: 'light' | 'dark';
  autoFocus?: boolean;
  disabled?: boolean;
}

export const ForgeAnimatedOtp: React.FC<ForgeAnimatedOtpProps> = ({
  value,
  onChange,
  length = 6,
  variant = 'dark',
  autoFocus = false,
  disabled = false,
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number>(autoFocus ? 0 : -1);

  const digits = Array.from({ length }, (_, idx) => value[idx] || '');

  const setAt = (idx: number, char: string) => {
    const clean = char.replace(/\D/g, '');
    if (!clean) {
      const next = digits.map((d, i) => (i === idx ? '' : d)).join('');
      onChange(next);
      return;
    }
    const nextDigits = [...digits];
    let cursor = idx;
    for (const c of clean) {
      if (cursor >= length) break;
      nextDigits[cursor] = c;
      cursor++;
    }
    onChange(nextDigits.join(''));
    const focusTarget = Math.min(cursor, length - 1);
    inputsRef.current[focusTarget]?.focus();
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      e.preventDefault();
      const nextDigits = [...digits];
      nextDigits[idx - 1] = '';
      onChange(nextDigits.join(''));
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      inputsRef.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < length - 1) {
      e.preventDefault();
      inputsRef.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    inputsRef.current[Math.min(pasted.length, length - 1)]?.focus();
  };

  const isDark = variant === 'dark';

  return (
    <div className="flex items-center justify-center gap-2" role="group" aria-label="Code OTP">
      {digits.map((digit, idx) => {
        const isFocused = focusedIndex === idx;
        return (
          <div key={idx} className="relative">
            <AnimatePresence>
              {isFocused && (
                <motion.span
                  layoutId={isDark ? 'forge-otp-glow-dark' : 'forge-otp-glow-light'}
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="pointer-events-none absolute -inset-1 rounded-xl"
                  style={{
                    boxShadow: isDark
                      ? '0 0 0 2px rgba(15, 23, 42, 0.45), 0 0 18px rgba(15, 23, 42, 0.18)'
                      : '0 0 0 2px var(--forge-accent-ring, rgba(15, 23, 42, 0.25)), 0 0 14px var(--forge-glow-light, rgba(15, 23, 42, 0.08))',
                  }}
                />
              )}
            </AnimatePresence>
            <input
              ref={(el) => {
                inputsRef.current[idx] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus={autoFocus && idx === 0}
              disabled={disabled}
              maxLength={1}
              value={digit}
              onFocus={() => setFocusedIndex(idx)}
              onBlur={() => setFocusedIndex(-1)}
              onChange={(e) => setAt(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={handlePaste}
              aria-label={`Chiffre ${idx + 1}`}
              className={`relative z-10 w-10 h-11 sm:w-11 sm:h-12 rounded-xl border text-center font-mono text-base font-bold transition-colors focus:outline-none ${
                isDark
                  ? digit
                    ? 'bg-slate-900/40 border-slate-900/70 text-slate-300'
                    : 'bg-slate-900 border-slate-700/90 text-white'
                  : digit
                  ? 'bg-slate-50/70 border-[var(--forge-accent,#2563eb)] text-slate-900'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Insight Picker                                                          */
/* -------------------------------------------------------------------------- */

export interface ForgeInsightItem<T extends string> {
  id: T;
  title: string;
  subtitle: string;
  value: string;
  meta: string;
  icon?: React.ReactNode;
}

interface ForgeInsightPickerProps<T extends string> {
  items: Array<ForgeInsightItem<T>>;
  selectedId: T;
  onSelect: (id: T) => void;
  layoutId?: string;
}

export function ForgeInsightPicker<T extends string>({
  items,
  selectedId,
  onSelect,
  layoutId = 'forge-insight-active',
}: ForgeInsightPickerProps<T>) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {items.map((item) => {
        const active = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`relative text-left p-4 rounded-xl border transition-colors cursor-pointer ${
              active
                ? 'border-transparent text-slate-900'
                : 'bg-slate-50/80 border-slate-200/80 hover:bg-white hover:border-slate-300 text-slate-800'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-white shadow-[0_6px_20px_rgba(15,23,42,0.08)]"
                style={{
                  boxShadow:
                    '0 0 0 1.5px var(--forge-accent, #0f172a), 0 8px 24px -6px var(--forge-glow-light, rgba(15,23,42,0.12))',
                }}
              />
            )}
            <div className="relative z-10 space-y-2">
              <div className="flex items-center gap-2">
                {item.icon && (
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      active ? 'text-white' : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                    style={
                      active
                        ? { backgroundColor: 'var(--forge-accent, #0f172a)' }
                        : undefined
                    }
                  >
                    {item.icon}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">{item.subtitle}</div>
                </div>
              </div>
              <div className="text-lg font-bold font-mono tracking-tight text-slate-900">
                {item.value}
              </div>
              <div className="text-[11px] text-slate-500 truncate">{item.meta}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 7. Spectrum Switcher (Live Accent Palette)                                 */
/* -------------------------------------------------------------------------- */

export type ForgeSpectrumKey = 'blue' | 'emerald' | 'indigo' | 'violet' | 'amber';

interface SpectrumDef {
  key: ForgeSpectrumKey;
  label: string;
  hex: string;
  soft: string;
  ring: string;
  glowLight: string;
  glowDark: string;
}

export const FORGE_SPECTRUMS: SpectrumDef[] = [
  {
    key: 'blue',
    label: 'Noir',
    hex: '#0f172a',
    soft: 'rgba(15, 23, 42, 0.08)',
    ring: 'rgba(15, 23, 42, 0.25)',
    glowLight: 'rgba(15, 23, 42, 0.06)',
    glowDark: 'rgba(255, 255, 255, 0.14)',
  },
  {
    key: 'emerald',
    label: 'Ardoise',
    hex: '#0f172a',
    soft: 'rgba(15, 23, 42, 0.08)',
    ring: 'rgba(15, 23, 42, 0.25)',
    glowLight: 'rgba(15, 23, 42, 0.06)',
    glowDark: 'rgba(255, 255, 255, 0.14)',
  },
  {
    key: 'indigo',
    label: 'Graphite',
    hex: '#0f172a',
    soft: 'rgba(15, 23, 42, 0.08)',
    ring: 'rgba(15, 23, 42, 0.25)',
    glowLight: 'rgba(15, 23, 42, 0.06)',
    glowDark: 'rgba(255, 255, 255, 0.14)',
  },
  {
    key: 'violet',
    label: 'Carbone',
    hex: '#0f172a',
    soft: 'rgba(15, 23, 42, 0.08)',
    ring: 'rgba(15, 23, 42, 0.25)',
    glowLight: 'rgba(15, 23, 42, 0.06)',
    glowDark: 'rgba(255, 255, 255, 0.14)',
  },
  {
    key: 'amber',
    label: 'Anthracite',
    hex: '#0f172a',
    soft: 'rgba(15, 23, 42, 0.08)',
    ring: 'rgba(15, 23, 42, 0.25)',
    glowLight: 'rgba(15, 23, 42, 0.06)',
    glowDark: 'rgba(255, 255, 255, 0.14)',
  },
];

export function applyForgeSpectrum(key: ForgeSpectrumKey) {
  const def = FORGE_SPECTRUMS.find((s) => s.key === key) || FORGE_SPECTRUMS[0];
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--forge-accent', def.hex);
    root.style.setProperty('--forge-accent-soft', def.soft);
    root.style.setProperty('--forge-accent-ring', def.ring);
    root.style.setProperty('--forge-glow-light', def.glowLight);
    root.style.setProperty('--forge-glow-dark', def.glowDark);
    try {
      localStorage.setItem('savapp_forge_spectrum', def.key);
    } catch {}
  }
}

export function getSavedForgeSpectrum(): ForgeSpectrumKey {
  try {
    const raw = localStorage.getItem('savapp_forge_spectrum') as ForgeSpectrumKey | null;
    if (raw && FORGE_SPECTRUMS.some((s) => s.key === raw)) return raw;
  } catch {}
  return 'blue';
}

interface ForgeSpectrumSwitcherProps {
  onChange?: (key: ForgeSpectrumKey, label: string) => void;
}

export const ForgeSpectrumSwitcher: React.FC<ForgeSpectrumSwitcherProps> = ({ onChange }) => {
  const [active, setActive] = useState<ForgeSpectrumKey>(() => getSavedForgeSpectrum());

  useEffect(() => {
    applyForgeSpectrum(active);
  }, [active]);

  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Palette d'accent">
      {FORGE_SPECTRUMS.map((s) => {
        const selected = s.key === active;
        return (
          <button
            key={s.key}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={s.label}
            title={s.label}
            onClick={() => {
              setActive(s.key);
              applyForgeSpectrum(s.key);
              onChange?.(s.key, s.label);
            }}
            className="relative w-5 h-5 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
          >
            {selected && (
              <motion.span
                layoutId="forge-spectrum-ring"
                transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                className="absolute -inset-0.5 rounded-full border-2"
                style={{ borderColor: s.hex }}
              />
            )}
            <span
              className="w-3.5 h-3.5 rounded-full shadow-inner"
              style={{ backgroundColor: s.hex }}
            />
          </button>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 8. Animated Modal Shell                                                    */
/* -------------------------------------------------------------------------- */

interface ForgeModalShellProps {
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
  panelClassName?: string;
}

export const ForgeModalShell: React.FC<ForgeModalShellProps> = ({
  children,
  onClose,
  className = 'z-50',
  panelClassName = 'max-w-md',
}) => (
  <motion.div
    data-forge-modal="true"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.16, ease: FORGE_EASE }}
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose?.();
    }}
    className={`fixed inset-0 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-4 overflow-y-auto ${className}`}
  >
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: 6 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      className={`bg-white rounded-2xl shadow-[0_24px_60px_rgba(15,23,42,0.22)] border border-slate-200/90 w-full my-8 overflow-hidden ${panelClassName}`}
    >
      {children}
    </motion.div>
  </motion.div>
);
