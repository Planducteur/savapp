# Répertoire des Modules sav.app (Architecture type PrestaShop)

Chaque module sav.app réside dans son propre sous-répertoire `/modules/<technicalName>/` et contient un fichier `manifest.json` décrivant :

- `id` : identifiant unique du module (ex: `mod_loyalty_booster`)
- `technicalName` : nom technique dossier sans espace (ex: `savapp_loyalty_booster`)
- `name` : nom affiché dans le Back Office
- `version` : version semver (ex: `1.0.0`)
- `description` : description fonctionnelle
- `author` : auteur / éditeur
- `category` : `accounting` | `hardware` | `notification` | `security` | `compliance` | `custom`
- `hooks` : liste des points d'accroche (`actionTicketCreated`, `actionTicketStatusChanged`, `actionInvoiceIssued`, `actionPosSaleCompleted`, etc.)
- `config` : dictionnaire clé/valeur des paramètres configurables dans l'interface

## Installation via archive `.zip`

Vous pouvez importer n'importe quel module au format `<technicalName>.zip` directement depuis l'onglet **Modules** du Back Office.
L'archive `.zip` doit contenir `manifest.json` à la racine ou dans un dossier unique `<technicalName>/manifest.json`.
