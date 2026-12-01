/**
 * Module PrestaShop-style : Passerelle SMS Notification Client (savio_sms)
 * @license Apache-2.0
 */

export class SavioSmsModule {
  constructor() {
    this.name = 'savio_sms';
    this.tab = 'notification';
    this.version = '1.5.3';
    this.author = 'Telecom Integrations';
  }

  install(registerHook) {
    return registerHook('actionTicketStatusChanged');
  }

  uninstall() {
    return true;
  }

  hookActionTicketStatusChanged({ ticket, newStatus, config }) {
    const shouldSendReady = config?.smsOnReady && (newStatus === 'Prêt à restituer' || newStatus === 'Restitué');
    const shouldSendEstimate = config?.smsOnEstimate && newStatus === 'Attente accord client';
    if (!shouldSendReady && !shouldSendEstimate) {
      return { sent: false, reason: 'Statut non abonné aux notifications SMS' };
    }
    return {
      sent: true,
      sender: config?.senderName || 'SAV.IO',
      recipientPhone: ticket?.clientPhone || null,
      ticketCode: ticket?.code || null,
      status: newStatus,
    };
  }
}

export default SavioSmsModule;
