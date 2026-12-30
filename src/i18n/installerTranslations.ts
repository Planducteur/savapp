/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AppLanguage } from './types';

export interface InstallerTranslation {
  headerBadge: string;
  sidebarTitle: string;
  versionCore: string;
  steps: {
    welcome: string;
    system_check: string;
    database: string;
    shop_info: string;
    admin_account: string;
    progress: string;
    complete: string;
  };
  welcome: {
    title: string;
    chooseLanguageTitle: string;
    chooseLanguageHint: string;
    languageRequiredHint: string;
    licenseTitle: string;
    licenseBody: string[];
    acceptLicense: string;
    continueBtn: string;
  };
  systemCheck: {
    title: string;
    subtitle: string;
    recheckBtn: string;
    backBtn: string;
    nextBtn: string;
  };
  complete: {
    goToLogin: string;
  };
}

export const INSTALLER_TRANSLATIONS: Record<AppLanguage, InstallerTranslation> = {
  fr: {
    headerBadge: "Assistant d'Installation",
    sidebarTitle: "Étapes d'Installation",
    versionCore: 'Version Core',
    steps: {
      welcome: '1. Langue & Licence',
      system_check: '2. Prérequis Système',
      database: '3. Base de Données',
      shop_info: '4. Atelier, Logo & Paiements',
      admin_account: '5. Compte Administrateur',
      progress: '6. Installation',
      complete: '7. Terminé',
    },
    welcome: {
      title: "Bienvenue dans l'assistant d'installation",
      chooseLanguageTitle: "1. Choisissez la langue de l'application",
      chooseLanguageHint:
        "Toute l'interface de l'installeur et de l'application s'adaptera immédiatement à la langue sélectionnée.",
      languageRequiredHint:
        'Veuillez sélectionner une langue ci-dessus avant de pouvoir accepter la licence.',
      licenseTitle: "2. Contrat de Licence Logicielle & Conditions d'Utilisation",
      licenseBody: [
        'SAV.APP — Logiciel de Gestion d’Atelier Électronique et SAV.',
        'Licence AGPLv3 / Apache 2.0.',
        '1. Vous êtes autorisé à héberger, modifier et déployer SAV.APP sur vos propres serveurs MariaDB / MySQL ou PostgreSQL.',
        '2. Le module NF525 garantit l’inaltérabilité et la conservation sécurisée des données de caisse conformément à la loi anti-fraude TVA.',
        '3. La responsabilité des télédéclarations comptables incombe à l’exploitant de l’atelier conformément aux normes de facturation électronique en vigueur.',
      ],
      acceptLicense: "J'accepte les termes de la licence et les conditions d'utilisation",
      continueBtn: 'Continuer vers les Prérequis',
    },
    systemCheck: {
      title: 'Vérification des Prérequis Réels',
      subtitle: 'Contrôle en direct du serveur, des pilotes SQL et de votre navigateur.',
      recheckBtn: 'Revérifier',
      backBtn: 'Retour',
      nextBtn: 'Configurer la Base de Données',
    },
    complete: {
      goToLogin: 'Accéder à la Page de Connexion (Login)',
    },
  },
  en: {
    headerBadge: 'Setup Wizard',
    sidebarTitle: 'Installation Steps',
    versionCore: 'Core Version',
    steps: {
      welcome: '1. Language & License',
      system_check: '2. System Requirements',
      database: '3. Database',
      shop_info: '4. Shop, Logo & Payments',
      admin_account: '5. Administrator Account',
      progress: '6. Installation',
      complete: '7. Finished',
    },
    welcome: {
      title: 'Welcome to the setup wizard for',
      chooseLanguageTitle: '1. Choose the application language',
      chooseLanguageHint:
        'The entire installer and application interface will immediately adapt to the selected language.',
      languageRequiredHint:
        'Please select a language above before accepting the license agreement.',
      licenseTitle: '2. Software License Agreement & Terms of Use',
      licenseBody: [
        'SAV.APP — Electronics Workshop & After-Sales Service Management Software.',
        'AGPLv3 / Apache 2.0 License.',
        '1. You are authorized to host, modify, and deploy SAV.APP on your own MariaDB / MySQL or PostgreSQL servers.',
        '2. The NF525 module ensures immutability and secure retention of cash register records for tax compliance.',
        '3. Accounting filings remain the responsibility of the workshop operator under applicable electronic invoicing regulations.',
      ],
      acceptLicense: 'I accept the license terms and conditions of use',
      continueBtn: 'Continue to Requirements',
    },
    systemCheck: {
      title: 'Live System Requirements Check',
      subtitle: 'Real-time check of the server, SQL drivers, and your browser.',
      recheckBtn: 'Re-check',
      backBtn: 'Back',
      nextBtn: 'Configure Database',
    },
    complete: {
      goToLogin: 'Go to Login Page',
    },
  },
  de: {
    headerBadge: 'Installationsassistent',
    sidebarTitle: 'Installationsschritte',
    versionCore: 'Core-Version',
    steps: {
      welcome: '1. Sprache & Lizenz',
      system_check: '2. Systemanforderungen',
      database: '3. Datenbank',
      shop_info: '4. Werkstatt, Logo & Zahlungen',
      admin_account: '5. Administratorkonto',
      progress: '6. Installation',
      complete: '7. Fertig',
    },
    welcome: {
      title: 'Willkommen im Installationsassistenten von',
      chooseLanguageTitle: '1. Wählen Sie die Sprache der Anwendung',
      chooseLanguageHint:
        'Die gesamte Oberfläche des Assistenten und der Anwendung wird sofort an die gewählte Sprache angepasst.',
      languageRequiredHint:
        'Bitte wählen Sie oben eine Sprache aus, bevor Sie die Lizenz akzeptieren können.',
      licenseTitle: '2. Software-Lizenzvertrag & Nutzungsbedingungen',
      licenseBody: [
        'SAV.APP — Verwaltungssoftware für Elektronikwerkstätten und Kundendienst.',
        'AGPLv3 / Apache 2.0 Lizenz.',
        '1. Sie sind berechtigt, SAV.APP auf Ihren eigenen MariaDB-/MySQL- oder PostgreSQL-Servern zu hosten, anzupassen und bereitzustellen.',
        '2. Das NF525-Modul gewährleistet die Unveränderlichkeit und sichere Aufbewahrung der Kassendaten.',
        '3. Die Verantwortung für steuerliche Meldungen liegt beim Betreiber der Werkstatt gemäß den geltenden Vorschriften.',
      ],
      acceptLicense: 'Ich akzeptiere die Lizenzbedingungen und Nutzungsbedingungen',
      continueBtn: 'Weiter zu den Anforderungen',
    },
    systemCheck: {
      title: 'Prüfung der Systemanforderungen',
      subtitle: 'Live-Prüfung des Servers, der SQL-Treiber und Ihres Browsers.',
      recheckBtn: 'Erneut prüfen',
      backBtn: 'Zurück',
      nextBtn: 'Datenbank konfigurieren',
    },
    complete: {
      goToLogin: 'Zur Anmeldeseite',
    },
  },
  es: {
    headerBadge: 'Asistente de Instalación',
    sidebarTitle: 'Pasos de Instalación',
    versionCore: 'Versión Core',
    steps: {
      welcome: '1. Idioma y Licencia',
      system_check: '2. Requisitos del Sistema',
      database: '3. Base de Datos',
      shop_info: '4. Taller, Logo y Pagos',
      admin_account: '5. Cuenta Administrador',
      progress: '6. Instalación',
      complete: '7. Finalizado',
    },
    welcome: {
      title: 'Bienvenido al asistente de instalación de',
      chooseLanguageTitle: '1. Elija el idioma de la aplicación',
      chooseLanguageHint:
        'Toda la interfaz del instalador y de la aplicación se adaptará inmediatamente al idioma seleccionado.',
      languageRequiredHint:
        'Por favor, seleccione un idioma arriba antes de poder aceptar la licencia.',
      licenseTitle: '2. Contrato de Licencia de Software y Condiciones de Uso',
      licenseBody: [
        'SAV.APP — Software de Gestión de Taller Electrónico y Servicio Postventa.',
        'Licencia AGPLv3 / Apache 2.0.',
        '1. Está autorizado a alojar, modificar y desplegar SAV.APP en sus propios servidores MariaDB / MySQL o PostgreSQL.',
        '2. El módulo NF525 garantiza la inalterabilidad y conservación segura de los datos de caja.',
        '3. La responsabilidad de las declaraciones contables recae en el operador del taller conforme a la normativa de facturación electrónica vigente.',
      ],
      acceptLicense: 'Acepto los términos de la licencia y las condiciones de uso',
      continueBtn: 'Continuar a los Requisitos',
    },
    systemCheck: {
      title: 'Verificación de Requisitos Reales',
      subtitle: 'Comprobación en directo del servidor, controladores SQL y navegador.',
      recheckBtn: 'Volver a comprobar',
      backBtn: 'Atrás',
      nextBtn: 'Configurar la Base de Datos',
    },
    complete: {
      goToLogin: 'Ir a la Página de Inicio de Sesión',
    },
  },
  it: {
    headerBadge: 'Procedura di Installazione',
    sidebarTitle: 'Fasi di Installazione',
    versionCore: 'Versione Core',
    steps: {
      welcome: '1. Lingua e Licenza',
      system_check: '2. Requisiti di Sistema',
      database: '3. Database',
      shop_info: '4. Laboratorio, Logo e Pagamenti',
      admin_account: '5. Account Amministratore',
      progress: '6. Installazione',
      complete: '7. Completato',
    },
    welcome: {
      title: 'Benvenuto nella procedura di installazione di',
      chooseLanguageTitle: "1. Scegli la lingua dell'applicazione",
      chooseLanguageHint:
        "L'intera interfaccia dell'installer e dell'applicazione si adatterà immediatamente alla lingua selezionata.",
      languageRequiredHint:
        'Seleziona una lingua qui sopra prima di poter accettare la licenza.',
      licenseTitle: "2. Contratto di Licenza Software e Condizioni d'Uso",
      licenseBody: [
        'SAV.APP — Software di Gestione per Laboratorio Elettronico e Assistenza.',
        'Licenza AGPLv3 / Apache 2.0.',
        '1. Sei autorizzato a ospitare, modificare e distribuire SAV.APP sui tuoi server MariaDB / MySQL o PostgreSQL.',
        '2. Il modulo NF525 garantisce l’inalterabilità e la conservazione sicura dei dati di cassa.',
        '3. La responsabilità degli adempimenti contabili spetta al gestore del laboratorio in conformità alla normativa di fatturazione elettronica.',
      ],
      acceptLicense: "Accetto i termini della licenza e le condizioni d'uso",
      continueBtn: 'Continua verso i Requisiti',
    },
    systemCheck: {
      title: 'Verifica dei Requisiti Reali',
      subtitle: 'Controllo in tempo reale del server, dei driver SQL e del browser.',
      recheckBtn: 'Ricontrolla',
      backBtn: 'Indietro',
      nextBtn: 'Configura il Database',
    },
    complete: {
      goToLogin: 'Vai alla Pagina di Accesso',
    },
  },
};
