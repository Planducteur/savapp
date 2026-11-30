/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { api } from '../services/api';
import { SAVTicket, Client } from '../types';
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
  Sparkles,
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

  // Time display
  const [currentTime, setCurrentTime] = useState(new Date());

  // Show exit confirmation modal
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  // Registration form states
  const [regCivility, setRegCivility] = useState<'M.' | 'Mme'>('M.');
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regSiret, setRegSiret] = useState('');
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
      if (e.key === 'savio_active_customer_ticket') {
        syncActiveTicket();
      }
    };

    const handleCustom = (e: any) => {
      syncActiveTicket();
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('savio_customer_ticket_changed', handleCustom);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('savio_customer_ticket_changed', handleCustom);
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
    setRegFirstName('');
    setRegLastName('');
    setRegPhone('');
    setRegEmail('');
    setRegAddress('');
    setRegPostalCode('');
    setRegCity('');
    setRegSiret('');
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
    if (!regFirstName.trim() || !regLastName.trim() || !regPhone.trim()) {
      alert('Veuillez renseigner au minimum votre prénom, nom et numéro de téléphone.');
      return;
    }

    if (!rgpdConsent) {
      alert('Veuillez accepter le consentement RGPD pour enregistrer vos coordonnées.');
      return;
    }

    const created = api.createClient({
      civility: regCivility,
      firstName: regFirstName.trim(),
      lastName: regLastName.trim(),
      phone: regPhone.trim(),
      email: regEmail.trim() || 'contact@client.fr',
      address: regAddress.trim() || 'Adresse non renseignée',
      postalCode: regPostalCode.trim() || '75000',
      city: regCity.trim() || 'Paris',
      siret: regSiret.trim() || undefined,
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

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans select-none">
      {/* Top Tablet Navigation Bar */}
      <header className="bg-slate-950/80 backdrop-blur-md border-b border-slate-800 sticky top-0 z-30 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-white text-lg shadow-md">
              S
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-white flex items-center gap-2">
                <span>SAV.IO</span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  Borne Accueil & Signature
                </span>
              </div>
              <p className="text-xs text-slate-400">Atelier Électronique & Service Réparation</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-300 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800">
              <Clock className="w-3.5 h-3.5 text-blue-400" />
              <span>
                {currentTime.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
            </div>

            {/* Discreet Button for Staff to Exit Kiosk Mode */}
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs font-medium border border-slate-700/60 transition-colors"
              title="Retourner à l'interface comptoir / administrateur"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Mode Comptoir</span>
            </button>
          </div>
        </div>
      </header>

      {/* Confirmation Modal to Exit Kiosk */}
      {showExitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-blue-900/50 text-blue-400 flex items-center justify-center mx-auto">
              <Tablet className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-white text-base">Quitter l'Écran Client ?</h3>
            <p className="text-xs text-slate-400">
              Cette action fermera l'affichage client pour revenir au tableau de bord gestionnaire (Atelier / Caisse).
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700"
              >
                Rester en Borne
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  onExitCustomerMode();
                }}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Confirmer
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
              <div className="bg-gradient-to-r from-blue-900/60 via-indigo-900/40 to-slate-900 border-2 border-blue-500 rounded-2xl p-5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                    <FileSignature className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400 font-mono">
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
                  className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg flex items-center gap-2 shrink-0 transition-transform hover:scale-105"
                >
                  <span>Signer mon Devis</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Welcome Greeting */}
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800 text-blue-400 text-xs font-semibold border border-slate-700">
                <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                Borne Libre-Service Tablette
              </span>
              <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                Bienvenue à l'Atelier SAV
              </h1>
              <p className="text-slate-400 text-sm max-w-lg mx-auto">
                Choisissez une option ci-dessous sur l'écran tactile pour enregistrer votre dossier ou signer votre devis en quelques instants.
              </p>
            </div>

            {/* The 3 Major Customer Touch Action Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Card 1: Self-Service Registration */}
              <button
                type="button"
                onClick={() => setCurrentStep('register')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-blue-500 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-blue-600/20 group-hover:bg-blue-600 text-blue-400 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <UserPlus className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-blue-300 transition-colors">
                    Nouveau Client
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Renseignez vos coordonnées personnelles vous-même sur cet écran tactile avant votre passage au comptoir.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-blue-400 group-hover:translate-x-1 transition-transform">
                  <span>S'enregistrer maintenant</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              {/* Card 2: Quote Signature */}
              <button
                type="button"
                onClick={() => setCurrentStep('sign_devis')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-emerald-500 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-emerald-600/20 group-hover:bg-emerald-600 text-emerald-400 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <FileSignature className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-emerald-300 transition-colors">
                    Signer mon Devis
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Vérifiez le tarif des pièces et de la main d'œuvre, puis apposez votre signature électronique sur la tablette.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 group-hover:translate-x-1 transition-transform">
                  <span>Vérifier et signer</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>

              {/* Card 3: Repair Status Tracker */}
              <button
                type="button"
                onClick={() => setCurrentStep('track')}
                className="bg-slate-800/80 hover:bg-slate-800 border-2 border-slate-700 hover:border-purple-500 rounded-2xl p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-xl group flex flex-col justify-between h-64"
              >
                <div>
                  <div className="w-14 h-14 rounded-2xl bg-purple-600/20 group-hover:bg-purple-600 text-purple-400 group-hover:text-white flex items-center justify-center mb-4 transition-colors">
                    <Search className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors">
                    Suivi Réparation
                  </h2>
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    Consultez en direct l'état d'avancement de votre appareil grâce à votre N° de ticket ou téléphone.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-purple-400 group-hover:translate-x-1 transition-transform">
                  <span>Consulter mon suivi</span>
                  <ChevronRight className="w-4 h-4" />
                </div>
              </button>
            </div>

            {/* Reassurance Footer */}
            <div className="flex flex-wrap items-center justify-center gap-6 pt-6 text-xs text-slate-400 border-t border-slate-800/60">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Conformité RGPD France & Sécurité des Données
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-blue-400" />
                Pièces garanties 6 mois atelier
              </span>
              <span className="flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-amber-400" />
                Prise en charge forfaitaire 20 € TTC
              </span>
            </div>
          </div>
        )}

        {/* --- STEP 2: AUTO-ENREGISTREMENT CLIENT AUTONOME --- */}
        {currentStep === 'register' && (
          <div className="animate-fadeIn max-w-2xl mx-auto w-full">
            {!registeredClient ? (
              <div className="bg-slate-800/95 border border-slate-700 rounded-2xl p-6 md:p-8 shadow-2xl space-y-6">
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
                      <h2 className="text-xl font-bold text-white">Nouveau Client : Coordonnées</h2>
                      <p className="text-xs text-slate-400">Renseignez vos informations pour créer votre dossier SAV</p>
                    </div>
                  </div>

                  <span className="text-[11px] font-mono text-blue-400 bg-blue-500/10 px-2.5 py-1 rounded-md border border-blue-500/20">
                    Étape 1/2
                  </span>
                </div>

                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  {/* Civilité */}
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">Civilité *</label>
                    <div className="grid grid-cols-2 gap-3">
                      {(['M.', 'Mme'] as const).map((civ) => (
                        <button
                          key={civ}
                          type="button"
                          onClick={() => setRegCivility(civ)}
                          className={`py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                            regCivility === civ
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : 'bg-slate-900/60 text-slate-300 border-slate-700 hover:bg-slate-700'
                          }`}
                        >
                          {civ === 'M.' ? 'Monsieur (M.)' : 'Madame (Mme)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Prénom & Nom */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Prénom *</label>
                      <input
                        type="text"
                        required
                        value={regFirstName}
                        onChange={(e) => setRegFirstName(e.target.value)}
                        placeholder="ex: Thomas"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-blue-500 focus:outline-none"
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
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Téléphone & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Téléphone Portable *</label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="ex: 06 12 34 56 78"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Adresse Email *</label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="ex: t.dupont@email.fr"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Adresse postale */}
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">Adresse (Rue & N°)</label>
                    <input
                      type="text"
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="ex: 14 rue de la République"
                      className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {/* Code Postal, Ville & SIRET */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Code Postal</label>
                      <input
                        type="text"
                        value={regPostalCode}
                        onChange={(e) => setRegPostalCode(e.target.value)}
                        placeholder="ex: 75011"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">Ville</label>
                      <input
                        type="text"
                        value={regCity}
                        onChange={(e) => setRegCity(e.target.value)}
                        placeholder="ex: Paris"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1">SIRET (Optionnel)</label>
                      <input
                        type="text"
                        value={regSiret}
                        onChange={(e) => setRegSiret(e.target.value)}
                        placeholder="Professionnels"
                        className="w-full text-sm p-3 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* RGPD & SMS Consent */}
                  <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-700/80 space-y-2.5 pt-3">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={rgpdConsent}
                        onChange={(e) => setRgpdConsent(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 bg-slate-800 border-slate-700 mt-0.5"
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
                        className="w-4 h-4 rounded text-blue-600 bg-slate-800 border-slate-700 mt-0.5"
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
                      className="flex-1 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition-transform hover:scale-[1.01]"
                    >
                      <Check className="w-4 h-4" />
                      <span>Valider et Créer ma Fiche Client</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              /* Success confirmation card */
              <div className="bg-slate-800 border-2 border-emerald-500 rounded-3xl p-8 shadow-2xl text-center space-y-5 animate-scaleUp">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 border-2 border-emerald-500 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-10 h-10" />
                </div>

                <div className="space-y-1">
                  <span className="text-xs uppercase tracking-wider text-emerald-400 font-bold font-mono">
                    Enregistrement réussi
                  </span>
                  <h2 className="text-2xl font-bold text-white">
                    Bienvenue, {registeredClient.firstName} {registeredClient.lastName} !
                  </h2>
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    Votre profil client a été enregistré dans le système de l'atelier.
                  </p>
                </div>

                <div className="bg-slate-900/90 rounded-2xl p-4 max-w-sm mx-auto border border-slate-700 text-left font-mono text-xs space-y-1.5">
                  <div className="flex justify-between text-slate-400">
                    <span>Référence Client :</span>
                    <strong className="text-white">{registeredClient.id.toUpperCase()}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Téléphone :</span>
                    <strong className="text-white">{registeredClient.phone}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Email :</span>
                    <span className="text-slate-300 truncate max-w-[180px]">{registeredClient.email}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-blue-900/20 border border-blue-500/30 text-blue-200 text-xs">
                  👉 Vous pouvez dès à présent vous présenter au <strong>comptoir d'accueil</strong> pour déposer votre matériel auprès de notre technicien.
                </div>

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleResetToHome}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md"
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
                    <div className="absolute inset-0 rounded-full bg-blue-500/20 animate-ping" />
                    <div className="relative w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg">
                      <Tablet className="w-7 h-7" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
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

                  {/* RGPD Guarantee Banner */}
                  <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 text-left flex items-start gap-3 text-xs text-slate-300">
                    <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-white block font-semibold">
                        Garantie de stricte confidentialité & RGPD
                      </strong>
                      <span className="text-slate-400 leading-relaxed block mt-0.5">
                        Pour protéger la vie privée de nos clients, aucun devis d'un autre client n'est listé sur cet écran. Chaque devis est validé individuellement par notre équipe au comptoir.
                      </span>
                    </div>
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
                            className="w-full text-xs p-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:border-blue-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-300 mb-1 font-semibold">
                            Numéro de téléphone portable lié *
                          </label>
                          <input
                            type="tel"
                            required
                            value={searchPhone}
                            onChange={(e) => setSearchPhone(e.target.value)}
                            placeholder="ex: 06 12 34 56 78"
                            className="w-full text-xs p-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:border-blue-500 focus:outline-none"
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
                        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 transition-colors"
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

                  <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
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
                            {p.partName} <span className="text-[10px] text-slate-500 font-sans">(Garantie 6 mois)</span>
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
                        <div className="text-emerald-400">Acompte déjà versé : -{activeTicket.depositPaid.toFixed(2)} €</div>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400 text-xs block">Montant Total TTC :</span>
                      <span className="text-2xl font-black text-emerald-400">
                        {activeTicket.totalTTC.toFixed(2)} € TTC
                      </span>
                    </div>
                  </div>
                </div>

                {/* Digital Signature Canvas Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <FileSignature className="w-4 h-4 text-emerald-400" />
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
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs font-medium">
                        ✍️ Signez ici avec votre doigt ou stylet
                      </div>
                    )}
                  </div>

                  {/* Legal Term Checkbox */}
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300 pt-1">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 bg-slate-800 border-slate-700 mt-0.5"
                    />
                    <span>
                      « Bon pour accord ». J'autorise l'atelier SAV.IO à exécuter les réparations désignées ci-dessus et j'accepte les conditions de garantie légale et contractuelle (6 mois pièces et main d'œuvre).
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
                    className="flex-1 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-sm shadow-xl flex items-center justify-center gap-2 transition-transform hover:scale-[1.01]"
                  >
                    <Check className="w-5 h-5" />
                    <span>Valider et Signer mon Devis</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Signature Success Screen */
              <div className="bg-slate-800 border-2 border-emerald-500 rounded-3xl p-8 shadow-2xl text-center space-y-5 animate-scaleUp">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 border-2 border-emerald-500 flex items-center justify-center mx-auto">
                  <CheckCircle className="w-10 h-10" />
                </div>

                <div className="space-y-1">
                  <span className="text-xs uppercase tracking-wider text-emerald-400 font-bold font-mono">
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
                    <strong className="text-emerald-400">{activeTicket.totalTTC.toFixed(2)} € TTC</strong>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleResetToHome}
                    className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md"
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
                      className="flex-1 text-sm p-3.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono focus:border-purple-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-6 py-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm shadow-md flex items-center gap-2 shrink-0"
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
                      <span className="font-mono text-[11px] text-purple-400 font-bold block">
                        {activeTicket.code}
                      </span>
                      <h3 className="text-base font-bold text-white">
                        {activeTicket.device.brand} {activeTicket.device.model}
                      </h3>
                    </div>
                    <span
                      className={`text-xs px-3 py-1 rounded-full font-bold uppercase tracking-wider ${
                        activeTicket.status === 'ready'
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                          : activeTicket.status === 'repaired'
                          ? 'bg-blue-500/20 text-blue-400 border border-blue-500/40'
                          : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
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
                              isDone ? 'bg-emerald-500' : 'bg-slate-800'
                            }`}
                          />
                          <span
                            className={`text-[10px] font-bold block truncate ${
                              isCurrent
                                ? 'text-emerald-400'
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
                    <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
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
        SAV.IO Tablette Comptoir · Système Certifié NF525 & RGPD · 2ème Affichage Client
      </footer>
    </div>
  );
};
