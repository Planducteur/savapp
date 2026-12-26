/**
 * Module PrestaShop-style : Bonus Réparation QualiRépar ADEME (savapp_qualirepar)
 * @license Apache-2.0
 */

export class savappQualireparModule {
  constructor() {
    this.name = 'savapp_qualirepar';
    this.tab = 'compliance';
    this.version = '1.2.0';
    this.author = 'Eco-Repair France';
  }

  install(registerHook) {
    return registerHook('filterTicketTotal') && registerHook('displayDevisSummary');
  }

  uninstall() {
    return true;
  }

  computeBonusAmount(category, config) {
    const normalized = String(category || '').toLowerCase();
    if (normalized.includes('pc') || normalized.includes('laptop') || normalized.includes('ordinateur')) {
      return Number(config?.defaultLaptopsBonus ?? 50);
    }
    if (normalized.includes('console')) {
      return Number(config?.defaultConsolesBonus ?? 25);
    }
    return Number(config?.defaultSmartphonesBonus ?? 25);
  }

  hookFilterTicketTotal({ totalTTC, category, eligible, config }) {
    if (!eligible) return { totalTTC, bonusApplied: 0 };
    const bonus = Math.min(Number(totalTTC || 0), this.computeBonusAmount(category, config));
    return {
      totalTTC: Math.max(0, Number(totalTTC || 0) - bonus),
      bonusApplied: bonus,
      partnerId: config?.partnerId || '',
    };
  }

  hookDisplayDevisSummary({ category, config }) {
    return {
      badge: 'Éligible Bonus QualiRépar',
      estimatedBonus: this.computeBonusAmount(category, config),
    };
  }
}

export default savappQualireparModule;
