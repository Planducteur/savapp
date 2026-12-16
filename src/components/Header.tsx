/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { User } from '../types';
import { api } from '../services/api';
import {
  Menu,
  LogOut,
  Tablet,
  ExternalLink,
} from 'lucide-react';
import { DashboardTab } from './Sidebar';

interface HeaderProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  currentUser: User;
  onSwitchUser: (user: User) => void;
  onOpenWebAuthn: () => void;
  onLogout: () => void;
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
  onOpenCustomerDisplay,
  onNavigateTab,
}) => {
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
              className={`p-2 rounded-xl border transition-all flex items-center justify-center text-xs font-semibold shrink-0 ${
                isMenuOpen
                  ? 'bg-slate-100 text-slate-800 border-slate-300'
                  : 'bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 border-slate-200 shadow-2xs'
              }`}
              title={isMenuOpen ? 'Masquer le menu de navigation' : 'Afficher le menu de navigation'}
            >
              <Menu className="w-4 h-4 text-slate-700" />
            </button>

            {/* Logo & Nom de l'Atelier */}
            <button
              type="button"
              onClick={() => onNavigateTab('tickets')}
              className="flex items-center gap-3 hover:opacity-90 transition-opacity shrink-0 text-left"
              title="Retour à l'Atelier SAV"
            >
              {shopInfo.logoUrl ? (
                <img
                  src={shopInfo.logoUrl}
                  alt={shopInfo.name || 'Logo Atelier'}
                  className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 shadow-2xs p-0.5 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
                  {shopInfo.name ? shopInfo.name.charAt(0).toUpperCase() : 'S'}
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight truncate max-w-[200px] sm:max-w-[280px] md:max-w-[360px]">
                  {shopInfo.name || 'Atelier SAV'}
                </span>
                <span className="text-[11px] text-slate-500 font-medium truncate hidden xs:block">
                  {shopInfo.city ? `${shopInfo.city} • Atelier & Réparation` : 'Gestion Atelier & SAV'}
                </span>
              </div>
            </button>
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
                    'width=1024,height=768,noopener,noreferrer'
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
                onClick={onLogout}
                className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors text-left shadow-2xs text-xs font-semibold text-slate-700"
                title="Déconnexion"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-[11px] shadow-xs shrink-0">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="hidden md:inline">{currentUser.name.split(' ')[0]}</span>
                <LogOut className="w-4 h-4 text-slate-400 ml-1 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
