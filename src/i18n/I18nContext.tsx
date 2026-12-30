/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type AppLanguage,
  type LanguageOption,
  SUPPORTED_LANGUAGES,
  getStoredLanguage,
  hasStoredLanguage,
  resolveLanguage,
  setStoredLanguage,
} from './types';
import { translatePhrase } from './phraseMap';
import { applyDomLanguage } from './domTranslator';

interface I18nContextValue {
  language: AppLanguage;
  hasSelectedLanguage: boolean;
  languages: readonly LanguageOption[];
  setLanguage: (lang: AppLanguage) => void;
  t: (frenchText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'fr',
  hasSelectedLanguage: false,
  languages: SUPPORTED_LANGUAGES,
  setLanguage: () => {},
  t: (s) => s,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(() => getStoredLanguage());
  const [hasSelectedLanguage, setHasSelectedLanguage] = useState<boolean>(() => hasStoredLanguage());

  const setLanguage = useCallback((nextLang: AppLanguage) => {
    const resolved = resolveLanguage(nextLang);
    setStoredLanguage(resolved);
    setLanguageState(resolved);
    setHasSelectedLanguage(true);
    applyDomLanguage(resolved);
  }, []);

  useEffect(() => {
    applyDomLanguage(language);
  }, [language]);

  // Listen for external language updates (e.g., after SQL sync loads shopInfo.language)
  useEffect(() => {
    const onExternalLang = (ev: Event) => {
      const detail = (ev as CustomEvent<{ language?: string }>).detail;
      if (detail?.language) {
        const next = resolveLanguage(detail.language);
        setStoredLanguage(next);
        setLanguageState(next);
        setHasSelectedLanguage(true);
      }
    };
    window.addEventListener('savapp:language-sync', onExternalLang);
    return () => window.removeEventListener('savapp:language-sync', onExternalLang);
  }, []);

  const t = useCallback((frenchText: string) => translatePhrase(frenchText, language), [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      hasSelectedLanguage,
      languages: SUPPORTED_LANGUAGES,
      setLanguage,
      t,
    }),
    [language, hasSelectedLanguage, setLanguage, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function emitLanguageSync(lang?: string | null): void {
  if (!lang || typeof window === 'undefined') return;
  const resolved = resolveLanguage(lang);
  setStoredLanguage(resolved);
  window.dispatchEvent(new CustomEvent('savapp:language-sync', { detail: { language: resolved } }));
}
