/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AppLanguage } from './types';
import { translatePhrase } from './phraseMap';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'SVG']);
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

const originalTextMap = new WeakMap<Text, string>();
const lastWrittenTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATED_ATTRS)[number], string>>>();
const lastWrittenAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATED_ATTRS)[number], string>>>();

let activeLang: AppLanguage = 'fr';
let observer: MutationObserver | null = null;
let rafId: number | null = null;
const pendingRoots = new Set<Node>();

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.hasAttribute('data-no-translate')) return true;
    if (curr.getAttribute('contenteditable') === 'true') return true;
    curr = curr.parentElement;
  }
  return false;
}

function preserveWhitespace(original: string, translated: string): string {
  const leading = original.match(/^\s*/)?.[0] || '';
  const trailing = original.match(/\s*$/)?.[0] || '';
  return `${leading}${translated.trim()}${trailing}`;
}

function processTextNode(node: Text, lang: AppLanguage): void {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  const current = node.nodeValue ?? '';
  if (!current.trim()) return;

  const prevWritten = lastWrittenTextMap.get(node);
  if (prevWritten === undefined || current !== prevWritten) {
    // Either never processed, or React updated the text node with a new source string
    originalTextMap.set(node, current);
  }

  const sourceText = originalTextMap.get(node) ?? current;
  if (lang === 'fr') {
    if (current !== sourceText) {
      node.nodeValue = sourceText;
    }
    lastWrittenTextMap.set(node, sourceText);
    return;
  }

  const translatedCore = translatePhrase(sourceText, lang);
  const nextValue =
    translatedCore === sourceText ? sourceText : preserveWhitespace(sourceText, translatedCore);
  if (current !== nextValue) {
    node.nodeValue = nextValue;
  }
  lastWrittenTextMap.set(node, nextValue);
}

function processElementAttrs(el: Element, lang: AppLanguage): void {
  if (shouldSkipElement(el)) return;
  for (const attr of TRANSLATED_ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const current = el.getAttribute(attr) ?? '';
    if (!current.trim()) continue;

    let origStore = originalAttrMap.get(el);
    let lastStore = lastWrittenAttrMap.get(el);
    if (!origStore) {
      origStore = {};
      originalAttrMap.set(el, origStore);
    }
    if (!lastStore) {
      lastStore = {};
      lastWrittenAttrMap.set(el, lastStore);
    }

    if (lastStore[attr] === undefined || current !== lastStore[attr]) {
      origStore[attr] = current;
    }

    const source = origStore[attr] ?? current;
    if (lang === 'fr') {
      if (current !== source) el.setAttribute(attr, source);
      lastStore[attr] = source;
      continue;
    }
    const next = translatePhrase(source, lang);
    if (current !== next) el.setAttribute(attr, next);
    lastStore[attr] = next;
  }
}

function walkSubtree(root: Node, lang: AppLanguage): void {
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
    return;
  }

  if (root.nodeType === Node.ELEMENT_NODE) {
    const el = root as Element;
    if (shouldSkipElement(el)) return;
    processElementAttrs(el, lang);
  }

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    null
  );
  let curr: Node | null = walker.nextNode();
  while (curr) {
    if (curr.nodeType === Node.TEXT_NODE) {
      processTextNode(curr as Text, lang);
    } else if (curr.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(curr as Element, lang);
    }
    curr = walker.nextNode();
  }
}

function flushPending(): void {
  rafId = null;
  if (pendingRoots.size === 0) return;
  const roots = Array.from(pendingRoots);
  pendingRoots.clear();
  for (const r of roots) {
    if (r.isConnected) {
      walkSubtree(r, activeLang);
    }
  }
}

function scheduleRoot(node: Node): void {
  pendingRoots.add(node);
  if (rafId === null) {
    rafId = window.requestAnimationFrame(flushPending);
  }
}

export function applyDomLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined' || !document.body) return;
  activeLang = lang;
  document.documentElement.lang = lang;

  // Sweep entire document immediately so switching languages updates every visible node cleanly
  walkSubtree(document.body, lang);

  if (lang === 'fr') {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    pendingRoots.clear();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    return;
  }

  if (!observer) {
    observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => scheduleRoot(n));
        } else if (m.type === 'characterData') {
          scheduleRoot(m.target);
        } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
          scheduleRoot(m.target);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATED_ATTRS],
    });
  }
}
