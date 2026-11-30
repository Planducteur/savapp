/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SAVTicket } from '../types';
import { Printer, X, Code, Check, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { QrCodeSvg } from './QrCodeSvg';
import { PatternPreviewSvg } from './PatternPreviewSvg';

const escapeHtmlText = (v: string) =>
  String(v || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

interface ThermalReceiptModalProps {
  ticket: SAVTicket;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({ ticket, onClose }) => {
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [showRawEscPos, setShowRawEscPos] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const trackingUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?track=${encodeURIComponent(ticket.code)}`
      : `/?track=${encodeURIComponent(ticket.code)}`;

  const handlePrint = () => {
    setIsPrinting(true);
    const receiptElement = document.getElementById('printable-receipt-content');

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc && receiptElement) {
        doc.open();
        doc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8">
              <title>Ticket_${escapeHtmlText(ticket.code)}</title>
              <style>
                @page {
                  margin: 0;
                  size: ${paperWidth === '58mm' ? '58mm auto' : '80mm auto'};
                }
                body {
                  margin: 0;
                  padding: ${paperWidth === '58mm' ? '3mm' : '5mm'};
                  font-family: 'JetBrains Mono', Courier, monospace;
                  font-size: ${paperWidth === '58mm' ? '10px' : '11px'};
                  color: #000;
                  background: #fff;
                  width: ${paperWidth === '58mm' ? '54mm' : '76mm'};
                }
                * { box-sizing: border-box; }
                img { max-width: 100%; height: auto; display: block; margin: 0 auto; }
                .text-center { text-align: center; }
                .font-bold { font-weight: bold; }
                .font-semibold { font-weight: 600; }
                .flex { display: flex; }
                .justify-between { justify-content: space-between; }
                .border-b { border-bottom: 1px dashed #555; }
                .border-t { border-top: 1px dashed #555; }
                .pb-3 { padding-bottom: 8px; }
                .py-2\\.5, .py-2 { padding-top: 6px; padding-bottom: 6px; }
                .py-3 { padding-top: 8px; padding-bottom: 8px; }
                .space-y-1 > * + * { margin-top: 4px; }
                .space-y-0\\.5 > * + * { margin-top: 2px; }
                .space-y-2 > * + * { margin-top: 8px; }
                .leading-tight { line-height: 1.25; }
                .leading-relaxed { line-height: 1.4; }
                .italic { font-style: italic; }
                svg { max-width: 100%; height: auto; }
              </style>
            </head>
            <body>
              ${receiptElement.innerHTML}
            </body>
          </html>
        `);
        doc.close();

        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            window.print();
          } finally {
            setTimeout(() => {
              try {
                document.body.removeChild(iframe);
              } catch (_) {}
              setIsPrinting(false);
            }, 1000);
          }
        }, 250);
        return;
      }
    } catch (err) {
      console.warn('Iframe printing fallback to window.print', err);
    }

    window.print();
    setTimeout(() => setIsPrinting(false), 1200);
  };

  const generateRawEscPos = () => {
    const shopName = (api.getShopInfo().name || 'ATELIER SAV').toUpperCase();
    return `[ESC @]                     ; Initialiser imprimante
[ESC a 1]                   ; Centrer texte
================================
${shopName.padStart(Math.floor((32 + shopName.length) / 2), ' ')}
    RÉPARATION ÉLECTRONIQUE    
================================
[ESC a 0]                   ; Aligner gauche
Date : ${new Date(ticket.createdAt).toLocaleDateString('fr-FR')} ${new Date(ticket.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
Ticket N° : ${ticket.code}
Tech : ${ticket.assignedTechnicianName}
--------------------------------
CLIENT :
${ticket.client.civility} ${ticket.client.firstName} ${ticket.client.lastName}
Tél : ${ticket.client.phone}
--------------------------------
APPAREIL :
Type  : ${ticket.device.category.toUpperCase()}
Marque: ${ticket.device.brand}
Modèle: ${ticket.device.model}
N°Sér : ${ticket.device.serialNumber || 'N/A'}
État  : ${ticket.device.aestheticCondition}
${ticket.device.unlockType === 'pattern' ? `Schéma: ${ticket.device.unlockPatternSequence?.map((n) => n + 1).join('-') || 'Tracé'}` : `PIN   : ${ticket.device.passcode || 'Aucun'}`}
--------------------------------
PANNE DÉCLARÉE :
${ticket.reportedProblem}
--------------------------------
[GS k 4 ${ticket.code}]     ; Code-Barres Code128
[GS ( k ... QR Tracking]    ; QR Code ${trackingUrl}
--------------------------------
Prise en charge : ${(ticket.intakeFee ?? 20).toFixed(2)} EUR
Acompte versé   : ${ticket.depositPaid.toFixed(2)} EUR
Reste estimé    : ${ticket.balanceDue.toFixed(2)} EUR
================================
Conservez ce ticket pour le
retrait de votre appareil.
Garantie pièces & MO : 90 jours.
================================
[GS V 0]                    ; Coupe papier automatique`;
  };

  const handleCopyRaw = () => {
    navigator.clipboard.writeText(generateRawEscPos());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Reçu
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span>{ticket.code}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format selector */}
            <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs font-medium">
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  paperWidth === '80mm'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                80 mm (Standard)
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  paperWidth === '58mm'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                58 mm (Compact)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content body */}
        <div className="p-6 bg-slate-100 flex flex-col items-center max-h-[70vh] overflow-y-auto">
          {showRawEscPos ? (
            <div className="w-full bg-slate-950 text-emerald-400 font-mono text-xs p-4 rounded-lg border border-slate-800 shadow-inner overflow-x-auto whitespace-pre">
              {generateRawEscPos()}
            </div>
          ) : (
            <div
              id="printable-receipt-content"
              className={`printable-receipt bg-white text-slate-900 font-mono text-xs p-6 shadow-md border border-slate-300 rounded-xs select-none transition-all ${
                paperWidth === '80mm' ? 'w-[320px]' : 'w-[250px]'
              }`}
            >
              {/* Receipt Header */}
              <div className="text-center pb-3 border-b border-dashed border-slate-400">
                {api.getShopInfo().logoUrl && (
                  <img
                    src={api.getShopInfo().logoUrl}
                    alt="Logo Atelier"
                    className="w-12 h-12 object-contain mx-auto mb-2 grayscale contrast-200"
                  />
                )}
                <div className="font-bold text-sm tracking-wide">{api.getShopInfo().name}</div>
                {api.getShopInfo().legalForm && (
                  <div className="text-[9px] text-slate-500 font-sans">{api.getShopInfo().legalForm}</div>
                )}
                <div className="text-[11px] text-slate-600">Services Réparation & Électronique</div>
                <div className="text-[10px] text-slate-500 mt-1">SIRET : {api.getShopInfo().siret}</div>
                <div className="text-[10px] text-slate-500">{api.getShopInfo().address}, {api.getShopInfo().city}</div>
                <div className="text-[10px] text-slate-500">Tél : {api.getShopInfo().phone}</div>
              </div>

              {/* Receipt Meta */}
              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="flex justify-between font-bold">
                  <span>TICKET PRISE EN CHARGE</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>N° Ticket :</span>
                  <span className="font-bold">{ticket.code}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Date dépôt :</span>
                  <span>{new Date(ticket.createdAt).toLocaleDateString('fr-FR')} {new Date(ticket.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Technicien :</span>
                  <span>{ticket.assignedTechnicianName}</span>
                </div>
              </div>

              {/* Client Info */}
              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-0.5">
                <div className="font-bold text-slate-800">CLIENT :</div>
                <div className="text-slate-900 font-semibold">
                  {ticket.client.civility} {ticket.client.firstName} {ticket.client.lastName}
                </div>
                <div className="text-slate-700">Tél : {ticket.client.phone}</div>
                {ticket.client.company && (
                  <div className="text-slate-600 text-[10px]">Société : {ticket.client.company}</div>
                )}
              </div>

              {/* Device Details */}
              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="font-bold text-slate-800">APPAREIL CONFIÉ :</div>
                <div className="text-slate-900 font-semibold">
                  {ticket.device.brand} {ticket.device.model}
                </div>
                <div className="text-slate-700">Catégorie : {ticket.device.category}</div>
                {ticket.device.serialNumber && (
                  <div className="text-slate-700">N° Série : {ticket.device.serialNumber}</div>
                )}
                <div className="text-slate-700">État esthétique : {ticket.device.aestheticCondition}</div>
                {ticket.device.unlockType === 'pattern' && (ticket.device.unlockPatternSequence?.length || ticket.device.unlockPatternSvg) ? (
                  <div className="py-1">
                    <span className="text-slate-700 block font-bold">Schéma de déverrouillage :</span>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="w-14 h-14 rounded border border-slate-300 bg-white p-0.5 overflow-hidden shrink-0 flex items-center justify-center">
                        <PatternPreviewSvg sequence={ticket.device.unlockPatternSequence} size={50} />
                      </div>
                      <span className="text-[10px] text-slate-600 font-mono">
                        {ticket.device.unlockPatternSequence?.map((n) => n + 1).join('→') || 'Enregistré'}
                      </span>
                    </div>
                  </div>
                ) : ticket.device.passcode ? (
                  <div className="text-slate-700 font-mono">Code PIN : {ticket.device.passcode}</div>
                ) : null}
                {ticket.device.accessoriesLeft.length > 0 && (
                  <div className="text-slate-600 text-[10px]">
                    Accessoires remis : {ticket.device.accessoriesLeft.join(', ')}
                  </div>
                )}
              </div>

              {/* Reported Problem */}
              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="font-bold text-slate-800">SYMPTÔMES & PANNE :</div>
                <div className="text-slate-700 leading-relaxed italic">
                  "{ticket.reportedProblem}"
                </div>
              </div>

              {/* Financial Estimates */}
              <div className="py-2.5 border-b border-dashed border-slate-400 space-y-1">
                <div className="flex justify-between text-slate-700">
                  <span>Prise en charge / Diag :</span>
                  <span>{(ticket.intakeFee ?? 20).toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Acompte versé au dépôt :</span>
                  <span className="font-bold">{ticket.depositPaid.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Solde restant estimé :</span>
                  <span>{ticket.balanceDue.toFixed(2)} € TTC</span>
                </div>
              </div>

              {/* QR Code & Barcode Simulation */}
              <div className="py-3 flex flex-col items-center text-center space-y-2">
                {/* Visual Barcode */}
                <div className="flex items-end justify-center gap-0.5 h-10 w-full px-4 overflow-hidden">
                  {[3, 1, 2, 4, 1, 3, 2, 1, 4, 2, 1, 3, 4, 1, 2, 3, 1, 4, 2, 1, 3, 2, 4, 1, 2, 3, 1, 2, 4, 2, 1, 3].map((w, i) => (
                    <div
                      key={i}
                      className="bg-black h-full"
                      style={{ width: `${w * 1.5}px` }}
                    />
                  ))}
                </div>
                <div className="text-[10px] tracking-widest font-bold">{ticket.code}</div>

                {/* Real Scannable SVG QR Code */}
                <div className="p-2 border border-slate-300 rounded bg-white inline-flex flex-col items-center mt-2">
                  <QrCodeSvg value={trackingUrl} size={96} />
                  <div className="text-[9px] font-semibold text-slate-700 mt-1">
                    Scanner pour suivre votre dossier
                  </div>
                </div>
              </div>

              {/* Receipt Footer & Legal Notice */}
              <div className="pt-2 text-center text-[10px] text-slate-500 leading-tight border-t border-dashed border-slate-400 space-y-1">
                <p className="font-semibold text-slate-700">
                  Présentation obligatoire de ce ticket lors du retrait.
                </p>
                <p>Matériel non réclamé sous 90 jours considéré comme abandonné (art. L441-6 C. Com).</p>
                <div className="flex items-center justify-center gap-1 text-[9px] text-slate-400 pt-1">
                  <ShieldCheck className="w-3 h-3 text-slate-500" />
                  <span>Conforme Loi TVA Anti-Fraude NF525</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-white print:hidden">
          <div className="flex items-center gap-3">
            {showRawEscPos && (
              <button
                type="button"
                onClick={handleCopyRaw}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Code className="w-4 h-4" />}
                <span>{copied ? 'Copié !' : 'Copier Bytecode'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting}
              className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-75 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isPrinting ? 'Impression en cours...' : 'Imprimer Ticket Thermique'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
