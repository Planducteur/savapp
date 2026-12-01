/**
 * Module PrestaShop-style : Sécurité FIDO2 / WebAuthn & Passkeys (savio_webauthn)
 * @license Apache-2.0
 */

export class SavioWebauthnModule {
  constructor() {
    this.name = 'savio_webauthn';
    this.tab = 'security';
    this.version = '3.0.0';
    this.author = 'SecOps Division';
  }

  install(registerHook) {
    return registerHook('actionUserLogin') && registerHook('filterAuditLog');
  }

  uninstall() {
    return false;
  }

  hookActionUserLogin({ user, config }) {
    return {
      userId: user?.id || null,
      requirePasskey: Boolean(config?.enforceForAdmins && user?.role === 'admin'),
      allowTotpFallback: Boolean(config?.allowTotpFallback),
      hstsEnabled: Boolean(config?.hstsEnabled),
    };
  }

  hookFilterAuditLog({ entry }) {
    return {
      ...entry,
      nf525SecurityModule: this.name,
      verifiedAt: new Date().toISOString(),
    };
  }
}

export default SavioWebauthnModule;
