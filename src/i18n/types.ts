/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type AppLanguage = 'fr' | 'en' | 'de' | 'es' | 'it';

export interface LanguageOption {
  code: AppLanguage;
  nativeName: string;
  englishName: string;
  shortCode: string;
  locale: string;
  flag: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  {
    code: 'fr',
    nativeName: 'Français',
    englishName: 'French',
    shortCode: 'FR',
    locale: 'fr-FR',
    flag: '🇫🇷',
  },
  {
    code: 'en',
    nativeName: 'English',
    englishName: 'English',
    shortCode: 'EN',
    locale: 'en-GB',
    flag: '🇬🇧',
  },
  {
    code: 'de',
    nativeName: 'Deutsch',
    englishName: 'German',
    shortCode: 'DE',
    locale: 'de-DE',
    flag: '🇩🇪',
  },
  {
    code: 'es',
    nativeName: 'Español',
    englishName: 'Spanish',
    shortCode: 'ES',
    locale: 'es-ES',
    flag: '🇪🇸',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    englishName: 'Italian',
    shortCode: 'IT',
    locale: 'it-IT',
    flag: '🇮🇹',
  },
] as const;

export const LANGUAGE_STORAGE_KEY = 'savapp_language';
export const DEFAULT_LANGUAGE: AppLanguage = 'fr';

const VALID_CODES = new Set<string>(['fr', 'en', 'de', 'es', 'it']);

export function resolveLanguage(value?: string | null): AppLanguage {
  const normalized = String(value || '').trim().toLowerCase().slice(0, 2);
  if (VALID_CODES.has(normalized)) {
    return normalized as AppLanguage;
  }
  return DEFAULT_LANGUAGE;
}

export function isValidLanguageCode(value?: string | null): value is AppLanguage {
  return VALID_CODES.has(String(value || '').trim().toLowerCase().slice(0, 2));
}

export function hasStoredLanguage(): boolean {
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isValidLanguageCode(raw);
  } catch {
    return false;
  }
}

export function getStoredLanguage(): AppLanguage {
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isValidLanguageCode(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LANGUAGE;
}

export function setStoredLanguage(lang: AppLanguage): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function getLanguageMeta(lang: AppLanguage): LanguageOption {
  return (
    SUPPORTED_LANGUAGES.find((item) => item.code === lang) ||
    SUPPORTED_LANGUAGES[0]
  );
}
