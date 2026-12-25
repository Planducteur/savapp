/**
 * Module PrestaShop-style : Connecteur Tiime (savapp_tiime)
 * @license Apache-2.0
 */

export class savappTiimeModule {
  constructor() {
    this.name = 'savapp_tiime';
    this.tab = 'accounting';
    this.version = '2.5.0';
    this.author = 'sav.app Core Team';
    this.needInstance = 0;
  }

  install(registerHook) {
    return (
      registerHook('actionInvoiceIssued') &&
      registerHook('actionTicketClosed') &&
      registerHook('displayDashboardAccounting')
    );
  }

  uninstall() {
    return true;
  }

  getConfigFields() {
    return [
      { key: 'label', label: 'Nom affiché', type: 'text', placeholder: 'Nom de la plateforme...' },
      { key: 'apiUrl', label: 'Endpoint API REST', type: 'text', mono: true, placeholder: 'https://...' },
      { key: 'companyId', label: 'Identifiant Société / Workspace Tiime', type: 'text', mono: true, placeholder: 'ID entreprise...' },
      { key: 'apiKey', label: 'Clé API / Token Secret Tiime', type: 'password', mono: true, placeholder: 'Clé API...' },
      { key: 'sandbox', label: 'Mode Bac à Sable (Sandbox / Test)', type: 'boolean' },
    ];
  }

  hookDisplayDashboardAccounting(context = {}) {
    return {
      module: this.name,
      template: 'views/dashboard.json',
      invoicesCount: Array.isArray(context.invoices) ? context.invoices.length : 0,
      fields: this.getConfigFields(),
    };
  }

  hookActionInvoiceIssued({ invoice, config }) {
    if (!config?.autoSyncOnPayment || !config?.apiUrl) {
      return { skipped: true, reason: 'autoSyncOnPayment ou apiUrl non configuré' };
    }
    return this.buildInvoicePayload(invoice, config);
  }

  hookActionTicketClosed({ ticket }) {
    return {
      module: this.name,
      ticketCode: ticket?.code || null,
      readyForAccountingExport: Boolean(ticket?.invoiceNumber),
    };
  }

  buildInvoicePayload(invoice, config) {
    return {
      provider: 'tiime',
      endpoint: config?.apiUrl || '',
      companyId: config?.companyId || '',
      sandbox: Boolean(config?.sandbox),
      invoiceNumber: invoice?.invoiceNumber,
      totalHT: invoice?.totalHT,
      totalTVA: invoice?.totalTVA,
      totalTTC: invoice?.totalTTC,
      clientName: invoice?.clientName,
      issuedAt: invoice?.date,
    };
  }
}

export default savappTiimeModule;
