/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useEffect } from 'react';
import { SAVTicket } from '../types';
import { api } from '../services/api';
import { X, Check, RotateCcw, FileText, CheckCircle2, ShieldCheck, Printer, Tablet } from 'lucide-react';

interface DevisSignatureModalProps {
  ticket: SAVTicket;
  onClose: () => void;
  onDevisSigned: (updatedTicket: SAVTicket) => void;
}

export const DevisSignatureModal: React.FC<DevisSignatureModalProps> = ({
  ticket,
  onClose,
  onDevisSigned,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [signerName, setSignerName] = useState(`${ticket.client.firstName} ${ticket.client.lastName}`);
  const [sentToDisplay, setSentToDisplay] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  const handlePrintDevis = () => {
    setIsPrinting(true);
    const contentElement = document.getElementById('printable-devis-content');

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
      if (doc && contentElement) {
        doc.open();
        let stylesHtml = '';
        document.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => {
          stylesHtml += el.outerHTML;
        });

        doc.write(`
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8">
              <title>Devis_${String(ticket.code || '').replace(/[&<>"']/g, '')}</title>
              ${stylesHtml}
              <style>
                @page {
                  size: A4 portrait;
                  margin: 12mm 15mm;
                }
                body {
                  margin: 0;
                  padding: 0;
                  background: #fff !important;
                  color: #000 !important;
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }
                .printable-doc {
                  border: none !important;
                  box-shadow: none !important;
                  padding: 0 !important;
                  width: 100% !important;
                }
              </style>
            </head>
            <body>
              <div class="printable-doc">
                ${contentElement.innerHTML}
              </div>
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
        }, 300);
        return;
      }
    } catch (err) {
      console.warn('Iframe print error', err);
    }

    window.print();
    setTimeout(() => setIsPrinting(false), 1200);
  };

  // Ensure devis exists
  useEffect(() => {
    if (!ticket.devis) {
      api.generateDevis(ticket.id);
    }
  }, [ticket.id, ticket.devis]);

  const handleStartDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    setHasDrawn(true);

    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.lineTo(x, y);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const handleStopDrawing = () => {
    setIsDrawing(false);
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleValidateDevis = () => {
    const canvas = canvasRef.current;
    let signatureSvg = ticket.devis?.clientSignatureSvg;

    if (canvas && hasDrawn) {
      signatureSvg = canvas.toDataURL('image/png');
    }

    if (!signatureSvg && !ticket.devis?.clientSignatureSvg) {
      alert('Veuillez apposer votre signature sur l\'écran avant de valider le devis.');
      return;
    }

    const updated = api.signDevis(ticket.id, signatureSvg || '');
    onDevisSigned(updated);
  };

  const devisNumber = ticket.devis?.devisNumber || `DEV-${ticket.code.replace('SAV-', '')}`;
  const isApproved = ticket.devis?.status === 'approved';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 print:hidden">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Devis de Réparation & Signature Client
              </h2>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                {devisNumber}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body: Devis Sheet */}
        <div className="p-6 bg-slate-100 max-h-[75vh] overflow-y-auto space-y-6">
          {/* Printable Devis Paper */}
          <div id="printable-devis-content" className="bg-white p-8 rounded-lg border border-slate-200 shadow-sm text-xs space-y-6 printable-doc">
            {/* Top Info Grid */}
            <div className="flex justify-between items-start border-b border-slate-200 pb-4">
              <div>
                <h1 className="text-base font-bold text-slate-900 tracking-tight">
                  {api.getShopInfo().name || 'Mon Atelier SAV'}
                </h1>
                <p className="text-slate-600 mt-0.5">
                  {[api.getShopInfo().address, `${api.getShopInfo().postalCode} ${api.getShopInfo().city}`.trim()]
                    .filter(Boolean)
                    .join(', ') || 'Adresse à configurer'}
                </p>
                <p className="text-slate-500 text-[11px] font-mono">
                  {[
                    api.getShopInfo().siret ? `SIRET : ${api.getShopInfo().siret}` : '',
                    api.getShopInfo().tvaIntracom ? `TVA : ${api.getShopInfo().tvaIntracom}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'SIRET à configurer dans Paramètres'}
                </p>
                <p className="text-slate-500 text-[11px]">Atelier Réparation Électronique & Micro-Soudure</p>
              </div>

              <div className="text-right">
                <div className="text-sm font-bold text-slate-900 font-mono">{devisNumber}</div>
                <div className="text-slate-500 mt-1">
                  Date émission : {new Date().toLocaleDateString('fr-FR')}
                </div>
                <div className="text-slate-500">
                  Dossier SAV : <span className="font-mono font-semibold">{ticket.code}</span>
                </div>
              </div>
            </div>

            {/* Client and Device details */}
            <div className="grid grid-cols-2 gap-6 p-4 bg-slate-50 rounded-lg">
              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block mb-1">
                  Destinataire :
                </span>
                <p className="font-semibold text-slate-900">
                  {ticket.client.civility} {ticket.client.firstName} {ticket.client.lastName}
                </p>
                {ticket.client.company && <p className="text-slate-700">{ticket.client.company}</p>}
                <p className="text-slate-600">{ticket.client.address}</p>
                <p className="text-slate-600">{ticket.client.postalCode} {ticket.client.city}</p>
                <p className="text-slate-600 font-mono mt-1">Tél : {ticket.client.phone}</p>
              </div>

              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block mb-1">
                  Appareil concerné :
                </span>
                <p className="font-semibold text-slate-900">
                  {ticket.device.brand} {ticket.device.model}
                </p>
                <p className="text-slate-600">Catégorie : {ticket.device.category}</p>
                {ticket.device.serialNumber && (
                  <p className="text-slate-600 font-mono">S/N : {ticket.device.serialNumber}</p>
                )}
                <p className="text-slate-600 italic mt-1">Panne : "{ticket.reportedProblem}"</p>
              </div>
            </div>

            {/* Devis Line Items */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="px-3 py-2">Désignation des Prestations & Pièces</th>
                    <th className="px-3 py-2 text-right">Qté</th>
                    <th className="px-3 py-2 text-right">P.U HT</th>
                    <th className="px-3 py-2 text-right">TVA</th>
                    <th className="px-3 py-2 text-right">Total HT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {/* Intake / Diagnostic standard line */}
                  <tr>
                    <td className="px-3 py-2 font-sans font-medium text-slate-900">
                      Prise en charge atelier & diagnostic technique
                    </td>
                    <td className="px-3 py-2 text-right">1</td>
                    <td className="px-3 py-2 text-right">{((ticket.intakeFee ?? 20) / 1.2).toFixed(2)} €</td>
                    <td className="px-3 py-2 text-right">20%</td>
                    <td className="px-3 py-2 text-right">{((ticket.intakeFee ?? 20) / 1.2).toFixed(2)} €</td>
                  </tr>

                  {ticket.allocatedParts.map((part) => (
                    <tr key={part.partId}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-900">
                        {part.partName} <span className="text-[10px] text-slate-400 font-mono">({part.sku})</span>
                      </td>
                      <td className="px-3 py-2 text-right">{part.quantity}</td>
                      <td className="px-3 py-2 text-right">{part.unitPriceHT.toFixed(2)} €</td>
                      <td className="px-3 py-2 text-right">{part.tvaRate}%</td>
                      <td className="px-3 py-2 text-right">{part.totalHT.toFixed(2)} €</td>
                    </tr>
                  ))}

                  {ticket.laborItems.map((labor) => (
                    <tr key={labor.id}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-900">
                        {labor.description}
                      </td>
                      <td className="px-3 py-2 text-right">1</td>
                      <td className="px-3 py-2 text-right">{labor.rateHT.toFixed(2)} €</td>
                      <td className="px-3 py-2 text-right">{labor.tvaRate}%</td>
                      <td className="px-3 py-2 text-right">{labor.totalHT.toFixed(2)} €</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Tax Calculation */}
            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 font-mono text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Sous-total HT :</span>
                  <span>{ticket.totalHT.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>TVA (20.00%) :</span>
                  <span>{ticket.totalTVA.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Montant Total TTC :</span>
                  <span>{ticket.totalTTC.toFixed(2)} €</span>
                </div>

                {ticket.depositPaid > 0 && (
                  <div className="flex justify-between text-blue-700">
                    <span>Acompte réglé :</span>
                    <span>-{ticket.depositPaid.toFixed(2)} €</span>
                  </div>
                )}

                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1.5 border-t border-slate-300">
                  <span>Net à payer TTC :</span>
                  <span>{ticket.balanceDue.toFixed(2)} €</span>
                </div>
              </div>
            </div>

            {/* Legal Notice */}
            <div className="text-[10px] text-slate-500 leading-relaxed border-t border-slate-200 pt-3">
              <p>
                Devis valable 30 jours à compter de sa date d'émission.
              </p>
              <p className="mt-1">
                La signature ci-dessous vaut bon pour accord et autorisation d'intervention sur l'appareil.
              </p>
            </div>

            {/* Signature Area */}
            <div className="pt-4 border-t border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-slate-900 text-xs">
                  Bon pour accord et exécution des réparations :
                </span>
                {isApproved && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Devis validé et signé électroniquement</span>
                  </div>
                )}
              </div>

              {isApproved ? (
                <div className="p-4 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-emerald-900">
                      Signé par {signerName}
                    </p>
                    <p className="text-[11px] text-emerald-700 font-mono mt-0.5">
                      Horodatage : {ticket.devis?.signedAt ? new Date(ticket.devis.signedAt).toLocaleString('fr-FR') : 'Horodaté'}
                    </p>
                  </div>
                  {ticket.devis?.clientSignatureSvg && (
                    <img
                      src={ticket.devis.clientSignatureSvg}
                      alt="Signature Client"
                      className="h-12 border border-emerald-300 rounded bg-white p-1"
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="border-2 border-dashed border-slate-300 rounded-lg p-2 bg-slate-50 flex flex-col items-center">
                    <canvas
                      ref={canvasRef}
                      width={500}
                      height={120}
                      onMouseDown={handleStartDrawing}
                      onMouseMove={handleDraw}
                      onMouseUp={handleStopDrawing}
                      onMouseLeave={handleStopDrawing}
                      onTouchStart={handleStartDrawing}
                      onTouchMove={handleDraw}
                      onTouchEnd={handleStopDrawing}
                      className="bg-white rounded border border-slate-200 cursor-crosshair touch-none w-full max-w-lg h-28"
                    />
                    <div className="text-[11px] text-slate-400 mt-1">
                      Signez ci-dessus avec la souris, le doigt ou un stylet
                    </div>
                  </div>

                  <div className="flex justify-between items-center">
                    <button
                      type="button"
                      onClick={handleClearSignature}
                      className="flex items-center gap-1 px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 bg-slate-200 hover:bg-slate-300 rounded-md transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Effacer</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleValidateDevis}
                      className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition-colors"
                    >
                      <Check className="w-4 h-4" />
                      <span>Confirmer & Signer Électroniquement</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 bg-white print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintDevis}
              disabled={isPrinting}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span>{isPrinting ? 'Ouverture impression...' : 'Imprimer Devis A4'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                api.setActiveCustomerTicket(ticket.id);
                setSentToDisplay(true);
                setTimeout(() => setSentToDisplay(false), 3500);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg shadow-2xs transition-colors ${
                sentToDisplay
                  ? 'bg-blue-600 text-white'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
              }`}
              title="Valider et diffuser ce devis sur la borne/tablette client pour signature"
            >
              <Tablet className="w-4 h-4" />
              <span>{sentToDisplay ? '✓ Validé & Diffusé sur Borne Client' : 'Valider & Envoyer sur Borne Client'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
