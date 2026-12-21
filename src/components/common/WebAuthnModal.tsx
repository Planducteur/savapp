/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { User } from '@/src/types';
import {
  Fingerprint,
  ShieldCheck,
  X,
  Smartphone,
} from 'lucide-react';

interface WebAuthnModalProps {
  user: User;
  onClose: () => void;
  onOpenProfileSettings?: () => void;
}

export const WebAuthnModal: React.FC<WebAuthnModalProps> = ({
  user,
  onClose,
  onOpenProfileSettings,
}) => {
  const hasPasskey = Boolean(user.hasPasskey);
  const has2FA = Boolean(user.has2FA);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-slate-800" />
            <h2 className="text-base font-semibold text-slate-900">
              Sécurité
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

          {/* Security Features List (real states only) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white gap-2">
              <div className="flex items-center gap-2.5">
                <Fingerprint className={`w-4 h-4 ${hasPasskey ? 'text-emerald-600' : 'text-amber-500'}`} />
                <div>
                  <div className="font-semibold text-slate-900">Passkey / Biométrie FIDO2</div>
                  <div className="text-[11px] text-slate-500">Touch ID / Face ID / Windows Hello</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hasPasskey ? (
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Active
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    Non configurée
                  </span>
                )}
                {onOpenProfileSettings && (
                  <button
                    type="button"
                    onClick={onOpenProfileSettings}
                    className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    {hasPasskey ? 'Gérer' : 'Configurer'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-white gap-2">
              <div className="flex items-center gap-2.5">
                <Smartphone className={`w-4 h-4 ${has2FA ? 'text-emerald-600' : 'text-slate-500'}`} />
                <div>
                  <div className="font-semibold text-slate-900">Double Facteur (TOTP 2FA)</div>
                  <div className="text-[11px] text-slate-500">Google Authenticator / Authy</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {has2FA ? (
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Active
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Non configurée
                  </span>
                )}
                {onOpenProfileSettings && (
                  <button
                    type="button"
                    onClick={onOpenProfileSettings}
                    className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    {has2FA ? 'Gérer' : 'Configurer'}
                  </button>
                )}
              </div>
            </div>
          </div>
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
