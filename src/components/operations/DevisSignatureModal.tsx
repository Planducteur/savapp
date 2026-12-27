/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState, useEffect } from 'react';
import { SAVTicket } from '@/src/types';
import { api } from '@/src/services/api';
import { X, Check, RotateCcw, CheckCircle2, Tablet, QrCode, AlertCircle } from 'lucide-react';
import { PrintDocumentButton } from '@/src/components/common/PrintDocument';
import { QrCodeSvg } from '@/src/components/common/QrCodeSvg';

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
  const [signerName] = useState(
    `${ticket.client?.firstName || ''} ${ticket.client?.lastName || ''}`.trim() || 'Client'
  );
  const [sentToDisplay, setSentToDisplay] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const isClosed = ticket.status === 'closed';

  // Ensure devis exists on open tickets only; closed tickets stay viewable/printable without throwing
  useEffect(() => {
    if (!ticket.devis && !isClosed) {
      try {
        api.generateDevis(ticket.id);
      } catch (err) {
        console.warn('[DevisSignatureModal] Impossible de générer le devis :', err);
      }
    }
  }, [ticket.id, ticket.devis, isClosed]);

  const handleStartDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    setHasDrawn(true);
    if (signError) setSignError(null);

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
    if (isClosed) {
      setSignError("Ce ticket est clôturé : le devis reste consultable et imprimable sans signature.");
      return;
    }

    const canvas = canvasRef.current;
    let signatureSvg = ticket.devis?.clientSignatureSvg;

    if (canvas && hasDrawn) {
      signatureSvg = canvas.toDataURL('image/png');
    }

    if (!signatureSvg && !ticket.devis?.clientSignatureSvg) {
      setSignError("Veuillez apposer votre signature sur l'écran avant de valider le devis.");
      return;
    }

    setSignError(null);
    try {
      const updated = api.signDevis(ticket.id, signatureSvg || '');
      onDevisSigned(updated);
    } catch (err: any) {
      setSignError(err?.message || 'Impossible de valider la signature du devis.');
    }
  };

  const shopInfo = api.getShopInfo();
  const devisNumber = ticket.devis?.devisNumber || `DEV-${ticket.code.replace('SAV-', '')}`;
  const isApproved = ticket.devis?.status === 'approved';
  const devisSignUrl = `${window.location.origin}${window.location.pathname}?track=${encodeURIComponent(ticket.code)}&sign=devis`;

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
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-900">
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
            <div className="flex justify-between items-end border-b border-slate-200 pb-4 gap-4">
              <div className="flex flex-col items-start gap-4">
                {shopInfo.logoUrl && (
                  <img
                    src={shopInfo.logoUrl}
                    alt={shopInfo.name || 'Logo entreprise'}
                    className="h-20 w-auto max-w-[240px] object-contain shrink-0"
                  />
                )}
                <div>
                  <h1 className="text-base font-bold text-slate-900 tracking-wide uppercase">
                    {shopInfo.name || 'Mon Atelier SAV'}
                  </h1>
                  <p className="text-slate-600 mt-0.5">
                    {[shopInfo.address, `${shopInfo.postalCode} ${shopInfo.city}`.trim()]
                      .filter(Boolean)
                      .join(', ') || 'Adresse à configurer'}
                  </p>
                  <p className="text-slate-600 text-[11px] mt-0.5">
                    {[
                      shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
                      shopInfo.email ? `Email : ${shopInfo.email}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Téléphone et email à configurer dans Paramètres'}
                  </p>
                  {(shopInfo.legalForm || shopInfo.rcsCity) && (
                    <p className="text-slate-500 text-[11px] mt-0.5">
                      {[shopInfo.legalForm, shopInfo.rcsCity].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                    {shopInfo.siret ? `SIRET : ${shopInfo.siret}` : 'SIRET à configurer dans Paramètres'}
                  </p>
                  {shopInfo.tvaIntracom && (
                    <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                      TVA : {shopInfo.tvaIntracom}
                    </p>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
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
            <div className="grid grid-cols-2 gap-6 p-4 bg-slate-50 rounded-lg border border-slate-200/80 break-inside-avoid">
              <div className="space-y-0.5">
                <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block mb-1.5">
                  Destinataire :
                </span>
                <p className="font-semibold text-slate-900">
                  {ticket.client.civility} {ticket.client.firstName} {ticket.client.lastName}
                </p>
                {ticket.client.company && <p className="text-slate-700">{ticket.client.company}</p>}
                {ticket.client.address && <p className="text-slate-600">{ticket.client.address}</p>}
                {(ticket.client.postalCode || ticket.client.city) && (
                  <p className="text-slate-600">
                    {ticket.client.postalCode} {ticket.client.city}
                  </p>
                )}
                <p className="text-slate-600 font-mono pt-0.5">Tél : {ticket.client.phone}</p>
              </div>

              <div className="space-y-0.5">
                <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block mb-1.5">
                  Appareil concerné :
                </span>
                <p className="font-semibold text-slate-900">
                  {ticket.device.brand} {ticket.device.model}
                </p>
                <p className="text-slate-600">Catégorie : {ticket.device.category}</p>
                {ticket.device.serialNumber && (
                  <p className="text-slate-600 font-mono">S/N : {ticket.device.serialNumber}</p>
                )}
                <p className="text-slate-600 italic pt-0.5">Panne : "{ticket.reportedProblem}"</p>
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

                  {(ticket.allocatedParts || []).map((part) => (
                    <tr key={part.partId}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-900">
                        {part.partName} <span className="text-[10px] text-slate-400 font-mono">({part.sku})</span>
                      </td>
                      <td className="px-3 py-2 text-right">{part.quantity}</td>
                      <td className="px-3 py-2 text-right">{Number(part.unitPriceHT || 0).toFixed(2)} €</td>
                      <td className="px-3 py-2 text-right">{part.tvaRate}%</td>
                      <td className="px-3 py-2 text-right">{Number(part.totalHT || 0).toFixed(2)} €</td>
                    </tr>
                  ))}

                  {(ticket.laborItems || []).map((labor) => (
                    <tr key={labor.id}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-900">
                        {labor.description}
                      </td>
                      <td className="px-3 py-2 text-right">1</td>
                      <td className="px-3 py-2 text-right">{Number(labor.rateHT || 0).toFixed(2)} €</td>
                      <td className="px-3 py-2 text-right">{labor.tvaRate}%</td>
                      <td className="px-3 py-2 text-right">{Number(labor.totalHT || 0).toFixed(2)} €</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Tax Calculation */}
            <div className="flex justify-end pt-1 break-inside-avoid">
              <div className="w-64 space-y-1.5 font-mono text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Sous-total HT :</span>
                  <span>{Number(ticket.totalHT || 0).toFixed(2)} €</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>TVA (20.00%) :</span>
                  <span>{Number(ticket.totalTVA || 0).toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                  <span>Montant Total TTC :</span>
                  <span>{Number(ticket.totalTTC || 0).toFixed(2)} €</span>
                </div>

                {Number(ticket.depositPaid || 0) > 0 && (
                  <div className="flex justify-between text-slate-900">
                    <span>Acompte réglé :</span>
                    <span>-{Number(ticket.depositPaid || 0).toFixed(2)} €</span>
                  </div>
                )}

                <div className="flex justify-between font-bold text-sm text-slate-900 pt-1.5 border-t border-slate-300">
                  <span>Net à payer TTC :</span>
                  <span>{Number(ticket.balanceDue || 0).toFixed(2)} €</span>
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
            <div className="pt-4 border-t border-slate-200 break-inside-avoid">
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-slate-900 text-xs">
                  Bon pour accord et exécution des réparations :
                </span>
                {isApproved && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Devis validé et signé électroniquement</span>
                  </div>
                )}
              </div>

              {isApproved ? (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-900">
                      Signé par {signerName}
                    </p>
                    <p className="text-[11px] text-slate-900 font-mono mt-0.5">
                      Horodatage : {ticket.devis?.signedAt ? new Date(ticket.devis.signedAt).toLocaleString('fr-FR') : 'Horodaté'}
                    </p>
                  </div>
                  {ticket.devis?.clientSignatureSvg && (
                    <img
                      src={ticket.devis.clientSignatureSvg}
                      alt="Signature Client"
                      className="h-12 border border-slate-300 rounded bg-white p-1"
                    />
                  )}
                </div>
              ) : (
                <>
                  {/* Interactive On-Screen Signature Canvas (hidden when printing) */}
                  <div className="space-y-2.5 print:hidden">
                    {isClosed ? (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>
                          Ce dossier a été clôturé sans signature préalable du devis. Vous pouvez tout de même consulter et imprimer ce devis A4 sans signature.
                        </span>
                      </div>
                    ) : (
                      <>
                        {signError && (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-medium">
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                            <span>{signError}</span>
                          </div>
                        )}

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
                      </>
                    )}

                    <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <QrCodeSvg
                          value={devisSignUrl}
                          size={44}
                          className="shrink-0 rounded border border-slate-200 p-0.5 bg-white"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 flex items-center gap-1">
                            <QrCode className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                            <span>QR Code de signature mobile inclus à l'impression</span>
                          </div>
                          <p className="text-[10px] text-slate-500 truncate">
                            Sur papier ou PDF, le client peut soit signer à la main, soit scanner le QR code pour signer en ligne.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Print / PDF Signature Block: Handwritten Box + Scannable QR Code */}
                  <div className="hidden print:grid grid-cols-12 gap-4 items-stretch">
                    <div className="col-span-7 border border-slate-300 rounded-lg p-3.5 bg-white flex flex-col justify-between min-h-[124px]">
                      <div className="text-[11px] font-semibold text-slate-700">
                        Signature manuscrite (version papier) :
                      </div>
                      <div className="text-[10px] text-slate-400 pt-14 border-t border-dashed border-slate-200 mt-auto">
                        Date : ____ / ____ / ________ &nbsp;&nbsp; Précédée de « Lu et approuvé »
                      </div>
                    </div>

                    <div className="col-span-5 border border-slate-200 rounded-lg p-3 bg-slate-50 flex items-center gap-3">
                      <QrCodeSvg
                        value={devisSignUrl}
                        size={86}
                        className="shrink-0 rounded border border-slate-200 p-1 bg-white"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-slate-900 text-[11px] leading-tight">
                          Signer en ligne (QR Code)
                        </div>
                        <p className="text-[9.5px] text-slate-600 leading-snug">
                          Scannez ce code avec votre smartphone pour consulter et signer ce devis électroniquement.
                        </p>
                        <div className="text-[9px] font-mono text-slate-500 pt-0.5">
                          {devisNumber}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 bg-white print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <PrintDocumentButton
              targetId="printable-devis-content"
              documentTitle={`Devis_${devisNumber}_${ticket.code}`}
              pageSize="A4"
              label="Imprimer Devis A4"
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 rounded-lg transition-colors cursor-pointer"
              iconClassName="w-4 h-4 text-slate-600"
            />

            <button
              type="button"
              onClick={() => {
                api.setActiveCustomerTicket(ticket.id);
                setSentToDisplay(true);
                setTimeout(() => setSentToDisplay(false), 3500);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg shadow-2xs transition-colors ${
                sentToDisplay
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-50 text-slate-900 hover:bg-slate-100 border border-slate-200'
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
