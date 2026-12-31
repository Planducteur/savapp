/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check } from 'lucide-react';
import { FORGE_EASE } from './ForgePrimitives';

interface ParsedOption {
  kind: 'option';
  value: string;
  label: string;
  disabled: boolean;
  index: number;
}

interface ParsedGroup {
  kind: 'group';
  label: string;
}

type ParsedEntry = ParsedOption | ParsedGroup;

interface OpenMenuState {
  select: HTMLSelectElement;
  rect: DOMRect;
  entries: ParsedEntry[];
  options: ParsedOption[];
  selectedValue: string;
  activeIndex: number;
  openUp: boolean;
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
}

function isEnhanceableSelect(target: EventTarget | null): HTMLSelectElement | null {
  if (!(target instanceof HTMLSelectElement)) return null;
  if (target.disabled || target.multiple || target.size > 1) return null;
  if (target.dataset.nativeSelect === 'true') return null;
  return target;
}

function parseSelectEntries(select: HTMLSelectElement): {
  entries: ParsedEntry[];
  options: ParsedOption[];
} {
  const entries: ParsedEntry[] = [];
  const options: ParsedOption[] = [];

  const pushOption = (opt: HTMLOptionElement) => {
    const label = (opt.textContent ?? opt.label ?? opt.value).trim();
    const parsed: ParsedOption = {
      kind: 'option',
      value: opt.value,
      label: label || opt.value,
      disabled: opt.disabled,
      index: options.length,
    };
    options.push(parsed);
    entries.push(parsed);
  };

  Array.from(select.children).forEach((child) => {
    if (child instanceof HTMLOptGroupElement) {
      entries.push({ kind: 'group', label: child.label || '' });
      Array.from(child.children).forEach((sub) => {
        if (sub instanceof HTMLOptionElement) {
          pushOption(sub);
        }
      });
    } else if (child instanceof HTMLOptionElement) {
      pushOption(child);
    }
  });

  return { entries, options };
}

function computeMenuLayout(rect: DOMRect, optionCount: number) {
  const viewportW = window.innerWidth;
  const viewportH = window.innerHeight;
  const margin = 12;
  const gap = 6;
  const desiredMax = 280;
  const estimatedHeight = Math.min(desiredMax, Math.max(48, optionCount * 36 + 12));

  const spaceBelow = viewportH - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const openUp = spaceBelow < Math.min(estimatedHeight, 180) && spaceAbove > spaceBelow;

  const availableHeight = Math.max(120, Math.min(desiredMax, openUp ? spaceAbove : spaceBelow));
  const width = Math.min(
    viewportW - margin * 2,
    Math.max(rect.width, 168)
  );
  const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));

  return {
    openUp,
    left,
    top: openUp ? undefined : rect.bottom + gap,
    bottom: openUp ? viewportH - rect.top + gap : undefined,
    width,
    maxHeight: availableHeight,
  };
}

function commitSelectValue(select: HTMLSelectElement, nextValue: string) {
  if (select.value === nextValue) return;
  const descriptor = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value'
  );
  if (descriptor?.set) {
    descriptor.set.call(select, nextValue);
  } else {
    select.value = nextValue;
  }
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

export const ForgeGlobalSelectMenu: React.FC = () => {
  const [menu, setMenu] = useState<OpenMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeOptionRef = useRef<HTMLButtonElement | null>(null);
  const lastToggleAtRef = useRef<number>(0);
  const typeAheadRef = useRef<{ buffer: string; timer: number | null }>({
    buffer: '',
    timer: null,
  });

  const menuStateRef = useRef<OpenMenuState | null>(null);
  menuStateRef.current = menu;

  const closeMenu = useCallback((restoreFocus = false) => {
    const current = menuStateRef.current;
    if (current?.select) {
      current.select.removeAttribute('data-forge-select-open');
      current.select.removeAttribute('aria-expanded');
      if (restoreFocus && current.select.isConnected) {
        current.select.focus({ preventScroll: true });
      }
    }
    setMenu(null);
  }, []);

  const openForSelect = useCallback(
    (select: HTMLSelectElement) => {
      const current = menuStateRef.current;
      if (current?.select && current.select !== select) {
        current.select.removeAttribute('data-forge-select-open');
        current.select.removeAttribute('aria-expanded');
      }

      const { entries, options } = parseSelectEntries(select);
      if (options.length === 0) return;

      const rect = select.getBoundingClientRect();
      const layout = computeMenuLayout(rect, options.length);
      const selectedIdx = options.findIndex((o) => o.value === select.value);
      const firstEnabledIdx = options.findIndex((o) => !o.disabled);

      select.setAttribute('data-forge-select-open', 'true');
      select.setAttribute('aria-expanded', 'true');

      setMenu({
        select,
        rect,
        entries,
        options,
        selectedValue: select.value,
        activeIndex: selectedIdx >= 0 ? selectedIdx : Math.max(0, firstEnabledIdx),
        ...layout,
      });
    },
    []
  );

  // Scroll selected/active option into view when opening or navigating
  useLayoutEffect(() => {
    if (!menu) return;
    activeOptionRef.current?.scrollIntoView({ block: 'nearest' });
  }, [menu?.select, menu?.activeIndex]);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const select = isEnhanceableSelect(e.target);
      if (select) {
        e.preventDefault();
        lastToggleAtRef.current = performance.now();
        select.focus({ preventScroll: true });
        if (menuStateRef.current?.select === select) {
          closeMenu(false);
        } else {
          openForSelect(select);
        }
        return;
      }

      if (menuStateRef.current && !menuRef.current?.contains(e.target as Node)) {
        closeMenu(false);
      }
    };

    const handleClick = (e: MouseEvent) => {
      const select = isEnhanceableSelect(e.target);
      if (!select) return;
      // Suppress native popup on click (e.g. touch taps or synthetic clicks)
      e.preventDefault();
      if (performance.now() - lastToggleAtRef.current < 320) {
        return;
      }
      if (menuStateRef.current?.select === select) {
        closeMenu(false);
      } else {
        openForSelect(select);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const current = menuStateRef.current;

      if (!current) {
        const select = isEnhanceableSelect(e.target);
        if (!select) return;
        if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          openForSelect(select);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }

      if (e.key === 'Tab') {
        closeMenu(false);
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        setMenu((prev) => {
          if (!prev || prev.options.length === 0) return prev;
          let idx = prev.activeIndex;
          for (let step = 0; step < prev.options.length; step++) {
            idx = (idx + dir + prev.options.length) % prev.options.length;
            if (!prev.options[idx].disabled) {
              return { ...prev, activeIndex: idx };
            }
          }
          return prev;
        });
        return;
      }

      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        setMenu((prev) => {
          if (!prev || prev.options.length === 0) return prev;
          const indices =
            e.key === 'Home'
              ? prev.options.map((_, i) => i)
              : prev.options.map((_, i) => prev.options.length - 1 - i);
          const next = indices.find((i) => !prev.options[i].disabled);
          return next !== undefined ? { ...prev, activeIndex: next } : prev;
        });
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const chosen = current.options[current.activeIndex];
        if (chosen && !chosen.disabled) {
          commitSelectValue(current.select, chosen.value);
        }
        closeMenu(true);
        return;
      }

      // Type-ahead jump to matching option
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (typeAheadRef.current.timer) {
          window.clearTimeout(typeAheadRef.current.timer);
        }
        typeAheadRef.current.buffer += e.key.toLowerCase();
        const query = typeAheadRef.current.buffer;
        typeAheadRef.current.timer = window.setTimeout(() => {
          typeAheadRef.current.buffer = '';
        }, 550);

        setMenu((prev) => {
          if (!prev) return prev;
          const hit = prev.options.find(
            (o) => !o.disabled && o.label.toLowerCase().startsWith(query)
          );
          if (hit) return { ...prev, activeIndex: hit.index };
          const partial = prev.options.find(
            (o) => !o.disabled && o.label.toLowerCase().includes(query)
          );
          return partial ? { ...prev, activeIndex: partial.index } : prev;
        });
      }
    };

    const handleScroll = (e: Event) => {
      if (!menuStateRef.current) return;
      if (menuRef.current?.contains(e.target as Node)) return;
      closeMenu(false);
    };

    const handleResize = () => {
      if (menuStateRef.current) {
        closeMenu(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      if (typeAheadRef.current.timer) {
        window.clearTimeout(typeAheadRef.current.timer);
      }
      if (menuStateRef.current?.select) {
        menuStateRef.current.select.removeAttribute('data-forge-select-open');
        menuStateRef.current.select.removeAttribute('aria-expanded');
      }
    };
  }, [closeMenu, openForSelect]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {menu && (
        <motion.div
          key="forge-global-select-menu"
          ref={menuRef}
          role="listbox"
          initial={{
            opacity: 0,
            y: menu.openUp ? 7 : -7,
            scale: 0.96,
          }}
          animate={{
            opacity: 1,
            y: 0,
            scale: 1,
          }}
          exit={{
            opacity: 0,
            y: menu.openUp ? 4 : -4,
            scale: 0.975,
            transition: { duration: 0.12, ease: FORGE_EASE },
          }}
          transition={{ type: 'spring', stiffness: 480, damping: 34, mass: 0.65 }}
          style={{
            position: 'fixed',
            left: menu.left,
            top: menu.top,
            bottom: menu.bottom,
            width: menu.width,
            maxHeight: menu.maxHeight,
            transformOrigin: menu.openUp ? 'bottom center' : 'top center',
            zIndex: 99999,
          }}
          data-forge-select-menu="true"
          className="overflow-y-auto overscroll-contain rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md p-1.5 shadow-[0_20px_44px_-12px_rgba(15,23,42,0.22),0_4px_12px_-4px_rgba(15,23,42,0.08)] dark:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.7),0_0_0_1px_rgba(148,163,184,0.12)]"
        >
          {menu.entries.map((entry, idx) => {
            if (entry.kind === 'group') {
              return (
                <div
                  key={`g-${idx}-${entry.label}`}
                  className="px-2.5 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none"
                >
                  {entry.label}
                </div>
              );
            }

            const isSelected = entry.value === menu.selectedValue;
            const isActive = entry.index === menu.activeIndex;

            return (
              <button
                key={`o-${entry.index}-${entry.value}`}
                ref={isActive ? activeOptionRef : undefined}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={entry.disabled}
                onMouseEnter={() => {
                  if (!entry.disabled && menu.activeIndex !== entry.index) {
                    setMenu((prev) =>
                      prev ? { ...prev, activeIndex: entry.index } : prev
                    );
                  }
                }}
                onMouseDown={(e) => {
                  // Prevent losing focus/triggering underlying listeners before selection
                  e.preventDefault();
                }}
                onClick={() => {
                  if (entry.disabled) return;
                  commitSelectValue(menu.select, entry.value);
                  closeMenu(true);
                }}
                className={`relative w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors duration-100 ${
                  entry.disabled
                    ? 'opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-500'
                    : isSelected
                    ? 'font-semibold text-[var(--forge-accent,#0f172a)] dark:text-white cursor-pointer'
                    : isActive
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-medium cursor-pointer'
                    : 'text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer'
                }`}
                style={
                  isSelected && !entry.disabled
                    ? {
                        backgroundColor: isActive
                          ? 'var(--forge-accent-soft, rgba(15, 23, 42, 0.10))'
                          : 'var(--forge-accent-soft, rgba(15, 23, 42, 0.06))',
                      }
                    : undefined
                }
              >
                <span className="truncate">{entry.label}</span>
                {isSelected && (
                  <motion.span
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                    className="shrink-0 flex items-center"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </motion.span>
                )}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
