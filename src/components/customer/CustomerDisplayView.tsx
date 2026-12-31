/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { api, computeFrTvaIntracom } from '@/src/services/api';
import { SAVTicket, Client, User } from '@/src/types';
import { CompanySearchBox } from '@/src/components/clients/CompanySearchBox';
import { formatPhoneDisplay, normalizePhoneValue } from '@/src/utils/phone';
import {
  getSavedTheme,
  resolveEffectiveTheme,
  subscribeThemeChange,
} from '@/src/utils/theme';
import {
  UserPlus,
  FileSignature,
  Search,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldCheck,
  Check,
  ChevronRight,
  ArrowLeft,
  Smartphone,
  Lock,
  Wrench,
  CheckCircle,
  AlertTriangle,
  Tablet,
  Eye,
  EyeOff,
  Loader2,
  User as UserIcon,
  Building2,
  ArrowRight,
  PenTool,
} from 'lucide-react';

interface CustomerDisplayViewProps {
  onExitCustomerMode: () => void;
}

export const CustomerDisplayView: React.FC<CustomerDisplayViewProps> = ({
  onExitCustomerMode,
}) => {
  const [currentStep, setCurrentStep] = useState<'home' | 'register' | 'sign_devis' | 'track'>('home');
  const [activeTicketId, setActiveTicketId] = useState<string | null>(api.getActiveCustomerTicketId());
  const [activeTicket, setActiveTicket] = useState<SAVTicket | null>(null);

  // Shop Info & Branding
  const [shopInfo, setShopInfo] = useState(() => api.getShopInfo());

  // Time display
  const [currentTime, setCurrentTime] = useState(new Date());

  // Show exit confirmation modal & password check
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [exitPassword, setExitPassword] = useState('');
  const [showExitPassword, setShowExitPassword] = useState(false);
  const [exitError, setExitError] = useState<string | null>(null);
  const [isVerifyingExit, setIsVerifyingExit] = useState(false);
  const [selectedStaffUser, setSelectedStaffUser] = useState<User>(() => api.getCurrentUser());
  const [exit2FAToken, setExit2FAToken] = useState<string | null>(null);
  const [exit2FACode, setExit2FACode] = useState('');
  const availableStaffUsers = api.getUsers();

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => resolveEffectiveTheme(getSavedTheme()) === 'dark'
  );
  useEffect(() => {
    return subscribeThemeChange((nextTheme) => {
      setIsDarkTheme(resolveEffectiveTheme(nextTheme) === 'dark');
    });
  }, []);

  // Registration form states
  const [regClientType, setRegClientType] = useState<'particulier' | 'professionnel'>('particulier');
  const [regCivility, setRegCivility] = useState<'M.' | 'Mme'>('M.');
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regSiret, setRegSiret] = useState('');
  const [regTvaIntracom, setRegTvaIntracom] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regSecondaryPhone, setRegSecondaryPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regAddressComplement, setRegAddressComplement] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [rgpdConsent, setRgpdConsent] = useState(true);
  const [smsConsent, setSmsConsent] = useState(true);
  const [registeredClient, setRegisteredClient] = useState<Client | null>(null);
  const [autoResetTimer, setAutoResetTimer] = useState<number | null>(null);

  // Signature states
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTicketCode, setSearchTicketCode] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [signatureSuccess, setSignatureSuccess] = useState(false);
  const [showDirectLookup, setShowDirectLookup] = useState(false);

  // Clock ticker
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Sync active ticket from counter broadcast
  useEffect(() => {
    const syncActiveTicket = () => {
      const id = api.getActiveCustomerTicketId();
      setActiveTicketId(id);
      if (id) {
        const found = api.getTickets().find((t) => t.id === id);
        if (found) {
          setActiveTicket(found);
          // If customer is on home or sign, automatically show the quote
          setCurrentStep('sign_devis');
        }
      }
    };

    syncActiveTicket();

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'savapp_active_customer_ticket') {
        syncActiveTicket();
      }
    };

    const handleCustom = (e: any) => {
      syncActiveTicket();
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('savapp_customer_ticket_changed', handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('savapp_customer_ticket_changed', handleCustom);
    };
  }, []);

  // Auto-reset timer when registration or signature succeeds
  useEffect(() => {
    if (autoResetTimer !== null && autoResetTimer > 0) {
      const t = setTimeout(() => {
        setAutoResetTimer(autoResetTimer - 1);
      }, 1000);
      return () => clearTimeout(t);
    } else if (autoResetTimer === 0) {
      handleResetToHome();
    }
  }, [autoResetTimer]);

  const handleResetToHome = () => {
    setCurrentStep('home');
    setRegisteredClient(null);
    setSignatureSuccess(false);
    setAutoResetTimer(null);
    setRegClientType('particulier');
    setRegCivility('M.');
    setRegFirstName('');
    setRegLastName('');
    setRegCompany('');
    setRegSiret('');
    setRegTvaIntracom('');
    setRegPhone('');
    setRegSecondaryPhone('');
    setRegEmail('');
    setRegAddress('');
    setRegAddressComplement('');
    setRegPostalCode('');
    setRegCity('');
    setRegError(null);
    setHasDrawn(false);
    setAcceptTerms(false);
    setSearchTicketCode('');
    setSearchPhone('');
    setSearchQuery('');
    setSearchError(null);
    setShowDirectLookup(false);
  };

  // --- Handlers for Self-Registration ---
  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    const isPro = regClientType === 'professionnel';

    if (isPro) {
      if (!regCompany.trim() || !regPhone.trim()) {
        setRegError('Veuillez renseigner la raison sociale (société) et le téléphone principal.');
        return;
      }
    } else {
      if (!regFirstName.trim() || !regLastName.trim() || !regPhone.trim()) {
        setRegError('Veuillez renseigner au minimum votre prénom, nom et numéro de téléphone.');
        return;
      }
    }

    if (!rgpdConsent) {
      setRegError('Veuillez accepter le consentement RGPD pour enregistrer vos coordonnées.');
      return;
    }

    const created = api.createClient({
      clientType: regClientType,
      civility: regCivility,
      firstName: regFirstName.trim(),
      lastName: regLastName.trim(),
      company: isPro ? regCompany.trim() || undefined : undefined,
      siret: isPro ? regSiret.trim() || undefined : undefined,
      tvaIntracom: isPro
        ? regTvaIntracom.trim() || computeFrTvaIntracom(regSiret) || undefined
        : undefined,
      phone: regPhone.trim(),
      secondaryPhone: regSecondaryPhone.trim() || undefined,
      email: regEmail.trim(),
      address: regAddress.trim(),
      addressComplement: regAddressComplement.trim() || undefined,
      postalCode: regPostalCode.trim(),
      city: regCity.trim(),
      rgpdConsentDate: new Date().toISOString(),
      internalNotes: smsConsent
        ? 'Client auto-enregistré sur tablette d\'accueil (Notifications SMS acceptées).'
        : 'Client auto-enregistré sur tablette d\'accueil.',
    });

    setRegisteredClient(created);
    setAutoResetTimer(18); // Return to home in 18s
  };

  // --- Handlers for Quote Lookup & Signature ---
  const handleSearchTicket = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    const code = searchTicketCode.trim().toLowerCase();
    const phone = searchPhone.trim().replace(/[\s.-]/g, '');

    if (!code || !phone) {
      setSearchError('Veuillez renseigner à la fois votre numéro de ticket exact et votre numéro de téléphone.');
      return;
    }

    const tickets = api.getTickets();
    const found = tickets.find(
      (t) =>
        t.code.toLowerCase() === code &&
        t.client.phone.replace(/[\s.-]/g, '').endsWith(phone.slice(-6))
    );

    if (found) {
      setActiveTicket(found);
      setSearchError(null);
    } else {
      setSearchError('Dossier introuvable. Veuillez vérifier vos identifiants ou patienter que le conseiller transmette le devis depuis le comptoir.');
    }
  };

  // --- Handlers for Repair Tracking ---
  const handleTrackTicket = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError(null);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;

    const tickets = api.getTickets();
    const found = tickets.find(
      (t) =>
        t.code.toLowerCase() === q ||
        t.client.phone.replace(/[\s.-]/g, '').endsWith(q.replace(/[\s.-]/g, '').slice(-6))
    );

    if (found) {
      setActiveTicket(found);
      setSearchError(null);
    } else {
      setSearchError('Aucun dossier SAV en cours trouvé pour cette référence.');
    }
  };

  // Canvas drawing for digital signature
  const handleStartDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    setHasDrawn(true);

    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const x = 'touches' in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = 'touches' in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;

    ctx.lineTo(x, y);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const handleStopDrawing = () => {
    setIsDrawing(false);
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleConfirmSignature = () => {
    if (!activeTicket) return;
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) {
      alert('Veuillez apposer votre signature sur l\'écran tactile.');
      return;
    }
    if (!acceptTerms) {
      alert('Veuillez cocher la case d\'acceptation des conditions du devis.');
      return;
    }

    const signatureData = canvas.toDataURL('image/png');
    // Ensure devis exists
    if (!activeTicket.devis) {
      api.generateDevis(activeTicket.id);
    }
    const updated = api.signDevis(activeTicket.id, signatureData);
    setActiveTicket(updated);
    setSignatureSuccess(true);
    setAutoResetTimer(12);
  };

  // Verification to exit customer kiosk back to workshop desk
  const handleExitVerification = async () => {
    if (exit2FAToken) {
      if (!exit2FACode || exit2FACode.length < 6) {
        setExitError('Veuillez saisir votre code de sécurité 2FA (6 chiffres).');
        return;
      }
      setIsVerifyingExit(true);
      setExitError(null);
      try {
        const res = await api.complete2FALoginAsync(exit2FAToken, exit2FACode);
        if (res.success && res.user) {
          api.switchUser(res.user);
          setShowExitConfirm(false);
          setExitPassword('');
          setExit2FAToken(null);
          setExit2FACode('');
          onExitCustomerMode();
        } else {
          setExitError(res.message || 'Code 2FA invalide.');
        }
      } catch (err: any) {
        setExitError(err?.message || 'Erreur lors de la validation 2FA.');
      } finally {
        setIsVerifyingExit(false);
      }
      return;
    }

    if (!exitPassword) {
      setExitError('Veuillez saisir votre mot de passe pour quitter le mode client.');
      return;
    }

    setIsVerifyingExit(true);
    setExitError(null);
    try {
      const userToVerify = selectedStaffUser || api.getCurrentUser();
      const res = await api.loginAsync(userToVerify.email, exitPassword);
      if (res.requires2FA && res.challengeToken) {
        setExit2FAToken(res.challengeToken);
        setExit2FACode('');
        setIsVerifyingExit(false);
        return;
      }
      if (res.success && res.user) {
        api.switchUser(res.user);
        setShowExitConfirm(false);
        setExitPassword('');
        setExitError(null);
        onExitCustomerMode();
      } else {
        setExitError(res.message || 'Mot de passe incorrect. Accès réservé au personnel de l\'atelier.');
      }
    } catch (err: any) {
      setExitError(err?.message || 'Erreur lors de la vérification du mot de passe.');
    } finally {
      setIsVerifyingExit(false);
    }
  };

  return (
    <div className="customer-display-theme min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans select-none">
      {/* Top Tablet Navigation Bar */}
      <header className="bg-slate-950/80 backdrop-blur-md border-b border-slate-800 sticky top-0 z-30 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {shopInfo.logoUrl ? (
              <img
                src={shopInfo.logoUrl}
                alt={shopInfo.name || 'Logo Atelier'}
                className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-700 shadow-md p-0.5 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center font-bold text-white text-lg shadow-md shrink-0">
                {shopInfo.name ? shopInfo.name.charAt(0).toUpperCase() : 'S'}
              </div>
            )}
            <div>
              <div className="font-bold text-base tracking-tight text-white flex items-center gap-2">
                <span>{shopInfo.name || 'Atelier SAV'}</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800/20 text-slate-200 border border-slate-900/30">
                  Borne Accueil & Signature
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {shopInfo.city ? `${shopInfo.city} • Atelier & Réparation` : (shopInfo.address || 'Service Réparation & SAV')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-300 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800">
              <Clock className="w-3.5 h-3.5 text-slate-300" />
              <span>
                {currentTime.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>

            {/* Button for Staff to Exit Kiosk Mode (Protected by Password) */}
            <button
              type="button"
              onClick={() => {
                setShowExitConfirm(true);
                setExitPassword('');
                setExitError(null);
                setExit2FAToken(null);
                setExit2FACode('');
                setSelectedStaffUser(api.getCurrentUser());
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold border border-slate-700 transition-colors shadow-2xs"
              title="Retourner à l'interface comptoir / administrateur (mot de passe requis)"
            >
              <Lock className="w-3.5 h-3.5 text-slate-300" />
              <span>Mode Comptoir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Confirmation & Password Modal to Exit Kiosk */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-6 text-left space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-800/20 text-slate-300 border border-slate-900/30 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-white text-base">Accès Atelier Sécurisé</h3>
                <p className="text-xs text-slate-400">Mot de passe de session requis pour quitter le mode client</p>
              </div>
            </div>

            {/* Staff User Info */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-slate-800 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  {selectedStaffUser?.name ? selectedStaffUser.name.charAt(0).toUpperCase() : 'A'}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200 truncate">{selectedStaffUser?.name || 'Personnel Atelier'}</div>
                  <div className="text-[11px] text-slate-400 truncate">{selectedStaffUser?.email}</div>
                </div>
              </div>
              <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                {selectedStaffUser?.role === 'admin' ? 'Admin' : 'Technicien'}
              </span>
            </div>

            {/* Optional Staff Switcher if multiple accounts */}
            {availableStaffUsers.length > 1 && (
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-400">Compte à déverrouiller :</label>
                <select
                  value={selectedStaffUser?.id}
                  onChange={(e) => {
                    const u = availableStaffUsers.find((x) => x.id === e.target.value);
                    if (u) setSelectedStaffUser(u);
                    setExitError(null);
                  }}
                  className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-slate-900"
                >
                  {availableStaffUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role}) - {u.email}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Password or 2FA Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>{exit2FAToken ? 'Code d\'authentification 2FA' : 'Mot de passe Atelier'}</span>
                {!exit2FAToken && <span className="text-[11px] text-slate-400">Personnel de caisse</span>}
              </label>

              {exit2FAToken ? (
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={exit2FACode}
                  onChange={(e) => {
                    setExit2FACode(e.target.value.replace(/\D/g, ''));
                    if (exitError) setExitError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleExitVerification();
                  }}
                  placeholder="123456"
                  className="w-full text-center tracking-widest text-lg font-mono px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-slate-900"
                />
              ) : (
                <div className="relative">
                  <input
                    type={showExitPassword ? 'text' : 'password'}
                    autoFocus
                    value={exitPassword}
                    onChange={(e) => {
                      setExitPassword(e.target.value);
                      if (exitError) setExitError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleExitVerification();
                    }}
                    placeholder="Mot de passe du compte..."
                    className="w-full px-3 py-2.5 pr-10 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowExitPassword(!showExitPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
                    title={showExitPassword ? 'Masquer' : 'Afficher'}
                  >
                    {showExitPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}
            </div>


            {/* Error Message */}
            {exitError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-red-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span className="leading-tight">{exitError}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  setExitPassword('');
                  setExitError(null);
                  setExit2FAToken(null);
                  setExit2FACode('');
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700 border border-slate-700 transition-colors"
              >
                Rester en Borne
              </button>
              <button
                type="button"
                disabled={isVerifyingExit}
                onClick={handleExitVerification}
                className="flex-1 py-2.5 rounded-xl bg-white hover:bg-slate-200 disabled:opacity-50 text-slate-900 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shadow-lg shadow-black/30"
              >
                {isVerifyingExit ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Vérification...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Déverrouiller</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Kiosk Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-8 flex flex-col justify-center">
        {/* --- STEP 1: HOME WELCOME / STANDBY --- */}
        {currentStep === 'home' && (
          <div className="space-y-8 animate-fadeIn">
            {/* Live active broadcast banner if desk sent a devis */}
            {activeTicket && !signatureSuccess && (
              <div className="bg-gradient-to-r from-white/10 via-white/10 to-slate-900 border-2 border-slate-900 rounded-2xl p-5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0 animate-pulse">
                    <FileSignature className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 font-mono">
                      Devis prêt pour signature immédiate
                    </span>
                    <h3 className="text-base font-bold text-white">
                      {activeTicket.device.brand} {activeTicket.device.model}
                    </h3>
                    <p className="text-xs text-slate-300">
                      Dossier <strong>{activeTicket.code}</strong> pour {activeTicket.client.firstName} {activeTicket.client.lastName} · Total : <strong>{activeTicket.totalTTC.toFixed(2)} € TTC</strong>
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentStep('sign_devis')}
                  className="px-5 py-3 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-sm shadow-lg flex items-center gap-2 shrink-0 transition-transform hover:scale-105"
                >
                  <span>Signer mon Devis</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Welcome Greeting */}
            <div className="text-center space-y-2">
              <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                Bienvenue à {shopInfo.name || "l'Atelier"}
              </h1>
            </div>

            {/* The 3 Major Customer Touch Action Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Card 1: Self-Service Registration */}
              <button
                type="button"
                onClick={() => setCurrentStep('register')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-slate-900 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-white/10 group-hover:bg-slate-800 text-slate-300 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <UserPlus className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-slate-200 transition-colors">
                    Nouveau Client
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Renseignez vos coordonnées personnelles vous-même sur cet écran tactile avant votre passage au comptoir.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 group-hover:translate-x-1 transition-transform">
                  <span>S'enregistrer maintenant</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              {/* Card 2: Quote Signature */}
              <button
                type="button"
                onClick={() => setCurrentStep('sign_devis')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-slate-900 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-white/10 group-hover:bg-slate-800 text-slate-300 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <FileSignature className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-slate-200 transition-colors">
                    Signer mon Devis
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Vérifiez le tarif des pièces et de la main d'œuvre, puis apposez votre signature électronique sur la tablette.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 group-hover:translate-x-1 transition-transform">
                  <span>Vérifier et signer</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              {/* Card 3: Repair Status Tracker */}
              <button
                type="button"
                onClick={() => setCurrentStep('track')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-slate-900 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-white/10 group-hover:bg-slate-800 text-slate-300 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <Search className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-slate-200 transition-colors">
                    Suivi Réparation
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Consultez en direct l'état d'avancement de votre appareil grâce à votre N° de ticket ou téléphone.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 group-hover:translate-x-1 transition-transform">
                  <span>Consulter mon suivi</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
            </div>
          </div>
        )}

        {/* --- STEP 2: AUTO-ENREGISTREMENT CLIENT AUTONOME --- */}
        {currentStep === 'register' && (
          <div className="animate-fadeIn max-w-3xl mx-auto w-full">
            {!registeredClient ? (
              <div className="bg-slate-800/95 border border-slate-700 rounded-2xl p-6 md:p-8 shadow-2xl space-y-5">
                <div className="flex items-center justify-between border-b border-slate-700/80 pb-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setCurrentStep('home')}
                      className="p-2 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-300"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                      <h2 className="text-xl font-bold text-white">Nouveau Client : Fiche Complète</h2>
                      <p className="text-xs text-slate-400">Renseignez vos informations pour créer votre dossier client</p>
                    </div>
                  </div>
                </div>

                {regError && (
                  <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{regError}</span>
                  </div>
                )}

                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  {/* Type de client : Particulier / Professionnel */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/70">
                    <span className="text-xs font-bold text-slate-300">Type de client</span>
                    <div className="inline-grid grid-cols-2 p-1 bg-slate-900 rounded-xl border border-slate-700">
                      <button
                        type="button"
                        onClick={() => {
                          setRegClientType('particulier');
                          setRegError(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                          regClientType === 'particulier'
                            ? 'bg-slate-800 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <UserIcon className="w-3.5 h-3.5" />
                        <span>Particulier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRegClientType('professionnel');
                          setRegError(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                          regClientType === 'professionnel'
                            ? 'bg-slate-800 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>Professionnel</span>
                      </button>
                    </div>
                  </div>

                  {/* Identité adaptée au type de client */}
                  {regClientType === 'professionnel' ? (
                    <div className="space-y-4">
                      <CompanySearchBox
                        variant={isDarkTheme ? 'dark' : 'light'}
                        label="Rechercher votre entreprise (Nom, SIREN ou SIRET)"
                        placeholder="Nom de l'entreprise ou n° SIRET..."
                        onSelect={(company) => {
                          setRegCompany(company.commercialName || company.name || regCompany);
                          if (company.siret) {
                            setRegSiret(company.siret);
                            setRegTvaIntracom(
                              company.tvaIntracom || computeFrTvaIntracom(company.siret) || regTvaIntracom
                            );
                          } else if (company.tvaIntracom) {
                            setRegTvaIntracom(company.tvaIntracom);
                          }
                          if (company.address) setRegAddress(company.address);
                          if (company.addressComplement) setRegAddressComplement(company.addressComplement);
                          if (company.postalCode) setRegPostalCode(company.postalCode);
                          if (company.city) setRegCity(company.city);
                          if (!regFirstName.trim() && company.dirigeantFirstName) {
                            setRegFirstName(company.dirigeantFirstName);
                          }
                          if (!regLastName.trim() && company.dirigeantLastName) {
                            setRegLastName(company.dirigeantLastName);
                          }
                        }}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-300 mb-1">Société / Raison sociale *</label>
                          <input
                            type="text"
                            required
                            value={regCompany}
                            onChange={(e) => setRegCompany(e.target.value)}
                            placeholder="ex: SAS Pixelune / Garage Martin"
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-medium focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-300 mb-1">N° SIRET</label>
                          <input
                            type="text"
                            value={regSiret}
                            onChange={(e) => {
                              const val = e.target.value;
                              const autoTva = computeFrTvaIntracom(val);
                              setRegSiret(val);
                              if (!regTvaIntracom || regTvaIntracom === computeFrTvaIntracom(regSiret)) {
                                setRegTvaIntracom(autoTva);
                              }
                            }}
                            placeholder="ex: 123 456 789 00012"
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-300 mb-1">N° TVA Intracom</label>
                          <input
                            type="text"
                            value={regTvaIntracom}
                            onChange={(e) => setRegTvaIntracom(e.target.value)}
                            placeholder="ex: FR12345678901"
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-300 mb-1">Civilité du référent</label>
                          <select
                            value={regCivility}
                            onChange={(e) => setRegCivility(e.target.value as 'M.' | 'Mme')}
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                          >
                            <option value="M.">Monsieur (M.)</option>
                            <option value="Mme">Madame (Mme)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-300 mb-1">Prénom du contact</label>
                          <input
                            type="text"
                            value={regFirstName}
                            onChange={(e) => setRegFirstName(e.target.value)}
                            placeholder="ex: Thomas"
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-300 mb-1">Nom du contact</label>
                          <input
                            type="text"
                            value={regLastName}
                            onChange={(e) => setRegLastName(e.target.value)}
                            placeholder="ex: Dupont"
                            className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">Civilité *</label>
                        <div className="grid grid-cols-2 gap-2">
                          {(['M.', 'Mme'] as const).map((civ) => (
                            <button
                              key={civ}
                              type="button"
                              onClick={() => setRegCivility(civ)}
                              className={`py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                                regCivility === civ
                                  ? 'bg-slate-800 text-white border-slate-600 shadow-sm'
                                  : 'bg-slate-900/60 text-slate-300 border-slate-700 hover:bg-slate-700'
                              }`}
                            >
                              {civ}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">Prénom *</label>
                        <input
                          type="text"
                          required
                          value={regFirstName}
                          onChange={(e) => setRegFirstName(e.target.value)}
                          placeholder="ex: Thomas"
                          className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1">Nom *</label>
                        <input
                          type="text"
                          required
                          value={regLastName}
                          onChange={(e) => setRegLastName(e.target.value)}
                          placeholder="ex: Dupont"
                          className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* Téléphones & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        {regClientType === 'professionnel' ? 'Téléphone principal (Pro) *' : 'Téléphone 1 *'}
                      </label>
                      <input
                        type="tel"
                        required
                        value={formatPhoneDisplay(regPhone)}
                        onChange={(e) => setRegPhone(normalizePhoneValue(e.target.value))}
                        placeholder="ex: 06 12 34 56 78"
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        {regClientType === 'professionnel' ? 'Téléphone 2 (Direct / Mobile)' : 'Téléphone 2 (optionnel)'}
                      </label>
                      <input
                        type="tel"
                        value={formatPhoneDisplay(regSecondaryPhone)}
                        onChange={(e) => setRegSecondaryPhone(normalizePhoneValue(e.target.value))}
                        placeholder="ex: 01 23 45 67 89"
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        {regClientType === 'professionnel' ? 'Email professionnel' : 'Adresse Email'}
                      </label>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder={regClientType === 'professionnel' ? 'ex: contact@entreprise.fr' : 'ex: t.dupont@email.fr'}
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Adresse & Complément */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">
                        {regClientType === 'professionnel' ? 'Adresse du siège / établissement' : 'Adresse postale'}
                      </label>
                      <input
                        type="text"
                        value={regAddress}
                        onChange={(e) => setRegAddress(e.target.value)}
                        placeholder="ex: 14 rue de la République"
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Complément d'adresse</label>
                      <input
                        type="text"
                        value={regAddressComplement}
                        onChange={(e) => setRegAddressComplement(e.target.value)}
                        placeholder={
                          regClientType === 'professionnel'
                            ? 'ex: ZA Nord, Bâtiment B, Service IT...'
                            : 'ex: Bâtiment A, Étage 3, Appt 12...'
                        }
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Code Postal & Ville */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Code Postal</label>
                      <input
                        type="text"
                        value={regPostalCode}
                        onChange={(e) => setRegPostalCode(e.target.value)}
                        placeholder="ex: 75011"
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-slate-300 mb-1">Ville</label>
                      <input
                        type="text"
                        value={regCity}
                        onChange={(e) => setRegCity(e.target.value)}
                        placeholder="ex: Paris"
                        className="w-full text-sm p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* RGPD & SMS Consent */}
                  <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-700/80 space-y-2.5">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={rgpdConsent}
                        onChange={(e) => setRgpdConsent(e.target.checked)}
                        className="w-4 h-4 rounded text-slate-100 bg-slate-800 border-slate-700 mt-0.5"
                      />
                      <span>
                        <strong className="text-white">Consentement RGPD * :</strong> J'accepte que mes coordonnées soient enregistrées dans la base de données sécurisée de l'atelier pour le suivi de mes réparations (droit d'accès et de rectification garanti).
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={smsConsent}
                        onChange={(e) => setSmsConsent(e.target.checked)}
                        className="w-4 h-4 rounded text-slate-100 bg-slate-800 border-slate-700 mt-0.5"
                      />
                      <span>
                        J'accepte de recevoir des <strong>notifications SMS gratuites</strong> pour m'informer de la fin de l'intervention et de la mise à disposition de mon appareil.
                      </span>
                    </label>
                  </div>

                  <div className="pt-2 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setCurrentStep('home')}
                      className="px-5 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="flex-1 py-3.5 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition-transform hover:scale-[1.01]"
                    >
                      <Check className="w-4 h-4" />
                      <span>Valider et Créer ma Fiche Client</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              /* Success confirmation card */
              <div className="bg-slate-800 border-2 border-slate-900 rounded-3xl p-8 shadow-2xl text-center space-y-5 animate-scaleUp">
                <div className="w-16 h-16 rounded-full bg-slate-800/20 text-slate-300 border-2 border-slate-900 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-10 h-10" />
                </div>

                <div className="space-y-1">
                  <span className="text-xs uppercase tracking-wider text-slate-300 font-bold font-mono">
                    Enregistrement réussi
                  </span>
                  <h2 className="text-2xl font-bold text-white">
                    Bienvenue, {registeredClient.company ? `${registeredClient.company} (${registeredClient.firstName} ${registeredClient.lastName})` : `${registeredClient.firstName} ${registeredClient.lastName}`} !
                  </h2>
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    Votre fiche client {registeredClient.clientType === 'professionnel' ? 'professionnelle' : ''} a été enregistrée dans le système de l'atelier.
                  </p>
                </div>

                <div className="bg-slate-900/90 rounded-2xl p-4 max-w-md mx-auto border border-slate-700 text-left font-mono text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Référence Client :</span>
                    <strong className="text-white">{registeredClient.id.toUpperCase()}</strong>
                  </div>
                  {registeredClient.company && (
                    <div className="flex justify-between text-slate-400">
                      <span>Société :</span>
                      <strong className="text-slate-200">{registeredClient.company}</strong>
                    </div>
                  )}
                  {registeredClient.siret && (
                    <div className="flex justify-between text-slate-400">
                      <span>SIRET :</span>
                      <span className="text-slate-300">{registeredClient.siret}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-400">
                    <span>Téléphone :</span>
                    <strong className="text-white font-mono">{formatPhoneDisplay(registeredClient.phone)}</strong>
                  </div>
                  {registeredClient.email && (
                    <div className="flex justify-between text-slate-400">
                      <span>Email :</span>
                      <span className="text-slate-300 truncate max-w-[200px]">{registeredClient.email}</span>
                    </div>
                  )}
                  {(registeredClient.address || registeredClient.city) && (
                    <div className="flex justify-between text-slate-400 gap-2">
                      <span>Adresse :</span>
                      <span className="text-slate-300 text-right">
                        {registeredClient.address}
                        {registeredClient.addressComplement ? `, ${registeredClient.addressComplement}` : ''}
                        {registeredClient.postalCode || registeredClient.city ? ` — ${registeredClient.postalCode} ${registeredClient.city}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-white/10 border border-slate-900/30 text-slate-100 text-xs flex items-start gap-2 text-left">
                  <ArrowRight className="w-4 h-4 shrink-0 mt-0.5 text-slate-200" />
                  <span>
                    Vous pouvez dès à présent vous présenter au <strong>comptoir d'accueil</strong> pour déposer votre matériel auprès de notre technicien.
                  </span>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleResetToHome}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-xs shadow-md"
                  >
                    Terminer ({autoResetTimer}s)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- STEP 3: CONSULTATION & SIGNATURE ELECTRONIQUE DU DEVIS --- */}
        {currentStep === 'sign_devis' && (
          <div className="animate-fadeIn max-w-3xl mx-auto w-full">
            {/* If no active ticket is selected yet, reception must validate and push it */}
            {!activeTicket ? (
              <div className="bg-slate-800/95 border border-slate-700 rounded-3xl p-6 md:p-10 shadow-2xl space-y-8">
                <div className="flex items-center gap-3 border-b border-slate-700/80 pb-5">
                  <button
                    type="button"
                    onClick={() => setCurrentStep('home')}
                    className="p-2.5 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-300 transition-colors"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">
                      Signer mon Devis de Réparation
                    </h2>
                    <p className="text-xs text-slate-400">
                      Transmission sécurisée et confidentielle depuis le comptoir d'accueil
                    </p>
                  </div>
                </div>

                {/* Main Waiting Card (Reception Desk Validation) */}
                <div className="bg-gradient-to-b from-slate-900/90 to-slate-900/60 rounded-2xl p-6 md:p-8 border border-slate-700/80 text-center space-y-4">
                  <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full bg-slate-800/20 animate-ping" />
                    <div className="relative w-14 h-14 rounded-2xl bg-slate-800 text-white flex items-center justify-center shadow-lg">
                      <Tablet className="w-7 h-7" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-slate-800/10 text-slate-300 border border-slate-900/20">
                      <Clock className="w-3.5 h-3.5 animate-spin" />
                      En attente de transmission par la réception
                    </span>
                    <h3 className="text-lg md:text-xl font-bold text-white pt-1">
                      Votre conseiller prépare votre devis au comptoir
                    </h3>
                    <p className="text-xs md:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                      Dès que votre conseiller valide et transmet votre devis depuis son écran d'accueil, votre document s'affichera automatiquement ici pour signature.
                    </p>
                  </div>


                </div>

                {/* Optional Private Lookup with Double Authentication */}
                <div className="border-t border-slate-700/60 pt-4">
                  {!showDirectLookup ? (
                    <button
                      type="button"
                      onClick={() => setShowDirectLookup(true)}
                      className="w-full py-2.5 px-4 text-xs font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-700/40 rounded-xl border border-dashed border-slate-700 transition-colors flex items-center justify-center gap-2"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Vous avez déjà votre ticket papier ? Retrouver mon devis avec mon code</span>
                    </button>
                  ) : (
                    <form onSubmit={handleSearchTicket} className="bg-slate-900/80 p-5 rounded-2xl border border-slate-700 space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-200">
                          Accès direct et confidentiel à votre devis
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDirectLookup(false);
                            setSearchError(null);
                          }}
                          className="text-[11px] text-slate-400 hover:text-slate-200 underline"
                        >
                          Fermer
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-300 mb-1 font-semibold">
                            Numéro exact de Ticket SAV *
                          </label>
                          <input
                            type="text"
                            required
                            value={searchTicketCode}
                            onChange={(e) => setSearchTicketCode(e.target.value)}
                            placeholder="ex: SAV-20261022-001"
                            className="w-full text-xs p-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-300 mb-1 font-semibold">
                            Numéro de téléphone portable lié *
                          </label>
                          <input
                            type="tel"
                            required
                            value={formatPhoneDisplay(searchPhone)}
                            onChange={(e) => setSearchPhone(normalizePhoneValue(e.target.value))}
                            placeholder="ex: 06 12 34 56 78"
                            className="w-full text-xs p-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                          />
                        </div>
                      </div>

                      {searchError && (
                        <div className="p-3 rounded-xl bg-rose-900/30 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                          <span>{searchError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full py-3 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-xs shadow-md flex items-center justify-center gap-2 transition-colors"
                      >
                        <Search className="w-4 h-4" />
                        <span>Accéder uniquement à mon devis</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ) : !signatureSuccess ? (
              /* Display Quote Details + Interactive Touch Signature Pad */
              <div className="bg-slate-800/95 border border-slate-700 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6">
                <div className="flex items-center justify-between border-b border-slate-700 pb-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTicket(null)}
                      className="p-2 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-300"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div>
                      <h2 className="text-xl font-bold text-white">Devis de Réparation Atelier</h2>
                      <p className="text-xs text-slate-400">
                        Réf : {activeTicket.devis?.devisNumber || `DEV-${activeTicket.code.replace('SAV-', '')}`} · Client : {activeTicket.client.firstName} {activeTicket.client.lastName}
                      </p>
                    </div>
                  </div>

                  <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-slate-800/20 text-slate-200 border border-slate-900/30">
                    {activeTicket.code}
                  </span>
                </div>

                {/* Device & Diagnostics Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-900/80 p-4 rounded-xl border border-slate-700 text-xs">
                  <div>
                    <span className="text-slate-400 block">Matériel pris en charge :</span>
                    <strong className="text-white text-sm">
                      {activeTicket.device.brand} {activeTicket.device.model}
                    </strong>
                    {activeTicket.device.serialNumber && (
                      <span className="text-slate-400 block mt-0.5 font-mono">
                        N° Série : {activeTicket.device.serialNumber}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 block">Panne signalée :</span>
                    <span className="text-slate-200 italic">{activeTicket.reportedProblem}</span>
                  </div>
                </div>

                {/* Items & Pricing Breakdown Table */}
                <div className="border border-slate-700 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-900 text-slate-400 font-semibold border-b border-slate-700">
                      <tr>
                        <th className="p-2.5">Désignation</th>
                        <th className="p-2.5 text-center">Qté</th>
                        <th className="p-2.5 text-right">Prix HT</th>
                        <th className="p-2.5 text-right">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/60 font-mono">
                      {/* Intake Fee */}
                      <tr>
                        <td className="p-2.5 text-slate-200">
                          Prise en charge & Diagnostic atelier complet
                        </td>
                        <td className="p-2.5 text-center text-slate-400">1</td>
                        <td className="p-2.5 text-right text-slate-400">
                          {(activeTicket.intakeFee / 1.2).toFixed(2)} €
                        </td>
                        <td className="p-2.5 text-right text-slate-200">
                          {activeTicket.intakeFee.toFixed(2)} €
                        </td>
                      </tr>

                      {/* Allocated Parts */}
                      {activeTicket.allocatedParts.map((p) => (
                        <tr key={p.partId}>
                          <td className="p-2.5 text-slate-200">
                            {p.partName} <span className="text-[11px] text-slate-500 font-sans">(Garantie 6 mois)</span>
                          </td>
                          <td className="p-2.5 text-center text-slate-400">{p.quantity}</td>
                          <td className="p-2.5 text-right text-slate-400">{p.totalHT.toFixed(2)} €</td>
                          <td className="p-2.5 text-right text-slate-200">{p.totalTTC.toFixed(2)} €</td>
                        </tr>
                      ))}

                      {/* Labor Items */}
                      {activeTicket.laborItems.map((l) => (
                        <tr key={l.id}>
                          <td className="p-2.5 text-slate-200">
                            {l.description} ({l.durationMinutes} min)
                          </td>
                          <td className="p-2.5 text-center text-slate-400">1</td>
                          <td className="p-2.5 text-right text-slate-400">{l.totalHT.toFixed(2)} €</td>
                          <td className="p-2.5 text-right text-slate-200">{l.totalTTC.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Totals */}
                  <div className="bg-slate-900/90 p-4 border-t border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
                    <div className="text-slate-400 space-y-0.5">
                      <div>Total HT : {activeTicket.totalHT.toFixed(2)} €</div>
                      <div>TVA 20% : {activeTicket.totalTVA.toFixed(2)} €</div>
                      {activeTicket.depositPaid > 0 && (
                        <div className="text-slate-300">Acompte déjà versé : -{activeTicket.depositPaid.toFixed(2)} €</div>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 text-xs block">Montant Total TTC :</span>
                      <span className="text-2xl font-black text-slate-300">
                        {activeTicket.totalTTC.toFixed(2)} € TTC
                      </span>
                    </div>
                  </div>
                </div>

                {/* Digital Signature Canvas Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <FileSignature className="w-4 h-4 text-slate-300" />
                      <span>Signature Électronique Tactile (sur l'écran) :</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleClearSignature}
                      className="text-xs font-medium text-slate-400 hover:text-slate-200 flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Effacer</span>
                    </button>
                  </div>

                  {/* Responsive Canvas */}
                  <div className="bg-white rounded-2xl border-2 border-dashed border-slate-500 overflow-hidden shadow-inner cursor-crosshair relative touch-none">
                    <canvas
                      ref={canvasRef}
                      width={680}
                      height={180}
                      onMouseDown={handleStartDrawing}
                      onMouseMove={handleDraw}
                      onMouseUp={handleStopDrawing}
                      onMouseLeave={handleStopDrawing}
                      onTouchStart={handleStartDrawing}
                      onTouchMove={handleDraw}
                      onTouchEnd={handleStopDrawing}
                      className="w-full h-44 block"
                    />
                    {!hasDrawn && (
                      <div className="absolute inset-0 flex items-center justify-center gap-1.5 pointer-events-none text-slate-400 text-xs font-medium">
                        <PenTool className="w-3.5 h-3.5" />
                        <span>Signez ici avec votre doigt ou stylet</span>
                      </div>
                    )}
                  </div>

                  {/* Legal Term Checkbox */}
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300 pt-1">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="w-4 h-4 rounded text-slate-100 bg-slate-800 border-slate-700 mt-0.5"
                    />
                    <span>
                      « Bon pour accord ». J'autorise l'atelier {shopInfo.name || 'de réparation'} à exécuter les réparations désignées ci-dessus et j'accepte les conditions de garantie légale et contractuelle (pièces et main d'œuvre).
                    </span>
                  </label>
                </div>

                {/* Actions */}
                <div className="pt-2 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setActiveTicket(null)}
                    className="px-5 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold"
                  >
                    Retour
                  </button>

                  <button
                    type="button"
                    disabled={!hasDrawn || !acceptTerms}
                    onClick={handleConfirmSignature}
                    className="flex-1 py-3.5 rounded-xl bg-white hover:bg-slate-200 disabled:opacity-40 text-slate-900 font-bold text-sm shadow-xl flex items-center justify-center gap-2 transition-transform hover:scale-[1.01]"
                  >
                    <Check className="w-5 h-5" />
                    <span>Valider et Signer mon Devis</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Signature Success Screen */
              <div className="bg-slate-800 border-2 border-slate-900 rounded-3xl p-8 shadow-2xl text-center space-y-5 animate-scaleUp">
                <div className="w-16 h-16 rounded-full bg-slate-800/20 text-slate-300 border-2 border-slate-900 flex items-center justify-center mx-auto">
                  <CheckCircle className="w-10 h-10" />
                </div>

                <div className="space-y-1">
                  <span className="text-xs uppercase tracking-wider text-slate-300 font-bold font-mono">
                    Signature Enregistrée & Certifiée
                  </span>
                  <h2 className="text-2xl font-bold text-white">
                    Merci {activeTicket.client.firstName} !
                  </h2>
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    Votre devis pour <strong>{activeTicket.device.brand} {activeTicket.device.model}</strong> a été signé avec succès. L'équipe atelier démarre immédiatement votre réparation.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-900 border border-slate-700 max-w-sm mx-auto text-xs font-mono space-y-1 text-left">
                  <div className="flex justify-between text-slate-400">
                    <span>N° Devis :</span>
                    <strong className="text-white">{activeTicket.devis?.devisNumber}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Horodatage scellé :</span>
                    <strong className="text-white">{new Date().toLocaleString('fr-FR')}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Montant validé :</span>
                    <strong className="text-slate-300">{activeTicket.totalTTC.toFixed(2)} € TTC</strong>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleResetToHome}
                    className="px-6 py-3 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-xs shadow-md"
                  >
                    Retour à l'Accueil ({autoResetTimer}s)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- STEP 4: SUIVI DE REPARATION --- */}
        {currentStep === 'track' && (
          <div className="animate-fadeIn max-w-2xl mx-auto w-full">
            <div className="bg-slate-800/95 border border-slate-700 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6">
              <div className="flex items-center gap-3 border-b border-slate-700 pb-4">
                <button
                  type="button"
                  onClick={() => setCurrentStep('home')}
                  className="p-2 rounded-xl bg-slate-700/60 hover:bg-slate-700 text-slate-300"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <h2 className="text-xl font-bold text-white">Suivi de Réparation en Direct</h2>
                  <p className="text-xs text-slate-400">Consultez l'état d'avancement de votre matériel</p>
                </div>
              </div>

              <form onSubmit={handleTrackTicket} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Numéro de dossier SAV ou Téléphone portable
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ex: SAV-20261022-001 ou 06 12 34 56 78"
                      className="flex-1 text-sm p-3.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-6 py-3.5 rounded-xl bg-white hover:bg-slate-200 text-slate-900 font-bold text-sm shadow-md flex items-center gap-2 shrink-0"
                    >
                      <Search className="w-4 h-4" />
                      <span>Vérifier</span>
                    </button>
                  </div>
                </div>

                {searchError && (
                  <div className="p-3 rounded-xl bg-rose-900/30 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{searchError}</span>
                  </div>
                )}
              </form>

              {activeTicket && (
                <div className="bg-slate-900 p-5 rounded-2xl border border-slate-700 space-y-5 animate-fadeIn">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-mono text-[11px] text-slate-300 font-bold block">
                        {activeTicket.code}
                      </span>
                      <h3 className="text-base font-bold text-white">
                        {activeTicket.device.brand} {activeTicket.device.model}
                      </h3>
                    </div>
                    <span
                      className={`text-xs px-3 py-1 rounded-full font-bold uppercase tracking-wider ${
                        activeTicket.status === 'ready'
                          ? 'bg-slate-800/20 text-slate-300 border border-slate-900/40'
                          : activeTicket.status === 'repaired'
                          ? 'bg-slate-800/20 text-slate-300 border border-slate-900/40'
                          : 'bg-slate-800/20 text-slate-300 border border-slate-900/40'
                      }`}
                    >
                      {activeTicket.status === 'received' && 'Reçu au comptoir'}
                      {activeTicket.status === 'diagnosing' && 'Diagnostic en cours'}
                      {activeTicket.status === 'to_order' && 'Pièce à commander'}
                      {activeTicket.status === 'waiting_parts' && 'Attente pièces'}
                      {activeTicket.status === 'repaired' && 'Réparation terminée'}
                      {activeTicket.status === 'ready' && 'Prêt pour retrait !'}
                      {activeTicket.status === 'closed' && 'Restitué au client'}
                    </span>
                  </div>

                  {/* 6-Step Visual Stepper */}
                  <div className="grid grid-cols-6 gap-1.5 text-center pt-2">
                    {[
                      { key: 'received', label: '1. Reçu' },
                      { key: 'diagnosing', label: '2. Diagnostic' },
                      { key: 'to_order', label: '3. À commander' },
                      { key: 'waiting_parts', label: '4. Pièces' },
                      { key: 'repaired', label: '5. Réparé' },
                      { key: 'ready', label: '6. Prêt' },
                    ].map((step, idx) => {
                      const statuses = ['received', 'diagnosing', 'to_order', 'waiting_parts', 'repaired', 'ready', 'closed'];
                      const currentIdx = statuses.indexOf(activeTicket.status);
                      const isDone = currentIdx >= idx;
                      const isCurrent = currentIdx === idx;
                      return (
                        <div key={step.key} className="space-y-1.5">
                          <div
                            className={`h-2.5 rounded-full transition-colors ${
                              isDone ? 'bg-slate-800' : 'bg-slate-800'
                            }`}
                          />
                          <span
                            className={`text-[11px] font-bold block truncate ${
                              isCurrent
                                ? 'text-slate-300'
                                : isDone
                                ? 'text-slate-300'
                                : 'text-slate-600'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {activeTicket.status === 'ready' && (
                    <div className="p-3.5 rounded-xl bg-white/10 border border-slate-900/40 text-slate-100 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-slate-300 shrink-0" />
                      <span>
                        Votre appareil est prêt ! Vous pouvez vous présenter au comptoir pour le récupérer muni de votre ticket ou pièce d'identité.
                      </span>
                    </div>
                  )}

                  <div className="pt-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTicket(null);
                        setSearchQuery('');
                      }}
                      className="text-xs text-slate-400 hover:text-slate-200 font-medium"
                    >
                      Effectuer une autre recherche
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Kiosk Bottom Status Bar */}
      <footer className="bg-slate-950/90 border-t border-slate-800/80 px-6 py-3 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} sav.app. Tous droits réservés.
      </footer>
    </div>
  );
};
