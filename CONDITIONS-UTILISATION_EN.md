# Terms of Use — sav.app (Repair & After-Sales Service Platform)

Last updated: 2026-12-30

These Terms of Use ("the Terms") govern access to and use of the sav.app application, an enterprise-grade modular SAV and repair platform (hereinafter "the Application"), as well as any code, modules or content distributed with it.

By accessing the Application or using its code, you accept these Terms and the Licence below. If you do not accept these Terms, you are not authorised to use the Application.

## 1. Definitions

- **Application**: the entire source code, files, modules, APIs, interface and application data of the sav.app project, deployed on a website (e.g. http://sav.local).
- **User**: any natural or legal person using the Application, including via a web interface (Back Office, POS, QR code, public API).
- **Contributor**: any person who has submitted code, a module or documentation to the sav.app project on its GitHub forge (https://github.com/Planducteur/savapp).
- **Licence**: the MIT Licence, referenced in the file `LICENSE` at the root of the project.

## 2. Purpose

sav.app is an "enterprise-grade, modular" platform for SAV management, invoicing and POS/ESC-POS cash registers. It relies on a PrestaShop-style architecture and integrates modules (`<technicalName>/manifest.json` format), PHP and Node.js/Express components, a React interface and open source dependencies.

## 3. Access to the Application

Installation is performed via an installation script or a `.zip` archive. Installation configures parameters (databases, secrets, RSA/Ed25519 keys, API keys) that must not be exposed in the repository. Installation must be carried out on a controlled infrastructure.

The Application exposes public entry points (GET web pages, POST forms, REST API under `/api/...`) and authentication functions (JWT via `jose`, sessions, Ed25519 keys). All use must go through the intended channels.

## 4. Licence

The Application is distributed under the MIT Licence (see file `LICENSE`). You retain all intellectual property rights over your content, and you release the project authors from rights over the provided code.

## 5. Conditions of Use

The User undertakes to:

1. **Use the Application in accordance with the applicable law** and the provisions of this document.
2. **Not use it for illegal purposes** or to circumvent security or restriction measures.
3. **Not attempt to compromise** the security of the Application: unauthorised access, vulnerability exploitation, abusive resource consumption (bandwidth, memory, external APIs such as the Gemini API).
4. **Not provide false information** during authentication, account creation or data entry (clients, invoices, POS).
5. **Respect intellectual property**: code, modules and documentation remain the property of their authors; any reuse requires authorisation from rights holders.
6. **Not extract or redistribute** production artefacts (deployment ZIPs, configuration files with secrets) without authorisation.
7. **Not query** public API functions (e.g. `GET /api/v1/wallet/pass/:provider`) with the intent of enumeration or unauthorised extraction.

Open source dependencies (Express, React, jose, pg, mysql2, multer, qrcode, dotenv, jspdf, adm-zip, ws, @node-rs/argon2, lucide-react, motion, etc.) remain under their own respective MIT/ISC/Apache licences.

## 6. Intellectual Property

Project elements (code, modules, documentation) are protected by intellectual property law. The MIT Licence grants only the rights described in article 4.

## 7. Warranty and Limitation of Liability

The Application is provided "as is", without any warranty, express or implied. Project authors do not guarantee that the Application will work error-free, not lose data, or remain available. Authors' liability cannot be engaged for any indirect or consequential damage, including data loss, loss of business or damages resulting from use of the Application.

## 8. Modification of Terms

The Terms may be modified. The version in force is the one published on the GitHub repository (https://github.com/Planducteur/savapp). Modules installed from the `.zip` archive retain their own licence.

## 9. Contact

For any questions about these Terms: open an issue on https://github.com/Planducteur/savapp or contact the editor via the GitHub forge.

---

**Annex — correspondence with the actual project**

- Project: sav.app — Repair & After-Sales Service Platform (metadata.json)
- Stack detected: PHP (`index.php`, `classes/savappCore.php`, `api/index.php`, `.htaccess`), Node.js/Express (`server.ts`, `server/server-entry.ts`, controllers `AuthController`, `WalletController`, etc.), React, Vite; PrestaShop-style architecture (`.htaccess`, modules with `manifest.json`, event hooks)
- Public entry points noted: POST forms, REST API (`/api/v1/...`), QR code for wallets
- Secrets referenced: `config/app-secret.key`, `config/ed25519-*.pem`, `config/webhook-secret.key`, `config/secrets-keyring.json`

**Specific clause — United Kingdom / United States (common law)**

- This contract is governed by English law. In case of dispute, the exclusive jurisdiction is the competent courts of London (United Kingdom). Data processing complies with applicable law; personal data must be processed lawfully and fairly.
