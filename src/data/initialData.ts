/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  User,
  Client,
  InventoryItem,
  SAVTicket,
  SAVModule,
  DailyZReport,
  AuditLogEntry,
  TiimeConfig,
  Invoice,
  StandaloneDevis,
  CreditNote,
  Voucher,
  AgendaEvent,
  OnSiteIntervention,
  WarrantyItem,
  PoliceRegisterEntry,
  CatalogServiceItem,
} from '../types';

export const INITIAL_USERS: User[] = [];

export const INITIAL_CLIENTS: Client[] = [];

export const INITIAL_INVENTORY: InventoryItem[] = [];

export const INITIAL_CATALOG_SERVICES: CatalogServiceItem[] = [];

export const INITIAL_TICKETS: SAVTicket[] = [];

export const INITIAL_MODULES: SAVModule[] = [
  {
    id: 'mod_tiime',
    technicalName: 'savio_tiime',
    name: 'Connecteur Tiime (Synchro Factures)',
    version: '2.5.0',
    description: 'Module optionnel de synchronisation différée ou automatique de vos factures normalisées (FAC-...) vers l\'API Tiime.',
    author: 'SAV.IO Core Team',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_tiime',
    category: 'accounting',
    hooks: ['actionInvoiceIssued', 'actionTicketClosed', 'displayDashboardAccounting'],
    config: {
      provider: 'tiime',
      label: '',
      apiUrl: '',
      companyId: '',
      apiKey: '',
      autoSyncOnPayment: false,
      sandbox: false,
    },
  },
  {
    id: 'mod_indy',
    technicalName: 'savio_indy',
    name: 'Connecteur Indy (Comptabilité & TVA)',
    version: '1.4.0',
    description: 'Synchronisation post-facturation de vos factures Factur-X / impots.gouv.fr vers votre espace comptable Indy.',
    author: 'SAV.IO Core Team',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_indy',
    category: 'accounting',
    hooks: ['actionInvoiceIssued', 'displayDashboardAccounting'],
    config: {
      provider: 'indy',
      label: '',
      apiUrl: '',
      companyId: '',
      apiKey: '',
      autoSyncOnPayment: false,
      sandbox: false,
    },
  },
  {
    id: 'mod_pennylane',
    technicalName: 'savio_pennylane',
    name: 'Connecteur Pennylane (API & PDP Agréée)',
    version: '1.3.0',
    description: 'Envoi des factures normalisées au format Factur-X EN 16931 vers Pennylane et plateforme de dématérialisation partenaire.',
    author: 'SAV.IO Core Team',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_pennylane',
    category: 'accounting',
    hooks: ['actionInvoiceIssued', 'displayDashboardAccounting'],
    config: {
      provider: 'pennylane',
      label: '',
      apiUrl: '',
      companyId: '',
      apiKey: '',
      autoSyncOnPayment: false,
      sandbox: false,
    },
  },
  {
    id: 'mod_accounting_other',
    technicalName: 'savio_accounting_other',
    name: 'Autre Plateforme Comptable / PDP REST',
    version: '1.0.0',
    description: 'Connecteur universel Factur-X / Webhook JSON pour toute autre plateforme (Qonto, Axonaut, Evoliz, PDP Chorus Pro, etc.).',
    author: 'SAV.IO Core Team',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_accounting_other',
    category: 'accounting',
    hooks: ['actionInvoiceIssued', 'displayDashboardAccounting'],
    config: {
      provider: 'custom',
      label: '',
      apiUrl: '',
      companyId: '',
      apiKey: '',
      autoSyncOnPayment: false,
      sandbox: false,
    },
  },
  {
    id: 'mod_comptabilite',
    technicalName: 'savio_comptabilite',
    name: 'Comptabilité & Dossier Expert-Comptable',
    version: '1.0.0',
    description: 'Module comptable autonome : TVA par taux & CA3, journal des ventes, charges PCG, FEC DGFiP 18 colonnes, contrôle d\'intégrité NF525, inventaire stock et dossier ZIP pour l\'expert-comptable.',
    author: 'SAV.IO Extensions',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_comptabilite',
    category: 'accounting',
    hooks: ['displayComptabiliteModule', 'actionInvoiceIssued', 'actionPosSaleCompleted', 'actionCloseZReport'],
    config: {
      tvaRegime: 'Réel Normal (CA3)',
      defaultChargeTva: 20,
      includePosInSalesJournal: true,
      autoVerifyIntegrityOnZip: true,
    },
  },
  {
    id: 'mod_escpos',
    technicalName: 'savio_escpos',
    name: 'ESC/POS Thermal Print Engine',
    version: '1.8.0',
    description: 'Spooler et pilote d\'impression thermique pour reçus 80mm et 58mm avec QR code de suivi et code-barres Code128.',
    author: 'Hardware Plugins Lab',
    enabled: true,
    isCore: true,
    source: 'core',
    installPath: '/modules/savio_escpos',
    category: 'hardware',
    hooks: ['actionPrintReceipt', 'displayIntakeModal', 'actionPrintZReport'],
    config: {
      paperWidth: '80mm',
      density: 'high',
      autoCut: true,
      openDrawerOnCash: true,
    },
  },
  {
    id: 'mod_qualirepar',
    technicalName: 'savio_qualirepar',
    name: 'Bonus Réparation QualiRépar (ADEME)',
    version: '1.2.0',
    description: 'Déduction du bonus réparation éco-responsable financé par les éco-organismes (Ecosystem / Ecologic).',
    author: 'Eco-Repair France',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_qualirepar',
    category: 'compliance',
    hooks: ['filterTicketTotal', 'displayDevisSummary'],
    config: {
      partnerId: '',
      defaultConsolesBonus: 25,
      defaultSmartphonesBonus: 25,
      defaultLaptopsBonus: 50,
    },
  },
  {
    id: 'mod_webauthn',
    technicalName: 'savio_webauthn',
    name: 'FIDO2 / WebAuthn & Passkeys Security',
    version: '3.0.0',
    description: 'Authentification forte biométrique par empreinte / FaceID / clé physique de sécurité conforme NF525.',
    author: 'SecOps Division',
    enabled: true,
    isCore: true,
    source: 'core',
    installPath: '/modules/savio_webauthn',
    category: 'security',
    hooks: ['actionUserLogin', 'filterAuditLog'],
    config: {
      enforceForAdmins: false,
      allowTotpFallback: true,
      hstsEnabled: true,
    },
  },
  {
    id: 'mod_sms',
    technicalName: 'savio_sms',
    name: 'Passerelle SMS Notification Client',
    version: '1.5.3',
    description: 'Envoi automatique d\'un SMS de notification lors des changements d\'état (Diagnostic prêt, En attente accord, Matériel prêt).',
    author: 'Telecom Integrations',
    enabled: false,
    isCore: false,
    source: 'core',
    installPath: '/modules/savio_sms',
    category: 'notification',
    hooks: ['actionTicketStatusChanged'],
    config: {
      senderName: '',
      smsOnReady: true,
      smsOnEstimate: true,
    },
  },
];

export const INITIAL_Z_REPORT: DailyZReport = {
  id: `z_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}_01`,
  date: new Date().toISOString().slice(0, 10),
  openedAt: new Date().toISOString(),
  closedAt: '',
  cashierName: '',
  salesCount: 0,
  totalHT: 0,
  totalTVA: 0,
  totalTTC: 0,
  breakdownByPayment: {
    card: 0,
    cash: 0,
    transfer: 0,
  },
  tvaBreakdown: [],
  cashOpeningDrawer: 0,
  cashClosingExpected: 0,
  cashClosingActual: 0,
  discrepancy: 0,
  status: 'open',
};

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [];

export const INITIAL_TIIME_CONFIG: TiimeConfig = {
  apiKey: '',
  companyId: '',
  sandboxMode: false,
  defaultTvaRate: 20,
  syncOnTicketClosed: false,
  lastSyncTimestamp: undefined,
  status: 'disconnected',
};

export const INITIAL_INVOICES: Invoice[] = [];

export const INITIAL_DEVIS: StandaloneDevis[] = [];

export const INITIAL_CREDIT_NOTES: CreditNote[] = [];

export const INITIAL_VOUCHERS: Voucher[] = [];

export const INITIAL_AGENDA_EVENTS: AgendaEvent[] = [];

export const INITIAL_INTERVENTIONS: OnSiteIntervention[] = [];

export const INITIAL_WARRANTIES: WarrantyItem[] = [];

export const INITIAL_POLICE_REGISTER: PoliceRegisterEntry[] = [];
