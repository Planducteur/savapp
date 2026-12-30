/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type UserRole = 'technician' | 'receptionist' | 'admin';

export interface User {
  id: string;
  firstName?: string;
  lastName?: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  has2FA: boolean;
  hasPasskey: boolean;
  password?: string;
  phone?: string;
  avatarUrl?: string;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
}

export type PaymentMethodFamily = 'card' | 'cash' | 'cheque' | 'transfer' | 'finance' | 'other';

export interface ShopPaymentMethod {
  id: string;
  label: string;
  family: PaymentMethodFamily;
  enabled: boolean;
  isDefault?: boolean;
  badge?: string;
  details?: string;
}

export interface ShopInfo {
  name: string;
  legalForm?: string;
  email: string;
  phone: string;
  address: string;
  postalCode: string;
  city: string;
  siret: string;
  tvaIntracom?: string;
  rcsCity?: string;
  defaultTvaRate: number;
  intakeFeeDefault: number;
  website?: string;
  logoUrl?: string;
  openingHours?: string;
  paymentMethods?: ShopPaymentMethod[];
  travelBaseZoneKm?: number;
  travelBaseFeeTTC?: number;
  travelExtraFeeTTC?: number;
  travelExtraStepKm?: number;
  loyaltyExpiryEnabled?: boolean;
  loyaltyExpiryMonths?: number;
  loyaltyReminderDays?: number;
  stockReplenishmentLookbackDays?: number;
  stockDefaultLeadTimeDays?: number;
  stockTargetCoverageDays?: number;
  language?: 'fr' | 'en' | 'de' | 'es' | 'it';
  theme?: 'light' | 'dark' | 'system';
}

export interface Client {
  id: string;
  clientType?: 'particulier' | 'professionnel';
  civility: 'M.' | 'Mme';
  firstName: string;
  lastName: string;
  company?: string;
  email: string;
  phone: string;
  secondaryPhone?: string;
  address: string;
  addressComplement?: string;
  postalCode: string;
  city: string;
  siret?: string;
  tvaIntracom?: string;
  isPublicEntity?: boolean;
  chorusServiceCode?: string; // Code service Chorus Pro (BT-10 / BuyerReference)
  chorusEngagementNumber?: string; // N° d'engagement juridique (BT-13)
  chorusContractNumber?: string; // N° de marché (BT-12)
  loyaltyPoints: number;
  loyaltyPointsAdjustment?: number;
  loyaltyHistory?: Array<{
    id: string;
    date: string;
    delta: number;
    reason: string;
    author: string;
  }>;
  loyaltyLastReminderAt?: string;
  internalNotes?: string;
  rgpdConsentDate: string;
  anonymized: boolean;
  archived?: boolean;
  createdAt: string;
}

export type DeviceCategory = string;
export type DeviceBrand = string;

export interface DeviceBrandNode {
  name: string;
  models: string[];
}

export interface DeviceCategoryNode {
  name: string;
  brands: DeviceBrandNode[];
}

export interface DeviceInfo {
  category: DeviceCategory;
  brand: DeviceBrand;
  model: string;
  serialNumber?: string;
  passcode?: string;
  unlockType?: 'pin' | 'pattern' | 'password' | 'none';
  unlockPatternSequence?: number[]; // e.g. [0, 1, 4, 7, 8] for 3x3 pattern
  unlockPatternSvg?: string;
  aestheticCondition: string;
  accessoriesLeft: string[];
}

export type TicketStatus =
  | 'received'       // Reçu
  | 'diagnosing'     // En diagnostic
  | 'to_order'       // À commander
  | 'waiting_parts'  // Attente pièces
  | 'repaired'       // Réparé
  | 'ready'          // Prêt pour retrait
  | 'closed';        // Clôturé / Livré

export interface DiagnosticNote {
  id: string;
  timestamp: string;
  author: string;
  note: string;
  internalOnly: boolean;
}

export interface AllocatedPart {
  partId: string;
  partName: string;
  sku: string;
  quantity: number;
  unitPriceHT: number;
  unitCostHT?: number; // Coût d'achat HT capturé lors du prélèvement stock
  tvaRate: number; // 20, 10, 5.5
  totalHT: number;
  totalTTC: number;
}

export interface LaborItem {
  id: string;
  description: string;
  durationMinutes: number;
  rateHT: number;
  tvaRate: number;
  totalHT: number;
  totalTTC: number;
}

export interface TicketDevis {
  id: string;
  devisNumber: string;
  issuedAt: string;
  signedAt?: string;
  clientSignatureSvg?: string;
  status: 'draft' | 'pending_signature' | 'approved' | 'rejected';
  validUntil: string;
  plannedParts?: AllocatedPart[];
  plannedLaborHT?: number;
  plannedTotalHT?: number;
  plannedTotalTTC?: number;
}

export interface TicketPartsVarianceRow {
  partId: string;
  sku: string;
  partName: string;
  plannedQty: number;
  actualQty: number;
  deltaQty: number;
  plannedHT: number;
  actualHT: number;
  unitCostHT: number;
  status: 'match' | 'added' | 'removed' | 'changed';
}

export interface TicketPartsVarianceSummary {
  hasDevisSnapshot: boolean;
  devisNumber?: string;
  rows: TicketPartsVarianceRow[];
  plannedPartsTotalHT: number;
  actualPartsTotalHT: number;
  partsDeltaHT: number;
  plannedPartsTotalTTC: number;
  actualPartsTotalTTC: number;
  partsDeltaTTC: number;
  grossRevenueHT: number;
  grossRevenueTTC: number;
  creditNotesTotalTTC: number;
  refundedTotalTTC: number;
  returnedTotalTTC: number;
  returnedTotalHT: number;
  isFullReturn: boolean;
  linkedCreditNotes: CreditNote[];
  linkedInvoice?: Invoice;
  netRevenueHT: number;
  netRevenueTTC: number;
  partsCostHT: number;
  grossMarginHT: number;
  netMarginHT: number;
  marginPercent: number;
}

export interface TiimeInvoice {
  id: string;
  invoiceNumber: string; // e.g. "TIIME-FAC-2026-1042"
  syncedAt: string;
  syncStatus: 'synced' | 'pending' | 'failed';
  tiimeApiId: string;
  paymentMethod: 'card' | 'cash' | 'transfer';
  pdfUrl?: string;
  tvaBreakdown: Array<{
    rate: number;
    baseHT: number;
    amountTVA: number;
  }>;
}

export type AccountingSyncPlatform = 'tiime' | 'indy' | 'pennylane' | 'custom';

export type OperationCategory = 'services' | 'goods' | 'mixed';

export interface ExternalPlatformSyncRecord {
  platform: AccountingSyncPlatform;
  platformLabel: string;
  status: 'synced' | 'pending' | 'failed';
  externalId: string;
  syncedAt: string;
  apiEndpoint?: string;
}

export interface TicketAppliedAdjustment {
  id: string;
  type: 'avoir' | 'bon_achat' | 'code_reduction';
  code: string;
  label: string;
  referenceId?: string;
  discountMode: 'amount' | 'percent';
  discountValue: number;
  amountTTC: number;
  appliedAt: string;
  appliedBy: string;
}

export interface SAVTicket {
  id: string;
  code: string; // SAV-YYYYMMDD-SEQ
  clientId: string;
  client: Client;
  device: DeviceInfo;
  reportedProblem: string;
  symptoms: string[];
  urgency: 'standard' | 'express' | 'urgent';
  status: TicketStatus;
  assignedTechnicianId: string;
  assignedTechnicianName: string;
  diagnosticNotes: DiagnosticNote[];
  allocatedParts: AllocatedPart[];
  laborItems: LaborItem[];
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  intakeFee: number; // Frais de prise en charge et diagnostic (20.00 € par défaut)
  qualireparBonus?: number;
  depositPaid: number;
  balanceDue: number;
  appliedAdjustments?: TicketAppliedAdjustment[];
  devis: TicketDevis | null;
  invoiceId?: string;
  invoiceNumber?: string;
  tiimeInvoice: TiimeInvoice | null;
  originInterventionId?: string;
  originInterventionNumber?: string;
  createdAt: string;
  updatedAt: string;
  printCount?: number;
  lastPrintedAt?: string;
  history: Array<{
    timestamp: string;
    action: string;
    author: string;
    details?: string;
  }>;
}

export type StockType = 'atelier' | 'boutique';

export interface StockCategoryDef {
  name: string;
  subCategories: string[];
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  itemSku: string;
  stockType: StockType;
  reason: string;
  quantityChange: number;
  quantityAfter: number;
  date: string;
  author: string;
  referenceId?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  subCategory?: string; // Marque / Sous-catégorie 1 (ex: Apple, Samsung, Nintendo)
  brand?: string; // Alias marque
  model?: string; // Modèle / Sous-catégorie 2 (ex: iPhone 12, Samsung A26, Switch Lite)
  stockType: StockType; // 'atelier' (Workshop repair part) | 'boutique' (Shop retail product)
  quantity: number;
  minThreshold: number;
  maxThreshold?: number;
  leadTimeDays?: number;
  buyPriceHT: number;
  sellPriceHT: number;
  tvaRate: number; // 20, 10, 5.5
  sellPriceTTC: number;
  supplier: string;
  compatibility?: string[];
  locationShelf?: string;
  warrantyMonths?: number; // Durée de garantie (mois)
  warrantyTerms?: string; // Conditions / mentions de garantie
  posUnavailable?: boolean; // Masqué / indisponible temporairement en caisse POS
  posSortOrder?: number; // Ordre personnalisé en caisse POS (glisser-déposer)
  policeEntryId?: string; // Lien vers l'entrée du Livre de Police (rachat d'occasion)
  policeEntryNumber?: number; // N° d'ordre du Livre de Police
}

export interface StockReplenishmentSuggestion {
  item: InventoryItem;
  lookbackDays: number;
  usedInRepairs: number;
  soldInPos: number;
  totalConsumed: number;
  dailyVelocity: number;
  leadTimeDays: number;
  safetyStock: number;
  suggestedMin: number;
  suggestedMax: number;
  effectiveMax: number;
  recommendedOrderQty: number;
  estimatedCostHT: number;
  daysOfCover: number | null;
  status: 'critical' | 'reorder' | 'adjust_thresholds' | 'ok';
  thresholdChanged: boolean;
}

export interface CatalogServiceItem {
  id: string;
  name: string;
  category: string; // e.g. "Batterie", "Écran", "Audio", "Connecteurs", "Désoxydation", etc.
  brand: string; // e.g. "Apple"
  model: string; // e.g. "iPhone 12"
  deviceFamily: string; // e.g. "Téléphone"
  isUniversal?: boolean;
  isPublic?: boolean;
  priceTTC: number;
  priceDisplay?: string; // e.g. "109-159 €"
  costHT: number;
  priceHT: number;
  marginPercent?: number; // e.g. 78.5
  subBadges?: string[]; // e.g. ["2 qualités", "+1 annexe"]
  warrantyMonths?: number;
  description?: string;
  stockItemId?: string;
  posUnavailable?: boolean; // Indisponible temporairement en caisse POS
  posSortOrder?: number; // Ordre personnalisé en caisse POS (glisser-déposer)
}

export type POSLineKind = 'stock' | 'service' | 'custom' | 'giftcard';

export interface POSCartLineItem {
  id: string;
  name: string;
  sku: string;
  sellPriceHT: number;
  sellPriceTTC: number;
  tvaRate: number;
  quantity: number;
  kind: POSLineKind;
  maxStock?: number;
  voucherRecipient?: string;
}

export interface POSCartItem {
  item: InventoryItem;
  quantity: number;
  unitPriceHT: number;
  unitPriceTTC: number;
  tvaRate: number;
  totalTTC: number;
}

export interface POSSale {
  id: string;
  saleNumber: string; // VTE-20261022-001
  timestamp: string;
  cashierName: string;
  clientId?: string;
  clientName?: string;
  items: Array<{
    itemId: string;
    name: string;
    sku: string;
    quantity: number;
    unitPriceHT: number;
    unitPriceTTC: number;
    tvaRate: number;
    totalTTC: number;
    kind?: POSLineKind;
    generatedVoucherCode?: string;
  }>;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  discountPercent?: number;
  discountAmount?: number;
  creditNoteCode?: string;
  creditNoteDiscount?: number;
  voucherCode?: string;
  voucherDiscount?: number;
  paymentMethod: PaymentMethodFamily | 'voucher' | 'avoir';
  paymentMethodId?: string;
  paymentMethodLabel?: string;
  amountReceived?: number;
  changeGiven?: number;
  refundedAmount?: number;
  printCount?: number;
  lastPrintedAt?: string;
}

export interface CashDrawerMovement {
  id: string;
  timestamp: string;
  type: 'in' | 'out' | 'bank_deposit' | 'refund';
  amount: number;
  reason: string;
  authorName: string;
}

export interface POSHeldCart {
  id: string;
  createdAt: string;
  cashierName: string;
  clientId?: string;
  clientName?: string;
  note?: string;
  items: POSCartLineItem[];
}

export interface ZReportPeriodTotals {
  salesCount: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
}

export interface ZReportCumulativeTotals {
  day: ZReportPeriodTotals;
  month: ZReportPeriodTotals;
  year: ZReportPeriodTotals;
  perpetual: ZReportPeriodTotals;
}

export interface DailyZReport {
  id: string;
  date: string;
  openedAt: string;
  closedAt: string;
  cashierName: string;
  salesCount: number;
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  breakdownByPayment: {
    card: number;
    cash: number;
    transfer: number;
    cheque?: number;
    finance?: number;
    other?: number;
    voucher?: number;
    avoir?: number;
    byLabel?: Record<string, number>;
  };
  tvaBreakdown: Array<{
    rate: number;
    baseHT: number;
    amountTVA: number;
  }>;
  cashOpeningDrawer: number;
  cashClosingExpected: number;
  cashClosingActual: number;
  discrepancy: number;
  status: 'open' | 'closed';
  previousClosingFloat?: number;
  carryoverFloatNextSession?: number;
  cashMovements?: CashDrawerMovement[];
  cashInTotal?: number;
  cashOutTotal?: number;
  bankDepositsTotal?: number;
  refundsTotal?: number;
  sessionSales?: POSSale[];
  cumulativeTotals?: ZReportCumulativeTotals;
}

export interface HookActionDefinition {
  type: 'audit' | 'webhook' | 'notification';
  message?: string;
  webhookUrl?: string;
}

export interface HookExecutionLog {
  id: string;
  timestamp: string;
  hookName: string;
  moduleId: string;
  moduleName: string;
  status: 'executed' | 'skipped' | 'error';
  details: string;
}

export interface ModuleDashboardField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'boolean' | 'number';
  placeholder?: string;
  mono?: boolean;
}

export interface ModuleDashboardSchema {
  hook: string;
  title?: string;
  subtitle?: string;
  fields: ModuleDashboardField[];
  capabilities?: {
    invoiceSync?: boolean;
    facturXXml?: boolean;
  };
}

export interface ModuleFileEntry {
  path: string;
  size: number;
  language: string;
  content: string;
  isBinary?: boolean;
}

export interface SAVModule {
  id: string;
  technicalName?: string;
  name: string;
  version: string;
  description: string;
  author: string;
  enabled: boolean;
  category: 'accounting' | 'hardware' | 'notification' | 'security' | 'compliance' | 'custom';
  hooks: string[];
  config: Record<string, any>;
  source?: 'core' | 'zip';
  isCore?: boolean;
  installedAt?: string;
  installPath?: string;
  hookActions?: Record<string, HookActionDefinition>;
  dashboardView?: ModuleDashboardSchema;
}

export interface ModuleZipInspection {
  technicalName: string;
  name: string;
  version: string;
  author: string;
  description: string;
  category: SAVModule['category'];
  hooks: string[];
  filesCount: number;
  files: string[];
}

export interface ProjectZipInspection {
  name: string;
  version: string;
  architecture: string;
  totalFiles: number;
  totalBytes: number;
  hasPackageJson: boolean;
  hasServerTs: boolean;
  hasSrcDir: boolean;
  hasCompiledDist?: boolean;
  hasInstallManifest: boolean;
  hasDataSnapshot: boolean;
  hasPhpApi?: boolean;
  hasPhpInstaller?: boolean;
  modulesFound: Array<{
    technicalName: string;
    name: string;
    version: string;
    category: string;
  }>;
  sampleFiles: string[];
}

export interface SystemArchitectureInfo {
  architecture: string;
  directories: {
    install: {
      path: string;
      exists: boolean;
      phpInstaller: boolean;
      htmlLauncher: boolean;
      schemaSql: boolean;
      locked: boolean;
    };
    unpackModules: {
      path: string;
      exists: boolean;
      writable: boolean;
    };
    unpackProject: {
      path: string;
      exists: boolean;
      writable: boolean;
    };
    cache?: {
      path: string;
      exists: boolean;
      writable: boolean;
    };
    logs?: {
      path: string;
      exists: boolean;
      writable: boolean;
    };
    modules: {
      path: string;
      exists: boolean;
      writable: boolean;
      count: number;
    };
    api: {
      path: string;
      exists: boolean;
      publicBridge: boolean;
      sharedPhpCore?: boolean;
    };
    config: {
      path: string;
      exists: boolean;
      writable: boolean;
      settingsFile: boolean;
      htaccessProtected?: boolean;
    };
    rootPhpEntry: {
      path: string;
      exists: boolean;
    };
  };
}

export interface CacheStats {
  enabled: boolean;
  env: 'prod' | 'dev';
  cacheDir: string;
  defaultTtlSec: number;
  memoryEntries: number;
  diskFiles: number;
  totalBytes: number;
  hits: number;
  misses: number;
  hitRate: number;
  lastClearedAt: string | null;
  namespaces: Record<string, { files: number; bytes: number }>;
}

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';
  channel: 'app' | 'security' | 'sql';
  action: string;
  actorId?: string;
  actorRole?: string;
  ip?: string;
  path?: string;
  status: 'ok' | 'blocked' | 'failed';
  details: string;
}

export interface IntegrityFileItem {
  path: string;
  scope: 'core' | 'php' | 'module';
  status: 'ok' | 'modified' | 'missing' | 'new';
  expectedHash?: string;
  actualHash?: string;
  sizeBytes?: number;
}

export interface IntegrityReport {
  checkedAt: string;
  baselineExists: boolean;
  baselineUpdatedAt: string | null;
  status: 'healthy' | 'warning' | 'compromised';
  summary: {
    totalChecked: number;
    ok: number;
    modified: number;
    missing: number;
    newFiles: number;
  };
  files: IntegrityFileItem[];
}

export type SecretRotationTarget = 'jwt' | 'session' | 'webhook' | 'db_kek';

export interface KeyringSecretStatus {
  currentKid: string;
  activeCount: number;
}

export interface SecurityPosture {
  csrfEnabled: boolean;
  csrfRejectedCount?: number;
  rateLimiterActive: boolean;
  trackedRateBuckets: number;
  blockedAttemptsSession?: number;
  securityHeadersEnabled: boolean;
  forceHttps?: boolean;
  strictFrameSelf?: boolean;
  compressionEnabled: boolean;
  compressedResponsesCount?: number;
  sessionSecretEphemeral: boolean;
  sessionSecretSource?: 'env' | 'keyfile' | 'ephemeral';
  rbacRoles: string[];
  rlsEnabled?: boolean;
  rbacRejectedCount?: number;
  htaccessExists: boolean;
  configProtected: boolean;
  varProtected: boolean;
  installLocked: boolean;
  installLockInfo?: { lockedAt?: string; dbHost?: string; dbName?: string; lockedBy?: string } | null;
  keyring?: {
    version: number;
    updatedAt: string;
    lastRotatedAt?: string | null;
    rotationCount: number;
    jwt: KeyringSecretStatus;
    session: KeyringSecretStatus;
    webhook: KeyringSecretStatus;
    dbKek: KeyringSecretStatus;
  };
  sessionPolicy?: {
    accessTtlMinutes: number;
    refreshTtlDays: number;
    maxFailedAttemptsBeforeLock: number;
    lockoutMinutes: number;
    cookieFlags: string;
  };
  dbMetrics?: {
    activeSessions: number;
    activeApiKeys: number;
    lockedAccounts: number;
    usersWith2FA: number;
    totalUsers: number;
  } | null;
  headersActive?: string[];
  cryptoArchitecture?: {
    passwords: string;
    sessions: string;
    dbEncryption: string;
    webhooks: string;
    clientBoundary: string;
    replayBlockedCount: number;
    activeReplayNonces: number;
    maxReplayWindowSec: number;
  };
}

export interface SecuritySessionItem {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface ScopedApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  userId: string;
  userEmail?: string;
  role: UserRole;
  scopes: string[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface SsoStatusInfo {
  enabled: boolean;
  providerName: string;
  issuerHost: string;
}

export interface SsoConfigInfo {
  enabled: boolean;
  providerName: string;
  issuer: string;
  clientId: string;
  hasClientSecret: boolean;
  redirectUri: string;
  scopes: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  action: string;
  entityType: 'ticket' | 'invoice' | 'devis' | 'inventory' | 'pos' | 'rgpd' | 'module';
  entityId: string;
  details: string;
  previousHash?: string; // Empreinte SHA-256 du bloc précédent (NF525 / Art. 286 CGI)
  hashVersion?: 'v2'; // v2 = SHA-256 déterministe vérifiable
  integrityHash: string; // Empreinte SHA-256 du bloc courant
}

export interface TiimeConfig {
  apiKey: string;
  companyId: string;
  sandboxMode: boolean;
  defaultTvaRate: number;
  syncOnTicketClosed: boolean;
  lastSyncTimestamp?: string;
  status: 'connected' | 'error' | 'disconnected';
}

export type DatabaseEngine = 'mariadb' | 'mysql' | 'postgresql' | 'sqlite';

export interface DatabaseConfig {
  engine: DatabaseEngine;
  host: string;
  port: number;
  database: string;
  username: string;
  password?: string;
  connectionString?: string;
  prefix: string;
  isConnected: boolean;
  seedDemoData: boolean;
  installedAt?: string;
  version?: string;
  ssl?: boolean;
  sslRejectUnauthorized?: boolean;
  hostingPreset?: 'supabase' | 'ovh' | 'hostinger' | 'o2switch' | 'custom' | 'localhost';
  phpBridgeUrl?: string;
  syncStatus?: 'synced' | 'syncing' | 'pending' | 'offline' | 'error';
  lastSyncAt?: string;
  syncError?: string;
}

export type InstallerStep =
  | 'welcome'
  | 'system_check'
  | 'database'
  | 'shop_info'
  | 'admin_account'
  | 'progress'
  | 'complete';

export interface SystemCheckItem {
  id: string;
  label: string;
  required: string;
  current: string;
  status: 'ok' | 'warning' | 'error';
}

export interface DatabaseTableColumn {
  name: string;
  type: string;
  primaryKey?: boolean;
  nullable?: boolean;
}

export interface DatabaseTableInfo {
  name: string;
  description: string;
  rowCount: number;
  size: string;
  columns: DatabaseTableColumn[];
}

export interface SqlExportOptions {
  targetHost: 'ovh' | 'hostinger' | 'standard';
  databaseName?: string;
  tablePrefix?: string;
  includeDropTable: boolean;
  includeCreateDb: boolean;
  batchInserts: boolean;
  engine: 'InnoDB';
  charset: 'utf8mb4';
  collation: 'utf8mb4_unicode_ci';
  tablesToExport: {
    clients: boolean;
    tickets: boolean;
    inventory: boolean;
    users: boolean;
    config: boolean;
    zReports: boolean;
    auditLogs: boolean;
    catalogs: boolean;
    modules: boolean;
  };
}

// --- Documents Commerciaux, Opérations & Registres ---

export interface CommercialItem {
  id: string;
  description: string;
  quantity: number;
  unitPriceHT: number;
  tvaRate: number; // 20, 10, 5.5, 0
  totalHT: number;
  totalTTC: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // e.g. "FAC-2026-0089"
  date: string;
  dueDate: string;
  clientId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  buyerSiret?: string;
  buyerTvaIntracom?: string;
  chorusServiceCode?: string; // Code service Chorus Pro (BT-10 / BuyerReference)
  chorusEngagementNumber?: string; // N° d'engagement juridique (BT-13)
  chorusContractNumber?: string; // N° de marché (BT-12)
  deliveryAddress?: string;
  operationCategory?: OperationCategory;
  vatOnDebits?: boolean;
  facturXProfile?: 'EN16931';
  ticketId?: string;
  ticketCode?: string;
  posSaleId?: string;
  items: CommercialItem[];
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  depositPaid?: number;
  paymentMethod: 'card' | 'cash' | 'transfer' | 'cheque' | 'avoir';
  paymentStatus: 'paid' | 'pending' | 'overdue' | 'cancelled';
  paidAt?: string;
  notes?: string;
  createdBy: string;
  externalSyncs?: ExternalPlatformSyncRecord[];
  creditNoteId?: string;
  creditNoteNumber?: string;
  refundAmountTTC?: number;
  refundMethod?: 'card' | 'cash' | 'transfer' | 'cheque';
  refundedAt?: string;
}

export interface StandaloneDevis {
  id: string;
  devisNumber: string; // e.g. "DEV-2026-0045"
  date: string;
  validUntil: string;
  clientId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  ticketId?: string;
  ticketCode?: string;
  deviceDescription?: string;
  items: CommercialItem[];
  totalHT: number;
  totalTVA: number;
  totalTTC: number;
  status: 'draft' | 'pending_signature' | 'approved' | 'rejected' | 'expired';
  signedAt?: string;
  clientSignatureSvg?: string;
  convertedToInvoiceId?: string;
  notes?: string;
  createdBy: string;
}

export interface CreditNote {
  id: string;
  creditNumber: string; // e.g. "AV-2026-0012"
  date: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  originalInvoiceId?: string;
  originalInvoiceNumber?: string;
  reason: string;
  amountTTC: number;
  remainingAmountTTC: number;
  status: 'active' | 'used' | 'refunded';
  refundMethod?: 'card' | 'cash' | 'transfer' | 'cheque';
  notes?: string;
  createdBy: string;
}

export interface Voucher {
  id: string;
  code: string; // e.g. "BON-BIENVENUE-15"
  issuedAt: string;
  expiresAt: string;
  clientId?: string;
  clientName?: string;
  initialAmount: number;
  remainingAmount: number;
  status: 'valid' | 'used' | 'expired';
  reason: string;
  notes?: string;
  createdBy: string;
}

export interface AgendaEvent {
  id: string;
  title: string;
  start: string; // ISO String
  end: string;   // ISO String
  type: 'depot' | 'retrait' | 'intervention' | 'diagnostic' | 'reparation';
  technicianId: string;
  technicianName: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  ticketId?: string;
  ticketCode?: string;
  interventionId?: string;
  interventionNumber?: string;
  location?: string;
  notes?: string;
  status: 'confirmed' | 'in_progress' | 'completed' | 'cancelled';
}

export interface OnSiteIntervention {
  id: string;
  interventionNumber: string; // e.g. "INT-2026-0015"
  scheduledDate: string; // e.g. "2026-11-04"
  scheduledSlot: string; // e.g. "14h00 - 16h00"
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  addressComplement?: string;
  accessInfo?: string;
  postalCode: string;
  city: string;
  technicianId: string;
  technicianName: string;
  equipmentDescription: string;
  reportedIssue: string;
  distanceKm?: number;
  travelFeeHT: number;
  travelFeeTTC: number;
  status: 'scheduled' | 'en_route' | 'in_progress' | 'completed' | 'cancelled';
  diagnosticReport?: string;
  partsUsed?: string[];
  totalTTC: number;
  paymentStatus: 'pending' | 'paid_on_site' | 'invoiced';
  invoiceNumber?: string;
  ticketId?: string;
  ticketCode?: string;
  createdAt: string;
}

export interface WarrantyItem {
  id: string;
  ticketCode: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  device: string;
  serialOrImei?: string;
  repairDescription: string;
  repairDate: string;
  warrantyMonths: number; // 3, 6, 12, 24
  warrantyExpiryDate: string;
  status: 'active' | 'expiring_soon' | 'expired' | 'claim_open';
  claims: Array<{
    id: string;
    date: string;
    symptom: string;
    resolution: string;
    technician: string;
    status: 'under_investigation' | 'repaired_free' | 'excluded' | 'refunded';
  }>;
}

export interface PoliceRegisterEntry {
  id: string;
  entryNumber: number; // Numéro d'ordre chronologique continu obligatoire
  purchaseDate: string; // ISO string
  sellerType: 'particulier' | 'professionnel';
  sellerFullName: string;
  sellerAddress: string;
  sellerPostalCode: string;
  sellerCity: string;
  sellerBirthDate: string;
  sellerBirthPlace: string;
  sellerNationality: string;
  idCardType: 'CNI' | 'Passeport' | 'Titre de Séjour' | 'Permis';
  idCardNumber: string;
  idCardDeliveredBy: string;
  idCardDeliveredDate: string;
  category: string;
  brand: string;
  model: string;
  serialOrImei: string;
  color: string;
  storageCapacity?: string;
  condition: 'comme_neuf' | 'tres_bon_etat' | 'bon_etat' | 'pour_pieces' | 'bloque';
  accessoriesIncluded: string;
  purchasePrice: number; // Obligatoirement par chèque ou virement
  paymentMethod: 'virement' | 'cheque';
  paymentReference: string;
  estimatedValue: number;
  destination: 'reconditionnement_boutique' | 'pieces_atelier' | 'recyclage';
  status: 'in_stock' | 'sold' | 'dismantled';
  saleDate?: string;
  salePrice?: number;
  saleInvoiceNumber?: string;
  buyerIdentity?: string;
  inventoryItemId?: string; // Article Boutique/POS créé depuis ce rachat
  inventorySku?: string; // SKU de l'article mis en vente en caisse
  officerName: string;
  sellerSignatureSvg?: string;
  notes?: string;
}

export interface CompanyLookupResult {
  siren: string;
  siret: string;
  name: string;
  commercialName: string;
  legalForm: string;
  nafCode: string;
  address: string;
  addressComplement: string;
  postalCode: string;
  city: string;
  tvaIntracom: string;
  dirigeantFirstName: string;
  dirigeantLastName: string;
  etatAdministratif: string;
  active: boolean;
}

export type ExpensePaymentMethod = 'Carte' | 'Virement' | 'Prélèvement' | 'Espèces' | 'Chèque';

export interface PCGChargeAccountOption {
  code: string;
  label: string;
}

export interface AccountingExpense {
  id: string;
  date: string; // YYYY-MM-DD
  label: string;
  supplierInvoiceNumber?: string;
  chargeAccount: string; // e.g. '607000'
  chargeAccountLabel: string;
  amountHT: number;
  tvaRate: number; // 20, 10, 5.5, 2.1, 0
  amountTVA: number;
  amountTTC: number;
  paymentMethod: ExpensePaymentMethod;
  createdAt: string;
  createdBy: string;
}

export interface AccountingIntegrityCheck {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'error';
  details: string;
}

export interface AccountingIntegrityReport {
  checkedAt: string;
  periodStart: string;
  periodEnd: string;
  overallStatus: 'valid' | 'warning' | 'error';
  checks: AccountingIntegrityCheck[];
}

export type SyncReleaseChannel = 'stable' | 'beta' | 'canary' | 'staging';
export type SyncTargetPlatform = 'universal' | 'win32' | 'darwin' | 'linux';

export interface SyncRegistryConfig {
  registryUrl: string;
  githubRepo?: string;
  autoConnected?: boolean;
  activeMode?: 'live' | 'github';
  activeSourceLabel?: string;
  appId: string;
  channel: SyncReleaseChannel;
  platform: SyncTargetPlatform;
  autoCheckOnBoot: boolean;
  hasApiKey: boolean;
  apiKeyPreview: string;
  currentAppVersion: string;
  licensedModules: string[];
  lastCheckedAt: string | null;
}

export interface SyncCatalogModuleVersion {
  version: string;
  description: string;
  entryPoint: string;
  dependencies: Record<string, string>;
  minAppVersion: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  downloads: number;
  publishedAt: string;
}

export interface SyncCatalogModule {
  name: string;
  displayName: string;
  category: string;
  author: string;
  latestVersion: string;
  versions: SyncCatalogModuleVersion[];
  totalDownloads: number;
  updatedAt: string;
  // Local installation comparison
  installed: boolean;
  installedVersion: string | null;
  updateAvailable: boolean;
  // Paid module / licensing support
  isPaid: boolean;
  priceCents: number;
  currency: string;
  licensed: boolean;
  checkoutUrl?: string | null;
}

export interface SyncAppRelease {
  id: string;
  appId: string;
  version: string;
  channel: SyncReleaseChannel;
  platform: SyncTargetPlatform;
  mandatory: boolean;
  yanked: boolean;
  releaseNotes: string;
  requiredModules: Record<string, string>;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  downloads: number;
  publishedAt: string;
  downloadUrl: string;
}

export interface SyncResolvedModuleItem {
  name: string;
  version: string;
  action: 'download' | 'upgrade' | 'up_to_date';
  installedVersion: string | null;
  sha256: string;
  sizeBytes: number;
  entryPoint: string;
  dependencies: Record<string, string>;
  downloadUrl: string;
  requestedBy: string[];
}

export interface SyncCheckResult {
  appId: string;
  currentVersion: string;
  channel: SyncReleaseChannel;
  platform: SyncTargetPlatform;
  updateAvailable: boolean;
  latestRelease: SyncAppRelease | null;
  checkedAt: string;
  modulePlan: {
    resolved: SyncResolvedModuleItem[];
    downloadCount: number;
    totalDownloadBytes: number;
    unresolved: Array<{ name: string; range: string; reason: string }>;
    resolvedAt: string;
  } | null;
}

export interface SyncCheckoutResult {
  success: boolean;
  unlocked?: boolean;
  checkoutUrl?: string;
  licenseKey?: string;
  priceCents?: number;
  currency?: string;
  checkoutUnavailable?: boolean;
  message: string;
}
