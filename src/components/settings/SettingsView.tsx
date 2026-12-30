/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { User, ShopInfo, ShopPaymentMethod, PaymentMethodFamily } from '@/src/types';
import { api, DEFAULT_PAYMENT_METHODS } from '@/src/services/api';
import { httpClient } from '@/src/services/httpClient';
import { systemService } from '@/src/services/systemService';
import { CompanySearchBox } from '@/src/components/clients/CompanySearchBox';
import { EMAIL_PROVIDER_PRESETS, EmailTransportMode } from '@/src/utils/emailPresets';
import {
  registerPasskeyForUser,
  removePasskeyForCurrentUser,
} from '@/src/utils/passkey';
import {
  getPasswordRules,
  validateStrongPassword,
} from '@/src/utils/passwordPolicy';
import {
  ForgeUnderlineTabs,
  ForgeAnimatedOtp,
  emitForgeNotify,
} from '@/src/components/ui';
import { PageHeader } from '@/src/components/common/PageHeader';
import { useI18n, SUPPORTED_LANGUAGES } from '@/src/i18n';
import {
  AppTheme,
  applyTheme,
  getSavedTheme,
  subscribeThemeChange,
} from '@/src/utils/theme';
import {
  Building2,
  Users,
  UserCheck,
  Shield,
  Wrench,
  KeyRound,
  Mail,
  Phone,
  MapPin,
  FileText,
  Percent,
  Euro,
  Save,
  Check,
  Plus,
  Trash2,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  AlertTriangle,
  Clock,
  Globe,
  Fingerprint,
  RotateCcw,
  CreditCard,
  Banknote,
  FileCheck,
  ArrowLeftRight,
  CalendarClock,
  GripVertical,
  Image as ImageIcon,
  Upload,
  Sparkles,
  Wallet,
  Truck,
  Send,
  Loader2,
  CheckCircle2,
  Lightbulb,
  Sun,
  Moon,
  Monitor,
  Palette,
} from 'lucide-react';

interface SettingsViewProps {
  currentUser: User;
  onUserDataUpdated: () => void;
  section?: 'system' | 'users' | 'profile';
}

const PRESET_LOGOS = [
  {
    id: 'circuit',
    label: 'Circuit Électronique',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%232563eb"/><path d="M30 50h40M50 30v40M35 35l30 30M35 65l30-30" stroke="%2393c5fd" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="50" r="14" fill="%231d4ed8" stroke="%23ffffff" stroke-width="3"/><circle cx="50" cy="50" r="5" fill="%2360a5fa"/></svg>',
  },
  {
    id: 'tools',
    label: 'Clé & Tournevis Pro',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%23059669"/><path d="M28 72l32-32m-6-6l8-8a6 6 0 018 8l-8 8m-34 24l-4 4 6 6 4-4" stroke="%23ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="68" cy="32" r="3" fill="%2334d399"/></svg>',
  },
  {
    id: 'smartphone',
    label: 'Smartphone & Tech',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%234f46e5"/><rect x="32" y="22" width="36" height="56" rx="8" fill="none" stroke="%23ffffff" stroke-width="4"/><circle cx="50" cy="70" r="3" fill="%23a5b4fc"/><path d="M44 28h12" stroke="%23a5b4fc" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'shield',
    label: 'Garantie & SAV Shield',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%237c3aed"/><path d="M50 22L28 32v22c0 16 11 26 22 30 11-4 22-14 22-30V32L50 22z" fill="%236d28d9" stroke="%23ffffff" stroke-width="4"/><path d="M40 52l7 7 15-15" fill="none" stroke="%23c4b5fd" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  {
    id: 'lightning',
    label: 'Express Repair Flash',
    svg: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%23d97706"/><path d="M54 20L32 52h18l-6 28 24-34H50l4-26z" fill="%23fef3c7" stroke="%23ffffff" stroke-width="3" stroke-linejoin="round"/></svg>',
  },
];

const getSettingsFamilyBadge = (family: PaymentMethodFamily) => {
  switch (family) {
    case 'card':
      return 'bg-slate-100 text-slate-900 border-slate-200';
    case 'cash':
      return 'bg-slate-100 text-slate-900 border-slate-200';
    case 'cheque':
      return 'bg-slate-100 text-slate-900 border-slate-200';
    case 'transfer':
      return 'bg-slate-100 text-slate-900 border-slate-200';
    case 'finance':
      return 'bg-slate-100 text-slate-900 border-slate-200';
    case 'other':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

const getSettingsFamilyIcon = (family: PaymentMethodFamily) => {
  switch (family) {
    case 'card':
      return <CreditCard className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'cash':
      return <Banknote className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'cheque':
      return <FileCheck className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'transfer':
      return <ArrowLeftRight className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'finance':
      return <CalendarClock className="w-4 h-4 text-slate-700 shrink-0" />;
    case 'other':
    default:
      return <Wallet className="w-4 h-4 text-slate-600 shrink-0" />;
  }
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  onUserDataUpdated,
  section = 'system',
}) => {
  const isAdmin = currentUser.role === 'admin';
  const isTechnician = currentUser.role === 'technician';
  const effectiveSection: 'system' | 'users' = !isAdmin || section === 'profile' ? 'users' : section;

  // Navigation tab within Settings
  const [activeTab, setActiveTab] = useState<'profile' | 'company' | 'appearance' | 'email' | 'users' | 'payments'>(() => {
    if (section === 'profile') return 'profile';
    if (effectiveSection === 'system') return 'company';
    return isAdmin ? 'users' : 'profile';
  });

  useEffect(() => {
    if (section === 'profile') {
      setActiveTab('profile');
    } else if (effectiveSection === 'system') {
      setActiveTab('company');
    } else {
      setActiveTab(isAdmin ? 'users' : 'profile');
    }
  }, [section, effectiveSection, isAdmin]);

  // 1. Profile / Credentials State (for current logged in user)
  const [profileForm, setProfileForm] = useState(() => {
    const parts = String(currentUser.name || '').trim().split(/\s+/).filter(Boolean);
    return {
      firstName: currentUser.firstName ?? (parts[0] || ''),
      lastName: currentUser.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : ''),
      email: currentUser.email || '',
      title: currentUser.title || '',
      phone: currentUser.phone || '',
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
      hasPasskey: currentUser.hasPasskey,
      has2FA: currentUser.has2FA,
    };
  });
  const [showPasswordFields, setShowPasswordFields] = useState(false);
  const [showPassRaw, setShowPassRaw] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState<string | null>(null);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);

  // Real TOTP 2FA State
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpauthUri: string; qrDataUrl: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpBackupCodes, setTotpBackupCodes] = useState<string[] | null>(null);
  const [showDisable2FA, setShowDisable2FA] = useState(false);
  const [totpDisableCode, setTotpDisableCode] = useState('');
  const [totpDisablePassword, setTotpDisablePassword] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);

  // Direct WebAuthn Passkey State (no popup modal)
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyFeedback, setPasskeyFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleDirectRegisterPasskey = async () => {
    setPasskeyBusy(true);
    setPasskeyFeedback(null);
    const res = await registerPasskeyForUser(currentUser);
    if (res.success) {
      setProfileForm((prev) => ({ ...prev, hasPasskey: true }));
      onUserDataUpdated();
    }
    setPasskeyFeedback({ type: res.success ? 'success' : 'error', message: res.message });
    setPasskeyBusy(false);
  };

  const handleDirectRemovePasskey = async () => {
    setPasskeyBusy(true);
    setPasskeyFeedback(null);
    const res = await removePasskeyForCurrentUser(currentUser.id);
    if (res.success) {
      setProfileForm((prev) => ({ ...prev, hasPasskey: false }));
      onUserDataUpdated();
    }
    setPasskeyFeedback({ type: res.success ? 'success' : 'error', message: res.message });
    setPasskeyBusy(false);
  };

  useEffect(() => {
    const parts = String(currentUser.name || '').trim().split(/\s+/).filter(Boolean);
    setProfileForm((prev) => ({
      ...prev,
      firstName: currentUser.firstName ?? (parts[0] || ''),
      lastName: currentUser.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : ''),
      email: currentUser.email || '',
      title: currentUser.title || '',
      phone: currentUser.phone || '',
      hasPasskey: currentUser.hasPasskey,
      has2FA: currentUser.has2FA,
    }));
  }, [currentUser]);

  // 2. Company / Enterprise State (Admin only)
  const { language: currentAppLang, setLanguage: setAppLanguage } = useI18n();
  const [currentTheme, setCurrentTheme] = useState<AppTheme>(() => getSavedTheme());
  const [shopForm, setShopForm] = useState<ShopInfo>(() => api.getShopInfo());
  const [shopSuccessMsg, setShopSuccessMsg] = useState<string | null>(null);
  const [shopErrorMsg, setShopErrorMsg] = useState<string | null>(null);
  const [showCompanyConfirmModal, setShowCompanyConfirmModal] = useState(false);

  useEffect(() => {
    return subscribeThemeChange((nextTheme) => {
      setCurrentTheme(nextTheme);
    });
  }, []);

  // 2a. Email / SMTP Settings State (Admin only)
  const [selectedEmailPreset, setSelectedEmailPreset] = useState<string>('brevo');
  const [smtpForm, setSmtpForm] = useState({
    mode: 'brevo' as EmailTransportMode,
    host: '',
    port: '587',
    secure: false,
    user: '',
    pass: '',
    apiKey: '',
    fromEmail: shopForm.email || '',
    fromName: shopForm.name || 'Mon Atelier SAV',
    testTo: shopForm.email || '',
  });
  const [smtpStatusInfo, setSmtpStatusInfo] = useState<{
    configured: boolean;
    mode: EmailTransportMode;
    hasPassword: boolean;
    hasApiKey: boolean;
    sendmailAvailable: boolean;
    source: string;
  }>({
    configured: false,
    mode: 'smtp',
    hasPassword: false,
    hasApiKey: false,
    sendmailAvailable: false,
    source: 'none',
  });
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    httpClient
      .json<any>('/api/v1/email/status')
      .then((res) => {
        const mode: EmailTransportMode = res?.mode || 'smtp';
        setSmtpStatusInfo({
          configured: Boolean(res?.configured),
          mode,
          hasPassword: Boolean(res?.hasPassword),
          hasApiKey: Boolean(res?.hasApiKey),
          sendmailAvailable: Boolean(res?.sendmailAvailable),
          source: res?.source || 'none',
        });
        const hostStr = String(res?.host || '');
        const matchedPreset =
          mode === 'brevo'
            ? 'brevo'
            : mode === 'resend'
            ? 'resend'
            : mode === 'sendmail'
            ? 'sendmail'
            : hostStr.includes('hostinger')
            ? 'hostinger'
            : hostStr.includes('ovh')
            ? 'ovh'
            : hostStr.includes('outlook')
            ? 'outlook'
            : hostStr.includes('yahoo')
            ? 'yahoo'
            : hostStr.includes('gmail')
            ? 'gmail'
            : res?.configured
            ? 'custom'
            : res?.sendmailAvailable
            ? 'sendmail'
            : 'brevo';
        setSelectedEmailPreset(matchedPreset);
        setSmtpForm((prev) => ({
          ...prev,
          mode: res?.configured ? mode : res?.sendmailAvailable ? 'sendmail' : 'brevo',
          host: res?.host || prev.host,
          port: String(res?.port || 587),
          secure: Boolean(res?.secure),
          user: res?.user || prev.user,
          fromEmail: res?.fromEmail || prev.fromEmail,
          fromName: res?.fromName || prev.fromName,
        }));
      })
      .catch(() => {
        // ignore if offline
      });
  }, [isAdmin]);

  // 2b. Payment Methods State (Admin only)
  const [paymentMethods, setPaymentMethods] = useState<ShopPaymentMethod[]>(() => api.getPaymentMethods());
  const [newPaymentLabel, setNewPaymentLabel] = useState('');
  const [newPaymentFamily, setNewPaymentFamily] = useState<PaymentMethodFamily>('transfer');
  const [paymentToast, setPaymentToast] = useState<string | null>(null);
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState<string | null>(null);

  // 3. User Management State (Admin only)
  const [usersList, setUsersList] = useState<User[]>(() => api.getUsers());
  const [showNewUserModal, setShowNewUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userSuccessMsg, setUserSuccessMsg] = useState<string | null>(null);
  const [userErrorMsg, setUserErrorMsg] = useState<string | null>(null);
  const [adminResetLinkInfo, setAdminResetLinkInfo] = useState<{ email: string; url: string; expiresAt: string } | null>(null);
  const [userActionBusyId, setUserActionBusyId] = useState<string | null>(null);

  // New user form state
  const [newUserForm, setNewUserForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    role: 'technician' as User['role'],
    title: 'Technicien Réparation',
    phone: '',
    password: '',
    has2FA: false,
    hasPasskey: false,
  });

  // --- Handlers: Profile & Credentials Update ---
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSuccessMsg(null);
    setProfileErrorMsg(null);

    if (!profileForm.firstName.trim() || !profileForm.lastName.trim() || !profileForm.email.trim()) {
      setProfileErrorMsg("Le prénom, le nom et l'adresse email sont obligatoires.");
      return;
    }

    if (showPasswordFields && profileForm.newPassword) {
      if (!profileForm.currentPassword) {
        setProfileErrorMsg('Veuillez saisir votre mot de passe actuel pour confirmer le changement.');
        return;
      }
      const pwdCheck = validateStrongPassword(profileForm.newPassword);
      if (!pwdCheck.valid) {
        setProfileErrorMsg(pwdCheck.message || 'Mot de passe trop faible.');
        return;
      }
      if (profileForm.newPassword !== profileForm.confirmNewPassword) {
        setProfileErrorMsg('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    setProfileSaving(true);
    try {
      const fn = profileForm.firstName.trim();
      const ln = profileForm.lastName.trim();
      await api.updateMyProfileAsync({
        firstName: fn,
        lastName: ln,
        name: `${fn} ${ln}`.trim(),
        title: profileForm.title.trim(),
        phone: profileForm.phone.trim(),
        currentPassword: showPasswordFields && profileForm.newPassword ? profileForm.currentPassword : undefined,
        password: showPasswordFields && profileForm.newPassword ? profileForm.newPassword : undefined,
      });
      setProfileSuccessMsg('Vos informations personnelles et identifiants ont été enregistrés sur le serveur.');
      emitForgeNotify({
        type: 'success',
        title: 'Profil mis à jour',
        description: 'Vos informations ont été enregistrées sur le serveur.',
      });
      setShowPasswordFields(false);
      setProfileForm((prev) => ({
        ...prev,
        currentPassword: '',
        newPassword: '',
        confirmNewPassword: '',
      }));
      onUserDataUpdated();
    } catch (err: any) {
      setProfileErrorMsg(err?.message || 'Erreur lors de la mise à jour du profil.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleStart2FASetup = async () => {
    setProfileErrorMsg(null);
    setProfileSuccessMsg(null);
    setTotpBusy(true);
    try {
      const res = await systemService.setup2FA();
      setTotpSetupData({ secret: res.secret, otpauthUri: res.otpauthUri, qrDataUrl: res.qrDataUrl });
      setTotpVerifyCode('');
      setTotpBackupCodes(null);
    } catch (err: any) {
      setProfileErrorMsg(err?.message || "Impossible d'initialiser la 2FA TOTP.");
    } finally {
      setTotpBusy(false);
    }
  };

  const handleConfirm2FAVerify = async () => {
    if (!totpVerifyCode.trim()) return;
    setProfileErrorMsg(null);
    setTotpBusy(true);
    try {
      const res = await systemService.verify2FA(totpVerifyCode.trim());
      setTotpSetupData(null);
      setTotpVerifyCode('');
      setTotpBackupCodes(res.backupCodes || []);
      setProfileForm((prev) => ({ ...prev, has2FA: true }));
      api.updateUser(currentUser.id, { has2FA: true });
      setProfileSuccessMsg(res.message || 'Double authentification 2FA activée.');
      onUserDataUpdated();
    } catch (err: any) {
      setProfileErrorMsg(err?.message || 'Code à 6 chiffres invalide.');
    } finally {
      setTotpBusy(false);
    }
  };

  const handleConfirmDisable2FA = async () => {
    setProfileErrorMsg(null);
    setTotpBusy(true);
    try {
      const res = await systemService.disable2FA({
        code: totpDisableCode.trim() || undefined,
        password: totpDisablePassword || undefined,
      });
      setShowDisable2FA(false);
      setTotpDisableCode('');
      setTotpDisablePassword('');
      setTotpBackupCodes(null);
      setProfileForm((prev) => ({ ...prev, has2FA: false }));
      api.updateUser(currentUser.id, { has2FA: false });
      setProfileSuccessMsg(res.message || 'Double authentification désactivée.');
      onUserDataUpdated();
    } catch (err: any) {
      setProfileErrorMsg(err?.message || 'Impossible de désactiver la 2FA.');
    } finally {
      setTotpBusy(false);
    }
  };

  // --- Handlers: Company / Enterprise Info Update ---
  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    setShopSuccessMsg(null);
    setShopErrorMsg(null);

    if (!shopForm.name.trim() || !shopForm.siret.trim()) {
      setShopErrorMsg('Le nom de l\'entreprise et le SIRET sont obligatoires pour la conformité légale.');
      return;
    }

    setShowCompanyConfirmModal(true);
  };

  const handleConfirmSaveCompany = () => {
    setShowCompanyConfirmModal(false);
    setShopSuccessMsg(null);
    setShopErrorMsg(null);
    try {
      api.updateShopInfo(shopForm);
      setShopSuccessMsg('Les informations de l\'entreprise ont été enregistrées avec succès !');
      onUserDataUpdated();
    } catch (err: any) {
      setShopErrorMsg(err.message || 'Erreur lors de la mise à jour des informations de l\'entreprise.');
    }
  };

  const handleSelectEmailPreset = (presetId: string) => {
    setSelectedEmailPreset(presetId);
    setSmtpMsg(null);
    const preset = EMAIL_PROVIDER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSmtpForm((prev) => ({
      ...prev,
      mode: preset.mode,
      host: preset.host !== undefined ? preset.host : prev.host,
      port: preset.port !== undefined ? preset.port : prev.port,
      secure: preset.secure !== undefined ? preset.secure : prev.secure,
    }));
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpMsg(null);
    setSmtpSaving(true);
    try {
      const portNum = parseInt(smtpForm.port, 10) || 587;
      const normalizedSecure = portNum === 465 ? true : portNum === 587 ? false : smtpForm.secure;
      const res = await httpClient.json<any>('/api/v1/email/config', {
        method: 'POST',
        body: JSON.stringify({
          mode: smtpForm.mode,
          host: smtpForm.host.trim(),
          port: portNum,
          secure: normalizedSecure,
          user: smtpForm.user.trim(),
          pass: smtpForm.pass,
          apiKey: smtpForm.apiKey.trim(),
          fromEmail: smtpForm.fromEmail.trim() || smtpForm.user.trim(),
          fromName: smtpForm.fromName.trim() || shopForm.name || 'Mon Atelier SAV',
          verify: true,
        }),
      });
      setSmtpStatusInfo({
        configured: Boolean(res?.configured),
        mode: res?.mode || smtpForm.mode,
        hasPassword: Boolean(res?.hasPassword),
        hasApiKey: Boolean(res?.hasApiKey),
        sendmailAvailable: Boolean(res?.sendmailAvailable),
        source: res?.source || 'runtime',
      });
      setSmtpForm((prev) => ({ ...prev, pass: '', apiKey: '' }));
      setSmtpMsg({ type: 'success', text: res?.message || 'Messagerie enregistrée et vérifiée.' });
    } catch (err: any) {
      setSmtpMsg({ type: 'error', text: err?.message || 'Erreur lors de la configuration messagerie.' });
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleTestSmtp = async () => {
    setSmtpMsg(null);
    setSmtpTesting(true);
    try {
      const res = await httpClient.json<any>('/api/v1/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: smtpForm.testTo.trim() }),
      });
      setSmtpMsg({ type: 'success', text: res?.message || 'Test SMTP réussi.' });
    } catch (err: any) {
      setSmtpMsg({ type: 'error', text: err?.message || 'Échec du test SMTP.' });
    } finally {
      setSmtpTesting(false);
    }
  };

  // --- Handlers: Payment Methods & Logo ---
  const handleAddPaymentMethod = () => {
    if (!newPaymentLabel.trim()) return;
    const label = newPaymentLabel.trim();
    const familyBadgeMap: Record<PaymentMethodFamily, string> = {
      card: 'Carte',
      cash: 'Espèces',
      cheque: 'Chèque',
      transfer: 'Virement',
      finance: 'Financé',
      other: 'Autre',
    };
    const newMethod: ShopPaymentMethod = {
      id: `pm_${Date.now()}`,
      label,
      family: newPaymentFamily,
      enabled: true,
      isDefault: false,
      badge: familyBadgeMap[newPaymentFamily],
    };
    const updated = [...paymentMethods, newMethod];
    setPaymentMethods(updated);
    api.updatePaymentMethods(updated);
    setNewPaymentLabel('');
    setPaymentToast(`Moyen « ${label} » ajouté.`);
    setTimeout(() => setPaymentToast(null), 3500);
  };

  const handleTogglePaymentMethod = (id: string) => {
    const updated = paymentMethods.map((pm) =>
      pm.id === id ? { ...pm, enabled: !pm.enabled } : pm
    );
    setPaymentMethods(updated);
    api.updatePaymentMethods(updated);
  };

  const handleSetDefaultPaymentMethod = (id: string) => {
    const updated = paymentMethods.map((pm) => ({
      ...pm,
      isDefault: pm.id === id,
    }));
    setPaymentMethods(updated);
    api.updatePaymentMethods(updated);
  };

  const handleDeletePaymentMethod = (id: string) => {
    const updated = paymentMethods.filter((pm) => pm.id !== id);
    setPaymentMethods(updated);
    api.updatePaymentMethods(updated);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setShopErrorMsg('Le logo ne doit pas dépasser 2 Mo.');
      return;
    }
    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const textReader = new FileReader();
      textReader.onload = (ev) => {
        const svgText = String(ev.target?.result || '');
        if (/<script|<foreignObject|<iframe|<object|<embed|\bon[a-z]+\s*=|javascript:|vbscript:|data:text\/html/i.test(svgText)) {
          setShopErrorMsg('Fichier SVG refusé : contenu actif ou script détecté.');
          return;
        }
        const b64 = btoa(unescape(encodeURIComponent(svgText)));
        setShopForm((prev) => ({ ...prev, logoUrl: `data:image/svg+xml;base64,${b64}` }));
      };
      textReader.readAsText(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setShopForm((prev) => ({ ...prev, logoUrl: event.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  // --- Handlers: Add User (Admin) ---
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserSuccessMsg(null);
    setUserErrorMsg(null);

    if (!newUserForm.firstName.trim() || !newUserForm.lastName.trim() || !newUserForm.email.trim()) {
      setUserErrorMsg("Veuillez renseigner le prénom, le nom et l'adresse email du collaborateur.");
      return;
    }
    const newUserPwdCheck = validateStrongPassword(newUserForm.password);
    if (!newUserPwdCheck.valid) {
      setUserErrorMsg(newUserPwdCheck.message || 'Mot de passe initial trop faible.');
      return;
    }

    const exists = usersList.some((u) => u.email.toLowerCase() === newUserForm.email.trim().toLowerCase());
    if (exists) {
      setUserErrorMsg('Un utilisateur existe déjà avec cette adresse email.');
      return;
    }

    try {
      const fn = newUserForm.firstName.trim();
      const ln = newUserForm.lastName.trim();
      const created = await api.createUserAsync({
        firstName: fn,
        lastName: ln,
        name: `${fn} ${ln}`.trim(),
        email: newUserForm.email.trim().toLowerCase(),
        role: newUserForm.role,
        title: newUserForm.title.trim(),
        phone: newUserForm.phone.trim(),
        password: newUserForm.password,
      });

      setUsersList(api.getUsers());
      setShowNewUserModal(false);
      setNewUserForm({
        firstName: '',
        lastName: '',
        email: '',
        role: 'technician',
        title: 'Technicien Réparation',
        phone: '',
        password: '',
        has2FA: false,
        hasPasskey: false,
      });
      setUserSuccessMsg(`Utilisateur "${created.name}" créé avec succès (${created.role.toUpperCase()}).`);
      onUserDataUpdated();
    } catch (err: any) {
      setUserErrorMsg(err?.message || "Erreur lors de la création de l'utilisateur.");
    }
  };

  // --- Handlers: Update existing user from list (Admin) ---
  const handleUpdateUserInList = (userToSave: User) => {
    try {
      const fn = (userToSave.firstName || '').trim();
      const ln = (userToSave.lastName || '').trim();
      const normalized: User = {
        ...userToSave,
        firstName: fn,
        lastName: ln,
        name: [fn, ln].filter(Boolean).join(' ') || userToSave.name,
      };
      api.updateUser(normalized.id, normalized);
      setUsersList(api.getUsers());
      setEditingUser(null);
      setUserSuccessMsg(`Compte utilisateur ${normalized.name} mis à jour avec succès.`);
      onUserDataUpdated();
    } catch (err: any) {
      setUserErrorMsg(err.message || 'Erreur lors de la modification du compte.');
    }
  };

  // --- Handlers: Delete user (Admin) ---
  const handleDeleteUser = async (userId: string, userName: string) => {
    if (!window.confirm(`Confirmez-vous la suppression du compte de ${userName} ?`)) {
      return;
    }
    try {
      await api.deleteUserAsync(userId);
      setUsersList(api.getUsers());
      setUserSuccessMsg(`Le compte utilisateur ${userName} a été supprimé.`);
      onUserDataUpdated();
    } catch (err: any) {
      setUserErrorMsg(err?.message || 'Impossible de supprimer cet utilisateur.');
    }
  };

  const handleUnlockUser = async (user: User) => {
    setUserActionBusyId(user.id);
    setUserErrorMsg(null);
    setUserSuccessMsg(null);
    try {
      const res = await systemService.unlockAccount(user.id);
      await api.pullFromDatabase({ mergePending: false });
      setUsersList(api.getUsers());
      setUserSuccessMsg(res.message || `Compte de ${user.name} déverrouillé.`);
      onUserDataUpdated();
    } catch (err: any) {
      setUserErrorMsg(err?.message || 'Impossible de déverrouiller ce compte.');
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleCreateAdminResetLink = async (user: User) => {
    setUserActionBusyId(user.id);
    setUserErrorMsg(null);
    setUserSuccessMsg(null);
    try {
      const res = await systemService.adminCreateResetLink(user.id);
      setAdminResetLinkInfo({ email: user.email, url: res.resetUrl, expiresAt: res.expiresAt });
    } catch (err: any) {
      setUserErrorMsg(err?.message || 'Impossible de générer le lien de réinitialisation.');
    } finally {
      setUserActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6 w-full">
      {/* Top Header */}
      <PageHeader
        tab={effectiveSection === 'system' ? 'settings_system' : 'settings_users'}
        meta={
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border max-w-full break-words bg-slate-100 text-slate-900 border-slate-200">
            Session : {currentUser.role === 'admin' ? 'Administrateur' : currentUser.role === 'technician' ? 'Technicien' : 'Réceptionniste'} ({currentUser.name})
          </span>
        }
        actions={
          isAdmin && effectiveSection === 'users' ? (
            <button
              type="button"
              onClick={() => setShowNewUserModal(true)}
              className="btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter un Utilisateur</span>
            </button>
          ) : undefined
        }
      />

      {/* Navigation Tabs */}
      {effectiveSection === 'system' && isAdmin && (
        <ForgeUnderlineTabs
          layoutId="settings-system-tabs"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              value: 'company',
              label: 'Informations Entreprise & Logo',
              icon: <Building2 className="w-4 h-4" />,
            },
            {
              value: 'payments',
              label: `Moyens de Paiement (${paymentMethods.filter((m) => m.enabled).length})`,
              icon: <CreditCard className="w-4 h-4" />,
            },
            {
              value: 'email',
              label: 'Messagerie E-mail',
              icon: <Mail className="w-4 h-4" />,
            },
            {
              value: 'appearance',
              label: 'Langue & Thème',
              icon: <Palette className="w-4 h-4" />,
            },
          ]}
        />
      )}

      {effectiveSection === 'users' && (
        <ForgeUnderlineTabs
          layoutId="settings-users-tabs"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            ...(isAdmin
              ? [
                  {
                    value: 'users' as const,
                    label: `Gestion des Utilisateurs (${usersList.length})`,
                    icon: <Users className="w-4 h-4" />,
                  },
                ]
              : []),
            {
              value: 'profile' as const,
              label: isTechnician
                ? 'Mes Infos Personnelles & Connexion (Technicien)'
                : 'Mon Profil & Identifiants',
              icon: <UserCheck className="w-4 h-4" />,
            },
          ]}
        />
      )}

      {/* =========================================================================
          TAB 1: INFORMATIONS DE L'ENTREPRISE (ADMIN ONLY)
      ========================================================================= */}
      {activeTab === 'company' && isAdmin && (
        <form onSubmit={handleSaveCompany} className="space-y-6 w-full">
          {/* Notifications */}
          {shopSuccessMsg && (
            <div className="p-4 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Check className="w-4 h-4 text-slate-700" />
                <span>{shopSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setShopSuccessMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          {shopErrorMsg && (
            <div className="p-4 rounded-xl border bg-rose-50 border-rose-200 text-rose-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>{shopErrorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setShopErrorMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3 min-w-0">
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-700 shrink-0" />
                  <span className="break-words">Coordonnées de l'atelier</span>
                </h3>
              </div>
            </div>

            {/* Logo de l'Atelier / Enseigne */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-50/70 via-white to-sky-50/30 border border-dashed border-slate-300/90 hover:border-sky-300/80 transition-colors flex flex-col sm:flex-row sm:items-center gap-5">
              <input
                id="shop-logo-upload"
                type="file"
                accept="image/png, image/jpeg, image/svg+xml, image/webp"
                onChange={handleLogoUpload}
                className="sr-only"
              />

              <label
                htmlFor="shop-logo-upload"
                title={shopForm.logoUrl ? 'Cliquer pour changer le logo' : 'Cliquer pour téléverser un logo'}
                className="group w-24 h-24 rounded-2xl bg-white border border-slate-200/90 hover:border-sky-300/80 flex items-center justify-center p-2.5 relative overflow-hidden shrink-0 shadow-xs cursor-pointer transition-all self-start sm:self-center"
              >
                {shopForm.logoUrl ? (
                  <>
                    <img
                      src={shopForm.logoUrl}
                      alt="Logo Enseigne"
                      className="max-w-full max-h-full object-contain transition-transform duration-200 group-hover:scale-105"
                    />
                    <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
                      <Upload className="w-5 h-5 text-white drop-shadow-xs" />
                    </span>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 group-hover:text-sky-600 transition-colors text-center gap-1">
                    <div className="w-9 h-9 rounded-xl bg-slate-100/80 group-hover:bg-sky-50/80 flex items-center justify-center transition-colors">
                      <ImageIcon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-medium">Aucun logo</span>
                  </div>
                )}
              </label>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-slate-900">Logo de l'enseigne</h4>
                  {shopForm.logoUrl && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50/60 text-emerald-700 border border-emerald-200/60">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Configuré</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Affiché sur vos devis, factures, tickets thermiques et l'écran client.
                </p>
                <p className="text-[11px] text-slate-400">
                  PNG, JPG, SVG ou WebP · Max 2 Mo · Format carré ou horizontal conseillé
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label
                  htmlFor="shop-logo-upload"
                  className="px-3.5 py-2 bg-sky-50/60 hover:bg-sky-100/70 text-sky-900 rounded-xl text-xs font-semibold border border-sky-200/70 cursor-pointer inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-700" />
                  <span>{shopForm.logoUrl ? 'Changer le logo' : 'Téléverser une image'}</span>
                </label>

                {shopForm.logoUrl && (
                  <button
                    type="button"
                    onClick={() => setShopForm((prev) => ({ ...prev, logoUrl: '' }))}
                    className="px-3 py-2 bg-rose-50/50 hover:bg-rose-100/60 text-rose-700 rounded-xl text-xs font-semibold border border-rose-200/60 shadow-2xs transition-colors inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    <span>Supprimer</span>
                  </button>
                )}
              </div>
            </div>

            <CompanySearchBox
              variant="light"
              label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
              placeholder="Nom de votre atelier ou n° SIRET..."
              onSelect={(company) => {
                setShopForm((prev) => ({
                  ...prev,
                  name: company.commercialName || company.name || prev.name,
                  legalForm: company.legalForm || prev.legalForm,
                  siret: company.siret || prev.siret,
                  tvaIntracom: company.tvaIntracom || prev.tvaIntracom,
                  address: company.address || prev.address,
                  postalCode: company.postalCode || prev.postalCode,
                  city: company.city || prev.city,
                }));
              }}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Raison sociale */}
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom commercial / Raison sociale *
                </label>
                <input
                  type="text"
                  required
                  value={shopForm.name}
                  onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })}
                  placeholder="ex: sav.app Atelier Électronique & Réparation"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Forme Juridique */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Forme juridique & Capital
                </label>
                <input
                  type="text"
                  value={shopForm.legalForm || ''}
                  onChange={(e) => setShopForm({ ...shopForm, legalForm: e.target.value })}
                  placeholder="ex: SAS au capital de 10 000 €"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Email de contact atelier *</span>
                </label>
                <input
                  type="email"
                  required
                  value={shopForm.email}
                  onChange={(e) => setShopForm({ ...shopForm, email: e.target.value })}
                  placeholder="contact@votre-atelier.fr"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Téléphone */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>Téléphone standard *</span>
                </label>
                <input
                  type="text"
                  required
                  value={shopForm.phone}
                  onChange={(e) => setShopForm({ ...shopForm, phone: e.target.value })}
                  placeholder="01 42 68 00 12"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Site Web */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Site web officiel</span>
                </label>
                <input
                  type="text"
                  value={shopForm.website || ''}
                  onChange={(e) => setShopForm({ ...shopForm, website: e.target.value })}
                  placeholder="https://votre-atelier.fr"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Adresse */}
              <div className="lg:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>Adresse postale du magasin / atelier *</span>
                </label>
                <input
                  type="text"
                  required
                  value={shopForm.address}
                  onChange={(e) => setShopForm({ ...shopForm, address: e.target.value })}
                  placeholder="Adresse de l'atelier"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Ville & CP */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Code Postal *
                  </label>
                  <input
                    type="text"
                    required
                    value={shopForm.postalCode}
                    onChange={(e) => setShopForm({ ...shopForm, postalCode: e.target.value })}
                    placeholder="75011"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ville *
                  </label>
                  <input
                    type="text"
                    required
                    value={shopForm.city}
                    onChange={(e) => setShopForm({ ...shopForm, city: e.target.value })}
                    placeholder="Paris"
                    className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>

              {/* SIRET */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>Numéro SIRET (14 chiffres) *</span>
                </label>
                <input
                  type="text"
                  required
                  value={shopForm.siret}
                  onChange={(e) => setShopForm({ ...shopForm, siret: e.target.value })}
                  placeholder="123 456 789 00012"
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* TVA Intracommunautaire */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Numéro TVA Intracommunautaire
                </label>
                <input
                  type="text"
                  value={shopForm.tvaIntracom || ''}
                  onChange={(e) => setShopForm({ ...shopForm, tvaIntracom: e.target.value })}
                  placeholder="FR 00 123456789"
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* RCS */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mention RCS / Greffe
                </label>
                <input
                  type="text"
                  value={shopForm.rcsCity || ''}
                  onChange={(e) => setShopForm({ ...shopForm, rcsCity: e.target.value })}
                  placeholder="RCS Ville B 123 456 789"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Taux TVA par défaut */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5 text-slate-400" />
                  <span>Taux de TVA par défaut (%)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={shopForm.defaultTvaRate}
                  onChange={(e) => setShopForm({ ...shopForm, defaultTvaRate: parseFloat(e.target.value) || 20 })}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Frais de prise en charge par défaut */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Euro className="w-3.5 h-3.5 text-slate-400" />
                  <span>Frais Prise en Charge / Diagnostic (€ TTC)</span>
                </label>
                <input
                  type="number"
                  step="1"
                  value={shopForm.intakeFeeDefault}
                  onChange={(e) => setShopForm({ ...shopForm, intakeFeeDefault: parseFloat(e.target.value) || 20 })}
                  className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>

              {/* Horaires d'ouverture */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Horaires d'ouverture</span>
                </label>
                <input
                  type="text"
                  value={shopForm.openingHours || ''}
                  onChange={(e) => setShopForm({ ...shopForm, openingHours: e.target.value })}
                  placeholder="Lundi - Samedi : 09h00 - 19h00"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>
            </div>

            {/* Tarification des déplacements sur site */}
            {(() => {
              const zoneKm = shopForm.travelBaseZoneKm ?? 10;
              const baseFee = shopForm.travelBaseFeeTTC ?? 50;
              const extraFee = shopForm.travelExtraFeeTTC ?? 1;
              const stepKm = shopForm.travelExtraStepKm ?? 1;
              const sample20 = api.calculateTravelFee(zoneKm + 10, shopForm);
              return (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-slate-700" />
                      <h4 className="text-xs font-bold text-slate-800">
                        Tarification des déplacements sur site (à partir de la boutique)
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-slate-900 bg-slate-50 border border-slate-200 px-2.5 py-0.5 rounded-md font-semibold">
                      Ex. {zoneKm + 10} km : {sample20.totalTTC.toFixed(2)} € TTC
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Zone forfaitaire incluse (km)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={zoneKm}
                        onChange={(e) =>
                          setShopForm({
                            ...shopForm,
                            travelBaseZoneKm: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono p-2 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Forfait zone de base (€ TTC)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={baseFee}
                        onChange={(e) =>
                          setShopForm({
                            ...shopForm,
                            travelBaseFeeTTC: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono p-2 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Supplément au-delà (€ TTC)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={extraFee}
                        onChange={(e) =>
                          setShopForm({
                            ...shopForm,
                            travelExtraFeeTTC: Math.max(0, parseFloat(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono p-2 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Pour chaque tranche de (km)
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={stepKm}
                        onChange={(e) =>
                          setShopForm({
                            ...shopForm,
                            travelExtraStepKm: Math.max(1, parseFloat(e.target.value) || 1),
                          })
                        }
                        className="w-full text-xs font-mono p-2 rounded-lg border border-slate-300 bg-white focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    De 0 à {zoneKm} km : <strong>{baseFee.toFixed(2)} € TTC</strong>. Au-delà :{' '}
                    <strong>+{extraFee.toFixed(2)} € TTC</strong> par{' '}
                    {stepKm === 1 ? 'km supplémentaire' : `tranche de ${stepKm} km supplémentaires`} (soit{' '}
                    <strong>{sample20.totalTTC.toFixed(2)} € TTC</strong> pour {zoneKm + 10} km).
                  </p>
                </div>
              );
            })()}

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer les Informations Entreprise</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* =========================================================================
          TAB: LANGUE & THÈME (ADMIN ONLY)
      ========================================================================= */}
      {activeTab === 'appearance' && isAdmin && (
        <div className="space-y-6 w-full">
          {/* Langue de l'application */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Langue de l&apos;application
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Choisissez la langue de l&apos;interface (instantané et synchronisé).
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5" data-no-translate>
              {SUPPORTED_LANGUAGES.map((opt) => {
                const isSelected = (shopForm.language || currentAppLang) === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      setAppLanguage(opt.code);
                      setShopForm((prev) => ({ ...prev, language: opt.code }));
                      api.updateShopInfo({ language: opt.code });
                      emitForgeNotify({
                        title: 'Langue mise à jour',
                        description: opt.nativeName,
                        type: 'success',
                      });
                    }}
                    className={`px-3 py-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <span aria-hidden="true">{opt.flag}</span>
                    <span>{opt.nativeName}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Thème de l'application */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">
                    Thème de l&apos;application
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Choisissez le mode d&apos;affichage de l&apos;interface (clair, sombre ou automatique selon votre appareil).
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-50 border border-slate-200 text-slate-600">
                <span>Apparence actuelle</span>
                <span>·</span>
                <span className="text-slate-900">
                  {currentTheme === 'light'
                    ? 'Clair'
                    : currentTheme === 'dark'
                    ? 'Sombre'
                    : 'Système'}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    id: 'light' as AppTheme,
                    label: 'Clair',
                    desc: 'Interface lumineuse classique',
                    icon: Sun,
                  },
                  {
                    id: 'dark' as AppTheme,
                    label: 'Sombre',
                    desc: 'Confort visuel faible luminosité',
                    icon: Moon,
                  },
                  {
                    id: 'system' as AppTheme,
                    label: 'Système',
                    desc: 'Suit les réglages de votre appareil',
                    icon: Monitor,
                  },
                ] as const
              ).map((option) => {
                const Icon = option.icon;
                const isSelected = currentTheme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      applyTheme(option.id, true);
                      setCurrentTheme(option.id);
                      setShopForm((prev) => ({ ...prev, theme: option.id }));
                      api.updateShopInfo({ theme: option.id });
                      emitForgeNotify({
                        title: 'Thème mis à jour',
                        description: option.label,
                        type: 'success',
                      });
                    }}
                    className={`group text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                      isSelected
                        ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-400'
                    }`}
                  >
                    {/* Live visual mini-preview (preserved from dark override via data-theme-preview) */}
                    <div
                      data-theme-preview="true"
                      className={`h-20 rounded-xl border overflow-hidden flex ${
                        option.id === 'dark'
                          ? 'bg-[#090d16] border-[#243248]'
                          : option.id === 'light'
                          ? 'bg-[#f8fafc] border-slate-200'
                          : 'border-slate-300'
                      }`}
                    >
                      {option.id === 'system' ? (
                        <>
                          <div className="w-1/2 h-full bg-[#f8fafc] p-2 flex flex-col gap-1.5 border-r border-slate-300">
                            <div className="h-2 w-10 rounded bg-slate-900" />
                            <div className="flex-1 rounded-md bg-white border border-slate-200 p-1.5 space-y-1">
                              <div className="h-1.5 w-8 rounded bg-slate-300" />
                              <div className="h-1.5 w-5 rounded bg-slate-200" />
                            </div>
                          </div>
                          <div className="w-1/2 h-full bg-[#090d16] p-2 flex flex-col gap-1.5">
                            <div className="h-2 w-10 rounded bg-slate-200" />
                            <div className="flex-1 rounded-md bg-[#0f172a] border border-[#243248] p-1.5 space-y-1">
                              <div className="h-1.5 w-8 rounded bg-slate-600" />
                              <div className="h-1.5 w-5 rounded bg-slate-700" />
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div
                            className={`w-10 h-full border-r p-1.5 flex flex-col gap-1.5 ${
                              option.id === 'dark'
                                ? 'bg-[#0f172a] border-[#243248]'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div
                              className={`h-2.5 w-full rounded ${
                                option.id === 'dark' ? 'bg-slate-200' : 'bg-slate-900'
                              }`}
                            />
                            <div
                              className={`h-1.5 w-full rounded ${
                                option.id === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
                              }`}
                            />
                            <div
                              className={`h-1.5 w-4/5 rounded ${
                                option.id === 'dark' ? 'bg-slate-800' : 'bg-slate-100'
                              }`}
                            />
                          </div>
                          <div className="flex-1 p-2 flex flex-col gap-1.5">
                            <div className="flex items-center justify-between">
                              <div
                                className={`h-2 w-14 rounded ${
                                  option.id === 'dark' ? 'bg-slate-200' : 'bg-slate-800'
                                }`}
                              />
                              <div
                                className={`h-2 w-6 rounded ${
                                  option.id === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
                                }`}
                              />
                            </div>
                            <div
                              className={`flex-1 rounded-lg border p-2 flex flex-col justify-center gap-1 ${
                                option.id === 'dark'
                                  ? 'bg-[#0f172a] border-[#243248]'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div
                                className={`h-1.5 w-20 rounded ${
                                  option.id === 'dark' ? 'bg-slate-600' : 'bg-slate-300'
                                }`}
                              />
                              <div
                                className={`h-1.5 w-12 rounded ${
                                  option.id === 'dark' ? 'bg-slate-700' : 'bg-slate-200'
                                }`}
                              />
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900">
                            {option.label}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-tight">
                            {option.desc}
                          </div>
                        </div>
                      </div>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900 text-white shrink-0">
                          <Check className="w-3 h-3" />
                          <span>Actif</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'email' && isAdmin && (
        <form onSubmit={handleSaveSmtp} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Messagerie E-mail (Envoi Devis & Factures)
                </h3>
                <p className="text-xs text-slate-500">
                  Choisissez un fournisseur (Hostinger, OVH, Outlook, Yahoo, Gmail, Brevo/Resend API ou Sendmail hébergeur).
                </p>
              </div>
            </div>
            {smtpStatusInfo.configured && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-50 text-slate-900 border border-slate-200">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  Actif ({smtpStatusInfo.mode === 'sendmail' ? 'Sendmail' : smtpStatusInfo.mode.toUpperCase()})
                </span>
              </span>
            )}
          </div>

          {smtpMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 font-medium ${
                smtpMsg.type === 'success'
                  ? 'bg-slate-50 border-slate-200 text-slate-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {smtpMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{smtpMsg.text}</span>
            </div>
          )}

          {/* Presets selector */}
          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-slate-700">Fournisseur / Mode d'envoi</label>
            <div className="flex flex-wrap gap-1.5">
              {EMAIL_PROVIDER_PRESETS.map((preset) => {
                const isSelected = selectedEmailPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectEmailPreset(preset.id)}
                    className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            {(() => {
              const p = EMAIL_PROVIDER_PRESETS.find((item) => item.id === selectedEmailPreset);
              return p ? (
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {p.hint}
                </p>
              ) : null;
            })()}
          </div>

          {smtpForm.mode === 'sendmail' && !smtpStatusInfo.sendmailAvailable && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 text-xs">
              <strong>Sendmail non détecté sur ce serveur cloud.</strong> Lorsque vous déployez l'application sur Hostinger, OVH ou un VPS Linux équipé de sendmail, il s'active automatiquement comme PrestaShop. Ici, utilisez{' '}
              <strong>Brevo API</strong>, <strong>Resend API</strong>, <strong>Hostinger/OVH SMTP</strong>, ou le bouton « Ouvrir ma messagerie » dans les devis et factures.
            </div>
          )}

          {(smtpForm.mode === 'brevo' || smtpForm.mode === 'resend') && (
            <div className="text-xs">
              <label className="block font-semibold text-slate-700 mb-1">
                Clé API {smtpForm.mode === 'brevo' ? 'Brevo' : 'Resend'}{' '}
                {smtpStatusInfo.hasApiKey && smtpStatusInfo.mode === smtpForm.mode ? '(laisser vide pour conserver)' : '*'}
              </label>
              <input
                type="password"
                required={!(smtpStatusInfo.hasApiKey && smtpStatusInfo.mode === smtpForm.mode)}
                value={smtpForm.apiKey}
                onChange={(e) => setSmtpForm({ ...smtpForm, apiKey: e.target.value })}
                placeholder={smtpForm.mode === 'brevo' ? 'xkeysib-...' : 're_...'}
                className="w-full p-2.5 rounded-lg border border-slate-300 font-mono"
              />
            </div>
          )}

          {smtpForm.mode === 'smtp' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Serveur SMTP *</label>
                  <input
                    type="text"
                    required
                    value={smtpForm.host}
                    onChange={(e) => setSmtpForm({ ...smtpForm, host: e.target.value })}
                    placeholder="smtp.hostinger.com, ssl0.ovh.net, smtp-mail.outlook.com"
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Port *</label>
                  <input
                    type="number"
                    required
                    value={smtpForm.port}
                    onChange={(e) => {
                      const p = e.target.value;
                      setSmtpForm({
                        ...smtpForm,
                        port: p,
                        secure: p === '465' ? true : p === '587' ? false : smtpForm.secure,
                      });
                    }}
                    placeholder="465 ou 587"
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-mono"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={smtpForm.secure}
                      disabled={smtpForm.port === '465' || smtpForm.port === '587'}
                      onChange={(e) => setSmtpForm({ ...smtpForm, secure: e.target.checked })}
                      className="rounded border-slate-300 text-slate-700"
                    />
                    <span>
                      SSL / TLS ({smtpForm.port === '465' ? 'auto' : smtpForm.port === '587' ? 'STARTTLS auto' : 'Port 465'})
                    </span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Identifiant / E-mail SMTP *</label>
                  <input
                    type="text"
                    required
                    value={smtpForm.user}
                    onChange={(e) => setSmtpForm({ ...smtpForm, user: e.target.value })}
                    placeholder="contact@monatelier.fr"
                    className="w-full p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Mot de passe / Clé d'application {smtpStatusInfo.hasPassword ? '(laisser vide pour conserver)' : '*'}
                  </label>
                  <input
                    type="password"
                    required={!smtpStatusInfo.hasPassword}
                    value={smtpForm.pass}
                    onChange={(e) => setSmtpForm({ ...smtpForm, pass: e.target.value })}
                    placeholder="••••••••••••"
                    className="w-full p-2.5 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">E-mail d'expédition *</label>
              <input
                type="email"
                required={smtpForm.mode !== 'smtp'}
                value={smtpForm.fromEmail}
                onChange={(e) => setSmtpForm({ ...smtpForm, fromEmail: e.target.value })}
                placeholder="facturation@monatelier.fr"
                className="w-full p-2.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nom d'expéditeur</label>
              <input
                type="text"
                value={smtpForm.fromName}
                onChange={(e) => setSmtpForm({ ...smtpForm, fromName: e.target.value })}
                placeholder={shopForm.name || 'Mon Atelier SAV'}
                className="w-full p-2.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">E-mail de test (optionnel)</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={smtpForm.testTo}
                  onChange={(e) => setSmtpForm({ ...smtpForm, testTo: e.target.value })}
                  placeholder="test@atelier.fr"
                  className="flex-1 min-w-0 p-2.5 rounded-lg border border-slate-300"
                />
                <button
                  type="button"
                  disabled={smtpTesting || !smtpStatusInfo.configured}
                  onClick={handleTestSmtp}
                  className="px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
                >
                  {smtpTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Tester</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={smtpSaving || (smtpForm.mode === 'sendmail' && !smtpStatusInfo.sendmailAvailable)}
              className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-xs transition-colors"
            >
              {smtpSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Vérifier & Enregistrer la Messagerie</span>
            </button>
          </div>
        </form>
      )}

      {/* =========================================================================
          TAB: MOYENS DE PAIEMENT (ADMIN ONLY) - Conforme capture utilisateur
      ========================================================================= */}
      {activeTab === 'payments' && isAdmin && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Top Banner Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-start gap-4">
            <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  SECTION ACTIVE
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 text-slate-900 border border-slate-200 font-semibold">
                  Personnalisable
                </span>
              </div>
              <h3 className="font-bold text-slate-900 text-base mt-0.5">Moyens de paiement</h3>
              <p className="text-slate-500 text-xs mt-0.5 leading-relaxed">
                Personnalisez vos moyens d'encaissement client (caisse, factures — Stripe, PayPal, SumUp, Alma...) et vos modes de règlement fournisseur.
              </p>
            </div>
          </div>

          {/* Main Card: Encaissement Client */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
              <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                <CreditCard className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  Moyens de paiement — Encaissement client
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Personnalisez les moyens proposés en caisse et sur les factures (Stripe, PayPal, SumUp, Alma...). Le libellé exact apparaît sur les documents et exports.
                </p>
              </div>
            </div>

            {/* List */}
            <div className="space-y-2.5">
              {paymentMethods.map((method) => {
                return (
                  <div
                    key={method.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      method.enabled
                        ? 'bg-slate-50/70 border-slate-200'
                        : 'bg-slate-50/30 border-slate-200/60 opacity-60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0" />
                      <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs">
                        {getSettingsFamilyIcon(method.family)}
                      </div>
                      <span className="font-bold text-slate-900 text-xs truncate">
                        {method.label}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${getSettingsFamilyBadge(
                          method.family
                        )}`}
                      >
                        {method.badge || method.family}
                      </span>
                      {method.isDefault && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md font-medium bg-slate-200 text-slate-700">
                          Par défaut
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {!method.isDefault && method.enabled && (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultPaymentMethod(method.id)}
                          className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900 rounded bg-white hover:bg-slate-100 border border-slate-200 shadow-2xs transition-colors font-medium cursor-pointer"
                          title="Définir comme moyen de paiement par défaut"
                        >
                          Définir par défaut
                        </button>
                      )}

                      {/* Toggle button */}
                      <button
                        type="button"
                        onClick={() => handleTogglePaymentMethod(method.id)}
                        className={`w-10 h-5 rounded-full p-0.5 transition-colors relative flex items-center cursor-pointer ${
                          method.enabled ? 'bg-slate-900' : 'bg-slate-300'
                        }`}
                        title={method.enabled ? 'Désactiver' : 'Activer'}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                            method.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>

                      {/* Delete */}
                      {paymentMethods.length > 1 && !method.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleDeletePaymentMethod(method.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors rounded hover:bg-rose-50 cursor-pointer"
                          title="Supprimer ce moyen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Add Bar */}
            <div className="flex flex-col sm:flex-row items-stretch gap-2 pt-3 border-t border-slate-100">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={newPaymentLabel}
                  onChange={(e) => setNewPaymentLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddPaymentMethod();
                    }
                  }}
                  placeholder="+ Ex : SumUp, PayPal, Alma 3x, Stripe..."
                  className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </div>
              <select
                value={newPaymentFamily}
                onChange={(e) => setNewPaymentFamily(e.target.value as PaymentMethodFamily)}
                className="text-xs p-2.5 bg-white border border-slate-300 rounded-xl text-slate-700 font-medium focus:border-slate-900 shrink-0"
              >
                <option value="card">Carte (TPE / Stripe / SumUp)</option>
                <option value="cash">Espèces (Caisse)</option>
                <option value="cheque">Chèque</option>
                <option value="transfer">Virement</option>
                <option value="finance">Financement (Alma 3x, Klarna)</option>
                <option value="other">Autre moyen</option>
              </select>
              <button
                type="button"
                onClick={handleAddPaymentMethod}
                disabled={!newPaymentLabel.trim()}
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </div>

            {/* Tip note */}
            <div className="p-3 rounded-xl bg-slate-50/70 border border-slate-200/60 text-xs text-slate-900 flex items-start gap-2.5 mt-2">
              <Lightbulb className="w-4 h-4 text-slate-900 shrink-0 mt-0.5" />
              <span className="text-[11px] leading-relaxed">
                <strong>La famille</strong> détermine le comportement en caisse (NF525), le rapport Z et la comptabilité. Pour les prestataires qui vous reversent les fonds (Alma, Stripe, PayPal...), choisissez <em>Financement</em> ou <em>Virement</em>.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB 2: GESTION DES UTILISATEURS (ADMIN ONLY)
      ========================================================================= */}
      {activeTab === 'users' && isAdmin && (
        <div className="space-y-6">
          {/* Notifications */}
          {userSuccessMsg && (
            <div className="p-4 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Check className="w-4 h-4 text-slate-700" />
                <span>{userSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setUserSuccessMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          {userErrorMsg && (
            <div className="p-4 rounded-xl border bg-rose-50 border-rose-200 text-rose-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>{userErrorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setUserErrorMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          {adminResetLinkInfo && (
            <div className="p-4 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span>Lien unique de réinitialisation généré pour {adminResetLinkInfo.email} (valide 20 min) :</span>
                <button
                  type="button"
                  onClick={() => setAdminResetLinkInfo(null)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-900"
                >
                  ×
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={adminResetLinkInfo.url}
                  className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(adminResetLinkInfo.url)}
                  className="px-3 py-1.5 rounded bg-slate-900 text-white font-semibold hover:bg-slate-800 shrink-0"
                >
                  Copier
                </button>
              </div>
            </div>
          )}

          {/* Users Table Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Collaborateur</th>
                    <th className="py-3 px-4">Email & Connexion</th>
                    <th className="py-3 px-4">Rôle & Permissions</th>
                    <th className="py-3 px-4">Sécurité & Statut</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usersList.map((user) => {
                    const isSelf = user.id === currentUser.id;
                    const isLocked = Boolean(user.lockedUntil && Date.now() < Date.parse(String(user.lockedUntil)));
                    return (
                      <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                              user.role === 'admin'
                                ? 'bg-slate-100 text-slate-900'
                                : user.role === 'technician'
                                ? 'bg-slate-100 text-slate-900'
                                : 'bg-slate-100 text-slate-900'
                            }`}>
                              {user.name.slice(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{user.name}</span>
                                {isSelf && (
                                  <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded font-semibold">
                                    Vous
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">{user.title}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-700">{user.email}</div>
                          {user.phone && <div className="text-[11px] text-slate-400">{user.phone}</div>}
                        </td>

                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                            user.role === 'admin'
                              ? 'bg-slate-50 text-slate-900 border-slate-200'
                              : user.role === 'technician'
                              ? 'bg-slate-50 text-slate-900 border-slate-200'
                              : 'bg-slate-50 text-slate-900 border-slate-200'
                          }`}>
                            {user.role === 'admin' ? (
                              <Shield className="w-3 h-3" />
                            ) : user.role === 'technician' ? (
                              <Wrench className="w-3 h-3" />
                            ) : (
                              <UserCheck className="w-3 h-3" />
                            )}
                            <span className="capitalize">{user.role}</span>
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px] font-semibold border border-rose-200">
                                <Lock className="w-3 h-3" />
                                <span>Verrouillé</span>
                              </span>
                            )}
                            {user.hasPasskey && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-50 text-slate-900 text-[10px] font-semibold border border-slate-200">
                                <Fingerprint className="w-3 h-3" />
                                <span>Passkey</span>
                              </span>
                            )}
                            {user.has2FA && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-50 text-slate-900 text-[10px] font-semibold border border-slate-200">
                                <KeyRound className="w-3 h-3" />
                                <span>2FA</span>
                              </span>
                            )}
                            {!isLocked && !user.hasPasskey && !user.has2FA && (
                              <span className="text-[11px] text-slate-400">Standard</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {isLocked && (
                              <button
                                type="button"
                                disabled={userActionBusyId === user.id}
                                onClick={() => handleUnlockUser(user)}
                                className="px-2 py-1 text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 rounded-md transition-colors"
                              >
                                Déverrouiller
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={userActionBusyId === user.id}
                              onClick={() => handleCreateAdminResetLink(user)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-900 hover:bg-slate-50 border border-slate-200 rounded-md transition-colors"
                              title="Générer un lien de réinitialisation de mot de passe à usage unique"
                            >
                              Lien Reset
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const parts = String(user.name || '').trim().split(/\s+/).filter(Boolean);
                                setEditingUser({
                                  ...user,
                                  firstName: user.firstName ?? (parts[0] || ''),
                                  lastName: user.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : ''),
                                });
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
                            >
                              Modifier
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(user.id, user.name)}
                                className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-md transition-colors"
                                title="Supprimer ce compte"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modal: Add New User */}
          {showNewUserModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-slate-700" />
                    <h3 className="font-bold text-slate-900 text-base">Ajouter un Collaborateur</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewUserModal(false)}
                    className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                  >
                    ×
                  </button>
                </div>

                <form onSubmit={handleCreateUser} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Prénom *
                      </label>
                      <input
                        type="text"
                        required
                        value={newUserForm.firstName}
                        onChange={(e) => setNewUserForm({ ...newUserForm, firstName: e.target.value })}
                        placeholder="ex: Marc"
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nom *
                      </label>
                      <input
                        type="text"
                        required
                        value={newUserForm.lastName}
                        onChange={(e) => setNewUserForm({ ...newUserForm, lastName: e.target.value })}
                        placeholder="ex: Lefebvre"
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email de connexion *
                    </label>
                    <input
                      type="email"
                      required
                      value={newUserForm.email}
                      onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                      placeholder="marc@sav.app"
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Rôle / Profil d'accès *
                      </label>
                      <select
                        value={newUserForm.role}
                        onChange={(e) => {
                          const r = e.target.value as User['role'];
                          setNewUserForm({
                            ...newUserForm,
                            role: r,
                            title:
                              r === 'admin'
                                ? 'Administrateur & Direction'
                                : r === 'technician'
                                ? 'Technicien Réparation'
                                : 'Responsable Accueil & Caisse',
                          });
                        }}
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="technician">Technicien (Atelier, diagnostic, stocks)</option>
                        <option value="receptionist">Réceptionniste (Accueil, devis, caisse)</option>
                        <option value="admin">Administrateur (Accès complet)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Titre / Poste
                      </label>
                      <input
                        type="text"
                        value={newUserForm.title}
                        onChange={(e) => setNewUserForm({ ...newUserForm, title: e.target.value })}
                        placeholder="ex: Technicien Micro-Soudure"
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Mot de passe initial *
                      </label>
                      <input
                        type="password"
                        required
                        value={newUserForm.password}
                        onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                        placeholder="Min. 13 car. (Maj, min, chiffre, spécial)"
                        className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Téléphone
                      </label>
                      <input
                        type="text"
                        value={newUserForm.phone}
                        onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                        placeholder="06 12 34 56 78"
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>

                  {userErrorMsg && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                      {userErrorMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-3 border-t">
                    <button
                      type="button"
                      onClick={() => setShowNewUserModal(false)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-xs"
                    >
                      Créer le Compte
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Modal: Edit Existing User */}
          {editingUser && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-slate-700" />
                    <h3 className="font-bold text-slate-900 text-base">
                      Modifier l'Utilisateur : {editingUser.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="text-slate-400 hover:text-slate-600 text-lg font-bold"
                  >
                    ×
                  </button>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom *</label>
                      <input
                        type="text"
                        required
                        value={editingUser.firstName || ''}
                        onChange={(e) =>
                          setEditingUser({
                            ...editingUser,
                            firstName: e.target.value,
                            name: `${e.target.value} ${editingUser.lastName || ''}`.trim(),
                          })
                        }
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nom *</label>
                      <input
                        type="text"
                        required
                        value={editingUser.lastName || ''}
                        onChange={(e) =>
                          setEditingUser({
                            ...editingUser,
                            lastName: e.target.value,
                            name: `${editingUser.firstName || ''} ${e.target.value}`.trim(),
                          })
                        }
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={editingUser.email}
                      onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                      className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Rôle</label>
                      <select
                        value={editingUser.role}
                        onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as User['role'] })}
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="technician">Technicien</option>
                        <option value="receptionist">Réceptionniste</option>
                        <option value="admin">Administrateur</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Poste / Titre</label>
                      <input
                        type="text"
                        value={editingUser.title}
                        onChange={(e) => setEditingUser({ ...editingUser, title: e.target.value })}
                        className="w-full text-xs p-2.5 rounded-lg border border-slate-300"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nouveau mot de passe (laisser vide pour ne pas modifier)
                    </label>
                    <input
                      type="text"
                      value={editingUser.password || ''}
                      onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                      placeholder="••••••••"
                      className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t">
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateUserInList(editingUser)}
                      className="px-5 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-xs"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 3: PROFIL PERSONNEL & CONNEXION (ALL USERS & TECHNICIANS)
      ========================================================================= */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-6 w-full">
          {/* Notifications */}
          {profileSuccessMsg && (
            <div className="p-4 rounded-xl border bg-slate-50 border-slate-200 text-slate-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <Check className="w-4 h-4 text-slate-700" />
                <span>{profileSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setProfileSuccessMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          {profileErrorMsg && (
            <div className="p-4 rounded-xl border bg-rose-50 border-rose-200 text-rose-900 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>{profileErrorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setProfileErrorMsg(null)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800"
              >
                ×
              </button>
            </div>
          )}

          {/* Profile Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3 min-w-0">
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-slate-700 shrink-0" />
                  <span className="break-words">Mes Informations Personnelles</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 break-words">
                  Modifiez vos coordonnées de profil. Ces informations vous identifient sur les fiches d'intervention et signatures de devis.
                </p>
              </div>

              <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border self-start sm:self-auto shrink-0 ${
                currentUser.role === 'admin'
                  ? 'bg-slate-50 text-slate-900 border-slate-200'
                  : currentUser.role === 'technician'
                  ? 'bg-slate-50 text-slate-900 border-slate-200'
                  : 'bg-slate-50 text-slate-900 border-slate-200'
              }`}>
                Rôle : {currentUser.role.toUpperCase()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Prénom *
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.firstName}
                  onChange={(e) => setProfileForm({ ...profileForm, firstName: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom *
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.lastName}
                  onChange={(e) => setProfileForm({ ...profileForm, lastName: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Adresse Email de Connexion *
                </label>
                <input
                  type="email"
                  required
                  value={profileForm.email}
                  onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Titre / Spécialité
                </label>
                <input
                  type="text"
                  value={profileForm.title}
                  onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
                  placeholder="ex: Technicien Micro-Soudure & Consoles"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Numéro de Téléphone
                </label>
                <input
                  type="text"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  placeholder="06 12 34 56 78"
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:border-slate-900"
                />
              </div>
            </div>

            {/* Connection Credentials & Password Section */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-slate-700 shrink-0" />
                    <span>Identifiants & Mot de Passe de Connexion</span>
                  </h4>
                  <span className="text-[11px] text-slate-500 block mt-0.5">
                    Gérez votre mot de passe pour vous connecter à sav.app
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPasswordFields(!showPasswordFields)}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 self-start sm:self-auto shrink-0"
                >
                  {showPasswordFields ? 'Annuler le changement de mot de passe' : 'Modifier mon mot de passe'}
                </button>
              </div>

              {showPasswordFields && (
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mot de passe actuel *
                    </label>
                    <input
                      type={showPassRaw ? 'text' : 'password'}
                      value={profileForm.currentPassword}
                      onChange={(e) => setProfileForm({ ...profileForm, currentPassword: e.target.value })}
                      placeholder="Saisissez votre mot de passe actuel"
                      className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nouveau mot de passe *
                      </label>
                      <div className="relative">
                        <input
                          type={showPassRaw ? 'text' : 'password'}
                          value={profileForm.newPassword}
                          onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })}
                          placeholder="Min. 13 car. (Maj, min, chiffre, spécial)"
                          className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassRaw(!showPassRaw)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                        >
                          {showPassRaw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirmer le mot de passe *
                      </label>
                      <input
                        type={showPassRaw ? 'text' : 'password'}
                        value={profileForm.confirmNewPassword}
                        onChange={(e) => setProfileForm({ ...profileForm, confirmNewPassword: e.target.value })}
                        placeholder="Retapez le mot de passe"
                        className="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 px-3 py-2.5 rounded-lg bg-white border border-slate-200 text-[11px]">
                    {getPasswordRules(profileForm.newPassword).map((rule) => (
                      <div
                        key={rule.key}
                        className={`flex items-center gap-1.5 ${rule.met ? 'text-slate-900' : 'text-slate-500'}`}
                      >
                        <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.met ? 'text-slate-700' : 'text-slate-300'}`} />
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Biometric WebAuthn Passkeys & 2FA TOTP */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <span className="font-bold text-xs text-slate-900 block">
                Sécurité & Authentification Renforcée (FIDO2 &amp; TOTP RFC 6238)
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="flex items-start gap-2.5">
                    <Fingerprint className={`w-4 h-4 mt-0.5 ${profileForm.hasPasskey ? 'text-slate-700' : 'text-slate-700'}`} />
                    <div className="flex-1">
                      <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                        <span>Passkey FIDO2 (Empreinte / Touch ID / Face ID)</span>
                      </span>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        Connexion instantanée sans mot de passe depuis cet appareil.
                      </span>
                    </div>
                  </div>
                  {profileForm.hasPasskey ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-900 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg">
                        <span className="font-semibold">Passkey FIDO2 active</span>
                        <button
                          type="button"
                          disabled={passkeyBusy}
                          onClick={handleDirectRemovePasskey}
                          className="text-rose-600 hover:underline font-semibold disabled:opacity-50"
                        >
                          Supprimer
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={passkeyBusy}
                        onClick={handleDirectRegisterPasskey}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        <Fingerprint className="w-3.5 h-3.5" />
                        <span>{passkeyBusy ? 'Communication...' : 'Ajouter une autre Passkey'}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={passkeyBusy}
                      onClick={handleDirectRegisterPasskey}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors disabled:opacity-50"
                    >
                      <Fingerprint className="w-3.5 h-3.5" />
                      <span>{passkeyBusy ? 'Communication...' : 'Enregistrer une Passkey'}</span>
                    </button>
                  )}
                  {passkeyFeedback && (
                    <div
                      className={`text-[11px] px-2.5 py-2 rounded-lg border flex items-start gap-1.5 ${
                        passkeyFeedback.type === 'success'
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {passkeyFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-slate-700 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <span>{passkeyFeedback.message}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="flex items-start gap-2.5">
                    <Lock className={`w-4 h-4 mt-0.5 ${profileForm.has2FA ? 'text-slate-700' : 'text-slate-600'}`} />
                    <div className="flex-1">
                      <span className="text-xs font-semibold text-slate-800 block">
                        Double Authentification (2FA TOTP)
                      </span>
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        Code à 6 chiffres (Google Authenticator, Authy, 1Password) + 8 codes de secours.
                      </span>
                    </div>
                  </div>

                  {profileForm.has2FA ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-900 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg">
                        <span className="font-semibold">2FA TOTP active</span>
                        <button
                          type="button"
                          onClick={() => setShowDisable2FA((v) => !v)}
                          className="text-rose-600 hover:underline font-semibold"
                        >
                          {showDisable2FA ? 'Annuler' : 'Désactiver'}
                        </button>
                      </div>
                      {showDisable2FA && (
                        <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
                          <input
                            type="text"
                            value={totpDisableCode}
                            onChange={(e) => setTotpDisableCode(e.target.value)}
                            placeholder="Code TOTP à 6 chiffres (ou mot de passe ci-dessous)"
                            className="w-full text-xs font-mono p-2 rounded border border-slate-300"
                          />
                          <input
                            type="password"
                            value={totpDisablePassword}
                            onChange={(e) => setTotpDisablePassword(e.target.value)}
                            placeholder="Ou votre mot de passe actuel"
                            className="w-full text-xs font-mono p-2 rounded border border-slate-300"
                          />
                          <button
                            type="button"
                            disabled={totpBusy}
                            onClick={handleConfirmDisable2FA}
                            className="w-full py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-semibold disabled:opacity-50"
                          >
                            {totpBusy ? 'Désactivation...' : 'Confirmer la désactivation'}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : !totpSetupData ? (
                    <button
                      type="button"
                      disabled={totpBusy}
                      onClick={handleStart2FASetup}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{totpBusy ? 'Initialisation...' : 'Configurer la 2FA TOTP'}</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {totpSetupData && (
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                  <div className="text-xs font-bold text-slate-900">
                    Scannez ce QR Code dans votre application d’authentification :
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={totpSetupData.qrDataUrl}
                      alt="QR Code 2FA"
                      className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5"
                    />
                    <div className="flex-1 space-y-2.5 w-full">
                      <div className="text-[11px] text-slate-600">
                        Clé manuelle Base32 :{' '}
                        <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-900 select-all">
                          {totpSetupData.secret}
                        </code>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <ForgeAnimatedOtp
                          value={totpVerifyCode}
                          onChange={(val) => setTotpVerifyCode(val)}
                          length={6}
                          variant="light"
                          disabled={totpBusy}
                        />
                        <button
                          type="button"
                          disabled={totpBusy || totpVerifyCode.length < 6}
                          onClick={handleConfirm2FAVerify}
                          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold disabled:opacity-50"
                        >
                          {totpBusy ? 'Validation...' : 'Activer la 2FA'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTotpSetupData(null)}
                          className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {totpBackupCodes && totpBackupCodes.length > 0 && (
                <div className="p-4 rounded-xl border border-slate-300 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Codes de secours 2FA à usage unique (enregistrez-les immédiatement) :
                    </span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(totpBackupCodes.join('\n'))}
                      className="px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold"
                    >
                      Copier
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs text-slate-900">
                    {totpBackupCodes.map((c) => (
                      <div key={c} className="px-2 py-1 rounded bg-white border border-slate-200 text-center">
                        {c}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4 border-t border-slate-100">
              <button
                type="submit"
                disabled={profileSaving}
                className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{profileSaving ? 'Enregistrement...' : 'Enregistrer mes Modifications'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Confirmation Modal: Modification des informations de l'atelier */}
      {showCompanyConfirmModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowCompanyConfirmModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-company-title"
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50/70 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="confirm-company-title" className="text-sm font-bold text-slate-900">
                    Confirmer la modification de l'atelier ?
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Voulez-vous vraiment enregistrer les nouvelles informations de votre entreprise ?
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/70 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed">
                  <strong>Avertissement :</strong> ces informations légales et coordonnées (nom commercial, SIRET, TVA, adresse, logo et tarifs de déplacement) s'appliqueront immédiatement à vos prochains devis, factures, tickets thermiques et à l'affichage client. Vérifiez bien leur exactitude avant de valider.
                </p>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCompanyConfirmModal(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveCompany}
                className="px-4 py-2 bg-amber-50/80 hover:bg-amber-100/80 text-amber-900 border border-amber-200/80 rounded-xl text-xs font-bold shadow-2xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-amber-700" />
                <span>Confirmer et enregistrer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Toast Notification */}
      {paymentToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 text-slate-200 border border-slate-900 px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold backdrop-blur-md animate-in fade-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-slate-500 shrink-0" />
          <span>{paymentToast}</span>
        </div>
      )}
    </div>
  );
};
