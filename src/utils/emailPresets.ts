/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type EmailTransportMode = 'smtp' | 'sendmail' | 'brevo' | 'resend';

export interface EmailProviderPreset {
  id: string;
  label: string;
  mode: EmailTransportMode;
  host?: string;
  port?: string;
  secure?: boolean;
  hint: string;
}

export const EMAIL_PROVIDER_PRESETS: EmailProviderPreset[] = [
  {
    id: 'hostinger',
    label: 'Hostinger',
    mode: 'smtp',
    host: 'smtp.hostinger.com',
    port: '465',
    secure: true,
    hint: 'Utilisez votre adresse e-mail Hostinger (@votredomaine) et son mot de passe.',
  },
  {
    id: 'ovh',
    label: 'OVH',
    mode: 'smtp',
    host: 'ssl0.ovh.net',
    port: '465',
    secure: true,
    hint: 'Utilisez votre adresse e-mail OVH (MX Plan / Pro) et son mot de passe.',
  },
  {
    id: 'outlook',
    label: 'Outlook / Hotmail',
    mode: 'smtp',
    host: 'smtp-mail.outlook.com',
    port: '587',
    secure: false,
    hint: "Port 587 STARTTLS (SSL direct décoché). Si Outlook refuse votre mot de passe, créez un « Mot de passe d'application » dans votre compte Microsoft.",
  },
  {
    id: 'yahoo',
    label: 'Yahoo Mail',
    mode: 'smtp',
    host: 'smtp.mail.yahoo.com',
    port: '465',
    secure: true,
    hint: "Yahoo exige un « Mot de passe d'application » généré depuis Sécurité du compte Yahoo (le mot de passe normal est refusé).",
  },
  {
    id: 'gmail',
    label: 'Gmail',
    mode: 'smtp',
    host: 'smtp.gmail.com',
    port: '465',
    secure: true,
    hint: "Google refuse le mot de passe habituel : activez la validation en 2 étapes puis générez un « Mot de passe d'application » (16 caractères) dans Sécurité Google.",
  },
  {
    id: 'brevo',
    label: 'Brevo API (sans SMTP)',
    mode: 'brevo',
    hint: 'Fonctionne sur tout hébergement (cloud, Hostinger, OVH) sans mot de passe de boîte mail : collez une clé API Brevo (300 mails/jour gratuits).',
  },
  {
    id: 'resend',
    label: 'Resend API (sans SMTP)',
    mode: 'resend',
    hint: 'Fonctionne sur tout hébergement en HTTPS (sans ports SMTP) : collez votre clé API Resend et votre e-mail expéditeur vérifié.',
  },
  {
    id: 'sendmail',
    label: 'Serveur Hébergeur (Sendmail)',
    mode: 'sendmail',
    hint: "Fonctionne sans mot de passe comme PHP mail() sur PrestaShop lorsque l'application est hébergée sur Hostinger, OVH ou un VPS configuré avec sendmail.",
  },
  {
    id: 'custom',
    label: 'SMTP Personnalisé',
    mode: 'smtp',
    host: '',
    port: '587',
    secure: false,
    hint: 'Port 587 = STARTTLS (SSL direct décoché) • Port 465 = SSL/TLS direct (coché).',
  },
];
