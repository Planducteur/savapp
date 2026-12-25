/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Gift,
  Loader2,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { BarcodeSvg } from '@/src/components/common/BarcodeSvg';

interface VerifiedCard {
  code: string;
  holderName: string;
  shopName: string;
  points: number;
  pointsExpiresAt?: string | null;
  discountEuro: string;
}

interface WalletProviders {
  apple: boolean;
  google: boolean;
  samsung: boolean;
}

type WalletType = 'apple' | 'google' | 'samsung';

function isAllowedWalletSaveUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'pay.google.com' || parsed.hostname === 'pay.samsung.com';
  } catch {
    return false;
  }
}

export const PublicLoyaltyCardView: React.FC<{ token: string }> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<VerifiedCard | null>(null);
  const [providers, setProviders] = useState<WalletProviders>({
    apple: false,
    google: false,
    samsung: false,
  });
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyWallet, setBusyWallet] = useState<WalletType | null>(null);
  const [selectedGuide, setSelectedGuide] = useState<WalletType | null>(null);
  const [saveLinks, setSaveLinks] = useState<{ google?: string; samsung?: string }>({});

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [cardRes, statusRes] = await Promise.all([
          fetch(`/api/v1/wallet/verify?token=${encodeURIComponent(token)}`),
          fetch('/api/v1/wallet/status'),
        ]);
        const cardData = await cardRes.json();
        if (!cardRes.ok || !cardData?.success || !cardData?.card) {
          if (active) setError(cardData?.message || 'Carte de fidélité invalide ou expirée.');
          return;
        }
        if (active) setCard(cardData.card);
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          if (active && statusData?.providers) {
            setProviders({
              apple: Boolean(statusData.providers.apple),
              google: Boolean(statusData.providers.google),
              samsung: Boolean(statusData.providers.samsung),
            });
          }
        }
      } catch {
        if (active) setError('Impossible de charger votre carte pour le moment.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleCopyCode = async () => {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleWalletClick = async (provider: WalletType) => {
    if (!card) return;
    setSelectedGuide(null);
    if (!providers[provider]) {
      setSelectedGuide(provider);
      return;
    }

    setBusyWallet(provider);
    try {
      if (provider === 'apple') {
        const res = await fetch(`/api/v1/wallet/pass/apple?token=${encodeURIComponent(token)}`);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/vnd.apple.pkpass')) {
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = `carte-fidelite-${card.code.toLowerCase()}.pkpass`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
        } else {
          setSelectedGuide('apple');
        }
        return;
      }

      const res = await fetch(`/api/v1/wallet/pass/${provider}?token=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (res.ok && data?.configured && typeof data?.saveUrl === 'string' && isAllowedWalletSaveUrl(data.saveUrl)) {
        setSaveLinks((prev) => ({ ...prev, [provider]: data.saveUrl }));
        const link = document.createElement('a');
        link.href = data.saveUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        setSelectedGuide(provider);
      }
    } catch {
      setSelectedGuide(provider);
    } finally {
      setBusyWallet(null);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-slate-600 mx-auto" />
            <p className="text-xs text-slate-500 font-medium">Chargement de votre carte de fidélité...</p>
          </div>
        ) : error || !card ? (
          <div className="bg-white rounded-2xl border border-rose-200/80 shadow-sm p-6 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h1 className="text-base font-bold text-slate-900">Carte inaccessible</h1>
            <p className="text-xs text-slate-500">{error || 'Lien invalide ou expiré.'}</p>
          </div>
        ) : (
          <>
            {/* Mobile Wallet Pass Card */}
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-tr from-slate-900 via-slate-900 to-rose-950 text-white shadow-xl space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-white/70 font-semibold">
                    Carte Fidélité Atelier
                  </div>
                  <div className="text-sm font-bold text-rose-200 mt-0.5">{card.shopName}</div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5 text-rose-300" />
                </div>
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-white/65">Titulaire</div>
                  <div className="text-lg font-bold truncate">{card.holderName}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-white/65">Solde points</div>
                  <div className="text-2xl font-bold font-mono text-rose-300 leading-none">
                    {card.points} pts
                  </div>
                  <div className="text-[11px] text-white/75 mt-1">
                    Remise : <span className="font-semibold">{card.discountEuro}</span>
                  </div>
                  {card.pointsExpiresAt && Number.isFinite(Date.parse(card.pointsExpiresAt)) && (
                    <div className="text-[10px] text-rose-200/90 mt-0.5">
                      Valables jusqu&apos;au {new Date(card.pointsExpiresAt).toLocaleDateString('fr-FR')}
                    </div>
                  )}
                </div>
              </div>

              {/* Scannable white barcode strip */}
              <div className="bg-white rounded-2xl px-4 py-4 text-center shadow-inner space-y-1.5">
                <BarcodeSvg
                  value={card.code}
                  height={64}
                  className="w-full h-[64px] mx-auto"
                  barColor="#0f172a"
                />
                <div className="font-mono text-sm font-bold tracking-widest text-slate-900 select-all">
                  {card.code}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyCode}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Code copié !' : `Copier le code (${card.code})`}</span>
              </button>
            </div>

            {/* Add to Wallet Buttons */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Wallet className="w-4 h-4 text-slate-600" />
                <span>Ajouter à mon portefeuille mobile</span>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => void handleWalletClick('apple')}
                  disabled={busyWallet === 'apple'}
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-slate-700" />
                    <span>Apple Wallet (iPhone)</span>
                  </span>
                  {busyWallet === 'apple' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500" />
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500">
                      {providers.apple ? 'Télécharger .pkpass' : 'Comment ajouter'}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleWalletClick('google')}
                  disabled={busyWallet === 'google'}
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-sky-50/60 hover:bg-sky-100/70 border border-sky-200/70 text-sky-900 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-sky-700" />
                    <span>Google Wallet (Android)</span>
                  </span>
                  {busyWallet === 'google' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" />
                  ) : (
                    <span className="text-[11px] font-medium text-sky-700/80">
                      {providers.google ? 'Enregistrer' : 'Comment ajouter'}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleWalletClick('samsung')}
                  disabled={busyWallet === 'samsung'}
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-indigo-50/60 hover:bg-indigo-100/70 border border-indigo-200/70 text-indigo-900 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-indigo-700" />
                    <span>Samsung Wallet (Galaxy)</span>
                  </span>
                  {busyWallet === 'samsung' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                  ) : (
                    <span className="text-[11px] font-medium text-indigo-700/80">
                      {providers.samsung ? 'Enregistrer' : 'Comment ajouter'}
                    </span>
                  )}
                </button>
              </div>

              {(saveLinks.google || saveLinks.samsung) && (
                <div className="pt-1 space-y-1.5">
                  {saveLinks.google && isAllowedWalletSaveUrl(saveLinks.google) && (
                    <a
                      href={saveLinks.google}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center text-[11px] font-semibold text-sky-700 underline"
                    >
                      Ouvrir le lien Google Wallet si rien ne s&apos;est ouvert
                    </a>
                  )}
                  {saveLinks.samsung && isAllowedWalletSaveUrl(saveLinks.samsung) && (
                    <a
                      href={saveLinks.samsung}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center text-[11px] font-semibold text-indigo-700 underline"
                    >
                      Ouvrir le lien Samsung Wallet si rien ne s&apos;est ouvert
                    </a>
                  )}
                </div>
              )}

              {selectedGuide && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                  {selectedGuide === 'google' && (
                    <>
                      <div className="font-bold text-slate-900">Ajouter dans Google Wallet :</div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600">
                        <li>Ouvrez l&apos;application <strong>Google Wallet</strong>.</li>
                        <li>Touchez <strong>+ Ajouter à Wallet → Carte de fidélité</strong>.</li>
                        <li>Choisissez <strong>Autre carte</strong>, puis saisissez ou scannez <strong className="font-mono text-slate-900">{card.code}</strong>.</li>
                      </ol>
                    </>
                  )}
                  {selectedGuide === 'samsung' && (
                    <>
                      <div className="font-bold text-slate-900">Ajouter dans Samsung Wallet :</div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600">
                        <li>Ouvrez l&apos;application <strong>Samsung Wallet</strong>.</li>
                        <li>Touchez <strong>+ → Carte de fidélité</strong> (Autres cartes).</li>
                        <li>Saisissez ou scannez le code <strong className="font-mono text-slate-900">{card.code}</strong>.</li>
                      </ol>
                    </>
                  )}
                  {selectedGuide === 'apple' && (
                    <>
                      <div className="font-bold text-slate-900">Garder la carte sur iPhone :</div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-600">
                        <li>Ouvrez cette page dans <strong>Safari</strong>.</li>
                        <li>Touchez le bouton <strong>Partager</strong> puis <strong>Sur l&apos;écran d&apos;accueil</strong>.</li>
                        <li>Votre code-barres reste accessible en 1 tap au comptoir (ou ajoutez le fichier <span className="font-mono">.pkpass</span> dès que le certificat Apple est activé).</li>
                      </ol>
                    </>
                  )}
                </div>
              )}

              <p className="text-[11px] text-slate-500 text-center">
                Présentez ce code-barres en caisse ou en atelier pour cumuler vos points.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
