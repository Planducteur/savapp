/**
 * Module PrestaShop-style : Connecteur Indy (savapp_indy)
 * @license Apache-2.0
 */

export class savappIndyModule {
  constructor() {
    this.name = 'savapp_indy';
    this.tab = 'accounting';
    this.version = '1.4.0';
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
      { key: 'apiUrl', label: 'Endpoint API REST', type: 'text', mono: true, placeholder: 'https://...' },
      { key: 'companyId', label: 'Identifiant Dossier Indy', type: 'text', mono: true, placeholder: 'ID dossier...' },
      { key: 'apiKey', label: 'Clé API Indy', type: 'password', mono: true, placeholder: 'Clé API...' },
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
      return { skipped: true, reason: 'Synchronisation automatique Indy inactive' };
    }
    return {
      provider: 'indy',
      endpoint: config.apiUrl,
      companyId: config.companyId || '',
      invoiceNumber: invoice?.invoiceNumber,
      totalTTC: invoice?.totalTTC,
    };
  }
}

export default savappIndyModule;
