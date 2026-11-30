/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { api } from '../services/api';
import { httpClient } from '../services/httpClient';
import {
  Lock,
  Mail,
  Fingerprint,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
  onOpenInstaller: () => void;
  sessionNotice?: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  onOpenInstaller,
  sessionNotice,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(sessionNotice || null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  const hasPasskeyUser = api.getUsers().some((u) => u.hasPasskey);

  useEffect(() => {
    httpClient.ensureCsrfToken().catch(() => {});
    api.refreshServerDatabaseStatus().catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await api.loginAsync(email.trim(), password);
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

  useEffect(() => {
    if (sessionNotice) setInfoMsg(sessionNotice);
  }, [sessionNotice]);

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await new Promise((r) => setTimeout(r, 350));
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
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white font-bold text-xl flex items-center justify-center mx-auto shadow-lg shadow-blue-900/40">
            S
          </div>
          <h1 className="text-xl font-bold tracking-tight text-white">
            Connexion à {api.getShopInfo().name || "l'espace professionnel"}
          </h1>
          <p className="text-xs text-slate-400">
            Espace privé — Authentification requise
          </p>
        </div>

        {/* Card */}
        <div className="bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-lg bg-blue-950/60 border border-blue-800 text-blue-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Biometric Passkey CTA only if at least one user enrolled */}
          {hasPasskeyUser && (
            <>
              <button
                type="button"
                disabled={passkeyLoading}
                onClick={handlePasskeyLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
              >
                <Fingerprint className="w-4 h-4 text-emerald-400" />
                <span>
                  {passkeyLoading ? 'Authentification Passkey...' : 'Connexion instantanée par Passkey (FIDO2)'}
                </span>
              </button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-800 w-full" />
                <span className="bg-slate-950 px-3 text-[11px] text-slate-500 uppercase tracking-wider font-mono">
                  ou par mot de passe
                </span>
              </div>
            </>
          )}

          {/* Standard Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-400 font-medium mb-1">Adresse E-mail</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nom@votre-atelier.fr"
                  className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-slate-400 font-medium">Mot de passe</label>
                <button
                  type="button"
                  onClick={() =>
                    setInfoMsg("Contactez l'administrateur de votre atelier ou réinitialisez via l'Assistant d'Installation.")
                  }
                  className="text-[11px] text-blue-400 hover:text-blue-300"
                >
                  Mot de passe oublié ?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-white font-mono placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-colors disabled:opacity-50"
            >
              <span>{isSubmitting ? 'Vérification...' : 'Se connecter au système'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Footer actions: Link to installer */}
        <div className="text-center space-y-2 text-xs">
          <button
            type="button"
            onClick={onOpenInstaller}
            className="text-slate-400 hover:text-white inline-flex items-center gap-1.5 transition-colors font-mono text-[11px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Assistant d'Installation & Configuration Base de Données</span>
          </button>

          <div className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
            <span>Connexion sécurisée · Audit NF525 actif</span>
          </div>
        </div>
      </div>
    </div>
  );
};
