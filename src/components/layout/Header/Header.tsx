/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { SAVTicket, User } from '@/src/types';
import { api } from '@/src/services/api';
import {
  Menu,
  LogOut,
  Tablet,
} from 'lucide-react';
import { DashboardTab } from '../Sidebar';
import { OperationalAlertsButton } from '@/src/components/common/OperationalAlertsButton';
import { AnimatePresence, motion } from 'motion/react';
import { FORGE_EASE } from '@/src/components/ui';

interface HeaderProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  currentUser: User;
  onSwitchUser: (user: User) => void;
  onOpenWebAuthn: () => void;
  onLogout: () => void;
  onOpenCustomerDisplay: () => void;
  onNavigateTab: (tab: DashboardTab) => void;
  onOpenTicket?: (ticket: SAVTicket) => void;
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
  onOpenTicket,
}) => {
  const shopInfo = api.getShopInfo();
  const [isProfileMenuOpen, setIsProfileMenuOpen] = React.useState(false);

  // Close menu on click outside
  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('#user-profile-menu-container')) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 h-16">
          {/* GAUCHE : Bouton Menu + Logo + Nom de l'entreprise */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0 min-w-0">
            {/* Bouton pour faire apparaître / disparaître le menu */}
            <button
              type="button"
              onClick={onToggleMenu}
              aria-label={isMenuOpen ? 'Masquer le menu de navigation' : 'Afficher le menu de navigation'}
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
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-base shadow-xs shrink-0">
                  {shopInfo.name ? shopInfo.name.charAt(0).toUpperCase() : 'S'}
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight truncate max-w-[130px] xs:max-w-[190px] sm:max-w-[280px] md:max-w-[360px]">
                  {shopInfo.name || 'Atelier SAV'}
                </span>
                <span className="text-[11px] text-slate-500 font-medium truncate hidden xs:block">
                  {shopInfo.city ? `${shopInfo.city} • Atelier & Réparation` : 'Gestion Atelier & SAV'}
                </span>
              </div>
            </button>
          </div>

          {/* DROITE : Alertes + Écran Client + Profil Utilisateur */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <OperationalAlertsButton
              onNavigateTab={onNavigateTab}
              onOpenTicket={onOpenTicket}
            />

            {/* Bouton Écran Client */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onOpenCustomerDisplay}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 shadow-2xs"
                title="Activer la Borne / 2ème Écran Client (Auto-enregistrement et Signature de Devis)"
              >
                <Tablet className="w-4 h-4 text-slate-700 shrink-0" />
                <span className="font-bold hidden sm:inline">Écran Client</span>
              </button>
            </div>

            {/* Profil Utilisateur (Menu déroulant sécurisé) */}
            <div id="user-profile-menu-container" className="relative">
              <button
                type="button"
                onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors text-left shadow-2xs text-xs font-semibold text-slate-700"
                title="Mon Compte & Options"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-[11px] shadow-xs shrink-0">
                  {currentUser.name.slice(0, 2).toUpperCase()}
                </div>
                <span className="hidden md:inline">{currentUser.name.split(' ')[0]}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase font-bold tracking-wide hidden sm:inline">
                  {currentUser.role}
                </span>
              </button>

              <AnimatePresence>
              {isProfileMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: FORGE_EASE }}
                  className="absolute right-0 mt-2 w-64 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-[0_12px_32px_rgba(15,23,42,0.12)] py-2 z-50 origin-top-right"
                >
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{currentUser.email || currentUser.role}</p>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onNavigateTab('settings_profile');
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      Paramètres du profil
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenWebAuthn();
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      Sécurité Passkey / 2FA
                    </button>
                  </div>
                  <div className="border-t border-slate-100 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        if (window.confirm('Voulez-vous vraiment vous déconnecter ?')) {
                          onLogout();
                        }
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Déconnexion
                    </button>
                  </div>
                </motion.div>
              )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
