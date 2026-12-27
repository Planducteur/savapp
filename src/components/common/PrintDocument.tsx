/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Printer } from 'lucide-react';

export type PrintPageSize = 'A4' | 'A4-landscape' | '80mm' | '58mm';

export interface PrintDocumentOptions {
  targetId?: string;
  element?: HTMLElement | null;
  title?: string;
  pageSize?: PrintPageSize;
  margin?: string;
  extraCss?: string;
}

const escapeTitle = (value: string) =>
  String(value || 'Document').replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[ch] || ch;
  });

function cloneElementForPrint(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;

  // Serialize canvas elements (e.g. signatures) into static <img> so they survive innerHTML
  const sourceCanvases = Array.from(source.querySelectorAll('canvas'));
  const clonedCanvases = Array.from(clone.querySelectorAll('canvas'));
  sourceCanvases.forEach((srcCanvas, idx) => {
    const targetCanvas = clonedCanvases[idx];
    if (!targetCanvas) return;
    try {
      const dataUrl = srcCanvas.toDataURL('image/png');
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = 'Capture';
      img.className = targetCanvas.className;
      img.style.cssText = targetCanvas.style.cssText;
      targetCanvas.replaceWith(img);
    } catch {
      // Ignore tainted canvas
    }
  });

  // Resolve relative <img> src values to absolute URLs so they always load in the isolated iframe
  const sourceImgs = Array.from(source.querySelectorAll('img'));
  const clonedImgs = Array.from(clone.querySelectorAll('img'));
  sourceImgs.forEach((srcImg, idx) => {
    const targetImg = clonedImgs[idx];
    if (!targetImg) return;
    const resolved = srcImg.currentSrc || srcImg.src;
    if (resolved) {
      targetImg.setAttribute('src', resolved);
    }
  });

  // Remove interactive / non-print elements inside the cloned document
  clone.querySelectorAll('.print\\:hidden').forEach((el) => el.remove());

  // Strip active script/embedded content and inline event handlers to eliminate DOM XSS
  clone.querySelectorAll('script, iframe, object, embed, base, meta, form').forEach((el) => el.remove());
  clone.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        return;
      }
      if (
        ['href', 'src', 'xlink:href', 'action', 'formaction'].includes(name) &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))
      ) {
        el.removeAttribute(attr.name);
      }
    });
  });

  return clone;
}

const escapeStyleText = (css: string) => css.replace(/<\/style/gi, '<\\/style');

function isSameOriginUrl(href: string): boolean {
  try {
    return new URL(href, window.location.href).origin === window.location.origin;
  } catch {
    return false;
  }
}

async function collectDocumentStyles(): Promise<{
  stylesHtml: string;
  pendingExternalFallback: boolean;
}> {
  const inlineBlocks: string[] = [];
  const fallbackLinks: string[] = [];
  const sameOriginToFetch: Array<{ href: string; mediaText: string }> = [];
  const handledNodes = new Set<Element>();
  let pendingExternalFallback = false;

  Array.from(document.styleSheets).forEach((sheet) => {
    if (sheet.disabled) return;
    const owner = sheet.ownerNode as Element | null;
    const mediaText = sheet.media?.mediaText?.trim() || '';
    try {
      const rules = sheet.cssRules;
      if (!rules) return;
      const cssText = Array.from(rules)
        .map((rule) => rule.cssText)
        .join('\n');
      if (cssText.trim()) {
        const wrapped =
          mediaText && mediaText.toLowerCase() !== 'all'
            ? `@media ${mediaText} {\n${cssText}\n}`
            : cssText;
        inlineBlocks.push(`<style>${escapeStyleText(wrapped)}</style>`);
        if (owner) handledNodes.add(owner);
      }
    } catch {
      if (sheet.href) {
        if (owner) handledNodes.add(owner);
        if (isSameOriginUrl(sheet.href)) {
          sameOriginToFetch.push({ href: sheet.href, mediaText });
        } else {
          fallbackLinks.push(`<link rel="stylesheet" href="${escapeTitle(sheet.href)}">`);
        }
      }
    }
  });

  // Fallback for any <style> or <link> not yet reflected in document.styleSheets
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => {
    if (handledNodes.has(el)) return;
    if (el.tagName.toLowerCase() === 'link') {
      const link = el as HTMLLinkElement;
      if (link.href) {
        if (isSameOriginUrl(link.href)) {
          sameOriginToFetch.push({ href: link.href, mediaText: link.media?.trim() || '' });
        } else {
          fallbackLinks.push(`<link rel="stylesheet" href="${escapeTitle(link.href)}">`);
        }
      }
    } else {
      inlineBlocks.push(el.outerHTML);
    }
  });

  // Only performs async fetch in the rare case a same-origin stylesheet blocked cssRules
  if (sameOriginToFetch.length > 0) {
    await Promise.all(
      sameOriginToFetch.map(async ({ href, mediaText }) => {
        try {
          const resp = await fetch(href, { credentials: 'same-origin' });
          if (resp.ok) {
            const cssText = await resp.text();
            if (cssText.trim()) {
              const wrapped =
                mediaText && mediaText.toLowerCase() !== 'all'
                  ? `@media ${mediaText} {\n${cssText}\n}`
                  : cssText;
              inlineBlocks.push(`<style>${escapeStyleText(wrapped)}</style>`);
              return;
            }
          }
        } catch {
          // Fall back to <link> below
        }
        fallbackLinks.push(`<link rel="stylesheet" href="${escapeTitle(href)}">`);
        pendingExternalFallback = true;
      })
    );
  }

  return {
    stylesHtml: `${inlineBlocks.join('\n')}\n${fallbackLinks.join('\n')}`,
    pendingExternalFallback,
  };
}

function buildPageCss(pageSize: PrintPageSize, margin?: string): string {
  if (pageSize === '58mm' || pageSize === '80mm') {
    const is58 = pageSize === '58mm';
    const bodyWidth = is58 ? '54mm' : '76mm';
    const padding = is58 ? '3mm' : '5mm';
    const fontSize = is58 ? '10px' : '11px';
    return `
      @page {
        margin: ${margin || '0'};
        size: ${pageSize} auto;
      }
      body {
        margin: 0;
        padding: ${padding};
        width: ${bodyWidth};
        background: #ffffff !important;
        color: #000000 !important;
        font-family: 'JetBrains Mono', Courier, monospace;
        font-size: ${fontSize};
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    `;
  }

  const sizeValue = pageSize === 'A4-landscape' ? 'A4 landscape' : 'A4 portrait';
  return `
    @page {
      size: ${sizeValue};
      margin: ${margin || '10mm 12mm'};
    }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: 'Fira Sans', 'Trebuchet MS', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  `;
}

/**
 * Prints a DOM element in an isolated hidden iframe and triggers the browser's
 * native Print Dialog so the user can choose their printer or PDF output.
 */
export async function printDocument(options: PrintDocumentOptions): Promise<boolean> {
  const targetElement =
    options.element || (options.targetId ? document.getElementById(options.targetId) : null);

  if (!targetElement) {
    window.print();
    return true;
  }

  const pageSize: PrintPageSize = options.pageSize || 'A4';
  const clonedNode = cloneElementForPrint(targetElement);
  const { stylesHtml, pendingExternalFallback } = await collectDocumentStyles();
  const pageCss = buildPageCss(pageSize, options.margin);
  const docTitle = escapeTitle(options.title || document.title || 'Document');

  // Check whether all existing images are already loaded so we can preserve user-gesture when possible
  const allOriginalImagesLoaded = Array.from(targetElement.querySelectorAll('img')).every(
    (img) => img.complete
  );

  return new Promise((resolve) => {

    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
      iframe.style.position = 'fixed';
      iframe.style.left = '-10000px';
      iframe.style.top = '0';
      iframe.style.width =
        pageSize === '58mm'
          ? '58mm'
          : pageSize === '80mm'
          ? '80mm'
          : pageSize === 'A4-landscape'
          ? '1123px'
          : '794px';
      iframe.style.height = '1123px';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      document.body.appendChild(iframe);

      const iframeWin = iframe.contentWindow;
      const doc = iframeWin?.document;
      if (!iframeWin || !doc) {
        try {
          document.body.removeChild(iframe);
        } catch {
          // ignore
        }
        window.print();
        resolve(true);
        return;
      }

      doc.open();
      doc.write(`
        <!DOCTYPE html>
        <html lang="fr">
          <head>
            <meta charset="utf-8" />
            <title>${docTitle}</title>
            ${stylesHtml}
            <style>
              ${pageCss}
              * {
                box-sizing: border-box;
                box-shadow: none !important;
                backdrop-filter: none !important;
                font-variant-numeric: normal !important;
              }
              :root {
                --font-sans: 'Fira Sans', 'Trebuchet MS', sans-serif;
              }
              .printable-doc,
              .printable-receipt {
                border: none !important;
                box-shadow: none !important;
                padding: 0 !important;
                margin: 0 !important;
                width: 100% !important;
                max-width: none !important;
                max-height: none !important;
                overflow: visible !important;
                border-radius: 0 !important;
                background: #ffffff !important;
              }
              .printable-doc {
                font-family: 'Fira Sans', 'Trebuchet MS', sans-serif !important;
              }
              .print\\:hidden {
                display: none !important;
              }
              img {
                max-width: 100%;
              }
              tr, .break-inside-avoid {
                break-inside: avoid;
                page-break-inside: avoid;
              }
              ${(options.extraCss || '').replace(/</g, '\\3C ')}
            </style>
          </head>
          <body>
            <div class="${escapeTitle(clonedNode.className)} ${pageSize === '58mm' || pageSize === '80mm' ? 'printable-receipt' : 'printable-doc'}">
              ${clonedNode.innerHTML}
            </div>
          </body>
        </html>
      `);
      doc.close();

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        try {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        } catch {
          // ignore
        }
        resolve(true);
      };

      const triggerPrint = () => {
        try {
          iframeWin.onafterprint = () => cleanup();
          iframeWin.focus();
          iframeWin.print();
        } catch {
          window.print();
        } finally {
          setTimeout(cleanup, 2000);
        }
      };

      const pendingLinks = pendingExternalFallback
        ? Array.from(doc.querySelectorAll('link[rel="stylesheet"]')).filter((link) => {
            const linkEl = link as HTMLLinkElement;
            const href = linkEl.href || '';
            return isSameOriginUrl(href) && !linkEl.sheet;
          })
        : [];
      const pendingImgs = Array.from(doc.querySelectorAll('img')).filter((img) => !img.complete);

      if (allOriginalImagesLoaded && pendingLinks.length === 0 && pendingImgs.length === 0) {
        // Trigger immediately on next frame to keep browser user-activation intact
        requestAnimationFrame(() => {
          triggerPrint();
        });
      } else {
        let pending = pendingLinks.length + pendingImgs.length;
        if (pending === 0) {
          requestAnimationFrame(() => triggerPrint());
        } else {
          let printed = false;
          const tryOnce = () => {
            if (printed) return;
            printed = true;
            triggerPrint();
          };
          const onDone = () => {
            pending -= 1;
            if (pending <= 0) tryOnce();
          };
          pendingImgs.forEach((img) => {
            img.addEventListener('load', onDone, { once: true });
            img.addEventListener('error', onDone, { once: true });
          });
          pendingLinks.forEach((link) => {
            link.addEventListener('load', onDone, { once: true });
            link.addEventListener('error', onDone, { once: true });
          });
          setTimeout(tryOnce, 1500);
        }
      }
    } catch (err) {
      console.warn('[PrintDocument] Iframe print fallback to window.print:', err);
      window.print();
      resolve(false);
    }
  });
}

export interface PrintDocumentButtonProps {
  targetId?: string;
  targetRef?: React.RefObject<HTMLElement | null>;
  documentTitle?: string;
  pageSize?: PrintPageSize;
  margin?: string;
  extraCss?: string;
  label?: string;
  printingLabel?: string;
  className?: string;
  iconClassName?: string;
  disabled?: boolean;
  title?: string;
  onBeforePrint?: () => void;
  onAfterPrint?: () => void;
}

export const PrintDocumentButton: React.FC<PrintDocumentButtonProps> = ({
  targetId,
  targetRef,
  documentTitle = 'Document',
  pageSize = 'A4',
  margin,
  extraCss,
  label = 'Imprimer',
  printingLabel = 'Ouverture impression...',
  className = 'flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg transition-colors cursor-pointer',
  iconClassName = 'w-4 h-4',
  disabled = false,
  title = "Ouvrir la fenêtre d'impression et choisir l'imprimante",
  onBeforePrint,
  onAfterPrint,
}) => {
  const [isPrinting, setIsPrinting] = useState(false);

  const handleClick = async () => {
    if (isPrinting || disabled) return;
    setIsPrinting(true);
    try {
      onBeforePrint?.();
      await printDocument({
        targetId,
        element: targetRef?.current || null,
        title: documentTitle,
        pageSize,
        margin,
        extraCss,
      });
      onAfterPrint?.();
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPrinting || disabled}
      title={title}
      className={className}
    >
      <Printer className={iconClassName} />
      <span>{isPrinting ? printingLabel : label}</span>
    </button>
  );
};
