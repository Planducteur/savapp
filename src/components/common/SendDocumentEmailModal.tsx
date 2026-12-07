/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Mail,
  Paperclip,
  Send,
  Settings,
  X,
} from 'lucide-react';
import { Invoice, ShopInfo, StandaloneDevis, User } from '../../types';
import { api } from '../../services/api';
import { httpClient } from '../../services/httpClient';
import { generateDocumentPdfBase64 } from '../../utils/documentPdf';
import { EMAIL_PROVIDER_PRESETS, EmailTransportMode } from '../../utils/emailPresets';

interface SendDocumentEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentType: 'invoice' | 'devis';
  invoice?: Invoice;
  devis?: StandaloneDevis;
  shopInfo: ShopInfo;
  currentUser: User;
  onSent?: (info: { to: string; docNumber: string }) => void;
}

interface SmtpStatusResponse {
  configured: boolean;
  mode: EmailTransportMode;
  source: 'runtime' | 'env' | 'sendmail_auto' | 'none';
  sendmailAvailable: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  fromEmail: string;
  fromName: string;
  hasPassword: boolean;
  hasApiKey: boolean;
}

export const SendDocumentEmailModal: React.FC<SendDocumentEmailModalProps> = ({
  isOpen,
  onClose,
  documentType,
  invoice,
  devis,
  shopInfo,
  currentUser,
  onSent,
}) => {
  const isInvoice = documentType === 'invoice';
  const docNumber = isInvoice ? invoice?.invoiceNumber || '' : devis?.devisNumber || '';
  const clientName = isInvoice ? invoice?.clientName || '' : devis?.clientName || '';
  const clientId = isInvoice ? invoice?.clientId : devis?.clientId;
  const totalTTC = isInvoice ? invoice?.totalTTC || 0 : devis?.totalTTC || 0;

  const resolveDefaultEmail = (): string => {
    const direct = (isInvoice ? invoice?.clientEmail : devis?.clientEmail) || '';
    if (direct.trim()) return direct.trim();
    if (clientId) {
      const found = api.getClients().find((c) => c.id === clientId);
      if (found?.email) return found.email.trim();
    }
    return '';
  };

  const buildDefaultSubject = (): string => {
    const shopName = shopInfo.name || 'Notre Atelier';
    return isInvoice
      ? `Facture N° ${docNumber} — ${shopName}`
      : `Devis N° ${docNumber} — ${shopName}`;
  };

  const buildDefaultBody = (): string => {
    const shopName = shopInfo.name || 'Votre Atelier SAV';
    const greeting = clientName ? `Bonjour ${clientName},` : 'Bonjour,';
    if (isInvoice && invoice) {
      const dateStr = new Date(invoice.date).toLocaleDateString('fr-FR');
      const statusText =
        invoice.paymentStatus === 'paid'
          ? 'Cette facture est acquittée.'
          : `Échéance de règlement : ${new Date(invoice.dueDate).toLocaleDateString('fr-FR')}.`;
      return [
        greeting,
        '',
        `Veuillez trouver ci-joint votre facture N° ${invoice.invoiceNumber} du ${dateStr} d'un montant total de ${totalTTC.toFixed(2)} € TTC.`,
        statusText,
        '',
        'Nous restons à votre disposition pour toute question.',
        '',
        'Cordialement,',
        shopName,
        shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
        shopInfo.email ? `Email : ${shopInfo.email}` : '',
      ]
        .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
        .join('\n');
    }

    const validStr = devis?.validUntil
      ? /^\d{4}-\d{2}-\d{2}$/.test(devis.validUntil)
        ? new Date(`${devis.validUntil}T12:00:00`).toLocaleDateString('fr-FR')
        : devis.validUntil
      : '';
    return [
      greeting,
      '',
      `Veuillez trouver ci-joint votre devis N° ${docNumber}${devis?.deviceDescription ? ` concernant : ${devis.deviceDescription}` : ''}, pour un montant total de ${totalTTC.toFixed(2)} € TTC.`,
      validStr ? `Ce devis est valable jusqu'au ${validStr}.` : '',
      '',
      "N'hésitez pas à revenir vers nous pour valider ce devis ou pour toute question.",
      '',
      'Cordialement,',
      shopName,
      shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
      shopInfo.email ? `Email : ${shopInfo.email}` : '',
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  };

  const [to, setTo] = useState(resolveDefaultEmail);
  const [subject, setSubject] = useState(buildDefaultSubject);
  const [message, setMessage] = useState(buildDefaultBody);
  const [attachPdf, setAttachPdf] = useState(true);
  const [attachXml, setAttachXml] = useState(false);

  const [smtpStatus, setSmtpStatus] = useState<SmtpStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [showSmtpSetup, setShowSmtpSetup] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('brevo');
  const [smtpForm, setSmtpForm] = useState({
    mode: 'brevo' as EmailTransportMode,
    host: '',
    port: '587',
    secure: false,
    user: '',
    pass: '',
    apiKey: '',
    fromEmail: shopInfo.email || '',
    fromName: shopInfo.name || 'Atelier SAV',
  });

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTo(resolveDefaultEmail());
    setSubject(buildDefaultSubject());
    setMessage(buildDefaultBody());
    setAttachPdf(true);
    setAttachXml(false);
    setError(null);
    setSuccessMsg(null);
    setShowSmtpSetup(false);

    let cancelled = false;
    setLoadingStatus(true);
    httpClient
      .json<SmtpStatusResponse & { success: boolean }>('/api/v1/email/status')
      .then((res) => {
        if (cancelled) return;
        setSmtpStatus(res);
        const defaultPreset =
          res.mode === 'brevo'
            ? 'brevo'
            : res.mode === 'resend'
            ? 'resend'
            : res.mode === 'sendmail'
            ? 'sendmail'
            : res.host?.includes('hostinger')
            ? 'hostinger'
            : res.host?.includes('ovh')
            ? 'ovh'
            : res.host?.includes('outlook')
            ? 'outlook'
            : res.host?.includes('yahoo')
            ? 'yahoo'
            : res.host?.includes('gmail')
            ? 'gmail'
            : res.configured
            ? 'custom'
            : res.sendmailAvailable
            ? 'sendmail'
            : 'brevo';
        setSelectedPresetId(defaultPreset);
        setSmtpForm((prev) => ({
          ...prev,
          mode: res.configured ? res.mode : res.sendmailAvailable ? 'sendmail' : 'brevo',
          host: res.host || prev.host,
          port: String(res.port || 587),
          secure: Boolean(res.secure),
          user: res.user || prev.user,
          fromEmail: res.fromEmail || shopInfo.email || res.user || prev.fromEmail,
          fromName: res.fromName || shopInfo.name || prev.fromName,
        }));
      })
      .catch(() => {
        if (!cancelled) {
          setSmtpStatus({
            configured: false,
            mode: 'smtp',
            source: 'none',
            sendmailAvailable: false,
            host: '',
            port: 587,
            secure: false,
            user: '',
            fromEmail: '',
            fromName: '',
            hasPassword: false,
            hasApiKey: false,
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, documentType, docNumber]);

  if (!isOpen) return null;

  const isAdmin = currentUser.role === 'admin';
  const activePreset = EMAIL_PROVIDER_PRESETS.find((p) => p.id === selectedPresetId);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = EMAIL_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setError(null);
    setSmtpForm((prev) => ({
      ...prev,
      mode: preset.mode,
      host: preset.host !== undefined ? preset.host : prev.host,
      port: preset.port !== undefined ? preset.port : prev.port,
      secure: preset.secure !== undefined ? preset.secure : prev.secure,
    }));
  };

  const handleSaveSmtpConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmtpSaving(true);
    try {
      const portNum = parseInt(smtpForm.port, 10) || 587;
      const normalizedSecure = portNum === 465 ? true : portNum === 587 ? false : smtpForm.secure;
      const res = await httpClient.json<SmtpStatusResponse & { success: boolean; message?: string }>(
        '/api/v1/email/config',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: smtpForm.mode,
            host: smtpForm.host.trim(),
            port: portNum,
            secure: normalizedSecure,
            user: smtpForm.user.trim(),
            pass: smtpForm.pass,
            apiKey: smtpForm.apiKey.trim(),
            fromEmail: smtpForm.fromEmail.trim() || smtpForm.user.trim(),
            fromName: smtpForm.fromName.trim() || shopInfo.name || 'Atelier SAV',
            verify: true,
          }),
        }
      );
      setSmtpStatus(res);
      setShowSmtpSetup(false);
    } catch (err: any) {
      setError(err?.message || 'Impossible de valider la configuration e-mail.');
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    const pdf = await generateDocumentPdfBase64({
      type: documentType,
      shopInfo,
      invoice,
      devis,
    });
    const url = URL.createObjectURL(pdf.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = pdf.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenMailClient = async () => {
    setError(null);
    if (attachPdf) {
      await handleDownloadPdf();
    }
    const mailtoUrl = `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(
      subject.trim()
    )}&body=${encodeURIComponent(message.trim())}`;
    const link = document.createElement('a');
    link.href = mailtoUrl;
    link.click();
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!to.trim()) {
      setError("Veuillez saisir l'adresse e-mail du destinataire.");
      return;
    }
    if (!smtpStatus?.configured) {
      setError(
        "Aucune messagerie serveur n'est configurée ici. Utilisez « Ouvrir ma messagerie » (immédiat avec Outlook, Yahoo, Gmail, Mail) ou configurez Brevo/Resend/SMTP."
      );
      if (isAdmin) setShowSmtpSetup(true);
      return;
    }

    setSending(true);
    try {
      const attachments: Array<{ filename: string; contentBase64: string; contentType: string }> = [];

      if (attachPdf) {
        const pdf = await generateDocumentPdfBase64({
          type: documentType,
          shopInfo,
          invoice,
          devis,
        });
        attachments.push({
          filename: pdf.filename,
          contentBase64: pdf.base64,
          contentType: 'application/pdf',
        });
      }

      if (isInvoice && invoice && attachXml) {
        const xml = api.generateFacturXXml(invoice);
        const xmlBytes = new TextEncoder().encode(xml);
        let binary = '';
        for (let i = 0; i < xmlBytes.length; i++) {
          binary += String.fromCharCode(xmlBytes[i]);
        }
        attachments.push({
          filename: `${invoice.invoiceNumber}_facturx_en16931.xml`,
          contentBase64: btoa(binary),
          contentType: 'application/xml',
        });
      }

      const res = await httpClient.json<{ success: boolean; message?: string }>('/api/v1/email/send', {
        method: 'POST',
        body: JSON.stringify({
          to: to.trim(),
          replyTo: shopInfo.email?.trim() || undefined,
          subject: subject.trim(),
          text: message.trim(),
          documentType,
          documentNumber: docNumber,
          attachments,
        }),
      });

      setSuccessMsg(res.message || `Document envoyé avec succès à ${to.trim()}.`);
      onSent?.({ to: to.trim(), docNumber });
    } catch (err: any) {
      setError(err?.message || "Échec de l'envoi de l'e-mail.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isInvoice ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'
              }`}
            >
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm truncate">
                Envoyer {isInvoice ? 'la Facture' : 'le Devis'} {docNumber} par e-mail
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {clientName} · {totalTTC.toFixed(2)} € TTC
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          {/* Mail Status Banner */}
          {!loadingStatus && !smtpStatus?.configured && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Envoi automatique serveur non configuré</p>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">
                    Sur Hostinger/OVH avec <span className="font-mono">sendmail</span>, l'envoi fonctionne automatiquement comme PrestaShop. Sur un serveur cloud sans messagerie locale, utilisez{' '}
                    <strong>Ouvrir ma messagerie</strong> (immédiat avec Outlook, Yahoo, Gmail, Mail + PDF téléchargé) ou activez un relais (Brevo API, Hostinger, OVH...).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenMailClient}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir ma messagerie (sans config)</span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowSmtpSetup((prev) => !prev)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>{showSmtpSetup ? 'Fermer config' : 'Configurer envoi serveur'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {!loadingStatus && smtpStatus?.configured && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  Envoi actif (
                  {smtpStatus.mode === 'sendmail'
                    ? 'Serveur hébergeur Sendmail'
                    : smtpStatus.mode === 'brevo'
                    ? 'Brevo API'
                    : smtpStatus.mode === 'resend'
                    ? 'Resend API'
                    : `SMTP ${smtpStatus.host}`}
                  ) · <strong>{smtpStatus.fromEmail}</strong>
                </span>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowSmtpSetup((prev) => !prev)}
                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline shrink-0"
                >
                  {showSmtpSetup ? 'Masquer' : 'Modifier'}
                </button>
              )}
            </div>
          )}

          {/* Inline Admin Quick Config */}
          {showSmtpSetup && isAdmin && (
            <form
              onSubmit={handleSaveSmtpConfig}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
            >
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Fournisseur / Mode d'envoi
                </label>
                <select
                  value={selectedPresetId}
                  onChange={(e) => handleSelectPreset(e.target.value)}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800"
                >
                  {EMAIL_PROVIDER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {activePreset && (
                  <p className="mt-1.5 text-[11px] text-slate-600 flex items-start gap-1.5 bg-white border border-slate-200 rounded-lg p-2">
                    <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                    <span>{activePreset.hint}</span>
                  </p>
                )}
              </div>

              {smtpForm.mode === 'sendmail' && !smtpStatus?.sendmailAvailable && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                  <span className="font-mono">sendmail</span> n'est pas installé sur cet environnement cloud. Choisissez{' '}
                  <strong>Brevo API</strong>, <strong>Hostinger</strong>, <strong>OVH</strong>, ou utilisez{' '}
                  <strong>Ouvrir ma messagerie</strong> ci-dessus.
                </div>
              )}

              {(smtpForm.mode === 'brevo' || smtpForm.mode === 'resend') && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    Clé API {smtpForm.mode === 'brevo' ? 'Brevo' : 'Resend'}{' '}
                    {smtpStatus?.hasApiKey && smtpStatus.mode === smtpForm.mode ? '(laisser vide si inchangée)' : '*'}
                  </label>
                  <input
                    type="password"
                    required={!(smtpStatus?.hasApiKey && smtpStatus.mode === smtpForm.mode)}
                    value={smtpForm.apiKey}
                    onChange={(e) => setSmtpForm({ ...smtpForm, apiKey: e.target.value })}
                    placeholder={smtpForm.mode === 'brevo' ? 'xkeysib-...' : 're_...'}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                  />
                </div>
              )}

              {smtpForm.mode === 'smtp' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                        Serveur SMTP *
                      </label>
                      <input
                        type="text"
                        required
                        value={smtpForm.host}
                        onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })}
                        placeholder="smtp.hostinger.com ou ssl0.ovh.net"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Port *</label>
                      <input
                        type="number"
                        required
                        value={smtpForm.port}
                        onChange={(e) => {
                          const p = e.target.value;
                          setSmtpForm({
                            ...smtpForm,
                            port: p,
                            secure: p === '465' ? true : p === '587' ? false : smtpForm.secure,
                          });
                        }}
                        placeholder="465 ou 587"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                        Identifiant / E-mail SMTP *
                      </label>
                      <input
                        type="text"
                        required
                        value={smtpForm.user}
                        onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })}
                        placeholder="contact@monatelier.fr"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                        Mot de passe / Clé d'app {smtpStatus?.hasPassword ? '(laisser vide si inchangé)' : '*'}
                      </label>
                      <input
                        type="password"
                        required={!smtpStatus?.hasPassword}
                        value={smtpForm.pass}
                        onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })}
                        placeholder="••••••••••••"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    E-mail expéditeur *
                  </label>
                  <input
                    type="email"
                    required={smtpForm.mode !== 'smtp'}
                    value={smtpForm.fromEmail}
                    onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })}
                    placeholder="contact@monatelier.fr"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                    Nom expéditeur
                  </label>
                  <input
                    type="text"
                    value={smtpForm.fromName}
                    onChange={(e) => setSmtpForm({ ...smtpForm, fromName: e.target.value })}
                    placeholder={shopInfo.name || 'Mon Atelier SAV'}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                {smtpForm.mode === 'smtp' ? (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smtpForm.secure}
                      disabled={smtpForm.port === '465' || smtpForm.port === '587'}
                      onChange={(e) => setSmtpForm({ ...smtpForm, secure: e.target.checked })}
                    />
                    <span>
                      SSL/TLS direct ({smtpForm.port === '465' ? 'auto activé' : smtpForm.port === '587' ? 'STARTTLS auto' : 'manuel'})
                    </span>
                  </label>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={smtpSaving || (smtpForm.mode === 'sendmail' && !smtpStatus?.sendmailAvailable)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {smtpSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Vérifier & Enregistrer</span>
                </button>
              </div>
            </form>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Email Compose Form */}
          <form onSubmit={handleSendEmail} className="space-y-3.5">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                E-mail du destinataire *
              </label>
              <input
                type="email"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="client@exemple.fr"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Objet *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Message *</label>
              <textarea
                rows={6}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white leading-relaxed"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700 inline-flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                  <span>Pièces jointes</span>
                </span>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  <span>Télécharger le PDF</span>
                </button>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attachPdf}
                  onChange={(e) => setAttachPdf(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>
                  Joindre le PDF ({isInvoice ? `Facture_${docNumber}.pdf` : `Devis_${docNumber}.pdf`})
                </span>
              </label>
              {isInvoice && (
                <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attachXml}
                    onChange={(e) => setAttachXml(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Joindre le XML Factur-X EN 16931</span>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleOpenMailClient}
                className="px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl font-semibold inline-flex items-center gap-1.5"
                title="Ouvrir votre client mail local et télécharger le PDF"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir ma messagerie</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={sending || loadingStatus}
                  className={`px-4 py-2 text-white rounded-xl font-bold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60 ${
                    isInvoice ? 'bg-blue-600 hover:bg-blue-700' : 'bg-purple-600 hover:bg-purple-700'
                  }`}
                >
                  {sending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{sending ? 'Envoi en cours...' : 'Envoyer par e-mail'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
