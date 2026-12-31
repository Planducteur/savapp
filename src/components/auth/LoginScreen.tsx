/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { SsoStatusInfo, User } from '@/src/types';
import { api } from '@/src/services/api';
import { httpClient } from '@/src/services/httpClient';
import { systemService } from '@/src/services/systemService';
import {
  Lock,
  Mail,
  Fingerprint,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Globe,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertTriangle,
  Store,
} from 'lucide-react';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  onRequireInstall?: () => void;
  sessionNotice?: string | null;
  initialAuthTokens?: {
    magicToken?: string;
    resetToken?: string;
    ssoCode?: string;
    ssoError?: string;
  };
  onClearAuthTokens?: () => void;
}

type AuthScreenMode = 'login' | '2fa_challenge' | 'magic_link' | 'forgot_password' | 'reset_confirm';

const SSO_ERROR_LABELS: Record<string, string> = {
  invalid_state: 'Session SSO expirée ou invalide. Veuillez relancer la connexion SSO.',
  sso_disabled: 'La connexion SSO OIDC est désactivée sur ce serveur.',
  token_exchange_failed: "Échec de l'échange de jeton avec le fournisseur d'identité SSO.",
  nonce_mismatch: 'Vérification de sécurité SSO (nonce) refusée.',
  email_missing: 'Le fournisseur SSO n’a retourné aucune adresse e-mail vérifiée.',
  account_not_provisioned: 'Aucun compte atelier ne correspond à votre identité SSO.',
  account_locked: 'Votre compte est temporairement verrouillé suite à plusieurs échecs.',
  sso_failed: 'Erreur lors de la négociation SSO OIDC.',
};

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  onRequireInstall,
  sessionNotice,
  initialAuthTokens,
  onClearAuthTokens,
}) => {
  const [mode, setMode] = useState<AuthScreenMode>(() =>
    initialAuthTokens?.resetToken ? 'reset_confirm' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [resetToken, setResetToken] = useState(initialAuthTokens?.resetToken || '');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  const [ssoStatus, setSsoStatus] = useState<SsoStatusInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(sessionNotice || null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const [shopInfo, setShopInfo] = useState(() => api.getShopInfo());

  useEffect(() => {
    const syncBrand = () => setShopInfo(api.getShopInfo());
    window.addEventListener('savapp-db-synced', syncBrand);
    window.addEventListener('savapp-brand-updated', syncBrand);
    return () => {
      window.removeEventListener('savapp-db-synced', syncBrand);
      window.removeEventListener('savapp-brand-updated', syncBrand);
    };
  }, []);

  const hasPasskeyUser = api.getUsers().some((u) => u.hasPasskey);

  useEffect(() => {
    // CSRF is already hydrated by App.tsx's single /api/v1/auth/session check; only fetch if missing
    if (!httpClient.getCsrfToken()) {
      httpClient.ensureCsrfToken(false, true).catch(() => {});
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      systemService
        .getSsoStatus()
        .then((st) => {
          if (!cancelled) setSsoStatus(st);
        })
        .catch(() => {});
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (sessionNotice) setInfoMsg(sessionNotice);
  }, [sessionNotice]);

  // Handle incoming one-time tokens from URL fragment (#magic_token=, #reset_token=) and query (?sso_code=, ?sso_error=)
  useEffect(() => {
    if (!initialAuthTokens) return;

    if (initialAuthTokens.ssoError) {
      setErrorMsg(SSO_ERROR_LABELS[initialAuthTokens.ssoError] || 'Échec de connexion SSO.');
      onClearAuthTokens?.();
      return;
    }

    if (initialAuthTokens.resetToken) {
      setResetToken(initialAuthTokens.resetToken);
      setMode('reset_confirm');
      return;
    }

    if (initialAuthTokens.magicToken) {
      const tok = initialAuthTokens.magicToken;
      onClearAuthTokens?.();
      setIsSubmitting(true);
      setInfoMsg('Vérification du lien de connexion sécurisé en cours...');
      api
        .verifyMagicLinkAsync(tok)
        .then((res) => {
          if (res.requires2FA && res.challengeToken) {
            setChallengeToken(res.challengeToken);
            setMode('2fa_challenge');
            setInfoMsg('Lien magique validé. Saisissez maintenant votre code 2FA.');
          } else if (res.success && res.user) {
            onLoginSuccess(res.user);
          } else {
            setErrorMsg(res.message || 'Lien magique invalide ou expiré.');
            setInfoMsg(null);
          }
        })
        .finally(() => setIsSubmitting(false));
      return;
    }

    if (initialAuthTokens.ssoCode) {
      const code = initialAuthTokens.ssoCode;
      onClearAuthTokens?.();
      setIsSubmitting(true);
      setInfoMsg('Finalisation de votre session SSO OIDC...');
      api
        .exchangeSsoCodeAsync(code)
        .then((res) => {
          if (res.success && res.user) {
            onLoginSuccess(res.user);
          } else {
            setErrorMsg(res.message || 'Code SSO expiré ou invalide.');
            setInfoMsg(null);
          }
        })
        .finally(() => setIsSubmitting(false));
    }
  }, [initialAuthTokens, onClearAuthTokens, onLoginSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const status = await api.refreshServerDatabaseStatus();
      if (!status.connected || !status.hasUsers) {
        onRequireInstall?.();
        return;
      }
      const res = await api.loginAsync(email.trim(), password);
      if (res.requires2FA && res.challengeToken) {
        setChallengeToken(res.challengeToken);
        setMaskedEmail(res.emailMasked || null);
        setTotpCode('');
        setMode('2fa_challenge');
        return;
      }
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMsg(res.message || 'Identifiants invalides.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur lors de la tentative de connexion.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.complete2FALoginAsync(challengeToken, totpCode);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMsg(res.message || 'Code 2FA invalide.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await api.requestMagicLinkAsync(email);
      if (res.success) {
        setInfoMsg(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await api.requestPasswordResetAsync(email);
      if (res.success) {
        setInfoMsg(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newResetPassword !== confirmResetPassword) {
      setErrorMsg('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await api.confirmPasswordResetAsync(resetToken, newResetPassword);
      if (res.success) {
        onClearAuthTokens?.();
        setResetToken('');
        setNewResetPassword('');
        setConfirmResetPassword('');
        setMode('login');
        setInfoMsg(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await new Promise((r) => setTimeout(r, 250));
      const res = await api.loginWithPasskeyAsync();
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMsg(res.message || 'Échec de la validation Passkey FIDO2.');
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-[#070b14] forge-dot-grid flex flex-col justify-center items-center p-4">
      <div className="relative z-10 w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2.5">
          {shopInfo.logoUrl ? (
            <img
              src={shopInfo.logoUrl}
              alt={shopInfo.name || 'Logo entreprise'}
              className="w-12 h-12 rounded-2xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1.5 mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-900 flex items-center justify-center mx-auto shadow-[0_8px_24px_rgba(15,23,42,0.18)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
              <Store className="w-6 h-6" />
            </div>
          )}
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Connexion à {shopInfo.name || "l'espace professionnel"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mode === '2fa_challenge'
              ? 'Vérification double authentification (TOTP / Code de secours)'
              : mode === 'magic_link'
              ? 'Connexion sans mot de passe via lien unique par e-mail'
              : mode === 'forgot_password'
              ? 'Demande de réinitialisation de mot de passe'
              : mode === 'reset_confirm'
              ? 'Définition du nouveau mot de passe'
              : 'Espace privé — Authentification requise'}
          </p>
        </div>

        {/* Card */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-[0_20px_44px_-16px_rgba(15,23,42,0.12)] dark:border-slate-800 dark:bg-[#0d1424] dark:shadow-[0_24px_48px_-12px_rgba(0,0,0,0.65)] p-6 sm:p-8 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 dark:bg-white/10 dark:border-slate-600 dark:text-slate-100 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'login' && (
            <div className="space-y-5">
              {(hasPasskeyUser || ssoStatus?.enabled) && (
                <div className="space-y-2.5">
                  {hasPasskeyUser && (
                    <button
                      type="button"
                      disabled={passkeyLoading}
                      onClick={handlePasskeyLogin}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700/80 dark:text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
                    >
                      <Fingerprint className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      <span>
                        {passkeyLoading ? 'Authentification Passkey...' : 'Connexion par Passkey (FIDO2)'}
                      </span>
                    </button>
                  )}

                  {ssoStatus?.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        window.location.href = '/api/v1/auth/sso/authorize';
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-white/20 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors"
                    >
                      <Globe className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                      <span>
                        Continuer avec {ssoStatus.providerName}
                        {ssoStatus.issuerHost ? ` (${ssoStatus.issuerHost})` : ''}
                      </span>
                    </button>
                  )}

                  <div className="relative flex items-center justify-center pt-1">
                    <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                    <span className="bg-white dark:bg-[#0d1424] px-3 text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider font-mono whitespace-nowrap">
                      ou par mot de passe
                    </span>
                    <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Adresse E-mail</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nom@votre-atelier.fr"
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block text-slate-600 dark:text-slate-400 font-medium">Mot de passe</label>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setMode('forgot_password');
                      }}
                      className="text-[11px] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-200"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.getModifierState && e.getModifierState('CapsLock')) {
                          setIsCapsLockOn(true);
                        } else {
                          setIsCapsLockOn(false);
                        }
                      }}
                      onKeyUp={(e) => {
                        if (e.getModifierState && e.getModifierState('CapsLock')) {
                          setIsCapsLockOn(true);
                        } else {
                          setIsCapsLockOn(false);
                        }
                      }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      title={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    >
                      {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                  </div>
                  {isCapsLockOn && (
                    <p className="text-[11px] text-amber-700 dark:text-slate-300 mt-1 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Attention : la touche VERR MAJ (Caps Lock) est activée.</span>
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-50"
                >
                  <span>{isSubmitting ? 'Vérification...' : 'Se connecter au système'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setMode('magic_link');
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 flex items-center gap-1.5 transition-colors"
                >
                  <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" />
                  <span>Recevoir un lien de connexion par e-mail (Magic Link)</span>
                </button>
              </div>
            </div>
          )}

          {mode === '2fa_challenge' && (
            <form onSubmit={handleSubmit2FA} className="space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-slate-900 dark:text-slate-300">
                  <KeyRound className="w-4 h-4" />
                  <span>Double Authentification Requise</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {useBackupCode
                    ? 'Saisissez un code de secours à 8 caractères.'
                    : `Saisissez le code TOTP à 6 chiffres de votre application d’authentification${maskedEmail ? ` pour ${maskedEmail}` : ''}.`}
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="block text-slate-600 dark:text-slate-400 font-medium text-center">
                  {useBackupCode ? 'Code de secours (8 caractères)' : 'Code OTP à 6 chiffres'}
                </label>
                {useBackupCode ? (
                  <input
                    type="text"
                    required
                    autoFocus
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="XXXX-XXXX"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-center tracking-widest text-sm placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-white dark:placeholder-slate-600 dark:focus:ring-white/40"
                  />
                ) : (
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    autoFocus
                    disabled={isSubmitting}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-3 py-3 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono text-center tracking-[0.5em] text-lg placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-white dark:placeholder-slate-600 dark:focus:ring-white/40"
                  />
                )}
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setUseBackupCode((v) => !v);
                      setTotpCode('');
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 underline-offset-2 hover:underline cursor-pointer"
                  >
                    {useBackupCode ? 'Utiliser un code OTP à 6 chiffres' : 'Utiliser un code de secours'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || (!useBackupCode && totpCode.length < 6)}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{isSubmitting ? 'Validation...' : 'Valider le code 2FA'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setChallengeToken('');
                  setTotpCode('');
                  setUseBackupCode(false);
                  setErrorMsg(null);
                }}
                className="w-full text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à la connexion</span>
              </button>
            </form>
          )}

          {mode === 'magic_link' && (
            <form onSubmit={handleRequestMagicLink} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Adresse E-mail du compte</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@votre-atelier.fr"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Mail className="w-4 h-4" />
                <span>{isSubmitting ? 'Envoi en cours...' : 'Envoyer un lien de connexion'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setMode('login');
                }}
                className="w-full text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à la connexion par mot de passe</span>
              </button>
            </form>
          )}

          {mode === 'forgot_password' && (
            <form onSubmit={handleRequestPasswordReset} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Adresse E-mail à réinitialiser</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@votre-atelier.fr"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Si la messagerie SMTP n’est pas activée, votre administrateur peut générer un lien de réinitialisation depuis Paramètres → Utilisateurs.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{isSubmitting ? 'Envoi...' : 'Envoyer le lien de réinitialisation'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setMode('login');
                }}
                className="w-full text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à la connexion</span>
              </button>
            </form>
          )}

          {mode === 'reset_confirm' && (
            <form onSubmit={handleConfirmReset} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">
                  Nouveau mot de passe (min. 13 car., maj, min, chiffre, spécial)
                </label>
                <input
                  type="password"
                  required
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="•••••••••••••"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Confirmer le nouveau mot de passe</label>
                <input
                  type="password"
                  required
                  value={confirmResetPassword}
                  onChange={(e) => setConfirmResetPassword(e.target.value)}
                  placeholder="•••••••••••••"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-mono placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:border-slate-900 dark:bg-slate-900 dark:border-slate-800 dark:text-white dark:placeholder-slate-600 dark:focus:ring-slate-500 dark:focus:border-slate-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-900 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>{isSubmitting ? 'Mise à jour...' : 'Enregistrer le nouveau mot de passe'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClearAuthTokens?.();
                  setResetToken('');
                  setMode('login');
                  setErrorMsg(null);
                }}
                className="w-full text-[11px] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Annuler</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
