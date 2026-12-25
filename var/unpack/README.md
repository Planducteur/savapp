# Dossier de Décompression sav.app (`/var/unpack/`)

Comme PrestaShop avec `/var/cache/` et ses répertoires temporaires d'extraction, sav.app utilise `/var/unpack/` pour :
- `/var/unpack/modules/<job_id>/` : zone de décompression sécurisée et d'inspection des archives `.zip` de modules avant installation dans `/modules/<technicalName>/`.
- `/var/unpack/project/<job_id>/` : zone de décompression des packages complets du projet (`savapp-*.zip`) avant déploiement dans `/install/`, `/modules/`, `/api/`, `/public/` et `/src/`.

Chaque archive est vérifiée (anti Zip-Slip, taille décompressée, présence de `manifest.json`) avant toute copie finale.
