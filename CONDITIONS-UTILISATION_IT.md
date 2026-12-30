# Condizioni d'Uso — sav.app (Repair & After-Sales Service Platform)

Ultimo aggiornamento: 2026-12-30

Le presenti Condizioni d'Uso ("le Condizioni") regolano l'accesso e l'uso dell'applicazione sav.app, una piattaforma enterprise-grade modulare di SAV e riparazioni (di seguito "l'Applicazione"), nonché ogni codice, modulo o contenuto distribuito con essa.

Accedendo all'Applicazione o utilizzandone il codice, l'Utente accetta le presenti Condizioni e la Licenza di seguito. Se non accetta queste Condizioni, non è autorizzato a usare l'Applicazione.

## 1. Definizioni

- **Applicazione**: l'intero codice sorgente, i file, i moduli, le API, l'interfaccia e i dati applicativi del progetto sav.app, distribuito su un sito web (es. http://sav.local).
- **Utente**: qualsiasi persona fisica o giuridica che utilizza l'Applicazione, incluso tramite un'interfaccia web (Back Office, POS, QR code, API pubblica).
- **Contribuente**: qualsiasi persona che abbia inviato codice, un modulo o documentazione al progetto sav.app sulla sua forgia GitHub (https://github.com/Planducteur/savapp).
- **Licenza**: la Licenza MIT, riferita nel file `LICENSE` alla radice del progetto.

## 2. Oggetto

sav.app è una piattaforma "enterprise-grade, modulare" per la gestione SAV, la fatturazione e i registratori di cassa POS/ESC-POS. Si basa su un'architettura in stile PrestaShop e integra moduli (formato `<technicalName>/manifest.json`), componenti PHP e Node.js/Express, un'interfaccia React e dipendenze open source.

## 3. Accesso all'Applicazione

L'installazione avviene tramite uno script di installazione o un archivio `.zip`. L'installazione configura parametri (database, segreti, chiavi RSA/Ed25519, chiavi API) che non devono essere esposti nel repository. L'installazione deve essere effettuata su un'infrastruttura controllata.

L'Applicazione espone punti di ingresso pubblici (pagine web GET, form POST, API REST sotto `/api/...`) e funzioni di autenticazione (JWT tramite `jose`, sessioni, chiavi Ed25519). Ogni utilizzo deve avvenire attraverso i canali previsti.

## 4. Licenza

L'Applicazione è distribuita sotto la Licenza MIT (vedere il file `LICENSE`). L'Utente conserva tutti i diritti di proprietà intellettuale sui propri contenuti e solleva gli autori del progetto da diritti sul codice fornito.

## 5. Condizioni d'Uso

L'Utente si impegna a:

1. **Utilizzare l'Applicazione in conformità con la legge applicabile** e le disposizioni del presente documento.
2. **Non usarla per scopi illegali** o per eludere misure di sicurezza o restrizione.
3. **Non tentare di compromettere** la sicurezza dell'Applicazione: accesso non autorizzato, sfruttamento di vulnerabilità, consumo abusivo di risorse (banda, memoria, API esterne come l'API di Gemini).
4. **Non fornire informazioni false** durante l'autenticazione, la creazione di account o l'inserimento di dati (clienti, fatture, POS).
5. **Rispettare la proprietà intellettuale**: il codice, i moduli e la documentazione rimangono di proprietà dei loro autori; qualsiasi riutilizzo richiede autorizzazione dai titolari dei diritti.
6. **Non estrarre o redistribuire** artefatti di produzione (ZIP di deploy, file di configurazione con segreti) senza autorizzazione.
7. **Non interrogare** funzioni di API pubblica (es. `GET /api/v1/wallet/pass/:provider`) con intento di enumerazione o estrazione non autorizzata.

Le dipendenze open source (Express, React, jose, pg, mysql2, multer, qrcode, dotenv, jspdf, adm-zip, ws, @node-rs/argon2, lucide-react, motion, ecc.) rimangono sotto le rispettive licenze MIT/ISC/Apache.

## 6. Proprietà Intellettuale

Gli elementi del progetto (codice, moduli, documentazione) sono protetti dal diritto di proprietà intellettuale. La Licenza MIT concede solo i diritti descritti all'articolo 4.

## 7. Garanzia e Limitazione di Responsabilità

L'Applicazione è fornita "così com'è", senza alcuna garanzia, espressa o implicita. Gli autori del progetto non garantiscono che l'Applicazione funzioni senza errori, che non perda dati o che rimanga disponibile. La responsabilità degli autori non può essere impegnata per alcun danno indiretto o conseguente, inclusa la perdita di dati, la perdita di attività o danni derivanti dall'uso dell'Applicazione.

## 8. Modifica delle Condizioni

Le Condizioni possono essere modificate. La versione in vigore è quella pubblicata sul repository GitHub (https://github.com/Planducteur/savapp). I moduli installati dall'archivio `.zip` mantengono la loro propria licenza.

## 9. Contatto

Per qualsiasi domanda sulle Condizioni: aprire un'issue su https://github.com/Planducteur/savapp o contattare l'editore tramite la forgia GitHub.

---
**Annex — corrispondenza con il progetto reale**

- Progetto: sav.app — Repair & After-Sales Service Platform (metadata.json)
- Stack rilevato: PHP (`index.php`, `classes/savappCore.php`, `api/index.php`, `.htaccess`), Node.js/Express (`server.ts`, `server/server-entry.ts`, controller `AuthController`, `WalletController`, ecc.), React, Vite; architettura stile PrestaShop (`.htaccess`, moduli con `manifest.json`, hook di eventi)
- Punti di ingresso pubblici: form POST, API REST (`/api/v1/...`), QR code per wallets
- Segreti riferiti: `config/app-secret.key`, `config/ed25519-*.pem`, `config/webhook-secret.key`, `config/secrets-keyring.json`

**Clausola specifica — Italia (Codice Privacy / GDPR)**

- Il trattamento dei dati personali è regolato dal Regolamento UE 2016/679 (GDPR) e dal Codice in materia di protezione dei dati personali (D.Lgs. 196/2003, come modificato dal D.Lgs. 101/2018); diritto di accesso, rettifica e cancellazione; il titolare del trattamento deve redigere un'informativa privacy; l'Utente non deve usare impropriamente l'Applicazione.
