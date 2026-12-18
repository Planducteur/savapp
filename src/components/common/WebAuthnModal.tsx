/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { User } from '@/src/types';
import { api } from '@/src/services/api';
import { httpClient } from '@/src/services/httpClient';
import {
  Fingerprint,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  X,
  Lock,
  Smartphone,
  AlertCircle,
} from 'lucide-react';

interface WebAuthnModalProps {
  user: User;
  onClose: () => void;
}

function bufToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bufToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64UrlToUint8(b64u: string): Uint8Array {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const WebAuthnModal: React.FC<WebAuthnModalProps> = ({ user, onClose }) => {
  const [testingPasskey, setTestingPasskey] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean | null>(null);

  const handleTestPasskey = async () => {
    setTestingPasskey(true);
    setStatusMessage(null);
    setIsSuccess(null);

    try {
      if (!window.PublicKeyCredential || !navigator.credentials) {
        setIsSuccess(false);
        setStatusMessage("WebAuthn FIDO2 n'est pas disponible dans ce contexte navigateur.");
        return;
      }

      setStatusMessage("Demande d'un défi cryptographique FIDO2 au serveur...");
      const chResp = await httpClient.request('/api/v1/auth/passkey-challenge');
      const chData = await chResp.json();
      if (!chResp.ok || !chData?.challenge || !chData?.challengeToken) {
        throw new Error('Impossible de générer le défi FIDO2.');
      }

      const rpId = window.location.hostname;
      const userIdBytes = new TextEncoder().encode(user.id);
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: b64UrlToUint8(chData.challenge) as BufferSource,
          rp: { name: api.getShopInfo().name || 'SAV.IO Enterprise', id: rpId },
          user: {
            id: userIdBytes,
            name: user.email,
            displayName: user.name,
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          authenticatorSelection: { userVerification: 'preferred' },
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!cred) {
        throw new Error('Création de clé Passkey annulée.');
      }
      const response = cred.response as AuthenticatorAttestationResponse & {
        getPublicKey?: () => ArrayBuffer | null;
      };
      const spki = response.getPublicKey?.();
      if (!spki) {
        throw new Error("Votre navigateur ne permet pas l'exportation de la clé publique SPKI FIDO2.");
      }

      const regResp = await httpClient.request('/api/v1/auth/passkey-register', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken: chData.challengeToken,
          credentialId: cred.id,
          publicKeySpkiBase64: bufToBase64(spki),
          clientDataJSON: bufToBase64Url(response.clientDataJSON),
          rpId,
          userId: user.id,
        }),
      });
      const regData = await regResp.json();
      if (!regResp.ok || !regData.success) {
        throw new Error(regData?.message || "Échec de l'enregistrement serveur de la Passkey.");
      }

      api.updateUser(user.id, { hasPasskey: true });
      window.dispatchEvent(new CustomEvent('passkeyRegistered'));
      setIsSuccess(true);
      setStatusMessage('Passkey FIDO2 cryptographique enregistrée et vérifiée sur le serveur !');
      api.logAudit('AUTH_WEBAUTHN_SUCCESS', 'rgpd', user.id, `Clé FIDO2 enregistrée pour ${user.name}`);
    } catch (e: any) {
      setIsSuccess(false);
      setStatusMessage(e?.message || 'Authentification annulée ou non supportée dans ce contexte.');
    } finally {
      setTestingPasskey(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <Fingerprint className="w-5 h-5 text-slate-800" />
            <h2 className="text-base font-semibold text-slate-900">
              Sécurité FIDO2 / Passkeys & 2FA
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-xs">
          {/* User badge */}
          <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="font-bold text-slate-900">{user.name}</div>
              <div className="text-[11px] text-slate-500">{user.title} ({user.role})</div>
            </div>
          </div>

          {/* Security Features List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center gap-2.5">
                <Fingerprint className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="font-semibold text-slate-900">Passkey / Biométrie FIDO2</div>
                  <div className="text-[11px] text-slate-500">Connexion sans mot de passe certifiée</div>
                </div>
              </div>
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Active
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-blue-600" />
                <div>
                  <div className="font-semibold text-slate-900">Double Facteur (TOTP 2FA)</div>
                  <div className="text-[11px] text-slate-500">Google Authenticator / YubiKey</div>
                </div>
              </div>
              <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                Verrouillé
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-slate-700" />
                <div>
                  <div className="font-semibold text-slate-900">Chiffrement & Strict HTTPS</div>
                  <div className="text-[11px] text-slate-500">HSTS Headers + Protection CSRF</div>
                </div>
              </div>
              <span className="text-[10px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                Forcé
              </span>
            </div>
          </div>

          {/* Test Passkey Trigger */}
          <div className="pt-2">
            <button
              type="button"
              disabled={testingPasskey}
              onClick={handleTestPasskey}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
            >
              <Fingerprint className="w-4 h-4" />
              <span>{testingPasskey ? 'Communication Authentificateur...' : 'Tester le Déverrouillage Passkey'}</span>
            </button>
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-lg border flex items-center gap-2 text-xs ${
                isSuccess
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-3 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
