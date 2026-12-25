/**
 * Module PrestaShop-style : Connecteur Pennylane (savapp_pennylane)
 * @license Apache-2.0
 */

export class savappPennylaneModule {
  constructor() {
    this.name = 'savapp_pennylane';
    this.tab = 'accounting';
    this.version = '1.3.0';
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
      { key: 'label', label: 'Nom affiché', type: 'text', placeholder: 'Nom de la plateforme...' },
      { key: 'apiUrl', label: 'Endpoint API / PDP', type: 'text', mono: true, placeholder: 'https://...' },
      { key: 'companyId', label: 'Identifiant Société Pennylane', type: 'text', mono: true, placeholder: 'ID société...' },
      { key: 'apiKey', label: 'Bearer Token Pennylane', type: 'password', mono: true, placeholder: 'Token API...' },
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
      return { skipped: true, reason: 'Synchronisation automatique Pennylane inactive' };
    }
    return {
      provider: 'pennylane',
      endpoint: config.apiUrl,
      companyId: config.companyId || '',
      format: 'Factur-X-EN16931',
      invoiceNumber: invoice?.invoiceNumber,
      totalTTC: invoice?.totalTTC,
    };
  }
}

export default savappPennylaneModule;
