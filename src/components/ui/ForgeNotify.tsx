/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { FORGE_EASE } from './ForgePrimitives';

export type ForgeNotifyType = 'success' | 'error' | 'info' | 'warning';

export interface ForgeNotifyItem {
  id: string;
  type: ForgeNotifyType;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ForgeNotifyContextValue {
  notify: (item: Omit<ForgeNotifyItem, 'id'>) => void;
  dismiss: (id: string) => void;
}

const ForgeNotifyContext = createContext<ForgeNotifyContextValue>({
  notify: () => {},
  dismiss: () => {},
});

export function useForgeNotify() {
  return useContext(ForgeNotifyContext);
}

/**
 * Helper to trigger a ForgeUI notification from any module or utility.
 */
export function emitForgeNotify(item: Omit<ForgeNotifyItem, 'id'>) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('savapp:notify', { detail: item }));
  }
}

const ICONS: Record<ForgeNotifyType, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />,
  info: <Info className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />,
};

const BAR_COLORS: Record<ForgeNotifyType, string> = {
  success: 'bg-slate-500 dark:bg-slate-300',
  error: 'bg-rose-500',
  warning: 'bg-slate-500 dark:bg-slate-300',
  info: 'bg-slate-500 dark:bg-slate-300',
};

export const ForgeNotifyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ForgeNotifyItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (payload: Omit<ForgeNotifyItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = payload.durationMs ?? 3800;
      setItems((prev) => [...prev.slice(-3), { ...payload, id, durationMs }]);
      window.setTimeout(() => {
        dismiss(id);
      }, durationMs);
    },
    [dismiss]
  );

  useEffect(() => {
    const onExternalNotify = (e: Event) => {
      const detail = (e as CustomEvent<Omit<ForgeNotifyItem, 'id'>>).detail;
      if (detail?.title) notify(detail);
    };
    window.addEventListener('savapp:notify', onExternalNotify);
    return () => window.removeEventListener('savapp:notify', onExternalNotify);
  }, [notify]);

  return (
    <ForgeNotifyContext.Provider value={{ notify, dismiss }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 32, scale: 0.96 }}
              transition={{ duration: 0.2, ease: FORGE_EASE }}
              className="pointer-events-auto relative overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 shadow-[0_14px_34px_rgba(15,23,42,0.14)] dark:shadow-[0_16px_38px_rgba(0,0,0,0.55)] px-4 py-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5">{ICONS[item.type]}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">{item.title}</div>
                  {item.description && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {item.description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Fermer la notification"
                  className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-md cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: (item.durationMs ?? 3800) / 1000, ease: 'linear' }}
                className={`absolute bottom-0 left-0 right-0 h-0.5 origin-left opacity-70 ${BAR_COLORS[item.type]}`}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ForgeNotifyContext.Provider>
  );
};
