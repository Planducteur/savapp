/**
 * Module PrestaShop-style : Moteur d'impression thermique ESC/POS (savio_escpos)
 * @license Apache-2.0
 */

export class SavioEscposModule {
  constructor() {
    this.name = 'savio_escpos';
    this.tab = 'hardware';
    this.version = '1.8.0';
    this.author = 'Hardware Plugins Lab';
  }

  install(registerHook) {
    return (
      registerHook('actionPrintReceipt') &&
      registerHook('displayIntakeModal') &&
      registerHook('actionPrintZReport')
    );
  }

  uninstall() {
    return true;
  }

  hookActionPrintReceipt({ receipt, config }) {
    const width = config?.paperWidth || '80mm';
    return {
      commandStream: 'ESC/POS',
      paperWidth: width,
      density: config?.density || 'high',
      autoCut: Boolean(config?.autoCut),
      openCashDrawer: Boolean(config?.openDrawerOnCash && receipt?.paymentMethod === 'cash'),
      reference: receipt?.saleNumber || receipt?.ticketCode || null,
    };
  }

  hookActionPrintZReport({ report, config }) {
    return {
      commandStream: 'ESC/POS',
      paperWidth: config?.paperWidth || '80mm',
      reportId: report?.id,
      totalTTC: report?.totalTTC ?? 0,
    };
  }

  hookDisplayIntakeModal({ ticket }) {
    return {
      barcodeFormat: 'CODE128',
      qrTrackingEnabled: true,
      ticketCode: ticket?.code || null,
    };
  }
}

export default SavioEscposModule;
