# Bedingungen für die Nutzung – sav.app (Repair & After-Sales Service Platform)

Letzte Aktualisierung: 2026-12-30

Diese Benutzungsbedingungen ("die Bedingungen") regeln den Zugriff und die Verwendung der Anwendung sav.app, eine Enterprise-grade, modulare SAV- und Reparaturplattform (ciheraus „Die Application“), sowie alle zugehörigen Code, Module oder verteilten Inhalte.

Durch den Zugriff auf die Application oder die Nutzung ihres Codes akzeptieren Sie diese Bedingungen und das LICENSE oben. Akzeptieren Sie nicht, sind Sie berechtigt, die Application nicht zu nutzen.

## 1. Definitionen

- **Application**: Der gesamte Quellcode, Dateien, Module, APIs, Schnittstelle und anwendbaren Daten des Projekts sav.app, wie auf einer Website (z.B. http://sav.local) bereitgestellt.
- **User**: Jede natürliche oder juristische Person, die die Application nutzt, einschließlich über eine Webinterface (Back Office, POS, QR-Code, öffentliche API).
- **Contributor**: Jede Person, die Code, ein Modul oder Dokumentation zum Projekt sav.app auf seine GitHub-Forge (https://github.com/Planducteur/savapp) eingereicht hat.
- **License**: Die MIT-Lizenz, im Datei `LICENSE` am Root des Projekts referenziert.

## 2. Zweck

sav.app ist eine „enterprise-grade, modulaire“ Plattform zur SAV-, Rechnungs- und ESC/POS-Kasse-Management. Sie basiert auf einer modularen sav.app-Architektur und integriert Module (Format `<technicalName>/manifest.json`), PHP- und Node.js/Express-Componenten, React-Interface und Open Source-Abhängigkeiten.

## 3. Zugriff auf die Application

Die Installation erfolgt über einen Installationsskript oder eine `.zip`-Archive. Die Installation konfiguriert Parameter (Databases, Secrets, RSA/Ed25519-Schlüssel, API-Schlüssel), die nicht im Repository offengelegt werden dürfen. Die Installation muss auf einer verwalteten Infrastruktur durchgeführt werden.

Die Application bietet öffentliche Eintrittspunkte (GET-Webseiten, POST-Formulare, REST-API unter `/api/...`) und Authentifizierungsfunktionen (JWT via `jose`, Sessionen, Ed25519-Schlüssel). Alle Nutzung muss über die vorgesehenen Kanäle erfolgen.

## 4. Lizenz

Die Application wird unter der MIT-Lizenz (siehe Datei `LICENSE`) verbreitet. Sie behalten sich alle Rechte am geistigen Eigentum über Ihren Inhalt; Sie müssen den Erstellern des Projektes die Rechte auf dem Code abtreten.

## 5. Nutzungsbedingungen

Der Nutzer verpflichtet sich:

1. **Die Application gemäß dem geltenden Recht und den Bestimmungen dieses Dokuments** zu verwenden.
2. **Nicht für illegale Zwecke** nutzen oder Sicherheitsmaßnahmen umgehen.
3. **Keine Sicherheitslücken ausnutzen**, keine Ressourcenmissbrauch (Bandbreite, Speicher, externe APIs wie die Gemini-API).
4. **Keine falschen Informationen** bei Authentifizierung, Kontoerstellung oder Dateneingabe (Kunden, Rechnungen, POS).
5. **Das geistige Eigentum respektieren**: Code, Module und Dokumentation gehören ihren Autoren; Wiederverwendung erfordert Erlaubnis der Rechteinhaber.
6. **Produktionsartefakte (ZIP-Deployments, Konfigurationsdateien mit Geheimnissen) ohne Genehmigung extrahieren oder verbreiten.**
7. **Keine öffentlichen API-Funktionen (`GET /api/v1/wallet/pass/:provider`) zur Aufzählung oder Extraktion ohne Berechtigung abfragen.**

Open-source Abhängigkeiten (Express, React, jose, pg, mysql2, multer, qrcode, dotenv, jspdf, adm-zip, ws, @node-rs/argon2, lucide-react, motion, etc.) bleiben unter ihrer eigenen Lizenz.

## 6. Eigentumsrechte

Die Elemente des Projekts (Code, Module, Dokumentation) sind durch das geistige Eigentumsschutzrecht geschützt. Die MIT-Lizenz gewährt nur die in Abschnitt 4 genannten Rechte.

## 7. Haftung und Haftungsbeschränkung

Die Application wird „wie besehen“ (as-is) geliefert, ohne Garantie von irgendeiner Art, express oder implizit. Die Ersteller garantieren nicht, dass die Application fehlerfrei funktioniert, Daten verloren geht oder verfügbar bleibt. Die Haftung der Ersteller kann nicht für indirekte Schäden, einschließlich Datenverlust, Geschäftsunterbrechungen oder Folgen der Nutzung, haften.

## 8. Änderungen der Bedingungen

Die Bedingungen können geändert werden. Die aktuelle Version entspricht dem auf dem GitHub-Repository (https://github.com/Planducteur/savapp) veröffentlichten. Module, die aus der `.zip`-Archive installiert wurden, behalten ihre eigene Lizenz.

## 9. Kontakt

Für Fragen zu den Bedingungen wenden Sie sich an das GitHub-Issue-Ticket auf https://github.com/Planducteur/savapp oder den Editor über die GitHub Forge.

---
**Anhang – Übereinstimmung mit dem realen Projekt**

- Projekt: sav.app – Repair & After-Sales Service Platform (metadata.json)
- Stack erkannt: PHP (`index.php`, `classes/savappCore.php`, `api/index.php`, `.htaccess`), Node.js/Express (`server.ts`, `server/server-entry.ts`, Controller `AuthController`, `WalletController`, etc.), React, Vite ; modulare sav.app-Architektur (`.htaccess`, Module mit `manifest.json`, Event-Hooks)
- Öffentliche Eintrittspunkte: POST-Formulare, REST-API (`/api/v1/...`), QR-Code für Wallets
- Referenzierte Geheimnisse: `config/app-secret.key`, `config/ed25519-*.pem`, `config/webhook-secret.key`, `config/secrets-keyring.json`

**Spezielle Klausel – Deutschland (BDSG / DSGVO)**

- Verarbeitung personenbezogener Daten gemäß DSGVO und BDSG; Recht auf Auskunft, Berichtigung und Löschung; Datenverarbeitende (Planducteur) müssen eine Datenschutzrichtlinie führen; Nutzer dürfen die Application nicht missbrauchen.
