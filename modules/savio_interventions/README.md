# Module `savapp_interventions` — Interventions Extérieures & Sur Site

Module autonome sav.app pour planifier, suivre et clôturer les interventions à domicile ou en entreprise :

- Planification de missions avec sélection/création rapide du client et synchronisation d'adresse
- Calcul automatique de la distance routière et des frais de déplacement depuis la boutique
- Liens GPS directs et suivi d'avancement des missions
- Transfert en un clic d'une intervention sur site vers un dossier Ticket SAV atelier

## Hooks enregistrés

- `displayInterventionsModule` : affichage de la vue dans la navigation principale
- `actionInterventionCreated` : déclenché à la création d'une mission
- `actionInterventionCompleted` : déclenché à la clôture d'une intervention
- `actionInterventionConvertedToTicket` : déclenché lors de la conversion en ticket SAV

## Configuration

Accessible depuis **Modules & Hooks → Interventions Extérieures & Sur Site → Configurer** :

- `defaultSlot` : créneau horaire par défaut lors de la planification
- `baseLaborFeeTTC` : forfait main-d'œuvre de base ajouté aux frais de déplacement (€ TTC)
- `defaultIntakeFeeTTC` : frais de prise en charge proposés par défaut lors d'un transfert SAV (€ TTC)
- `autoCalculateDistance` : active le calcul automatique de la distance routière
