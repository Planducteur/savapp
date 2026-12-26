/**
 * Module PrestaShop-style : Connecteur Plateforme Comptable / PDP REST générique (savapp_accounting_other)
 * @license Apache-2.0
 */

export class savappAccountingOtherModule {
  constructor() {
    this.name = 'savapp_accounting_other';
    this.tab = 'accounting';
    this.version = '1.0.0';
    this.author = 'sav.app Core Team';
  }

  install(registerHook) {
    return registerHook('actionInvoiceIssued') && registerHook('displayDashboardAccounting');
  }

  uninstall() {
    return true;
  }

  getConfigFields() {
    return [
      { key: 'label', label: 'Nom de votre plateforme', type: 'text', placeholder: 'Ex: Qonto, Axonaut, Chorus Pro...' },
      { key: 'apiUrl', label: 'Endpoint API REST / Webhook', type: 'text', mono: true, placeholder: 'https://...' },
      { key: 'companyId', label: 'Identifiant Société / Tenant', type: 'text', mono: true, placeholder: 'ID organisation...' },
      { key: 'apiKey', label: 'Clé API / Secret Webhook', type: 'password', mono: true, placeholder: 'Clé API...' },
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
      return { skipped: true, reason: 'Webhook REST externe non configuré' };
    }
    return {
      provider: 'custom',
      endpoint: config.apiUrl,
      companyId: config.companyId || '',
      invoiceNumber: invoice?.invoiceNumber,
      totalTTC: invoice?.totalTTC,
    };
  }
}

export default savappAccountingOtherModule;
