/**
 * Module PrestaShop-style : Comptabilité & Dossier Expert-Comptable (savapp_comptabilite)
 * @license Apache-2.0
 */

export class savappComptabiliteModule {
  constructor() {
    this.name = 'savapp_comptabilite';
    this.tab = 'accounting';
    this.version = '1.0.0';
    this.author = 'sav.app Extensions';
    this.needInstance = 0;
  }

  install(registerHook) {
    return (
      registerHook('displayComptabiliteModule') &&
      registerHook('actionInvoiceIssued') &&
      registerHook('actionPosSaleCompleted') &&
      registerHook('actionCloseZReport')
    );
  }

  uninstall() {
    return true;
  }

  getConfigFields() {
    return [
      { key: 'tvaRegime', label: 'Régime de TVA déclaré', type: 'text', placeholder: 'Réel Normal (CA3)' },
      { key: 'defaultChargeTva', label: 'Taux de TVA par défaut sur charges (%)', type: 'number', placeholder: '20' },
      { key: 'includePosInSalesJournal', label: 'Inclure les ventes comptoir dans le journal des ventes', type: 'boolean' },
      { key: 'autoVerifyIntegrityOnZip', label: "Contrôler l'intégrité avant génération du dossier ZIP", type: 'boolean' },
    ];
  }

  hookDisplayComptabiliteModule(context = {}) {
    return {
      module: this.name,
      template: 'views/dashboard.json',
      invoicesCount: Array.isArray(context.invoices) ? context.invoices.length : 0,
      fields: this.getConfigFields(),
    };
  }

  hookActionInvoiceIssued({ invoice }) {
    return {
      module: this.name,
      invoiceNumber: invoice?.invoiceNumber || null,
      fecReady: true,
    };
  }

  hookActionPosSaleCompleted({ saleNumber, totalTTC }) {
    return {
      module: this.name,
      saleNumber: saleNumber || null,
      totalTTC: Number(totalTTC || 0),
    };
  }

  hookActionCloseZReport({ zReport }) {
    return {
      module: this.name,
      zReportId: zReport?.id || null,
      discrepancy: Number(zReport?.discrepancy || 0),
    };
  }
}

export default savappComptabiliteModule;
