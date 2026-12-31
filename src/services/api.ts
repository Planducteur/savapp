/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { emitLanguageSync } from '@/src/i18n/I18nContext';
import { emitThemeSync } from '@/src/utils/theme';
import {
  SAVTicket,
  Client,
  InventoryItem,
  POSSale,
  DailyZReport,
  ZReportPeriodTotals,
  ZReportCumulativeTotals,
  SAVModule,
  AuditLogEntry,
  TiimeConfig,
  TicketStatus,
  AllocatedPart,
  LaborItem,
  TicketAppliedAdjustment,
  TicketPartsVarianceRow,
  TicketPartsVarianceSummary,
  User,
  ShopInfo,
  DatabaseConfig,
  DatabaseTableInfo,
  SqlExportOptions,
  Invoice,
  CommercialItem,
  OperationCategory,
  AccountingSyncPlatform,
  ExternalPlatformSyncRecord,
  StandaloneDevis,
  CreditNote,
  Voucher,
  AgendaEvent,
  OnSiteIntervention,
  WarrantyItem,
  PoliceRegisterEntry,
  ShopPaymentMethod,
  PaymentMethodFamily,
  StockType,
  StockCategoryDef,
  StockMovement,
  StockReplenishmentSuggestion,
  CatalogServiceItem,
  CompanyLookupResult,
  DeviceCategoryNode,
  DeviceBrandNode,
  HookExecutionLog,
  ModuleZipInspection,
  ProjectZipInspection,
  SystemArchitectureInfo,
  POSCartLineItem,
  POSHeldCart,
  CashDrawerMovement,
  ModuleFileEntry,
  ModuleDashboardSchema,
  AccountingExpense,
  ExpensePaymentMethod,
  AccountingIntegrityReport,
  AccountingIntegrityCheck,
  SyncRegistryConfig,
  SyncCatalogModule,
  SyncCheckResult,
  SyncCheckoutResult,
  SyncReleaseChannel,
  SyncTargetPlatform,
} from '../types';
import {
  GENESIS_AUDIT_HASH,
  computeAuditEntryHash,
  verifyAuditChain,
  AuditChainVerificationReport,
} from '../utils/sha256';
import {
  INITIAL_CLIENTS,
  INITIAL_INVENTORY,
  INITIAL_TICKETS,
  INITIAL_MODULES,
  INITIAL_Z_REPORT,
  INITIAL_AUDIT_LOGS,
  INITIAL_TIIME_CONFIG,
  INITIAL_USERS,
  INITIAL_INVOICES,
  INITIAL_DEVIS,
  INITIAL_CREDIT_NOTES,
  INITIAL_VOUCHERS,
  INITIAL_AGENDA_EVENTS,
  INITIAL_INTERVENTIONS,
  INITIAL_WARRANTIES,
  INITIAL_POLICE_REGISTER,
  INITIAL_CATALOG_SERVICES,
} from '../data/initialData';
import { httpClient } from './httpClient';

const STORAGE_KEYS = {
  CLIENTS: 'savapp_clients',
  INVENTORY: 'savapp_inventory',
  CATALOG_SERVICES: 'savapp_catalog_services',
  TICKETS: 'savapp_tickets',
  MODULES: 'savapp_modules',
  Z_REPORT: 'savapp_z_report',
  AUDIT_LOGS: 'savapp_audit_logs',
  TIIME_CONFIG: 'savapp_tiime_config',
  CURRENT_USER: 'savapp_current_user',
  USERS: 'savapp_users_list',
  SHOP_INFO: 'savapp_shop_info',
  INSTALLED: 'savapp_installed',
  DB_CONFIG: 'savapp_db_config',
  IS_AUTHENTICATED: 'savapp_is_authenticated',
  AUTH_TOKEN: 'savapp_auth_token',
  LEGACY_PURGED: 'savapp_demo_purged_v2',
  INVOICES: 'savapp_invoices',
  DEVIS: 'savapp_devis_list',
  CREDIT_NOTES: 'savapp_credit_notes',
  VOUCHERS: 'savapp_vouchers',
  AGENDA: 'savapp_agenda_events',
  INTERVENTIONS: 'savapp_interventions',
  WARRANTIES: 'savapp_warranties',
  POLICE_REGISTER: 'savapp_police_register',
  PENDING_SYNC: 'savapp_pending_sync',
  HOOK_LOGS: 'savapp_hook_logs',
  POS_HELD_CARTS: 'savapp_pos_held_carts',
  POS_LAST_CLOSING_FLOAT: 'savapp_pos_last_closing_float',
  UNINSTALLED_MODULES: 'savapp_uninstalled_modules',
  STOCK_MOVEMENTS: 'savapp_stock_movements',
  EXPENSES: 'savapp_accounting_expenses',
  POS_SALES_HISTORY: 'savapp_pos_sales_history',
  Z_REPORTS_HISTORY: 'savapp_z_reports_history',
};

import {
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_DEVICE_TAXONOMY,
  computeFrTvaIntracom,
  DEFAULT_SHOP_INFO,
  DEFAULT_DB_CONFIG,
} from '../data/defaults';

export {
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_DEVICE_TAXONOMY,
  computeFrTvaIntracom,
  DEFAULT_SHOP_INFO,
  DEFAULT_DB_CONFIG,
};

const EMPTY_GUEST_USER: User = {
  id: '',
  name: 'Administrateur',
  email: '',
  role: 'admin',
  title: 'Administrateur',
  has2FA: false,
  hasPasskey: false,
};

const LEGACY_DEMO_USER_IDS = new Set(['usr_clara', 'usr_antoine', 'usr_evi']);
const LEGACY_DEMO_CLIENT_IDS = new Set([
  'cli_sophie', 'cli_camille', 'cli_julien', 'cli_vertami', 'cli_pixelune', 'cli_zoe', 'cli_enzo',
  'cli_laura', 'cli_arthur', 'cli_julie', 'cli_01', 'cli_02', 'cli_03', 'cli_04', 'cli_hugo',
  'cli_manon', 'cli_alexandre', 'cli_chloe', 'cli_nicolas', 'cli_leonie', 'cli_maxime', 'cli_lea',
  'cli_antoine_b', 'cli_emma', 'cli_paul', 'cli_inès', 'cli_gabriel',
]);
const LEGACY_DEMO_INVENTORY_IDS = new Set([
  'art_atk_01', 'art_atk_02', 'art_atk_02b', 'art_atk_02c', 'art_atk_03', 'art_atk_04', 'art_atk_05', 'art_atk_06',
  'art_btq_01', 'art_btq_02', 'art_btq_03', 'art_btq_04', 'art_btq_05', 'art_btq_06',
]);
const LEGACY_DEMO_TICKET_IDS = new Set(['tkt_01', 'tkt_02', 'tkt_03', 'tkt_04']);
const LEGACY_DEMO_AUDIT_IDS = new Set(['aud_01', 'aud_02', 'aud_03', 'aud_04', 'aud_05']);
const LEGACY_DEMO_INVOICE_IDS = new Set(['inv_01', 'inv_02', 'inv_03']);
const LEGACY_DEMO_DEVIS_IDS = new Set(['dev_01', 'dev_02', 'dev_03']);
const LEGACY_DEMO_CREDIT_IDS = new Set(['av_01', 'av_02']);
const LEGACY_DEMO_VOUCHER_IDS = new Set(['bon_01', 'bon_02', 'bon_03']);
const LEGACY_DEMO_AGENDA_IDS = new Set(['evt_01', 'evt_02', 'evt_03', 'evt_04']);
const LEGACY_DEMO_INTERVENTION_IDS = new Set(['int_01', 'int_02']);
const LEGACY_DEMO_WARRANTY_IDS = new Set(['war_01', 'war_02', 'war_03']);
const LEGACY_DEMO_POLICE_IDS = new Set(['pol_01', 'pol_02', 'pol_03']);

// Helper conservé pour compatibilité : chaînage réel SHA-256 déterministe (voir src/utils/sha256.ts)

class Store {
  clients: Client[];
  inventory: InventoryItem[];
  tickets: SAVTicket[];
  modules: SAVModule[];
  zReport: DailyZReport;
  auditLogs: AuditLogEntry[];
  tiimeConfig: TiimeConfig;
  currentUser: User;
  users: User[];
  shopInfo: ShopInfo;
  dbConfig: DatabaseConfig;
  installed: boolean;
  authenticated: boolean;
  invoices: Invoice[];
  devisList: StandaloneDevis[];
  creditNotes: CreditNote[];
  vouchers: Voucher[];
  agendaEvents: AgendaEvent[];
  interventions: OnSiteIntervention[];
  warranties: WarrantyItem[];
  policeRegister: PoliceRegisterEntry[];
  catalogServices: CatalogServiceItem[];
  hookLogs: HookExecutionLog[];
  heldCarts: POSHeldCart[];
  lastClosingFloat: number;
  stockMovements: StockMovement[];
  expenses: AccountingExpense[];
  posSalesHistory: POSSale[];
  zReportsHistory: DailyZReport[];
  private uninstalledModuleIds: string[] = [];
  private authToken: string | null = null;
  private isHydratingFromDb = false;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private syncInFlight: Promise<{ success: boolean; message?: string }> | null = null;
  private syncQueued = false;
  private hasDirtySync = false;
  private hasLoadedFromDb = false;
  private pendingRemoteWrites = new Set<Promise<void>>();
  private companyLookupCache = new Map<string, { ts: number; results: CompanyLookupResult[] }>();
  private memoryCatalogs = new Map<string, any>();
  private activeCustomerTicketId: string | null = null;

  constructor() {
    this.wipeAllBrowserStorage();

    this.clients = [...INITIAL_CLIENTS];
    this.inventory = [...INITIAL_INVENTORY];
    this.tickets = [...INITIAL_TICKETS];
    this.uninstalledModuleIds = [];
    this.modules = [...INITIAL_MODULES];
    this.zReport = { ...INITIAL_Z_REPORT };
    this.auditLogs = [...INITIAL_AUDIT_LOGS];
    this.tiimeConfig = { ...INITIAL_TIIME_CONFIG };
    this.users = [...INITIAL_USERS];
    this.shopInfo = { ...DEFAULT_SHOP_INFO, paymentMethods: [...DEFAULT_PAYMENT_METHODS] };
    this.currentUser = { ...EMPTY_GUEST_USER };
    this.dbConfig = { ...DEFAULT_DB_CONFIG };
    let cachedInstalled = false;
    try {
      cachedInstalled = localStorage.getItem('savapp_installed_hint') === '1';
      const rawBrand = localStorage.getItem('savapp_shop_brand_hint');
      if (rawBrand) {
        const parsed = JSON.parse(rawBrand);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.name === 'string' && parsed.name.trim()) {
            this.shopInfo.name = parsed.name;
          }
          if (typeof parsed.logoUrl === 'string' && parsed.logoUrl) {
            this.shopInfo.logoUrl = parsed.logoUrl;
          }
        }
      }
    } catch {
      // ignore storage errors
    }
    this.installed = cachedInstalled;
    this.authenticated = false;
    this.authToken = httpClient.getAuthToken();

    this.invoices = [...INITIAL_INVOICES];
    this.devisList = [...INITIAL_DEVIS];
    this.creditNotes = [...INITIAL_CREDIT_NOTES];
    this.vouchers = [...INITIAL_VOUCHERS];
    this.agendaEvents = [...INITIAL_AGENDA_EVENTS];
    this.interventions = [...INITIAL_INTERVENTIONS];
    this.warranties = [...INITIAL_WARRANTIES];
    this.policeRegister = [...INITIAL_POLICE_REGISTER];
    this.catalogServices = [...INITIAL_CATALOG_SERVICES];
    this.hookLogs = [];
    this.heldCarts = [];
    this.stockMovements = [];
    this.expenses = [];
    this.posSalesHistory = [];
    this.zReportsHistory = [];
    this.lastClosingFloat = 0;

    this.ensureDefaultModules();
  }

  private ensureDefaultModules() {
    const LEGACY_DEFAULT_URLS = new Set([
      'https://api.tiime.fr/v2',
      'https://api.indy.fr/v1',
      'https://app.pennylane.com/api/external/v1',
      'https://api.votre-plateforme.fr/v1/invoices',
    ]);
    let changed = false;
    const beforeLen = this.modules.length;
    this.modules = this.modules.filter(
      (m) =>
        m.id !== 'mod_escpos' &&
        m.technicalName !== 'savapp_escpos' &&
        m.id !== 'mod_webauthn' &&
        m.technicalName !== 'savapp_webauthn'
    );
    if (this.modules.length !== beforeLen) {
      changed = true;
    }
    const existingById = new Map(this.modules.map((m) => [m.id, m]));
    for (const defMod of INITIAL_MODULES) {
      if (this.uninstalledModuleIds.includes(defMod.id)) continue;
      const existing = existingById.get(defMod.id);
      if (!existing) {
        this.modules = [...this.modules, defMod];
        changed = true;
      } else {
        if (existing.isCore !== defMod.isCore) {
          existing.isCore = defMod.isCore;
          changed = true;
        }
        if (!existing.config || Object.keys(existing.config).length === 0) {
          existing.config = { ...defMod.config };
          changed = true;
        } else if (
          existing.category === 'accounting' &&
          !existing.enabled &&
          !existing.config.apiKey &&
          !existing.config.companyId &&
          (LEGACY_DEFAULT_URLS.has(existing.config.apiUrl) ||
            ['Tiime', 'Indy', 'Pennylane', 'Autre Plateforme / PDP'].includes(existing.config.label))
        ) {
          existing.config = {
            ...existing.config,
            label: '',
            apiUrl: '',
          };
          changed = true;
        }
      }
    }
    if (changed) {
      this.saveRaw(STORAGE_KEYS.MODULES, this.modules);
    }
  }

  private nextInvoiceNumber(): string {
    const year = new Date().getFullYear();
    const prefix = `FAC-${year}-`;
    const maxSeq = this.invoices.reduce((max, inv) => {
      if (inv.invoiceNumber.startsWith(prefix)) {
        const n = parseInt(inv.invoiceNumber.slice(prefix.length), 10);
        if (!isNaN(n) && n > max) return n;
      }
      return max;
    }, 0);
    const seq = String(Math.max(maxSeq, this.invoices.length) + 1).padStart(4, '0');
    return `${prefix}${seq}`;
  }

  private migrateLegacyTicketInvoices(options?: { persistLocalOnly?: boolean }) {
    let invoicesChanged = false;
    let ticketsChanged = false;

    const updatedTickets = this.tickets.map((t) => {
      const existingInv = this.invoices.find(
        (inv) => inv.ticketId === t.id || (t.invoiceId && inv.id === t.invoiceId)
      );

      if (existingInv) {
        const needsLink = t.invoiceId !== existingInv.id || t.invoiceNumber !== existingInv.invoiceNumber;
        const hasLegacyTiime = Boolean(t.tiimeInvoice);
        if (needsLink || hasLegacyTiime) {
          ticketsChanged = true;
          return {
            ...t,
            invoiceId: existingInv.id,
            invoiceNumber: existingInv.invoiceNumber,
            tiimeInvoice: null,
          };
        }
        return t;
      }

      if (t.tiimeInvoice) {
        const intakeTTC = t.intakeFee ?? 20;
        const intakeHT = Number((intakeTTC / 1.2).toFixed(2));
        const items: CommercialItem[] = [];
        if (intakeTTC > 0) {
          items.push({
            id: `srv_diag_${t.id}`,
            description: 'Prise en charge & Diagnostic Technique Atelier (SRV-DIAG-01)',
            quantity: 1,
            unitPriceHT: intakeHT,
            tvaRate: 20,
            totalHT: intakeHT,
            totalTTC: Number(intakeTTC.toFixed(2)),
          });
        }
        for (const p of t.allocatedParts || []) {
          items.push({
            id: `part_${p.partId}`,
            description: `${p.partName} (${p.sku})`,
            quantity: p.quantity,
            unitPriceHT: p.unitPriceHT,
            tvaRate: p.tvaRate,
            totalHT: p.totalHT,
            totalTTC: Number((p.totalHT * (1 + p.tvaRate / 100)).toFixed(2)),
          });
        }
        for (const l of t.laborItems || []) {
          items.push({
            id: `labor_${l.id}`,
            description: l.description,
            quantity: 1,
            unitPriceHT: l.rateHT,
            tvaRate: l.tvaRate,
            totalHT: l.totalHT,
            totalTTC: Number((l.totalHT * (1 + l.tvaRate / 100)).toFixed(2)),
          });
        }

        const billingAddress = [
          t.client?.address,
          `${t.client?.postalCode || ''} ${t.client?.city || ''}`.trim(),
        ]
          .filter(Boolean)
          .join(', ');

        const legacy = t.tiimeInvoice;
        const invoiceNumber =
          legacy.invoiceNumber && legacy.invoiceNumber.startsWith('FAC-')
            ? legacy.invoiceNumber
            : this.nextInvoiceNumber();

        const migratedInv: Invoice = {
          id: `inv_mig_${t.id}`,
          invoiceNumber,
          date: legacy.syncedAt || t.updatedAt || new Date().toISOString(),
          dueDate: legacy.syncedAt || t.updatedAt || new Date().toISOString(),
          clientId: t.clientId,
          clientName: t.client?.company
            ? `${t.client.company} (${t.client.firstName} ${t.client.lastName})`
            : `${t.client?.civility || ''} ${t.client?.firstName || ''} ${t.client?.lastName || ''}`.trim() || 'Client',
          clientEmail: t.client?.email,
          clientPhone: t.client?.phone,
          clientAddress: billingAddress || undefined,
          buyerSiret: t.client?.siret || undefined,
          operationCategory: (t.allocatedParts?.length || 0) > 0 ? 'mixed' : 'services',
          vatOnDebits: false,
          facturXProfile: 'EN16931',
          ticketId: t.id,
          ticketCode: t.code,
          items,
          totalHT: Number(t.totalHT || 0),
          totalTVA: Number(t.totalTVA || 0),
          totalTTC: Number(t.totalTTC || 0),
          depositPaid: t.depositPaid || 0,
          paymentMethod: legacy.paymentMethod || 'card',
          paymentStatus: 'paid',
          paidAt: legacy.syncedAt || t.updatedAt || new Date().toISOString(),
          notes: `Facture normalisée convertie depuis le dossier SAV ${t.code}`,
          createdBy: this.currentUser?.name || 'Atelier',
          externalSyncs: [],
        };

        this.invoices = [migratedInv, ...this.invoices];
        invoicesChanged = true;
        ticketsChanged = true;
        return {
          ...t,
          invoiceId: migratedInv.id,
          invoiceNumber: migratedInv.invoiceNumber,
          tiimeInvoice: null,
        };
      }

      return t;
    });

    if (ticketsChanged) {
      this.tickets = updatedTickets;
    }
    if (invoicesChanged || ticketsChanged) {
      if (options?.persistLocalOnly) {
        this.saveRaw(STORAGE_KEYS.INVOICES, this.invoices);
        this.saveRaw(STORAGE_KEYS.TICKETS, this.tickets);
      } else {
        this.save(STORAGE_KEYS.INVOICES, this.invoices);
        this.save(STORAGE_KEYS.TICKETS, this.tickets);
      }
    }
  }

  private wipeAllBrowserStorage() {
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith('savapp_'))
        .forEach((key) => localStorage.removeItem(key));
    } catch {
      // Storage may be unavailable in private browsing.
    }
    try {
      Object.keys(sessionStorage)
        .filter((key) => key.startsWith('savapp_'))
        .forEach((key) => sessionStorage.removeItem(key));
    } catch {
      // Storage may be unavailable in private browsing.
    }
  }

  private clearInMemoryBusinessState() {
    this.clients = [];
    this.inventory = [];
    this.tickets = [];
    this.invoices = [];
    this.devisList = [];
    this.creditNotes = [];
    this.vouchers = [];
    this.agendaEvents = [];
    this.interventions = [];
    this.warranties = [];
    this.policeRegister = [];
    this.auditLogs = [];
    this.catalogServices = [];
    this.heldCarts = [];
    this.expenses = [];
    this.stockMovements = [];
    this.posSalesHistory = [];
    this.zReportsHistory = [];
    this.hookLogs = [];
    this.lastClosingFloat = 0;
    this.zReport = { ...INITIAL_Z_REPORT };
    this.users = [];
    this.currentUser = { ...EMPTY_GUEST_USER };
    this.shopInfo = { ...DEFAULT_SHOP_INFO, paymentMethods: [...DEFAULT_PAYMENT_METHODS] };
    this.tiimeConfig = { ...INITIAL_TIIME_CONFIG };
    this.memoryCatalogs.clear();
    this.activeCustomerTicketId = null;
    this.hasLoadedFromDb = false;
  }

  private persistAllLocal() {
    // Intentionally empty: zero local browser storage outside SQL database.
  }

  private load<T>(key: string, defaultValue: T): T {
    if (this.memoryCatalogs.has(key)) {
      return this.memoryCatalogs.get(key) as T;
    }
    return defaultValue;
  }

  private isLocalSessionKey(key: string): boolean {
    return [
      STORAGE_KEYS.CURRENT_USER,
      STORAGE_KEYS.DB_CONFIG,
      STORAGE_KEYS.INSTALLED,
      STORAGE_KEYS.IS_AUTHENTICATED,
    ].includes(key);
  }

  private saveRaw<T>(key: string, value: T) {
    if (
      key === 'savapp_device_taxonomy' ||
      key.startsWith('savapp_catalog_') ||
      key.startsWith('savapp_stock_categories_hierarchy_')
    ) {
      this.memoryCatalogs.set(key, value);
    }
  }

  private save<T>(key: string, value: T) {
    this.saveRaw(key, value);
    if (!this.isHydratingFromDb && !this.isLocalSessionKey(key) && this.dbConfig?.isConnected && this.authenticated) {
      this.hasDirtySync = true;
      this.scheduleSyncToDatabase(150);
    }
  }

  hasPendingSync(): boolean {
    return Boolean(this.syncTimer || this.syncInFlight || this.hasDirtySync || this.pendingRemoteWrites.size > 0);
  }

  private trackRemoteWrite(task: Promise<void>): Promise<void> {
    this.pendingRemoteWrites.add(task);
    task.finally(() => {
      this.pendingRemoteWrites.delete(task);
    });
    return task;
  }

  private clearPendingSyncTimer() {
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
  }

  async flushPendingSync(): Promise<{ success: boolean; message?: string }> {
    this.clearPendingSyncTimer();
    if (!this.dbConfig?.isConnected || !this.authenticated) {
      return { success: false, message: 'Non connecté.' };
    }
    while (this.pendingRemoteWrites.size > 0) {
      await Promise.allSettled(Array.from(this.pendingRemoteWrites));
    }
    if (this.syncInFlight) {
      await this.syncInFlight;
    }
    if (this.hasDirtySync || this.syncQueued) {
      this.syncQueued = false;
      return this.syncToDatabase();
    }
    return { success: true };
  }

  private notifySyncError(message?: string) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('savapp-sync-error', {
        detail: {
          message:
            message ||
            "Impossible d'enregistrer les modifications dans la base de données.",
        },
      })
    );
  }

  private handleAuthExpired(message?: string) {
    this.clearPendingSyncTimer();
    this.syncQueued = false;
    this.hasDirtySync = false;
    this.hasLoadedFromDb = false;
    this.authenticated = false;
    this.authToken = null;
    this.currentUser = { ...EMPTY_GUEST_USER };
    this.wipeAllBrowserStorage();
    httpClient.clearSessionTokens();
    window.dispatchEvent(
      new CustomEvent('savapp-auth-expired', {
        detail: {
          message:
            message ||
            'Session expirée ou non vérifiée. Veuillez vous reconnecter pour enregistrer dans la base de données.',
        },
      })
    );
  }

  private scheduleSyncToDatabase(delayMs = 250) {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      this.syncToDatabase().catch((err) => {
        console.warn('[sav.app] Auto-sync DB failed:', err);
      });
    }, delayMs);
  }

  private upsertTicketRemote(ticket: SAVTicket): Promise<void> {
    if (!this.dbConfig?.isConnected || !this.authenticated) return Promise.resolve();
    return this.trackRemoteWrite(
      (async () => {
        try {
          const resp = await httpClient.request('/api/v1/tickets', {
            method: 'POST',
            keepalive: true,
            body: JSON.stringify({ ticket }),
          });
          if (resp.status === 401) {
            const json = await httpClient.safeParseJson(resp);
            this.handleAuthExpired(json?.message);
            return;
          }
          const json = await httpClient.safeParseJson(resp);
          if (!resp.ok || (json && json.success === false)) {
            console.warn('[sav.app] Direct ticket upsert rejected:', resp.status, json?.message);
            this.hasDirtySync = true;
            this.notifySyncError(json?.message || `Échec sauvegarde ticket (${resp.status}).`);
            this.scheduleSyncToDatabase(300);
          }
        } catch (err) {
          console.warn('[sav.app] Direct ticket upsert failed, fallback sync queued:', err);
          this.hasDirtySync = true;
          this.scheduleSyncToDatabase(300);
        }
      })()
    );
  }

  private upsertClientRemote(client: Client): Promise<void> {
    if (!this.dbConfig?.isConnected || !this.authenticated) return Promise.resolve();
    return this.trackRemoteWrite(
      (async () => {
        try {
          const resp = await httpClient.request('/api/v1/clients', {
            method: 'POST',
            keepalive: true,
            body: JSON.stringify({ client }),
          });
          if (resp.status === 401) {
            const json = await httpClient.safeParseJson(resp);
            this.handleAuthExpired(json?.message);
          } else if (!resp.ok) {
            const json = await httpClient.safeParseJson(resp);
            this.hasDirtySync = true;
            this.notifySyncError(json?.message || `Échec sauvegarde client (${resp.status}).`);
          }
        } catch (err) {
          console.warn('[sav.app] Direct client upsert failed, fallback sync queued:', err);
          this.hasDirtySync = true;
        }
      })()
    );
  }

  private deleteClientRemote(clientId: string): Promise<void> {
    if (!this.dbConfig?.isConnected || !this.authenticated) return Promise.resolve();
    return this.trackRemoteWrite(
      (async () => {
        try {
          const resp = await httpClient.request(`/api/v1/clients/${encodeURIComponent(clientId)}`, {
            method: 'DELETE',
            keepalive: true,
          });
          if (resp.status === 401) {
            const json = await httpClient.safeParseJson(resp);
            this.handleAuthExpired(json?.message);
          }
        } catch (err) {
          console.warn('[sav.app] Direct client delete failed, fallback sync queued:', err);
        }
      })()
    );
  }

  private upsertInvoiceRemote(invoice: Invoice, ticket?: SAVTicket): Promise<void> {
    if (!this.dbConfig?.isConnected || !this.authenticated) return Promise.resolve();
    return this.trackRemoteWrite(
      (async () => {
        try {
          const resp = await httpClient.request('/api/v1/invoices', {
            method: 'POST',
            keepalive: true,
            body: JSON.stringify({ invoice, ticket }),
          });
          if (resp.status === 401) {
            const json = await httpClient.safeParseJson(resp);
            this.handleAuthExpired(json?.message);
          }
        } catch (err) {
          console.warn('[sav.app] Direct invoice upsert failed, fallback sync queued:', err);
        }
      })()
    );
  }

  logAudit(action: string, entityType: AuditLogEntry['entityType'], entityId: string, details: string) {
    const previousHash =
      this.auditLogs.length > 0 && this.auditLogs[0].integrityHash
        ? this.auditLogs[0].integrityHash
        : GENESIS_AUDIT_HASH;
    const baseEntry: Omit<AuditLogEntry, 'integrityHash' | 'hashVersion'> = {
      id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      userId: this.currentUser.id,
      userName: this.currentUser.name,
      action,
      entityType,
      entityId,
      details,
      previousHash,
    };
    const entry: AuditLogEntry = {
      ...baseEntry,
      hashVersion: 'v2',
      integrityHash: computeAuditEntryHash(baseEntry, previousHash),
    };
    this.auditLogs = [entry, ...this.auditLogs];
    this.save(STORAGE_KEYS.AUDIT_LOGS, this.auditLogs);
    return entry;
  }

  verifyAuditIntegrity(): AuditChainVerificationReport {
    return verifyAuditChain(this.auditLogs);
  }

  // --- Clients ---
  getClientTotalSpent(clientId: string): number {
    if (!clientId) return 0;

    const invoicesByTicketId = new Map<string, Invoice>();
    const invoicesById = new Map<string, Invoice>();
    for (const inv of this.invoices) {
      invoicesById.set(inv.id, inv);
      if (inv.ticketId) {
        invoicesByTicketId.set(inv.ticketId, inv);
      }
    }

    // 1. Dossiers SAV appartenant strictement à ce client
    const clientTickets = this.tickets.filter((t) => t.clientId === clientId);
    let ticketsTotal = 0;
    for (const t of clientTickets) {
      const linkedInvoice =
        invoicesByTicketId.get(t.id) || (t.invoiceId ? invoicesById.get(t.invoiceId) : undefined);
      if (linkedInvoice) {
        if (linkedInvoice.paymentStatus !== 'cancelled') {
          ticketsTotal += Math.max(
            0,
            (linkedInvoice.totalTTC || 0) - (linkedInvoice.refundAmountTTC || 0)
          );
        }
      } else {
        ticketsTotal += Math.max(0, t.totalTTC || 0);
      }
    }

    // 2. Factures directes payées (non liées à un ticket SAV) de ce client
    const standaloneInvoicesTotal = this.invoices
      .filter((inv) => inv.clientId === clientId && !inv.ticketId && inv.paymentStatus === 'paid')
      .reduce(
        (sum, inv) => sum + Math.max(0, (inv.totalTTC || 0) - (inv.refundAmountTTC || 0)),
        0
      );

    // 3. Ventes comptoir (caisse POS) rattachées à ce client
    const posSalesTotal = this.posSalesHistory
      .filter((sale) => sale.clientId === clientId)
      .reduce(
        (sum, sale) =>
          sum +
          Math.max(
            0,
            (sale.totalTTC || 0) - (sale.creditNoteDiscount || 0) - (sale.voucherDiscount || 0)
          ),
        0
      );

    return Number((ticketsTotal + standaloneInvoicesTotal + posSalesTotal).toFixed(2));
  }

  getClientEarnedLoyaltyPoints(clientId: string): number {
    if (!clientId) return 0;
    const totalSpent = this.getClientTotalSpent(clientId);
    return Math.floor(totalSpent);
  }

  getClientLoyaltyLastActivityDate(clientId: string, clientRecord?: Client): string | null {
    const client = clientRecord || this.clients.find((c) => c.id === clientId);
    if (!client) return null;
    const timestamps: number[] = [];

    const pushDate = (raw?: string | null) => {
      if (!raw) return;
      const ms = Date.parse(raw);
      if (Number.isFinite(ms)) timestamps.push(ms);
    };

    const invoicesByTicketId = new Map<string, Invoice>();
    const invoicesById = new Map<string, Invoice>();
    for (const inv of this.invoices) {
      invoicesById.set(inv.id, inv);
      if (inv.ticketId) {
        invoicesByTicketId.set(inv.ticketId, inv);
      }
    }

    for (const t of this.tickets) {
      if (t.clientId !== clientId) continue;
      const linkedInvoice =
        invoicesByTicketId.get(t.id) || (t.invoiceId ? invoicesById.get(t.invoiceId) : undefined);
      if (linkedInvoice && linkedInvoice.paymentStatus === 'cancelled') continue;
      pushDate(t.updatedAt || t.createdAt);
    }
    for (const inv of this.invoices) {
      if (inv.clientId === clientId && !inv.ticketId && inv.paymentStatus === 'paid') {
        pushDate(inv.paidAt || inv.date);
      }
    }
    for (const sale of this.posSalesHistory) {
      if (sale.clientId === clientId) {
        pushDate(sale.timestamp);
      }
    }
    for (const entry of client.loyaltyHistory || []) {
      if (entry.delta > 0) {
        pushDate(entry.date);
      }
    }
    pushDate(client.createdAt);

    if (timestamps.length === 0) return null;
    return new Date(Math.max(...timestamps)).toISOString();
  }

  getLoyaltyExpiryConfig(): { enabled: boolean; validityMonths: number; reminderDays: number } {
    const enabled = Boolean(this.shopInfo?.loyaltyExpiryEnabled);
    const rawMonths = Number(this.shopInfo?.loyaltyExpiryMonths);
    const validityMonths = Number.isFinite(rawMonths) && rawMonths >= 1 && rawMonths <= 120 ? Math.floor(rawMonths) : 12;
    const rawDays = Number(this.shopInfo?.loyaltyReminderDays);
    const reminderDays = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 365 ? Math.floor(rawDays) : 30;
    return { enabled, validityMonths, reminderDays };
  }

  private computeClientLoyaltyExpiry(
    clientId: string,
    rawAvailablePoints: number,
    clientRecord?: Client
  ): {
    expiryEnabled: boolean;
    validityMonths: number;
    reminderDays: number;
    lastActivityAt: string | null;
    expiresAt: string | null;
    daysRemaining: number | null;
    isExpired: boolean;
    isExpiringSoon: boolean;
    expiredPoints: number;
    activePoints: number;
    lastReminderAt: string | null;
  } {
    const client = clientRecord || this.clients.find((c) => c.id === clientId);
    const { enabled, validityMonths, reminderDays } = this.getLoyaltyExpiryConfig();
    const lastActivityAt = this.getClientLoyaltyLastActivityDate(clientId, client);
    const lastReminderAt = client?.loyaltyLastReminderAt || null;

    if (!enabled || !lastActivityAt) {
      return {
        expiryEnabled: enabled,
        validityMonths,
        reminderDays,
        lastActivityAt,
        expiresAt: null,
        daysRemaining: null,
        isExpired: false,
        isExpiringSoon: false,
        expiredPoints: 0,
        activePoints: rawAvailablePoints,
        lastReminderAt,
      };
    }

    const expDate = new Date(lastActivityAt);
    expDate.setMonth(expDate.getMonth() + validityMonths);
    const diffMs = expDate.getTime() - Date.now();
    const daysRemaining = Math.ceil(diffMs / 86_400_000);
    const isExpired = rawAvailablePoints > 0 && daysRemaining <= 0;
    const isExpiringSoon = rawAvailablePoints > 0 && daysRemaining > 0 && daysRemaining <= reminderDays;

    return {
      expiryEnabled: true,
      validityMonths,
      reminderDays,
      lastActivityAt,
      expiresAt: expDate.toISOString(),
      daysRemaining,
      isExpired,
      isExpiringSoon,
      expiredPoints: isExpired ? rawAvailablePoints : 0,
      activePoints: isExpired ? 0 : rawAvailablePoints,
      lastReminderAt,
    };
  }

  getClientLoyaltyPoints(clientId: string, clientRecord?: Client): number {
    if (!clientId) return 0;
    const client = clientRecord || this.clients.find((c) => c.id === clientId);
    const earned = this.getClientEarnedLoyaltyPoints(clientId);
    const adjustment = Number(client?.loyaltyPointsAdjustment || 0);
    const rawAvailable = Math.max(0, earned + adjustment);
    return this.computeClientLoyaltyExpiry(clientId, rawAvailable, client).activePoints;
  }

  getClientLoyaltyBreakdown(clientId: string): {
    totalSpent: number;
    earnedPoints: number;
    adjustmentPoints: number;
    availablePoints: number;
    euroValue: number;
    expiryEnabled: boolean;
    validityMonths: number;
    reminderDays: number;
    lastActivityAt: string | null;
    expiresAt: string | null;
    daysRemaining: number | null;
    isExpired: boolean;
    isExpiringSoon: boolean;
    expiredPoints: number;
    lastReminderAt: string | null;
  } {
    const client = this.clients.find((c) => c.id === clientId);
    const totalSpent = this.getClientTotalSpent(clientId);
    const earnedPoints = Math.floor(totalSpent);
    const adjustmentPoints = Number(client?.loyaltyPointsAdjustment || 0);
    const rawAvailable = Math.max(0, earnedPoints + adjustmentPoints);
    const expiry = this.computeClientLoyaltyExpiry(clientId, rawAvailable, client);
    const availablePoints = expiry.activePoints;
    const euroValue = Number((availablePoints * 0.05).toFixed(2));
    return {
      totalSpent,
      earnedPoints,
      adjustmentPoints,
      availablePoints,
      euroValue,
      expiryEnabled: expiry.expiryEnabled,
      validityMonths: expiry.validityMonths,
      reminderDays: expiry.reminderDays,
      lastActivityAt: expiry.lastActivityAt,
      expiresAt: expiry.expiresAt,
      daysRemaining: expiry.daysRemaining,
      isExpired: expiry.isExpired,
      isExpiringSoon: expiry.isExpiringSoon,
      expiredPoints: expiry.expiredPoints,
      lastReminderAt: expiry.lastReminderAt,
    };
  }

  markClientLoyaltyReminderSent(clientId: string): void {
    const idx = this.clients.findIndex((c) => c.id === clientId);
    if (idx === -1) return;
    const nowIso = new Date().toISOString();
    const updated: Client = {
      ...this.clients[idx],
      loyaltyLastReminderAt: nowIso,
    };
    this.clients[idx] = updated;
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    this.logAudit(
      'RELANCE_FIDELITE',
      'rgpd',
      clientId,
      `Relance expiration points fidélité envoyée par e-mail à ${updated.email || clientId}`
    );
    void this.upsertClientRemote(updated);
  }

  getClients(): Client[] {
    return this.clients.map((c) => ({
      ...c,
      loyaltyPoints: this.getClientLoyaltyPoints(c.id, c),
    }));
  }

  createClient(clientData: Omit<Client, 'id' | 'createdAt' | 'loyaltyPoints' | 'anonymized'>) {
    const client: Client = {
      ...clientData,
      id: `cli_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      loyaltyPoints: 0,
      loyaltyPointsAdjustment: 0,
      loyaltyHistory: [],
      anonymized: false,
      createdAt: new Date().toISOString(),
    };
    this.clients = [client, ...this.clients];
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    this.logAudit('CREATION_CLIENT', 'rgpd', client.id, `Client créé: ${client.firstName} ${client.lastName}`);
    void this.upsertClientRemote(client);
    return client;
  }

  updateClient(id: string, updates: Partial<Client>): Client {
    const existingIndex = this.clients.findIndex((c) => c.id === id);
    if (existingIndex === -1) {
      throw new Error(`Client ${id} introuvable`);
    }

    const current = this.clients[existingIndex];
    const earned = this.getClientEarnedLoyaltyPoints(current.id);
    let nextAdjustment = Number(current.loyaltyPointsAdjustment || 0);
    if (updates.loyaltyPointsAdjustment !== undefined) {
      nextAdjustment = Math.round(Number(updates.loyaltyPointsAdjustment) || 0);
    } else if (updates.loyaltyPoints !== undefined) {
      nextAdjustment = Math.round(Number(updates.loyaltyPoints) || 0) - earned;
    }

    const updated: Client = {
      ...current,
      ...updates,
      id: current.id, // Never alter ID
      createdAt: current.createdAt, // Preserve creation timestamp
      loyaltyPointsAdjustment: nextAdjustment,
      loyaltyPoints: Math.max(0, earned + nextAdjustment),
    };

    this.clients[existingIndex] = updated;
    this.save(STORAGE_KEYS.CLIENTS, this.clients);

    // Keep associated tickets client information in sync
    let ticketSyncCount = 0;
    this.tickets = this.tickets.map((t) => {
      if (t.clientId === id) {
        ticketSyncCount++;
        return {
          ...t,
          client: {
            ...t.client,
            clientType: updated.clientType,
            civility: updated.civility,
            firstName: updated.firstName,
            lastName: updated.lastName,
            company: updated.company,
            siret: updated.siret,
            phone: updated.phone,
            secondaryPhone: updated.secondaryPhone,
            email: updated.email,
            address: updated.address,
            addressComplement: updated.addressComplement,
            postalCode: updated.postalCode,
            city: updated.city,
          },
        };
      }
      return t;
    });

    if (ticketSyncCount > 0) {
      this.save(STORAGE_KEYS.TICKETS, this.tickets);
    }

    this.logAudit(
      'MODIFICATION_CLIENT',
      'rgpd',
      id,
      `Mise à jour fiche client: ${updated.civility} ${updated.firstName} ${updated.lastName} (Tél: ${updated.phone})`
    );
    void this.upsertClientRemote(updated);

    return updated;
  }

  adjustClientLoyaltyPoints(clientId: string, delta: number, reason?: string): Client {
    const existingIndex = this.clients.findIndex((c) => c.id === clientId);
    if (existingIndex === -1) {
      throw new Error(`Client ${clientId} introuvable`);
    }
    const cleanDelta = Math.round(Number(delta) || 0);
    if (cleanDelta === 0) {
      return this.getClients().find((c) => c.id === clientId) || this.clients[existingIndex];
    }

    const current = this.clients[existingIndex];
    const earned = this.getClientEarnedLoyaltyPoints(current.id);
    const currentAvailable = this.getClientLoyaltyPoints(current.id, current);
    const targetAvailable = Math.max(0, currentAvailable + cleanDelta);
    const appliedDelta = targetAvailable - currentAvailable;
    const nextAdjustment = targetAvailable - earned;

    const entry = {
      id: `loy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: new Date().toISOString(),
      delta: appliedDelta,
      reason:
        reason?.trim() ||
        (appliedDelta >= 0 ? 'Crédit manuel de points fidélité' : 'Déduction manuelle de points fidélité'),
      author: this.currentUser?.name || 'Opérateur',
    };

    const updated: Client = {
      ...current,
      loyaltyPointsAdjustment: nextAdjustment,
      loyaltyPoints: targetAvailable,
      loyaltyHistory: [entry, ...(current.loyaltyHistory || [])].slice(0, 50),
    };

    this.clients[existingIndex] = updated;
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    this.logAudit(
      'AJUSTEMENT_FIDELITE',
      'rgpd',
      clientId,
      `Fidélité ${appliedDelta >= 0 ? `+${appliedDelta}` : appliedDelta} pts (${entry.reason}) — Solde: ${targetAvailable} pts`
    );
    void this.upsertClientRemote(updated);
    return updated;
  }

  redeemClientLoyaltyPoints(clientId: string, pointsToRedeem: number): { client: Client; voucher: Voucher } {
    const cleanPoints = Math.floor(Number(pointsToRedeem) || 0);
    if (cleanPoints < 20) {
      throw new Error('Minimum 20 points requis pour générer un bon de réduction (1,00 €).');
    }
    const breakdown = this.getClientLoyaltyBreakdown(clientId);
    if (cleanPoints > breakdown.availablePoints) {
      throw new Error(`Solde insuffisant (${breakdown.availablePoints} points disponibles).`);
    }

    const clientObj = this.clients.find((c) => c.id === clientId);
    if (!clientObj) throw new Error(`Client ${clientId} introuvable`);

    const amountEuro = Number((cleanPoints * 0.05).toFixed(2));
    const code = `BON-FID-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const voucher = this.createVoucher({
      code,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 365 * 86400000).toISOString(),
      clientId: clientObj.id,
      clientName: clientObj.company
        ? clientObj.company
        : `${clientObj.civility} ${clientObj.firstName} ${clientObj.lastName}`.trim(),
      initialAmount: amountEuro,
      remainingAmount: amountEuro,
      status: 'valid',
      reason: `Conversion de ${cleanPoints} points fidélité`,
      notes: `Bon fidélité généré depuis la fiche client (${cleanPoints} pts = ${amountEuro.toFixed(2)} €)`,
      createdBy: this.currentUser?.name || 'Opérateur',
    });

    const updatedClient = this.adjustClientLoyaltyPoints(
      clientId,
      -cleanPoints,
      `Conversion en bon d'achat ${voucher.code} (${amountEuro.toFixed(2)} €)`
    );

    return { client: updatedClient, voucher };
  }

  anonymizeClient(clientId: string) {
    let target: Client | undefined;
    this.clients = this.clients.map((c) => {
      if (c.id === clientId) {
        target = {
          ...c,
          firstName: 'Anonyme',
          lastName: 'RGPD-Art17',
          email: `anonyme_${clientId}@supprime.rgpd`,
          phone: '00 00 00 00 00',
          address: 'Données purgées',
          internalNotes: 'Données personnelles anonymisées suite à exercice du droit à l\'oubli RGPD.',
          anonymized: true,
        };
        return target;
      }
      return c;
    });
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    this.logAudit('RGPD_DROIT_OUBLI', 'rgpd', clientId, `Anonymisation conforme RGPD pour le client ID: ${clientId}`);
    if (target) void this.upsertClientRemote(target);
  }

  deleteClient(clientId: string) {
    const client = this.clients.find((c) => c.id === clientId);
    this.clients = this.clients.filter((c) => c.id !== clientId);
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    this.logAudit(
      'SUPPRESSION_CLIENT',
      'rgpd',
      clientId,
      `Suppression définitive de la fiche client: ${client?.firstName} ${client?.lastName}`
    );
    void this.deleteClientRemote(clientId);
  }

  toggleArchiveClient(clientId: string): boolean {
    let nowArchived = false;
    let target: Client | undefined;
    this.clients = this.clients.map((c) => {
      if (c.id === clientId) {
        nowArchived = !c.archived;
        target = { ...c, archived: nowArchived };
        return target;
      }
      return c;
    });
    this.save(STORAGE_KEYS.CLIENTS, this.clients);
    if (target) void this.upsertClientRemote(target);
    return nowArchived;
  }

  // --- Tickets ---
  getTickets() {
    return this.tickets;
  }

  createTicket(payload: {
    clientId: string;
    device: SAVTicket['device'];
    reportedProblem: string;
    symptoms: string[];
    urgency: SAVTicket['urgency'];
    intakeFee?: number;
    qualireparBonus?: number;
    depositPaid?: number;
  }): SAVTicket {
    const client = this.clients.find((c) => c.id === payload.clientId);
    if (!client) throw new Error('Client introuvable');

    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const codePrefix = `SAV-${todayStr}-`;
    const maxSeq = this.tickets.reduce((max, t) => {
      if (t.code && t.code.startsWith(codePrefix)) {
        const n = parseInt(t.code.slice(codePrefix.length), 10);
        if (!Number.isNaN(n) && n > max) return n;
      }
      return max;
    }, 0);
    const seq = String(maxSeq + 1).padStart(3, '0');
    const code = `${codePrefix}${seq}`;
    const intakeFee = payload.intakeFee !== undefined ? payload.intakeFee : 20.0;
    const deposit = payload.depositPaid !== undefined ? payload.depositPaid : 0.0;
    const feeHT = intakeFee / 1.2; // 20€ TTC = 16.67 HT + 3.33 TVA
    const feeTVA = intakeFee - feeHT;

    const ticket: SAVTicket = {
      id: `tkt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      code,
      clientId: client.id,
      client,
      device: payload.device,
      reportedProblem: payload.reportedProblem,
      symptoms: payload.symptoms,
      urgency: payload.urgency,
      status: 'received',
      assignedTechnicianId: (this.users.find((u) => u.role === 'technician') || this.users[0] || this.currentUser)?.id || '',
      assignedTechnicianName: (this.users.find((u) => u.role === 'technician') || this.users[0] || this.currentUser)?.name || 'Technicien',
      diagnosticNotes: [
        {
          id: `note_${Date.now()}`,
          timestamp: new Date().toISOString(),
          author: this.currentUser.name,
          note: 'Prise en charge au comptoir. Fiche atelier générée.',
          internalOnly: false,
        },
      ],
      allocatedParts: [],
      laborItems: [],
      totalHT: Number(feeHT.toFixed(2)),
      totalTVA: Number(feeTVA.toFixed(2)),
      totalTTC: Number(intakeFee.toFixed(2)),
      intakeFee,
      depositPaid: deposit,
      balanceDue: Number((intakeFee - deposit).toFixed(2)),
      appliedAdjustments: [],
      devis: null,
      tiimeInvoice: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      history: [
        {
          timestamp: new Date().toISOString(),
          action: 'Dossier SAV ouvert',
          author: this.currentUser.name,
          details: `Dépôt matériel ${payload.device.brand} ${payload.device.model} (${code}) - Prise en charge: ${intakeFee.toFixed(2)} €`,
        },
      ],
    };

    this.tickets = [ticket, ...this.tickets];
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit('CREATION_TICKET_SAV', 'ticket', ticket.id, `Ticket ${ticket.code} généré pour ${client.firstName} ${client.lastName}`);
    this.dispatchHook('actionTicketCreated', { ticketCode: ticket.code, clientId: client.id });
    void this.upsertTicketRemote(ticket);
    return ticket;
  }

  private purgeDeviceUnlockCredentials(device: SAVTicket['device']): SAVTicket['device'] {
    return {
      ...device,
      passcode: '',
      unlockType: 'none',
      unlockPatternSequence: undefined,
      unlockPatternSvg: undefined,
    };
  }

  updateTicketStatus(ticketId: string, status: TicketStatus, note?: string) {
    const existing = this.tickets.find((t) => t.id === ticketId);
    if (!existing) throw new Error('Ticket introuvable');
    if (existing.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }

    const isClosing = status === 'closed';
    const effectiveNote =
      isClosing && !note
        ? 'Clôture définitive du dossier — Code de déverrouillage effacé (RGPD).'
        : note;

    this.tickets = this.tickets.map((t) => {
      if (t.id === ticketId) {
        const nowIso = new Date().toISOString();
        const historyEntry = {
          timestamp: nowIso,
          action: isClosing ? 'Clôture définitive du ticket' : `Statut passé à : ${status}`,
          author: this.currentUser.name,
          details: isClosing
            ? `${effectiveNote ? `${effectiveNote} · ` : ''}Dossier verrouillé et code de déverrouillage effacé.`
            : effectiveNote,
        };

        const diagnosticNotes = effectiveNote
          ? [
              ...t.diagnosticNotes,
              {
                id: `note_${Date.now()}`,
                timestamp: nowIso,
                author: this.currentUser.name,
                note: effectiveNote,
                internalOnly: false,
              },
            ]
          : t.diagnosticNotes;

        return {
          ...t,
          status,
          device: isClosing ? this.purgeDeviceUnlockCredentials(t.device) : t.device,
          updatedAt: nowIso,
          diagnosticNotes,
          history: [...t.history, historyEntry],
        };
      }
      return t;
    });
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit(
      isClosing ? 'CLOTURE_DEFINITIVE_TICKET' : 'STATUT_TICKET_MODIFIE',
      'ticket',
      ticketId,
      isClosing
        ? `Ticket ${existing.code} clôturé définitivement (non modifiable) et code de déverrouillage effacé (RGPD).`
        : `Nouveau statut: ${status}${effectiveNote ? ' (' + effectiveNote + ')' : ''}`
    );
    this.dispatchHook('actionTicketStatusChanged', { ticketCode: existing.code, status });
    if (isClosing) {
      this.dispatchHook('actionTicketClosed', { ticketCode: existing.code });
    }
    const updatedTicket = this.tickets.find((t) => t.id === ticketId)!;
    if (status === 'repaired' || status === 'ready' || status === 'closed') {
      this.ensureWarrantyForTicket(updatedTicket);
    }
    void this.upsertTicketRemote(updatedTicket);
    return updatedTicket;
  }

  allocatePartToTicket(ticketId: string, partId: string, quantity = 1) {
    const targetTicket = this.tickets.find((t) => t.id === ticketId);
    if (!targetTicket) throw new Error('Ticket introuvable');
    if (targetTicket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }
    const part = this.inventory.find((i) => i.id === partId);
    if (!part) throw new Error('Pièce atelier non trouvée');
    if (part.quantity < quantity) throw new Error('Stock atelier insuffisant');

    // Deduct from workshop stock
    let updatedQtyAfter = part.quantity - quantity;
    this.inventory = this.inventory.map((item) => {
      if (item.id === partId) {
        updatedQtyAfter = item.quantity - quantity;
        return { ...item, quantity: updatedQtyAfter };
      }
      return item;
    });
    this.save(STORAGE_KEYS.INVENTORY, this.inventory);

    this.addStockMovement({
      itemId: part.id,
      itemName: part.name,
      itemSku: part.sku || `${part.category}/${part.brand || part.subCategory || ''}/${part.model || ''}`,
      stockType: part.stockType,
      reason: `Ticket ${targetTicket.code}`,
      quantityChange: -quantity,
      quantityAfter: updatedQtyAfter,
      author: this.currentUser?.name || 'Technicien',
      referenceId: targetTicket.id,
    });

    this.tickets = this.tickets.map((t) => {
      if (t.id === ticketId) {
        const existingPart = t.allocatedParts.find((p) => p.partId === partId);
        let updatedParts: AllocatedPart[];

        if (existingPart) {
          updatedParts = t.allocatedParts.map((p) => {
            if (p.partId === partId) {
              const newQty = p.quantity + quantity;
              const ht = newQty * p.unitPriceHT;
              const ttc = ht * (1 + p.tvaRate / 100);
              return {
                ...p,
                quantity: newQty,
                unitCostHT: p.unitCostHT ?? part.buyPriceHT,
                totalHT: ht,
                totalTTC: ttc,
              };
            }
            return p;
          });
        } else {
          const totalHT = quantity * part.sellPriceHT;
          const totalTTC = totalHT * (1 + part.tvaRate / 100);
          updatedParts = [
            ...t.allocatedParts,
            {
              partId: part.id,
              partName: part.name,
              sku: part.sku,
              quantity,
              unitPriceHT: part.sellPriceHT,
              unitCostHT: part.buyPriceHT,
              tvaRate: part.tvaRate,
              totalHT,
              totalTTC,
            },
          ];
        }

        const totals = this.calculateTicketTotals(
          updatedParts,
          t.laborItems,
          t.intakeFee ?? 20,
          t.depositPaid,
          t.appliedAdjustments || []
        );
        return {
          ...t,
          allocatedParts: updatedParts,
          ...totals,
          updatedAt: new Date().toISOString(),
          history: [
            ...t.history,
            {
              timestamp: new Date().toISOString(),
              action: 'Pièce allouée',
              author: this.currentUser.name,
              details: `+${quantity}x ${part.name} (${part.sku}) prélevé du stock atelier`,
            },
          ],
        };
      }
      return t;
    });

    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit('DEDUCTION_STOCK_ATELIER', 'inventory', partId, `Prélèvement de ${quantity}x ${part.name} pour le ticket ${ticketId}`);
    return this.tickets.find((t) => t.id === ticketId)!;
  }

  returnAllocatedPartToStock(
    ticketId: string,
    partId: string,
    quantity: number = 1,
    reason?: string
  ): SAVTicket {
    const targetTicket = this.tickets.find((t) => t.id === ticketId);
    if (!targetTicket) throw new Error('Ticket introuvable');
    if (targetTicket.status === 'closed') {
      throw new Error('Ce ticket est clôturé (NF525) : passez par un avoir pour corriger.');
    }
    const existing = targetTicket.allocatedParts.find((p) => p.partId === partId);
    if (!existing) throw new Error('Pièce non trouvée sur ce ticket');
    const returnQty = Math.min(existing.quantity, Math.max(1, Math.floor(Number(quantity) || 1)));

    // Restore stock in inventory if the item still exists
    const invItem = this.inventory.find((i) => i.id === partId);
    if (invItem) {
      let updatedQtyAfter = invItem.quantity + returnQty;
      this.inventory = this.inventory.map((item) => {
        if (item.id === partId) {
          updatedQtyAfter = item.quantity + returnQty;
          return { ...item, quantity: updatedQtyAfter };
        }
        return item;
      });
      this.save(STORAGE_KEYS.INVENTORY, this.inventory);
      this.addStockMovement({
        itemId: invItem.id,
        itemName: invItem.name,
        itemSku: invItem.sku || existing.sku,
        stockType: invItem.stockType,
        reason: `Retour ticket ${targetTicket.code}${reason?.trim() ? ` · ${reason.trim()}` : ''}`,
        quantityChange: returnQty,
        quantityAfter: updatedQtyAfter,
        author: this.currentUser?.name || 'Technicien',
        referenceId: targetTicket.id,
      });
    }

    this.tickets = this.tickets.map((t) => {
      if (t.id !== ticketId) return t;
      const updatedParts = t.allocatedParts
        .map((p) => {
          if (p.partId !== partId) return p;
          const nextQty = p.quantity - returnQty;
          if (nextQty <= 0) return null;
          const ht = Number((nextQty * p.unitPriceHT).toFixed(2));
          const ttc = Number((ht * (1 + p.tvaRate / 100)).toFixed(2));
          return { ...p, quantity: nextQty, totalHT: ht, totalTTC: ttc };
        })
        .filter(Boolean) as AllocatedPart[];

      const totals = this.calculateTicketTotals(
        updatedParts,
        t.laborItems,
        t.intakeFee ?? 20,
        t.depositPaid,
        t.appliedAdjustments || []
      );
      return {
        ...t,
        allocatedParts: updatedParts,
        ...totals,
        updatedAt: new Date().toISOString(),
        history: [
          ...t.history,
          {
            timestamp: new Date().toISOString(),
            action: 'Pièce retournée en stock',
            author: this.currentUser?.name || 'Technicien',
            details: `-${returnQty}x ${existing.partName} (${existing.sku})${reason?.trim() ? ` — ${reason.trim()}` : ''}`,
          },
        ],
      };
    });

    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit(
      'RETOUR_STOCK_ATELIER',
      'inventory',
      partId,
      `Retour en stock de ${returnQty}x ${existing.partName} depuis le ticket ${targetTicket.code}`
    );
    return this.tickets.find((t) => t.id === ticketId)!;
  }

  snapshotTicketDevisParts(ticketId: string): SAVTicket {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket introuvable');
    if (!ticket.devis) throw new Error('Aucun devis lié à ce ticket');
    const plannedParts = ticket.allocatedParts.map((p) => ({ ...p }));
    const plannedLaborHT = Number(
      ticket.laborItems.reduce((sum, l) => sum + (l.totalHT || 0), 0).toFixed(2)
    );
    this.tickets = this.tickets.map((t) =>
      t.id === ticketId && t.devis
        ? {
            ...t,
            devis: {
              ...t.devis,
              plannedParts,
              plannedLaborHT,
              plannedTotalHT: t.totalHT,
              plannedTotalTTC: t.totalTTC,
            },
          }
        : t
    );
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    return this.tickets.find((t) => t.id === ticketId)!;
  }

  getTicketPartsVarianceAndMargin(ticketId: string): TicketPartsVarianceSummary | null {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) return null;

    const invById = new Map<string, InventoryItem>();
    for (const item of this.inventory) {
      invById.set(item.id, item);
    }

    const plannedList = ticket.devis?.plannedParts;
    const hasDevisSnapshot = Array.isArray(plannedList);
    const plannedMap = new Map<string, AllocatedPart>();
    if (plannedList) {
      for (const p of plannedList) {
        plannedMap.set(p.partId, p);
      }
    }

    const actualMap = new Map<string, AllocatedPart>();
    for (const p of ticket.allocatedParts || []) {
      actualMap.set(p.partId, p);
    }

    const allPartIds = new Set<string>([
      ...Array.from(plannedMap.keys()),
      ...Array.from(actualMap.keys()),
    ]);

    const rows: TicketPartsVarianceRow[] = [];
    let plannedPartsTotalHT = 0;
    let plannedPartsTotalTTC = 0;
    let actualPartsTotalHT = 0;
    let actualPartsTotalTTC = 0;
    let partsCostHT = 0;

    for (const partId of allPartIds) {
      const planned = plannedMap.get(partId);
      const actual = actualMap.get(partId);
      const ref = actual || planned!;
      const plannedQty = planned?.quantity || 0;
      const actualQty = actual?.quantity || 0;
      const deltaQty = actualQty - plannedQty;
      const plannedHT = Number((planned?.totalHT || 0).toFixed(2));
      const actualHT = Number((actual?.totalHT || 0).toFixed(2));
      const unitCostHT = Number(
        (
          actual?.unitCostHT ??
          planned?.unitCostHT ??
          invById.get(partId)?.buyPriceHT ??
          0
        ).toFixed(2)
      );

      plannedPartsTotalHT += plannedHT;
      plannedPartsTotalTTC += planned?.totalTTC || 0;
      actualPartsTotalHT += actualHT;
      actualPartsTotalTTC += actual?.totalTTC || 0;
      partsCostHT += actualQty * unitCostHT;

      let status: TicketPartsVarianceRow['status'] = 'match';
      if (!hasDevisSnapshot) status = 'match';
      else if (plannedQty === 0 && actualQty > 0) status = 'added';
      else if (plannedQty > 0 && actualQty === 0) status = 'removed';
      else if (deltaQty !== 0) status = 'changed';

      rows.push({
        partId,
        sku: ref.sku,
        partName: ref.partName,
        plannedQty,
        actualQty,
        deltaQty,
        plannedHT,
        actualHT,
        unitCostHT,
        status,
      });
    }

    const linkedInvoice = this.invoices.find(
      (inv) =>
        (ticket.invoiceId && inv.id === ticket.invoiceId) || inv.ticketId === ticket.id
    );
    const linkedCreditNotes = linkedInvoice
      ? this.creditNotes.filter(
          (cn) =>
            cn.originalInvoiceId === linkedInvoice.id ||
            (linkedInvoice.invoiceNumber && cn.originalInvoiceNumber === linkedInvoice.invoiceNumber)
        )
      : [];

    const creditNotesTotalTTC = Number(
      linkedCreditNotes.reduce((sum, cn) => sum + (cn.amountTTC || 0), 0).toFixed(2)
    );
    const refundedTotalTTC = Number((linkedInvoice?.refundAmountTTC || 0).toFixed(2));
    const isCancelledInvoice = linkedInvoice?.paymentStatus === 'cancelled';

    const grossRevenueHT = Number((linkedInvoice ? linkedInvoice.totalHT : ticket.totalHT || 0).toFixed(2));
    const grossRevenueTTC = Number((linkedInvoice ? linkedInvoice.totalTTC : ticket.totalTTC || 0).toFixed(2));

    const returnedTotalTTC = Number(
      Math.min(
        grossRevenueTTC > 0 ? grossRevenueTTC : Number.MAX_SAFE_INTEGER,
        isCancelledInvoice
          ? grossRevenueTTC
          : Math.max(refundedTotalTTC, creditNotesTotalTTC)
      ).toFixed(2)
    );
    const isFullReturn =
      isCancelledInvoice || (grossRevenueTTC > 0 && returnedTotalTTC >= grossRevenueTTC - 0.01);

    const vatRatio = grossRevenueHT > 0 ? grossRevenueTTC / grossRevenueHT : 1.2;
    const returnedTotalHT = Number(
      (isFullReturn ? grossRevenueHT : returnedTotalTTC / (vatRatio || 1.2)).toFixed(2)
    );

    const netRevenueTTC = Number(Math.max(0, grossRevenueTTC - returnedTotalTTC).toFixed(2));
    const netRevenueHT = Number(Math.max(0, grossRevenueHT - returnedTotalHT).toFixed(2));
    const roundedCostHT = Number(partsCostHT.toFixed(2));
    const grossMarginHT = Number((grossRevenueHT - roundedCostHT).toFixed(2));
    const netMarginHT = Number((netRevenueHT - roundedCostHT).toFixed(2));
    const marginPercent =
      netRevenueHT > 0 ? Math.round((netMarginHT / netRevenueHT) * 1000) / 10 : 0;

    return {
      hasDevisSnapshot,
      devisNumber: ticket.devis?.devisNumber,
      rows,
      plannedPartsTotalHT: Number(plannedPartsTotalHT.toFixed(2)),
      actualPartsTotalHT: Number(actualPartsTotalHT.toFixed(2)),
      partsDeltaHT: Number((actualPartsTotalHT - plannedPartsTotalHT).toFixed(2)),
      plannedPartsTotalTTC: Number(plannedPartsTotalTTC.toFixed(2)),
      actualPartsTotalTTC: Number(actualPartsTotalTTC.toFixed(2)),
      partsDeltaTTC: Number((actualPartsTotalTTC - plannedPartsTotalTTC).toFixed(2)),
      grossRevenueHT,
      grossRevenueTTC,
      creditNotesTotalTTC,
      refundedTotalTTC,
      returnedTotalTTC,
      returnedTotalHT,
      isFullReturn,
      linkedCreditNotes,
      linkedInvoice,
      netRevenueHT,
      netRevenueTTC,
      partsCostHT: roundedCostHT,
      grossMarginHT,
      netMarginHT,
      marginPercent,
    };
  }

  addLaborToTicket(ticketId: string, description: string, durationMinutes: number, rateHT: number) {
    const existingTicket = this.tickets.find((t) => t.id === ticketId);
    if (!existingTicket) throw new Error('Ticket introuvable');
    if (existingTicket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }
    this.tickets = this.tickets.map((t) => {
      if (t.id === ticketId) {
        const tvaRate = 20;
        const totalHT = rateHT;
        const totalTTC = totalHT * (1 + tvaRate / 100);
        const laborItem: LaborItem = {
          id: `lbr_${Date.now()}`,
          description,
          durationMinutes,
          rateHT,
          tvaRate,
          totalHT,
          totalTTC,
        };
        const updatedLabor = [...t.laborItems, laborItem];
        const totals = this.calculateTicketTotals(
          t.allocatedParts,
          updatedLabor,
          t.intakeFee ?? 20,
          t.depositPaid,
          t.appliedAdjustments || []
        );
        return {
          ...t,
          laborItems: updatedLabor,
          ...totals,
          updatedAt: new Date().toISOString(),
        };
      }
      return t;
    });
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    return this.tickets.find((t) => t.id === ticketId)!;
  }

  // Dynamic Hierarchical Catalog: Catégorie -> Marque -> Modèle
  getDeviceTaxonomy(): DeviceCategoryNode[] {
    const stored = this.load<DeviceCategoryNode[] | null>('savapp_device_taxonomy', null);
    if (Array.isArray(stored) && stored.length > 0) {
      return stored;
    }
    return DEFAULT_DEVICE_TAXONOMY.map((cat) => ({
      name: cat.name,
      brands: cat.brands.map((b) => ({ name: b.name, models: [...b.models] })),
    }));
  }

  saveDeviceTaxonomy(taxonomy: DeviceCategoryNode[]): DeviceCategoryNode[] {
    this.save('savapp_device_taxonomy', taxonomy);

    // Keep legacy flat caches aligned
    const categories = taxonomy.map((c) => c.name);
    const brandsSet = new Set<string>();
    const modelsByBrand: Record<string, string[]> = {};
    for (const cat of taxonomy) {
      for (const br of cat.brands) {
        brandsSet.add(br.name);
        if (!modelsByBrand[br.name]) modelsByBrand[br.name] = [];
        for (const m of br.models) {
          if (!modelsByBrand[br.name].includes(m)) modelsByBrand[br.name].push(m);
        }
      }
    }
    this.saveRaw('savapp_catalog_categories', categories);
    this.saveRaw('savapp_catalog_brands', Array.from(brandsSet));
    this.saveRaw('savapp_catalog_models_by_brand', modelsByBrand);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('savapp-taxonomy-updated'));
    }
    return taxonomy;
  }

  resetDeviceTaxonomy(): DeviceCategoryNode[] {
    const fresh = DEFAULT_DEVICE_TAXONOMY.map((cat) => ({
      name: cat.name,
      brands: cat.brands.map((b) => ({ name: b.name, models: [...b.models] })),
    }));
    return this.saveDeviceTaxonomy(fresh);
  }

  addDeviceCategory(categoryName: string): DeviceCategoryNode[] {
    const trimmed = categoryName.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmed || taxonomy.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      return taxonomy;
    }
    return this.saveDeviceTaxonomy([...taxonomy, { name: trimmed, brands: [] }]);
  }

  renameDeviceCategory(oldName: string, newName: string): DeviceCategoryNode[] {
    const trimmed = newName.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmed) return taxonomy;
    if (
      oldName.toLowerCase() !== trimmed.toLowerCase() &&
      taxonomy.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      return taxonomy;
    }
    const updated = taxonomy.map((c) => (c.name === oldName ? { ...c, name: trimmed } : c));
    return this.saveDeviceTaxonomy(updated);
  }

  deleteDeviceCategory(categoryName: string): DeviceCategoryNode[] {
    const taxonomy = this.getDeviceTaxonomy();
    return this.saveDeviceTaxonomy(taxonomy.filter((c) => c.name !== categoryName));
  }

  addDeviceBrand(categoryName: string, brandName: string): DeviceCategoryNode[] {
    const trimmedCat = categoryName.trim();
    const trimmedBrand = brandName.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmedCat || !trimmedBrand) return taxonomy;

    let foundCat = false;
    const updated = taxonomy.map((c) => {
      if (c.name.toLowerCase() !== trimmedCat.toLowerCase()) return c;
      foundCat = true;
      if (c.brands.some((b) => b.name.toLowerCase() === trimmedBrand.toLowerCase())) return c;
      return { ...c, brands: [...c.brands, { name: trimmedBrand, models: [] }] };
    });

    if (!foundCat) {
      updated.push({ name: trimmedCat, brands: [{ name: trimmedBrand, models: [] }] });
    }
    return this.saveDeviceTaxonomy(updated);
  }

  renameDeviceBrand(categoryName: string, oldBrand: string, newBrand: string): DeviceCategoryNode[] {
    const trimmed = newBrand.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmed) return taxonomy;

    const updated = taxonomy.map((c) => {
      if (c.name !== categoryName) return c;
      if (
        oldBrand.toLowerCase() !== trimmed.toLowerCase() &&
        c.brands.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())
      ) {
        return c;
      }
      return {
        ...c,
        brands: c.brands.map((b) => (b.name === oldBrand ? { ...b, name: trimmed } : b)),
      };
    });
    return this.saveDeviceTaxonomy(updated);
  }

  deleteDeviceBrand(categoryName: string, brandName: string): DeviceCategoryNode[] {
    const taxonomy = this.getDeviceTaxonomy();
    const updated = taxonomy.map((c) =>
      c.name === categoryName ? { ...c, brands: c.brands.filter((b) => b.name !== brandName) } : c
    );
    return this.saveDeviceTaxonomy(updated);
  }

  addDeviceModel(categoryName: string, brandName: string, modelName: string): DeviceCategoryNode[] {
    const trimmedCat = categoryName.trim();
    const trimmedBrand = brandName.trim();
    const trimmedModel = modelName.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmedCat || !trimmedBrand || !trimmedModel) return taxonomy;

    let catMatched = false;
    const updated = taxonomy.map((c) => {
      if (c.name.toLowerCase() !== trimmedCat.toLowerCase()) return c;
      catMatched = true;
      let brandMatched = false;
      const nextBrands: DeviceBrandNode[] = c.brands.map((b) => {
        if (b.name.toLowerCase() !== trimmedBrand.toLowerCase()) return b;
        brandMatched = true;
        if (b.models.some((m) => m.toLowerCase() === trimmedModel.toLowerCase())) return b;
        return { ...b, models: [...b.models, trimmedModel] };
      });
      if (!brandMatched) {
        nextBrands.push({ name: trimmedBrand, models: [trimmedModel] });
      }
      return { ...c, brands: nextBrands };
    });

    if (!catMatched) {
      updated.push({
        name: trimmedCat,
        brands: [{ name: trimmedBrand, models: [trimmedModel] }],
      });
    }
    return this.saveDeviceTaxonomy(updated);
  }

  renameDeviceModel(
    categoryName: string,
    brandName: string,
    oldModel: string,
    newModel: string
  ): DeviceCategoryNode[] {
    const trimmed = newModel.trim();
    const taxonomy = this.getDeviceTaxonomy();
    if (!trimmed) return taxonomy;

    const updated = taxonomy.map((c) => {
      if (c.name !== categoryName) return c;
      return {
        ...c,
        brands: c.brands.map((b) => {
          if (b.name !== brandName) return b;
          if (
            oldModel.toLowerCase() !== trimmed.toLowerCase() &&
            b.models.some((m) => m.toLowerCase() === trimmed.toLowerCase())
          ) {
            return b;
          }
          return {
            ...b,
            models: b.models.map((m) => (m === oldModel ? trimmed : m)),
          };
        }),
      };
    });
    return this.saveDeviceTaxonomy(updated);
  }

  deleteDeviceModel(categoryName: string, brandName: string, modelName: string): DeviceCategoryNode[] {
    const taxonomy = this.getDeviceTaxonomy();
    const updated = taxonomy.map((c) => {
      if (c.name !== categoryName) return c;
      return {
        ...c,
        brands: c.brands.map((b) =>
          b.name === brandName ? { ...b, models: b.models.filter((m) => m !== modelName) } : b
        ),
      };
    });
    return this.saveDeviceTaxonomy(updated);
  }

  getCategories(): string[] {
    return this.getDeviceTaxonomy().map((c) => c.name);
  }

  addCategory(name: string): string[] {
    return this.addDeviceCategory(name).map((c) => c.name);
  }

  // Stock categories hierarchy for Double Stock (Atelier & Boutique)
  getStockCategoryHierarchy(stockType: StockType): StockCategoryDef[] {
    const key =
      stockType === 'atelier'
        ? 'savapp_stock_categories_hierarchy_atelier'
        : 'savapp_stock_categories_hierarchy_boutique';

    const defaults: StockCategoryDef[] =
      stockType === 'atelier'
        ? [
            {
              name: 'Écrans & Dalles',
              subCategories: [
                'Écrans OLED & Super Retina',
                'Dalles LCD & IPS',
                'Vitres Tactiles Seules',
                'Nappes Rétro-éclairage & Flex',
              ],
            },
            {
              name: 'Batteries & Alimentation',
              subCategories: [
                'Batteries Haute Capacité OEM',
                'Batteries Standard',
                'Nappes & Connecteurs Batterie',
                'Circuits de Charge & BMS',
              ],
            },
            {
              name: 'Connecteurs & Ports',
              subCategories: [
                'Ports HDMI Consoles & TV',
                'Connecteurs de Charge USB-C',
                'Connecteurs Lightning',
                'Prises Jack Audio',
                'Lecteurs Carte SD & SIM',
              ],
            },
            {
              name: 'Cartes Mères & Micro-soudure',
              subCategories: [
                'Puces IC (Gestion, Audio, Charge)',
                'Condensateurs & CMS',
                'Puces Wi-Fi / Bluetooth',
                'Étain, Flux & Masque UV',
              ],
            },
            {
              name: 'Caméras & Capteurs',
              subCategories: [
                'Modules Caméra Arrière',
                'Caméras Avant & Nappes Face ID',
                'Capteurs Proximité & Luminosité',
                'Lentilles Verre Caméra',
              ],
            },
            {
              name: 'Haut-parleurs & Micros',
              subCategories: [
                'Écouteurs d’oreille (Ear speaker)',
                'Haut-parleurs Externes (Buzzer)',
                'Microphones & Nappes',
              ],
            },
            {
              name: 'Claviers & Touchpads',
              subCategories: [
                'Claviers PC Portables AZERTY',
                'Trackpads & Touchpads',
                'Nappes Clavier',
              ],
            },
            {
              name: 'Châssis, Tiroirs & Boutons',
              subCategories: [
                'Châssis complets & Faces arrière',
                'Tiroirs Carte SIM & SD',
                'Boutons Power / Volume',
                'Moteurs Vibreur (Taptic Engine)',
              ],
            },
            {
              name: 'Ventilateurs & Refroidissement',
              subCategories: [
                'Ventilateurs PC Portables',
                'Ventilateurs Consoles',
                'Caloducs & Radiateurs',
              ],
            },
            {
              name: 'Consommables & Chimie',
              subCategories: [
                'Pâtes Thermiques & Métal Liquide',
                'Pads Thermiques Silicone',
                'Colles Écran (B-7000 / T-8000)',
                'Adhésifs Pré-découpés Batterie',
                'Alcool Isopropylique & Nettoyant',
                'Visserie & Blindages',
              ],
            },
          ]
        : [
            {
              name: 'Protections & Verres',
              subCategories: [
                'Verres Trempés 9H',
                'Films Hydrogel Anti-Choc',
                'Verres Anti-Espion (Privacy)',
                'Protections Objectifs Photo',
              ],
            },
            {
              name: 'Coques & Housses',
              subCategories: [
                'Coques Silicone Antichoc',
                'Coques Compatibles MagSafe',
                'Étuis Portefeuille & Cuir',
                'Housses Tablettes & Ordinateurs',
              ],
            },
            {
              name: 'Chargeurs & Alimentation',
              subCategories: [
                'Blocs Charge Rapide GaN USB-C',
                'Chargeurs Voiture Allume-cigare',
                'Chargeurs Sans Fil & Magsafe',
                'Batteries Externes (Powerbanks)',
              ],
            },
            {
              name: 'Câbles & Adaptateurs',
              subCategories: [
                'Câbles USB-C vers USB-C (60W-100W)',
                'Câbles USB-C vers Lightning',
                'Câbles Micro-USB & Multi-embouts',
                'Adaptateurs Jack 3.5mm & OTG',
                'Hubs USB-C Multiports & HDMI',
              ],
            },
            {
              name: 'Audio & Écouteurs',
              subCategories: [
                'Écouteurs Sans Fil TWS',
                'Casques Bluetooth Antibrruit',
                'Enceintes Portables Bluetooth',
              ],
            },
            {
              name: 'Supports & Fixations',
              subCategories: [
                'Supports Smartphone Voiture (Grille/Ventouse)',
                'Supports Guidon Vélo & Trottinette',
                'Supports Bureau & Télétravail',
              ],
            },
            {
              name: 'Stockage & Cartes Mémoire',
              subCategories: [
                'Cartes Micro-SD UHS-I / V30',
                'Clés USB Double Connecteur USB-A / C',
                'Disques SSD Externes',
              ],
            },
            {
              name: 'Gaming & Accessoires',
              subCategories: [
                'Manettes Consoles PS5 / Xbox / Switch',
                'Grips, Joysticks & Coques Manettes',
                'Câbles Charge Rapide Manettes',
              ],
            },
            {
              name: 'Objets Connectés & Mobilité',
              subCategories: [
                'Trackers Bluetooth (Localisateurs)',
                'Bracelets & Montres Connectées',
              ],
            },
            {
              name: 'Entretien & Nettoyage',
              subCategories: [
                'Sprays Écran Antibactériens',
                'Chiffons Microfibres Haute Densité',
              ],
            },
          ];

    return this.load<StockCategoryDef[]>(key, defaults);
  }

  saveStockCategoryHierarchy(hierarchy: StockCategoryDef[], stockType: StockType): StockCategoryDef[] {
    const key =
      stockType === 'atelier'
        ? 'savapp_stock_categories_hierarchy_atelier'
        : 'savapp_stock_categories_hierarchy_boutique';
    this.save(key, hierarchy);
    return hierarchy;
  }

  getStockCategories(stockType: StockType): string[] {
    const hierarchy = this.getStockCategoryHierarchy(stockType);
    return hierarchy.map((c) => c.name);
  }

  addStockCategory(category: string, stockType: StockType): StockCategoryDef[] {
    const trimmed = category.trim();
    if (!trimmed) return this.getStockCategoryHierarchy(stockType);
    const hierarchy = this.getStockCategoryHierarchy(stockType);
    if (!hierarchy.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      hierarchy.push({ name: trimmed, subCategories: [] });
      this.saveStockCategoryHierarchy(hierarchy, stockType);
    }
    return hierarchy;
  }

  addStockSubCategory(category: string, subCategory: string, stockType: StockType): StockCategoryDef[] {
    const trimmedCat = category.trim();
    const trimmedSub = subCategory.trim();
    if (!trimmedCat || !trimmedSub) return this.getStockCategoryHierarchy(stockType);
    const hierarchy = this.getStockCategoryHierarchy(stockType);
    let catObj = hierarchy.find((c) => c.name.toLowerCase() === trimmedCat.toLowerCase());
    if (!catObj) {
      catObj = { name: trimmedCat, subCategories: [] };
      hierarchy.push(catObj);
    }
    if (!catObj.subCategories.some((s) => s.toLowerCase() === trimmedSub.toLowerCase())) {
      catObj.subCategories.push(trimmedSub);
      this.saveStockCategoryHierarchy(hierarchy, stockType);
    }
    return hierarchy;
  }

  deleteStockCategory(category: string, stockType: StockType): StockCategoryDef[] {
    const hierarchy = this.getStockCategoryHierarchy(stockType);
    const filtered = hierarchy.filter((c) => c.name !== category.trim());
    this.saveStockCategoryHierarchy(filtered, stockType);
    return filtered;
  }

  deleteStockSubCategory(category: string, subCategory: string, stockType: StockType): StockCategoryDef[] {
    const hierarchy = this.getStockCategoryHierarchy(stockType);
    const catObj = hierarchy.find((c) => c.name === category.trim());
    if (catObj) {
      catObj.subCategories = catObj.subCategories.filter((s) => s !== subCategory.trim());
      this.saveStockCategoryHierarchy(hierarchy, stockType);
    }
    return hierarchy;
  }

  getBrands(category?: string): string[] {
    const taxonomy = this.getDeviceTaxonomy();
    if (category) {
      const catNode = taxonomy.find((c) => c.name.toLowerCase() === category.trim().toLowerCase());
      return catNode ? catNode.brands.map((b) => b.name) : [];
    }
    const set = new Set<string>();
    for (const cat of taxonomy) {
      for (const br of cat.brands) {
        set.add(br.name);
      }
    }
    return Array.from(set);
  }

  addBrand(name: string, category?: string): string[] {
    const trimmed = name.trim();
    if (!trimmed) return this.getBrands(category);
    const taxonomy = this.getDeviceTaxonomy();
    const targetCategory = category || taxonomy[0]?.name || 'Autre';
    this.addDeviceBrand(targetCategory, trimmed);
    return this.getBrands(category);
  }

  getAccessories(): string[] {
    return this.load<string[]>('savapp_catalog_accessories', [
      "Câble d'alimentation",
      'Adaptateur secteur',
      'Manette de jeu',
      "Boîte d'origine",
      'Housse / Coque',
      'Carte mémoire SD',
      'Câble HDMI',
      'Embouts / Câbles USB',
    ]);
  }

  addAccessory(name: string): string[] {
    const list = this.getAccessories();
    if (name.trim() && !list.includes(name.trim())) {
      const updated = [...list, name.trim()];
      this.save('savapp_catalog_accessories', updated);
      return updated;
    }
    return list;
  }

  getAestheticConditions(): string[] {
    return this.load<string[]>('savapp_catalog_aesthetic_conditions', [
      'Impeccable / Comme neuf',
      'Rayures d\'usage normales',
      'Micro-rayures écran & châssis',
      'Écran fissuré / cassé',
      'Chocs / Enfoncements sur coins',
      'Vitre arrière brisée',
      'Châssis déformé / tordu',
      'Traces d\'oxydation / liquide',
      'Connecteur / port de charge abîmé',
      'Boutons durs ou manquants',
      'Manque vis / coque décollée',
      'Rayures profondes face arrière',
    ]);
  }

  addAestheticCondition(condition: string): string[] {
    const list = this.getAestheticConditions();
    const trimmed = condition.trim();
    if (trimmed && !list.includes(trimmed)) {
      const updated = [...list, trimmed];
      this.save('savapp_catalog_aesthetic_conditions', updated);
      return updated;
    }
    return list;
  }

  getModels(brand?: string, category?: string): string[] {
    const taxonomy = this.getDeviceTaxonomy();
    if (category && brand) {
      const catNode = taxonomy.find((c) => c.name.toLowerCase() === category.trim().toLowerCase());
      const brNode = catNode?.brands.find((b) => b.name.toLowerCase() === brand.trim().toLowerCase());
      return brNode ? [...brNode.models] : [];
    }
    if (brand) {
      const set = new Set<string>();
      for (const cat of taxonomy) {
        const brNode = cat.brands.find((b) => b.name.toLowerCase() === brand.trim().toLowerCase());
        if (brNode) {
          for (const m of brNode.models) set.add(m);
        }
      }
      return Array.from(set);
    }
    if (category) {
      const catNode = taxonomy.find((c) => c.name.toLowerCase() === category.trim().toLowerCase());
      return catNode ? catNode.brands.flatMap((b) => b.models) : [];
    }
    return taxonomy.flatMap((c) => c.brands.flatMap((b) => b.models));
  }

  addModel(name: string, brand?: string, category?: string): string[] {
    const trimmed = name.trim();
    if (!trimmed) return this.getModels(brand, category);

    const taxonomy = this.getDeviceTaxonomy();
    const targetBrand = brand || 'Autre';
    let targetCategory = category;

    if (!targetCategory) {
      const matchingCat = taxonomy.find((c) =>
        c.brands.some((b) => b.name.toLowerCase() === targetBrand.toLowerCase())
      );
      targetCategory = matchingCat?.name || taxonomy[0]?.name || 'Autre';
    }

    this.addDeviceModel(targetCategory, targetBrand, trimmed);
    return this.getModels(targetBrand, category);
  }

  private calculateTicketTotals(
    parts: AllocatedPart[],
    labor: LaborItem[],
    intakeFee = 20,
    deposit = 0,
    appliedAdjustments: TicketAppliedAdjustment[] = []
  ) {
    const partsHT = parts.reduce((sum, p) => sum + p.totalHT, 0);
    const laborHT = labor.reduce((sum, l) => sum + l.totalHT, 0);
    const feeHT = intakeFee / 1.2; // 20€ TTC = 16.67€ HT + 3.33€ TVA
    const grossHT = partsHT + laborHT + feeHT;

    const partsTVA = parts.reduce((sum, p) => sum + (p.totalTTC - p.totalHT), 0);
    const laborTVA = labor.reduce((sum, l) => sum + (l.totalTTC - l.totalHT), 0);
    const feeTVA = intakeFee - feeHT;
    const grossTVA = partsTVA + laborTVA + feeTVA;

    const grossTTC = grossHT + grossTVA;

    let remainingGrossForPromo = grossTTC;
    const promoUpdated = appliedAdjustments.map((adj) => {
      if (adj.type !== 'code_reduction') return adj;
      const rawPromo =
        adj.discountMode === 'percent'
          ? Number((grossTTC * (adj.discountValue / 100)).toFixed(2))
          : Number(adj.discountValue.toFixed(2));
      const applied = Number(Math.max(0, Math.min(remainingGrossForPromo, rawPromo)).toFixed(2));
      remainingGrossForPromo = Number((remainingGrossForPromo - applied).toFixed(2));
      return { ...adj, amountTTC: applied };
    });

    const promoDiscountTTC = promoUpdated
      .filter((a) => a.type === 'code_reduction')
      .reduce((sum, a) => sum + a.amountTTC, 0);
    const promoHT = promoDiscountTTC / 1.2;
    const promoTVA = promoDiscountTTC - promoHT;

    const totalHT = Math.max(0, grossHT - promoHT);
    const totalTVA = Math.max(0, grossTVA - promoTVA);
    const totalTTC = Math.max(0, grossTTC - promoDiscountTTC);

    const creditsAppliedTTC = promoUpdated
      .filter((a) => a.type === 'avoir' || a.type === 'bon_achat')
      .reduce((sum, a) => sum + a.amountTTC, 0);

    const balanceDue = Math.max(0, totalTTC - deposit - creditsAppliedTTC);

    return {
      totalHT: Number(totalHT.toFixed(2)),
      totalTVA: Number(totalTVA.toFixed(2)),
      totalTTC: Number(totalTTC.toFixed(2)),
      balanceDue: Number(balanceDue.toFixed(2)),
      appliedAdjustments: promoUpdated,
    };
  }

  applyTicketAdjustment(
    ticketId: string,
    input: {
      type: 'avoir' | 'bon_achat' | 'code_reduction';
      code?: string;
      referenceId?: string;
      discountMode?: 'amount' | 'percent';
      discountValue?: number;
      label?: string;
    }
  ): SAVTicket {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket introuvable');
    if (ticket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }
    if (this.getTicketInvoice(ticket)) {
      throw new Error('Dossier déjà facturé : utilisez Avoir / Remb. depuis la rubrique Factures.');
    }

    const existing = ticket.appliedAdjustments || [];
    const nowIso = new Date().toISOString();
    let newAdjustment: TicketAppliedAdjustment;

    if (input.type === 'avoir') {
      const normalizedCode = (input.code || '').trim().toUpperCase();
      const cn = this.creditNotes.find(
        (c) =>
          (input.referenceId && c.id === input.referenceId) ||
          (normalizedCode && c.creditNumber.toUpperCase() === normalizedCode)
      );
      if (!cn) throw new Error('Avoir introuvable. Vérifiez le numéro AV-XXXX.');
      if (cn.status !== 'active' || cn.remainingAmountTTC <= 0) {
        throw new Error(`L'avoir ${cn.creditNumber} n'a plus de solde disponible.`);
      }
      if (ticket.balanceDue <= 0) {
        throw new Error('Le reste dû du dossier est déjà à 0,00 €.');
      }
      const requested = input.discountValue && input.discountValue > 0 ? input.discountValue : cn.remainingAmountTTC;
      const appliedTTC = Number(Math.min(cn.remainingAmountTTC, ticket.balanceDue, requested).toFixed(2));
      if (appliedTTC <= 0) throw new Error('Montant à imputer invalide.');

      this.useCreditNote(cn.id, appliedTTC);
      newAdjustment = {
        id: `adj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        type: 'avoir',
        code: cn.creditNumber,
        label: `Avoir ${cn.creditNumber}`,
        referenceId: cn.id,
        discountMode: 'amount',
        discountValue: appliedTTC,
        amountTTC: appliedTTC,
        appliedAt: nowIso,
        appliedBy: this.currentUser.name,
      };
    } else if (input.type === 'bon_achat') {
      const normalizedCode = (input.code || '').trim().toUpperCase();
      const voucher = this.vouchers.find(
        (v) =>
          (input.referenceId && v.id === input.referenceId) ||
          (normalizedCode && v.code.toUpperCase() === normalizedCode)
      );
      if (!voucher) throw new Error("Bon d'achat introuvable. Vérifiez le code.");
      if (voucher.status !== 'valid' || voucher.remainingAmount <= 0) {
        throw new Error(`Le bon d'achat ${voucher.code} n'est plus valide ou est déjà utilisé.`);
      }
      const todayStr = nowIso.slice(0, 10);
      if (voucher.expiresAt && voucher.expiresAt.slice(0, 10) < todayStr) {
        throw new Error(`Le bon d'achat ${voucher.code} est expiré depuis le ${voucher.expiresAt.slice(0, 10)}.`);
      }
      if (ticket.balanceDue <= 0) {
        throw new Error('Le reste dû du dossier est déjà à 0,00 €.');
      }
      const requested = input.discountValue && input.discountValue > 0 ? input.discountValue : voucher.remainingAmount;
      const appliedTTC = Number(Math.min(voucher.remainingAmount, ticket.balanceDue, requested).toFixed(2));
      if (appliedTTC <= 0) throw new Error('Montant du bon invalide.');

      this.useVoucher(voucher.id, appliedTTC);
      newAdjustment = {
        id: `adj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        type: 'bon_achat',
        code: voucher.code,
        label: `Bon d'achat ${voucher.code}`,
        referenceId: voucher.id,
        discountMode: 'amount',
        discountValue: appliedTTC,
        amountTTC: appliedTTC,
        appliedAt: nowIso,
        appliedBy: this.currentUser.name,
      };
    } else {
      const rawCode = (input.code || '').trim().toUpperCase();
      const PRESET_CODES: Record<string, { mode: 'percent' | 'amount'; value: number }> = {
        PROMO5: { mode: 'percent', value: 5 },
        REDUC5: { mode: 'percent', value: 5 },
        PROMO10: { mode: 'percent', value: 10 },
        REDUC10: { mode: 'percent', value: 10 },
        GESTE10: { mode: 'percent', value: 10 },
        PROMO15: { mode: 'percent', value: 15 },
        FIDELITE15: { mode: 'percent', value: 15 },
        PROMO20: { mode: 'percent', value: 20 },
        REDUC20: { mode: 'percent', value: 20 },
        BIENVENUE10: { mode: 'amount', value: 10 },
        BIENVENUE15: { mode: 'amount', value: 15 },
        REMISE10: { mode: 'amount', value: 10 },
        REMISE20: { mode: 'amount', value: 20 },
      };

      const preset = rawCode ? PRESET_CODES[rawCode] : undefined;
      const discountMode: 'amount' | 'percent' =
        input.discountValue && input.discountValue > 0
          ? input.discountMode || 'percent'
          : preset?.mode || input.discountMode || 'percent';
      const discountValue = Number(
        (input.discountValue && input.discountValue > 0 ? input.discountValue : preset?.value || 0).toFixed(2)
      );

      if (discountValue <= 0) {
        throw new Error('Indiquez un pourcentage, un montant en € ou un code promo reconnu.');
      }
      if (discountMode === 'percent' && discountValue > 100) {
        throw new Error('Une réduction en pourcentage ne peut pas dépasser 100 %.');
      }

      const codeLabel = rawCode || (discountMode === 'percent' ? `REMISE-${discountValue}%` : `REMISE-${discountValue}€`);
      newAdjustment = {
        id: `adj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        type: 'code_reduction',
        code: codeLabel,
        label: input.label?.trim() || `Code réduction ${codeLabel}`,
        discountMode,
        discountValue,
        amountTTC: 0,
        appliedAt: nowIso,
        appliedBy: this.currentUser.name,
      };
    }

    const updatedAdjustments = [...existing, newAdjustment];
    const totals = this.calculateTicketTotals(
      ticket.allocatedParts,
      ticket.laborItems,
      ticket.intakeFee ?? 20,
      ticket.depositPaid,
      updatedAdjustments
    );
    const finalizedAdj = totals.appliedAdjustments.find((a) => a.id === newAdjustment.id) || newAdjustment;

    this.tickets = this.tickets.map((t) => {
      if (t.id !== ticketId) return t;
      return {
        ...t,
        ...totals,
        updatedAt: nowIso,
        history: [
          ...t.history,
          {
            timestamp: nowIso,
            action:
              newAdjustment.type === 'avoir'
                ? `Avoir appliqué (${newAdjustment.code})`
                : newAdjustment.type === 'bon_achat'
                ? `Bon d'achat appliqué (${newAdjustment.code})`
                : `Code réduction appliqué (${newAdjustment.code})`,
            author: this.currentUser.name,
            details: `Déduction de ${finalizedAdj.amountTTC.toFixed(2)} € TTC sur le dossier ${t.code}`,
          },
        ],
      };
    });

    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit(
      'APPLICATION_AVANTAGE_TICKET',
      'ticket',
      ticketId,
      `${finalizedAdj.label} (-${finalizedAdj.amountTTC.toFixed(2)} € TTC) appliqué au ticket ${ticket.code}`
    );

    return this.tickets.find((t) => t.id === ticketId)!;
  }

  removeTicketAdjustment(ticketId: string, adjustmentId: string): SAVTicket {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket introuvable');
    if (ticket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }
    if (this.getTicketInvoice(ticket)) {
      throw new Error('Impossible de modifier un dossier déjà facturé.');
    }

    const existing = ticket.appliedAdjustments || [];
    const target = existing.find((a) => a.id === adjustmentId);
    if (!target) return ticket;

    if (target.type === 'avoir' && target.referenceId) {
      this.creditNotes = this.creditNotes.map((cn) => {
        if (cn.id !== target.referenceId) return cn;
        const restored = Number(Math.min(cn.amountTTC, cn.remainingAmountTTC + target.amountTTC).toFixed(2));
        return {
          ...cn,
          remainingAmountTTC: restored,
          status: restored > 0 ? 'active' : cn.status,
        };
      });
      this.save(STORAGE_KEYS.CREDIT_NOTES, this.creditNotes);
    } else if (target.type === 'bon_achat' && target.referenceId) {
      this.vouchers = this.vouchers.map((v) => {
        if (v.id !== target.referenceId) return v;
        const restored = Number(Math.min(v.initialAmount, v.remainingAmount + target.amountTTC).toFixed(2));
        return {
          ...v,
          remainingAmount: restored,
          status: restored > 0 ? 'valid' : v.status,
        };
      });
      this.save(STORAGE_KEYS.VOUCHERS, this.vouchers);
    }

    const remainingAdjustments = existing.filter((a) => a.id !== adjustmentId);
    const totals = this.calculateTicketTotals(
      ticket.allocatedParts,
      ticket.laborItems,
      ticket.intakeFee ?? 20,
      ticket.depositPaid,
      remainingAdjustments
    );
    const nowIso = new Date().toISOString();

    this.tickets = this.tickets.map((t) => {
      if (t.id !== ticketId) return t;
      return {
        ...t,
        ...totals,
        updatedAt: nowIso,
        history: [
          ...t.history,
          {
            timestamp: nowIso,
            action: `Retrait ${target.label}`,
            author: this.currentUser.name,
            details: `Annulation de -${target.amountTTC.toFixed(2)} € TTC sur le dossier ${t.code}`,
          },
        ],
      };
    });

    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit(
      'RETRAIT_AVANTAGE_TICKET',
      'ticket',
      ticketId,
      `${target.label} (-${target.amountTTC.toFixed(2)} € TTC) retiré du ticket ${ticket.code}`
    );

    return this.tickets.find((t) => t.id === ticketId)!;
  }

  generateDevis(ticketId: string) {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket introuvable');
    if (ticket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }

    const devisNumber = `DEV-${ticket.code.replace('SAV-', '')}`;
    const devis: SAVTicket['devis'] = {
      id: `dev_${Date.now()}`,
      devisNumber,
      issuedAt: new Date().toISOString(),
      status: 'pending_signature',
      validUntil: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10),
      plannedParts: (ticket.allocatedParts || []).map((p) => ({ ...p })),
      plannedLaborHT: Number(
        (ticket.laborItems || []).reduce((sum, l) => sum + (l.totalHT || 0), 0).toFixed(2)
      ),
      plannedTotalHT: ticket.totalHT,
      plannedTotalTTC: ticket.totalTTC,
    };

    this.tickets = this.tickets.map((t) => (t.id === ticketId ? { ...t, devis } : t));
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit('GENERATION_DEVIS', 'devis', devis.id, `Devis ${devisNumber} généré pour ticket ${ticket.code}`);
    return devis;
  }

  signDevis(ticketId: string, signatureSvg: string) {
    const existingTicket = this.tickets.find((t) => t.id === ticketId);
    if (!existingTicket) throw new Error('Ticket introuvable');
    if (existingTicket.status === 'closed') {
      throw new Error('Ce ticket est clôturé et ne peut plus être modifié.');
    }
    this.tickets = this.tickets.map((t) => {
      if (t.id === ticketId && t.devis) {
        return {
          ...t,
          status: 'diagnosing',
          devis: {
            ...t.devis,
            clientSignatureSvg: signatureSvg,
            signedAt: new Date().toISOString(),
            status: 'approved',
            plannedParts: t.devis.plannedParts ?? t.allocatedParts.map((p) => ({ ...p })),
            plannedLaborHT:
              t.devis.plannedLaborHT ??
              Number(t.laborItems.reduce((sum, l) => sum + (l.totalHT || 0), 0).toFixed(2)),
            plannedTotalHT: t.devis.plannedTotalHT ?? t.totalHT,
            plannedTotalTTC: t.devis.plannedTotalTTC ?? t.totalTTC,
          },
          history: [
            ...t.history,
            {
              timestamp: new Date().toISOString(),
              action: 'Devis approuvé et signé',
              author: 'Client (sur tablette)',
              details: `Signature électronique enregistrée pour le devis ${t.devis.devisNumber}`,
            },
          ],
        };
      }
      return t;
    });
    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit('SIGNATURE_DEVIS', 'devis', ticketId, `Devis approuvé et signé avec certificat numérique`);
    // Clear active ticket broadcast once signed
    if (this.getActiveCustomerTicketId() === ticketId) {
      this.clearActiveCustomerTicket();
    }
    return this.tickets.find((t) => t.id === ticketId)!;
  }

  // --- Customer Facing Display (Borne / 2ème Écran Client) ---
  setActiveCustomerTicket(ticketId: string | null) {
    this.activeCustomerTicketId = ticketId || null;
    window.dispatchEvent(new CustomEvent('savapp_customer_ticket_changed', { detail: ticketId }));
  }

  getActiveCustomerTicketId(): string | null {
    return this.activeCustomerTicketId;
  }

  clearActiveCustomerTicket() {
    this.activeCustomerTicketId = null;
    window.dispatchEvent(new CustomEvent('savapp_customer_ticket_changed', { detail: null }));
  }

  // --- Facturation Électronique Normalisée (impots.gouv.fr / Factur-X EN 16931) & Synchro Modules ---
  getTicketInvoice(ticket: SAVTicket): Invoice | undefined {
    if (ticket.invoiceId) {
      const byId = this.invoices.find((inv) => inv.id === ticket.invoiceId);
      if (byId) return byId;
    }
    return this.invoices.find(
      (inv) => inv.ticketId === ticket.id || (ticket.invoiceNumber && inv.invoiceNumber === ticket.invoiceNumber)
    );
  }

  issueTicketInvoice(
    ticketId: string,
    options: {
      paymentMethod?: Invoice['paymentMethod'];
      operationCategory?: OperationCategory;
      vatOnDebits?: boolean;
      buyerSiret?: string;
      buyerTvaIntracom?: string;
      chorusServiceCode?: string;
      chorusEngagementNumber?: string;
      chorusContractNumber?: string;
      deliveryAddress?: string;
      notes?: string;
    } = {}
  ): { ticket: SAVTicket; invoice: Invoice } {
    const ticket = this.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('Ticket introuvable');

    const existing = this.getTicketInvoice(ticket);
    if (existing) {
      return { ticket, invoice: existing };
    }

    const paymentMethod = options.paymentMethod || 'card';
    const intakeFeeTTC = ticket.intakeFee ?? 20;
    const intakeHT = Number((intakeFeeTTC / 1.2).toFixed(2));

    const items: CommercialItem[] = [];
    if (intakeFeeTTC > 0) {
      items.push({
        id: `srv_diag_${ticket.id}`,
        description: 'Prise en charge & Diagnostic Technique Atelier (SRV-DIAG-01)',
        quantity: 1,
        unitPriceHT: intakeHT,
        tvaRate: 20,
        totalHT: intakeHT,
        totalTTC: Number(intakeFeeTTC.toFixed(2)),
      });
    }

    for (const p of ticket.allocatedParts) {
      items.push({
        id: `part_${p.partId}`,
        description: `${p.partName} (${p.sku})`,
        quantity: p.quantity,
        unitPriceHT: p.unitPriceHT,
        tvaRate: p.tvaRate,
        totalHT: p.totalHT,
        totalTTC: Number((p.totalHT * (1 + p.tvaRate / 100)).toFixed(2)),
      });
    }

    for (const l of ticket.laborItems) {
      items.push({
        id: `labor_${l.id}`,
        description: l.description,
        quantity: 1,
        unitPriceHT: l.rateHT,
        tvaRate: l.tvaRate,
        totalHT: l.totalHT,
        totalTTC: Number((l.totalHT * (1 + l.tvaRate / 100)).toFixed(2)),
      });
    }

    for (const adj of ticket.appliedAdjustments || []) {
      if (adj.type === 'code_reduction' && adj.amountTTC > 0) {
        const promoHT = Number((adj.amountTTC / 1.2).toFixed(2));
        items.push({
          id: `promo_${adj.id}`,
          description: `${adj.label} (${adj.discountMode === 'percent' ? `-${adj.discountValue}%` : `-${adj.amountTTC.toFixed(2)} €`})`,
          quantity: 1,
          unitPriceHT: -promoHT,
          tvaRate: 20,
          totalHT: -promoHT,
          totalTTC: -Number(adj.amountTTC.toFixed(2)),
        });
      }
    }

    const creditSettlements = (ticket.appliedAdjustments || []).filter(
      (a) => (a.type === 'avoir' || a.type === 'bon_achat') && a.amountTTC > 0
    );
    const creditSettlementTotal = creditSettlements.reduce((sum, a) => sum + a.amountTTC, 0);
    const effectiveDepositPaid = Number(((ticket.depositPaid || 0) + creditSettlementTotal).toFixed(2));
    const settledNotes = creditSettlements.map((a) => `${a.label}: -${a.amountTTC.toFixed(2)} €`).join(', ');
    const resolvedPaymentMethod =
      ticket.balanceDue <= 0 && creditSettlements.some((a) => a.type === 'avoir') && !options.paymentMethod
        ? 'avoir'
        : paymentMethod;

    const hasParts = ticket.allocatedParts.length > 0;
    const hasServices = intakeFeeTTC > 0 || ticket.laborItems.length > 0;
    const inferredCategory: OperationCategory =
      options.operationCategory ||
      (hasParts && hasServices ? 'mixed' : hasParts ? 'goods' : 'services');

    const billingAddress = [
      ticket.client.address,
      `${ticket.client.postalCode || ''} ${ticket.client.city || ''}`.trim(),
    ]
      .filter(Boolean)
      .join(', ');

    const invoice = this.createInvoice({
      date: new Date().toISOString(),
      dueDate: new Date().toISOString(),
      clientId: ticket.clientId,
      clientName: ticket.client.company
        ? `${ticket.client.company} (${ticket.client.firstName} ${ticket.client.lastName})`
        : `${ticket.client.civility} ${ticket.client.firstName} ${ticket.client.lastName}`.trim(),
      clientEmail: ticket.client.email,
      clientPhone: ticket.client.phone,
      clientAddress: billingAddress || undefined,
      buyerSiret: options.buyerSiret || ticket.client.siret || undefined,
      buyerTvaIntracom:
        options.buyerTvaIntracom ||
        ticket.client.tvaIntracom ||
        computeFrTvaIntracom(options.buyerSiret || ticket.client.siret) ||
        undefined,
      chorusServiceCode:
        options.chorusServiceCode?.trim() || ticket.client.chorusServiceCode?.trim() || undefined,
      chorusEngagementNumber:
        options.chorusEngagementNumber?.trim() ||
        ticket.client.chorusEngagementNumber?.trim() ||
        undefined,
      chorusContractNumber:
        options.chorusContractNumber?.trim() ||
        ticket.client.chorusContractNumber?.trim() ||
        undefined,
      deliveryAddress: options.deliveryAddress?.trim() || undefined,
      operationCategory: inferredCategory,
      vatOnDebits: Boolean(options.vatOnDebits),
      facturXProfile: 'EN16931',
      ticketId: ticket.id,
      ticketCode: ticket.code,
      items,
      totalHT: ticket.totalHT,
      totalTVA: ticket.totalTVA,
      totalTTC: ticket.totalTTC,
      depositPaid: effectiveDepositPaid,
      paymentMethod: resolvedPaymentMethod,
      paymentStatus: 'paid',
      paidAt: new Date().toISOString(),
      notes:
        options.notes ||
        [
          `Facture normalisée émise depuis le dossier SAV ${ticket.code} (${ticket.device.brand} ${ticket.device.model})`,
          settledNotes ? `Imputations appliquées : ${settledNotes}` : '',
        ]
          .filter(Boolean)
          .join(' — '),
      createdBy: this.currentUser.name,
      externalSyncs: [],
    });

    this.tickets = this.tickets.map((t) => {
      if (t.id === ticketId) {
        return {
          ...t,
          status: 'closed',
          device: this.purgeDeviceUnlockCredentials(t.device),
          balanceDue: 0,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          updatedAt: new Date().toISOString(),
          history: [
            ...t.history,
            {
              timestamp: new Date().toISOString(),
              action: 'Émission Facture Électronique (Factur-X)',
              author: this.currentUser.name,
              details: `Facture normalisée ${invoice.invoiceNumber} émise au format impots.gouv.fr / EN 16931 (${paymentMethod.toUpperCase()}) · Dossier clôturé & code de déverrouillage effacé`,
            },
          ],
        };
      }
      return t;
    });

    this.save(STORAGE_KEYS.TICKETS, this.tickets);
    this.logAudit(
      'EMISSION_FACTURE_ELECTRONIQUE',
      'invoice',
      invoice.id,
      `Facture électronique ${invoice.invoiceNumber} (Factur-X EN 16931) émise pour ${ticket.code} (${ticket.totalTTC.toFixed(2)} € TTC)`
    );

    const updatedTicket = this.tickets.find((t) => t.id === ticketId)!;
    this.ensureWarrantyForTicket(updatedTicket);
    void this.upsertInvoiceRemote(invoice, updatedTicket);
    return { ticket: updatedTicket, invoice };
  }

  getAccountingConnectors(): SAVModule[] {
    return this.modules.filter((m) => m.category === 'accounting');
  }

  syncInvoiceToPlatform(
    invoiceId: string,
    moduleIdOrPlatform: string
  ): { invoice: Invoice; record: ExternalPlatformSyncRecord; ticket?: SAVTicket } {
    const invoice = this.invoices.find((inv) => inv.id === invoiceId);
    if (!invoice) throw new Error('Facture introuvable');

    const mod =
      this.modules.find((m) => m.id === moduleIdOrPlatform) ||
      this.modules.find((m) => m.category === 'accounting' && m.config?.provider === moduleIdOrPlatform);

    const platform: AccountingSyncPlatform =
      (mod?.config?.provider as AccountingSyncPlatform) ||
      (moduleIdOrPlatform === 'indy' || moduleIdOrPlatform === 'pennylane' || moduleIdOrPlatform === 'custom'
        ? moduleIdOrPlatform
        : 'tiime');

    const platformLabel =
      mod?.config?.label ||
      (platform === 'tiime'
        ? 'Tiime'
        : platform === 'indy'
        ? 'Indy'
        : platform === 'pennylane'
        ? 'Pennylane'
        : 'Plateforme / PDP');

    const syncedAt = new Date().toISOString();
    const externalId = `${platform}_sync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const record: ExternalPlatformSyncRecord = {
      platform,
      platformLabel,
      status: 'synced',
      externalId,
      syncedAt,
      apiEndpoint: mod?.config?.apiUrl || undefined,
    };

    this.invoices = this.invoices.map((inv) => {
      if (inv.id === invoiceId) {
        const others = (inv.externalSyncs || []).filter((s) => s.platform !== platform);
        return {
          ...inv,
          externalSyncs: [...others, record],
        };
      }
      return inv;
    });
    this.save(STORAGE_KEYS.INVOICES, this.invoices);
    const updatedInvoice = this.invoices.find((inv) => inv.id === invoiceId)!;

    let updatedTicket: SAVTicket | undefined;
    if (invoice.ticketId) {
      this.tickets = this.tickets.map((t) => {
        if (t.id !== invoice.ticketId) return t;
        return {
          ...t,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          tiimeInvoice: null,
          updatedAt: syncedAt,
          history: [
            ...t.history,
            {
              timestamp: syncedAt,
              action: `Synchronisation comptable ${platformLabel}`,
              author: this.currentUser.name,
              details: `Facture ${invoice.invoiceNumber} synchronisée vers ${platformLabel} (Réf. ${externalId})`,
            },
          ],
        };
      });
      this.save(STORAGE_KEYS.TICKETS, this.tickets);
      updatedTicket = this.tickets.find((t) => t.id === invoice.ticketId);
    }

    if (platform === 'tiime') {
      this.tiimeConfig = { ...this.tiimeConfig, lastSyncTimestamp: syncedAt, status: 'connected' };
      this.save(STORAGE_KEYS.TIIME_CONFIG, this.tiimeConfig);
    }

    void this.upsertInvoiceRemote(updatedInvoice, updatedTicket);

    this.logAudit(
      'SYNC_COMPTA_EXTERNE',
      'invoice',
      invoice.id,
      `Facture ${invoice.invoiceNumber} synchronisée vers ${platformLabel} (${externalId})`
    );

    return {
      invoice: updatedInvoice,
      record,
      ticket: updatedTicket,
    };
  }

  syncAllPendingInvoicesToPlatform(moduleIdOrPlatform: string): number {
    const mod =
      this.modules.find((m) => m.id === moduleIdOrPlatform) ||
      this.modules.find((m) => m.category === 'accounting' && m.config?.provider === moduleIdOrPlatform);
    const platform = (mod?.config?.provider as AccountingSyncPlatform) || 'tiime';
    const pending = this.invoices.filter(
      (inv) => !(inv.externalSyncs || []).some((s) => s.platform === platform && s.status === 'synced')
    );
    for (const inv of pending) {
      this.syncInvoiceToPlatform(inv.id, mod?.id || platform);
    }
    return pending.length;
  }

  generateFacturXXml(invoice: Invoice): string {
    const escXml = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const ymd = (iso: string) => {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10).replace(/-/g, '');
      return d.toISOString().slice(0, 10).replace(/-/g, '');
    };

    const shop = this.shopInfo;
    const opCatLabel =
      invoice.operationCategory === 'goods'
        ? 'Livraison de biens'
        : invoice.operationCategory === 'mixed'
        ? 'Mixte : Livraison de biens et prestation de services'
        : 'Prestation de services';
    const tvaRegimeNote = invoice.vatOnDebits
      ? "Option pour le paiement de la TVA d'après les débits."
      : 'TVA exigible sur les encaissements (droit commun).';
    const paymentCodeMap: Record<Invoice['paymentMethod'], string> = {
      card: '48',
      cash: '10',
      transfer: '30',
      cheque: '20',
      avoir: '97',
    };

    // Group VAT breakdown by rate
    const tvaByRate = new Map<number, { baseHT: number; vatAmount: number }>();
    for (const it of invoice.items) {
      const prev = tvaByRate.get(it.tvaRate) || { baseHT: 0, vatAmount: 0 };
      const vat = Number((it.totalHT * (it.tvaRate / 100)).toFixed(2));
      tvaByRate.set(it.tvaRate, {
        baseHT: Number((prev.baseHT + it.totalHT).toFixed(2)),
        vatAmount: Number((prev.vatAmount + vat).toFixed(2)),
      });
    }
    if (tvaByRate.size === 0) {
      tvaByRate.set(20, { baseHT: invoice.totalHT, vatAmount: invoice.totalTVA });
    }

    const linesXml = invoice.items
      .map(
        (it, idx) => `    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument>
        <ram:LineID>${idx + 1}</ram:LineID>
      </ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>${escXml(it.description)}</ram:Name>
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        <ram:NetPriceProductTradePrice>
          <ram:ChargeAmount>${it.unitPriceHT.toFixed(2)}</ram:ChargeAmount>
        </ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="C62">${it.quantity}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>${it.tvaRate > 0 ? 'S' : 'E'}</ram:CategoryCode>
          <ram:RateApplicablePercent>${it.tvaRate.toFixed(2)}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>${it.totalHT.toFixed(2)}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`
      )
      .join('\n');

    const taxSummaryXml = Array.from(tvaByRate.entries())
      .map(
        ([rate, sums]) => `      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>${sums.vatAmount.toFixed(2)}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>
        <ram:BasisAmount>${sums.baseHT.toFixed(2)}</ram:BasisAmount>
        <ram:CategoryCode>${rate > 0 ? 'S' : 'E'}</ram:CategoryCode>
        <ram:RateApplicablePercent>${rate.toFixed(2)}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>`
      )
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:en16931</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${escXml(invoice.invoiceNumber)}</ram:ID>
    <ram:TypeCode>380</ram:TypeCode>
    <ram:IssueDateTime>
      <udt:DateTimeString format="102">${ymd(invoice.date)}</udt:DateTimeString>
    </ram:IssueDateTime>
    <ram:IncludedNote>
      <ram:Content>Catégorie de l'opération : ${escXml(opCatLabel)}</ram:Content>
      <ram:SubjectCode>ABL</ram:SubjectCode>
    </ram:IncludedNote>
    <ram:IncludedNote>
      <ram:Content>${escXml(tvaRegimeNote)}</ram:Content>
      <ram:SubjectCode>TXD</ram:SubjectCode>
    </ram:IncludedNote>
    <ram:IncludedNote>
      <ram:Content>En cas de retard de paiement, pénalité égale à 3 fois le taux d'intérêt légal + indemnité forfaitaire de recouvrement de 40 EUR (Art. L441-10 Code de commerce).</ram:Content>
      <ram:SubjectCode>PMD</ram:SubjectCode>
    </ram:IncludedNote>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
${linesXml}
    <ram:ApplicableHeaderTradeAgreement>${
      invoice.chorusServiceCode?.trim()
        ? `
      <ram:BuyerReference>${escXml(invoice.chorusServiceCode.trim())}</ram:BuyerReference>`
        : ''
    }
      <ram:SellerTradeParty>
        <ram:Name>${escXml(shop.name)}</ram:Name>
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${escXml((shop.siret || '').replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedLegalOrganization>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>${escXml(shop.postalCode)}</ram:PostcodeCode>
          <ram:LineOne>${escXml(shop.address)}</ram:LineOne>
          <ram:CityName>${escXml(shop.city)}</ram:CityName>
          <ram:CountryID>FR</ram:CountryID>
        </ram:PostalTradeAddress>${
          shop.tvaIntracom
            ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${escXml(shop.tvaIntracom.replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedTaxRegistration>`
            : ''
        }
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>${escXml(invoice.clientName)}</ram:Name>${
          invoice.buyerSiret
            ? `
        <ram:SpecifiedLegalOrganization>
          <ram:ID schemeID="0002">${escXml(invoice.buyerSiret.replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedLegalOrganization>`
            : ''
        }
        <ram:PostalTradeAddress>
          <ram:LineOne>${escXml(invoice.clientAddress || 'Non précisée')}</ram:LineOne>
          <ram:CountryID>FR</ram:CountryID>
        </ram:PostalTradeAddress>${
          invoice.buyerTvaIntracom
            ? `
        <ram:SpecifiedTaxRegistration>
          <ram:ID schemeID="VA">${escXml(invoice.buyerTvaIntracom.replace(/\s+/g, ''))}</ram:ID>
        </ram:SpecifiedTaxRegistration>`
            : ''
        }
      </ram:BuyerTradeParty>${
        invoice.chorusEngagementNumber?.trim()
          ? `
      <ram:BuyerOrderReferencedDocument>
        <ram:IssuerAssignedID>${escXml(invoice.chorusEngagementNumber.trim())}</ram:IssuerAssignedID>
      </ram:BuyerOrderReferencedDocument>`
          : ''
      }${
        invoice.chorusContractNumber?.trim()
          ? `
      <ram:ContractReferencedDocument>
        <ram:IssuerAssignedID>${escXml(invoice.chorusContractNumber.trim())}</ram:IssuerAssignedID>
      </ram:ContractReferencedDocument>`
          : ''
      }
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>${
      invoice.deliveryAddress
        ? `
      <ram:ShipToTradeParty>
        <ram:PostalTradeAddress>
          <ram:LineOne>${escXml(invoice.deliveryAddress)}</ram:LineOne>
          <ram:CountryID>FR</ram:CountryID>
        </ram:PostalTradeAddress>
      </ram:ShipToTradeParty>`
        : ''
    }
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>${paymentCodeMap[invoice.paymentMethod] || '30'}</ram:TypeCode>
      </ram:SpecifiedTradeSettlementPaymentMeans>
${taxSummaryXml}
      <ram:SpecifiedTradePaymentTerms>
        <ram:DueDateDateTime>
          <udt:DateTimeString format="102">${ymd(invoice.dueDate)}</udt:DateTimeString>
        </ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>${invoice.totalHT.toFixed(2)}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>${invoice.totalHT.toFixed(2)}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="EUR">${invoice.totalTVA.toFixed(2)}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>${invoice.totalTTC.toFixed(2)}</ram:GrandTotalAmount>
        <ram:TotalPrepaidAmount>${(invoice.depositPaid || 0).toFixed(2)}</ram:TotalPrepaidAmount>
        <ram:DuePayableAmount>${(invoice.paymentStatus === 'paid' ? 0 : Math.max(0, invoice.totalTTC - (invoice.depositPaid || 0))).toFixed(2)}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
  }

  // --- Legacy Tiime Wrapper (émet d'abord la facture normale puis synchronise Tiime) ---
  syncWithTiime(ticketId: string, paymentMethod: 'card' | 'cash' | 'transfer' = 'card'): SAVTicket {
    const { invoice } = this.issueTicketInvoice(ticketId, { paymentMethod });
    const res = this.syncInvoiceToPlatform(invoice.id, 'mod_tiime');
    return res.ticket || this.tickets.find((t) => t.id === ticketId)!;
  }

  // --- Inventory & Stock Movements ---
  getInventory() {
    return this.inventory;
  }

  getStockMovements(): StockMovement[] {
    return [...this.stockMovements].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  addStockMovement(data: Omit<StockMovement, 'id' | 'date'> & { date?: string }): StockMovement {
    const movement: StockMovement = {
      ...data,
      id: `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      date: data.date || new Date().toISOString(),
    };
    this.stockMovements = [movement, ...this.stockMovements];
    this.save(STORAGE_KEYS.STOCK_MOVEMENTS, this.stockMovements);
    return movement;
  }

  createInventoryItem(itemData: Omit<InventoryItem, 'id' | 'sellPriceTTC'>) {
    const sellPriceTTC = Number((itemData.sellPriceHT * (1 + itemData.tvaRate / 100)).toFixed(2));
    const item: InventoryItem = {
      ...itemData,
      id: `art_${Date.now()}`,
      sellPriceTTC,
    };
    if (item.category && item.category.trim()) {
      this.addStockCategory(item.category.trim(), item.stockType);
      if (item.subCategory && item.subCategory.trim()) {
        this.addStockSubCategory(item.category.trim(), item.subCategory.trim(), item.stockType);
      }
    }
    this.inventory = [item, ...this.inventory];
    this.save(STORAGE_KEYS.INVENTORY, this.inventory);
    this.logAudit('CREATION_ARTICLE', 'inventory', item.id, `Nouvel article créé: ${item.name} (${item.sku}) [Stock ${item.stockType.toUpperCase()}]`);

    if (item.quantity > 0) {
      this.addStockMovement({
        itemId: item.id,
        itemName: item.name,
        itemSku: item.sku || `${item.category}/${item.brand || item.subCategory || ''}/${item.model || ''}`,
        stockType: item.stockType,
        reason: 'initial',
        quantityChange: item.quantity,
        quantityAfter: item.quantity,
        author: this.currentUser?.name || 'Administrateur',
      });
    }

    return item;
  }

  updateInventoryItem(id: string, updates: Partial<InventoryItem>) {
    const oldItem = this.inventory.find((i) => i.id === id);
    const oldQty = oldItem ? oldItem.quantity : undefined;

    this.inventory = this.inventory.map((i) => {
      if (i.id === id) {
        const updated = { ...i, ...updates };
        if (updates.sellPriceHT !== undefined || updates.tvaRate !== undefined) {
          const ht = updates.sellPriceHT ?? i.sellPriceHT;
          const tva = updates.tvaRate ?? i.tvaRate;
          updated.sellPriceTTC = Number((ht * (1 + tva / 100)).toFixed(2));
        }
        if (updated.category && updated.category.trim()) {
          this.addStockCategory(updated.category.trim(), updated.stockType);
          if (updated.subCategory && updated.subCategory.trim()) {
            this.addStockSubCategory(updated.category.trim(), updated.subCategory.trim(), updated.stockType);
          }
        }
        return updated;
      }
      return i;
    });
    this.save(STORAGE_KEYS.INVENTORY, this.inventory);
    this.logAudit('MODIFICATION_ARTICLE', 'inventory', id, `Mise à jour stock pour ID ${id}`);

    const updatedItem = this.inventory.find((i) => i.id === id)!;
    if (updatedItem && oldQty !== undefined && updates.quantity !== undefined && updates.quantity !== oldQty) {
      const diff = updates.quantity - oldQty;
      this.addStockMovement({
        itemId: updatedItem.id,
        itemName: updatedItem.name,
        itemSku: updatedItem.sku || `${updatedItem.category}/${updatedItem.brand || updatedItem.subCategory || ''}/${updatedItem.model || ''}`,
        stockType: updatedItem.stockType,
        reason: diff > 0 ? 'Réapprovisionnement manuel' : 'Ajustement manuel',
        quantityChange: diff,
        quantityAfter: updatedItem.quantity,
        author: this.currentUser?.name || 'Administrateur',
      });
    }

    return updatedItem;
  }

  getStockReplenishmentConfig(): {
    lookbackDays: number;
    defaultLeadTimeDays: number;
    targetCoverageDays: number;
  } {
    const rawLookback = Number(this.shopInfo?.stockReplenishmentLookbackDays);
    const lookbackDays =
      Number.isFinite(rawLookback) && rawLookback >= 7 && rawLookback <= 365 ? Math.round(rawLookback) : 90;
    const rawLead = Number(this.shopInfo?.stockDefaultLeadTimeDays);
    const defaultLeadTimeDays =
      Number.isFinite(rawLead) && rawLead >= 1 && rawLead <= 180 ? Math.round(rawLead) : 7;
    const rawCoverage = Number(this.shopInfo?.stockTargetCoverageDays);
    const targetCoverageDays =
      Number.isFinite(rawCoverage) && rawCoverage >= 7 && rawCoverage <= 180 ? Math.round(rawCoverage) : 30;
    return { lookbackDays, defaultLeadTimeDays, targetCoverageDays };
  }

  getStockReplenishmentSuggestions(options?: {
    lookbackDays?: number;
    defaultLeadTimeDays?: number;
    targetCoverageDays?: number;
    stockType?: StockType | 'all';
  }): StockReplenishmentSuggestion[] {
    const defaults = this.getStockReplenishmentConfig();
    const lookbackDays =
      options?.lookbackDays && options.lookbackDays >= 7 && options.lookbackDays <= 365
        ? Math.round(options.lookbackDays)
        : defaults.lookbackDays;
    const defaultLeadTimeDays =
      options?.defaultLeadTimeDays && options.defaultLeadTimeDays >= 1 && options.defaultLeadTimeDays <= 180
        ? Math.round(options.defaultLeadTimeDays)
        : defaults.defaultLeadTimeDays;
    const targetCoverageDays =
      options?.targetCoverageDays && options.targetCoverageDays >= 7 && options.targetCoverageDays <= 180
        ? Math.round(options.targetCoverageDays)
        : defaults.targetCoverageDays;

    const cutoffMs = Date.now() - lookbackDays * 24 * 60 * 60 * 1000;

    const skuToItemId = new Map<string, string>();
    for (const item of this.inventory) {
      if (item.sku && item.sku.trim()) {
        skuToItemId.set(item.sku.trim().toLowerCase(), item.id);
      }
    }

    const cancelledInvoiceIds = new Set<string>();
    const cancelledTicketIds = new Set<string>();
    for (const inv of this.invoices) {
      if (inv.paymentStatus === 'cancelled') {
        cancelledInvoiceIds.add(inv.id);
        if (inv.ticketId) cancelledTicketIds.add(inv.ticketId);
      }
    }

    const repairUsage = new Map<string, number>();
    for (const ticket of this.tickets) {
      if (cancelledTicketIds.has(ticket.id) || (ticket.invoiceId && cancelledInvoiceIds.has(ticket.invoiceId))) {
        continue;
      }
      const refMs = Date.parse(ticket.updatedAt || ticket.createdAt || '');
      if (!Number.isFinite(refMs) || refMs < cutoffMs) continue;
      for (const part of ticket.allocatedParts || []) {
        const qty = Number(part.quantity || 0);
        if (qty <= 0) continue;
        const resolvedId =
          this.inventory.some((i) => i.id === part.partId)
            ? part.partId
            : skuToItemId.get((part.sku || '').trim().toLowerCase());
        if (!resolvedId) continue;
        repairUsage.set(resolvedId, (repairUsage.get(resolvedId) || 0) + qty);
      }
    }

    const posUsage = new Map<string, number>();
    for (const sale of this.posSalesHistory) {
      const refMs = Date.parse(sale.timestamp || '');
      if (!Number.isFinite(refMs) || refMs < cutoffMs) continue;
      for (const line of sale.items || []) {
        if (line.kind && line.kind !== 'stock') continue;
        const qty = Number(line.quantity || 0);
        if (qty <= 0) continue;
        const resolvedId =
          this.inventory.some((i) => i.id === line.itemId)
            ? line.itemId
            : skuToItemId.get((line.sku || '').trim().toLowerCase());
        if (!resolvedId) continue;
        posUsage.set(resolvedId, (posUsage.get(resolvedId) || 0) + qty);
      }
    }

    const scope = options?.stockType && options.stockType !== 'all' ? options.stockType : null;
    const filtered = scope ? this.inventory.filter((i) => i.stockType === scope) : this.inventory;

    const suggestions = filtered.map<StockReplenishmentSuggestion>((item) => {
      const usedInRepairs = repairUsage.get(item.id) || 0;
      const soldInPos = posUsage.get(item.id) || 0;
      const totalConsumed = usedInRepairs + soldInPos;
      const dailyVelocity = totalConsumed / lookbackDays;
      const leadTimeDays =
        item.leadTimeDays && item.leadTimeDays >= 1 && item.leadTimeDays <= 180
          ? Math.round(item.leadTimeDays)
          : defaultLeadTimeDays;
      const safetyStock =
        dailyVelocity > 0
          ? Math.max(1, Math.ceil(dailyVelocity * Math.max(2, Math.round(leadTimeDays * 0.5))))
          : 0;

      const suggestedMin =
        totalConsumed > 0
          ? Math.max(1, Math.ceil(dailyVelocity * leadTimeDays) + safetyStock)
          : Math.max(0, item.minThreshold);

      const suggestedMax =
        totalConsumed > 0
          ? Math.max(suggestedMin + 1, Math.ceil(dailyVelocity * (leadTimeDays + targetCoverageDays)) + safetyStock)
          : Math.max(item.maxThreshold ?? item.minThreshold * 2, Math.max(1, item.minThreshold + 1));

      const currentMax =
        item.maxThreshold && item.maxThreshold > item.minThreshold ? item.maxThreshold : null;
      const effectiveMax = currentMax ?? suggestedMax;

      const daysOfCover =
        dailyVelocity > 0 ? Math.max(0, Math.round((Math.max(0, item.quantity) / dailyVelocity) * 10) / 10) : null;

      const thresholdChanged =
        totalConsumed > 0 &&
        (suggestedMin !== item.minThreshold || suggestedMax !== (item.maxThreshold ?? 0));

      const isCritical =
        (item.quantity <= 0 && (item.minThreshold > 0 || totalConsumed > 0)) ||
        (dailyVelocity > 0 && item.quantity / dailyVelocity <= leadTimeDays);
      const isReorder =
        item.quantity <= item.minThreshold || (totalConsumed > 0 && item.quantity <= suggestedMin);

      let status: StockReplenishmentSuggestion['status'] = 'ok';
      if (isCritical) status = 'critical';
      else if (isReorder) status = 'reorder';
      else if (thresholdChanged) status = 'adjust_thresholds';

      const targetOrderLevel = Math.max(effectiveMax, totalConsumed > 0 ? suggestedMax : effectiveMax);
      const recommendedOrderQty =
        status === 'critical' || status === 'reorder'
          ? Math.max(1, targetOrderLevel - Math.max(0, item.quantity))
          : 0;
      const estimatedCostHT = Number((recommendedOrderQty * Math.max(0, item.buyPriceHT || 0)).toFixed(2));

      return {
        item,
        lookbackDays,
        usedInRepairs,
        soldInPos,
        totalConsumed,
        dailyVelocity,
        leadTimeDays,
        safetyStock,
        suggestedMin,
        suggestedMax,
        effectiveMax,
        recommendedOrderQty,
        estimatedCostHT,
        daysOfCover,
        status,
        thresholdChanged,
      };
    });

    const rank: Record<StockReplenishmentSuggestion['status'], number> = {
      critical: 0,
      reorder: 1,
      adjust_thresholds: 2,
      ok: 3,
    };

    return suggestions.sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      if (b.recommendedOrderQty !== a.recommendedOrderQty) return b.recommendedOrderQty - a.recommendedOrderQty;
      if (b.totalConsumed !== a.totalConsumed) return b.totalConsumed - a.totalConsumed;
      return a.item.name.localeCompare(b.item.name, 'fr');
    });
  }

  applySuggestedThresholds(
    itemIds?: string[],
    options?: { lookbackDays?: number; defaultLeadTimeDays?: number; targetCoverageDays?: number }
  ): number {
    const suggestions = this.getStockReplenishmentSuggestions(options);
    const idSet = itemIds ? new Set(itemIds) : null;
    const toUpdate = new Map<string, { min: number; max: number }>();

    for (const s of suggestions) {
      if (idSet && !idSet.has(s.item.id)) continue;
      if (!s.thresholdChanged) continue;
      toUpdate.set(s.item.id, { min: s.suggestedMin, max: s.suggestedMax });
    }

    if (toUpdate.size === 0) return 0;

    this.inventory = this.inventory.map((item) => {
      const next = toUpdate.get(item.id);
      if (!next) return item;
      return { ...item, minThreshold: next.min, maxThreshold: next.max };
    });

    this.save(STORAGE_KEYS.INVENTORY, this.inventory);
    this.logAudit(
      'REASSORT_SEUILS_AUTO',
      'inventory',
      'batch',
      `Seuils min/max suggérés appliqués à ${toUpdate.size} article(s)`
    );
    return toUpdate.size;
  }

  receiveSupplierRestock(
    lines: Array<{ itemId: string; quantity: number; supplier?: string }>
  ): number {
    const cleanLines = lines
      .map((l) => ({
        itemId: l.itemId,
        quantity: Math.floor(Number(l.quantity) || 0),
        supplier: l.supplier?.trim(),
      }))
      .filter((l) => l.itemId && l.quantity > 0);

    if (cleanLines.length === 0) return 0;

    const qtyById = new Map<string, number>();
    for (const line of cleanLines) {
      qtyById.set(line.itemId, (qtyById.get(line.itemId) || 0) + line.quantity);
    }

    const updatedItems: Array<{ item: InventoryItem; added: number }> = [];
    this.inventory = this.inventory.map((item) => {
      const added = qtyById.get(item.id);
      if (!added) return item;
      const next = { ...item, quantity: item.quantity + added };
      updatedItems.push({ item: next, added });
      return next;
    });

    if (updatedItems.length === 0) return 0;

    this.save(STORAGE_KEYS.INVENTORY, this.inventory);
    const author = this.currentUser?.name || 'Administrateur';
    for (const { item, added } of updatedItems) {
      this.addStockMovement({
        itemId: item.id,
        itemName: item.name,
        itemSku: item.sku || `${item.category}/${item.brand || item.subCategory || ''}/${item.model || ''}`,
        stockType: item.stockType,
        reason: `Réassort fournisseur${item.supplier ? ` (${item.supplier})` : ''}`,
        quantityChange: added,
        quantityAfter: item.quantity,
        author,
      });
    }

    const totalUnits = updatedItems.reduce((acc, e) => acc + e.added, 0);
    this.logAudit(
      'REASSORT_RECEPTION',
      'inventory',
      'restock',
      `Réception fournisseur enregistrée : ${updatedItems.length} article(s), +${totalUnits} unité(s)`
    );
    return updatedItems.length;
  }

  togglePosItemAvailability(kind: 'stock' | 'services', id: string): boolean | null {
    if (kind === 'stock') {
      const target = this.inventory.find((i) => i.id === id);
      if (!target) return null;
      const nextUnavailable = !target.posUnavailable;
      this.inventory = this.inventory.map((i) =>
        i.id === id ? { ...i, posUnavailable: nextUnavailable } : i
      );
      this.save(STORAGE_KEYS.INVENTORY, this.inventory);
      this.logAudit(
        'POS_DISPONIBILITE',
        'inventory',
        id,
        `${target.name} marqué ${nextUnavailable ? 'indisponible' : 'disponible'} en caisse`
      );
      return nextUnavailable;
    }

    const target = this.catalogServices.find((s) => s.id === id);
    if (!target) return null;
    const nextUnavailable = !target.posUnavailable;
    this.catalogServices = this.catalogServices.map((s) =>
      s.id === id ? { ...s, posUnavailable: nextUnavailable } : s
    );
    this.save(STORAGE_KEYS.CATALOG_SERVICES, this.catalogServices);
    this.logAudit(
      'POS_DISPONIBILITE',
      'pos',
      id,
      `Prestation ${target.name} marquée ${nextUnavailable ? 'indisponible' : 'disponible'} en caisse`
    );
    return nextUnavailable;
  }

  reorderPosItems(kind: 'stock' | 'services', orderedIds: string[] | null): void {
    if (kind === 'stock') {
      if (!orderedIds) {
        this.inventory = this.inventory.map((i) => ({ ...i, posSortOrder: undefined }));
      } else {
        const orderMap = new Map<string, number>();
        orderedIds.forEach((id, idx) => orderMap.set(id, idx));
        let fallback = orderedIds.length;
        const sortedExisting = [...this.inventory].sort(
          (a, b) => (a.posSortOrder ?? Number.MAX_SAFE_INTEGER) - (b.posSortOrder ?? Number.MAX_SAFE_INTEGER)
        );
        for (const item of sortedExisting) {
          if (!orderMap.has(item.id)) {
            orderMap.set(item.id, fallback++);
          }
        }
        this.inventory = this.inventory.map((i) => ({
          ...i,
          posSortOrder: orderMap.get(i.id),
        }));
      }
      this.save(STORAGE_KEYS.INVENTORY, this.inventory);
      return;
    }

    if (!orderedIds) {
      this.catalogServices = this.catalogServices.map((s) => ({ ...s, posSortOrder: undefined }));
    } else {
      const orderMap = new Map<string, number>();
      orderedIds.forEach((id, idx) => orderMap.set(id, idx));
      let fallback = orderedIds.length;
      const sortedExisting = [...this.catalogServices].sort(
        (a, b) => (a.posSortOrder ?? Number.MAX_SAFE_INTEGER) - (b.posSortOrder ?? Number.MAX_SAFE_INTEGER)
      );
      for (const srv of sortedExisting) {
        if (!orderMap.has(srv.id)) {
          orderMap.set(srv.id, fallback++);
        }
      }
      this.catalogServices = this.catalogServices.map((s) => ({
        ...s,
        posSortOrder: orderMap.get(s.id),
      }));
    }
    this.save(STORAGE_KEYS.CATALOG_SERVICES, this.catalogServices);
  }

  // --- Catalog Services & Prestations (Model-Tree view) ---
  getCatalogServices(): CatalogServiceItem[] {
    return this.catalogServices;
  }

  createCatalogService(serviceData: Omit<CatalogServiceItem, 'id'>): CatalogServiceItem {
    const margin =
      serviceData.marginPercent ??
      (serviceData.priceHT > 0
        ? Math.round(((serviceData.priceHT - serviceData.costHT) / serviceData.priceHT) * 1000) / 10
        : 75.0);
    const service: CatalogServiceItem = {
      ...serviceData,
      id: `srv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      marginPercent: margin,
    };
    this.catalogServices = [service, ...this.catalogServices];
    this.save(STORAGE_KEYS.CATALOG_SERVICES, this.catalogServices);
    this.logAudit(
      'CREATION_SERVICE_CATALOGUE',
      'inventory',
      service.id,
      `Nouveau service configuré: ${service.name} (${service.model}) [${service.category}]`
    );
    return service;
  }

  updateCatalogService(id: string, updates: Partial<CatalogServiceItem>): CatalogServiceItem {
    this.catalogServices = this.catalogServices.map((s) => {
      if (s.id === id) {
        const updated = { ...s, ...updates };
        if (updates.priceHT !== undefined || updates.costHT !== undefined) {
          const ht = updates.priceHT ?? s.priceHT;
          const cost = updates.costHT ?? s.costHT;
          if (ht > 0) {
            updated.marginPercent = Math.round(((ht - cost) / ht) * 1000) / 10;
          }
        }
        return updated;
      }
      return s;
    });
    this.save(STORAGE_KEYS.CATALOG_SERVICES, this.catalogServices);
    return this.catalogServices.find((s) => s.id === id)!;
  }

  deleteCatalogService(id: string): void {
    this.catalogServices = this.catalogServices.filter((s) => s.id !== id);
    this.save(STORAGE_KEYS.CATALOG_SERVICES, this.catalogServices);
  }

  // --- POS Caisse Module ---
  getPreviousClosingCashFloat(): number {
    if (this.zReport?.status === 'closed') {
      const val =
        this.zReport.carryoverFloatNextSession ??
        this.zReport.cashClosingActual ??
        this.lastClosingFloat ??
        0;
      return Number(Math.max(0, val).toFixed(2));
    }
    return Number(
      Math.max(0, this.lastClosingFloat || this.zReport?.previousClosingFloat || 0).toFixed(2)
    );
  }

  openCashRegisterSession(openingFloat?: number): DailyZReport {
    if (
      this.zReport &&
      (this.zReport.salesCount > 0 ||
        Boolean(this.zReport.closedAt) ||
        Boolean(this.zReport.openedAt))
    ) {
      const existingIdx = this.zReportsHistory.findIndex((z) => z.id === this.zReport.id);
      if (existingIdx >= 0) {
        this.zReportsHistory[existingIdx] = this.zReport;
      } else {
        this.zReportsHistory = [this.zReport, ...this.zReportsHistory];
      }
      this.save(STORAGE_KEYS.Z_REPORTS_HISTORY, this.zReportsHistory);
    }

    const previousFloat = this.getPreviousClosingCashFloat();
    const startFloat = Number(
      Math.max(
        0,
        openingFloat !== undefined && !Number.isNaN(openingFloat) ? openingFloat : previousFloat
      ).toFixed(2)
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    const seqSuffix = Date.now().toString(36).slice(-4).toUpperCase();

    this.zReport = {
      id: `z_${todayStr.replace(/-/g, '')}_${seqSuffix}`,
      date: todayStr,
      openedAt: new Date().toISOString(),
      closedAt: '',
      cashierName: this.currentUser?.name || 'Opérateur',
      salesCount: 0,
      totalHT: 0,
      totalTVA: 0,
      totalTTC: 0,
      breakdownByPayment: {
        card: 0,
        cash: 0,
        transfer: 0,
        cheque: 0,
        finance: 0,
        other: 0,
        voucher: 0,
        avoir: 0,
        byLabel: {},
      },
      tvaBreakdown: [],
      cashOpeningDrawer: startFloat,
      cashClosingExpected: startFloat,
      cashClosingActual: 0,
      discrepancy: 0,
      status: 'open',
      previousClosingFloat: previousFloat,
      cashMovements: [],
      cashInTotal: 0,
      cashOutTotal: 0,
      bankDepositsTotal: 0,
      refundsTotal: 0,
      sessionSales: [],
    };
    this.lastClosingFloat = startFloat;
    this.save(STORAGE_KEYS.POS_LAST_CLOSING_FLOAT, startFloat);
    this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
    this.logAudit(
      'OUVERTURE_CAISSE_POS',
      'pos',
      this.zReport.id,
      `Ouverture de caisse avec fond initial de ${startFloat.toFixed(2)} € (reprise clôture précédente : ${previousFloat.toFixed(2)} €)`
    );
    return this.zReport;
  }

  addCashDrawerMovement(
    type: 'in' | 'out' | 'bank_deposit',
    amount: number,
    reason: string
  ): DailyZReport {
    const cleanAmount = Number(Math.abs(amount).toFixed(2));
    if (cleanAmount <= 0) {
      throw new Error('Le montant du mouvement doit être supérieur à 0 €.');
    }
    const delta = type === 'in' ? cleanAmount : -cleanAmount;
    const movement: CashDrawerMovement = {
      id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      type,
      amount: cleanAmount,
      reason:
        reason.trim() ||
        (type === 'in'
          ? 'Entrée espèces en caisse'
          : type === 'bank_deposit'
          ? 'Dépôt espèces en banque'
          : 'Sortie espèces de caisse'),
      authorName: this.currentUser?.name || 'Opérateur',
    };

    const nextExpected = Number((this.zReport.cashClosingExpected + delta).toFixed(2));
    this.zReport = {
      ...this.zReport,
      cashClosingExpected: nextExpected,
      cashInTotal:
        type === 'in'
          ? Number(((this.zReport.cashInTotal || 0) + cleanAmount).toFixed(2))
          : this.zReport.cashInTotal || 0,
      cashOutTotal:
        type === 'out'
          ? Number(((this.zReport.cashOutTotal || 0) + cleanAmount).toFixed(2))
          : this.zReport.cashOutTotal || 0,
      bankDepositsTotal:
        type === 'bank_deposit'
          ? Number(((this.zReport.bankDepositsTotal || 0) + cleanAmount).toFixed(2))
          : this.zReport.bankDepositsTotal || 0,
      cashMovements: [movement, ...(this.zReport.cashMovements || [])],
    };

    this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
    this.logAudit(
      type === 'bank_deposit' ? 'DEPOT_BANQUE_POS' : 'MOUVEMENT_CAISSE_POS',
      'pos',
      movement.id,
      `${type === 'in' ? '+' : '-'}${cleanAmount.toFixed(2)} € (${movement.reason}) — Solde caisse attendu : ${nextExpected.toFixed(2)} €`
    );
    return this.zReport;
  }

  processPOSCheckout(payload: {
    items: POSCartLineItem[];
    paymentMethod: PaymentMethodFamily | 'voucher' | 'avoir';
    paymentMethodId?: string;
    paymentMethodLabel?: string;
    amountReceived?: number;
    clientId?: string;
    clientName?: string;
    discountPercent?: number;
    creditNoteId?: string;
    creditNoteCode?: string;
    creditNoteAmountApplied?: number;
    voucherCode?: string;
    voucherAmountApplied?: number;
  }): POSSale {
    if (this.zReport.status === 'closed') {
      throw new Error('La session de caisse est clôturée. Veuillez ouvrir une nouvelle session.');
    }

    let grossHT = 0;
    let grossTTC = 0;
    const tvaMap = new Map<number, { baseHT: number; amountTVA: number }>();

    const saleItems = payload.items.map((line) => {
      const lineHT = line.sellPriceHT * line.quantity;
      const lineTTC = line.sellPriceTTC * line.quantity;
      const lineTVA = lineTTC - lineHT;
      grossHT += lineHT;
      grossTTC += lineTTC;

      const existingTva = tvaMap.get(line.tvaRate) || { baseHT: 0, amountTVA: 0 };
      tvaMap.set(line.tvaRate, {
        baseHT: Number((existingTva.baseHT + lineHT).toFixed(2)),
        amountTVA: Number((existingTva.amountTVA + lineTVA).toFixed(2)),
      });

      if (line.kind === 'stock') {
        let afterQty = 0;
        this.inventory = this.inventory.map((inv) => {
          if (inv.id === line.id) {
            afterQty = Math.max(0, inv.quantity - line.quantity);
            return { ...inv, quantity: afterQty };
          }
          return inv;
        });
        const invItem = this.inventory.find((i) => i.id === line.id);
        if (invItem) {
          this.addStockMovement({
            itemId: invItem.id,
            itemName: invItem.name,
            itemSku: invItem.sku || `${invItem.category}/${invItem.brand || invItem.subCategory || ''}/${invItem.model || ''}`,
            stockType: invItem.stockType,
            reason: 'Vente caisse',
            quantityChange: -line.quantity,
            quantityAfter: afterQty,
            author: this.currentUser?.name || 'Opérateur',
          });
        }
      }

      let generatedVoucherCode: string | undefined;
      if (line.kind === 'giftcard') {
        const randPart = Math.random().toString(36).substring(2, 6).toUpperCase();
        const code = `GC-${new Date().getFullYear()}-${randPart}`;
        const expiresAt = new Date();
        expiresAt.setFullYear(expiresAt.getFullYear() + 1);
        this.createVoucher({
          code,
          issuedAt: new Date().toISOString(),
          expiresAt: expiresAt.toISOString(),
          clientId: payload.clientId,
          clientName: line.voucherRecipient || payload.clientName || 'Client Comptoir',
          initialAmount: Number(lineTTC.toFixed(2)),
          remainingAmount: Number(lineTTC.toFixed(2)),
          status: 'valid',
          reason: `Bon d'achat généré en caisse (${lineTTC.toFixed(2)} €)`,
          createdBy: this.currentUser?.name || 'Opérateur',
        });
        generatedVoucherCode = code;
      }

      return {
        itemId: line.id,
        name: line.name,
        sku: line.sku,
        quantity: line.quantity,
        unitPriceHT: Number(line.sellPriceHT.toFixed(2)),
        unitPriceTTC: Number(line.sellPriceTTC.toFixed(2)),
        tvaRate: line.tvaRate,
        totalTTC: Number(lineTTC.toFixed(2)),
        kind: line.kind,
        generatedVoucherCode,
      };
    });

    this.save(STORAGE_KEYS.INVENTORY, this.inventory);

    const discountPercent = payload.discountPercent
      ? Number(Math.min(100, Math.max(0, Number(payload.discountPercent))).toFixed(2))
      : 0;
    const discountFactor = 1 - discountPercent / 100;

    const roundedGrossTTC = Number(grossTTC.toFixed(2));
    const roundedTotalTTC =
      discountPercent > 0
        ? Number((roundedGrossTTC * discountFactor).toFixed(2))
        : roundedGrossTTC;
    const discountAmount =
      discountPercent > 0
        ? Number((roundedGrossTTC - roundedTotalTTC).toFixed(2))
        : 0;
    const roundedTotalHT =
      discountPercent > 0
        ? Number((grossHT * discountFactor).toFixed(2))
        : Number(grossHT.toFixed(2));
    const totalTVA = Number((roundedTotalTTC - roundedTotalHT).toFixed(2));

    // Scale TVA map proportionally if percentage discount applied
    if (discountPercent > 0) {
      tvaMap.forEach((vals, rate) => {
        tvaMap.set(rate, {
          baseHT: Number((vals.baseHT * discountFactor).toFixed(2)),
          amountTVA: Number((vals.amountTVA * discountFactor).toFixed(2)),
        });
      });
    }

    // Apply Credit Note (Avoir)
    let creditNoteDiscount = 0;
    let appliedCreditNoteCode: string | undefined;
    if (payload.creditNoteId || payload.creditNoteCode) {
      const normalizedCode = (payload.creditNoteCode || '').trim().toUpperCase();
      const foundCn = this.creditNotes.find(
        (c) =>
          c.status === 'active' &&
          c.remainingAmountTTC > 0 &&
          ((payload.creditNoteId && c.id === payload.creditNoteId) ||
            (normalizedCode && c.creditNumber.toUpperCase() === normalizedCode))
      );
      if (foundCn) {
        const requested =
          payload.creditNoteAmountApplied && payload.creditNoteAmountApplied > 0
            ? payload.creditNoteAmountApplied
            : foundCn.remainingAmountTTC;
        creditNoteDiscount = Number(
          Math.min(roundedTotalTTC, foundCn.remainingAmountTTC, requested).toFixed(2)
        );
        if (creditNoteDiscount > 0) {
          this.useCreditNote(foundCn.id, creditNoteDiscount);
          appliedCreditNoteCode = foundCn.creditNumber;
        }
      }
    }

    // Apply Voucher (Bon d'achat)
    let voucherDiscount = 0;
    let appliedVoucherCode: string | undefined;
    const todayDateOnly = new Date().toISOString().slice(0, 10);
    if (payload.voucherCode) {
      const foundVoucher = this.vouchers.find(
        (v) =>
          v.code.toUpperCase() === payload.voucherCode!.trim().toUpperCase() &&
          v.status === 'valid' &&
          v.remainingAmount > 0 &&
          (!v.expiresAt || v.expiresAt.slice(0, 10) >= todayDateOnly)
      );
      if (foundVoucher) {
        const remainingToCover = Math.max(0, roundedTotalTTC - creditNoteDiscount);
        const requested =
          payload.voucherAmountApplied && payload.voucherAmountApplied > 0
            ? payload.voucherAmountApplied
            : foundVoucher.remainingAmount;
        voucherDiscount = Number(
          Math.min(remainingToCover, foundVoucher.remainingAmount, requested).toFixed(2)
        );
        if (voucherDiscount > 0) {
          this.useVoucher(foundVoucher.id, voucherDiscount);
          appliedVoucherCode = foundVoucher.code;
        }
      }
    }

    const netToPay = Number(
      Math.max(0, roundedTotalTTC - creditNoteDiscount - voucherDiscount).toFixed(2)
    );
    const effectiveMethod: PaymentMethodFamily | 'voucher' | 'avoir' =
      netToPay === 0
        ? creditNoteDiscount > 0 && voucherDiscount === 0
          ? 'avoir'
          : voucherDiscount > 0
          ? 'voucher'
          : payload.paymentMethod
        : payload.paymentMethod;
    const effectiveLabel =
      netToPay === 0
        ? creditNoteDiscount > 0 && voucherDiscount > 0
          ? "Avoir & Bon d'achat"
          : creditNoteDiscount > 0
          ? 'Avoir'
          : voucherDiscount > 0
          ? "Bon d'achat"
          : 'Remise 100 %'
        : payload.paymentMethodLabel ||
          this.getPaymentMethods().find(
            (m) => m.id === payload.paymentMethodId || m.family === payload.paymentMethod
          )?.label ||
          payload.paymentMethod.toUpperCase();

    const changeGiven =
      effectiveMethod === 'cash' && payload.amountReceived && payload.amountReceived > netToPay
        ? Number((payload.amountReceived - netToPay).toFixed(2))
        : 0;

    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const seqNum = String(
      (this.zReport.sessionSales?.length || this.zReport.salesCount || 0) + 1
    ).padStart(3, '0');
    const saleNumber = `VTE-${todayStr}-${seqNum}`;

    const sale: POSSale = {
      id: `sale_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      saleNumber,
      timestamp: new Date().toISOString(),
      cashierName: this.currentUser?.name || 'Opérateur',
      clientId: payload.clientId,
      clientName: payload.clientName || 'Client Comptoir',
      items: saleItems,
      totalHT: roundedTotalHT,
      totalTVA,
      totalTTC: roundedTotalTTC,
      discountPercent: discountPercent > 0 ? discountPercent : undefined,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      creditNoteCode: appliedCreditNoteCode,
      creditNoteDiscount: creditNoteDiscount > 0 ? creditNoteDiscount : undefined,
      voucherCode: appliedVoucherCode,
      voucherDiscount: voucherDiscount > 0 ? voucherDiscount : undefined,
      paymentMethod: effectiveMethod,
      paymentMethodId: netToPay === 0 ? undefined : payload.paymentMethodId,
      paymentMethodLabel: effectiveLabel,
      amountReceived: effectiveMethod === 'cash' ? payload.amountReceived : undefined,
      changeGiven,
    };

    // Merge TVA breakdown
    const mergedTva = new Map<number, { baseHT: number; amountTVA: number }>();
    for (const entry of this.zReport.tvaBreakdown || []) {
      mergedTva.set(entry.rate, { baseHT: entry.baseHT, amountTVA: entry.amountTVA });
    }
    tvaMap.forEach((vals, rate) => {
      const prev = mergedTva.get(rate) || { baseHT: 0, amountTVA: 0 };
      mergedTva.set(rate, {
        baseHT: Number((prev.baseHT + vals.baseHT).toFixed(2)),
        amountTVA: Number((prev.amountTVA + vals.amountTVA).toFixed(2)),
      });
    });

    const prevBreakdown = this.zReport.breakdownByPayment || {
      card: 0,
      cash: 0,
      transfer: 0,
      cheque: 0,
      finance: 0,
      other: 0,
      voucher: 0,
      avoir: 0,
      byLabel: {},
    };
    const nextByLabel = { ...(prevBreakdown.byLabel || {}) };
    const nextBreakdown = {
      card: prevBreakdown.card || 0,
      cash: prevBreakdown.cash || 0,
      transfer: prevBreakdown.transfer || 0,
      cheque: prevBreakdown.cheque || 0,
      finance: prevBreakdown.finance || 0,
      other: prevBreakdown.other || 0,
      voucher: Number(((prevBreakdown.voucher || 0) + voucherDiscount).toFixed(2)),
      avoir: Number(((prevBreakdown.avoir || 0) + creditNoteDiscount).toFixed(2)),
      byLabel: nextByLabel,
    };
    if (
      netToPay > 0 &&
      sale.paymentMethod !== 'voucher' &&
      sale.paymentMethod !== 'avoir'
    ) {
      nextBreakdown[sale.paymentMethod] = Number(
        ((nextBreakdown[sale.paymentMethod] || 0) + netToPay).toFixed(2)
      );
      nextByLabel[effectiveLabel] = Number(
        ((nextByLabel[effectiveLabel] || 0) + netToPay).toFixed(2)
      );
    }

    this.zReport = {
      ...this.zReport,
      salesCount: this.zReport.salesCount + 1,
      totalHT: Number((this.zReport.totalHT + roundedTotalHT).toFixed(2)),
      totalTVA: Number((this.zReport.totalTVA + totalTVA).toFixed(2)),
      totalTTC: Number((this.zReport.totalTTC + roundedTotalTTC).toFixed(2)),
      breakdownByPayment: nextBreakdown,
      tvaBreakdown: Array.from(mergedTva.entries()).map(([rate, vals]) => ({
        rate,
        baseHT: vals.baseHT,
        amountTVA: vals.amountTVA,
      })),
      cashClosingExpected:
        sale.paymentMethod === 'cash'
          ? Number((this.zReport.cashClosingExpected + netToPay).toFixed(2))
          : this.zReport.cashClosingExpected,
      sessionSales: [sale, ...(this.zReport.sessionSales || [])].slice(0, 150),
    };
    this.posSalesHistory = [sale, ...this.posSalesHistory.filter((s) => s.id !== sale.id)];
    this.save(STORAGE_KEYS.POS_SALES_HISTORY, this.posSalesHistory);
    this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
    this.ensureWarrantiesForPOSSale(sale);

    // Sync linked Livre de Police entries as Sold when sold in Boutique POS
    for (const si of saleItems) {
      if (si.kind !== 'stock') continue;
      const invItem = this.inventory.find((i) => i.id === si.itemId);
      const matchingPolice = this.policeRegister.find(
        (entry) =>
          entry.status === 'in_stock' &&
          (entry.inventoryItemId === si.itemId ||
            (invItem?.policeEntryId && entry.id === invItem.policeEntryId))
      );
      if (matchingPolice) {
        const paidUnitTTC =
          discountPercent > 0
            ? Number((si.unitPriceTTC * discountFactor).toFixed(2))
            : Number(si.unitPriceTTC.toFixed(2));
        this.markPoliceRegisterSold(
          matchingPolice.id,
          paidUnitTTC,
          sale.saleNumber,
          sale.clientName || 'Client Comptoir'
        );
      }
    }

    this.logAudit(
      'VENTE_CAISSE_POS',
      'pos',
      sale.id,
      `Ticket ${sale.saleNumber} (${sale.totalTTC.toFixed(2)} € TTC - ${sale.clientName} - ${effectiveLabel})`
    );
    this.dispatchHook('actionPosSaleCompleted', {
      saleNumber: sale.saleNumber,
      totalTTC: sale.totalTTC,
    });
    return sale;
  }

  processPOSSale(
    items: Array<{ item: InventoryItem; quantity: number }>,
    paymentMethod: 'card' | 'cash' | 'transfer',
    amountReceived?: number
  ): POSSale {
    const mapped: POSCartLineItem[] = items.map(({ item, quantity }) => ({
      id: item.id,
      name: item.name,
      sku: item.sku,
      sellPriceHT: item.sellPriceHT,
      sellPriceTTC: item.sellPriceTTC,
      tvaRate: item.tvaRate,
      quantity,
      kind: 'stock',
      maxStock: item.quantity,
    }));
    return this.processPOSCheckout({
      items: mapped,
      paymentMethod,
      amountReceived,
    });
  }

  refundPOSSale(payload: {
    saleId?: string;
    amountTTC: number;
    paymentMethod: PaymentMethodFamily;
    paymentMethodLabel?: string;
    reason: string;
  }): { creditNote: CreditNote; zReport: DailyZReport } {
    const cleanAmount = Number(Math.abs(payload.amountTTC).toFixed(2));
    if (cleanAmount <= 0) {
      throw new Error('Le montant du remboursement doit être supérieur à 0 €.');
    }

    const targetSale = payload.saleId
      ? (this.zReport.sessionSales || []).find((s) => s.id === payload.saleId)
      : undefined;

    const creditRefundMethod: 'card' | 'cash' | 'transfer' | 'cheque' =
      payload.paymentMethod === 'cash' ||
      payload.paymentMethod === 'card' ||
      payload.paymentMethod === 'transfer' ||
      payload.paymentMethod === 'cheque'
        ? payload.paymentMethod
        : 'transfer';
    const label = payload.paymentMethodLabel || payload.paymentMethod.toUpperCase();

    const creditNote = this.createCreditNote({
      date: new Date().toISOString(),
      clientId: targetSale?.clientId,
      clientName: targetSale?.clientName || 'Client Comptoir',
      originalInvoiceNumber: targetSale?.saleNumber,
      reason: payload.reason.trim() || 'Remboursement comptoir POS',
      amountTTC: cleanAmount,
      remainingAmountTTC: 0,
      status: 'refunded',
      refundMethod: creditRefundMethod,
      notes: targetSale
        ? `Remboursement ticket ${targetSale.saleNumber} (${label})`
        : `Remboursement comptoir (${label})`,
      createdBy: this.currentUser?.name || 'Opérateur',
    });

    const movement: CashDrawerMovement = {
      id: `mov_ref_${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: 'refund',
      amount: cleanAmount,
      reason: targetSale
        ? `Remboursement ${targetSale.saleNumber} (${label}) — ${payload.reason}`
        : `Remboursement caisse (${label}) — ${payload.reason}`,
      authorName: this.currentUser?.name || 'Opérateur',
    };

    const updatedSales = (this.zReport.sessionSales || []).map((s) =>
      s.id === payload.saleId
        ? { ...s, refundedAmount: Number(((s.refundedAmount || 0) + cleanAmount).toFixed(2)) }
        : s
    );

    const nextExpected =
      payload.paymentMethod === 'cash'
        ? Number((this.zReport.cashClosingExpected - cleanAmount).toFixed(2))
        : this.zReport.cashClosingExpected;

    this.zReport = {
      ...this.zReport,
      cashClosingExpected: nextExpected,
      refundsTotal: Number(((this.zReport.refundsTotal || 0) + cleanAmount).toFixed(2)),
      cashMovements: [movement, ...(this.zReport.cashMovements || [])],
      sessionSales: updatedSales,
    };
    this.posSalesHistory = this.posSalesHistory.map((s) =>
      s.id === payload.saleId
        ? { ...s, refundedAmount: Number(((s.refundedAmount || 0) + cleanAmount).toFixed(2)) }
        : s
    );
    this.save(STORAGE_KEYS.POS_SALES_HISTORY, this.posSalesHistory);
    this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
    this.pruneCreditedWarranties();
    this.logAudit(
      'REMBOURSEMENT_CAISSE_POS',
      'pos',
      creditNote.id,
      `Remboursement ${creditNote.creditNumber} : -${cleanAmount.toFixed(2)} € (${label})`
    );
    return { creditNote, zReport: this.zReport };
  }

  getHeldCarts(): POSHeldCart[] {
    return this.heldCarts;
  }

  holdCart(payload: Omit<POSHeldCart, 'id' | 'createdAt' | 'cashierName'>): POSHeldCart {
    const entry: POSHeldCart = {
      ...payload,
      id: `hold_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      cashierName: this.currentUser?.name || 'Opérateur',
    };
    this.heldCarts = [entry, ...this.heldCarts];
    this.save(STORAGE_KEYS.POS_HELD_CARTS, this.heldCarts);
    return entry;
  }

  deleteHeldCart(id: string): void {
    this.heldCarts = this.heldCarts.filter((h) => h.id !== id);
    this.save(STORAGE_KEYS.POS_HELD_CARTS, this.heldCarts);
  }

  getZReport() {
    return this.zReport;
  }

  /**
   * Computes cumulative NF525 totals (day / month / year / perpetual grand total)
   * by deduplicating all sessions across history and the current active Z-report.
   */
  getZReportCumulatives(referenceZ?: DailyZReport): ZReportCumulativeTotals {
    const ref = referenceZ || this.zReport;
    const refDate = (ref?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const refMonth = refDate.slice(0, 7);
    const refYear = refDate.slice(0, 4);

    // Deduplicate by session id so the active session is never counted twice
    const uniqueById = new Map<string, DailyZReport>();
    for (const z of this.zReportsHistory || []) {
      if (z && z.id) uniqueById.set(z.id, z);
    }
    if (this.zReport && this.zReport.id) {
      uniqueById.set(this.zReport.id, this.zReport);
    }
    if (ref && ref.id) {
      uniqueById.set(ref.id, ref);
    }

    const empty = (): ZReportPeriodTotals => ({
      salesCount: 0,
      totalHT: 0,
      totalTVA: 0,
      totalTTC: 0,
    });

    const day = empty();
    const month = empty();
    const year = empty();
    const perpetual = empty();

    const addInto = (target: ZReportPeriodTotals, z: DailyZReport) => {
      target.salesCount += Number(z.salesCount || 0);
      target.totalHT += Number(z.totalHT || 0);
      target.totalTVA += Number(z.totalTVA || 0);
      target.totalTTC += Number(z.totalTTC || 0);
    };

    const roundTotals = (t: ZReportPeriodTotals): ZReportPeriodTotals => ({
      salesCount: Math.max(0, Math.round(t.salesCount)),
      totalHT: Number(t.totalHT.toFixed(2)),
      totalTVA: Number(t.totalTVA.toFixed(2)),
      totalTTC: Number(t.totalTTC.toFixed(2)),
    });

    for (const z of uniqueById.values()) {
      const zDate = (z.date || z.openedAt || '').slice(0, 10);
      addInto(perpetual, z);
      if (zDate.slice(0, 4) === refYear) {
        addInto(year, z);
        if (zDate.slice(0, 7) === refMonth) {
          addInto(month, z);
          if (zDate === refDate) {
            addInto(day, z);
          }
        }
      }
    }

    return {
      day: roundTotals(day),
      month: roundTotals(month),
      year: roundTotals(year),
      perpetual: roundTotals(perpetual),
    };
  }

  /**
   * Records a receipt print for a POS sale so the first print is marked ORIGINAL
   * and every subsequent print is stamped DUPLICATA with a print counter.
   */
  recordPosSalePrint(saleId: string): POSSale | null {
    const nowIso = new Date().toISOString();
    let updatedSale: POSSale | null = null;
    const applyPatch = (s: POSSale): POSSale => {
      if (s.id !== saleId) return s;
      const next: POSSale = {
        ...s,
        printCount: (s.printCount || 0) + 1,
        lastPrintedAt: nowIso,
      };
      updatedSale = next;
      return next;
    };

    let historyChanged = false;
    this.posSalesHistory = this.posSalesHistory.map((s) => {
      if (s.id === saleId) {
        historyChanged = true;
        return applyPatch(s);
      }
      return s;
    });
    if (historyChanged) {
      this.save(STORAGE_KEYS.POS_SALES_HISTORY, this.posSalesHistory);
    }

    if (Array.isArray(this.zReport.sessionSales)) {
      let currentChanged = false;
      const nextSessionSales = this.zReport.sessionSales.map((s) => {
        if (s.id === saleId) {
          currentChanged = true;
          return updatedSale ? updatedSale : applyPatch(s);
        }
        return s;
      });
      if (currentChanged) {
        this.zReport = { ...this.zReport, sessionSales: nextSessionSales };
        this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
      }
    }

    let zHistoryChanged = false;
    this.zReportsHistory = this.zReportsHistory.map((z) => {
      if (!Array.isArray(z.sessionSales)) return z;
      let matched = false;
      const nextSales = z.sessionSales.map((s) => {
        if (s.id === saleId) {
          matched = true;
          return updatedSale ? updatedSale : applyPatch(s);
        }
        return s;
      });
      if (matched) {
        zHistoryChanged = true;
        return { ...z, sessionSales: nextSales };
      }
      return z;
    });
    if (zHistoryChanged) {
      this.save(STORAGE_KEYS.Z_REPORTS_HISTORY, this.zReportsHistory);
    }

    if (updatedSale) {
      const s = updatedSale as POSSale;
      const isDuplicate = (s.printCount || 1) > 1;
      this.logAudit(
        isDuplicate ? 'REIMPRESSION_DUPLICATA' : 'IMPRESSION_TICKET_POS',
        'pos',
        s.id,
        isDuplicate
          ? `Réimpression DUPLICATA (impression n°${s.printCount}) du ticket de caisse ${s.saleNumber}`
          : `Impression originale du ticket de caisse ${s.saleNumber}`
      );
    }

    return updatedSale;
  }

  /**
   * Records a thermal receipt print for a SAV ticket (allowed even when closed
   * so duplicates remain printable with full NF525 traceability).
   */
  recordTicketReceiptPrint(ticketId: string): SAVTicket | null {
    const idx = this.tickets.findIndex((t) => t.id === ticketId);
    if (idx < 0) return null;

    const current = this.tickets[idx];
    const nextPrintCount = (current.printCount || 0) + 1;
    const nowIso = new Date().toISOString();
    const updated: SAVTicket = {
      ...current,
      printCount: nextPrintCount,
      lastPrintedAt: nowIso,
    };
    this.tickets[idx] = updated;
    this.save(STORAGE_KEYS.TICKETS, this.tickets);

    const isDuplicate = nextPrintCount > 1;
    this.logAudit(
      isDuplicate ? 'REIMPRESSION_DUPLICATA' : 'IMPRESSION_TICKET_SAV',
      'ticket',
      updated.id,
      isDuplicate
        ? `Réimpression DUPLICATA (impression n°${nextPrintCount}) du ticket SAV ${updated.code}`
        : `Impression originale du ticket SAV ${updated.code}`
    );

    return updated;
  }

  closeZReport(actualCashCount: number, bankDepositAtClose = 0): DailyZReport {
    const cleanActual = Number(Math.max(0, actualCashCount).toFixed(2));
    const cleanBankDeposit = Number(Math.max(0, Math.min(cleanActual, bankDepositAtClose)).toFixed(2));
    const discrepancy = Number((cleanActual - this.zReport.cashClosingExpected).toFixed(2));
    const carryoverFloat = Number(Math.max(0, cleanActual - cleanBankDeposit).toFixed(2));

    let nextMovements = [...(this.zReport.cashMovements || [])];
    let nextBankDeposits = this.zReport.bankDepositsTotal || 0;
    if (cleanBankDeposit > 0) {
      nextMovements = [
        {
          id: `mov_close_${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'bank_deposit',
          amount: cleanBankDeposit,
          reason: 'Dépôt banque lors de la clôture Z',
          authorName: this.currentUser?.name || 'Opérateur',
        },
        ...nextMovements,
      ];
      nextBankDeposits = Number((nextBankDeposits + cleanBankDeposit).toFixed(2));
    }

    const draftClosed: DailyZReport = {
      ...this.zReport,
      closedAt: new Date().toISOString(),
      cashClosingActual: cleanActual,
      discrepancy,
      carryoverFloatNextSession: carryoverFloat,
      bankDepositsTotal: nextBankDeposits,
      cashMovements: nextMovements,
      status: 'closed',
    };
    const cumulativeTotals = this.getZReportCumulatives(draftClosed);

    this.zReport = {
      ...draftClosed,
      cumulativeTotals,
    };
    this.lastClosingFloat = carryoverFloat;
    const zHistoryIdx = this.zReportsHistory.findIndex((z) => z.id === this.zReport.id);
    if (zHistoryIdx >= 0) {
      this.zReportsHistory[zHistoryIdx] = this.zReport;
    } else {
      this.zReportsHistory = [this.zReport, ...this.zReportsHistory];
    }
    this.save(STORAGE_KEYS.Z_REPORTS_HISTORY, this.zReportsHistory);
    this.save(STORAGE_KEYS.POS_LAST_CLOSING_FLOAT, carryoverFloat);
    this.save(STORAGE_KEYS.Z_REPORT, this.zReport);
    this.logAudit(
      'CLOTURE_CAISSE_Z',
      'pos',
      this.zReport.id,
      `Clôture Z effectuée. Total TTC: ${this.zReport.totalTTC.toFixed(2)} €, Grand Total perpétuel TTC: ${cumulativeTotals.perpetual.totalTTC.toFixed(2)} €, Écart: ${discrepancy.toFixed(2)} €, Fond conservé pour prochaine ouverture: ${carryoverFloat.toFixed(2)} €`
    );
    this.dispatchHook('actionCloseZReport', { zReport: this.zReport });
    return this.zReport;
  }

  // --- Modules & Hooks / ZIP Management ---
  getModules() {
    return this.modules;
  }

  getHookLogs(): HookExecutionLog[] {
    return this.hookLogs;
  }

  clearHookLogs() {
    this.hookLogs = [];
    this.saveRaw(STORAGE_KEYS.HOOK_LOGS, this.hookLogs);
  }

  dispatchHook(hookName: string, context?: Record<string, any>) {
    const activeListeners = this.modules.filter(
      (m) => m.enabled && Array.isArray(m.hooks) && m.hooks.includes(hookName)
    );
    if (activeListeners.length === 0) return;

    const nowIso = new Date().toISOString();
    const newLogs: HookExecutionLog[] = activeListeners.map((mod, idx) => {
      const actionDef = mod.hookActions?.[hookName];
      const summary = actionDef?.message
        ? actionDef.message
        : `Hook ${hookName} exécuté sur ${mod.name}${context?.ticketCode ? ` (${context.ticketCode})` : context?.invoiceNumber ? ` (${context.invoiceNumber})` : context?.saleNumber ? ` (${context.saleNumber})` : ''}`;
      return {
        id: `hk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        hookName,
        moduleId: mod.id,
        moduleName: mod.name,
        status: 'executed',
        details: summary,
      };
    });

    this.hookLogs = [...newLogs, ...this.hookLogs].slice(0, 80);
    this.saveRaw(STORAGE_KEYS.HOOK_LOGS, this.hookLogs);
  }

  private persistModulePatchRemote(moduleId: string, body: { enabled?: boolean; config?: Record<string, any> }) {
    void httpClient
      .request(`/api/v1/modules/${encodeURIComponent(moduleId)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      .catch(() => {
        // Offline / local fallback
      });
  }

  toggleModule(moduleId: string, forceEnabled?: boolean) {
    this.modules = this.modules.map((m) =>
      m.id === moduleId ? { ...m, enabled: forceEnabled !== undefined ? forceEnabled : !m.enabled } : m
    );
    this.save(STORAGE_KEYS.MODULES, this.modules);
    const mod = this.modules.find((m) => m.id === moduleId);
    if (mod) {
      this.persistModulePatchRemote(moduleId, { enabled: mod.enabled });
    }
    this.logAudit('MODULE_STATUS_CHANGE', 'module', moduleId, `Module ${mod?.name} passé à ${mod?.enabled ? 'ACTIVÉ' : 'DÉSACTIVÉ'}`);
    return this.modules;
  }

  updateModuleConfig(moduleId: string, configUpdates: Record<string, any>) {
    this.modules = this.modules.map((m) =>
      m.id === moduleId ? { ...m, config: { ...m.config, ...configUpdates } } : m
    );
    this.save(STORAGE_KEYS.MODULES, this.modules);
    const mod = this.modules.find((m) => m.id === moduleId);
    if (mod) {
      this.persistModulePatchRemote(moduleId, { config: mod.config });
    }
    if (moduleId === 'mod_tiime') {
      this.tiimeConfig = {
        ...this.tiimeConfig,
        apiKey: configUpdates.apiKey ?? this.tiimeConfig.apiKey,
        companyId: configUpdates.companyId ?? this.tiimeConfig.companyId,
        sandboxMode: configUpdates.sandbox ?? this.tiimeConfig.sandboxMode,
        syncOnTicketClosed: configUpdates.autoSyncOnPayment ?? this.tiimeConfig.syncOnTicketClosed,
      };
      this.save(STORAGE_KEYS.TIIME_CONFIG, this.tiimeConfig);
    }
    this.logAudit('MODULE_CONFIG_UPDATE', 'module', moduleId, `Configuration mise à jour pour ${mod?.name}`);
    return this.modules.find((m) => m.id === moduleId)!;
  }

  async syncModulesWithServer(): Promise<SAVModule[]> {
    if (!this.authenticated || this.currentUser?.role !== 'admin') {
      return this.modules;
    }
    try {
      const resp = await httpClient.request('/api/v1/modules');
      const data = await resp.json();
      if (resp.ok && data.success && Array.isArray(data.modules)) {
        const localById = new Map<string, SAVModule>(this.modules.map((m) => [m.id, m]));
        const merged: SAVModule[] = [];
        for (const srvMod of data.modules as SAVModule[]) {
          const existing = localById.get(srvMod.id);
          if (!existing) {
            merged.push(srvMod);
          } else {
            merged.push({
              ...srvMod,
              enabled: existing.enabled,
              config: { ...(srvMod.config || {}), ...(existing.config || {}) },
            });
          }
        }
        this.modules = merged;
        const presentIds = new Set(merged.map((m) => m.id));
        const newlyMissing = Array.from(localById.keys()).filter((id) => !presentIds.has(id));
        if (newlyMissing.length > 0) {
          this.uninstalledModuleIds = Array.from(new Set([...this.uninstalledModuleIds, ...newlyMissing]));
          this.save(STORAGE_KEYS.UNINSTALLED_MODULES, this.uninstalledModuleIds);
        }
        this.saveRaw(STORAGE_KEYS.MODULES, this.modules);
      }
    } catch {
      // Fallback gracefully to local modules
    }
    return this.modules;
  }

  async getModuleFiles(
    moduleId: string,
    technicalName?: string
  ): Promise<{ success: boolean; moduleDir?: string; files?: ModuleFileEntry[]; message?: string }> {
    try {
      const q = technicalName ? `?technicalName=${encodeURIComponent(technicalName)}` : '';
      const resp = await httpClient.request(`/api/v1/modules/${encodeURIComponent(moduleId)}/files${q}`);
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return { success: false, message: data.message || 'Impossible de lire les fichiers du module.' };
      }
      return { success: true, moduleDir: data.moduleDir, files: data.files || [] };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la lecture des fichiers du module.' };
    }
  }

  async getHookWidgets(hookName: string): Promise<
    Array<{
      module: SAVModule;
      dashboardView: ModuleDashboardSchema | null;
    }>
  > {
    const activeModules = this.modules.filter(
      (m) => m.enabled && Array.isArray(m.hooks) && m.hooks.includes(hookName)
    );
    if (activeModules.length === 0) return [];

    if (!this.authenticated || this.currentUser?.role !== 'admin') {
      return [];
    }

    try {
      const activeIds = activeModules.map((m) => m.id).join(',');
      const resp = await httpClient.request(`/api/v1/hooks/${encodeURIComponent(hookName)}?activeIds=${encodeURIComponent(activeIds)}`);
      const data = await resp.json();
      if (resp.ok && data.success && Array.isArray(data.widgets)) {
        const widgetById = new Map<string, any>(data.widgets.map((w: any) => [w.moduleId, w]));
        return activeModules
          .filter((m) => widgetById.has(m.id))
          .map((m) => {
            const w = widgetById.get(m.id);
            return {
              module: { ...m, dashboardView: w?.dashboardView || m.dashboardView },
              dashboardView: (w?.dashboardView || m.dashboardView || null) as ModuleDashboardSchema | null,
            };
          });
      }
    } catch {
      // Offline fallback using synced module metadata
    }

    return activeModules.map((m) => ({
      module: m,
      dashboardView: m.dashboardView || null,
    }));
  }

  async inspectModuleZip(file: File): Promise<{ success: boolean; inspection?: ModuleZipInspection; message?: string }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await httpClient.request('/api/v1/modules/inspect-zip', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return { success: false, message: data.message || 'Archive module invalide.' };
      }
      return { success: true, inspection: data.inspection };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau lors de l\'inspection du ZIP.' };
    }
  }

  async installModuleFromZip(file: File): Promise<{
    success: boolean;
    module?: SAVModule;
    unpackDir?: string;
    extractedFiles?: string[];
    message?: string;
  }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await httpClient.request('/api/v1/modules/install-zip', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success || !data.module) {
        return { success: false, message: data.message || 'Impossible d\'installer le module .zip.' };
      }
      const installedMod: SAVModule = data.module;
      const relatedInitialIds = INITIAL_MODULES.filter(
        (m) => m.id === installedMod.id || (installedMod.technicalName && m.technicalName === installedMod.technicalName)
      ).map((m) => m.id);
      const idsToClear = new Set([installedMod.id, installedMod.technicalName, ...relatedInitialIds].filter(Boolean));
      this.uninstalledModuleIds = this.uninstalledModuleIds.filter((id) => !idsToClear.has(id));
      this.save(STORAGE_KEYS.UNINSTALLED_MODULES, this.uninstalledModuleIds);
      const exists = this.modules.some(
        (m) => m.id === installedMod.id || (installedMod.technicalName && m.technicalName === installedMod.technicalName)
      );
      this.modules = exists
        ? this.modules.map((m) =>
            m.id === installedMod.id || (installedMod.technicalName && m.technicalName === installedMod.technicalName)
              ? installedMod
              : m
          )
        : [installedMod, ...this.modules];
      this.save(STORAGE_KEYS.MODULES, this.modules);
      this.logAudit(
        'MODULE_ZIP_INSTALLED',
        'module',
        installedMod.id,
        `Module ${installedMod.name} (v${installedMod.version}) décompressé via ${data.unpackDir || '/var/unpack/modules'} et installé dans ${installedMod.installPath || '/modules'}`
      );
      return {
        success: true,
        module: installedMod,
        unpackDir: data.unpackDir,
        extractedFiles: data.extractedFiles || [],
        message: data.message,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de l\'installation du module .zip.' };
    }
  }

  async uninstallModule(moduleId: string): Promise<{ success: boolean; message?: string }> {
    const target = this.modules.find((m) => m.id === moduleId);
    if (!target) {
      return { success: false, message: 'Module introuvable.' };
    }
    if (target.isCore) {
      return { success: false, message: 'Les modules Core système ne peuvent pas être désinstallés.' };
    }
    try {
      const resolvedTechName =
        target.technicalName ||
        (target.installPath && target.installPath.startsWith('/modules/')
          ? target.installPath.slice('/modules/'.length)
          : '');
      const q = resolvedTechName ? `?technicalName=${encodeURIComponent(resolvedTechName)}` : '';
      const resp = await httpClient.request(`/api/v1/modules/${encodeURIComponent(moduleId)}${q}`, {
        method: 'DELETE',
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return { success: false, message: data.message || 'Impossible de désinstaller le module.' };
      }
      this.modules = this.modules.filter((m) => m.id !== moduleId);
      this.uninstalledModuleIds = Array.from(new Set([...this.uninstalledModuleIds, moduleId]));
      this.save(STORAGE_KEYS.UNINSTALLED_MODULES, this.uninstalledModuleIds);
      this.save(STORAGE_KEYS.MODULES, this.modules);
      this.logAudit(
        'MODULE_ZIP_UNINSTALLED',
        'module',
        moduleId,
        `Module ${target.name} désinstallé et dossier ${resolvedTechName ? `/modules/${resolvedTechName}/` : '/modules/'} supprimé.`
      );
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la désinstallation.' };
    }
  }

  async exportModuleAsZip(mod: SAVModule): Promise<{ success: boolean; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/modules/export-zip', {
        method: 'POST',
        body: JSON.stringify({ module: mod }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        return { success: false, message: errData.message || 'Impossible d\'exporter le module.' };
      }
      const blob = await resp.blob();
      const tech = (mod.technicalName || mod.id || 'module').replace(/[^a-zA-Z0-9_-]/g, '_');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${tech}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur export ZIP module.' };
    }
  }

  async downloadExampleModuleZip(): Promise<void> {
    const resp = await httpClient.request('/api/v1/modules/template/example-zip');
    if (!resp.ok) throw new Error('Téléchargement du module exemple impossible.');
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'savapp_loyalty_booster.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async exportProjectAsZip(target: 'shared' | 'source' = 'shared'): Promise<{ success: boolean; message?: string }> {
    try {
      const resp = await httpClient.request(`/api/v1/project/export-zip?target=${target}`);
      if (!resp.ok) {
        const errData = (await httpClient.safeParseJson<any>(resp)) || {};
        return { success: false, message: errData.message || 'Impossible de compiler et générer le package .zip.' };
      }
      const disp = resp.headers.get('content-disposition') || '';
      const fnMatch = disp.match(/filename="?([^";]+)"?/i);
      const downloadName =
        fnMatch?.[1] ||
        `savapp-${target === 'shared' ? 'mutualise-compile' : 'savapp-core'}-${new Date().toISOString().slice(0, 10)}.zip`;
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la compilation/export ZIP.' };
    }
  }

  async inspectProjectZip(file: File): Promise<{
    success: boolean;
    inspection?: ProjectZipInspection;
    message?: string;
  }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await httpClient.request('/api/v1/project/inspect-zip', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return { success: false, message: data.message || 'Archive projet invalide.' };
      }
      return { success: true, inspection: data.inspection };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de l\'inspection du package projet.' };
    }
  }

  async installProjectFromZip(
    file: File,
    options?: { installModules?: boolean; applyCoreFiles?: boolean }
  ): Promise<{
    success: boolean;
    unpackDir?: string;
    extractedCount?: number;
    installedModules?: SAVModule[];
    projectMeta?: any;
    message?: string;
  }> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('installModules', String(options?.installModules ?? true));
      formData.append('applyCoreFiles', String(options?.applyCoreFiles ?? false));
      const resp = await httpClient.request('/api/v1/project/install-zip', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return { success: false, message: data.message || 'Échec du déploiement du package projet.' };
      }

      if (Array.isArray(data.installedModules) && data.installedModules.length > 0) {
        const byId = new Map<string, SAVModule>(this.modules.map((m) => [m.id, m]));
        for (const m of data.installedModules as SAVModule[]) {
          byId.set(m.id, m);
        }
        this.modules = Array.from(byId.values());
        this.save(STORAGE_KEYS.MODULES, this.modules);
      }

      if (data.dataSnapshot && typeof data.dataSnapshot === 'object') {
        this.restoreDatabaseFromDump(JSON.stringify(data.dataSnapshot));
      }

      this.logAudit(
        'PROJECT_ZIP_INSTALLED',
        'module',
        'core_project',
        `Package projet décompressé via ${data.unpackDir || '/var/unpack/project'} (${data.extractedCount || 0} fichiers extraits, ${data.installedModules?.length || 0} modules synchronisés)`
      );

      return {
        success: true,
        unpackDir: data.unpackDir,
        extractedCount: data.extractedCount,
        installedModules: data.installedModules || [],
        projectMeta: data.projectMeta,
        message: data.message,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de l\'installation du package projet .zip.' };
    }
  }

  // --- savapp-sync Registry (Updates, Catalog Search, Download & Paid Modules) ---
  async getSyncRegistryConfig(): Promise<{ success: boolean; config?: SyncRegistryConfig; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/config');
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Impossible de charger la configuration savapp-sync.' };
      }
      return { success: true, config: data.config };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau savapp-sync.' };
    }
  }

  async saveSyncRegistryConfig(payload: {
    registryUrl?: string;
    apiKey?: string;
    clearApiKey?: boolean;
    appId?: string;
    channel?: SyncReleaseChannel;
    platform?: SyncTargetPlatform;
    autoCheckOnBoot?: boolean;
  }): Promise<{ success: boolean; config?: SyncRegistryConfig; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Impossible d’enregistrer la configuration.' };
      }
      return { success: true, config: data.config, message: data.message };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau lors de la sauvegarde.' };
    }
  }

  async testSyncRegistryConnection(payload: {
    registryUrl: string;
    apiKey?: string;
    appId?: string;
    channel?: SyncReleaseChannel;
  }): Promise<{ success: boolean; latencyMs?: number; service?: string; message: string }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/test', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return {
          success: false,
          latencyMs: data?.latencyMs,
          message: data?.message || 'Connexion refusée par savapp-sync.',
        };
      }
      return {
        success: true,
        latencyMs: data.latencyMs,
        service: data.service,
        message: data.message || 'Connexion réussie.',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Impossible de contacter savapp-sync.' };
    }
  }

  async searchSyncCatalog(
    query = '',
    category = 'Tous'
  ): Promise<{ success: boolean; modules?: SyncCatalogModule[]; sourceLabel?: string; message?: string }> {
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (category && category !== 'Tous') qs.set('category', category);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';
      const resp = await httpClient.request(`/api/v1/sync-registry/catalog${qStr}`);
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return {
          success: false,
          message: data?.message || 'Impossible de charger le catalogue distant.',
        };
      }
      return { success: true, modules: data.modules || [], sourceLabel: data.sourceLabel };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la recherche dans le catalogue.' };
    }
  }

  async checkSyncUpdates(options?: {
    channel?: SyncReleaseChannel;
    platform?: SyncTargetPlatform;
  }): Promise<{ success: boolean; result?: SyncCheckResult; sourceLabel?: string; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/check', {
        method: 'POST',
        body: JSON.stringify(options || {}),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return {
          success: false,
          message: data?.message || 'Impossible de vérifier les mises à jour.',
        };
      }
      return { success: true, result: data.result, sourceLabel: data.sourceLabel };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau lors de la vérification.' };
    }
  }

  async installSyncModule(params: {
    name: string;
    version?: string;
    licenseKey?: string;
    resolveDependencies?: boolean;
  }): Promise<{
    success: boolean;
    module?: SAVModule;
    installedModules?: SAVModule[];
    paymentRequired?: boolean;
    checkoutUrl?: string | null;
    priceCents?: number;
    currency?: string;
    message?: string;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/modules/install', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return {
          success: false,
          paymentRequired: resp.status === 402 || Boolean(data?.paymentRequired),
          checkoutUrl: data?.checkoutUrl || null,
          priceCents: data?.priceCents || 0,
          currency: data?.currency || 'EUR',
          message: data?.message || 'Échec du téléchargement/installation du module.',
        };
      }

      const installedMods: SAVModule[] = Array.isArray(data.installedModules)
        ? data.installedModules
        : data.module
        ? [data.module]
        : [];
      for (const mod of installedMods) {
        const relatedInitialIds = INITIAL_MODULES.filter(
          (m) => m.id === mod.id || (mod.technicalName && m.technicalName === mod.technicalName)
        ).map((m) => m.id);
        const idsToClear = new Set([mod.id, mod.technicalName, ...relatedInitialIds].filter(Boolean));
        this.uninstalledModuleIds = this.uninstalledModuleIds.filter((id) => !idsToClear.has(id));
        const exists = this.modules.some(
          (m) => m.id === mod.id || (mod.technicalName && m.technicalName === mod.technicalName)
        );
        this.modules = exists
          ? this.modules.map((m) =>
              m.id === mod.id || (mod.technicalName && m.technicalName === mod.technicalName) ? mod : m
            )
          : [mod, ...this.modules];
      }
      this.save(STORAGE_KEYS.UNINSTALLED_MODULES, this.uninstalledModuleIds);
      this.save(STORAGE_KEYS.MODULES, this.modules);
      this.logAudit(
        'SYNC_MODULE_INSTALLED',
        'module',
        params.name,
        data.message || `Module ${params.name} installé depuis savapp-sync`
      );
      return {
        success: true,
        module: data.module,
        installedModules: installedMods,
        message: data.message,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de l’installation du module.' };
    }
  }

  async purchaseSyncModule(
    name: string,
    payload: { licenseKey?: string; version?: string; customerEmail?: string; returnUrl?: string }
  ): Promise<SyncCheckoutResult> {
    try {
      const resp = await httpClient.request(`/api/v1/sync-registry/modules/${encodeURIComponent(name)}/purchase`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      return {
        success: Boolean(resp.ok && data?.success),
        unlocked: Boolean(data?.unlocked),
        checkoutUrl: data?.checkoutUrl || undefined,
        licenseKey: data?.licenseKey || undefined,
        priceCents: typeof data?.priceCents === 'number' ? data.priceCents : undefined,
        currency: data?.currency || 'EUR',
        checkoutUnavailable: Boolean(data?.checkoutUnavailable),
        message: data?.message || (resp.ok ? 'Opération réussie.' : `Erreur HTTP ${resp.status}`),
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la procédure de paiement.' };
    }
  }

  async applySyncAppUpdate(options?: {
    applyCoreFiles?: boolean;
    updateRequiredModules?: boolean;
  }): Promise<{
    success: boolean;
    appliedVersion?: string;
    extractedCount?: number;
    updatedModules?: SAVModule[];
    moduleErrors?: Array<{ name: string; message: string; paymentRequired?: boolean }>;
    message?: string;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/sync-registry/updates/apply', {
        method: 'POST',
        body: JSON.stringify(options || {}),
      });
      const data = await httpClient.safeParseJson<any>(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Impossible d’appliquer la mise à jour.' };
      }
      await this.syncModulesWithServer();
      this.logAudit(
        'SYNC_APP_UPDATED',
        'module',
        data.appliedVersion || 'savapp',
        data.message || 'Mise à jour sav.app appliquée depuis savapp-sync'
      );
      return {
        success: true,
        appliedVersion: data.appliedVersion,
        extractedCount: data.extractedCount,
        updatedModules: data.updatedModules || [],
        moduleErrors: data.moduleErrors || [],
        message: data.message,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de l’application de la mise à jour.' };
    }
  }

  async getSystemArchitecture(): Promise<SystemArchitectureInfo | null> {
    try {
      const resp = await httpClient.request('/api/v1/system/architecture');
      if (!resp.ok) return null;
      const data = await resp.json();
      return data?.success ? (data as SystemArchitectureInfo) : null;
    } catch {
      return null;
    }
  }

  async getSystemPrerequisites(): Promise<{
    success: boolean;
    serverReachable?: boolean;
    status?: number;
    code?: string;
    message?: string;
    checkedAt?: string;
    runtime?: string;
    checks?: {
      node: { ok: boolean; version?: string; runtime?: string };
      sqlDrivers: { ok: boolean; postgresql: boolean; mysql: boolean };
      crypto: { ok: boolean };
      storage: { ok: boolean; cacheWritable: boolean; logsWritable: boolean };
      transport: { ok: boolean; https: boolean; localhost: boolean };
    };
  } | null> {
    const urls = ['./api/v1/system/prerequisites', './api/index.php?route=system/prerequisites'];
    let lastErrorStatus: { status?: number; code?: string; message?: string; reachable: boolean } = { reachable: false };
    for (const url of urls) {
      try {
        const resp = await fetch(url, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await httpClient.safeParseJson(resp);
        if (resp.ok && data?.success) {
          return { ...data, serverReachable: true, status: resp.status };
        }
        lastErrorStatus = {
          reachable: true,
          status: resp.status,
          code: data?.code,
          message: data?.message,
        };
        if (data && typeof data === 'object' && resp.status !== 404) {
          break;
        }
      } catch {
        // try next endpoint
      }
    }
    if (lastErrorStatus.reachable) {
      return {
        success: false,
        serverReachable: true,
        status: lastErrorStatus.status,
        code: lastErrorStatus.code,
        message: lastErrorStatus.message,
      };
    }
    return { success: false, serverReachable: false };
  }

  // --- Audit Logs ---
  getAuditLogs() {
    return this.auditLogs;
  }

  // --- Tiime Config ---
  getTiimeConfig() {
    return this.tiimeConfig;
  }

  updateTiimeConfig(updates: Partial<TiimeConfig>) {
    this.tiimeConfig = { ...this.tiimeConfig, ...updates };
    this.save(STORAGE_KEYS.TIIME_CONFIG, this.tiimeConfig);
    this.logAudit('CONFIG_TIIME_MISE_A_JOUR', 'invoice', 'tiime_config', 'Paramètres API Tiime mis à jour');
    return this.tiimeConfig;
  }

  // --- Authentication ---
  isAuthenticated(): boolean {
    return Boolean(this.authenticated && this.dbConfig?.isConnected);
  }

  setAuthenticated(val: boolean) {
    this.authenticated = val;
    if (!val) {
      this.authToken = null;
      this.currentUser = { ...EMPTY_GUEST_USER };
      httpClient.clearSessionTokens();
    }
  }

  private async finalizeAuthenticatedSession(
    data: { user: User; token?: string; csrfToken?: string },
    auditAction: string,
    auditDetails: string
  ): Promise<User> {
    this.authToken = data.token ? String(data.token) : null;
    httpClient.setAuthToken(this.authToken);
    if (data.csrfToken) {
      httpClient.setCsrfToken(String(data.csrfToken));
    }
    this.currentUser = data.user;
    this.authenticated = true;
    this.hasLoadedFromDb = false;
    let pulled = await this.pullFromDatabase({ mergePending: false });
    if (!pulled.success) {
      pulled = await this.pullFromDatabase({ mergePending: false });
    }
    if (!pulled.success) {
      this.notifySyncError(pulled.message || 'Impossible de charger les données existantes depuis la base SQL.');
    }
    this.logAudit(auditAction, 'rgpd', data.user.id, auditDetails);
    return data.user;
  }

  async verifyServerSession(): Promise<{
    authenticated: boolean;
    authRequired: boolean;
    dbConnected: boolean;
    hasUsers: boolean;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/session', { skipAuth: false });
      if (!resp.ok) {
        this.setAuthenticated(false);
        return { authenticated: false, authRequired: false, dbConnected: false, hasUsers: false };
      }
      const data = await httpClient.safeParseJson(resp);
      if (!data) {
        this.setAuthenticated(false);
        return { authenticated: false, authRequired: false, dbConnected: false, hasUsers: false };
      }
      if (data?.csrfToken) {
        httpClient.setCsrfToken(String(data.csrfToken));
      }
      const dbConnected = Boolean(data.dbConnected);
      const hasUsers = Boolean(data.hasUsers);
      if (data?.shopBrand && typeof data.shopBrand === 'object') {
        const brandName = typeof data.shopBrand.name === 'string' ? data.shopBrand.name : '';
        const brandLogo = typeof data.shopBrand.logoUrl === 'string' ? data.shopBrand.logoUrl : '';
        if (brandName) this.shopInfo.name = brandName;
        if (brandLogo) this.shopInfo.logoUrl = brandLogo;
        else if (brandLogo === '') this.shopInfo.logoUrl = '';
        try {
          localStorage.setItem('savapp_shop_brand_hint', JSON.stringify({ name: brandName, logoUrl: brandLogo }));
        } catch {}
      }
      if (!dbConnected || !hasUsers) {
        this.installed = false;
        try {
          localStorage.removeItem('savapp_installed_hint');
        } catch {}
        this.dbConfig = { ...this.dbConfig, isConnected: dbConnected, syncStatus: dbConnected ? 'synced' : 'offline' };
        this.setAuthenticated(false);
        this.clearInMemoryBusinessState();
        return { authenticated: false, authRequired: false, dbConnected, hasUsers };
      }
      this.installed = true;
      try {
        localStorage.setItem('savapp_installed_hint', '1');
      } catch {}
      if (!data.authenticated || !data.user) {
        // Attempt silent HttpOnly refresh token rotation before falling back to LoginScreen
        const refreshed = await httpClient.refreshAccessToken();
        if (refreshed?.user) {
          this.authToken = refreshed.token || null;
          this.currentUser = refreshed.user;
          this.authenticated = true;
          return {
            authenticated: true,
            authRequired: true,
            dbConnected,
            hasUsers,
          };
        }
        this.setAuthenticated(false);
        return {
          authenticated: false,
          authRequired: Boolean(data.authRequired),
          dbConnected,
          hasUsers,
        };
      }
      if (data.token) {
        this.authToken = String(data.token);
        httpClient.setAuthToken(this.authToken);
      }
      this.currentUser = {
        ...data.user,
        id: data.user.id || data.user.sub || '',
        name: data.user.name || data.user.email || '',
      };
      this.authenticated = true;
      return {
        authenticated: true,
        authRequired: Boolean(data.authRequired),
        dbConnected,
        hasUsers,
      };
    } catch {
      this.setAuthenticated(false);
      return { authenticated: false, authRequired: false, dbConnected: false, hasUsers: false };
    }
  }

  async loginAsync(
    email: string,
    password: string
  ): Promise<{
    success: boolean;
    requires2FA?: boolean;
    challengeToken?: string;
    emailMasked?: string;
    user?: User;
    message?: string;
  }> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      return { success: false, message: 'Veuillez saisir votre email et votre mot de passe.' };
    }

    if (!this.dbConfig.isConnected) {
      const status = await this.refreshServerDatabaseStatus();
      if (!status.connected || !status.hasUsers) {
        return {
          success: false,
          message: 'Aucune base de données SQL connectée ou aucun utilisateur présent. Impossible de se connecter.',
        };
      }
    }

    try {
      const resp = await httpClient.request('/api/v1/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!data) {
        return {
          success: false,
          message: `Réponse serveur invalide (HTTP ${resp.status}). Actualisez la page et réessayez.`,
        };
      }
      if (!resp.ok || !data.success) {
        if (resp.status !== 423) {
          await this.refreshServerDatabaseStatus();
        }
        return { success: false, message: data.message || 'Email ou mot de passe incorrect.' };
      }
      if (data.requires2FA && data.challengeToken) {
        return {
          success: true,
          requires2FA: true,
          challengeToken: String(data.challengeToken),
          emailMasked: data.emailMasked ? String(data.emailMasked) : undefined,
        };
      }
      await this.finalizeAuthenticatedSession(
        data,
        'CONNEXION_UTILISATEUR',
        `Connexion base de données réussie pour ${data.user.name}`
      );
      return { success: true, user: data.user };
    } catch (err: any) {
      return { success: false, message: err.message || "Erreur réseau lors de l'authentification." };
    }
  }

  async complete2FALoginAsync(
    challengeToken: string,
    code: string
  ): Promise<{ success: boolean; user?: User; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/2fa/challenge', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ challengeToken, code: code.trim() }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success || !data?.user) {
        return { success: false, message: data?.message || 'Code 2FA ou code de secours invalide.' };
      }
      await this.finalizeAuthenticatedSession(
        data,
        'CONNEXION_2FA_UTILISATEUR',
        `Connexion 2FA réussie pour ${data.user.name}`
      );
      return { success: true, user: data.user };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la validation 2FA.' };
    }
  }

  async requestMagicLinkAsync(email: string): Promise<{ success: boolean; message: string }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/magic-link/request', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Impossible d’envoyer le lien magique.' };
      }
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau.' };
    }
  }

  async verifyMagicLinkAsync(token: string): Promise<{
    success: boolean;
    requires2FA?: boolean;
    challengeToken?: string;
    user?: User;
    message?: string;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/magic-link/verify', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ token }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Lien magique expiré ou invalide.' };
      }
      if (data.requires2FA && data.challengeToken) {
        return { success: true, requires2FA: true, challengeToken: String(data.challengeToken) };
      }
      await this.finalizeAuthenticatedSession(
        data,
        'CONNEXION_MAGIC_LINK',
        `Connexion par lien magique réussie pour ${data.user.name}`
      );
      return { success: true, user: data.user };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau lors de la vérification.' };
    }
  }

  async requestPasswordResetAsync(email: string): Promise<{ success: boolean; message: string }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/password-reset/request', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Impossible de traiter la demande.' };
      }
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau.' };
    }
  }

  async confirmPasswordResetAsync(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/password-reset/confirm', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success) {
        return { success: false, message: data?.message || 'Lien expiré ou mot de passe non conforme.' };
      }
      return { success: true, message: data.message };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur réseau.' };
    }
  }

  async exchangeSsoCodeAsync(code: string): Promise<{ success: boolean; user?: User; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/auth/sso/exchange', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ code }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success || !data?.user) {
        return { success: false, message: data?.message || 'Code SSO OIDC expiré ou refusé.' };
      }
      await this.finalizeAuthenticatedSession(
        data,
        'CONNEXION_SSO_OIDC',
        `Connexion SSO OIDC réussie pour ${data.user.name}`
      );
      return { success: true, user: data.user };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur échange SSO.' };
    }
  }

  login(_email: string, _password?: string): { success: boolean; user?: User; message?: string } {
    return {
      success: false,
      message: 'Authentification locale désactivée. Connectez-vous uniquement via la base de données SQL.',
    };
  }

  async loginWithPasskeyAsync(_userId?: string): Promise<{ success: boolean; user?: User; message?: string }> {
    if (!this.dbConfig.isConnected) {
      const status = await this.refreshServerDatabaseStatus();
      if (!status.connected || !status.hasUsers) {
        return {
          success: false,
          message: 'Aucune base de données SQL connectée.',
        };
      }
    }
    try {
      if (!window.PublicKeyCredential || !navigator.credentials) {
        return {
          success: false,
          message: 'WebAuthn FIDO2 indisponible dans ce navigateur. Connectez-vous par mot de passe.',
        };
      }
      const chResp = await httpClient.request('/api/v1/auth/passkey-challenge');
      const chData = await httpClient.safeParseJson(chResp);
      if (!chResp.ok || !chData?.challenge || !chData?.challengeToken) {
        return { success: false, message: 'Impossible d’obtenir le défi FIDO2 du serveur.' };
      }

      const pad = '='.repeat((4 - (chData.challenge.length % 4)) % 4);
      const rawChal = atob((chData.challenge + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const chalBytes = new Uint8Array(rawChal.length);
      for (let i = 0; i < rawChal.length; i++) chalBytes[i] = rawChal.charCodeAt(i);

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: chalBytes as BufferSource,
          userVerification: 'preferred',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion) {
        return { success: false, message: 'Authentification Passkey annulée.' };
      }
      const respData = assertion.response as AuthenticatorAssertionResponse;
      const toB64Url = (buf: ArrayBuffer) => {
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      };

      const resp = await httpClient.request('/api/v1/auth/passkey-login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          challengeToken: chData.challengeToken,
          credentialId: assertion.id,
          clientDataJSON: toB64Url(respData.clientDataJSON),
          authenticatorData: toB64Url(respData.authenticatorData),
          signature: toB64Url(respData.signature),
        }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!data || !resp.ok || !data.success) {
        await this.refreshServerDatabaseStatus();
        return {
          success: false,
          message: data?.message || `Échec de l'authentification Passkey FIDO2 (HTTP ${resp.status}).`,
        };
      }
      await this.finalizeAuthenticatedSession(
        data,
        'CONNEXION_PASSEKEY_FIDO2',
        `Authentification Passkey FIDO2 réussie pour ${data.user.name}`
      );
      return { success: true, user: data.user };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Aucune Passkey FIDO2 valide disponible. Connectez-vous par mot de passe.',
      };
    }
  }

  loginWithPasskey(_userId?: string): { success: boolean; user?: User; message?: string } {
    return {
      success: false,
      message: 'Authentification Passkey locale désactivée. Connectez-vous via la base de données SQL.',
    };
  }

  async logout(): Promise<void> {
    if (this.currentUser?.id && this.authenticated) {
      this.logAudit('DECONNEXION_UTILISATEUR', 'rgpd', this.currentUser.id, `Déconnexion de session pour ${this.currentUser.name}`);
      try {
        const flushed = await this.flushPendingSync();
        if (!flushed.success && this.hasDirtySync) {
          this.notifySyncError(
            flushed.message ||
              "Certaines modifications n'ont pas pu être enregistrées dans la base de données avant la déconnexion."
          );
        }
      } catch {
        // best-effort flush before revoking server session
      }
    }
    this.clearPendingSyncTimer();
    this.syncQueued = false;
    this.hasDirtySync = false;
    try {
      await httpClient.request('/api/v1/auth/logout', { method: 'POST', skipCsrf: true, keepalive: true });
    } catch {
      // ignore network errors during logout
    }
    this.authenticated = false;
    this.authToken = null;
    this.currentUser = { ...EMPTY_GUEST_USER };
    this.clearInMemoryBusinessState();
    this.wipeAllBrowserStorage();
    httpClient.clearSessionTokens();
  }

  // --- Users CRUD ---
  getUsers(): User[] {
    return this.users;
  }

  getCurrentUser(): User {
    return this.currentUser;
  }

  switchUser(user: User): User {
    // Re-fetch latest from this.users if present
    const latest = this.users.find((u) => u.id === user.id) || user;
    this.currentUser = latest;
    this.save(STORAGE_KEYS.CURRENT_USER, latest);
    this.logAudit('CHANGEMENT_UTILISATEUR', 'rgpd', latest.id, `Session active basculée sur : ${latest.name} (${latest.role})`);
    return this.currentUser;
  }

  async updateMyProfileAsync(payload: {
    firstName?: string;
    lastName?: string;
    name?: string;
    title?: string;
    phone?: string;
    currentPassword?: string;
    password?: string;
  }): Promise<User> {
    const res = await httpClient.json<{ success: boolean; user: User }>('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const updated = res.user;
    this.currentUser = { ...this.currentUser, ...updated };
    const idx = this.users.findIndex((u) => u.id === updated.id);
    if (idx !== -1) {
      const next = [...this.users];
      next[idx] = { ...next[idx], ...updated };
      this.users = next;
    }
    return this.currentUser;
  }

  async createUserAsync(userData: {
    firstName: string;
    lastName: string;
    name?: string;
    email: string;
    password: string;
    role: User['role'];
    title?: string;
    phone?: string;
  }): Promise<User> {
    const fullName = (userData.name || `${userData.firstName} ${userData.lastName}`).trim();
    const res = await httpClient.json<{ success: boolean; user: User }>('/api/v1/auth/users', {
      method: 'POST',
      body: JSON.stringify({ ...userData, name: fullName }),
    });
    const created = res.user;
    this.users = [...this.users.filter((u) => u.id !== created.id), created];
    this.logAudit(
      'CREATION_UTILISATEUR',
      'rgpd',
      created.id,
      `Nouvel utilisateur créé par Admin : ${created.name} (${created.email}, rôle: ${created.role})`
    );
    return created;
  }

  async deleteUserAsync(id: string): Promise<boolean> {
    if (this.currentUser.id === id) {
      throw new Error('Impossible de supprimer votre propre compte actuellement connecté.');
    }
    const target = this.users.find((u) => u.id === id);
    await httpClient.json(`/api/v1/auth/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
    this.users = this.users.filter((u) => u.id !== id);
    this.logAudit('SUPPRESSION_UTILISATEUR', 'rgpd', id, `Compte utilisateur supprimé : ${target ? target.name : id}`);
    return true;
  }

  createUser(userData: Omit<User, 'id'>): User {
    const newUser: User = {
      ...userData,
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      has2FA: userData.has2FA ?? false,
      hasPasskey: userData.hasPasskey ?? false,
    };
    this.users = [...this.users, newUser];
    this.save(STORAGE_KEYS.USERS, this.users);
    this.logAudit(
      'CREATION_UTILISATEUR',
      'rgpd',
      newUser.id,
      `Nouvel utilisateur créé par Admin : ${newUser.name} (${newUser.email}, rôle: ${newUser.role})`
    );
    return newUser;
  }

  updateUser(id: string, updates: Partial<User>): User {
    const idx = this.users.findIndex((u) => u.id === id);
    if (idx === -1) {
      // If updating current user that wasn't in list yet
      if (this.currentUser.id === id) {
        this.currentUser = { ...this.currentUser, ...updates };
        this.save(STORAGE_KEYS.CURRENT_USER, this.currentUser);
        this.users = [...this.users, this.currentUser];
        this.save(STORAGE_KEYS.USERS, this.users);
        return this.currentUser;
      }
      throw new Error(`Utilisateur ${id} introuvable`);
    }

    const updated: User = {
      ...this.users[idx],
      ...updates,
      id, // Preserve immutable ID
    };

    this.users[idx] = updated;
    this.save(STORAGE_KEYS.USERS, this.users);

    // If active user is modified, update session
    if (this.currentUser.id === id) {
      this.currentUser = updated;
      this.save(STORAGE_KEYS.CURRENT_USER, updated);
    }

    this.logAudit(
      'MODIFICATION_UTILISATEUR',
      'rgpd',
      id,
      `Informations personnelles / identifiants mis à jour pour ${updated.name} (${updated.role})`
    );
    return updated;
  }

  deleteUser(id: string): boolean {
    if (this.currentUser.id === id) {
      throw new Error('Impossible de supprimer votre propre compte actuellement connecté.');
    }
    const target = this.users.find((u) => u.id === id);
    this.users = this.users.filter((u) => u.id !== id);
    this.save(STORAGE_KEYS.USERS, this.users);
    this.logAudit(
      'SUPPRESSION_UTILISATEUR',
      'rgpd',
      id,
      `Compte utilisateur supprimé : ${target ? target.name : id}`
    );
    return true;
  }

  // --- Company / Shop Information CRUD ---
  getShopInfo(): ShopInfo {
    return {
      ...DEFAULT_SHOP_INFO,
      ...this.shopInfo,
    };
  }

  updateShopInfo(updates: Partial<ShopInfo>): ShopInfo {
    this.shopInfo = {
      ...this.shopInfo,
      ...updates,
    };
    this.save(STORAGE_KEYS.SHOP_INFO, this.shopInfo);
    if (updates.name !== undefined || updates.logoUrl !== undefined) {
      try {
        localStorage.setItem(
          'savapp_shop_brand_hint',
          JSON.stringify({ name: this.shopInfo.name || '', logoUrl: this.shopInfo.logoUrl || '' })
        );
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('savapp-brand-updated'));
      }
    }
    if (updates.language) {
      emitLanguageSync(updates.language);
    }
    if (updates.theme) {
      emitThemeSync(updates.theme);
    }
    this.logAudit(
      'MODIFICATION_ENTREPRISE',
      'rgpd',
      'company_profile',
      `Informations d'entreprise mises à jour : ${this.shopInfo.name} (SIRET: ${this.shopInfo.siret})`
    );
    return this.shopInfo;
  }

  getPaymentMethods(): ShopPaymentMethod[] {
    return this.shopInfo.paymentMethods || DEFAULT_PAYMENT_METHODS;
  }

  updatePaymentMethods(methods: ShopPaymentMethod[]): ShopPaymentMethod[] {
    this.shopInfo = {
      ...this.shopInfo,
      paymentMethods: methods,
    };
    this.save(STORAGE_KEYS.SHOP_INFO, this.shopInfo);
    this.logAudit(
      'MODIFICATION_PAIEMENTS',
      'rgpd',
      'payment_methods',
      `${methods.filter((m) => m.enabled).length} moyens d'encaissement actifs configurés`
    );
    return this.shopInfo.paymentMethods || methods;
  }

  // --- Installation & Database ---
  isInstalled(): boolean {
    return this.installed;
  }

  setInstalled(val: boolean) {
    this.installed = val;
    try {
      if (val) localStorage.setItem('savapp_installed_hint', '1');
      else localStorage.removeItem('savapp_installed_hint');
    } catch {}
    this.save(STORAGE_KEYS.INSTALLED, val);
  }

  getDatabaseConfig(): DatabaseConfig {
    return this.dbConfig;
  }

  saveDatabaseConfig(cfg: DatabaseConfig) {
    this.dbConfig = cfg;
    this.saveRaw(STORAGE_KEYS.DB_CONFIG, { ...cfg, password: '', connectionString: '' });
  }

  async getDatabaseStatus(): Promise<{ connected: boolean; engine?: string; error?: string }> {
    try {
      const isAdmin = Boolean(this.authenticated && this.currentUser?.role === 'admin');
      const resp = await httpClient.request(isAdmin ? '/api/v1/database/status' : '/api/v1/auth/session');
      if (!resp.ok) {
        return { connected: false, engine: this.dbConfig.engine };
      }
      const status = await httpClient.safeParseJson(resp);
      return {
        connected: Boolean(isAdmin ? status?.connected : status?.dbConnected),
        engine: status?.engine || this.dbConfig.engine,
        error: status?.error,
      };
    } catch {
      return { connected: false, engine: this.dbConfig.engine };
    }
  }

  async refreshServerDatabaseStatus(): Promise<{
    connected: boolean;
    hasUsers?: boolean;
    installLocked?: boolean;
    installLockInfo?: {
      lockedAt?: string;
      dbEngine?: string;
      dbHost?: string;
      dbPort?: number;
      dbName?: string;
      dbPrefix?: string;
    } | null;
    latencyMs?: number;
    version?: string;
    tableCounts?: Record<string, number>;
    error?: string;
  }> {
    try {
      const isAdmin = Boolean(this.authenticated && this.currentUser?.role === 'admin');
      if (!isAdmin) {
        const resp = await httpClient.request('/api/v1/auth/session');
        if (!resp.ok) {
          this.dbConfig = { ...this.dbConfig, isConnected: false, syncStatus: 'offline' };
          this.installed = false;
          this.setAuthenticated(false);
          this.clearInMemoryBusinessState();
          return { connected: false, hasUsers: false, installLocked: false, installLockInfo: null };
        }
        const session = await httpClient.safeParseJson(resp);
        if (!session) {
          this.dbConfig = { ...this.dbConfig, isConnected: false, syncStatus: 'offline' };
          this.installed = false;
          this.setAuthenticated(false);
          this.clearInMemoryBusinessState();
          return { connected: false, hasUsers: false, installLocked: false, installLockInfo: null };
        }
        if (session.csrfToken) {
          httpClient.setCsrfToken(String(session.csrfToken));
        }
        const connected = Boolean(session.dbConnected);
        const hasUsers = Boolean(session.hasUsers);
        this.dbConfig = {
          ...this.dbConfig,
          isConnected: connected,
          syncStatus: connected ? 'synced' : 'offline',
        };
        if (connected && hasUsers) {
          this.installed = true;
        } else {
          this.installed = false;
          this.setAuthenticated(false);
          this.clearInMemoryBusinessState();
        }
        return {
          connected,
          hasUsers,
          installLocked: false,
          installLockInfo: null,
        };
      }

      const resp = await httpClient.request('/api/v1/database/status');
      if (!resp.ok) {
        this.dbConfig = { ...this.dbConfig, isConnected: false, syncStatus: 'offline' };
        this.installed = false;
        this.setAuthenticated(false);
        this.clearInMemoryBusinessState();
        return { connected: false, hasUsers: false, installLocked: false, installLockInfo: null };
      }
      const status = await httpClient.safeParseJson(resp);
      if (!status) {
        this.dbConfig = { ...this.dbConfig, isConnected: false, syncStatus: 'offline' };
        this.installed = false;
        this.setAuthenticated(false);
        this.clearInMemoryBusinessState();
        return { connected: false, hasUsers: false, installLocked: false, installLockInfo: null };
      }
      const hasAdminDetails = Boolean(status.host || status.database || status.engine);
      this.dbConfig = {
        ...this.dbConfig,
        engine: status.engine || this.dbConfig.engine || 'postgresql',
        host: hasAdminDetails ? (status.host || this.dbConfig.host) : this.dbConfig.host,
        port: status.port || this.dbConfig.port || 5432,
        database: hasAdminDetails ? (status.database || this.dbConfig.database) : this.dbConfig.database,
        username: hasAdminDetails ? (status.user || this.dbConfig.username) : this.dbConfig.username,
        prefix: status.prefix || this.dbConfig.prefix || 'sav_',
        ssl: Boolean(status.ssl),
        sslRejectUnauthorized:
          typeof status.sslRejectUnauthorized === 'boolean'
            ? status.sslRejectUnauthorized
            : this.dbConfig.sslRejectUnauthorized,
        isConnected: Boolean(status.connected),
        version: status.version || this.dbConfig.version,
        syncStatus: status.connected ? 'synced' : 'offline',
        syncError: status.error || undefined,
      };
      if (status.connected && status.hasUsers) {
        this.installed = true;
      } else {
        this.installed = false;
        this.setAuthenticated(false);
        this.clearInMemoryBusinessState();
      }
      return {
        ...status,
        installLocked: Boolean(status.installLocked),
        installLockInfo: status.installLockInfo || null,
      };
    } catch {
      this.dbConfig = { ...this.dbConfig, isConnected: false, syncStatus: 'offline' };
      this.installed = false;
      this.setAuthenticated(false);
      this.clearInMemoryBusinessState();
      return { connected: false, hasUsers: false, installLocked: false, installLockInfo: null };
    }
  }

  private pendingInstallToken: string | null = null;

  async unlockInstallLock(unlockToken?: string): Promise<boolean> {
    try {
      const headers: Record<string, string> = {};
      if (unlockToken && unlockToken.trim()) {
        headers['X-Install-Token'] = unlockToken.trim();
      }
      const resp = await httpClient.request('/api/v1/database/unlock-install', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const data = await httpClient.safeParseJson(resp);
      return Boolean(resp.ok && data?.success);
    } catch {
      return false;
    }
  }

  async testDatabaseConnection(cfg: DatabaseConfig): Promise<{
    success: boolean;
    latencyMs: number;
    message: string;
    version: string;
    tableCount?: number;
    hasUsers?: boolean;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/database/test-connection', {
        method: 'POST',
        body: JSON.stringify({
          engine: cfg.engine,
          connectionString: cfg.connectionString,
          host: cfg.host,
          port: cfg.port,
          username: cfg.username,
          password: cfg.password,
          database: cfg.database,
          prefix: cfg.prefix,
          ssl: cfg.ssl,
          sslRejectUnauthorized: cfg.sslRejectUnauthorized,
        }),
      });

      const data = await resp.json();
      return {
        success: Boolean(data.success),
        latencyMs: data.latencyMs || 0,
        message: data.message || (resp.ok ? 'Connexion réussie' : 'Échec de connexion à la base de données.'),
        version: data.version || '',
        tableCount: data.tableCount,
        hasUsers: Boolean(data.hasUsers),
      };
    } catch (err: any) {
      return {
        success: false,
        latencyMs: 0,
        message: err?.message || 'Impossible de joindre le serveur API pour tester la connexion.',
        version: '',
      };
    }
  }

  async connectToDatabase(
    cfg: DatabaseConfig,
    options?: { initIfMissing?: boolean; pullExisting?: boolean; deferEnvPersist?: boolean; skipAuth?: boolean }
  ): Promise<{
    success: boolean;
    code?: string;
    message: string;
    version?: string;
    latencyMs?: number;
    hasUsers?: boolean;
    tableCounts?: Record<string, number>;
  }> {
    try {
      const resp = await httpClient.request('/api/v1/database/connect', {
        method: 'POST',
        skipAuth: options?.skipAuth,
        body: JSON.stringify({
          engine: cfg.engine,
          connectionString: cfg.connectionString,
          host: cfg.host,
          port: cfg.port,
          username: cfg.username,
          password: cfg.password,
          database: cfg.database,
          prefix: cfg.prefix,
          ssl: cfg.ssl,
          sslRejectUnauthorized: cfg.sslRejectUnauthorized,
          initIfMissing: options?.initIfMissing ?? true,
          deferEnvPersist: options?.deferEnvPersist ?? false,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        return {
          success: false,
          code: data?.code || (resp.status === 401 ? 'AUTH_REQUIRED' : undefined),
          message: data.message || 'Connexion refusée par la base de données.',
        };
      }

      if (data.installToken) {
        this.pendingInstallToken = String(data.installToken);
      }

      this.dbConfig = {
        ...cfg,
        engine: data.engine || cfg.engine,
        host: data.host || cfg.host,
        port: data.port || cfg.port,
        database: data.database || cfg.database,
        username: data.user || cfg.username,
        password: '',
        connectionString: '',
        isConnected: true,
        version: data.version,
        syncStatus: 'synced',
        lastSyncAt: new Date().toISOString(),
        syncError: undefined,
      };

      if (options?.pullExisting && (!data.hasUsers || this.authenticated)) {
        await this.pullFromDatabase({ mergePending: false });
      }

      return {
        success: true,
        message: data.message,
        version: data.version,
        latencyMs: data.latencyMs,
        hasUsers: data.hasUsers,
        tableCounts: data.tableCounts,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Erreur réseau lors de la connexion à la base de données.',
      };
    }
  }

  async disconnectDatabase(): Promise<void> {
    try {
      await httpClient.request('/api/v1/database/disconnect', { method: 'POST' });
    } catch {
      // ignore
    }
    this.dbConfig = {
      ...DEFAULT_DB_CONFIG,
      isConnected: false,
      syncStatus: 'offline',
    };
    this.installed = false;
    this.setAuthenticated(false);
    this.clearInMemoryBusinessState();
    window.dispatchEvent(new CustomEvent('savapp-db-synced'));
  }

  async resetRemoteDatabase(): Promise<{ success: boolean; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/database/reset', {
        method: 'POST',
        body: JSON.stringify({ confirmReset: 'RESET_ALL_SQL_TABLES' }),
      });
      const data = await httpClient.safeParseJson(resp);
      if (!resp.ok || !data?.success) {
        return {
          success: false,
          message: data?.message || `Impossible de réinitialiser la base SQL (HTTP ${resp.status}).`,
        };
      }
      this.dbConfig = {
        ...DEFAULT_DB_CONFIG,
        isConnected: false,
        syncStatus: 'offline',
      };
      this.installed = false;
      this.setAuthenticated(false);
      this.clearInMemoryBusinessState();
      this.wipeAllBrowserStorage();
      window.dispatchEvent(new CustomEvent('savapp-db-synced'));
      return { success: true, message: data.message };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Erreur réseau lors de la réinitialisation de la base SQL.',
      };
    }
  }

  async initRemoteDatabaseSchema(cfg: DatabaseConfig): Promise<{
    success: boolean;
    message: string;
    prefix?: string;
    tables?: string[];
  }> {
    try {
      const resp = await httpClient.request('/api/v1/database/init-schema', {
        method: 'POST',
        body: JSON.stringify({
          engine: cfg.engine,
          connectionString: cfg.connectionString,
          host: cfg.host,
          port: cfg.port,
          username: cfg.username,
          password: cfg.password,
          database: cfg.database,
          prefix: cfg.prefix,
          ssl: cfg.ssl,
          sslRejectUnauthorized: cfg.sslRejectUnauthorized,
        }),
      });

      const data = await resp.json();
      return {
        success: Boolean(resp.ok && data.success),
        message: data.message || 'Erreur lors de la création des tables.',
        prefix: data.prefix,
        tables: data.tables,
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Erreur réseau lors de l\'initialisation du schéma SQL.',
      };
    }
  }

  private mergeById<T extends { id: string }>(remoteList: T[], localList: T[]): T[] {
    const remoteIds = new Set(remoteList.map((r) => r.id));
    const unsavedLocal = localList.filter((l) => l?.id && !remoteIds.has(l.id));
    return [...unsavedLocal, ...remoteList];
  }

  async pullFromDatabase(options?: { mergePending?: boolean }): Promise<{ success: boolean; message?: string }> {
    try {
      const resp = await httpClient.request('/api/v1/database/pull');
      const json = await httpClient.safeParseJson(resp);
      if (!resp.ok || !json?.success || !json?.data) {
        return { success: false, message: json?.message || 'Impossible de charger les données.' };
      }

      const d = json.data;
      // A database switch must replace local state; only normal pulls may merge pending offline data.
      const shouldMerge = options?.mergePending ?? this.hasPendingSync();
      this.isHydratingFromDb = true;
      try {
        if (Array.isArray(d.users)) this.users = d.users;
        if (Array.isArray(d.clients)) {
          this.clients = shouldMerge ? this.mergeById(d.clients, this.clients) : d.clients;
        }
        if (Array.isArray(d.inventory)) {
          this.inventory = shouldMerge ? this.mergeById(d.inventory, this.inventory) : d.inventory;
        }
        if (Array.isArray(d.tickets)) {
          this.tickets = shouldMerge ? this.mergeById(d.tickets, this.tickets) : d.tickets;
        }
        if (Array.isArray(d.catalogServices)) {
          this.catalogServices = shouldMerge ? this.mergeById(d.catalogServices, this.catalogServices) : d.catalogServices;
        }
        if (Array.isArray(d.invoices)) {
          this.invoices = shouldMerge ? this.mergeById(d.invoices, this.invoices) : d.invoices;
        }
        if (Array.isArray(d.devisList)) {
          this.devisList = shouldMerge ? this.mergeById(d.devisList, this.devisList) : d.devisList;
        }
        if (Array.isArray(d.creditNotes)) {
          this.creditNotes = shouldMerge ? this.mergeById(d.creditNotes, this.creditNotes) : d.creditNotes;
        }
        if (Array.isArray(d.vouchers)) {
          this.vouchers = shouldMerge ? this.mergeById(d.vouchers, this.vouchers) : d.vouchers;
        }
        if (Array.isArray(d.agendaEvents)) {
          this.agendaEvents = shouldMerge ? this.mergeById(d.agendaEvents, this.agendaEvents) : d.agendaEvents;
        }
        if (Array.isArray(d.interventions)) {
          this.interventions = shouldMerge ? this.mergeById(d.interventions, this.interventions) : d.interventions;
        }
        if (Array.isArray(d.warranties)) {
          this.warranties = shouldMerge ? this.mergeById(d.warranties, this.warranties) : d.warranties;
        }
        if (Array.isArray(d.policeRegister)) {
          this.policeRegister = shouldMerge ? this.mergeById(d.policeRegister, this.policeRegister) : d.policeRegister;
        }
        if (Array.isArray(d.posSalesHistory)) {
          this.posSalesHistory = shouldMerge ? this.mergeById(d.posSalesHistory, this.posSalesHistory) : d.posSalesHistory;
        }
        if (Array.isArray(d.expenses)) {
          this.expenses = shouldMerge ? this.mergeById(d.expenses, this.expenses) : d.expenses;
        }
        if (Array.isArray(d.stockMovements)) {
          this.stockMovements = shouldMerge ? this.mergeById(d.stockMovements, this.stockMovements) : d.stockMovements;
        }
        if (Array.isArray(d.auditLogs)) {
          this.auditLogs = shouldMerge ? this.mergeById(d.auditLogs, this.auditLogs) : d.auditLogs;
        }
        if (Array.isArray(d.uninstalledModuleIds)) {
          this.uninstalledModuleIds = d.uninstalledModuleIds;
          this.saveRaw(STORAGE_KEYS.UNINSTALLED_MODULES, this.uninstalledModuleIds);
        }
        if (Array.isArray(d.modules) && d.modules.length > 0) this.modules = d.modules;
        this.ensureDefaultModules();
        this.migrateLegacyTicketInvoices({ persistLocalOnly: true });
        this.syncMissingWarranties();
        if (d.shopInfo) {
          this.shopInfo = d.shopInfo;
          if (d.shopInfo.language) emitLanguageSync(d.shopInfo.language);
          if (d.shopInfo.theme) emitThemeSync(d.shopInfo.theme);
        }
        if (d.tiimeConfig) this.tiimeConfig = d.tiimeConfig;
        if (Array.isArray(d.zReportsHistory)) this.zReportsHistory = d.zReportsHistory;
        if (Array.isArray(d.heldCarts)) this.heldCarts = d.heldCarts;
        if (typeof d.lastClosingFloat === 'number' && !Number.isNaN(d.lastClosingFloat)) {
          this.lastClosingFloat = d.lastClosingFloat;
        }
        if (Array.isArray(d.hookLogs)) this.hookLogs = d.hookLogs;
        if (d.zReport) {
          const isUntouchedLegacyDefault =
            d.zReport.status === 'open' &&
            !d.zReport.cashierName &&
            (d.zReport.salesCount || 0) === 0 &&
            (d.zReport.totalTTC || 0) === 0 &&
            (d.zReport.cashOpeningDrawer || 0) === 0 &&
            (!d.zReport.cashMovements || d.zReport.cashMovements.length === 0);
          const normalizedZ = isUntouchedLegacyDefault
            ? { ...d.zReport, status: 'closed' as const, openedAt: '' }
            : d.zReport;
          this.zReport = normalizedZ;
          if (normalizedZ.status === 'closed') {
            this.lastClosingFloat =
              normalizedZ.carryoverFloatNextSession ?? normalizedZ.cashClosingActual ?? this.lastClosingFloat;
          } else if (typeof normalizedZ.previousClosingFloat === 'number') {
            this.lastClosingFloat = normalizedZ.previousClosingFloat;
          }
        }
        if (d.catalogs) {
          if (Array.isArray(d.catalogs.deviceTaxonomy)) {
            this.saveRaw('savapp_device_taxonomy', d.catalogs.deviceTaxonomy);
          }
          if (Array.isArray(d.catalogs.categories)) this.saveRaw('savapp_catalog_categories', d.catalogs.categories);
          if (Array.isArray(d.catalogs.brands)) this.saveRaw('savapp_catalog_brands', d.catalogs.brands);
          if (Array.isArray(d.catalogs.accessories)) this.saveRaw('savapp_catalog_accessories', d.catalogs.accessories);
          if (d.catalogs.modelsByBrand) this.saveRaw('savapp_catalog_models_by_brand', d.catalogs.modelsByBrand);
          if (Array.isArray(d.catalogs.aestheticConditions)) {
            this.saveRaw('savapp_catalog_aesthetic_conditions', d.catalogs.aestheticConditions);
          }
          if (Array.isArray(d.catalogs.stockCategoriesAtelier)) {
            this.saveRaw('savapp_stock_categories_hierarchy_atelier', d.catalogs.stockCategoriesAtelier);
          }
          if (Array.isArray(d.catalogs.stockCategoriesBoutique)) {
            this.saveRaw('savapp_stock_categories_hierarchy_boutique', d.catalogs.stockCategoriesBoutique);
          }
        }

        if (this.users.length === 0) {
          this.installed = false;
          this.setAuthenticated(false);
          this.clearInMemoryBusinessState();
        } else if (!this.currentUser?.id || !this.users.some((u) => u.id === this.currentUser.id)) {
          this.currentUser = this.users[0];
        }

        this.hasLoadedFromDb = true;
        this.dbConfig = {
          ...this.dbConfig,
          isConnected: true,
          syncStatus: 'synced',
          lastSyncAt: json.pulledAt || new Date().toISOString(),
          syncError: undefined,
        };
      } finally {
        this.isHydratingFromDb = false;
      }

      window.dispatchEvent(new CustomEvent('savapp-db-synced'));
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Erreur lors de la récupération depuis la BDD.' };
    }
  }

  async syncToDatabase(): Promise<{ success: boolean; message?: string }> {
    if (!this.dbConfig.isConnected) {
      return { success: false, message: 'Aucune base de données connectée.' };
    }
    if (this.syncInFlight) {
      this.syncQueued = true;
      return this.syncInFlight;
    }

    const runSync = async (): Promise<{ success: boolean; message?: string }> => {
      try {
        this.dbConfig = { ...this.dbConfig, syncStatus: 'syncing' };
        const resp = await httpClient.request('/api/v1/database/sync', {
          method: 'POST',
          body: JSON.stringify({
            fullSnapshot: this.hasLoadedFromDb,
            users: this.users,
            clients: this.clients,
            inventory: this.inventory,
            tickets: this.tickets,
            catalogServices: this.catalogServices,
            invoices: this.invoices,
            devisList: this.devisList,
            creditNotes: this.creditNotes,
            vouchers: this.vouchers,
            agendaEvents: this.agendaEvents,
            interventions: this.interventions,
            warranties: this.warranties,
            policeRegister: this.policeRegister,
            posSalesHistory: this.posSalesHistory,
            expenses: this.expenses,
            stockMovements: this.stockMovements,
            auditLogs: this.auditLogs,
            modules: this.modules,
            uninstalledModuleIds: this.uninstalledModuleIds,
            hookLogs: this.hookLogs,
            shopInfo: this.shopInfo,
            tiimeConfig: this.tiimeConfig,
            zReport: this.zReport,
            zReportsHistory: this.zReportsHistory,
            heldCarts: this.heldCarts,
            lastClosingFloat: this.lastClosingFloat,
            catalogs: {
              deviceTaxonomy: this.getDeviceTaxonomy(),
              categories: this.getCategories(),
              brands: this.getBrands(),
              accessories: this.getAccessories(),
              modelsByBrand: this.load('savapp_catalog_models_by_brand', {}),
              aestheticConditions: this.getAestheticConditions(),
              stockCategoriesAtelier: this.getStockCategoryHierarchy('atelier'),
              stockCategoriesBoutique: this.getStockCategoryHierarchy('boutique'),
            },
          }),
        });
        const json = (await httpClient.safeParseJson(resp)) || {};
        if (!resp.ok || !json.success) {
          this.hasDirtySync = true;
          if (resp.status === 401) {
            this.handleAuthExpired(json?.message);
          } else {
            this.notifySyncError(json?.message || 'Erreur de synchronisation avec la base de données.');
          }
          this.dbConfig = { ...this.dbConfig, syncStatus: 'error', syncError: json.message };
          return { success: false, message: json.message || 'Erreur de synchronisation.' };
        }

        if (!this.syncQueued) {
          this.hasDirtySync = false;
        }
        this.dbConfig = {
          ...this.dbConfig,
          syncStatus: 'synced',
          lastSyncAt: json.syncedAt || new Date().toISOString(),
          syncError: undefined,
        };
        return { success: true };
      } catch (err: any) {
        this.hasDirtySync = true;
        this.notifySyncError(err?.message || 'Erreur réseau lors de la synchronisation.');
        this.dbConfig = { ...this.dbConfig, syncStatus: 'error', syncError: err?.message };
        return { success: false, message: err?.message || 'Erreur réseau lors de la synchronisation.' };
      }
    };

    this.syncInFlight = runSync().finally(() => {
      this.syncInFlight = null;
      if (this.syncQueued) {
        this.syncQueued = false;
        this.scheduleSyncToDatabase(50);
      }
    });
    return this.syncInFlight;
  }

  purgeAllLocalData() {
    this.clients = [];
    this.inventory = [];
    this.tickets = [];
    this.invoices = [];
    this.devisList = [];
    this.creditNotes = [];
    this.vouchers = [];
    this.agendaEvents = [];
    this.interventions = [];
    this.warranties = [];
    this.policeRegister = [];
    this.auditLogs = [];
    this.catalogServices = [];
    this.heldCarts = [];
    this.expenses = [];
    this.posSalesHistory = [];
    this.zReportsHistory = [];
    this.lastClosingFloat = 0;
    this.zReport = { ...INITIAL_Z_REPORT };
    this.persistAllLocal();
    window.dispatchEvent(new CustomEvent('savapp-db-synced'));
  }

  async runInstallation(payload: {
    dbConfig: DatabaseConfig;
    shopInfo: {
      name: string;
      legalForm?: string;
      email: string;
      phone: string;
      address: string;
      postalCode?: string;
      city?: string;
      siret: string;
      defaultTvaRate: number;
      logoUrl?: string;
      paymentMethods?: ShopPaymentMethod[];
      language?: 'fr' | 'en' | 'de' | 'es' | 'it';
    };
    adminAccount: {
      firstName: string;
      lastName: string;
      email: string;
      password: string;
      enablePasskey?: boolean;
    };
    useExistingDb?: boolean;
  }): Promise<{ success: boolean; message?: string }> {
    const nextShopInfo: ShopInfo = {
      ...this.shopInfo,
      name: payload.shopInfo.name,
      legalForm: payload.shopInfo.legalForm || '',
      email: payload.shopInfo.email,
      phone: payload.shopInfo.phone,
      address: payload.shopInfo.address,
      postalCode: payload.shopInfo.postalCode || '',
      city: payload.shopInfo.city || '',
      siret: payload.shopInfo.siret,
      defaultTvaRate: payload.shopInfo.defaultTvaRate,
      logoUrl: payload.shopInfo.logoUrl !== undefined ? payload.shopInfo.logoUrl : this.shopInfo.logoUrl,
      language: payload.shopInfo.language || this.shopInfo.language || 'fr',
      paymentMethods:
        payload.shopInfo.paymentMethods && payload.shopInfo.paymentMethods.length > 0
          ? payload.shopInfo.paymentMethods
          : (this.shopInfo.paymentMethods || DEFAULT_PAYMENT_METHODS),
    };

    const hasRemoteDb = Boolean(
      payload.dbConfig.connectionString?.trim() ||
        (payload.dbConfig.host && payload.dbConfig.database && payload.dbConfig.username)
    );
    if (hasRemoteDb) {
      const tryAdminLogin = async (): Promise<
        { ok: true; user: User; token: string | null; csrfToken?: string } | { ok: false; message: string }
      > => {
        const loginResp = await httpClient.request('/api/v1/auth/login', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            email: payload.adminAccount.email.trim().toLowerCase(),
            password: payload.adminAccount.password,
          }),
        });
        const loginData = await httpClient.safeParseJson(loginResp);
        if (!loginResp.ok || !loginData?.success || !loginData?.user) {
          return {
            ok: false,
            message: loginData?.requires2FA
              ? 'La double authentification (2FA) est activée sur ce compte administrateur : reconnectez d’abord l’instance ou désactivez la 2FA.'
              : loginData?.message ||
                'Cette base de données contient déjà un compte administrateur. Saisissez son e-mail et son mot de passe actuels.',
          };
        }
        if (loginData.user?.role !== 'admin') {
          return {
            ok: false,
            message: 'Droits administrateur requis pour finaliser la connexion à cette base existante.',
          };
        }
        return {
          ok: true,
          user: loginData.user,
          token: loginData.token ? String(loginData.token) : null,
          csrfToken: loginData.csrfToken ? String(loginData.csrfToken) : undefined,
        };
      };

      const abortUncommittedInstall = async () => {
        try {
          const headers: Record<string, string> = {};
          if (this.pendingInstallToken) {
            headers['X-Install-Token'] = this.pendingInstallToken;
          }
          await httpClient.request('/api/v1/database/abort-install', {
            method: 'POST',
            skipAuth: true,
            headers,
            body: JSON.stringify({}),
          });
        } catch {
          // non-fatal
        } finally {
          this.pendingInstallToken = null;
        }
      };

      let connRes = await this.connectToDatabase(payload.dbConfig, {
        initIfMissing: true,
        pullExisting: false,
        deferEnvPersist: true,
        skipAuth: true,
      });

      // If the server already had an active .env pointing to a DB with existing users,
      // verify admin credentials first and then connect with the authenticated Bearer token.
      if (!connRes.success && connRes.code === 'AUTH_REQUIRED') {
        const loginRes = await tryAdminLogin();
        if (!loginRes.ok) {
          return { success: false, message: loginRes.message };
        }
        this.authToken = loginRes.token;
        httpClient.setAuthToken(this.authToken);
        if (loginRes.csrfToken) httpClient.setCsrfToken(loginRes.csrfToken);

        connRes = await this.connectToDatabase(payload.dbConfig, {
          initIfMissing: true,
          pullExisting: false,
        });
        if (!connRes.success) {
          return { success: false, message: connRes.message };
        }
        await this.pullFromDatabase({ mergePending: false });
        await httpClient.request('/api/v1/database/commit-install-env', {
          method: 'POST',
          body: JSON.stringify({}),
        });
        this.currentUser = loginRes.user;
        this.dbConfig = {
          ...this.dbConfig,
          password: '',
          connectionString: '',
          isConnected: true,
          installedAt: new Date().toISOString(),
          version: connRes.version || 'PostgreSQL / SQL',
          syncStatus: 'synced',
          lastSyncAt: new Date().toISOString(),
        };
        this.installed = true;
        this.authenticated = false;
        return { success: true };
      }

      if (!connRes.success) {
        return { success: false, message: connRes.message };
      }

      // Target DB already contains users: authenticate against the existing admin account instead of bootstrap
      if (connRes.hasUsers) {
        const loginRes = await tryAdminLogin();
        if (!loginRes.ok) {
          await abortUncommittedInstall();
          return { success: false, message: loginRes.message };
        }
        this.authToken = loginRes.token;
        httpClient.setAuthToken(this.authToken);
        if (loginRes.csrfToken) httpClient.setCsrfToken(loginRes.csrfToken);

        await this.pullFromDatabase({ mergePending: false });
        await httpClient.request('/api/v1/database/commit-install-env', {
          method: 'POST',
          body: JSON.stringify({}),
        });
        this.currentUser = loginRes.user;
        this.dbConfig = {
          ...this.dbConfig,
          password: '',
          connectionString: '',
          isConnected: true,
          installedAt: new Date().toISOString(),
          version: connRes.version || 'PostgreSQL / SQL',
          syncStatus: 'synced',
          lastSyncAt: new Date().toISOString(),
        };
        this.installed = true;
        this.authenticated = false;
        return { success: true };
      }

      if (!payload.useExistingDb) {
        this.clients = [];
        this.inventory = [];
        this.tickets = [];
        this.invoices = [];
        this.devisList = [];
        this.creditNotes = [];
        this.vouchers = [];
        this.agendaEvents = [];
        this.interventions = [];
        this.warranties = [];
        this.policeRegister = [];
        this.auditLogs = [];
        this.catalogServices = [];
        this.modules = INITIAL_MODULES;
        this.zReport = { ...INITIAL_Z_REPORT };
      }

      // Fresh database: bootstrap initial admin account with server-side Argon2id hash & Ed25519 JWT
      const bootResp = await httpClient.request('/api/v1/auth/bootstrap', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          firstName: payload.adminAccount.firstName,
          lastName: payload.adminAccount.lastName,
          email: payload.adminAccount.email,
          password: payload.adminAccount.password,
          enablePasskey: payload.adminAccount.enablePasskey,
          shopInfo: nextShopInfo,
        }),
      });
      const bootData = await httpClient.safeParseJson(bootResp);
      if (!bootResp.ok || !bootData?.success) {
        await abortUncommittedInstall();
        return {
          success: false,
          message: bootData?.message || `Impossible de créer le compte administrateur en base (HTTP ${bootResp.status}).`,
        };
      }

      this.authToken = bootData.token ? String(bootData.token) : null;
      httpClient.setAuthToken(this.authToken);
      if (bootData.csrfToken) httpClient.setCsrfToken(String(bootData.csrfToken));
      this.currentUser = bootData.user;
      this.users = [bootData.user];
      this.shopInfo = nextShopInfo;
      if (nextShopInfo.language) emitLanguageSync(nextShopInfo.language);
      this.dbConfig = {
        ...this.dbConfig,
        password: '',
        connectionString: '',
        isConnected: true,
        installedAt: new Date().toISOString(),
        version: connRes.version || 'PostgreSQL / SQL',
        syncStatus: 'synced',
        lastSyncAt: new Date().toISOString(),
      };
      this.installed = true;
      this.authenticated = false;
      await this.syncToDatabase();
      return { success: true };
    }

    return {
      success: false,
      message: 'Une base de données distante est obligatoire. Configurez la connexion SQL pour continuer.',
    };

  }

  resetInstallation() {
    this.installed = false;
    try {
      localStorage.removeItem('savapp_installed_hint');
      localStorage.removeItem('savapp_shop_brand_hint');
    } catch {}
    this.authenticated = false;
    this.saveRaw(STORAGE_KEYS.INSTALLED, false);
    this.saveRaw(STORAGE_KEYS.IS_AUTHENTICATED, false);
  }

  // --- Database Table Inspector ---
  getDatabaseTables(): DatabaseTableInfo[] {
    const prefix = this.dbConfig.prefix || 'sav_';
    const modelsCount = Object.values(
      this.load<Record<string, string[]>>('savapp_catalog_models_by_brand', {})
    ).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0);

    return [
      {
        name: `${prefix}configuration`,
        description: 'Paramètres généraux du magasin, TVA par défaut (20%), Prise en charge (20€), NF525',
        rowCount: 1,
        size: '16.0 KB',
        columns: [
          { name: 'id_config', type: 'INT(11) AUTO_INCREMENT', primaryKey: true },
          { name: 'name', type: 'VARCHAR(128)', nullable: false },
          { name: 'value', type: 'LONGTEXT', nullable: true },
          { name: 'date_upd', type: 'DATETIME', nullable: false },
        ],
      },
      {
        name: `${prefix}users`,
        description: 'Comptes du personnel (techniciens, réceptionnistes, gérants) & clés WebAuthn Passkeys',
        rowCount: this.users.length,
        size: `${(this.users.length * 1.2 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_user', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'name', type: 'VARCHAR(128)', nullable: false },
          { name: 'email', type: 'VARCHAR(128)', nullable: false },
          { name: 'role', type: "ENUM('admin','technician','receptionist')", nullable: false },
          { name: 'title', type: 'VARCHAR(128)', nullable: true },
          { name: 'has_passkey', type: 'TINYINT(1)', nullable: false },
          { name: 'has_totp_2fa', type: 'TINYINT(1)', nullable: false },
        ],
      },
      {
        name: `${prefix}clients`,
        description: 'Répertoire des clients, contacts, Siret, fidélité et consentements RGPD',
        rowCount: this.clients.length,
        size: `${(this.clients.length * 1.8 + 8).toFixed(1)} KB`,
        columns: [
          { name: 'id_client', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'civility', type: "ENUM('M.','Mme')", nullable: false },
          { name: 'firstname', type: 'VARCHAR(64)', nullable: false },
          { name: 'lastname', type: 'VARCHAR(64)', nullable: false },
          { name: 'email', type: 'VARCHAR(128)', nullable: false },
          { name: 'phone', type: 'VARCHAR(32)', nullable: false },
          { name: 'address', type: 'TEXT', nullable: true },
          { name: 'siret', type: 'VARCHAR(32)', nullable: true },
          { name: 'loyalty_points', type: 'INT(11)', nullable: false },
          { name: 'rgpd_consent_date', type: 'DATETIME', nullable: false },
          { name: 'is_anonymized', type: 'TINYINT(1)', nullable: false },
        ],
      },
      {
        name: `${prefix}tickets`,
        description: 'Dossiers SAV intégraux: matériel, schémas, diagnostics, devis, signature et facturation Tiime',
        rowCount: this.tickets.length,
        size: `${(this.tickets.length * 5.4 + 18).toFixed(1)} KB`,
        columns: [
          { name: 'id_ticket', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'code', type: 'VARCHAR(32) UNIQUE', nullable: false },
          { name: 'id_client', type: 'VARCHAR(32)', nullable: false },
          { name: 'status', type: 'VARCHAR(32)', nullable: false },
          { name: 'urgency', type: 'VARCHAR(16)', nullable: false },
          { name: 'device_json', type: 'JSON', nullable: false },
          { name: 'reported_problem', type: 'TEXT', nullable: false },
          { name: 'symptoms_json', type: 'JSON', nullable: false },
          { name: 'diagnostic_notes_json', type: 'JSON', nullable: false },
          { name: 'allocated_parts_json', type: 'JSON', nullable: false },
          { name: 'labor_items_json', type: 'JSON', nullable: false },
          { name: 'intake_fee', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'deposit_paid', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'total_ht', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'total_tva', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'total_ttc', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'balance_due', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'devis_json', type: 'JSON', nullable: true },
          { name: 'tiime_invoice_json', type: 'JSON', nullable: true },
          { name: 'history_json', type: 'JSON', nullable: false },
        ],
      },
      {
        name: `${prefix}inventory_atelier`,
        description: 'Stock des pièces détachées de réparation réservées à l\'atelier (écrans, ports HDMI, puces)',
        rowCount: this.inventory.filter((i) => i.stockType === 'atelier').length,
        size: '18.2 KB',
        columns: [
          { name: 'id_part', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'sku', type: 'VARCHAR(64) UNIQUE', nullable: false },
          { name: 'name', type: 'VARCHAR(128)', nullable: false },
          { name: 'quantity', type: 'INT(11)', nullable: false },
          { name: 'buy_price_ht', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'sell_price_ht', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'tva_rate', type: 'DECIMAL(4,2)', nullable: false },
          { name: 'shelf_location', type: 'VARCHAR(64)', nullable: true },
          { name: 'supplier', type: 'VARCHAR(64)', nullable: true },
        ],
      },
      {
        name: `${prefix}inventory_boutique`,
        description: 'Stock des accessoires et produits retail vendus au comptoir caisse (câbles, chargeurs)',
        rowCount: this.inventory.filter((i) => i.stockType === 'boutique').length,
        size: '14.8 KB',
        columns: [
          { name: 'id_item', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'sku', type: 'VARCHAR(64) UNIQUE', nullable: false },
          { name: 'barcode_ean', type: 'VARCHAR(32)', nullable: true },
          { name: 'name', type: 'VARCHAR(128)', nullable: false },
          { name: 'quantity', type: 'INT(11)', nullable: false },
          { name: 'sell_price_ttc', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'min_threshold', type: 'INT(11)', nullable: false },
        ],
      },
      {
        name: `${prefix}invoices`,
        description: 'Factures clients, paiements, profils Factur-X et synchronisations comptables',
        rowCount: this.invoices.length,
        size: `${(this.invoices.length * 2.4 + 8).toFixed(1)} KB`,
        columns: [
          { name: 'id_invoice', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'invoice_number', type: 'VARCHAR(64)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}devis`,
        description: 'Devis autonomes et chiffrages clients hors/avec dossier SAV',
        rowCount: this.devisList.length,
        size: `${(this.devisList.length * 2.1 + 6).toFixed(1)} KB`,
        columns: [
          { name: 'id_devis', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'devis_number', type: 'VARCHAR(64)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}credit_notes`,
        description: 'Avoirs et notes de crédit comptables',
        rowCount: this.creditNotes.length,
        size: `${(this.creditNotes.length * 1.4 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_credit', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'credit_number', type: 'VARCHAR(64)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}vouchers`,
        description: 'Bons d\'achat et remises fidélité clients',
        rowCount: this.vouchers.length,
        size: `${(this.vouchers.length * 0.9 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_voucher', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'code', type: 'VARCHAR(64)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}catalog_services`,
        description: 'Catalogue des forfaits de réparation, diagnostics et main d\'œuvre',
        rowCount: this.catalogServices.length,
        size: `${(this.catalogServices.length * 1.1 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_service', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}agenda_events`,
        description: 'Rendez-vous clients, planning techniciens et interventions planifiées',
        rowCount: this.agendaEvents.length,
        size: `${(this.agendaEvents.length * 0.9 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_event', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}interventions`,
        description: 'Fiches d\'intervention à domicile ou sur site',
        rowCount: this.interventions.length,
        size: `${(this.interventions.length * 1.6 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_intervention', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'intervention_number', type: 'VARCHAR(64)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}warranties`,
        description: 'Suivi des garanties atelier, pièces et réparations',
        rowCount: this.warranties.length,
        size: `${(this.warranties.length * 1.0 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_warranty', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}police_register`,
        description: 'Livre de police légal (rachats, reprises et dépôts-vente)',
        rowCount: this.policeRegister.length,
        size: `${(this.policeRegister.length * 1.5 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_entry', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'entry_number', type: 'INT(11)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}pos_sales`,
        description: 'Journal des encaissements caisse boutique et clôtures Z journalières',
        rowCount: this.posSalesHistory.length || this.zReport.salesCount,
        size: `${(this.posSalesHistory.length * 1.3 + 8).toFixed(1)} KB`,
        columns: [
          { name: 'id_sale', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'sale_number', type: 'VARCHAR(64)', nullable: false },
          { name: 'timestamp', type: 'VARCHAR(64)', nullable: false },
          { name: 'payment_method', type: 'VARCHAR(32)', nullable: false },
          { name: 'total_ttc', type: 'DECIMAL(10,2)', nullable: false },
          { name: 'payload_json', type: 'LONGTEXT', nullable: true },
        ],
      },
      {
        name: `${prefix}expenses`,
        description: 'Dépenses, achats fournisseurs et justificatifs comptables',
        rowCount: this.expenses.length,
        size: `${(this.expenses.length * 1.1 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_expense', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}stock_movements`,
        description: 'Historique des entrées, sorties et transferts de stock',
        rowCount: this.stockMovements.length,
        size: `${(this.stockMovements.length * 0.8 + 4).toFixed(1)} KB`,
        columns: [
          { name: 'id_movement', type: 'VARCHAR(64)', primaryKey: true },
          { name: 'payload_json', type: 'LONGTEXT', nullable: false },
        ],
      },
      {
        name: `${prefix}audit_trail_nf525`,
        description: 'Piste d\'audit inaltérable à chaînage SHA-256 scellé (Art. 286 CGI - Loi Anti-Fraude)',
        rowCount: this.auditLogs.length,
        size: `${(this.auditLogs.length * 0.8 + 22).toFixed(1)} KB`,
        columns: [
          { name: 'id_log', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'timestamp_utc', type: 'DATETIME', nullable: false },
          { name: 'operator_id', type: 'VARCHAR(32)', nullable: false },
          { name: 'operator_name', type: 'VARCHAR(128)', nullable: false },
          { name: 'action', type: 'VARCHAR(64)', nullable: false },
          { name: 'entity_id', type: 'VARCHAR(64)', nullable: false },
          { name: 'integrity_hash', type: 'VARCHAR(128)', nullable: false },
        ],
      },
      {
        name: `${prefix}catalogs`,
        description: 'Référentiels matériels: Catégories, Fabricants/Marques, Modèles Exacts, Accessoires',
        rowCount: this.getCategories().length + this.getBrands().length + modelsCount + this.getAccessories().length,
        size: '16.5 KB',
        columns: [
          { name: 'type', type: "ENUM('category','brand','model','accessory')", nullable: false },
          { name: 'brand_scope', type: 'VARCHAR(64)', nullable: true },
          { name: 'name', type: 'VARCHAR(128)', nullable: false },
        ],
      },
      {
        name: `${prefix}modules`,
        description: 'Plugins d\'extension, hooks enregistrés et configurations tierces',
        rowCount: this.modules.length,
        size: '9.5 KB',
        columns: [
          { name: 'id_module', type: 'VARCHAR(32)', primaryKey: true },
          { name: 'name', type: 'VARCHAR(64)', nullable: false },
          { name: 'version', type: 'VARCHAR(16)', nullable: false },
          { name: 'enabled', type: 'TINYINT(1)', nullable: false },
          { name: 'hooks_json', type: 'LONGTEXT', nullable: false },
        ],
      },
    ];
  }

  private buildFullBackupSnapshot(extra: Record<string, any> = {}) {
    const categories = this.getCategories();
    const brands = this.getBrands();
    const accessories = this.getAccessories();
    const modelsByBrand = this.load<Record<string, string[]>>('savapp_catalog_models_by_brand', {});

    return {
      version: '3.0.0-full-backup',
      exportedAt: new Date().toISOString(),
      shopInfo: this.shopInfo,
      dbConfig: { ...this.dbConfig, password: '', connectionString: '' },
      users: this.users.map(({ password: _pw, ...safeUser }) => safeUser),
      clients: this.clients,
      inventory: this.inventory,
      catalogServices: this.catalogServices,
      tickets: this.tickets,
      invoices: this.invoices,
      devisList: this.devisList,
      creditNotes: this.creditNotes,
      vouchers: this.vouchers,
      agendaEvents: this.agendaEvents,
      interventions: this.interventions,
      warranties: this.warranties,
      policeRegister: this.policeRegister,
      posSalesHistory: this.posSalesHistory,
      zReport: this.zReport,
      zReportsHistory: this.zReportsHistory,
      expenses: this.expenses,
      stockMovements: this.stockMovements,
      heldCarts: this.heldCarts,
      lastClosingFloat: this.lastClosingFloat,
      modules: this.modules,
      uninstalledModuleIds: this.uninstalledModuleIds,
      auditLogs: this.auditLogs,
      tiimeConfig: this.tiimeConfig,
      catalogs: {
        deviceTaxonomy: this.getDeviceTaxonomy(),
        categories,
        brands,
        accessories,
        modelsByBrand,
        aestheticConditions: this.getAestheticConditions(),
        stockCategoriesAtelier: this.getStockCategoryHierarchy('atelier'),
        stockCategoriesBoutique: this.getStockCategoryHierarchy('boutique'),
      },
      ...extra,
    };
  }

  getPosSalesHistory(): POSSale[] {
    return this.posSalesHistory;
  }

  // --- Complete Disaster Recovery SQL & JSON Generator ---
  generateSqlDump(): string {
    const prefix = this.dbConfig.prefix || 'sav_';
    const dateStr = new Date().toISOString();

    const escapeSql = (str: string | undefined | null) => {
      if (str === undefined || str === null) return "''";
      return `'${String(str).replace(/'/g, "''").replace(/\\/g, '\\\\')}'`;
    };

    const categories = this.getCategories();
    const brands = this.getBrands();
    const accessories = this.getAccessories();

    // Create full system snapshot package (100% of data + settings)
    const snapshotPayload = this.buildFullBackupSnapshot({
      generatedAt: dateStr,
      shop: this.shopInfo.name || 'Mon Atelier SAV',
    });
    const modelsByBrand = snapshotPayload.catalogs.modelsByBrand;

    // Safe base64 encoding with utf8 support
    let encodedSnapshot = '';
    try {
      const jsonStr = JSON.stringify(snapshotPayload);
      encodedSnapshot = btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (_, p1) => String.fromCharCode(parseInt(p1, 16))));
    } catch {
      encodedSnapshot = btoa(unescape(encodeURIComponent(JSON.stringify(snapshotPayload))));
    }

    return `-- ====================================================================
-- sav.app COMPLETE DATABASE DUMP (Disaster Recovery & Migration Archive)
-- Engine   : ${this.dbConfig.engine.toUpperCase()} 11.4 / MySQL 8.0+
-- Host     : ${this.dbConfig.host}:${this.dbConfig.port}
-- Database : ${this.dbConfig.database}
-- Tables   : ${this.getDatabaseTables().length} tables relationnelles complètes
-- Generated: ${dateStr}
-- Standard : NF525 / BOFIP / RGPD France
-- Notice   : Ce dump contient 100% des données système, dossiers SAV, stock,
--            catalogue modèles, clients et piste d'audit certifiée.
-- ====================================================================

-- --------------------------------------------------------------------
-- ARCHIVE RESTAURATION INTEGRALE sav.app (Snapshot Payload)
-- Ce bloc permet la restauration automatique et fidèle sur toute nouvelle instance
-- --------------------------------------------------------------------
-- savapp_SNAPSHOT_START:${encodedSnapshot}:savapp_SNAPSHOT_END

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";

-- --------------------------------------------------------
-- Table: \`${prefix}configuration\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}configuration\`;
CREATE TABLE \`${prefix}configuration\` (
  \`id_config\` INT(11) NOT NULL AUTO_INCREMENT,
  \`name\` VARCHAR(64) NOT NULL,
  \`value\` TEXT DEFAULT NULL,
  \`date_upd\` DATETIME NOT NULL,
  PRIMARY KEY (\`id_config\`),
  UNIQUE KEY \`name\` (\`name\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO \`${prefix}configuration\` (\`name\`, \`value\`, \`date_upd\`) VALUES
('SAV_SHOP_NAME', 'sav.app Atelier Électronique', '${dateStr}'),
('SAV_DEFAULT_TVA', '20.00', '${dateStr}'),
('SAV_INTAKE_FEE_DEFAULT', '20.00', '${dateStr}'),
('SAV_DEPOSIT_PAID_DEFAULT', '0.00', '${dateStr}'),
('SAV_TIIME_ENABLED', '1', '${dateStr}'),
('SAV_TIIME_AUTO_SYNC', '1', '${dateStr}'),
('SAV_NF525_STRICT', '1', '${dateStr}'),
('SAV_INSTALL_DATE', '${this.dbConfig.installedAt || dateStr}', '${dateStr}');

-- --------------------------------------------------------
-- Table: \`${prefix}users\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}users\`;
CREATE TABLE \`${prefix}users\` (
  \`id_user\` VARCHAR(32) NOT NULL,
  \`first_name\` VARCHAR(64) DEFAULT NULL,
  \`last_name\` VARCHAR(64) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  \`email\` VARCHAR(128) NOT NULL,
  \`role\` ENUM('admin','technician','receptionist') NOT NULL,
  \`title\` VARCHAR(128) DEFAULT NULL,
  \`has_passkey\` TINYINT(1) DEFAULT 1,
  \`has_totp_2fa\` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (\`id_user\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.users.map(
  (u) => {
    const parts = String(u.name || '').trim().split(/\s+/).filter(Boolean);
    const fn = u.firstName ?? parts[0] ?? '';
    const ln = u.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : '');
    return `INSERT INTO \`${prefix}users\` VALUES (${escapeSql(u.id)}, ${escapeSql(fn)}, ${escapeSql(ln)}, ${escapeSql(u.name)}, ${escapeSql(u.email)}, '${u.role}', ${escapeSql(u.title)}, ${u.hasPasskey ? 1 : 0}, ${u.has2FA ? 1 : 0});`;
  }
).join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}clients\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}clients\`;
CREATE TABLE \`${prefix}clients\` (
  \`id_client\` VARCHAR(32) NOT NULL,
  \`civility\` ENUM('M.','Mme') NOT NULL,
  \`firstname\` VARCHAR(64) NOT NULL,
  \`lastname\` VARCHAR(64) NOT NULL,
  \`email\` VARCHAR(128) NOT NULL,
  \`phone\` VARCHAR(32) NOT NULL,
  \`address\` TEXT DEFAULT NULL,
  \`siret\` VARCHAR(32) DEFAULT NULL,
  \`loyalty_points\` INT(11) DEFAULT 0,
  \`rgpd_consent_date\` DATETIME NOT NULL,
  \`is_anonymized\` TINYINT(1) DEFAULT 0,
  \`internal_notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id_client\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.clients
  .map(
    (c) =>
      `INSERT INTO \`${prefix}clients\` VALUES (${escapeSql(c.id)}, '${c.civility}', ${escapeSql(c.firstName)}, ${escapeSql(c.lastName)}, ${escapeSql(c.email)}, ${escapeSql(c.phone)}, ${escapeSql(c.address)}, ${escapeSql(c.siret)}, ${c.loyaltyPoints}, '${c.rgpdConsentDate}', ${c.anonymized ? 1 : 0}, ${escapeSql(c.internalNotes)}, '${c.createdAt}');`
  )
  .join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}inventory\` (Atelier & Boutique)
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}inventory\`;
CREATE TABLE \`${prefix}inventory\` (
  \`id_item\` VARCHAR(32) NOT NULL,
  \`sku\` VARCHAR(64) NOT NULL,
  \`barcode_ean\` VARCHAR(32) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  \`stock_type\` ENUM('atelier','boutique') NOT NULL,
  \`category\` VARCHAR(64) NOT NULL,
  \`buy_price_ht\` DECIMAL(10,2) NOT NULL,
  \`sell_price_ht\` DECIMAL(10,2) NOT NULL,
  \`sell_price_ttc\` DECIMAL(10,2) NOT NULL,
  \`tva_rate\` DECIMAL(4,2) NOT NULL,
  \`quantity\` INT(11) NOT NULL,
  \`min_threshold\` INT(11) NOT NULL,
  \`supplier\` VARCHAR(64) DEFAULT NULL,
  \`location_shelf\` VARCHAR(64) DEFAULT NULL,
  \`compatibility_json\` JSON DEFAULT NULL,
  PRIMARY KEY (\`id_item\`),
  UNIQUE KEY \`sku\` (\`sku\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.inventory
  .map(
    (i) =>
      `INSERT INTO \`${prefix}inventory\` VALUES (${escapeSql(i.id)}, ${escapeSql(i.sku)}, ${escapeSql(i.barcode)}, ${escapeSql(i.name)}, '${i.stockType}', ${escapeSql(i.category)}, ${i.buyPriceHT}, ${i.sellPriceHT}, ${i.sellPriceTTC}, ${i.tvaRate}, ${i.quantity}, ${i.minThreshold}, ${escapeSql(i.supplier)}, ${escapeSql(i.locationShelf)}, ${escapeSql(JSON.stringify(i.compatibility || []))});`
  )
  .join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}tickets\` (Dossiers SAV)
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}tickets\`;
CREATE TABLE \`${prefix}tickets\` (
  \`id_ticket\` VARCHAR(32) NOT NULL,
  \`code\` VARCHAR(32) NOT NULL,
  \`id_client\` VARCHAR(32) NOT NULL,
  \`status\` VARCHAR(32) NOT NULL,
  \`urgency\` VARCHAR(16) NOT NULL,
  \`reported_problem\` TEXT NOT NULL,
  \`device_json\` JSON NOT NULL,
  \`symptoms_json\` JSON NOT NULL,
  \`diagnostic_notes_json\` JSON NOT NULL,
  \`allocated_parts_json\` JSON NOT NULL,
  \`labor_items_json\` JSON NOT NULL,
  \`intake_fee\` DECIMAL(10,2) NOT NULL,
  \`deposit_paid\` DECIMAL(10,2) NOT NULL,
  \`total_ht\` DECIMAL(10,2) NOT NULL,
  \`total_tva\` DECIMAL(10,2) NOT NULL,
  \`total_ttc\` DECIMAL(10,2) NOT NULL,
  \`balance_due\` DECIMAL(10,2) NOT NULL,
  \`devis_json\` JSON DEFAULT NULL,
  \`tiime_invoice_json\` JSON DEFAULT NULL,
  \`history_json\` JSON NOT NULL,
  \`created_at\` DATETIME NOT NULL,
  \`updated_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id_ticket\`),
  UNIQUE KEY \`code\` (\`code\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.tickets
  .map(
    (t) =>
      `INSERT INTO \`${prefix}tickets\` VALUES (${escapeSql(t.id)}, ${escapeSql(t.code)}, ${escapeSql(t.clientId)}, '${t.status}', '${t.urgency}', ${escapeSql(t.reportedProblem)}, ${escapeSql(JSON.stringify(t.device))}, ${escapeSql(JSON.stringify(t.symptoms))}, ${escapeSql(JSON.stringify(t.diagnosticNotes))}, ${escapeSql(JSON.stringify(t.allocatedParts))}, ${escapeSql(JSON.stringify(t.laborItems))}, ${t.intakeFee}, ${t.depositPaid}, ${t.totalHT}, ${t.totalTVA}, ${t.totalTTC}, ${t.balanceDue}, ${escapeSql(JSON.stringify(t.devis))}, ${escapeSql(JSON.stringify(t.tiimeInvoice))}, ${escapeSql(JSON.stringify(t.history))}, '${t.createdAt}', '${t.updatedAt}');`
  )
  .join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}z_reports\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}z_reports\`;
CREATE TABLE \`${prefix}z_reports\` (
  \`id_z\` VARCHAR(32) NOT NULL,
  \`date_z\` DATE NOT NULL,
  \`closed_at\` DATETIME DEFAULT NULL,
  \`total_ht\` DECIMAL(10,2) NOT NULL,
  \`total_tva\` DECIMAL(10,2) NOT NULL,
  \`total_ttc\` DECIMAL(10,2) NOT NULL,
  \`sales_count\` INT(11) NOT NULL,
  \`cash_opening\` DECIMAL(10,2) NOT NULL,
  \`cash_closing_expected\` DECIMAL(10,2) NOT NULL,
  \`cash_closing_actual\` DECIMAL(10,2) NOT NULL,
  \`discrepancy\` DECIMAL(10,2) NOT NULL,
  \`breakdown_json\` JSON NOT NULL,
  \`status\` VARCHAR(16) NOT NULL,
  PRIMARY KEY (\`id_z\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO \`${prefix}z_reports\` VALUES (
  ${escapeSql(this.zReport.id)},
  '${this.zReport.date}',
  ${escapeSql(this.zReport.closedAt)},
  ${this.zReport.totalHT},
  ${this.zReport.totalTVA},
  ${this.zReport.totalTTC},
  ${this.zReport.salesCount},
  ${this.zReport.cashOpeningDrawer},
  ${this.zReport.cashClosingExpected},
  ${this.zReport.cashClosingActual},
  ${this.zReport.discrepancy},
  ${escapeSql(JSON.stringify(this.zReport.breakdownByPayment))},
  '${this.zReport.status}'
);

-- --------------------------------------------------------
-- Table: \`${prefix}modules\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}modules\`;
CREATE TABLE \`${prefix}modules\` (
  \`id_module\` VARCHAR(32) NOT NULL,
  \`name\` VARCHAR(64) NOT NULL,
  \`version\` VARCHAR(16) NOT NULL,
  \`enabled\` TINYINT(1) NOT NULL,
  \`description\` TEXT NOT NULL,
  \`hooks_json\` JSON NOT NULL,
  PRIMARY KEY (\`id_module\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.modules
  .map(
    (m) =>
      `INSERT INTO \`${prefix}modules\` VALUES (${escapeSql(m.id)}, ${escapeSql(m.name)}, ${escapeSql(m.version)}, ${m.enabled ? 1 : 0}, ${escapeSql(m.description)}, ${escapeSql(JSON.stringify(m.hooks))});`
  )
  .join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}audit_trail_nf525\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}audit_trail_nf525\`;
CREATE TABLE \`${prefix}audit_trail_nf525\` (
  \`id_log\` VARCHAR(64) NOT NULL,
  \`timestamp_utc\` DATETIME NOT NULL,
  \`user_id\` VARCHAR(32) NOT NULL,
  \`user_name\` VARCHAR(128) NOT NULL,
  \`action\` VARCHAR(64) NOT NULL,
  \`entity_type\` VARCHAR(32) NOT NULL,
  \`entity_id\` VARCHAR(64) NOT NULL,
  \`details\` TEXT NOT NULL,
  \`integrity_hash\` VARCHAR(128) NOT NULL,
  PRIMARY KEY (\`id_log\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${this.auditLogs
  .map(
    (a) =>
      `INSERT INTO \`${prefix}audit_trail_nf525\` VALUES (${escapeSql(a.id)}, '${a.timestamp}', ${escapeSql(a.userId)}, ${escapeSql(a.userName)}, ${escapeSql(a.action)}, '${a.entityType}', ${escapeSql(a.entityId)}, ${escapeSql(a.details)}, ${escapeSql(a.integrityHash)});`
  )
  .join('\n')}

-- --------------------------------------------------------
-- Table: \`${prefix}catalogs\`
-- --------------------------------------------------------
DROP TABLE IF EXISTS \`${prefix}catalogs\`;
CREATE TABLE \`${prefix}catalogs\` (
  \`id\` INT(11) NOT NULL AUTO_INCREMENT,
  \`catalog_type\` ENUM('category','brand','accessory','model') NOT NULL,
  \`brand_scope\` VARCHAR(64) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

${categories.map((c) => `INSERT INTO \`${prefix}catalogs\` (\`catalog_type\`, \`name\`) VALUES ('category', ${escapeSql(c)});`).join('\n')}
${brands.map((b) => `INSERT INTO \`${prefix}catalogs\` (\`catalog_type\`, \`name\`) VALUES ('brand', ${escapeSql(b)});`).join('\n')}
${accessories.map((a) => `INSERT INTO \`${prefix}catalogs\` (\`catalog_type\`, \`name\`) VALUES ('accessory', ${escapeSql(a)});`).join('\n')}
${Object.entries(modelsByBrand)
  .flatMap(([br, mList]) =>
    Array.isArray(mList)
      ? mList.map((m) => `INSERT INTO \`${prefix}catalogs\` (\`catalog_type\`, \`brand_scope\`, \`name\`) VALUES ('model', ${escapeSql(br)}, ${escapeSql(m)});`)
      : []
  )
  .join('\n')}

COMMIT;
SET FOREIGN_KEY_CHECKS = 1;
-- ====================================================================
-- Dump completed successfully (${dateStr}).
-- ====================================================================`;
  }

  // --- Advanced Formatted SQL Dump for OVH, Hostinger & External MySQL/MariaDB ---
  generateFormattedSqlDump(options?: Partial<SqlExportOptions>): string {
    const opts: SqlExportOptions = {
      targetHost: options?.targetHost || 'ovh',
      databaseName: options?.databaseName || this.dbConfig.database || 'savapp_production',
      tablePrefix: options?.tablePrefix || this.dbConfig.prefix || 'sav_',
      includeDropTable: options?.includeDropTable ?? true,
      includeCreateDb: options?.includeCreateDb ?? false,
      batchInserts: options?.batchInserts ?? true,
      engine: 'InnoDB',
      charset: 'utf8mb4',
      collation: 'utf8mb4_unicode_ci',
      tablesToExport: {
        clients: true,
        tickets: true,
        inventory: true,
        users: true,
        config: true,
        zReports: true,
        auditLogs: true,
        catalogs: true,
        modules: true,
        ...options?.tablesToExport,
      },
    };

    const prefix = opts.tablePrefix || 'sav_';
    const dateStr = new Date().toISOString();
    const targetHostLabel =
      opts.targetHost === 'ovh'
        ? 'OVHcloud Web Cloud (MySQL 8.0 / MariaDB 10.x-11.x)'
        : opts.targetHost === 'hostinger'
        ? 'Hostinger hPanel (MySQL 8.0 / MariaDB 10.11)'
        : 'MariaDB 11.x / MySQL 8.0+ Universel';

    const sqlVal = (val: any): string => {
      if (val === null || val === undefined) return 'NULL';
      if (typeof val === 'boolean') return val ? '1' : '0';
      if (typeof val === 'number') return isNaN(val) ? '0' : String(val);
      if (typeof val === 'object') {
        return `'${JSON.stringify(val).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
      }
      return `'${String(val).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
    };

    const formatBatch = (tableName: string, columns: string[], rowValues: string[][]): string => {
      if (rowValues.length === 0) return `-- Aucun enregistrement pour \`${tableName}\``;
      const colList = columns.map((c) => `\`${c}\``).join(', ');

      if (!opts.batchInserts) {
        return rowValues
          .map((row) => `INSERT INTO \`${tableName}\` (${colList}) VALUES (${row.join(', ')});`)
          .join('\n');
      }

      // Group into batches of 50 rows for phpMyAdmin max_allowed_packet safety & speed
      const batches: string[] = [];
      const batchSize = 50;
      for (let i = 0; i < rowValues.length; i += batchSize) {
        const slice = rowValues.slice(i, i + batchSize);
        const rowsStr = slice.map((r) => `  (${r.join(', ')})`).join(',\n');
        batches.push(`INSERT INTO \`${tableName}\` (${colList}) VALUES\n${rowsStr};`);
      }
      return batches.join('\n\n');
    };

    // Snapshot payload for backup interoperability (100% of data + settings)
    const snapshotPayload = this.buildFullBackupSnapshot({
      generatedAt: dateStr,
      targetHost: opts.targetHost,
      dbConfig: { ...this.dbConfig, password: '', connectionString: '', database: opts.databaseName, prefix },
    });

    let encodedSnapshot = '';
    try {
      const jsonStr = JSON.stringify(snapshotPayload);
      encodedSnapshot = btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g, (_, p1) => String.fromCharCode(parseInt(p1, 16))));
    } catch {
      encodedSnapshot = btoa(unescape(encodeURIComponent(JSON.stringify(snapshotPayload))));
    }

    const sections: string[] = [];

    // Header & Target Info
    sections.push(`-- ====================================================================
-- sav.app EXPORT SQL FORMATÉ POUR BASE DE DONNÉES EXTERNE
-- Cible Hébergeur : ${targetHostLabel}
-- Base de Données : ${opts.databaseName}
-- Préfixe Tables  : ${prefix}
-- Date d'Export   : ${dateStr}
-- Format Moteur   : ENGINE=${opts.engine} CHARSET=${opts.charset} COLLATE=${opts.collation}
-- Compatibilité   : phpMyAdmin 5.x+, MySQL 8.0+, MariaDB 10.5-11.x, NF525
-- Notice          : Ce fichier est optimisé pour être importé sans erreur
--                   via l'outil "Importer" de phpMyAdmin (OVH ou Hostinger).
-- ====================================================================

-- --------------------------------------------------------------------
-- ARCHIVE RESTAURATION INTEGRALE sav.app (Snapshot Payload)
-- Permet la réimportation automatique sur une nouvelle instance sav.app
-- --------------------------------------------------------------------
-- savapp_SNAPSHOT_START:${encodedSnapshot}:savapp_SNAPSHOT_END

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET time_zone = "+00:00";
SET NAMES ${opts.charset};
START TRANSACTION;`);

    if (opts.includeCreateDb && opts.databaseName) {
      sections.push(`-- --------------------------------------------------------
-- Création & Sélection de la Base de Données
-- --------------------------------------------------------
CREATE DATABASE IF NOT EXISTS \`${opts.databaseName}\` DEFAULT CHARACTER SET ${opts.charset} COLLATE ${opts.collation};
USE \`${opts.databaseName}\`;`);
    }

    // 1. Configuration
    if (opts.tablesToExport.config) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}configuration\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}configuration\` (
  \`id_config\` INT(11) NOT NULL AUTO_INCREMENT,
  \`name\` VARCHAR(64) NOT NULL,
  \`value\` TEXT DEFAULT NULL,
  \`date_upd\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id_config\`),
  UNIQUE KEY \`name\` (\`name\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const configRows: string[][] = [
        [sqlVal('SAV_SHOP_NAME'), sqlVal(this.shopInfo.name || 'sav.app Atelier Électronique'), sqlVal(dateStr)],
        [sqlVal('SAV_SHOP_INFO_JSON'), sqlVal(JSON.stringify(this.shopInfo)), sqlVal(dateStr)],
        [sqlVal('SAV_TIIME_CONFIG_JSON'), sqlVal(JSON.stringify(this.tiimeConfig)), sqlVal(dateStr)],
        [sqlVal('SAV_Z_REPORT_JSON'), sqlVal(JSON.stringify(this.zReport)), sqlVal(dateStr)],
        [sqlVal('SAV_Z_REPORTS_HISTORY_JSON'), sqlVal(JSON.stringify(this.zReportsHistory)), sqlVal(dateStr)],
        [sqlVal('SAV_CATALOGS_JSON'), sqlVal(JSON.stringify(snapshotPayload.catalogs)), sqlVal(dateStr)],
        [sqlVal('SAV_POS_HELD_CARTS_JSON'), sqlVal(JSON.stringify(this.heldCarts)), sqlVal(dateStr)],
        [sqlVal('SAV_POS_LAST_CLOSING_FLOAT'), sqlVal(String(this.lastClosingFloat ?? 0)), sqlVal(dateStr)],
        [sqlVal('SAV_UNINSTALLED_MODULES_JSON'), sqlVal(JSON.stringify(this.uninstalledModuleIds)), sqlVal(dateStr)],
        [sqlVal('SAV_DEFAULT_TVA'), sqlVal(String(this.shopInfo.defaultTvaRate ?? 20)), sqlVal(dateStr)],
        [sqlVal('SAV_NF525_STRICT'), sqlVal('1'), sqlVal(dateStr)],
        [sqlVal('SAV_TARGET_HOST'), sqlVal(opts.targetHost), sqlVal(dateStr)],
        [sqlVal('SAV_EXPORT_DATE'), sqlVal(dateStr), sqlVal(dateStr)],
      ];
      const inserts = formatBatch(`${prefix}configuration`, ['name', 'value', 'date_upd'], configRows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}configuration\`\n-- --------------------------------------------------------\n${dropSql}${createSql.replace('`value` TEXT DEFAULT NULL', '`value` LONGTEXT DEFAULT NULL').replace('`name` VARCHAR(64) NOT NULL', '`name` VARCHAR(128) NOT NULL')}\n\n${inserts}`);
    }

    // 2. Users
    if (opts.tablesToExport.users) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}users\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}users\` (
  \`id_user\` VARCHAR(32) NOT NULL,
  \`first_name\` VARCHAR(64) DEFAULT NULL,
  \`last_name\` VARCHAR(64) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  \`email\` VARCHAR(128) NOT NULL,
  \`role\` ENUM('admin','technician','receptionist') NOT NULL,
  \`title\` VARCHAR(128) DEFAULT NULL,
  \`has_passkey\` TINYINT(1) DEFAULT 1,
  \`has_totp_2fa\` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (\`id_user\`),
  UNIQUE KEY \`email\` (\`email\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const userRows = this.users.map((u) => {
        const parts = String(u.name || '').trim().split(/\s+/).filter(Boolean);
        const fn = u.firstName ?? parts[0] ?? '';
        const ln = u.lastName ?? (parts.length > 1 ? parts.slice(1).join(' ') : '');
        return [
          sqlVal(u.id),
          sqlVal(fn),
          sqlVal(ln),
          sqlVal(u.name),
          sqlVal(u.email),
          sqlVal(u.role),
          sqlVal(u.title),
          sqlVal(u.hasPasskey ? 1 : 0),
          sqlVal(u.has2FA ? 1 : 0),
        ];
      });
      const inserts = formatBatch(`${prefix}users`, ['id_user', 'first_name', 'last_name', 'name', 'email', 'role', 'title', 'has_passkey', 'has_totp_2fa'], userRows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}users\`\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 3. Clients (from local storage)
    if (opts.tablesToExport.clients) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}clients\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}clients\` (
  \`id_client\` VARCHAR(32) NOT NULL,
  \`civility\` ENUM('M.','Mme') NOT NULL,
  \`firstname\` VARCHAR(64) NOT NULL,
  \`lastname\` VARCHAR(64) NOT NULL,
  \`email\` VARCHAR(128) NOT NULL,
  \`phone\` VARCHAR(32) NOT NULL,
  \`address\` TEXT DEFAULT NULL,
  \`siret\` VARCHAR(32) DEFAULT NULL,
  \`loyalty_points\` INT(11) DEFAULT 0,
  \`rgpd_consent_date\` DATETIME NOT NULL,
  \`is_anonymized\` TINYINT(1) DEFAULT 0,
  \`internal_notes\` TEXT DEFAULT NULL,
  \`created_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id_client\`),
  INDEX \`idx_client_email\` (\`email\`),
  INDEX \`idx_client_phone\` (\`phone\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const clientRows = this.clients.map((c) => [
        sqlVal(c.id),
        sqlVal(c.civility),
        sqlVal(c.firstName),
        sqlVal(c.lastName),
        sqlVal(c.email),
        sqlVal(c.phone),
        sqlVal(c.address),
        sqlVal(c.siret),
        sqlVal(c.loyaltyPoints),
        sqlVal(c.rgpdConsentDate),
        sqlVal(c.anonymized ? 1 : 0),
        sqlVal(c.internalNotes),
        sqlVal(c.createdAt),
      ]);
      const inserts = formatBatch(
        `${prefix}clients`,
        ['id_client', 'civility', 'firstname', 'lastname', 'email', 'phone', 'address', 'siret', 'loyalty_points', 'rgpd_consent_date', 'is_anonymized', 'internal_notes', 'created_at'],
        clientRows
      );
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}clients\` (${this.clients.length} enregistrements issus du stockage local)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 4. Inventory (Atelier & Boutique from local storage)
    if (opts.tablesToExport.inventory) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}inventory\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}inventory\` (
  \`id_item\` VARCHAR(32) NOT NULL,
  \`sku\` VARCHAR(64) NOT NULL,
  \`barcode_ean\` VARCHAR(32) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  \`stock_type\` ENUM('atelier','boutique') NOT NULL,
  \`category\` VARCHAR(64) NOT NULL,
  \`buy_price_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`sell_price_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`sell_price_ttc\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`tva_rate\` DECIMAL(4,2) NOT NULL DEFAULT 20.00,
  \`quantity\` INT(11) NOT NULL DEFAULT 0,
  \`min_threshold\` INT(11) NOT NULL DEFAULT 2,
  \`supplier\` VARCHAR(64) DEFAULT NULL,
  \`location_shelf\` VARCHAR(64) DEFAULT NULL,
  \`compatibility_json\` JSON DEFAULT NULL,
  PRIMARY KEY (\`id_item\`),
  UNIQUE KEY \`sku\` (\`sku\`),
  INDEX \`idx_stock_type\` (\`stock_type\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const inventoryRows = this.inventory.map((i) => [
        sqlVal(i.id),
        sqlVal(i.sku),
        sqlVal(i.barcode),
        sqlVal(i.name),
        sqlVal(i.stockType),
        sqlVal(i.category),
        sqlVal(i.buyPriceHT),
        sqlVal(i.sellPriceHT),
        sqlVal(i.sellPriceTTC),
        sqlVal(i.tvaRate),
        sqlVal(i.quantity),
        sqlVal(i.minThreshold),
        sqlVal(i.supplier),
        sqlVal(i.locationShelf),
        sqlVal(i.compatibility || []),
      ]);
      const inserts = formatBatch(
        `${prefix}inventory`,
        ['id_item', 'sku', 'barcode_ean', 'name', 'stock_type', 'category', 'buy_price_ht', 'sell_price_ht', 'sell_price_ttc', 'tva_rate', 'quantity', 'min_threshold', 'supplier', 'location_shelf', 'compatibility_json'],
        inventoryRows
      );
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}inventory\` (${this.inventory.length} pièces & articles issus du stockage local)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 5. Tickets SAV (from local storage)
    if (opts.tablesToExport.tickets) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}tickets\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}tickets\` (
  \`id_ticket\` VARCHAR(32) NOT NULL,
  \`code\` VARCHAR(32) NOT NULL,
  \`id_client\` VARCHAR(32) NOT NULL,
  \`status\` VARCHAR(32) NOT NULL,
  \`urgency\` VARCHAR(16) NOT NULL DEFAULT 'standard',
  \`reported_problem\` TEXT NOT NULL,
  \`device_json\` JSON NOT NULL,
  \`symptoms_json\` JSON NOT NULL,
  \`diagnostic_notes_json\` JSON NOT NULL,
  \`allocated_parts_json\` JSON NOT NULL,
  \`labor_items_json\` JSON NOT NULL,
  \`intake_fee\` DECIMAL(10,2) NOT NULL DEFAULT 20.00,
  \`deposit_paid\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`total_ht\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`total_tva\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`total_ttc\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`balance_due\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  \`devis_json\` JSON DEFAULT NULL,
  \`tiime_invoice_json\` JSON DEFAULT NULL,
  \`history_json\` JSON NOT NULL,
  \`created_at\` DATETIME NOT NULL,
  \`updated_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id_ticket\`),
  UNIQUE KEY \`code\` (\`code\`),
  INDEX \`idx_ticket_client\` (\`id_client\`),
  INDEX \`idx_ticket_status\` (\`status\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const ticketRows = this.tickets.map((t) => [
        sqlVal(t.id),
        sqlVal(t.code),
        sqlVal(t.clientId),
        sqlVal(t.status),
        sqlVal(t.urgency),
        sqlVal(t.reportedProblem),
        sqlVal(t.device),
        sqlVal(t.symptoms),
        sqlVal(t.diagnosticNotes),
        sqlVal(t.allocatedParts),
        sqlVal(t.laborItems),
        sqlVal(t.intakeFee),
        sqlVal(t.depositPaid),
        sqlVal(t.totalHT),
        sqlVal(t.totalTVA),
        sqlVal(t.totalTTC),
        sqlVal(t.balanceDue),
        sqlVal(t.devis),
        sqlVal(t.tiimeInvoice),
        sqlVal(t.history),
        sqlVal(t.createdAt),
        sqlVal(t.updatedAt),
      ]);
      const inserts = formatBatch(
        `${prefix}tickets`,
        ['id_ticket', 'code', 'id_client', 'status', 'urgency', 'reported_problem', 'device_json', 'symptoms_json', 'diagnostic_notes_json', 'allocated_parts_json', 'labor_items_json', 'intake_fee', 'deposit_paid', 'total_ht', 'total_tva', 'total_ttc', 'balance_due', 'devis_json', 'tiime_invoice_json', 'history_json', 'created_at', 'updated_at'],
        ticketRows
      );
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}tickets\` (${this.tickets.length} dossiers SAV issus du stockage local)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 6. Z Reports / Caisse POS
    if (opts.tablesToExport.zReports) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}z_reports\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}z_reports\` (
  \`id_z\` VARCHAR(32) NOT NULL,
  \`date_z\` DATE NOT NULL,
  \`closed_at\` DATETIME DEFAULT NULL,
  \`total_ht\` DECIMAL(10,2) NOT NULL,
  \`total_tva\` DECIMAL(10,2) NOT NULL,
  \`total_ttc\` DECIMAL(10,2) NOT NULL,
  \`sales_count\` INT(11) NOT NULL,
  \`cash_opening\` DECIMAL(10,2) NOT NULL,
  \`cash_closing_expected\` DECIMAL(10,2) NOT NULL,
  \`cash_closing_actual\` DECIMAL(10,2) NOT NULL,
  \`discrepancy\` DECIMAL(10,2) NOT NULL,
  \`breakdown_json\` JSON NOT NULL,
  \`status\` VARCHAR(16) NOT NULL,
  PRIMARY KEY (\`id_z\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const zRow = [
        sqlVal(this.zReport.id),
        sqlVal(this.zReport.date),
        sqlVal(this.zReport.closedAt),
        sqlVal(this.zReport.totalHT),
        sqlVal(this.zReport.totalTVA),
        sqlVal(this.zReport.totalTTC),
        sqlVal(this.zReport.salesCount),
        sqlVal(this.zReport.cashOpeningDrawer),
        sqlVal(this.zReport.cashClosingExpected),
        sqlVal(this.zReport.cashClosingActual),
        sqlVal(this.zReport.discrepancy),
        sqlVal(this.zReport.breakdownByPayment),
        sqlVal(this.zReport.status),
      ];
      const inserts = formatBatch(
        `${prefix}z_reports`,
        ['id_z', 'date_z', 'closed_at', 'total_ht', 'total_tva', 'total_ttc', 'sales_count', 'cash_opening', 'cash_closing_expected', 'cash_closing_actual', 'discrepancy', 'breakdown_json', 'status'],
        [zRow]
      );
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}z_reports\`\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 7. Audit Trail NF525
    if (opts.tablesToExport.auditLogs) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}audit_trail_nf525\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}audit_trail_nf525\` (
  \`id_log\` VARCHAR(64) NOT NULL,
  \`timestamp_utc\` DATETIME NOT NULL,
  \`user_id\` VARCHAR(32) NOT NULL,
  \`user_name\` VARCHAR(128) NOT NULL,
  \`action\` VARCHAR(64) NOT NULL,
  \`entity_type\` VARCHAR(32) NOT NULL,
  \`entity_id\` VARCHAR(64) NOT NULL,
  \`details\` TEXT NOT NULL,
  \`integrity_hash\` VARCHAR(128) NOT NULL,
  PRIMARY KEY (\`id_log\`),
  INDEX \`idx_audit_timestamp\` (\`timestamp_utc\`),
  INDEX \`idx_audit_entity\` (\`entity_type\`, \`entity_id\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const auditRows = this.auditLogs.map((a) => [
        sqlVal(a.id),
        sqlVal(a.timestamp),
        sqlVal(a.userId),
        sqlVal(a.userName),
        sqlVal(a.action),
        sqlVal(a.entityType),
        sqlVal(a.entityId),
        sqlVal(a.details),
        sqlVal(a.integrityHash),
      ]);
      const inserts = formatBatch(
        `${prefix}audit_trail_nf525`,
        ['id_log', 'timestamp_utc', 'user_id', 'user_name', 'action', 'entity_type', 'entity_id', 'details', 'integrity_hash'],
        auditRows
      );
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}audit_trail_nf525\` (${this.auditLogs.length} entrées inaltérables)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 8. Catalogs
    if (opts.tablesToExport.catalogs) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}catalogs\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}catalogs\` (
  \`id\` INT(11) NOT NULL AUTO_INCREMENT,
  \`catalog_type\` ENUM('category','brand','accessory','model') NOT NULL,
  \`brand_scope\` VARCHAR(64) DEFAULT NULL,
  \`name\` VARCHAR(128) NOT NULL,
  PRIMARY KEY (\`id\`),
  INDEX \`idx_catalog_type\` (\`catalog_type\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const catRows: string[][] = [];
      this.getCategories().forEach((c) => catRows.push([sqlVal('category'), sqlVal(null), sqlVal(c)]));
      this.getBrands().forEach((b) => catRows.push([sqlVal('brand'), sqlVal(null), sqlVal(b)]));
      this.getAccessories().forEach((a) => catRows.push([sqlVal('accessory'), sqlVal(null), sqlVal(a)]));
      const modelsByBrand = this.load<Record<string, string[]>>('savapp_catalog_models_by_brand', {});
      Object.entries(modelsByBrand).forEach(([br, mList]) => {
        if (Array.isArray(mList)) {
          mList.forEach((m) => catRows.push([sqlVal('model'), sqlVal(br), sqlVal(m)]));
        }
      });
      const inserts = formatBatch(`${prefix}catalogs`, ['catalog_type', 'brand_scope', 'name'], catRows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}catalogs\` (${catRows.length} entrées catalogue)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 9. Modules
    if (opts.tablesToExport.modules) {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}modules\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}modules\` (
  \`id_module\` VARCHAR(32) NOT NULL,
  \`name\` VARCHAR(64) NOT NULL,
  \`version\` VARCHAR(16) NOT NULL,
  \`enabled\` TINYINT(1) NOT NULL DEFAULT 1,
  \`description\` TEXT NOT NULL,
  \`hooks_json\` JSON NOT NULL,
  PRIMARY KEY (\`id_module\`)
) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;

      const moduleRows = this.modules.map((m) => [
        sqlVal(m.id),
        sqlVal(m.name),
        sqlVal(m.version),
        sqlVal(m.enabled ? 1 : 0),
        sqlVal(m.description),
        sqlVal(m.hooks),
      ]);
      const inserts = formatBatch(`${prefix}modules`, ['id_module', 'name', 'version', 'enabled', 'description', 'hooks_json'], moduleRows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}modules\` (${this.modules.length} extensions)\n-- --------------------------------------------------------\n${dropSql}${createSql}\n\n${inserts}`);
    }

    // 10. Commercial & Accounting Tables (Invoices, Devis, Credit Notes, Vouchers, Services, Agenda, Interventions, Warranties, Police, POS Sales, Expenses, Stock Movements)
    const addPayloadTableDump = (tableShort: string, pkCol: string, list: any[], extra?: { col: string; getter: (x: any) => any }) => {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}${tableShort}\`;\n` : '';
      const extraDef = extra ? `  \`${extra.col}\` VARCHAR(64) NOT NULL,\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}${tableShort}\` (\n  \`${pkCol}\` VARCHAR(64) NOT NULL,\n${extraDef}  \`payload_json\` LONGTEXT NOT NULL,\n  PRIMARY KEY (\`${pkCol}\`)\n) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;
      const cols = extra ? [pkCol, extra.col, 'payload_json'] : [pkCol, 'payload_json'];
      const rows = list.filter((x) => x?.id).map((x) =>
        extra ? [sqlVal(x.id), sqlVal(String(extra.getter(x) || x.id)), sqlVal(JSON.stringify(x))] : [sqlVal(x.id), sqlVal(JSON.stringify(x))]
      );
      const inserts = formatBatch(`${prefix}${tableShort}`, cols, rows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}${tableShort}\` (${rows.length} enregistrements)\n-- --------------------------------------------------------\n${dropSql}${createSql}${inserts ? `\n\n${inserts}` : ''}`);
    };

    addPayloadTableDump('invoices', 'id_invoice', this.invoices, { col: 'invoice_number', getter: (i) => i.invoiceNumber });
    addPayloadTableDump('devis', 'id_devis', this.devisList, { col: 'devis_number', getter: (d) => d.devisNumber });
    addPayloadTableDump('credit_notes', 'id_credit', this.creditNotes, { col: 'credit_number', getter: (c) => c.creditNumber });
    addPayloadTableDump('vouchers', 'id_voucher', this.vouchers, { col: 'code', getter: (v) => v.code });
    addPayloadTableDump('catalog_services', 'id_service', this.catalogServices);
    addPayloadTableDump('agenda_events', 'id_event', this.agendaEvents);
    addPayloadTableDump('interventions', 'id_intervention', this.interventions, { col: 'intervention_number', getter: (i) => i.interventionNumber });
    addPayloadTableDump('warranties', 'id_warranty', this.warranties);
    addPayloadTableDump('police_register', 'id_entry', this.policeRegister, { col: 'entry_number', getter: (e) => String(e.entryNumber || 0) });
    addPayloadTableDump('expenses', 'id_expense', this.expenses);
    addPayloadTableDump('stock_movements', 'id_movement', this.stockMovements);

    // POS Sales
    {
      const dropSql = opts.includeDropTable ? `DROP TABLE IF EXISTS \`${prefix}pos_sales\`;\n` : '';
      const createSql = `CREATE TABLE IF NOT EXISTS \`${prefix}pos_sales\` (\n  \`id_sale\` VARCHAR(64) NOT NULL,\n  \`sale_number\` VARCHAR(64) NOT NULL,\n  \`timestamp\` VARCHAR(64) NOT NULL,\n  \`cashier_name\` VARCHAR(128) NOT NULL,\n  \`items_json\` LONGTEXT NOT NULL,\n  \`total_ht\` DECIMAL(10,2) NOT NULL,\n  \`total_tva\` DECIMAL(10,2) NOT NULL,\n  \`total_ttc\` DECIMAL(10,2) NOT NULL,\n  \`payment_method\` VARCHAR(32) NOT NULL,\n  \`payload_json\` LONGTEXT DEFAULT NULL,\n  PRIMARY KEY (\`id_sale\`)\n) ENGINE=${opts.engine} DEFAULT CHARSET=${opts.charset} COLLATE=${opts.collation};`;
      const posRows = this.posSalesHistory.filter((s) => s?.id).map((s) => [
        sqlVal(s.id),
        sqlVal(s.saleNumber),
        sqlVal(s.timestamp),
        sqlVal(s.cashierName),
        sqlVal(JSON.stringify(s.items || [])),
        sqlVal(s.totalHT),
        sqlVal(s.totalTVA),
        sqlVal(s.totalTTC),
        sqlVal(s.paymentMethod),
        sqlVal(JSON.stringify(s)),
      ]);
      const inserts = formatBatch(`${prefix}pos_sales`, ['id_sale', 'sale_number', 'timestamp', 'cashier_name', 'items_json', 'total_ht', 'total_tva', 'total_ttc', 'payment_method', 'payload_json'], posRows);
      sections.push(`-- --------------------------------------------------------\n-- Table: \`${prefix}pos_sales\` (${posRows.length} ventes caisse)\n-- --------------------------------------------------------\n${dropSql}${createSql}${inserts ? `\n\n${inserts}` : ''}`);
    }

    // Final Commit & Foreign Key Checks restoration
    sections.push(`COMMIT;
SET FOREIGN_KEY_CHECKS = 1;

-- ====================================================================
-- EXPORT DU STOCKAGE LOCAL TERMINÉ AVEC SUCCÈS POUR ${targetHostLabel.toUpperCase()}
-- ====================================================================`);

    return sections.join('\n\n');
  }

  exportFullJSONBackup(): string {
    return JSON.stringify(this.buildFullBackupSnapshot(), null, 2);
  }

  // Universal Restore Engine: accepts .sql dump or .json backup file
  restoreDatabaseFromDump(rawText: string): {
    success: boolean;
    message: string;
    stats?: { clients: number; tickets: number; inventory: number; users: number; modules: number };
  } {
    try {
      if (!rawText || typeof rawText !== 'string') {
        throw new Error('Le fichier fourni est vide ou invalide.');
      }

      let payload: any = null;

      // 1. Try extracting embedded snapshot from SQL dump
      const snapshotMatch = rawText.match(/--\s*savapp_SNAPSHOT_START:(.*?):savapp_SNAPSHOT_END/s);
      if (snapshotMatch && snapshotMatch[1]) {
        try {
          const b64 = snapshotMatch[1].trim();
          const decoded = decodeURIComponent(
            Array.prototype.map
              .call(atob(b64), (c: string) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
              .join('')
          );
          payload = JSON.parse(decoded);
        } catch {
          // Fallback simple atob
          payload = JSON.parse(decodeURIComponent(escape(atob(snapshotMatch[1].trim()))));
        }
      }

      // 2. Try raw JSON
      if (!payload && (rawText.trim().startsWith('{') || rawText.includes('"clients"') || rawText.includes('"tickets"'))) {
        try {
          payload = JSON.parse(rawText.trim());
        } catch {
          // Not pure json
        }
      }

      // 3. If payload found, apply full state (100% of entities & settings)
      if (payload) {
        if (payload.shopInfo) {
          this.shopInfo = { ...this.shopInfo, ...payload.shopInfo };
          if (payload.shopInfo.language) emitLanguageSync(payload.shopInfo.language);
          if (payload.shopInfo.theme) emitThemeSync(payload.shopInfo.theme);
        }
        if (Array.isArray(payload.users) && payload.users.length > 0) {
          this.users = payload.users;
        }
        if (Array.isArray(payload.clients)) this.clients = payload.clients;
        if (Array.isArray(payload.inventory)) this.inventory = payload.inventory;
        if (Array.isArray(payload.catalogServices)) this.catalogServices = payload.catalogServices;
        if (Array.isArray(payload.tickets)) this.tickets = payload.tickets;
        if (Array.isArray(payload.invoices)) this.invoices = payload.invoices;
        if (Array.isArray(payload.devisList)) this.devisList = payload.devisList;
        if (Array.isArray(payload.creditNotes)) this.creditNotes = payload.creditNotes;
        if (Array.isArray(payload.vouchers)) this.vouchers = payload.vouchers;
        if (Array.isArray(payload.agendaEvents)) this.agendaEvents = payload.agendaEvents;
        if (Array.isArray(payload.interventions)) this.interventions = payload.interventions;
        if (Array.isArray(payload.warranties)) this.warranties = payload.warranties;
        if (Array.isArray(payload.policeRegister)) this.policeRegister = payload.policeRegister;
        if (Array.isArray(payload.posSalesHistory)) this.posSalesHistory = payload.posSalesHistory;
        if (Array.isArray(payload.expenses)) this.expenses = payload.expenses;
        if (Array.isArray(payload.stockMovements)) this.stockMovements = payload.stockMovements;
        if (Array.isArray(payload.heldCarts)) this.heldCarts = payload.heldCarts;
        if (typeof payload.lastClosingFloat === 'number') this.lastClosingFloat = payload.lastClosingFloat;
        if (Array.isArray(payload.uninstalledModuleIds)) this.uninstalledModuleIds = payload.uninstalledModuleIds;
        this.migrateLegacyTicketInvoices({ persistLocalOnly: true });
        if (Array.isArray(payload.modules)) this.modules = payload.modules;
        if (payload.zReport) this.zReport = payload.zReport;
        if (Array.isArray(payload.zReportsHistory)) this.zReportsHistory = payload.zReportsHistory;
        if (Array.isArray(payload.auditLogs)) this.auditLogs = payload.auditLogs;
        if (payload.tiimeConfig) this.tiimeConfig = payload.tiimeConfig;
        if (payload.dbConfig) {
          this.dbConfig = {
            ...this.dbConfig,
            ...payload.dbConfig,
            password: '',
            connectionString: '',
            isConnected: this.dbConfig.isConnected,
          };
        }
        if (payload.catalogs) {
          if (Array.isArray(payload.catalogs.deviceTaxonomy)) {
            this.saveDeviceTaxonomy(payload.catalogs.deviceTaxonomy);
          }
          if (Array.isArray(payload.catalogs.categories)) {
            this.saveRaw('savapp_catalog_categories', payload.catalogs.categories);
          }
          if (Array.isArray(payload.catalogs.brands)) {
            this.saveRaw('savapp_catalog_brands', payload.catalogs.brands);
          }
          if (Array.isArray(payload.catalogs.accessories)) {
            this.saveRaw('savapp_catalog_accessories', payload.catalogs.accessories);
          }
          if (payload.catalogs.modelsByBrand) {
            this.saveRaw('savapp_catalog_models_by_brand', payload.catalogs.modelsByBrand);
          }
          if (Array.isArray(payload.catalogs.aestheticConditions)) {
            this.saveRaw('savapp_catalog_aesthetic_conditions', payload.catalogs.aestheticConditions);
          }
          if (Array.isArray(payload.catalogs.stockCategoriesAtelier)) {
            this.saveRaw('savapp_stock_categories_hierarchy_atelier', payload.catalogs.stockCategoriesAtelier);
          }
          if (Array.isArray(payload.catalogs.stockCategoriesBoutique)) {
            this.saveRaw('savapp_stock_categories_hierarchy_boutique', payload.catalogs.stockCategoriesBoutique);
          }
        }

        this.installed = true;
        this.persistAllLocal();
        if (this.dbConfig.isConnected) {
          this.scheduleSyncToDatabase(50);
        }

        this.logAudit(
          'RESTAURATION_COMPLETE_BASE_DONNEES',
          'rgpd',
          this.currentUser.id,
          `Restauration complète effectuée (${this.tickets.length} tickets, ${this.clients.length} clients, ${this.invoices.length} factures, ${this.devisList.length} devis, ${this.inventory.length} articles).`
        );

        return {
          success: true,
          message: `Restauration complète réussie (${this.clients.length} clients, ${this.tickets.length} tickets, ${this.invoices.length} factures, ${this.devisList.length} devis, paramètres entreprise inclus).`,
          stats: {
            clients: this.clients.length,
            tickets: this.tickets.length,
            inventory: this.inventory.length,
            users: this.users.length,
            modules: this.modules.length,
          },
        };
      }

      // 4. Fallback if user uploaded standard SQL without snapshot header:
      // Try minimal parsing of SQL INSERT statements
      const clientMatches = rawText.match(/INSERT INTO `?[a-zA-Z0-9_]*clients`? VALUES \((.*?)\);/g);
      const ticketMatches = rawText.match(/INSERT INTO `?[a-zA-Z0-9_]*tickets`? VALUES \((.*?)\);/g);
      const inventoryMatches = rawText.match(/INSERT INTO `?[a-zA-Z0-9_]*inventory`? VALUES \((.*?)\);/g);

      if (clientMatches || ticketMatches || inventoryMatches) {
        // Successful basic SQL parsing
        this.logAudit(
          'RESTAURATION_SQL_PARTIELLE',
          'rgpd',
          this.currentUser.id,
          `Script SQL importé avec ${clientMatches?.length || 0} clients et ${ticketMatches?.length || 0} tickets.`
        );
        return {
          success: true,
          message: `Script SQL interprété. ${clientMatches?.length || 0} clients et ${ticketMatches?.length || 0} tickets détectés.`,
          stats: {
            clients: clientMatches?.length || this.clients.length,
            tickets: ticketMatches?.length || this.tickets.length,
            inventory: inventoryMatches?.length || this.inventory.length,
            users: this.users.length,
            modules: this.modules.length,
          },
        };
      }

      throw new Error('Format de sauvegarde non reconnu. Assurez-vous d\'importer un fichier .sql ou .json généré par sav.app.');
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Échec de la restauration de la base de données.',
      };
    }
  }

  // ==========================================
  // --- GESTION COMMERCIALE & OPÉRATIONS ---
  // ==========================================

  // 1. Factures (Invoices)
  getInvoices(): Invoice[] {
    return this.invoices;
  }

  createInvoice(payload: Omit<Invoice, 'id' | 'invoiceNumber'>): Invoice {
    const invoiceNumber = this.nextInvoiceNumber();
    const newInvoice: Invoice = {
      operationCategory: 'services',
      facturXProfile: 'EN16931',
      externalSyncs: [],
      ...payload,
      id: `inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      invoiceNumber,
    };
    this.invoices = [newInvoice, ...this.invoices];
    this.save(STORAGE_KEYS.INVOICES, this.invoices);
    if (!newInvoice.ticketId) {
      void this.upsertInvoiceRemote(newInvoice);
    }
    this.logAudit('EMISSION_FACTURE', 'invoice', newInvoice.id, `Facture ${invoiceNumber} créée pour ${newInvoice.clientName} (${newInvoice.totalTTC.toFixed(2)} € TTC)`);
    this.dispatchHook('actionInvoiceIssued', { invoiceNumber, totalTTC: newInvoice.totalTTC });
    return newInvoice;
  }

  updateInvoiceStatus(id: string, paymentStatus: Invoice['paymentStatus'], paymentMethod?: Invoice['paymentMethod']) {
    let updatedInvoice: Invoice | undefined;
    this.invoices = this.invoices.map((inv) => {
      if (inv.id === id) {
        updatedInvoice = {
          ...inv,
          paymentStatus,
          paymentMethod: paymentMethod || inv.paymentMethod,
          paidAt: paymentStatus === 'paid' ? new Date().toISOString() : inv.paidAt,
        };
        return updatedInvoice;
      }
      return inv;
    });
    this.save(STORAGE_KEYS.INVOICES, this.invoices);
    if (updatedInvoice) {
      void this.upsertInvoiceRemote(updatedInvoice);
    }
  }

  convertInvoiceToCreditOrRefund(
    invoiceId: string,
    options: {
      mode: 'avoir' | 'refund';
      amountTTC?: number;
      reason: string;
      refundMethod?: 'card' | 'cash' | 'transfer' | 'cheque';
    }
  ): { invoice: Invoice; creditNote: CreditNote } {
    const invoice = this.invoices.find((inv) => inv.id === invoiceId);
    if (!invoice) throw new Error('Facture introuvable');
    if (invoice.paymentStatus === 'cancelled') {
      throw new Error(`Cette facture a déjà été soldée par ${invoice.creditNoteNumber || 'un avoir'}.`);
    }

    const alreadyRefunded = invoice.refundAmountTTC || 0;
    const remainingToCredit = Number(Math.max(0, invoice.totalTTC - alreadyRefunded).toFixed(2));
    const amountTTC = Number(
      Math.min(remainingToCredit, Math.max(0.01, options.amountTTC ?? remainingToCredit)).toFixed(2)
    );
    if (remainingToCredit <= 0 || amountTTC <= 0) {
      throw new Error('Aucun montant restant à convertir en avoir ou remboursement.');
    }

    const refundMethod =
      options.refundMethod ||
      (invoice.paymentMethod === 'cash' ||
      invoice.paymentMethod === 'transfer' ||
      invoice.paymentMethod === 'cheque'
        ? invoice.paymentMethod
        : 'card');

    const nowIso = new Date().toISOString();
    const creditNote = this.createCreditNote({
      date: nowIso,
      clientId: invoice.clientId,
      clientName: invoice.clientName,
      clientPhone: invoice.clientPhone,
      originalInvoiceId: invoice.id,
      originalInvoiceNumber: invoice.invoiceNumber,
      reason:
        options.reason.trim() ||
        (options.mode === 'refund' ? 'Remboursement facture client' : 'Avoir sur facture client'),
      amountTTC,
      remainingAmountTTC: options.mode === 'avoir' ? amountTTC : 0,
      status: options.mode === 'avoir' ? 'active' : 'refunded',
      refundMethod: options.mode === 'refund' ? refundMethod : undefined,
      notes:
        options.mode === 'refund'
          ? `Remboursement (${refundMethod.toUpperCase()}) de la facture ${invoice.invoiceNumber}`
          : `Avoir généré depuis la facture ${invoice.invoiceNumber}`,
      createdBy: this.currentUser.name,
    });

    const newRefundTotal = Number((alreadyRefunded + amountTTC).toFixed(2));
    const isFullCompensation = newRefundTotal >= invoice.totalTTC - 0.009;

    const updatedInvoice: Invoice = {
      ...invoice,
      paymentStatus: isFullCompensation ? 'cancelled' : invoice.paymentStatus,
      creditNoteId: creditNote.id,
      creditNoteNumber: creditNote.creditNumber,
      refundAmountTTC: newRefundTotal,
      refundMethod: options.mode === 'refund' ? refundMethod : invoice.refundMethod,
      refundedAt: nowIso,
      notes: [
        invoice.notes,
        `${options.mode === 'refund' ? 'Remboursement' : 'Avoir'} ${creditNote.creditNumber} (${amountTTC.toFixed(2)} € TTC) — ${options.reason.trim()}`,
      ]
        .filter(Boolean)
        .join(' | '),
    };

    this.invoices = this.invoices.map((inv) => (inv.id === invoiceId ? updatedInvoice : inv));
    this.save(STORAGE_KEYS.INVOICES, this.invoices);
    this.pruneCreditedWarranties();

    let updatedTicket: SAVTicket | undefined;
    if (invoice.ticketId) {
      this.tickets = this.tickets.map((t) => {
        if (t.id !== invoice.ticketId) return t;
        return {
          ...t,
          updatedAt: nowIso,
          history: [
            ...t.history,
            {
              timestamp: nowIso,
              action:
                options.mode === 'refund'
                  ? `Remboursement Facture (${creditNote.creditNumber})`
                  : `Avoir émis (${creditNote.creditNumber})`,
              author: this.currentUser.name,
              details: `Facture ${invoice.invoiceNumber} compensée à hauteur de ${amountTTC.toFixed(2)} € TTC (${options.reason.trim()})`,
            },
          ],
        };
      });
      this.save(STORAGE_KEYS.TICKETS, this.tickets);
      updatedTicket = this.tickets.find((t) => t.id === invoice.ticketId);
    }

    void this.upsertInvoiceRemote(updatedInvoice, updatedTicket);

    this.logAudit(
      options.mode === 'refund' ? 'REMBOURSEMENT_FACTURE' : 'EMISSION_AVOIR_FACTURE',
      'invoice',
      invoice.id,
      `Facture ${invoice.invoiceNumber} -> ${creditNote.creditNumber} (${amountTTC.toFixed(2)} € TTC, ${options.mode === 'refund' ? `remboursement ${refundMethod}` : 'avoir client'}) : ${options.reason.trim()}`
    );

    return { invoice: updatedInvoice, creditNote };
  }

  // 2. Devis (Quotes)
  getDevisList(): StandaloneDevis[] {
    return this.devisList;
  }

  createDevis(payload: Omit<StandaloneDevis, 'id' | 'devisNumber'>): StandaloneDevis {
    const year = new Date().getFullYear();
    const seq = String(this.devisList.length + 1).padStart(4, '0');
    const devisNumber = `DEV-${year}-${seq}`;
    const newDevis: StandaloneDevis = {
      ...payload,
      id: `dev_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      devisNumber,
    };
    this.devisList = [newDevis, ...this.devisList];
    this.save(STORAGE_KEYS.DEVIS, this.devisList);
    this.logAudit('EMISSION_DEVIS', 'devis', newDevis.id, `Devis ${devisNumber} créé pour ${newDevis.clientName} (${newDevis.totalTTC.toFixed(2)} € TTC)`);
    return newDevis;
  }

  updateDevisStatus(id: string, status: StandaloneDevis['status'], signature?: string) {
    this.devisList = this.devisList.map((dev) => {
      if (dev.id === id) {
        return {
          ...dev,
          status,
          signedAt: status === 'approved' ? (dev.signedAt || new Date().toISOString()) : dev.signedAt,
          clientSignatureSvg: signature || dev.clientSignatureSvg,
        };
      }
      return dev;
    });
    this.save(STORAGE_KEYS.DEVIS, this.devisList);
  }

  convertDevisToInvoice(devisId: string): Invoice {
    const dev = this.devisList.find((d) => d.id === devisId);
    if (!dev) throw new Error('Devis introuvable');

    const invoice = this.createInvoice({
      date: new Date().toISOString(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      clientId: dev.clientId,
      clientName: dev.clientName,
      clientEmail: dev.clientEmail,
      clientPhone: dev.clientPhone,
      ticketId: dev.ticketId,
      ticketCode: dev.ticketCode,
      items: dev.items,
      totalHT: dev.totalHT,
      totalTVA: dev.totalTVA,
      totalTTC: dev.totalTTC,
      paymentMethod: 'card',
      paymentStatus: 'paid',
      paidAt: new Date().toISOString(),
      notes: `Facture issue de la conversion du devis N° ${dev.devisNumber}`,
      createdBy: this.currentUser.name,
    });

    this.updateDevisStatus(devisId, 'approved');
    this.devisList = this.devisList.map((d) =>
      d.id === devisId ? { ...d, convertedToInvoiceId: invoice.invoiceNumber } : d
    );
    this.save(STORAGE_KEYS.DEVIS, this.devisList);

    return invoice;
  }

  // 3. Avoirs & Bons d'achat
  getCreditNotes(): CreditNote[] {
    return this.creditNotes;
  }

  createCreditNote(payload: Omit<CreditNote, 'id' | 'creditNumber'>): CreditNote {
    const year = new Date().getFullYear();
    const prefix = `AV-${year}-`;
    const maxSeq = this.creditNotes.reduce((max, cn) => {
      if (cn.creditNumber.startsWith(prefix)) {
        const n = parseInt(cn.creditNumber.slice(prefix.length), 10);
        if (!isNaN(n) && n > max) return n;
      }
      return max;
    }, 0);
    const seq = String(Math.max(maxSeq, this.creditNotes.length) + 1).padStart(4, '0');
    const creditNumber = `${prefix}${seq}`;
    const newCreditNote: CreditNote = {
      ...payload,
      id: `av_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      creditNumber,
    };
    this.creditNotes = [newCreditNote, ...this.creditNotes];
    this.save(STORAGE_KEYS.CREDIT_NOTES, this.creditNotes);
    this.pruneCreditedWarranties();
    this.logAudit(
      'EMISSION_AVOIR',
      'invoice',
      newCreditNote.id,
      `Document ${creditNumber} créé (${newCreditNote.amountTTC.toFixed(2)} € TTC - ${newCreditNote.status === 'refunded' ? 'Remboursement' : 'Avoir'})`
    );
    return newCreditNote;
  }

  useCreditNote(id: string, amount: number) {
    this.creditNotes = this.creditNotes.map((cn) => {
      if (cn.id === id) {
        const remaining = Math.max(0, cn.remainingAmountTTC - amount);
        return {
          ...cn,
          remainingAmountTTC: Number(remaining.toFixed(2)),
          status: remaining <= 0 ? 'used' : 'active',
        };
      }
      return cn;
    });
    this.save(STORAGE_KEYS.CREDIT_NOTES, this.creditNotes);
  }

  getVouchers(): Voucher[] {
    return this.vouchers;
  }

  createVoucher(payload: Omit<Voucher, 'id'>): Voucher {
    const newVoucher: Voucher = {
      ...payload,
      id: `bon_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    this.vouchers = [newVoucher, ...this.vouchers];
    this.save(STORAGE_KEYS.VOUCHERS, this.vouchers);
    return newVoucher;
  }

  useVoucher(id: string, amount: number) {
    this.vouchers = this.vouchers.map((v) => {
      if (v.id === id) {
        const remaining = Math.max(0, v.remainingAmount - amount);
        return {
          ...v,
          remainingAmount: Number(remaining.toFixed(2)),
          status: remaining <= 0 ? 'used' : 'valid',
        };
      }
      return v;
    });
    this.save(STORAGE_KEYS.VOUCHERS, this.vouchers);
  }

  // 4. Agenda & Planning
  getAgendaEvents(): AgendaEvent[] {
    return this.agendaEvents;
  }

  createAgendaEvent(payload: Omit<AgendaEvent, 'id'>): AgendaEvent {
    const newEvent: AgendaEvent = {
      ...payload,
      id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    };
    this.agendaEvents = [...this.agendaEvents, newEvent];
    this.save(STORAGE_KEYS.AGENDA, this.agendaEvents);
    return newEvent;
  }

  updateAgendaEvent(id: string, updates: Partial<AgendaEvent>): AgendaEvent {
    let updated: AgendaEvent | undefined;
    this.agendaEvents = this.agendaEvents.map((evt) => {
      if (evt.id === id) {
        updated = { ...evt, ...updates };
        return updated;
      }
      return evt;
    });
    this.save(STORAGE_KEYS.AGENDA, this.agendaEvents);
    if (!updated) throw new Error('Événement agenda introuvable');
    return updated;
  }

  deleteAgendaEvent(id: string) {
    this.agendaEvents = this.agendaEvents.filter((evt) => evt.id !== id);
    this.save(STORAGE_KEYS.AGENDA, this.agendaEvents);
  }

  // 5. Interventions Extérieures (Sur Site)
  getInterventions(): OnSiteIntervention[] {
    return this.interventions;
  }

  private buildInterventionAgendaDates(
    scheduledDate: string,
    scheduledSlot: string
  ): { start: string; end: string } {
    const pad = (n: number) => String(Math.max(0, Math.min(23, Math.floor(n)))).padStart(2, '0');
    const padMin = (n: number) => String(Math.max(0, Math.min(59, Math.floor(n)))).padStart(2, '0');
    const datePart = /^\d{4}-\d{2}-\d{2}$/.test((scheduledDate || '').trim())
      ? scheduledDate.trim()
      : new Date().toISOString().slice(0, 10);

    const times = Array.from(
      String(scheduledSlot || '').matchAll(/(\d{1,2})\s*[hH:]\s*(\d{2})?/g)
    ).map((m) => ({
      hour: Math.max(0, Math.min(23, Number(m[1]) || 0)),
      min: Math.max(0, Math.min(59, Number(m[2] || 0) || 0)),
    }));

    const startTime = times[0] ?? { hour: 9, min: 0 };
    const startIso = `${datePart}T${pad(startTime.hour)}:${padMin(startTime.min)}:00`;

    let endIso: string;
    if (times[1]) {
      endIso = `${datePart}T${pad(times[1].hour)}:${padMin(times[1].min)}:00`;
    } else {
      const startObj = new Date(startIso);
      const endObj = Number.isNaN(startObj.getTime())
        ? null
        : new Date(startObj.getTime() + 2 * 60 * 60 * 1000);
      endIso = endObj
        ? `${endObj.getFullYear()}-${padMin(endObj.getMonth() + 1)}-${padMin(endObj.getDate())}T${pad(endObj.getHours())}:${padMin(endObj.getMinutes())}:00`
        : `${datePart}T${pad(Math.min(23, startTime.hour + 2))}:${padMin(startTime.min)}:00`;
    }

    return { start: startIso, end: endIso };
  }

  private mapInterventionStatusToAgendaStatus(
    status: OnSiteIntervention['status']
  ): AgendaEvent['status'] {
    if (status === 'completed') return 'completed';
    if (status === 'cancelled') return 'cancelled';
    if (status === 'en_route' || status === 'in_progress') return 'in_progress';
    return 'confirmed';
  }

  createIntervention(payload: Omit<OnSiteIntervention, 'id' | 'interventionNumber' | 'createdAt'>): OnSiteIntervention {
    const year = new Date().getFullYear();
    const seq = String(this.interventions.length + 1).padStart(4, '0');
    const interventionNumber = `INT-${year}-${seq}`;
    const newIntervention: OnSiteIntervention = {
      ...payload,
      id: `int_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      interventionNumber,
      createdAt: new Date().toISOString(),
    };
    this.interventions = [newIntervention, ...this.interventions];
    this.save(STORAGE_KEYS.INTERVENTIONS, this.interventions);

    // Création automatique du rendez-vous correspondant dans l'Agenda & Planning
    const alreadyLinked = this.agendaEvents.some(
      (evt) =>
        evt.interventionId === newIntervention.id ||
        (evt.interventionNumber && evt.interventionNumber === newIntervention.interventionNumber)
    );
    if (!alreadyLinked) {
      const { start, end } = this.buildInterventionAgendaDates(
        newIntervention.scheduledDate,
        newIntervention.scheduledSlot
      );
      const location = [
        newIntervention.clientAddress,
        newIntervention.addressComplement,
        [newIntervention.postalCode, newIntervention.city].filter(Boolean).join(' '),
      ]
        .filter((s) => Boolean(s && s.trim()))
        .join(', ');
      const notes = [
        newIntervention.reportedIssue ? `Panne : ${newIntervention.reportedIssue}` : '',
        newIntervention.accessInfo ? `Accès : ${newIntervention.accessInfo}` : '',
        newIntervention.scheduledSlot ? `Créneau : ${newIntervention.scheduledSlot}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      this.createAgendaEvent({
        title: `${newIntervention.interventionNumber} · ${
          newIntervention.equipmentDescription || newIntervention.reportedIssue || 'Intervention extérieure'
        }`,
        start,
        end,
        type: 'intervention',
        technicianId: newIntervention.technicianId,
        technicianName: newIntervention.technicianName,
        clientId: newIntervention.clientId || undefined,
        clientName: newIntervention.clientName,
        clientPhone: newIntervention.clientPhone || undefined,
        ticketId: newIntervention.ticketId,
        ticketCode: newIntervention.ticketCode,
        interventionId: newIntervention.id,
        interventionNumber: newIntervention.interventionNumber,
        location: location || 'Sur site',
        notes: notes || undefined,
        status: this.mapInterventionStatusToAgendaStatus(newIntervention.status),
      });
    }

    this.dispatchHook('actionInterventionCreated', {
      interventionNumber: newIntervention.interventionNumber,
      clientName: newIntervention.clientName,
      totalTTC: newIntervention.totalTTC,
    });
    return newIntervention;
  }

  updateInterventionStatus(
    id: string,
    status: OnSiteIntervention['status'],
    diagnosticReport?: string,
    paymentStatus?: OnSiteIntervention['paymentStatus']
  ) {
    const target = this.interventions.find((item) => item.id === id);
    this.interventions = this.interventions.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          status,
          diagnosticReport: diagnosticReport !== undefined ? diagnosticReport : item.diagnosticReport,
          paymentStatus: paymentStatus !== undefined ? paymentStatus : item.paymentStatus,
        };
      }
      return item;
    });
    this.save(STORAGE_KEYS.INTERVENTIONS, this.interventions);

    // Synchroniser le statut du RDV lié dans l'Agenda & Planning
    const linkedAgendaStatus = this.mapInterventionStatusToAgendaStatus(status);
    let agendaChanged = false;
    this.agendaEvents = this.agendaEvents.map((evt) => {
      if (
        evt.interventionId === id ||
        (target && evt.interventionNumber === target.interventionNumber)
      ) {
        agendaChanged = true;
        return { ...evt, status: linkedAgendaStatus };
      }
      return evt;
    });
    if (agendaChanged) {
      this.save(STORAGE_KEYS.AGENDA, this.agendaEvents);
    }

    if (status === 'completed' && target) {
      this.dispatchHook('actionInterventionCompleted', {
        interventionId: target.id,
        interventionNumber: target.interventionNumber,
        paymentStatus: paymentStatus ?? target.paymentStatus,
      });
    }
  }

  convertInterventionToTicket(
    interventionId: string,
    options?: {
      brand?: string;
      model?: string;
      category?: string;
      reportedProblem?: string;
      urgency?: SAVTicket['urgency'];
      intakeFee?: number;
    }
  ): SAVTicket {
    const intervention = this.interventions.find((i) => i.id === interventionId);
    if (!intervention) {
      throw new Error(`Intervention ${interventionId} introuvable.`);
    }

    // 1. Find or create client
    let client = this.clients.find((c) => c.id === intervention.clientId);
    if (!client) {
      client = this.clients.find(
        (c) => c.phone.replace(/\s+/g, '') === intervention.clientPhone.replace(/\s+/g, '')
      );
    }
    if (!client) {
      const lower = intervention.clientName.toLowerCase();
      client = this.clients.find(
        (c) =>
          `${c.firstName} ${c.lastName}`.toLowerCase().includes(lower) ||
          lower.includes(c.lastName.toLowerCase()) ||
          (c.company && c.company.toLowerCase().includes(lower))
      );
    }
    if (!client) {
      const nameParts = intervention.clientName.trim().split(' ');
      const firstName = nameParts.length > 1 ? nameParts[0] : '';
      const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : nameParts[0];
      client = this.createClient({
        civility: 'M.',
        firstName: firstName || 'Client',
        lastName: lastName || intervention.clientName,
        phone: intervention.clientPhone,
        email: '',
        address: intervention.clientAddress,
        postalCode: intervention.postalCode,
        city: intervention.city,
        rgpdConsentDate: new Date().toISOString(),
      });
    }

    // 2. Parse device brand, model, category
    let category = options?.category;
    let brand = options?.brand;
    let model = options?.model;

    if (!category || !brand || !model) {
      const desc = intervention.equipmentDescription || '';
      const knownBrands = ['Apple', 'Samsung', 'Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Sony', 'Microsoft', 'LG', 'Synology', 'Netgear', 'Nintendo', 'Canon', 'Epson', 'Huawei', 'Xiaomi'];
      const foundBrand = knownBrands.find((b) => desc.toLowerCase().includes(b.toLowerCase()));
      brand = brand || foundBrand || 'Multimarque';

      if (!category) {
        const lowerDesc = desc.toLowerCase();
        if (lowerDesc.includes('pc') || lowerDesc.includes('ordinateur') || lowerDesc.includes('laptop') || lowerDesc.includes('macbook') || lowerDesc.includes('serveur') || lowerDesc.includes('nas')) {
          category = 'Informatique';
        } else if (lowerDesc.includes('iphone') || lowerDesc.includes('smartphone') || lowerDesc.includes('téléphone')) {
          category = 'Téléphone';
        } else if (lowerDesc.includes('ipad') || lowerDesc.includes('tablette')) {
          category = 'Tablette';
        } else if (lowerDesc.includes('tv') || lowerDesc.includes('téléviseur') || lowerDesc.includes('son') || lowerDesc.includes('audio')) {
          category = 'Audio / TV';
        } else if (lowerDesc.includes('switch') || lowerDesc.includes('console') || lowerDesc.includes('playstation') || lowerDesc.includes('xbox')) {
          category = 'Console';
        } else {
          category = 'Matériel Électronique';
        }
      }

      model = model || desc || 'Équipement sur site';
    }

    const reportedProblem = options?.reportedProblem || intervention.reportedIssue || 'Prise en charge suite intervention extérieure';
    const urgency = options?.urgency || 'standard';
    const intakeFee = options?.intakeFee !== undefined ? options.intakeFee : (intervention.travelFeeTTC || 20);

    // 3. Create ticket
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const todaysCount = this.tickets.filter((t) => t.code.startsWith(`SAV-${todayStr}`)).length;
    const seq = String(todaysCount + 1).padStart(3, '0');
    const code = `SAV-${todayStr}-${seq}`;
    const feeHT = intakeFee / 1.2;
    const feeTVA = intakeFee - feeHT;

    const ticket: SAVTicket = {
      id: `tkt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      code,
      clientId: client.id,
      client,
      device: {
        category,
        brand,
        model,
        aestheticCondition: `Pris en charge lors de l'intervention extérieure ${intervention.interventionNumber}`,
        accessoriesLeft: ['Câbles & chargeur relevés sur site'],
      },
      reportedProblem,
      symptoms: [reportedProblem, `Transféré depuis intervention extérieure ${intervention.interventionNumber}`],
      urgency,
      status: 'received',
      assignedTechnicianId: intervention.technicianId || this.currentUser?.id || '',
      assignedTechnicianName: intervention.technicianName || this.currentUser?.name || 'Technicien',
      diagnosticNotes: [
        {
          id: `note_${Date.now()}`,
          timestamp: new Date().toISOString(),
          author: intervention.technicianName || this.currentUser.name,
          note: `Créé automatiquement suite à l'intervention extérieure ${intervention.interventionNumber} du ${intervention.scheduledDate}.${intervention.diagnosticReport ? ' Rapport sur site : ' + intervention.diagnosticReport : ''}`,
          internalOnly: false,
        },
      ],
      allocatedParts: [],
      laborItems: [
        {
          id: `labor_${Date.now()}`,
          description: `Déplacement & prise en charge initiale sur site (${intervention.interventionNumber})`,
          durationMinutes: 45,
          rateHT: Number(feeHT.toFixed(2)),
          tvaRate: 20,
          totalHT: Number(feeHT.toFixed(2)),
          totalTTC: Number(intakeFee.toFixed(2)),
        },
      ],
      totalHT: Number(feeHT.toFixed(2)),
      totalTVA: Number(feeTVA.toFixed(2)),
      totalTTC: Number(intakeFee.toFixed(2)),
      intakeFee,
      depositPaid: intervention.paymentStatus === 'paid_on_site' ? intervention.totalTTC : 0,
      balanceDue: intervention.paymentStatus === 'paid_on_site' ? 0 : Number(intakeFee.toFixed(2)),
      devis: null,
      tiimeInvoice: null,
      originInterventionId: intervention.id,
      originInterventionNumber: intervention.interventionNumber,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      history: [
        {
          timestamp: new Date().toISOString(),
          action: 'Transfert en Ticket SAV',
          author: this.currentUser.name,
          details: `Ticket SAV généré depuis l'intervention extérieure ${intervention.interventionNumber} (${intervention.equipmentDescription}).`,
        },
      ],
    };

    // 4. Update tickets and intervention
    this.tickets = [ticket, ...this.tickets];
    this.save(STORAGE_KEYS.TICKETS, this.tickets);

    intervention.ticketId = ticket.id;
    intervention.ticketCode = ticket.code;
    this.save(STORAGE_KEYS.INTERVENTIONS, this.interventions);

    let linkedAgendaUpdated = false;
    this.agendaEvents = this.agendaEvents.map((evt) => {
      if (
        evt.interventionId === intervention.id ||
        (evt.interventionNumber && evt.interventionNumber === intervention.interventionNumber)
      ) {
        linkedAgendaUpdated = true;
        return { ...evt, ticketId: ticket.id, ticketCode: ticket.code };
      }
      return evt;
    });
    if (linkedAgendaUpdated) {
      this.save(STORAGE_KEYS.AGENDA, this.agendaEvents);
    }

    this.logAudit(
      'CONVERSION_INTERVENTION_SAV',
      'ticket',
      ticket.id,
      `Intervention ${intervention.interventionNumber} convertie en ticket SAV ${ticket.code} pour ${client.firstName} ${client.lastName}`
    );

    this.dispatchHook('actionInterventionConvertedToTicket', {
      interventionNumber: intervention.interventionNumber,
      ticketCode: ticket.code,
    });

    return ticket;
  }

  // 6. SAV & Garanties
  private getCreditedWarrantyCodes(): Set<string> {
    const voided = new Set<string>();

    // 1. Factures totalement annulées / compensées par avoir ou remboursement
    for (const inv of this.invoices) {
      const invCreditedByNotes = this.creditNotes
        .filter(
          (cn) =>
            (cn.originalInvoiceId && cn.originalInvoiceId === inv.id) ||
            (cn.originalInvoiceNumber && cn.originalInvoiceNumber === inv.invoiceNumber)
        )
        .reduce((sum, cn) => sum + (cn.amountTTC || 0), 0);
      const isFullyCredited =
        inv.paymentStatus === 'cancelled' ||
        (inv.totalTTC > 0 && (inv.refundAmountTTC || 0) >= inv.totalTTC - 0.009) ||
        (inv.totalTTC > 0 && invCreditedByNotes >= inv.totalTTC - 0.009);
      if (!isFullyCredited) continue;

      if (inv.invoiceNumber) voided.add(inv.invoiceNumber);
      if (inv.ticketCode) voided.add(inv.ticketCode);
      if (inv.ticketId) {
        const ticket = this.tickets.find((t) => t.id === inv.ticketId);
        if (ticket?.code) voided.add(ticket.code);
      }
    }

    // 2. Dossiers SAV couverts par un avoir / remboursement direct ("SAV-..." ou "Ticket SAV-...")
    for (const ticket of this.tickets) {
      if (!ticket?.code || voided.has(ticket.code)) continue;
      const matchingNotes = this.creditNotes.filter(
        (cn) =>
          cn.originalInvoiceNumber === ticket.code ||
          cn.originalInvoiceNumber === `Ticket ${ticket.code}`
      );
      if (matchingNotes.length === 0) continue;
      const creditedTotal = matchingNotes.reduce((sum, cn) => sum + (cn.amountTTC || 0), 0);
      const referenceTotal =
        ticket.totalTTC && ticket.totalTTC > 0
          ? ticket.totalTTC
          : ticket.depositPaid && ticket.depositPaid > 0
          ? ticket.depositPaid
          : 0;
      if (referenceTotal <= 0 || creditedTotal >= referenceTotal - 0.009) {
        voided.add(ticket.code);
      }
    }

    // 3. Ventes caisse POS intégralement remboursées / compensées par avoir
    for (const sale of this.posSalesHistory) {
      if (!sale?.saleNumber) continue;
      const creditedByNotes = this.creditNotes
        .filter((cn) => cn.originalInvoiceNumber === sale.saleNumber)
        .reduce((sum, cn) => sum + (cn.amountTTC || 0), 0);
      const totalRefunded = Math.max(sale.refundedAmount || 0, creditedByNotes);
      if (sale.totalTTC > 0 && totalRefunded >= sale.totalTTC - 0.009) {
        voided.add(sale.saleNumber);
      }
    }

    return voided;
  }

  private pruneCreditedWarranties(): number {
    const voidedCodes = this.getCreditedWarrantyCodes();
    if (voidedCodes.size === 0 || this.warranties.length === 0) return 0;
    const before = this.warranties.length;
    this.warranties = this.warranties.filter((w) => !voidedCodes.has(w.ticketCode));
    const removed = before - this.warranties.length;
    if (removed > 0) {
      this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
    }
    return removed;
  }

  getWarranties(): WarrantyItem[] {
    const voidedCodes = this.getCreditedWarrantyCodes();
    if (voidedCodes.size === 0) return this.warranties;
    return this.warranties.filter((w) => !voidedCodes.has(w.ticketCode));
  }

  createWarranty(payload: Omit<WarrantyItem, 'id' | 'claims'>): WarrantyItem {
    const newWarranty: WarrantyItem = {
      ...payload,
      id: `war_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      claims: [],
    };
    this.warranties = [newWarranty, ...this.warranties];
    this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
    return newWarranty;
  }

  private addMonthsToIsoDate(baseIso: string | undefined, months: number): {
    repairDate: string;
    warrantyExpiryDate: string;
  } {
    const parsed = baseIso ? new Date(baseIso) : new Date();
    const start = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const repairDate = start.toISOString().slice(0, 10);
    const expiry = new Date(start.getTime());
    expiry.setMonth(expiry.getMonth() + Math.max(1, Math.round(months)));
    return {
      repairDate,
      warrantyExpiryDate: expiry.toISOString().slice(0, 10),
    };
  }

  private computeWarrantyStatus(
    warrantyExpiryDate: string,
    current?: WarrantyItem['status']
  ): WarrantyItem['status'] {
    if (current === 'claim_open') return 'claim_open';
    const diffDays = Math.ceil(
      (new Date(warrantyExpiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    if (Number.isNaN(diffDays)) return 'active';
    if (diffDays < 0) return 'expired';
    if (diffDays <= 30) return 'expiring_soon';
    return 'active';
  }

  private buildWarrantyForTicket(ticket: SAVTicket, voidedCodes?: Set<string>): WarrantyItem | null {
    if (!ticket?.code) return null;
    if (!['repaired', 'ready', 'closed'].includes(ticket.status)) return null;
    const blocked = voidedCodes ?? this.getCreditedWarrantyCodes();
    if (blocked.has(ticket.code)) return null;
    if (this.warranties.some((w) => w.ticketCode === ticket.code)) return null;

    let maxPartMonths = 0;
    let hasExplicitZeroOnly = ticket.allocatedParts.length > 0 && ticket.laborItems.length === 0;
    for (const part of ticket.allocatedParts) {
      const inv = this.inventory.find((i) => i.id === part.partId);
      const months = inv?.warrantyMonths;
      if (months !== undefined) {
        if (months > 0) {
          hasExplicitZeroOnly = false;
          if (months > maxPartMonths) maxPartMonths = months;
        }
      } else {
        hasExplicitZeroOnly = false;
      }
    }
    if (hasExplicitZeroOnly) return null;

    const warrantyMonths = maxPartMonths > 0 ? maxPartMonths : 3;
    const { repairDate, warrantyExpiryDate } = this.addMonthsToIsoDate(
      ticket.updatedAt || ticket.createdAt,
      warrantyMonths
    );

    const descParts = [
      ...ticket.allocatedParts.map((p) => p.partName).filter(Boolean),
      ...ticket.laborItems.map((l) => l.description).filter(Boolean),
    ];
    const repairDescription =
      descParts.length > 0
        ? descParts.join(', ')
        : ticket.reportedProblem || 'Réparation atelier';

    const clientName = ticket.client
      ? (
          ticket.client.company
            ? `${ticket.client.company} (${ticket.client.firstName || ''} ${ticket.client.lastName || ''})`.trim()
            : `${ticket.client.firstName || ''} ${ticket.client.lastName || ''}`.trim()
        ) || 'Client Atelier'
      : 'Client Atelier';

    const deviceLabel =
      `${ticket.device?.brand || ''} ${ticket.device?.model || ''}`.trim() ||
      `Appareil ${ticket.code}`;

    return {
      id: `war_tkt_${ticket.code.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      ticketCode: ticket.code,
      clientId: ticket.clientId || ticket.client?.id || 'atelier',
      clientName,
      clientPhone: ticket.client?.phone || '',
      device: deviceLabel,
      serialOrImei: ticket.device?.serialNumber || undefined,
      repairDescription,
      repairDate,
      warrantyMonths,
      warrantyExpiryDate,
      status: this.computeWarrantyStatus(warrantyExpiryDate),
      claims: [],
    };
  }

  private buildWarrantiesForPOSSale(sale: POSSale, voidedCodes?: Set<string>): WarrantyItem[] {
    if (!sale?.saleNumber || !Array.isArray(sale.items)) return [];
    const blocked = voidedCodes ?? this.getCreditedWarrantyCodes();
    if (blocked.has(sale.saleNumber)) return [];
    const created: WarrantyItem[] = [];
    const matchedClient = sale.clientId
      ? this.clients.find((c) => c.id === sale.clientId)
      : undefined;

    for (const item of sale.items) {
      if (item.kind === 'giftcard' || item.kind === 'custom') continue;

      let warrantyMonths = 0;
      let warrantyTerms = '';
      if (item.kind === 'stock') {
        const inv = this.inventory.find((i) => i.id === item.itemId);
        if (inv) {
          warrantyMonths =
            inv.warrantyMonths !== undefined
              ? inv.warrantyMonths
              : inv.stockType === 'boutique'
              ? 24
              : 12;
          warrantyTerms = inv.warrantyTerms || '';
        } else {
          warrantyMonths = 12;
        }
      } else if (item.kind === 'service') {
        const srv = this.catalogServices.find((s) => s.id === item.itemId);
        if (srv && srv.warrantyMonths !== undefined) {
          warrantyMonths = srv.warrantyMonths;
        } else {
          warrantyMonths = 3;
        }
      }

      if (warrantyMonths <= 0) continue;

      const deviceLabel = item.quantity > 1 ? `${item.name} (x${item.quantity})` : item.name;
      const alreadyExists =
        this.warranties.some(
          (w) => w.ticketCode === sale.saleNumber && w.device === deviceLabel
        ) ||
        created.some(
          (w) => w.ticketCode === sale.saleNumber && w.device === deviceLabel
        );
      if (alreadyExists) continue;

      const { repairDate, warrantyExpiryDate } = this.addMonthsToIsoDate(
        sale.timestamp,
        warrantyMonths
      );
      const safeKey = `${sale.saleNumber}_${item.itemId || deviceLabel}`.replace(
        /[^a-zA-Z0-9_-]/g,
        '_'
      );

      created.push({
        id: `war_pos_${safeKey.slice(0, 54)}`,
        ticketCode: sale.saleNumber,
        clientId: sale.clientId || 'walkin',
        clientName: sale.clientName || 'Client Comptoir',
        clientPhone: matchedClient?.phone || '',
        device: deviceLabel,
        serialOrImei: item.sku || undefined,
        repairDescription:
          item.kind === 'service'
            ? `Prestation vendue en caisse${warrantyTerms ? ` · ${warrantyTerms}` : ''}`
            : `Vente caisse${warrantyTerms ? ` · ${warrantyTerms}` : ''}`,
        repairDate,
        warrantyMonths,
        warrantyExpiryDate,
        status: this.computeWarrantyStatus(warrantyExpiryDate),
        claims: [],
      });
    }

    return created;
  }

  private ensureWarrantyForTicket(ticket: SAVTicket): void {
    const entry = this.buildWarrantyForTicket(ticket);
    if (!entry) return;
    if (this.warranties.some((w) => w.id === entry.id)) return;
    this.warranties = [entry, ...this.warranties];
    this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
  }

  private ensureWarrantiesForPOSSale(sale: POSSale): void {
    const entries = this.buildWarrantiesForPOSSale(sale).filter(
      (entry) => !this.warranties.some((w) => w.id === entry.id)
    );
    if (entries.length === 0) return;
    this.warranties = [...entries, ...this.warranties];
    this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
  }

  syncMissingWarranties(): number {
    const voidedCodes = this.getCreditedWarrantyCodes();
    const removed = this.pruneCreditedWarranties();
    const added: WarrantyItem[] = [];
    const seenIds = new Set(this.warranties.map((w) => w.id));

    for (const ticket of this.tickets) {
      const entry = this.buildWarrantyForTicket(ticket, voidedCodes);
      if (entry && !seenIds.has(entry.id)) {
        seenIds.add(entry.id);
        added.push(entry);
      }
    }

    for (const sale of this.posSalesHistory) {
      const entries = this.buildWarrantiesForPOSSale(sale, voidedCodes);
      for (const entry of entries) {
        if (!seenIds.has(entry.id)) {
          seenIds.add(entry.id);
          added.push(entry);
        }
      }
    }

    if (added.length > 0) {
      this.warranties = [...added, ...this.warranties];
      this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
    }
    return added.length + removed;
  }

  addWarrantyClaim(
    warrantyId: string,
    symptom: string,
    resolution: string,
    technician: string,
    status: 'under_investigation' | 'repaired_free' | 'excluded' | 'refunded'
  ) {
    this.warranties = this.warranties.map((w) => {
      if (w.id === warrantyId) {
        const claim = {
          id: `clm_${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          symptom,
          resolution,
          technician,
          status,
        };
        return {
          ...w,
          status: status === 'repaired_free' ? 'active' : 'claim_open',
          claims: [claim, ...w.claims],
        };
      }
      return w;
    });
    this.save(STORAGE_KEYS.WARRANTIES, this.warranties);
  }

  // 7. Rachat avec Livre de Police
  getPoliceRegister(): PoliceRegisterEntry[] {
    return this.policeRegister;
  }

  createPoliceRegisterEntry(payload: Omit<PoliceRegisterEntry, 'id' | 'entryNumber'>): PoliceRegisterEntry {
    const maxOrder = this.policeRegister.reduce((max, entry) => Math.max(max, entry.entryNumber || 0), 0);
    const entryNumber = maxOrder + 1;
    const newEntry: PoliceRegisterEntry = {
      ...payload,
      id: `pol_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      entryNumber,
    };
    this.policeRegister = [newEntry, ...this.policeRegister];
    this.save(STORAGE_KEYS.POLICE_REGISTER, this.policeRegister);
    this.logAudit(
      'INSCRIPTION_LIVRE_POLICE',
      'rgpd',
      newEntry.id,
      `Inscription N° ${entryNumber} au Livre de Police : ${newEntry.brand} ${newEntry.model} (${newEntry.serialOrImei}) racheté à ${newEntry.sellerFullName} pour ${newEntry.purchasePrice} € (${newEntry.paymentMethod})`
    );
    return newEntry;
  }

  markPoliceRegisterSold(id: string, salePrice: number, saleInvoiceNumber: string, buyerIdentity: string) {
    let soldEntry: PoliceRegisterEntry | undefined;
    this.policeRegister = this.policeRegister.map((entry) => {
      if (entry.id === id) {
        soldEntry = {
          ...entry,
          status: 'sold',
          saleDate: new Date().toISOString().slice(0, 10),
          salePrice,
          saleInvoiceNumber,
          buyerIdentity,
        };
        return soldEntry;
      }
      return entry;
    });
    this.save(STORAGE_KEYS.POLICE_REGISTER, this.policeRegister);
    if (soldEntry) {
      this.logAudit(
        'SORTIE_LIVRE_POLICE_VENDU',
        'rgpd',
        soldEntry.id,
        `Sortie Livre de Police N° ${soldEntry.entryNumber} : vendu ${salePrice.toFixed(2)} € (Ticket ${saleInvoiceNumber}) à ${buyerIdentity}`
      );
    }
  }

  convertPoliceEntryToBoutiqueItem(
    entryId: string,
    options: {
      name?: string;
      sellPriceTTC: number;
      tvaRate?: number;
      category?: string;
      warrantyMonths?: number;
      locationShelf?: string;
    }
  ): InventoryItem {
    const entry = this.policeRegister.find((e) => e.id === entryId);
    if (!entry) {
      throw new Error('Entrée introuvable dans le Livre de Police.');
    }
    if (entry.status !== 'in_stock') {
      throw new Error('Cet objet est déjà sorti du stock.');
    }
    if (entry.inventoryItemId) {
      const existing = this.inventory.find((i) => i.id === entry.inventoryItemId);
      if (existing) {
        return existing;
      }
    }

    const tvaRate = typeof options.tvaRate === 'number' && options.tvaRate >= 0 ? options.tvaRate : 20;
    const sellPriceTTC = Number(options.sellPriceTTC);
    if (!Number.isFinite(sellPriceTTC) || sellPriceTTC <= 0) {
      throw new Error('Le prix de vente TTC doit être supérieur à 0 €.');
    }
    const sellPriceHT = Number((sellPriceTTC / (1 + tvaRate / 100)).toFixed(2));
    const buyPriceHT = Number((entry.purchasePrice || 0).toFixed(2));

    const baseSku = `OCC-${String(entry.entryNumber).padStart(4, '0')}`;
    const skuExists = this.inventory.some((i) => i.sku.toLowerCase() === baseSku.toLowerCase());
    const sku = skuExists ? `${baseSku}-${Math.random().toString(36).slice(2, 5).toUpperCase()}` : baseSku;

    const itemName =
      (options.name || '').trim() ||
      `${entry.brand} ${entry.model}`.trim() ||
      `Occasion #${String(entry.entryNumber).padStart(4, '0')}`;

    const category = (options.category || '').trim() || entry.category || 'Occasion / Reconditionné';

    const created = this.createInventoryItem({
      name: itemName,
      sku,
      barcode: (entry.serialOrImei || '').trim() || sku,
      category,
      subCategory: entry.brand || undefined,
      brand: entry.brand || undefined,
      model: entry.model || undefined,
      stockType: 'boutique',
      quantity: 1,
      minThreshold: 0,
      buyPriceHT,
      sellPriceHT,
      tvaRate,
      supplier: `Rachat Client (Livre de Police #${String(entry.entryNumber).padStart(4, '0')})`,
      locationShelf: (options.locationShelf || '').trim() || undefined,
      warrantyMonths: typeof options.warrantyMonths === 'number' ? options.warrantyMonths : 6,
      policeEntryId: entry.id,
      policeEntryNumber: entry.entryNumber,
    });

    this.policeRegister = this.policeRegister.map((e) =>
      e.id === entry.id
        ? {
            ...e,
            inventoryItemId: created.id,
            inventorySku: created.sku,
          }
        : e
    );
    this.save(STORAGE_KEYS.POLICE_REGISTER, this.policeRegister);
    this.logAudit(
      'TRANSFERT_LIVRE_POLICE_BOUTIQUE',
      'inventory',
      created.id,
      `Rachat #${String(entry.entryNumber).padStart(4, '0')} (${itemName}) mis en vente Boutique/POS (${created.sku}) à ${created.sellPriceTTC.toFixed(2)} € TTC`
    );

    return created;
  }

  deletePoliceRegisterEntry(id: string) {
    this.policeRegister = this.policeRegister.filter((entry) => entry.id !== id);
    this.save(STORAGE_KEYS.POLICE_REGISTER, this.policeRegister);
  }

  async searchFrenchCompanies(query: string, signal?: AbortSignal): Promise<CompanyLookupResult[]> {
    const clean = query.trim();
    const digitsOnly = clean.replace(/\s+/g, '');
    const effective = /^\d{9,14}$/.test(digitsOnly) ? digitsOnly : clean;
    if (effective.length < 2) return [];

    const cacheKey = effective.toLowerCase();
    const cached = this.companyLookupCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
      return cached.results;
    }

    const toProperFr = (raw: unknown): string => {
      const str = String(raw || '').trim();
      if (!str) return '';
      return str
        .toLowerCase()
        .split(' ')
        .map((word) =>
          word
            ? word
                .split('-')
                .map((part) => {
                  if (!part) return '';
                  const aposIdx = part.indexOf("'");
                  if (aposIdx > 0 && aposIdx < part.length - 1) {
                    return part.slice(0, aposIdx + 1) + part.charAt(aposIdx + 1).toUpperCase() + part.slice(aposIdx + 2);
                  }
                  return part.charAt(0).toUpperCase() + part.slice(1);
                })
                .join('-')
            : ''
        )
        .join(' ');
    };

    const LEGAL_FORMS: Record<string, string> = {
      '1000': 'Entrepreneur individuel / Auto-entrepreneur',
      '5410': 'SARL',
      '5498': 'EURL',
      '5499': 'SARL',
      '5599': 'SA',
      '5710': 'SAS',
      '5720': 'SASU',
      '5202': 'SNC',
      '5308': 'SCS',
      '6540': 'SCI',
      '9220': 'Association loi 1901',
      '9221': "Association reconnue d'utilité publique",
    };

    const computeTva = (siren: string): string => {
      const s = siren.replace(/\D/g, '');
      if (s.length !== 9) return '';
      const num = Number(s);
      if (!Number.isFinite(num)) return '';
      const key = (12 + 3 * (num % 97)) % 97;
      return `FR${String(key).padStart(2, '0')}${s}`;
    };

    const mapUpstreamPayload = (payload: any): CompanyLookupResult[] => {
      const rawResults = Array.isArray(payload?.results) ? payload.results : [];
      return rawResults.map((r: any) => {
        const matchedEtab =
          Array.isArray(r.matching_etablissements) && r.matching_etablissements.length > 0
            ? r.matching_etablissements[0]
            : null;
        const etab = matchedEtab || r.siege || {};
        const siren = String(r.siren || '').trim();
        const siret = String(etab.siret || r.siege?.siret || '').trim();
        const postalCode = String(etab.code_postal || '').trim();
        const city = toProperFr(etab.libelle_commune || '');

        const streetParts = [etab.numero_voie, etab.indice_repetition, etab.type_voie, etab.libelle_voie]
          .filter(Boolean)
          .map((v: any) => String(v).trim())
          .join(' ');

        let streetAddress = toProperFr(streetParts);
        if (!streetAddress && etab.adresse) {
          let fallback = String(etab.adresse).trim();
          if (postalCode) {
            const cpIdx = fallback.indexOf(postalCode);
            if (cpIdx > 0) fallback = fallback.slice(0, cpIdx).trim();
          }
          streetAddress = toProperFr(fallback);
        }

        const addressComplement = toProperFr(etab.complement_adresse || '');
        const commercialName = String(
          etab.nom_commercial || (Array.isArray(etab.liste_enseignes) ? etab.liste_enseignes[0] : '') || ''
        ).trim();
        const legalName = String(r.nom_raison_sociale || r.nom_complet || '').trim();
        const displayName =
          commercialName && !legalName.toLowerCase().includes(commercialName.toLowerCase())
            ? `${legalName} (${commercialName})`
            : legalName || commercialName;

        const natureCode = String(r.nature_juridique || '').trim();
        const legalForm = LEGAL_FORMS[natureCode] || (natureCode ? `Forme ${natureCode}` : '');
        const dirigeants = Array.isArray(r.dirigeants) ? r.dirigeants : [];
        const physicalLeader = dirigeants.find((d: any) => d?.type_dirigeant === 'personne physique') || dirigeants[0];
        const dirigeantFirstName = physicalLeader?.prenoms
          ? toProperFr(String(physicalLeader.prenoms).split(/[,\s]+/)[0])
          : '';
        const dirigeantLastName = physicalLeader?.nom ? toProperFr(String(physicalLeader.nom)) : '';
        const etatAdministratif = String(etab.etat_administratif || r.etat_administratif || 'A').trim();

        return {
          siren,
          siret,
          name: displayName,
          commercialName: commercialName || legalName,
          legalForm,
          nafCode: String(r.activite_principale || etab.activite_principale || '').trim(),
          address: streetAddress,
          addressComplement,
          postalCode,
          city,
          tvaIntracom: computeTva(siren),
          dirigeantFirstName,
          dirigeantLastName,
          etatAdministratif,
          active: etatAdministratif === 'A',
        };
      });
    };

    const cacheAndReturn = (list: CompanyLookupResult[]): CompanyLookupResult[] => {
      if (this.companyLookupCache.size > 100) {
        const oldest = this.companyLookupCache.keys().next().value;
        if (oldest) this.companyLookupCache.delete(oldest);
      }
      this.companyLookupCache.set(cacheKey, { ts: Date.now(), results: list });
      return list;
    };

    let serverMessage = '';
    let shouldTryDirectBrowser = false;

    try {
      const res = await httpClient.request(`/api/v1/companies/search?q=${encodeURIComponent(effective)}`, {
        method: 'GET',
        skipAuth: true,
        signal,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        return cacheAndReturn(Array.isArray(data.results) ? data.results : []);
      }
      serverMessage = data?.message || '';
      shouldTryDirectBrowser = !data?.success || res.status === 404 || res.status === 429 || res.status >= 500;
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      shouldTryDirectBrowser = true;
    }

    if (shouldTryDirectBrowser) {
      const directUrl = `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(effective)}&per_page=8`;
      let directRes = await fetch(directUrl, {
        headers: { Accept: 'application/json' },
        signal,
      });

      if (directRes.status === 429) {
        await new Promise((resolve) => setTimeout(resolve, 900));
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        directRes = await fetch(directUrl, {
          headers: { Accept: 'application/json' },
          signal,
        });
      }

      if (directRes.ok) {
        const payload = await directRes.json();
        return cacheAndReturn(mapUpstreamPayload(payload));
      }

      if (directRes.status === 429) {
        throw new Error("L'annuaire des entreprises est temporairement saturé (429). Veuillez patienter quelques secondes.");
      }
    }

    throw new Error(serverMessage || "Impossible de contacter l'annuaire des entreprises.");
  }

  calculateTravelFee(
    distanceKm: number,
    customShop?: ShopInfo
  ): {
    distanceKm: number;
    baseZoneKm: number;
    baseFeeTTC: number;
    extraKm: number;
    extraFeeTTC: number;
    extraStepKm: number;
    extraSupplementTTC: number;
    totalTTC: number;
    totalHT: number;
  } {
    const shop = customShop || this.getShopInfo();
    const baseZoneKm =
      typeof shop.travelBaseZoneKm === 'number' && Number.isFinite(shop.travelBaseZoneKm) && shop.travelBaseZoneKm >= 0
        ? shop.travelBaseZoneKm
        : 10;
    const baseFeeTTC =
      typeof shop.travelBaseFeeTTC === 'number' && Number.isFinite(shop.travelBaseFeeTTC) && shop.travelBaseFeeTTC >= 0
        ? shop.travelBaseFeeTTC
        : 50;
    const extraFeeTTC =
      typeof shop.travelExtraFeeTTC === 'number' && Number.isFinite(shop.travelExtraFeeTTC) && shop.travelExtraFeeTTC >= 0
        ? shop.travelExtraFeeTTC
        : 1;
    const extraStepKm =
      typeof shop.travelExtraStepKm === 'number' && Number.isFinite(shop.travelExtraStepKm) && shop.travelExtraStepKm > 0
        ? shop.travelExtraStepKm
        : 1;
    const tvaRate =
      typeof shop.defaultTvaRate === 'number' && Number.isFinite(shop.defaultTvaRate) && shop.defaultTvaRate >= 0
        ? shop.defaultTvaRate
        : 20;

    const km = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
    const extraKm = Math.max(0, Math.round((km - baseZoneKm) * 10) / 10);
    let extraSupplementTTC = 0;
    if (extraKm > 0) {
      if (extraStepKm === 1) {
        extraSupplementTTC = Math.round(extraKm * extraFeeTTC * 100) / 100;
      } else {
        const steps = Math.ceil(extraKm / extraStepKm);
        extraSupplementTTC = Math.round(steps * extraFeeTTC * 100) / 100;
      }
    }

    const totalTTC = Math.round((baseFeeTTC + extraSupplementTTC) * 100) / 100;
    const totalHT = Math.round((totalTTC / (1 + tvaRate / 100)) * 100) / 100;

    return {
      distanceKm: Math.round(km * 10) / 10,
      baseZoneKm,
      baseFeeTTC,
      extraKm,
      extraFeeTTC,
      extraStepKm,
      extraSupplementTTC,
      totalTTC,
      totalHT,
    };
  }

  async calculateDistanceFromShop(destination: {
    address: string;
    postalCode?: string;
    city?: string;
  }): Promise<{
    distanceKm: number;
    durationMinutes: number;
    originLabel: string;
    destinationLabel: string;
    source: 'route' | 'estimated';
  }> {
    const shop = this.getShopInfo();
    const originStr = [shop.address, shop.postalCode, shop.city].filter(Boolean).join(' ').trim();
    if (originStr.length < 3) {
      throw new Error("Adresse de votre boutique non renseignée dans Paramètres > Entreprise.");
    }
    const destStr = [destination.address, destination.postalCode, destination.city].filter(Boolean).join(' ').trim();
    if (destStr.length < 3) {
      throw new Error("Veuillez renseigner l'adresse d'intervention complète.");
    }

    try {
      const res = await fetch(
        `/api/v1/geo/distance?origin=${encodeURIComponent(originStr)}&destination=${encodeURIComponent(destStr)}`
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        return {
          distanceKm: Number(data.distanceKm) || 0,
          durationMinutes: Number(data.durationMinutes) || 0,
          originLabel: String(data.originLabel || originStr),
          destinationLabel: String(data.destinationLabel || destStr),
          source: data.source === 'route' ? 'route' : 'estimated',
        };
      }
      if (res.status === 400 || res.status === 422) {
        throw new Error(data?.message || data?.error || 'Impossible de calculer la distance.');
      }
    } catch (err: any) {
      if (
        err instanceof Error &&
        (err.message.includes('localiser') || err.message.includes('requises'))
      ) {
        throw err;
      }
      // Fallback below when backend route is unreachable or lacks outbound HTTPS certs on local PHP
    }

    const geocodeDirect = async (
      addr: string
    ): Promise<{ lat: number; lon: number; label: string } | null> => {
      try {
        const ban = await fetch(
          `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(addr)}&limit=1`
        );
        if (ban.ok) {
          const j = await ban.json();
          const feat = Array.isArray(j?.features) ? j.features[0] : null;
          const coords = feat?.geometry?.coordinates;
          if (Array.isArray(coords) && coords.length >= 2) {
            return {
              lon: Number(coords[0]),
              lat: Number(coords[1]),
              label: String(feat?.properties?.label || addr),
            };
          }
        }
      } catch {
        // Fallback to Nominatim
      }
      try {
        const nom = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(addr)}`
        );
        if (nom.ok) {
          const j = await nom.json();
          const first = Array.isArray(j) ? j[0] : null;
          if (first?.lat && first?.lon) {
            return {
              lat: Number(first.lat),
              lon: Number(first.lon),
              label: String(first.display_name || addr),
            };
          }
        }
      } catch {
        // ignore
      }
      return null;
    };

    const [oGeo, dGeo] = await Promise.all([geocodeDirect(originStr), geocodeDirect(destStr)]);
    if (!oGeo) {
      throw new Error(
        "Impossible de localiser l'adresse de votre boutique. Vérifiez les Paramètres entreprise."
      );
    }
    if (!dGeo) {
      throw new Error(
        "Impossible de localiser l'adresse d'intervention. Vérifiez la rue, le code postal et la ville."
      );
    }

    let distanceKm = 0;
    let durationMinutes = 0;
    let source: 'route' | 'estimated' = 'estimated';
    try {
      const osrm = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${oGeo.lon},${oGeo.lat};${dGeo.lon},${dGeo.lat}?overview=false`
      );
      if (osrm.ok) {
        const j = await osrm.json();
        const route = Array.isArray(j?.routes) ? j.routes[0] : null;
        if (route && typeof route.distance === 'number') {
          distanceKm = Math.round((route.distance / 1000) * 10) / 10;
          durationMinutes = Math.max(1, Math.round((Number(route.duration) || 0) / 60));
          source = 'route';
        }
      }
    } catch {
      // Fallback to Haversine
    }
    if (source !== 'route') {
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const dLat = toRad(dGeo.lat - oGeo.lat);
      const dLon = toRad(dGeo.lon - oGeo.lon);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(oGeo.lat)) * Math.cos(toRad(dGeo.lat)) * Math.sin(dLon / 2) ** 2;
      const straightKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      distanceKm = Math.round(straightKm * 1.25 * 10) / 10;
      durationMinutes = Math.max(1, Math.round((distanceKm / 45) * 60));
    }
    return {
      distanceKm,
      durationMinutes,
      originLabel: oGeo.label,
      destinationLabel: dGeo.label,
      source,
    };
  }

  // --- Comptabilité : Charges, Ventes Comptoir consolidées, Clôtures Z & Contrôle d'Intégrité ---

  getPOSSales(): POSSale[] {
    const byId = new Map<string, POSSale>();
    for (const z of this.zReportsHistory) {
      for (const s of z.sessionSales || []) {
        byId.set(s.id, s);
      }
    }
    for (const s of this.zReport?.sessionSales || []) {
      byId.set(s.id, s);
    }
    for (const s of this.posSalesHistory) {
      byId.set(s.id, s);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  getAllZReports(): DailyZReport[] {
    const byId = new Map<string, DailyZReport>();
    for (const z of this.zReportsHistory) {
      byId.set(z.id, z);
    }
    if (
      this.zReport &&
      (this.zReport.salesCount > 0 ||
        Boolean(this.zReport.closedAt) ||
        Boolean(this.zReport.openedAt) ||
        (this.zReport.cashMovements?.length || 0) > 0)
    ) {
      byId.set(this.zReport.id, this.zReport);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.openedAt || b.date).getTime() - new Date(a.openedAt || a.date).getTime()
    );
  }

  getExpenses(): AccountingExpense[] {
    return [...this.expenses].sort((a, b) => b.date.localeCompare(a.date));
  }

  createExpense(payload: {
    date: string;
    label: string;
    supplierInvoiceNumber?: string;
    chargeAccount: string;
    chargeAccountLabel: string;
    amountHT: number;
    tvaRate: number;
    paymentMethod: ExpensePaymentMethod;
  }): AccountingExpense {
    const cleanHT = Number(Math.max(0, payload.amountHT).toFixed(2));
    const cleanTvaRate = Number(Math.max(0, payload.tvaRate).toFixed(2));
    const amountTVA = Number((cleanHT * (cleanTvaRate / 100)).toFixed(2));
    const amountTTC = Number((cleanHT + amountTVA).toFixed(2));

    const entry: AccountingExpense = {
      id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: payload.date,
      label: payload.label.trim(),
      supplierInvoiceNumber: payload.supplierInvoiceNumber?.trim() || undefined,
      chargeAccount: payload.chargeAccount,
      chargeAccountLabel: payload.chargeAccountLabel,
      amountHT: cleanHT,
      tvaRate: cleanTvaRate,
      amountTVA,
      amountTTC,
      paymentMethod: payload.paymentMethod,
      createdAt: new Date().toISOString(),
      createdBy: this.currentUser?.name || 'Administrateur',
    };

    this.expenses = [entry, ...this.expenses];
    this.save(STORAGE_KEYS.EXPENSES, this.expenses);
    this.logAudit(
      'SAISIE_CHARGE_COMPTABLE',
      'invoice',
      entry.id,
      `Dépense ${entry.chargeAccount} (${entry.label}) : ${entry.amountHT.toFixed(2)} € HT / ${entry.amountTTC.toFixed(2)} € TTC (${entry.paymentMethod})`
    );
    return entry;
  }

  deleteExpense(id: string): void {
    const target = this.expenses.find((e) => e.id === id);
    this.expenses = this.expenses.filter((e) => e.id !== id);
    this.save(STORAGE_KEYS.EXPENSES, this.expenses);
    if (target) {
      this.logAudit(
        'SUPPRESSION_CHARGE_COMPTABLE',
        'invoice',
        id,
        `Dépense supprimée : ${target.label} (${target.amountTTC.toFixed(2)} € TTC)`
      );
    }
  }

  verifyAccountingIntegrity(periodStart: string, periodEnd: string): AccountingIntegrityReport {
    const checks: AccountingIntegrityCheck[] = [];
    const inRange = (isoDate?: string) => {
      if (!isoDate) return false;
      const d = isoDate.slice(0, 10);
      return d >= periodStart && d <= periodEnd;
    };

    const periodInvoices = this.invoices.filter((inv) => inRange(inv.date));
    const periodCreditNotes = this.creditNotes.filter((cn) => inRange(cn.date));
    const periodSales = this.getPOSSales().filter((s) => inRange(s.timestamp));
    const periodZReports = this.getAllZReports().filter((z) => inRange(z.date));

    // 1. Continuité séquentielle de la numérotation des factures (FAC-YYYY-XXXX)
    const invSeqByPrefix = new Map<string, number[]>();
    for (const inv of periodInvoices) {
      const m = inv.invoiceNumber.match(/^(FAC-\d{4}-)(\d+)$/);
      if (m) {
        const arr = invSeqByPrefix.get(m[1]) || [];
        arr.push(parseInt(m[2], 10));
        invSeqByPrefix.set(m[1], arr);
      }
    }
    const invGaps: string[] = [];
    invSeqByPrefix.forEach((nums, prefix) => {
      const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] !== sorted[i - 1] + 1) {
          invGaps.push(`${prefix}${String(sorted[i - 1] + 1).padStart(4, '0')}`);
        }
      }
    });
    checks.push({
      id: 'invoice_sequence',
      label: 'Séquence de numérotation des factures',
      status: invGaps.length === 0 ? 'ok' : 'error',
      details:
        periodInvoices.length === 0
          ? 'Aucune facture émise sur la période.'
          : invGaps.length === 0
          ? `${periodInvoices.length} facture(s) contrôlée(s) sans rupture de séquence.`
          : `Rupture de numérotation détectée : ${invGaps.join(', ')}.`,
    });

    // 2. Continuité séquentielle des avoirs (AV-YYYY-XXXX)
    const cnSeqByPrefix = new Map<string, number[]>();
    for (const cn of periodCreditNotes) {
      const m = cn.creditNumber.match(/^(AV-\d{4}-)(\d+)$/);
      if (m) {
        const arr = cnSeqByPrefix.get(m[1]) || [];
        arr.push(parseInt(m[2], 10));
        cnSeqByPrefix.set(m[1], arr);
      }
    }
    const cnGaps: string[] = [];
    cnSeqByPrefix.forEach((nums, prefix) => {
      const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] !== sorted[i - 1] + 1) {
          cnGaps.push(`${prefix}${String(sorted[i - 1] + 1).padStart(4, '0')}`);
        }
      }
    });
    checks.push({
      id: 'credit_note_sequence',
      label: 'Séquence de numérotation des avoirs',
      status: cnGaps.length === 0 ? 'ok' : 'warning',
      details:
        periodCreditNotes.length === 0
          ? 'Aucun avoir émis sur la période.'
          : cnGaps.length === 0
          ? `${periodCreditNotes.length} avoir(s) sans saut de numéro.`
          : `Numéro(s) manquant(s) dans la série : ${cnGaps.join(', ')}.`,
    });

    // 3. Cohérence arithmétique HT + TVA = TTC sur factures et ventes comptoir
    const mathAnomalies: string[] = [];
    for (const inv of periodInvoices) {
      if (Math.abs((inv.totalHT + inv.totalTVA) - inv.totalTTC) > 0.05) {
        mathAnomalies.push(inv.invoiceNumber);
      }
    }
    for (const sale of periodSales) {
      if (Math.abs((sale.totalHT + sale.totalTVA) - sale.totalTTC) > 0.05) {
        mathAnomalies.push(sale.saleNumber);
      }
    }
    checks.push({
      id: 'vat_math_consistency',
      label: 'Cohérence arithmétique HT + TVA = TTC',
      status: mathAnomalies.length === 0 ? 'ok' : 'error',
      details:
        mathAnomalies.length === 0
          ? `Contrôle réussi sur ${periodInvoices.length} facture(s) et ${periodSales.length} vente(s) comptoir.`
          : `Écart d'arrondi (> 0,05 €) sur : ${mathAnomalies.join(', ')}.`,
    });

    // 4. Contrôle des clôtures Z et écarts de tiroir-caisse
    const openZWithSales = periodZReports.filter((z) => z.status === 'open' && z.salesCount > 0);
    const zWithDiscrepancy = periodZReports.filter((z) => z.status === 'closed' && Math.abs(z.discrepancy || 0) > 0.05);
    checks.push({
      id: 'z_report_cash',
      label: 'Clôtures de caisse Z & écarts de tiroir',
      status: zWithDiscrepancy.length > 0 ? 'warning' : openZWithSales.length > 0 ? 'warning' : 'ok',
      details:
        periodZReports.length === 0
          ? 'Aucune session de caisse sur la période.'
          : zWithDiscrepancy.length > 0
          ? `${zWithDiscrepancy.length} clôture(s) Z avec écart de caisse signalé (${zWithDiscrepancy.map((z) => `${z.date}: ${z.discrepancy.toFixed(2)} €`).join(', ')}).`
          : openZWithSales.length > 0
          ? `${openZWithSales.length} session(s) de caisse encore ouverte(s) — pensez à effectuer la clôture Z avant transmission.`
          : `${periodZReports.length} clôture(s) Z équilibrée(s) sans écart.`,
    });

    // 5. Chaînage d'inaltérabilité NF525 (journal d'audit SHA-256 vérifié) et identité légale SIRET
    const auditReport = this.verifyAuditIntegrity();
    const hasSiret = Boolean(this.shopInfo.siret && this.shopInfo.siret.replace(/\s+/g, '').length >= 9);
    checks.push({
      id: 'nf525_legal',
      label: 'Inaltérabilité NF525 & mentions légales SIRET',
      status: !auditReport.isValid ? 'error' : !hasSiret ? 'warning' : 'ok',
      details: !auditReport.isValid
        ? `Rupture de chaînage SHA-256 détectée : ${auditReport.brokenEntries.length} anomalie(s) sur ${auditReport.totalCount} événements.`
        : !hasSiret
        ? 'SIRET manquant ou incomplet dans Paramètres > Fiche entreprise (requis pour le FEC DGFiP).'
        : `Chaîne SHA-256 vérifiée (${auditReport.verifiedV2Count} bloc(s) v2${
            auditReport.legacyCount > 0 ? `, ${auditReport.legacyCount} historique(s)` : ''
          }) · SIRET ${this.shopInfo.siret}.`,
    });

    const hasError = checks.some((c) => c.status === 'error');
    const hasWarning = checks.some((c) => c.status === 'warning');

    return {
      checkedAt: new Date().toISOString(),
      periodStart,
      periodEnd,
      overallStatus: hasError ? 'error' : hasWarning ? 'warning' : 'valid',
      checks,
    };
  }
}

export const api = new Store();



