# Conditions d'Utilisation — sav.app (Repair & After-Sales Service Platform)

Dernière mise à jour : 2026-12-30

Ces conditions d'utilisation ("les Conditions") régissent l'accès et l'utilisation de l'application sav.app, une plateforme de gestion de SAV et de réparations (ci-après « l'Application »), ainsi que tout code, module ou contenu distribué avec.

En accédant à l'Application ou en utilisant son code, vous acceptez ces Conditions et la Licence ci-dessous. Si vous n'acceptez pas ces Conditions, vous n'êtes pas autorisé à utiliser l'Application.

## 1. Définitions

- **Application** : l'ensemble du code source, des fichiers, des modules, des API, de l'interface et des données applicatives du projet sav.app, déployé sur un site web (ex. http://sav.local).
- **Utilisateur** : toute personne physique ou morale qui utilise l'Application, y compris via une interface web (Back Office, POS, QR code, API publique).
- **Contributeur** : toute personne ayant soumis du code, d'un module ou d'une documentation au projet sav.app sur sa forge GitHub (https://github.com/Planducteur/savapp).
- **Licence** : le texte MIT, référencé dans le fichier `LICENSE` à la racine du projet.

## 2. Objet

sav.app est une plateforme « enterprise-grade, modulaire » de gestion de SAV, de facturation et de caisse (ESC/POS). Elle s'appuie sur une architecture modulaire sav.app et intègre des modules (format `<technicalName>/manifest.json`), des composants PHP et Node.js/Express, une interface React et des dépendances open source.

## 3. Accès à l'Application

L'installation se fait via un script d'installation ou une archive `.zip`. L'installation configure des paramètres (bases de données, secrets, clés RSA/Ed25519, clés API) qui ne doivent pas être exposés dans le dépôt. L'installation doit être réalisée sur une infrastructure maîtrisée.

L'Application expose des points d'entrée publics (pages web GET, formulaires POST, API REST sous `/api/...`) et des fonctions d'authentification (JWT via `jose`, sessions, clés éd25519). Toute utilisation doit passer par les canaux prévus.

## 4. Licence

L'Application est distribuée sous la Licence MIT (voir le fichier `LICENSE`). Vous conservez tous droits de propriété intellectuelle sur votre contenu, et vous dégagez les auteurs du projet des droits sur le code fourni.

## 5. Conditions d'utilisation

L'Utilisateur s'engage à :

1. **Utiliser l'Application conformément à la loi** applicable et aux dispositions du présent document.
2. **Ne pas l'utiliser à des fins illégales** ou pour contourner des mesures de sécurité ou de restriction.
3. **Ne pas tenter de compromettre** la sécurité de l'Application : accès non autorisé, exploitation de vulnérabilités, consommation abusive des ressources (débit, mémoire, API externes telles que l'API Gemini).
4. **Ne pas fournir de fausses informations** lors de l'authentification, de la création de comptes ou de la saisie de données (clients, factures, POS).
5. **Respecter la propriété intellectuelle** : le code, les modules et la documentation restent la propriété de leurs auteurs ; toute réutilisation nécessite l'autorisation des détenteurs de droits.
6. **Ne pas extraire ou redistribuer** les artefacts de production (ZIP de déploiement, fichiers de configuration avec secrets) sans autorisation.
7. **Ne pas interroger** les fonctions d'API publiques (ex. `GET /api/v1/wallet/pass/:provider`) avec intention d'énumération ou d'extraction non prévue.

Les dépendances open source (Express, React, jose, pg, mysql2, multer, qrcode, dotenv, jspdf, adm-zip, ws, @node-rs/argon2, lucide-react, motion, et leurs licences respectives MIT/ISC/Apache) restent sous leur propre licence.

## 6. Propriété intellectuelle

Les éléments du projet (code, modules, documentation) sont protégés par le droit de la propriété intellectuelle. La Licence MIT accorde uniquement les droits décrits à l'article 4.

## 7. Assurance et limitation de responsabilité

L'Application est fournie « en l'état », sans garantie d'aucune sorte, express ou implicite. Les auteurs du projet ne garantissent pas que l'Application fonctionnera sans erreur, ne perdra pas de données, ou restera disponible. La responsabilité des auteurs ne pourra être engagée pour tout dommage indirect ou conséquentiel, y compris perte de données, perte d'exploitation ou dommages résultant de l'utilisation de l'Application.

## 8. Modification des Conditions

Les Conditions peuvent être modifiées. La version en vigueur est celle publiée sur le dépôt GitHub (https://github.com/Planducteur/savapp). Les modules installés depuis l'archive `.zip` conservent leur propre licence.

## 9. Contact

Pour toute question relative aux Conditions : ouvrir un issue sur https://github.com/Planducteur/savapp ou contacter l'éditeur via la forge GitHub.

---

**Annexe — correspondance avec le projet réel**

- Projet : sav.app — Repair & After-Sales Service Platform (metadata.json)
- Stack détectée : PHP (`index.php`, `classes/savappCore.php`, `api/index.php`, `.htaccess`), Node.js/Express (`server.ts`, `server/server-entry.ts`, contrôleurs `AuthController`, `WalletController`, etc.), React, Vite ; architecture modulaire sav.app (`.htaccess`, modules avec `manifest.json`, hooks d'événements)
- Points d'entrée publics notés : formulaires POST, API REST (`/api/v1/...`), QR code pour wallets
- Secrets référencés : `config/app-secret.key`, `config/ed25519-*.pem`, `config/webhook-secret.key`, `config/secrets-keyring.json`

**Annexe — versions linguistiques**

Ce document est disponible dans cinq langues :

- **Français** (version originale, avec clauses de droit applicables ci-dessous).
- **Allemand** (`CONDITIONS-UTILISATION_DE.md`) — inclut la clause BDSG/DSGVO sur la protection des données personnelles.
- **Anglais** (`CONDITIONS-UTILISATION_EN.md`) — inclut la clause de droit anglais/juridiction de Londres.
- **Espagnol** (`CONDITIONS-UTILISATION_ES.md`) — inclut la clause LOPDGDD/GDPR espagnole.
- **Italien** (`CONDITIONS-UTILISATION_IT.md`) — inclut la clause Codice Privacy/GDPR italienne.

**Clauses spécifiques par juridiction**

- **France** (RGPD / RGPD français) : Conformité au Règlement Général sur la Protection des Données (RGPD) et à la loi française `informatique et libertés`. Droit d'accès, de rectification, de suppression et d'opposition ; notification de violation dans les 72 heures.
- **Allemagne** (BDSG / DSGVO) : Traitement des données personnelles conformément à la DSGVO et au BDSG ; droit à l'information, rectification, effacement ; responsable du traitement doit tenir un registre des activités de traitement.
- **Espagne** (LOPDGDD / GDPR) : Traitement des données personnelles régi par le GDPR et la LOPDGDD ; droit à l'accès, rectification et suppression ; responsable du traitement doit avoir une politique de confidentialité.
- **Italie** (Codice Privacy / GDPR) : Traitement des données personnelles régi par le GDPR et le Codice in materia di protezione dei dati personali (D.Lgs. 196/2003) ; droit d'accès, rectification et cancellazione ; titolare del trattamento deve redigere un'informativa privacy.
- **Royaume-Uni / États-Unis** (common law) : Ce contrat est régi par le droit anglais. En cas de litige, la juridiction exclusive est les tribunaux compétents de Londres (Royaume-Uni). Le traitement des données personnelles doit respecter la loi applicable.
