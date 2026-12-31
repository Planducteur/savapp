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
    id: 'sendmail',
    label: 'Serveur Hébergeur (Sendmail)',
    mode: 'sendmail',
    hint: "Fonctionne sans mot de passe lorsque l'application est hébergée sur un serveur configuré avec sendmail.",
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
