/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Invoice, ShopInfo, StandaloneDevis } from '../types';

export interface GeneratedPdfResult {
  filename: string;
  base64: string;
  blob: Blob;
}

const formatDateFr = (isoOrDate: string): string => {
  if (!isoOrDate) return '-';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) {
    return new Date(`${isoOrDate}T12:00:00`).toLocaleDateString('fr-FR');
  }
  const d = new Date(isoOrDate);
  return Number.isNaN(d.getTime()) ? isoOrDate : d.toLocaleDateString('fr-FR');
};

const rasterizeLogoToPng = async (
  logoUrl?: string
): Promise<{ dataUrl: string; width: number; height: number } | null> => {
  if (!logoUrl || typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 160;
          const h = img.naturalHeight || img.height || 80;
          const maxW = 480;
          const scale = w > maxW ? maxW / w : 1;
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, cw, ch);
          resolve({ dataUrl: canvas.toDataURL('image/png'), width: cw, height: ch });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = logoUrl;
    } catch {
      resolve(null);
    }
  });
};

const getPaymentMethodLabel = (method: Invoice['paymentMethod']): string => {
  switch (method) {
    case 'card':
      return 'Carte Bancaire';
    case 'cash':
      return 'Espèces';
    case 'transfer':
      return 'Virement SEPA';
    case 'cheque':
      return 'Chèque';
    default:
      return 'Avoir Client';
  }
};

const getPaymentStatusLabel = (inv: Invoice): string => {
  if (inv.paymentStatus === 'paid') return 'Acquittée';
  if (inv.paymentStatus === 'cancelled') return `Soldée / ${inv.creditNoteNumber || 'Avoir'}`;
  if (inv.paymentStatus === 'overdue') return 'En retard';
  return 'En attente de règlement';
};

const getDevisStatusLabel = (status: StandaloneDevis['status']): string => {
  switch (status) {
    case 'approved':
      return 'Validé / Signé';
    case 'rejected':
      return 'Refusé';
    case 'draft':
      return 'Brouillon';
    default:
      return 'En attente de signature';
  }
};

export async function generateDocumentPdfBase64(params: {
  type: 'invoice' | 'devis';
  shopInfo: ShopInfo;
  invoice?: Invoice;
  devis?: StandaloneDevis;
}): Promise<GeneratedPdfResult> {
  const { type, shopInfo, invoice, devis } = params;
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header Left: Logo + Shop
  let headerLeftY = y;
  const rasterLogo = await rasterizeLogoToPng(shopInfo.logoUrl);
  if (rasterLogo) {
    const ratio = rasterLogo.width / Math.max(1, rasterLogo.height);
    const logoH = 16;
    const logoW = Math.min(48, logoH * ratio);
    try {
      doc.addImage(rasterLogo.dataUrl, 'PNG', margin, headerLeftY, logoW, logoH);
      headerLeftY += logoH + 4;
    } catch {
      // Ignore logo raster error
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text((shopInfo.name || 'Mon Atelier SAV').toUpperCase(), margin, headerLeftY);
  headerLeftY += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  const addrLine = [shopInfo.address, `${shopInfo.postalCode || ''} ${shopInfo.city || ''}`.trim()]
    .filter(Boolean)
    .join(', ');
  if (addrLine) {
    const wrappedAddr = doc.splitTextToSize(addrLine, 95);
    doc.text(wrappedAddr, margin, headerLeftY);
    headerLeftY += wrappedAddr.length * 4;
  }
  const contactLine = [shopInfo.phone ? `Tél : ${shopInfo.phone}` : '', shopInfo.email ? `Email : ${shopInfo.email}` : '']
    .filter(Boolean)
    .join(' · ');
  if (contactLine) {
    doc.text(contactLine, margin, headerLeftY);
    headerLeftY += 4;
  }
  const legalLine = [shopInfo.legalForm, shopInfo.rcsCity].filter(Boolean).join(' · ');
  if (legalLine) {
    doc.text(legalLine, margin, headerLeftY);
    headerLeftY += 4;
  }
  if (shopInfo.siret) {
    doc.text(`SIRET : ${shopInfo.siret}`, margin, headerLeftY);
    headerLeftY += 4;
  }
  if (shopInfo.tvaIntracom) {
    doc.text(`TVA : ${shopInfo.tvaIntracom}`, margin, headerLeftY);
    headerLeftY += 4;
  }

  // Header Right: Document Meta
  let headerRightY = y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  if (type === 'invoice') {
    doc.setTextColor(37, 99, 235);
    doc.text('FACTURE', pageWidth - margin, headerRightY, { align: 'right' });
  } else {
    doc.setTextColor(124, 58, 237);
    doc.text('DEVIS RÉPARATION', pageWidth - margin, headerRightY, { align: 'right' });
  }
  headerRightY += 6;

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  const docNum = type === 'invoice' ? `N° ${invoice?.invoiceNumber || ''}` : devis?.devisNumber || '';
  doc.text(docNum, pageWidth - margin, headerRightY, { align: 'right' });
  headerRightY += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (type === 'invoice' && invoice) {
    doc.text(`Date d'émission : ${formatDateFr(invoice.date)}`, pageWidth - margin, headerRightY, { align: 'right' });
    headerRightY += 4.2;
    doc.text(`Échéance : ${formatDateFr(invoice.dueDate)}`, pageWidth - margin, headerRightY, { align: 'right' });
    headerRightY += 4.2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(
      `Règlement : ${getPaymentMethodLabel(invoice.paymentMethod)} (${getPaymentStatusLabel(invoice)})`,
      pageWidth - margin,
      headerRightY,
      { align: 'right' }
    );
    headerRightY += 4.5;
  } else if (devis) {
    doc.text(`Date d'émission : ${formatDateFr(devis.date)}`, pageWidth - margin, headerRightY, { align: 'right' });
    headerRightY += 4.2;
    doc.text(`Valable jusqu'au : ${formatDateFr(devis.validUntil)}`, pageWidth - margin, headerRightY, { align: 'right' });
    headerRightY += 4.2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(`Statut : ${getDevisStatusLabel(devis.status)}`, pageWidth - margin, headerRightY, { align: 'right' });
    headerRightY += 4.5;
  }

  y = Math.max(headerLeftY, headerRightY) + 3;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Client & Operation box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  const boxStartY = y;

  let clientLines: string[] = [];
  let rightLines: string[] = [];

  if (type === 'invoice' && invoice) {
    clientLines.push(invoice.clientName);
    if (invoice.buyerSiret) clientLines.push(`SIREN / SIRET : ${invoice.buyerSiret}`);
    if (invoice.buyerTvaIntracom) clientLines.push(`TVA Intracom : ${invoice.buyerTvaIntracom}`);
    if (invoice.chorusServiceCode) clientLines.push(`Code service (Chorus Pro) : ${invoice.chorusServiceCode}`);
    if (invoice.chorusEngagementNumber) clientLines.push(`N° d'engagement : ${invoice.chorusEngagementNumber}`);
    if (invoice.chorusContractNumber) clientLines.push(`N° de marché : ${invoice.chorusContractNumber}`);
    if (invoice.clientAddress) clientLines.push(invoice.clientAddress);
    if (invoice.clientPhone) clientLines.push(`Tél : ${invoice.clientPhone}`);
    if (invoice.clientEmail) clientLines.push(invoice.clientEmail);

    const catLabel =
      invoice.operationCategory === 'goods'
        ? 'Livraison de biens'
        : invoice.operationCategory === 'mixed'
        ? 'Mixte (Biens & Services)'
        : 'Prestation de services';
    rightLines.push(`Catégorie : ${catLabel}`);
    rightLines.push(`Livraison : ${invoice.deliveryAddress || 'Identique à la facturation'}`);
    rightLines.push(
      `Origine : ${
        invoice.ticketCode
          ? `Dossier ${invoice.ticketCode}`
          : invoice.posSaleId
          ? `Vente Caisse ${invoice.posSaleId}`
          : 'Facturation Directe'
      }`
    );
  } else if (devis) {
    clientLines.push(devis.clientName);
    if (devis.clientPhone) clientLines.push(`Tél : ${devis.clientPhone}`);
    if (devis.clientEmail) clientLines.push(devis.clientEmail);
    if (devis.deviceDescription) rightLines.push(`Appareil : ${devis.deviceDescription}`);
    if (devis.ticketCode) rightLines.push(`Dossier : ${devis.ticketCode}`);
  }

  const wrappedClient = clientLines.flatMap((line) => doc.splitTextToSize(line, 86));
  const wrappedRight = rightLines.flatMap((line) => doc.splitTextToSize(line, 76));
  const boxH = Math.max(wrappedClient.length, wrappedRight.length, 2) * 4.5 + 10;

  doc.roundedRect(margin, boxStartY, contentWidth, boxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(type === 'invoice' ? 'FACTURÉ À (ACHETEUR) :' : 'CLIENT :', margin + 4, boxStartY + 5);
  if (wrappedRight.length > 0) {
    doc.text(type === 'invoice' ? 'OPÉRATION :' : 'MATÉRIEL :', pageWidth - margin - 4, boxStartY + 5, {
      align: 'right',
    });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  let cy = boxStartY + 10;
  wrappedClient.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.text(line, margin + 4, cy);
    cy += 4.3;
  });

  let ry = boxStartY + 10;
  doc.setFont('helvetica', 'normal');
  wrappedRight.forEach((line) => {
    doc.text(line, pageWidth - margin - 4, ry, { align: 'right' });
    ry += 4.3;
  });

  y = boxStartY + boxH + 7;

  // Items Table Header
  const colDescX = margin + 2;
  const colQtyX = margin + 96;
  const colPuX = margin + 118;
  const colTvaX = margin + 135;
  const colHtX = margin + 157;
  const colTtcX = pageWidth - margin - 2;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Désignation', colDescX, y + 4.8);
    doc.text('Qté', colQtyX, y + 4.8, { align: 'right' });
    doc.text('P.U. HT', colPuX, y + 4.8, { align: 'right' });
    doc.text('TVA', colTvaX, y + 4.8, { align: 'right' });
    doc.text('Total HT', colHtX, y + 4.8, { align: 'right' });
    doc.text('Total TTC', colTtcX, y + 4.8, { align: 'right' });
    y += 8;
  };

  drawTableHeader();

  const items = type === 'invoice' ? invoice?.items || [] : devis?.items || [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);

  for (const it of items) {
    const descLines = doc.splitTextToSize(it.description || '-', 76);
    const rowH = Math.max(6, descLines.length * 4.2 + 2);
    if (y + rowH > 255) {
      doc.addPage();
      y = 18;
      drawTableHeader();
    }
    doc.text(descLines, colDescX, y + 4);
    doc.text(String(it.quantity), colQtyX, y + 4, { align: 'right' });
    doc.text(`${Number(it.unitPriceHT).toFixed(2)} €`, colPuX, y + 4, { align: 'right' });
    doc.text(`${Number(it.tvaRate)}%`, colTvaX, y + 4, { align: 'right' });
    doc.text(`${Number(it.totalHT).toFixed(2)} €`, colHtX, y + 4, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(`${Number(it.totalTTC).toFixed(2)} €`, colTtcX, y + 4, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += rowH;
    doc.setDrawColor(241, 245, 249);
    doc.line(margin, y, pageWidth - margin, y);
  }

  y += 6;
  if (y > 235) {
    doc.addPage();
    y = 20;
  }

  // VAT Breakdown (Left) + Totals (Right)
  const vatMap = new Map<number, { baseHT: number; vat: number; ttc: number }>();
  for (const it of items) {
    const rate = Number(it.tvaRate) || 0;
    const prev = vatMap.get(rate) || { baseHT: 0, vat: 0, ttc: 0 };
    const vatAmt = Number((it.totalTTC - it.totalHT).toFixed(2));
    vatMap.set(rate, {
      baseHT: Number((prev.baseHT + it.totalHT).toFixed(2)),
      vat: Number((prev.vat + vatAmt).toFixed(2)),
      ttc: Number((prev.ttc + it.totalTTC).toFixed(2)),
    });
  }
  const vatRows = Array.from(vatMap.entries()).sort((a, b) => b[0] - a[0]);

  const vatBoxH = Math.max(18, vatRows.length * 5 + 11);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, 92, vatBoxH, 2, 2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('Ventilation fiscale TVA :', margin + 3, y + 5);

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Taux', margin + 3, y + 9.5);
  doc.text('Base HT', margin + 38, y + 9.5, { align: 'right' });
  doc.text('TVA', margin + 62, y + 9.5, { align: 'right' });
  doc.text('TTC', margin + 88, y + 9.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  let vy = y + 14;
  for (const [rate, row] of vatRows) {
    doc.text(`${rate.toFixed(2)} %`, margin + 3, vy);
    doc.text(`${row.baseHT.toFixed(2)} €`, margin + 38, vy, { align: 'right' });
    doc.text(`${row.vat.toFixed(2)} €`, margin + 62, vy, { align: 'right' });
    doc.text(`${row.ttc.toFixed(2)} €`, margin + 88, vy, { align: 'right' });
    vy += 4.5;
  }

  // Right Totals
  const totalHT = type === 'invoice' ? invoice?.totalHT || 0 : devis?.totalHT || 0;
  const totalTVA = type === 'invoice' ? invoice?.totalTVA || 0 : devis?.totalTVA || 0;
  const totalTTC = type === 'invoice' ? invoice?.totalTTC || 0 : devis?.totalTTC || 0;

  let ty = y + 4;
  const labelX = margin + 110;
  const valX = pageWidth - margin;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Total Net HT :', labelX, ty);
  doc.text(`${totalHT.toFixed(2)} €`, valX, ty, { align: 'right' });
  ty += 5.5;

  doc.text('Total TVA :', labelX, ty);
  doc.text(`${totalTVA.toFixed(2)} €`, valX, ty, { align: 'right' });
  ty += 5.5;

  doc.setDrawColor(203, 213, 225);
  doc.line(labelX, ty - 2, valX, ty - 2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Total TTC :', labelX, ty + 2);
  doc.setTextColor(type === 'invoice' ? 29 : 109, type === 'invoice' ? 78 : 40, type === 'invoice' ? 216 : 217);
  doc.text(`${totalTTC.toFixed(2)} €`, valX, ty + 2, { align: 'right' });
  ty += 7;

  if (type === 'invoice' && invoice && Number(invoice.depositPaid || 0) > 0) {
    const dep = Number(invoice.depositPaid || 0);
    const net = Math.max(0, Number((invoice.totalTTC - dep).toFixed(2)));
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(29, 78, 216);
    doc.text('Acompte déjà versé :', labelX, ty);
    doc.text(`-${dep.toFixed(2)} €`, valX, ty, { align: 'right' });
    ty += 5;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(invoice.paymentStatus === 'paid' ? 'Solde Réglé :' : 'Net à payer :', labelX, ty);
    doc.text(`${net.toFixed(2)} €`, valX, ty, { align: 'right' });
    ty += 5;
  }

  y = Math.max(y + vatBoxH, ty) + 6;

  // Notes
  const notes = type === 'invoice' ? invoice?.notes : devis?.notes;
  if (notes) {
    const noteLines = doc.splitTextToSize(notes, contentWidth - 8);
    const noteBoxH = noteLines.length * 4.2 + 9;
    if (y + noteBoxH > 265) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, contentWidth, noteBoxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text('OBSERVATIONS & CONDITIONS :', margin + 4, y + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(noteLines, margin + 4, y + 9.5);
    y += noteBoxH + 6;
  }

  // Legal Footer
  const footerY = 274;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);

  if (type === 'invoice' && invoice) {
    const vatRegime = invoice.vatOnDebits
      ? "Option pour le paiement de la TVA d'après les débits."
      : 'TVA exigible sur les encaissements (droit commun).';
    doc.text(`${vatRegime} • Format normalisé Factur-X EN 16931.`, pageWidth / 2, footerY, { align: 'center' });
    doc.text(
      "Pas d'escompte pour paiement anticipé. Retard : pénalité 3x taux légal + indemnité forfaitaire 40 € (Art. L441-10 C. com.).",
      pageWidth / 2,
      footerY + 3.5,
      { align: 'center' }
    );
  } else {
    doc.text(
      "Devis gratuit / sans engagement avant signature. Bon pour accord — Signature client précédée de la mention « Bon pour accord ».",
      pageWidth / 2,
      footerY,
      { align: 'center' }
    );
  }

  const shopFooter = [
    shopInfo.name,
    shopInfo.legalForm,
    shopInfo.rcsCity,
    shopInfo.siret ? `SIRET ${shopInfo.siret}` : '',
    shopInfo.tvaIntracom ? `TVA ${shopInfo.tvaIntracom}` : '',
  ]
    .filter(Boolean)
    .join(' • ');
  if (shopFooter) {
    doc.text(shopFooter, pageWidth / 2, footerY + 7, { align: 'center' });
  }

  const filename =
    type === 'invoice'
      ? `Facture_${invoice?.invoiceNumber || 'document'}.pdf`
      : `Devis_${devis?.devisNumber || 'document'}.pdf`;

  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';
  const blob = doc.output('blob');

  return { filename, base64, blob };
}
