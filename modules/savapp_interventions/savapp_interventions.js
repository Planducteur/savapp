/**
 * Module PrestaShop-style : Interventions Extérieures & Sur Site (savapp_interventions)
 * @license Apache-2.0
 */

export class savappInterventionsModule {
  constructor() {
    this.name = 'savapp_interventions';
    this.tab = 'custom';
    this.version = '1.0.0';
    this.author = 'sav.app Extensions';
    this.needInstance = 0;
  }

  install(registerHook) {
    return (
      registerHook('displayInterventionsModule') &&
      registerHook('actionInterventionCreated') &&
      registerHook('actionInterventionCompleted') &&
      registerHook('actionInterventionConvertedToTicket')
    );
  }

  uninstall() {
    return true;
  }

  getConfigFields() {
    return [
      { key: 'defaultSlot', label: 'Créneau horaire par défaut', type: 'text', placeholder: '14h00 - 16h00' },
      { key: 'baseLaborFeeTTC', label: 'Forfait main-d’œuvre de base sur site (€ TTC)', type: 'number', placeholder: '60' },
      { key: 'defaultIntakeFeeTTC', label: 'Frais de prise en charge lors d’un transfert SAV (€ TTC)', type: 'number', placeholder: '20' },
      { key: 'autoCalculateDistance', label: 'Calculer automatiquement la distance depuis la boutique', type: 'boolean' },
    ];
  }

  hookDisplayInterventionsModule(context = {}) {
    return {
      module: this.name,
      template: 'views/dashboard.json',
      interventionsCount: Array.isArray(context.interventions) ? context.interventions.length : 0,
      fields: this.getConfigFields(),
    };
  }

  hookActionInterventionCreated({ interventionNumber, clientName, totalTTC }) {
    return {
      module: this.name,
      interventionNumber: interventionNumber || null,
      clientName: clientName || null,
      totalTTC: Number(totalTTC || 0),
    };
  }

  hookActionInterventionCompleted({ interventionId, interventionNumber, paymentStatus }) {
    return {
      module: this.name,
      interventionId: interventionId || null,
      interventionNumber: interventionNumber || null,
      paymentStatus: paymentStatus || null,
    };
  }

  hookActionInterventionConvertedToTicket({ interventionNumber, ticketCode }) {
    return {
      module: this.name,
      interventionNumber: interventionNumber || null,
      ticketCode: ticketCode || null,
    };
  }
}

export default savappInterventionsModule;
