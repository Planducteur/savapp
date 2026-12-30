import termsFr from '../../CONDITIONS-UTILISATION_FR.md?raw';
import termsEn from '../../CONDITIONS-UTILISATION_EN.md?raw';
import termsDe from '../../CONDITIONS-UTILISATION_DE.md?raw';
import termsEs from '../../CONDITIONS-UTILISATION_ES.md?raw';
import termsIt from '../../CONDITIONS-UTILISATION_IT.md?raw';
import type { AppLanguage } from './types';

export const TERMS_OF_USE_BY_LANG: Record<AppLanguage, string> = {
  fr: termsFr,
  en: termsEn,
  de: termsDe,
  es: termsEs,
  it: termsIt,
};

export type TermsBlock =
  | { kind: 'h1'; text: string }
  | { kind: 'h2'; text: string }
  | { kind: 'hr' }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'p'; text: string };

export function parseTermsMarkdown(markdown: string): TermsBlock[] {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: TermsBlock[] = [];
  let listKind: 'ul' | 'ol' | null = null;
  let listItems: string[] = [];

  const flushList = () => {
    if (listKind && listItems.length > 0) {
      blocks.push({ kind: listKind, items: listItems });
    }
    listKind = null;
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (/^-{3,}$/.test(line)) {
      flushList();
      blocks.push({ kind: 'hr' });
      continue;
    }

    if (line.startsWith('# ')) {
      flushList();
      blocks.push({ kind: 'h1', text: line.slice(2).trim() });
      continue;
    }

    if (line.startsWith('## ')) {
      flushList();
      blocks.push({ kind: 'h2', text: line.slice(3).trim() });
      continue;
    }

    if (line.startsWith('### ')) {
      flushList();
      blocks.push({ kind: 'h2', text: line.slice(4).trim() });
      continue;
    }

    const ulMatch = line.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listKind !== 'ul') {
        flushList();
        listKind = 'ul';
      }
      listItems.push(ulMatch[1]);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listKind !== 'ol') {
        flushList();
        listKind = 'ol';
      }
      listItems.push(olMatch[1]);
      continue;
    }

    flushList();
    blocks.push({ kind: 'p', text: line });
  }

  flushList();
  return blocks;
}

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'code'; value: string };

export function tokenizeTermsInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}
