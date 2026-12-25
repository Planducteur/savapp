/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User } from '@/src/types';
import { api } from '@/src/services/api';
import { httpClient } from '@/src/services/httpClient';
import { emitForgeNotify } from '@/src/components/ui';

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

export function isPasskeyInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatPasskeyError(err: any, inIframe: boolean = isPasskeyInIframe()): string {
  const name = String(err?.name || '');
  const msg = String(err?.message || '');
  if (
    inIframe &&
    (name === 'NotAllowedError' ||
      name === 'SecurityError' ||
      /publickey|iframe|permissions policy|not allowed/i.test(msg))
  ) {
    return "La création de Passkey est bloquée par le navigateur dans l'aperçu intégré (iframe). Ouvrez l'application dans un nouvel onglet HTTPS pour créer votre Passkey.";
  }
  if (name === 'NotAllowedError') {
    return 'Opération annulée ou délai dépassé par votre appareil (Touch ID / Face ID / Windows Hello).';
  }
  if (name === 'SecurityError') {
    return 'Contexte de sécurité invalide pour WebAuthn. Utilisez une URL HTTPS valide (ou localhost).';
  }
  if (name === 'InvalidStateError') {
    return 'Cet appareil dispose déjà d’une Passkey enregistrée pour ce compte.';
  }
  if (name === 'NotSupportedError') {
    return 'Aucun authentificateur biométrique ou clé FIDO2 compatible détecté sur cet appareil.';
  }
  return msg || 'Impossible de créer la Passkey dans ce navigateur.';
}

export async function registerPasskeyForUser(
  user: User
): Promise<{ success: boolean; message: string }> {
  const webAuthnSupported =
    typeof window !== 'undefined' && Boolean(window.PublicKeyCredential && navigator.credentials);
  if (!webAuthnSupported) {
    return { success: false, message: "WebAuthn FIDO2 n'est pas supporté par ce navigateur." };
  }

  const isSecureContext = typeof window !== 'undefined' && Boolean(window.isSecureContext);
  if (!isSecureContext) {
    return {
      success: false,
      message: 'WebAuthn nécessite une connexion HTTPS sécurisée (ou localhost).',
    };
  }

  try {
    const chResp = await httpClient.request('/api/v1/auth/passkey-challenge');
    const chData = await chResp.json();
    if (!chResp.ok || !chData?.challenge || !chData?.challengeToken) {
      return {
        success: false,
        message: chData?.message || 'Impossible de générer le défi FIDO2.',
      };
    }

    const rpId = window.location.hostname;
    const userIdBytes = new TextEncoder().encode(user.id);
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: b64UrlToUint8(chData.challenge) as BufferSource,
        rp: { name: api.getShopInfo().name || 'sav.app Enterprise', id: rpId },
        user: {
          id: userIdBytes,
          name: user.email || user.id,
          displayName: user.name,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { success: false, message: 'Création de clé Passkey annulée.' };
    }

    const response = cred.response as AuthenticatorAttestationResponse & {
      getPublicKey?: () => ArrayBuffer | null;
    };
    const spki = response.getPublicKey?.();
    if (!spki) {
      return {
        success: false,
        message:
          "Votre navigateur ne permet pas l'exportation de la clé publique SPKI FIDO2 (utilisez Chrome, Edge ou Safari récent).",
      };
    }

    const regResp = await httpClient.request('/api/v1/auth/passkey-register', {
      method: 'POST',
      body: JSON.stringify({
        challengeToken: chData.challengeToken,
        credentialId: cred.id,
        publicKeySpkiBase64: bufToBase64(spki),
        clientDataJSON: bufToBase64Url(response.clientDataJSON),
        rpId,
      }),
    });
    const regData = await regResp.json();
    if (!regResp.ok || !regData.success) {
      return {
        success: false,
        message: regData?.message || "Échec de l'enregistrement serveur de la Passkey.",
      };
    }

    api.updateUser(user.id, { hasPasskey: true });
    window.dispatchEvent(new CustomEvent('passkeyRegistered'));
    api.logAudit('AUTH_WEBAUTHN_SUCCESS', 'rgpd', user.id, `Clé FIDO2 enregistrée pour ${user.name}`);
    emitForgeNotify({
      type: 'success',
      title: 'Passkey enregistrée',
      description: 'Votre clé biométrique FIDO2 est active sur ce compte.',
    });
    return {
      success: true,
      message: 'Passkey FIDO2 créée et enregistrée sur le serveur !',
    };
  } catch (e: any) {
    const message = formatPasskeyError(e, isPasskeyInIframe());
    emitForgeNotify({
      type: 'error',
      title: 'Passkey non enregistrée',
      description: message,
    });
    return {
      success: false,
      message,
    };
  }
}

export async function removePasskeyForCurrentUser(
  userId: string
): Promise<{ success: boolean; message: string }> {
  try {
    const resp = await httpClient.request('/api/v1/auth/passkey', { method: 'DELETE' });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.success) {
      return { success: false, message: data?.message || 'Impossible de supprimer la Passkey.' };
    }
    api.updateUser(userId, { hasPasskey: false });
    window.dispatchEvent(new CustomEvent('passkeyRegistered'));
    emitForgeNotify({
      type: 'info',
      title: 'Passkey supprimée',
      description: 'La clé FIDO2 a été retirée de votre compte.',
    });
    return { success: true, message: 'Passkey supprimée de votre compte.' };
  } catch (e: any) {
    return {
      success: false,
      message: e?.message || 'Erreur lors de la suppression de la Passkey.',
    };
  }
}
