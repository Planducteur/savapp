/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { User } from '../types';
import { api } from '../services/api';
import {
  Menu,
  ChevronDown,
  Check,
  LogOut,
  RotateCcw,
  Database,
  Tablet,
  ExternalLink,
  Settings,
  Fingerprint,
  Building2,
  PanelLeft,
} from 'lucide-react';
import { DashboardTab } from './Sidebar';

interface HeaderProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  currentUser: User;
  onSwitchUser: (user: User) => void;
  onOpenWebAuthn: () => void;
  onLogout: () => void;
  onReopenInstaller: () => void;
  onOpenCustomerDisplay: () => void;
  onNavigateTab: (tab: DashboardTab) => void;
}

export const Header: React.FC<HeaderProps> = ({
  isMenuOpen,
  onToggleMenu,
  currentUser,
  onSwitchUser,
  onOpenWebAuthn,
  onLogout,
  onReopenInstaller,
  onOpenCustomerDisplay,
  onNavigateTab,
}) => {
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const shopInfo = api.getShopInfo();

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 h-16">
          {/* GAUCHE : Bouton Menu + Logo + Nom de l'entreprise */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0 min-w-0">
            {/* Bouton pour faire apparaître / disparaître le menu */}
            <button
              type="button"
              onClick={onToggleMenu}
              className={`p-2 rounded-xl border transition-all flex items-center gap-2 text-xs font-semibold shrink-0 ${
                isMenuOpen
                  ? 'bg-slate-100 text-slate-800 border-slate-300'
                  : 'bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 border-slate-200 shadow-2xs'
              }`}
              title={isMenuOpen ? 'Masquer le menu de navigation' : 'Afficher le menu de navigation'}
            >
              <Menu className="w-4 h-4 text-slate-700" />
              <span className="hidden sm:inline">
                {isMenuOpen ? 'Masquer Menu' : 'Menu'}
              </span>
            </button>

            {/* Logo SAV.IO / Atelier */}
            <button
              type="button"
              onClick={() => onNavigateTab('tickets')}
              className="flex items-center gap-2.5 hover:opacity-90 transition-opacity shrink-0"
              title="Retour à l'Atelier SAV"
            >
              {shopInfo.logoUrl ? (
                <img
                  src={shopInfo.logoUrl}
                  alt={shopInfo.name || 'Logo Atelier'}
                  className="w-8 h-8 rounded-xl object-contain bg-white border border-slate-200 shadow-2xs p-0.5"
                />
              ) : (
                <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
                  {shopInfo.name ? shopInfo.name.charAt(0).toUpperCase() : 'S'}
                </span>
              )}
              <span className="text-base font-extrabold tracking-tight text-slate-900 hidden xs:inline">
                {shopInfo.name ? shopInfo.name.split(' ')[0] : 'SAV.IO'}
              </span>
            </button>

            {/* Séparateur */}
            <div className="h-6 w-px bg-slate-200 hidden sm:block shrink-0" />

            {/* Nom de l'entreprise */}
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 hidden md:flex">
                <Building2 className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-slate-900 text-xs sm:text-sm leading-tight truncate max-w-[180px] sm:max-w-[260px] md:max-w-[360px]">
                  {shopInfo.name || 'SAV.IO Atelier'}
                </span>
                <span className="text-[10px] text-slate-500 font-medium truncate hidden sm:block">
                  {shopInfo.city ? `${shopInfo.city} • Atelier & Réparation` : 'Atelier Spécialisé'}
                </span>
              </div>
            </div>
          </div>

          {/* DROITE : Écran Client + Profil Utilisateur */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Bouton Écran Client */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onOpenCustomerDisplay}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 active:bg-blue-200 border border-blue-200 rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                title="Activer la Borne / 2ème Écran Client (Auto-enregistrement et Signature de Devis)"
              >
                <Tablet className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="font-bold">Écran Client</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  window.open(
                    window.location.pathname + '?mode=client',
                    'SAVIO_CUSTOMER_DISPLAY',
                    'width=1024,height=768'
                  )
                }
                className="hidden sm:flex items-center p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl border border-slate-200 transition-colors"
                title="Ouvrir l'écran client dans une nouvelle fenêtre / 2ème moniteur ou tablette"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Profil Utilisateur (Persona switcher & credentials) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowUserDropdown(!showUserDropdown)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors text-left shadow-2xs"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-[11px] shadow-xs shrink-0">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="hidden md:block text-xs">
                  <div className="font-semibold text-slate-900 leading-tight">
                    {currentUser.name.split(' ')[0]}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono capitalize">
                    {currentUser.role}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {showUserDropdown && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 text-xs">
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider block">
                      Utilisateur Actif
                    </span>
                    <div className="font-bold text-slate-900 mt-0.5">{currentUser.name}</div>
                    <div className="text-[11px] text-slate-500">{currentUser.email}</div>
                  </div>

                  <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/60">
                    <span className="text-[10px] text-slate-500 font-mono uppercase tracking-wider block">
                      Basculer de Profil (Personas)
                    </span>
                  </div>

                  {api.getUsers().map((u: User) => (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => {
                        onSwitchUser(u);
                        setShowUserDropdown(false);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center justify-between transition-colors"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{u.name}</div>
                        <div className="text-[11px] text-slate-500">{u.title}</div>
                      </div>
                      {currentUser.id === u.id && <Check className="w-4 h-4 text-emerald-600" />}
                    </button>
                  ))}

                  <div className="border-t border-slate-100 mt-1 pt-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserDropdown(false);
                        onNavigateTab('settings');
                      }}
                      className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-slate-500" />
                      <span>Paramètres & Profil Personnel</span>
                    </button>

                    {currentUser.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowUserDropdown(false);
                          onNavigateTab('database');
                        }}
                        className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                      >
                        <Database className="w-4 h-4 text-slate-500" />
                        <span>Gérer la Base de Données (SQL)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowUserDropdown(false);
                        onOpenWebAuthn();
                      }}
                      className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <Fingerprint className="w-4 h-4 text-slate-500" />
                      <span>Sécurité Passkeys / WebAuthn</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowUserDropdown(false);
                        onReopenInstaller();
                      }}
                      className="w-full text-left px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4 text-slate-500" />
                      <span>Assistant d'Installation PrestaShop</span>
                    </button>
                  </div>

                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowUserDropdown(false);
                        onLogout();
                      }}
                      className="w-full text-left px-3.5 py-2.5 text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 font-medium transition-colors"
                    >
                      <LogOut className="w-4 h-4 text-rose-500" />
                      <span>Déconnexion</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
