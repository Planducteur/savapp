/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AppLanguage } from './types';

export type PhraseEntry = [string, string, string, string]; // [en, de, es, it]

/**
 * Exact French UI string -> [English, German, Spanish, Italian].
 * Powers automatic live translation across all views, modals, tables,
 * navigation items, settings, POS, inventory, tickets, and installer steps.
 */
export const PHRASE_MAP: Record<string, PhraseEntry> = {
  // === Navigation & Page Headers ===
  'Revenus': ['Revenue', 'Umsatz', 'Ingresos', 'Ricavi'],
  'Atelier & SAV': ['Workshop & Repair', 'Werkstatt & Service', 'Taller y SAT', 'Laboratorio e Assistenza'],
  'Atelier SAV': ['Repair Workshop', 'Reparaturwerkstatt', 'Taller SAT', 'Laboratorio Assistenza'],
  'Double Stock': ['Dual Stock', 'Doppellager', 'Doble Stock', 'Doppio Magazzino'],
  'Caisse Boutique': ['Shop POS', 'Ladencasse', 'Caja Tienda', 'Cassa Negozio'],
  'Factures': ['Invoices', 'Rechnungen', 'Facturas', 'Fatture'],
  'Devis': ['Quotes', 'Angebote', 'Presupuestos', 'Preventivi'],
  'Avoirs & Bons': ['Credit Notes & Vouchers', 'Gutschriften & Gutscheine', 'Abonos y Vales', 'Note di Credito e Buoni'],
  'Agenda & Planning': ['Calendar & Schedule', 'Kalender & Planung', 'Agenda y Planificación', 'Agenda e Pianificazione'],
  'Interventions Extérieures': ['On-Site Interventions', 'Außeneinsätze', 'Intervenciones Externas', 'Interventi Esterni'],
  'SAV & Garanties': ['Service & Warranties', 'Service & Garantien', 'SAT y Garantías', 'Assistenza e Garanzie'],
  'Rachat (Livre Police)': ['Buyback (Police Register)', 'Ankauf (Handelsbuch)', 'Recompra (Libro Policía)', 'Acquisto (Registro Polizia)'],
  'Clients': ['Customers', 'Kunden', 'Clientes', 'Clienti'],
  'Comptabilité': ['Accounting', 'Buchhaltung', 'Contabilidad', 'Contabilità'],
  'Synchronisation': ['Synchronization', 'Synchronisierung', 'Sincronización', 'Sincronizzazione'],
  'Paramètres Système': ['System Settings', 'Systemeinstellungen', 'Ajustes del Sistema', 'Impostazioni di Sistema'],
  'Paramètres Utilisateurs': ['User Settings', 'Benutzereinstellungen', 'Ajustes de Usuarios', 'Impostazioni Utenti'],
  'Base de Données': ['Database', 'Datenbank', 'Base de Datos', 'Database'],
  'Modules': ['Modules', 'Module', 'Módulos', 'Moduli'],
  'Mises à jour & Sécurité': ['Updates & Security', 'Updates & Sicherheit', 'Actualizaciones y Seguridad', 'Aggiornamenti e Sicurezza'],
  'Gestion Atelier & SAV': ['Workshop & Service Management', 'Werkstatt- & Serviceverwaltung', 'Gestión de Taller y SAT', 'Gestione Laboratorio e Assistenza'],
  'Retour à l\'Atelier SAV': ['Back to Workshop', 'Zurück zur Werkstatt', 'Volver al Taller', 'Torna al Laboratorio'],

  // === Sidebar Groups ===
  'GÉNÉRAL': ['GENERAL', 'ALLGEMEIN', 'GENERAL', 'GENERALE'],
  'OPÉRATIONS': ['OPERATIONS', 'BETRIEB', 'OPERACIONES', 'OPERAZIONI'],
  'ADMINISTRATION': ['ADMINISTRATION', 'VERWALTUNG', 'ADMINISTRACIÓN', 'AMMINISTRAZIONE'],
  'Principal': ['Main', 'Hauptmenü', 'Principal', 'Principale'],
  'Commerce': ['Sales', 'Verkauf', 'Comercio', 'Vendite'],
  'Opérations': ['Operations', 'Betrieb', 'Operaciones', 'Operazioni'],
  'Administration': ['Administration', 'Verwaltung', 'Administración', 'Amministrazione'],
  'Système': ['System', 'System', 'Sistema', 'Sistema'],
  'Réduire le menu': ['Collapse menu', 'Menü einklappen', 'Contraer menú', 'Comprimi menu'],
  'Masquer le menu de navigation': ['Hide navigation menu', 'Navigationsmenü ausblenden', 'Ocultar menú de navegación', 'Nascondi menu di navigazione'],
  'Afficher le menu de navigation': ['Show navigation menu', 'Navigationsmenü anzeigen', 'Mostrar menú de navegación', 'Mostra menu di navigazione'],

  // === Common Actions & Buttons ===
  'Enregistrer': ['Save', 'Speichern', 'Guardar', 'Salva'],
  'Sauvegarder': ['Save', 'Speichern', 'Guardar', 'Salva'],
  'Annuler': ['Cancel', 'Abbrechen', 'Cancelar', 'Annulla'],
  'Fermer': ['Close', 'Schließen', 'Cerrar', 'Chiudi'],
  'Supprimer': ['Delete', 'Löschen', 'Eliminar', 'Elimina'],
  'Modifier': ['Edit', 'Bearbeiten', 'Editar', 'Modifica'],
  'Ajouter': ['Add', 'Hinzufügen', 'Añadir', 'Aggiungi'],
  'Créer': ['Create', 'Erstellen', 'Crear', 'Crea'],
  'Nouveau': ['New', 'Neu', 'Nuevo', 'Nuovo'],
  'Nouvelle': ['New', 'Neu', 'Nueva', 'Nuova'],
  'Rechercher': ['Search', 'Suchen', 'Buscar', 'Cerca'],
  'Filtrer': ['Filter', 'Filtern', 'Filtrar', 'Filtra'],
  'Réinitialiser': ['Reset', 'Zurücksetzen', 'Restablecer', 'Reimposta'],
  'Actualiser': ['Refresh', 'Aktualisieren', 'Actualizar', 'Aggiorna'],
  'Revérifier': ['Re-check', 'Erneut prüfen', 'Volver a comprobar', 'Ricontrolla'],
  'Valider': ['Validate', 'Bestätigen', 'Validar', 'Convalida'],
  'Confirmer': ['Confirm', 'Bestätigen', 'Confirmar', 'Conferma'],
  'Continuer': ['Continue', 'Weiter', 'Continuar', 'Continua'],
  'Retour': ['Back', 'Zurück', 'Atrás', 'Indietro'],
  'Suivant': ['Next', 'Weiter', 'Siguiente', 'Avanti'],
  'Précédent': ['Previous', 'Zurück', 'Anterior', 'Precedente'],
  'Terminer': ['Finish', 'Fertigstellen', 'Finalizar', 'Termina'],
  'Imprimer': ['Print', 'Drucken', 'Imprimir', 'Stampa'],
  'Télécharger': ['Download', 'Herunterladen', 'Descargar', 'Scarica'],
  'Exporter': ['Export', 'Exportieren', 'Exportar', 'Esporta'],
  'Importer': ['Import', 'Importieren', 'Importar', 'Importa'],
  'Envoyer': ['Send', 'Senden', 'Enviar', 'Invia'],
  'Copier': ['Copy', 'Kopieren', 'Copiar', 'Copia'],
  'Voir': ['View', 'Ansehen', 'Ver', 'Visualizza'],
  'Détails': ['Details', 'Details', 'Detalles', 'Dettagli'],
  'Actions': ['Actions', 'Aktionen', 'Acciones', 'Azioni'],
  'Téléverser une image': ['Upload image', 'Bild hochladen', 'Subir imagen', 'Carica immagine'],
  'Changer le logo': ['Change logo', 'Logo ändern', 'Cambiar logo', 'Cambia logo'],
  'Vérifier': ['Verify', 'Prüfen', 'Verificar', 'Verifica'],
  'Activer': ['Enable', 'Aktivieren', 'Activar', 'Attiva'],
  'Désactiver': ['Disable', 'Deaktivieren', 'Desactivar', 'Disattiva'],
  'Installer': ['Install', 'Installieren', 'Instalar', 'Installa'],
  'Désinstaller': ['Uninstall', 'Deinstallieren', 'Desinstalar', 'Disinstalla'],
  'Déverrouiller': ['Unlock', 'Entsperren', 'Desbloquear', 'Sblocca'],
  'Verrouiller': ['Lock', 'Sperren', 'Bloquear', 'Blocca'],
  'Verrouillé': ['Locked', 'Gesperrt', 'Bloqueado', 'Bloccato'],
  'Non verrouillé': ['Unlocked', 'Entsperrt', 'Desbloqueado', 'Sbloccato'],
  'Connecter': ['Connect', 'Verbinden', 'Conectar', 'Connetti'],
  'Déconnecter': ['Disconnect', 'Trennen', 'Desconectar', 'Disconnetti'],
  'Déconnexion': ['Sign out', 'Abmelden', 'Cerrar sesión', 'Esci'],
  'Se déconnecter': ['Sign out', 'Abmelden', 'Cerrar sesión', 'Esci'],
  'Connexion': ['Sign in', 'Anmelden', 'Iniciar sesión', 'Accedi'],
  'Se connecter': ['Sign in', 'Anmelden', 'Iniciar sesión', 'Accedi'],
  'Oui': ['Yes', 'Ja', 'Sí', 'Sì'],
  'Non': ['No', 'Nein', 'No', 'No'],
  'Tous': ['All', 'Alle', 'Todos', 'Tutti'],
  'Toutes': ['All', 'Alle', 'Todas', 'Tutte'],
  'Aucun': ['None', 'Keine', 'Ninguno', 'Nessuno'],
  'Aucune': ['None', 'Keine', 'Ninguna', 'Nessuna'],
  'Tout': ['All', 'Alles', 'Todo', 'Tutto'],
  'Optionnel': ['Optional', 'Optional', 'Opcional', 'Opzionale'],
  'Obligatoire': ['Required', 'Erforderlich', 'Obligatorio', 'Obbligatorio'],
  'Actif': ['Active', 'Aktiv', 'Activo', 'Attivo'],
  'Active': ['Active', 'Aktiv', 'Activa', 'Attiva'],
  'Inactif': ['Inactive', 'Inaktiv', 'Inactivo', 'Inattivo'],
  'Inactive': ['Inactive', 'Inaktiv', 'Inactiva', 'Inattiva'],
  'Activé': ['Enabled', 'Aktiviert', 'Activado', 'Attivato'],
  'Désactivé': ['Disabled', 'Deaktiviert', 'Desactivado', 'Disattivato'],
  'Disponible': ['Available', 'Verfügbar', 'Disponible', 'Disponibile'],
  'Indisponible': ['Unavailable', 'Nicht verfügbar', 'No disponible', 'Non disponibile'],
  'Chargement...': ['Loading...', 'Laden...', 'Cargando...', 'Caricamento...'],
  'Chargement de l\'espace sav.app...': ['Loading SAV.APP workspace...', 'SAV.APP-Arbeitsbereich wird geladen...', 'Cargando espacio SAV.APP...', 'Caricamento area SAV.APP...'],
  'Enregistrement...': ['Saving...', 'Speichern...', 'Guardando...', 'Salvataggio...'],
  'Écran client': ['Customer display', 'Kundenbildschirm', 'Pantalla cliente', 'Schermo cliente'],
  'Afficher sur tablette': ['Open customer screen', 'Kundendisplay öffnen', 'Abrir pantalla cliente', 'Apri schermo cliente'],
  'Langue de l\'application': ['Application language', 'Sprache der Anwendung', 'Idioma de la aplicación', "Lingua dell'applicazione"],
  'Choisissez la langue de l\'interface (instantané et synchronisé).': ['Choose the interface language (instant and synced).', 'Wählen Sie die Oberflächensprache (sofort und synchronisiert).', 'Elija el idioma de la interfaz (instantáneo y sincronizado).', "Scegli la lingua dell'interfaccia (istantanea e sincronizzata)."],

  // === Roles ===
  'Administrateur': ['Administrator', 'Administrator', 'Administrador', 'Amministratore'],
  'Technicien': ['Technician', 'Techniker', 'Técnico', 'Tecnico'],
  'Réceptionniste': ['Receptionist', 'Empfang', 'Recepcionista', 'Receptionist'],

  // === Login & Auth ===
  'Espace privé — Authentification requise': ['Private workspace — Authentication required', 'Privater Bereich — Anmeldung erforderlich', 'Espacio privado — Autenticación requerida', 'Area privata — Autenticazione richiesta'],
  'Vérification double authentification (TOTP / Code de secours)': ['Two-factor verification (TOTP / Recovery code)', 'Zwei-Faktor-Prüfung (TOTP / Wiederherstellungscode)', 'Verificación en dos pasos (TOTP / Código de respaldo)', 'Verifica a due fattori (TOTP / Codice di recupero)'],
  'Connexion sans mot de passe via lien unique par e-mail': ['Passwordless login via single-use email link', 'Passwortlose Anmeldung per Einmal-Link per E-Mail', 'Inicio sin contraseña mediante enlace único por correo', 'Accesso senza password tramite link monouso via email'],
  'Demande de réinitialisation de mot de passe': ['Password reset request', 'Anfrage zum Zurücksetzen des Passworts', 'Solicitud de restablecimiento de contraseña', 'Richiesta di reimpostazione password'],
  'Définition du nouveau mot de passe': ['Set new password', 'Neues Passwort festlegen', 'Definir nueva contraseña', 'Imposta nuova password'],
  'Adresse e-mail': ['Email address', 'E-Mail-Adresse', 'Correo electrónico', 'Indirizzo email'],
  'Adresse email': ['Email address', 'E-Mail-Adresse', 'Correo electrónico', 'Indirizzo email'],
  'Mot de passe': ['Password', 'Passwort', 'Contraseña', 'Password'],
  'Confirmer le mot de passe': ['Confirm password', 'Passwort bestätigen', 'Confirmar contraseña', 'Conferma password'],
  'Nouveau mot de passe': ['New password', 'Neues Passwort', 'Nueva contraseña', 'Nuova password'],
  'Mot de passe oublié ?': ['Forgot password?', 'Passwort vergessen?', '¿Olvidó su contraseña?', 'Password dimenticata?'],
  'Connexion avec Passkey': ['Sign in with Passkey', 'Mit Passkey anmelden', 'Iniciar sesión con Passkey', 'Accedi con Passkey'],
  'Se connecter avec une Passkey': ['Sign in with a Passkey', 'Mit einem Passkey anmelden', 'Iniciar sesión con una Passkey', 'Accedi con una Passkey'],
  'Lien magique par e-mail': ['Email magic link', 'Magic-Link per E-Mail', 'Enlace mágico por correo', 'Link magico via email'],
  'Retour à la connexion': ['Back to login', 'Zurück zur Anmeldung', 'Volver al inicio de sesión', 'Torna al login'],
  'Ou avec identifiants': ['Or with credentials', 'Oder mit Zugangsdaten', 'O con credenciales', 'O con credenziali'],

  // === Common Table / Form Labels ===
  'Nom': ['Name', 'Name', 'Nombre', 'Nome'],
  'Prénom': ['First name', 'Vorname', 'Nombre', 'Nome'],
  'Client': ['Customer', 'Kunde', 'Cliente', 'Cliente'],
  'Appareil': ['Device', 'Gerät', 'Dispositivo', 'Dispositivo'],
  'Marque': ['Brand', 'Marke', 'Marca', 'Marca'],
  'Modèle': ['Model', 'Modell', 'Modelo', 'Modello'],
  'Numéro de Série / IMEI': ['Serial Number / IMEI', 'Seriennummer / IMEI', 'Número de Serie / IMEI', 'Numero di Serie / IMEI'],
  'État': ['Condition', 'Zustand', 'Estado', 'Condizione'],
  'Statut': ['Status', 'Status', 'Estado', 'Stato'],
  'Priorité': ['Priority', 'Priorität', 'Prioridad', 'Priorità'],
  'Date': ['Date', 'Datum', 'Fecha', 'Data'],
  'Heure': ['Time', 'Uhrzeit', 'Hora', 'Ora'],
  'Créneau Horaire': ['Time Slot', 'Zeitfenster', 'Franja Horaria', 'Fascia Oraria'],
  'Adresse': ['Address', 'Adresse', 'Dirección', 'Indirizzo'],
  'Code postal': ['Postal code', 'Postleitzahl', 'Código postal', 'Codice postale'],
  'Ville': ['City', 'Stadt', 'Ciudad', 'Città'],
  'Téléphone': ['Phone', 'Telefon', 'Teléfono', 'Telefono'],
  'Email': ['Email', 'E-Mail', 'Correo', 'Email'],
  'Description': ['Description', 'Beschreibung', 'Descripción', 'Descrizione'],
  'Notes': ['Notes', 'Notizen', 'Notas', 'Note'],
  'Commentaire': ['Comment', 'Kommentar', 'Comentario', 'Commento'],
  'Catégorie': ['Category', 'Kategorie', 'Categoría', 'Categoria'],
  'Quantité': ['Quantity', 'Menge', 'Cantidad', 'Quantità'],
  'Qté': ['Qty', 'Menge', 'Cant.', 'Qtà'],
  'Stock': ['Stock', 'Bestand', 'Stock', 'Giacenza'],
  'En Stock': ['In Stock', 'Auf Lager', 'En Stock', 'Disponibile'],
  'Rupture': ['Out of stock', 'Nicht vorrätig', 'Sin stock', 'Esaurito'],
  'Stock faible': ['Low stock', 'Niedriger Bestand', 'Stock bajo', 'Scorta bassa'],
  'Prix': ['Price', 'Preis', 'Precio', 'Prezzo'],
  'Prix Achat': ['Purchase Price', 'Einkaufspreis', 'Precio de Compra', 'Prezzo di Acquisto'],
  'Prix Achat HT (€)': ['Purchase Price excl. VAT (€)', 'Einkaufspreis netto (€)', 'Precio Compra sin IVA (€)', 'Prezzo Acquisto netto (€)'],
  'Prix Achat TTC (€)': ['Purchase Price incl. VAT (€)', 'Einkaufspreis brutto (€)', 'Precio Compra con IVA (€)', 'Prezzo Acquisto lordo (€)'],
  'Prix Vente HT (€)': ['Sale Price excl. VAT (€)', 'Verkaufspreis netto (€)', 'Precio Venta sin IVA (€)', 'Prezzo Vendita netto (€)'],
  'Prix Vente TTC (€)': ['Sale Price incl. VAT (€)', 'Verkaufspreis brutto (€)', 'Precio Venta con IVA (€)', 'Prezzo Vendita lordo (€)'],
  'Montant HT (€)': ['Amount excl. VAT (€)', 'Betrag netto (€)', 'Importe sin IVA (€)', 'Importo netto (€)'],
  'Montant HT': ['Amount excl. VAT', 'Betrag netto', 'Importe sin IVA', 'Importo netto'],
  'Montant TTC': ['Total incl. VAT', 'Betrag brutto', 'Importe con IVA', 'Importo lordo'],
  'Taux TVA': ['VAT Rate', 'MwSt.-Satz', 'Tipo IVA', 'Aliquota IVA'],
  'TVA': ['VAT', 'MwSt.', 'IVA', 'IVA'],
  'Total': ['Total', 'Gesamt', 'Total', 'Totale'],
  'Total HT': ['Subtotal excl. VAT', 'Zwischensumme netto', 'Total sin IVA', 'Totale netto'],
  'Total TTC': ['Total incl. VAT', 'Gesamtbetrag brutto', 'Total con IVA', 'Totale lordo'],
  'Remise': ['Discount', 'Rabatt', 'Descuento', 'Sconto'],
  'Marge': ['Margin', 'Marge', 'Margen', 'Margine'],
  'Paiement': ['Payment', 'Zahlung', 'Pago', 'Pagamento'],
  'Mode de paiement': ['Payment method', 'Zahlungsart', 'Método de pago', 'Metodo di pagamento'],
  'Espèces': ['Cash', 'Bargeld', 'Efectivo', 'Contanti'],
  'Carte': ['Card', 'Karte', 'Tarjeta', 'Carta'],
  'Carte bancaire': ['Bank Card', 'Kartenzahlung', 'Tarjeta bancaria', 'Carta bancaria'],
  'Chèque': ['Check', 'Scheck', 'Cheque', 'Assegno'],
  'Virement': ['Bank transfer', 'Überweisung', 'Transferencia', 'Bonifico'],
  'Financé': ['Financed', 'Finanziert', 'Financiado', 'Finanziato'],
  'Autre': ['Other', 'Andere', 'Otro', 'Altro'],
  'Auto': ['Auto', 'Auto', 'Auto', 'Auto'],
  'Payé': ['Paid', 'Bezahlt', 'Pagado', 'Pagato'],
  'Payée': ['Paid', 'Bezahlt', 'Pagada', 'Pagata'],
  'Impayé': ['Unpaid', 'Unbezahlt', 'Impagado', 'Non pagato'],
  'Impayée': ['Unpaid', 'Unbezahlt', 'Impagada', 'Non pagata'],
  'En attente': ['Pending', 'Ausstehend', 'Pendiente', 'In attesa'],
  'Validé': ['Validated', 'Bestätigt', 'Validado', 'Convalidato'],
  'Accepté': ['Accepted', 'Akzeptiert', 'Aceptado', 'Accettato'],
  'Refusé': ['Refused', 'Abgelehnt', 'Rechazado', 'Rifiutato'],
  'Annulé': ['Cancelled', 'Storniert', 'Cancelado', 'Annullato'],
  'Terminé': ['Completed', 'Abgeschlossen', 'Completado', 'Completato'],
  'Clôturé': ['Closed', 'Geschlossen', 'Cerrado', 'Chiuso'],
  'En cours': ['In progress', 'In Bearbeitung', 'En curso', 'In corso'],
  'Ouvert': ['Open', 'Offen', 'Abierto', 'Aperto'],
  'Ouverte': ['Open', 'Offen', 'Abierta', 'Aperta'],
  'Fermé': ['Closed', 'Geschlossen', 'Cerrado', 'Chiuso'],
  'Fermée': ['Closed', 'Geschlossen', 'Cerrada', 'Chiusa'],

  // === Tickets / Workshop ===
  'Nouveau Dossier': ['New Ticket', 'Neuer Auftrag', 'Nuevo Expediente', 'Nuova Pratica'],
  'Nouveau Dossier SAV': ['New Repair Ticket', 'Neuer Reparaturauftrag', 'Nuevo Expediente SAT', 'Nuova Pratica Assistenza'],
  'Diagnostic': ['Diagnosis', 'Diagnose', 'Diagnóstico', 'Diagnosi'],
  'En diagnostic': ['Diagnosing', 'In Diagnose', 'En diagnóstico', 'In diagnosi'],
  'En réparation': ['In repair', 'In Reparatur', 'En reparación', 'In riparazione'],
  'En attente pièce': ['Awaiting part', 'Wartet auf Ersatzteil', 'Esperando pieza', 'In attesa ricambio'],
  'Prêt': ['Ready', 'Fertig', 'Listo', 'Pronto'],
  'Restitué': ['Returned', 'Abgeholt', 'Entregado', 'Restituito'],
  'Livré': ['Delivered', 'Geliefert', 'Entregado', 'Consegnato'],
  'Liste': ['List', 'Liste', 'Lista', 'Elenco'],
  'Kanban': ['Kanban', 'Kanban', 'Kanban', 'Kanban'],
  'Panne / Symptôme': ['Fault / Symptom', 'Fehler / Symptom', 'Avería / Síntoma', 'Guasto / Sintomo'],
  'Devis en attente': ['Pending quote', 'Angebot ausstehend', 'Presupuesto pendiente', 'Preventivo in attesa'],
  'Pièces atelier': ['Workshop parts', 'Werkstattersatzteile', 'Piezas de taller', 'Ricambi laboratorio'],
  'Produits boutique': ['Shop products', 'Shop-Produkte', 'Productos de tienda', 'Prodotti negozio'],
  'Nouvel Article': ['New Item', 'Neuer Artikel', 'Nuevo Artículo', 'Nuovo Articolo'],
  'Réapprovisionnement': ['Replenishment', 'Nachbestellung', 'Reposición', 'Riassortimento'],
  'Mouvements de stock': ['Stock movements', 'Lagerbewegungen', 'Movimientos de stock', 'Movimenti magazzino'],
  'Valorisation': ['Valuation', 'Bewertung', 'Valoración', 'Valorizzazione'],

  // === POS ===
  'Fond de caisse d\'ouverture (€)': ['Opening cash float (€)', 'Anfangskassenbestand (€)', 'Fondo de caja inicial (€)', 'Fondo cassa iniziale (€)'],
  'Ouvrir la caisse': ['Open register', 'Kasse öffnen', 'Abrir caja', 'Apri cassa'],
  'Clôturer la caisse': ['Close register', 'Kasse abschließen', 'Cerrar caja', 'Chiudi cassa'],
  'Panier': ['Cart', 'Warenkorb', 'Carrito', 'Carrello'],
  'Panier vide': ['Empty cart', 'Warenkorb leer', 'Carrito vacío', 'Carrello vuoto'],
  'Encaisser': ['Checkout', 'Kassieren', 'Cobrar', 'Incassa'],
  'Mettre en attente': ['Hold cart', 'Parken', 'Poner en espera', 'Metti in attesa'],
  'Paniers en attente': ['Held carts', 'Geparkte Körbe', 'Carritos en espera', 'Carrelli in attesa'],
  'Historique des ventes': ['Sales history', 'Verkaufshistorie', 'Historial de ventas', 'Storico vendite'],
  'Rapport Z': ['Z-Report', 'Z-Bericht', 'Informe Z', 'Rapporto Z'],
  'Ticket de caisse': ['Receipt', 'Kassenbon', 'Ticket', 'Scontrino'],
  'Rendu monnaie': ['Change due', 'Rückgeld', 'Cambio', 'Resto'],
  'Espèces reçues': ['Cash received', 'Erhaltenes Bargeld', 'Efectivo recibido', 'Contanti ricevuti'],

  // === Police Register & Operations ===
  'Imprimer Registre': ['Print Register', 'Buch drucken', 'Imprimir Registro', 'Stampa Registro'],
  '+ Nouveau Rachat': ['+ New Buyback', '+ Neuer Ankauf', '+ Nueva Recompra', '+ Nuovo Acquisto'],
  'Mettre en vente': ['List for sale', 'Zum Verkauf einstellen', 'Poner en venta', 'Metti in vendita'],
  'Vendu': ['Sold', 'Verkauft', 'Vendido', 'Venduto'],
  'Certificat': ['Certificate', 'Zertifikat', 'Certificado', 'Certificato'],
  'N° Ordre': ['Entry #', 'Nr.', 'N.º Orden', 'N. Ordine'],
  'Date Rachat': ['Buyback Date', 'Ankaufdatum', 'Fecha Recompra', 'Data Acquisto'],
  'Identité Vendeur': ['Seller Identity', 'Verkäuferidentität', 'Identidad Vendedor', 'Identità Venditore'],
  'Pièce d\'Identité': ['ID Document', 'Ausweisdokument', 'Documento Identidad', 'Documento Identità'],
  'Description de l\'Objet': ['Item Description', 'Artikelbeschreibung', 'Descripción del Objeto', "Descrizione dell'Oggetto"],
  'Règlement Légal': ['Payment Method', 'Zahlungsart', 'Pago Legal', 'Pagamento Legale'],
  'Statut / Sortie': ['Status / Exit', 'Status / Ausgang', 'Estado / Salida', 'Stato / Uscita'],
  'Kilomètres & Frais de déplacement': ['Distance & Travel Fee', 'Kilometer & Anfahrtskosten', 'Kilómetros y Desplazamiento', 'Chilometri e Spese Trasferta'],
  'Recalculer': ['Recalculate', 'Neu berechnen', 'Recalcular', 'Ricalcola'],
  'Distance (km)': ['Distance (km)', 'Entfernung (km)', 'Distancia (km)', 'Distanza (km)'],
  'Frais de déplacement (€ TTC)': ['Travel fee (€ incl. VAT)', 'Anfahrtskosten (€ brutto)', 'Gastos desplazamiento (€ IVA inc.)', 'Spese trasferta (€ IVA inc.)'],

  // === Dashboard ===
  'Chiffre d\'affaires': ['Revenue', 'Umsatz', 'Facturación', 'Fatturato'],
  'Aujourd\'hui': ['Today', 'Heute', 'Hoy', 'Oggi'],
  'Cette semaine': ['This week', 'Diese Woche', 'Esta semana', 'Questa settimana'],
  'Ce mois': ['This month', 'Dieser Monat', 'Este mes', 'Questo mese'],
  'Cette année': ['This year', 'Dieses Jahr', 'Este año', "Quest'anno"],
  'Bénéfice': ['Profit', 'Gewinn', 'Beneficio', 'Profitto'],
  'Dépenses': ['Expenses', 'Ausgaben', 'Gastos', 'Spese'],
  'Paniers moyens': ['Average basket', 'Durchschnittsbon', 'Ticket medio', 'Scontrino medio'],
  'Factures émises': ['Issued invoices', 'Ausgestellte Rechnungen', 'Facturas emitidas', 'Fatture emesse'],

  // === Installer Steps & Messages ===
  'Étapes d\'Installation': ['Installation Steps', 'Installationsschritte', 'Pasos de Instalación', 'Fasi di Installazione'],
  '1. Langue & Licence': ['1. Language & License', '1. Sprache & Lizenz', '1. Idioma y Licencia', '1. Lingua e Licenza'],
  '1. Bienvenue & Licence': ['1. Welcome & License', '1. Willkommen & Lizenz', '1. Bienvenida y Licencia', '1. Benvenuto e Licenza'],
  '2. Prérequis Système': ['2. System Requirements', '2. Systemanforderungen', '2. Requisitos del Sistema', '2. Requisiti di Sistema'],
  '3. Base de Données': ['3. Database', '3. Datenbank', '3. Base de Datos', '3. Database'],
  '4. Atelier, Logo & Paiements': ['4. Shop, Logo & Payments', '4. Werkstatt, Logo & Zahlungen', '4. Taller, Logo y Pagos', '4. Laboratorio, Logo e Pagamenti'],
  '5. Compte Administrateur': ['5. Administrator Account', '5. Administratorkonto', '5. Cuenta Administrador', '5. Account Amministratore'],
  '6. Installation': ['6. Installation', '6. Installation', '6. Instalación', '6. Installazione'],
  '7. Terminé': ['7. Finished', '7. Fertig', '7. Finalizado', '7. Completato'],
  'Vérification des Prérequis Réels': ['Live System Requirements Check', 'Prüfung der Systemanforderungen', 'Verificación de Requisitos Reales', 'Verifica dei Requisiti Reali'],
  'Contrôle en direct du serveur, des pilotes SQL et de votre navigateur.': ['Real-time check of the server, SQL drivers, and your browser.', 'Live-Prüfung des Servers, der SQL-Treiber und Ihres Browsers.', 'Comprobación en directo del servidor, controladores SQL y navegador.', 'Controllo in tempo reale del server, dei driver SQL e del browser.'],
  'Serveur API & Runtime PHP': ['API Server & PHP Runtime', 'API-Server & PHP-Laufzeit', 'Servidor API y Runtime PHP', 'Server API e Runtime PHP'],
  'Pilotes SQL (PDO MySQL / MariaDB)': ['SQL Drivers (PDO MySQL / MariaDB)', 'SQL-Treiber (PDO MySQL / MariaDB)', 'Controladores SQL (PDO MySQL / MariaDB)', 'Driver SQL (PDO MySQL / MariaDB)'],
  'Cryptographie & Transport sécurisé': ['Cryptography & Secure Transport', 'Kryptografie & sicherer Transport', 'Criptografía y Transporte seguro', 'Crittografia e Trasporto sicuro'],
  'Journaux & cache serveur (/var/logs, /var/cache)': ['Server logs & cache (/var/logs, /var/cache)', 'Server-Logs & Cache (/var/logs, /var/cache)', 'Registros y caché del servidor (/var/logs, /var/cache)', 'Log e cache del server (/var/logs, /var/cache)'],
  'Passkeys FIDO2 / WebAuthn (Optionnel)': ['FIDO2 / WebAuthn Passkeys (Optional)', 'FIDO2 / WebAuthn Passkeys (Optional)', 'Passkeys FIDO2 / WebAuthn (Opcional)', 'Passkey FIDO2 / WebAuthn (Opzionale)'],
  'Écriture vérifiée': ['Write access verified', 'Schreibzugriff geprüft', 'Escritura verificada', 'Scrittura verificata'],
  'Contexte HTTP non sécurisé': ['Insecure HTTP context', 'Unsicherer HTTP-Kontext', 'Contexto HTTP no seguro', 'Contesto HTTP non sicuro'],
  'Non supporté (mot de passe actif)': ['Not supported (password enabled)', 'Nicht unterstützt (Passwort aktiv)', 'No compatible (contraseña activa)', 'Non supportato (password attiva)'],
  'Configurer la Base de Données': ['Configure Database', 'Datenbank konfigurieren', 'Configurar Base de Datos', 'Configura Database'],
  'Continuer vers les Prérequis': ['Continue to Requirements', 'Weiter zu den Anforderungen', 'Continuar a los Requisitos', 'Continua verso i Requisiti'],
  'Tester la connexion': ['Test connection', 'Verbindung testen', 'Probar conexión', 'Testa connessione'],
  'Connexion réussie': ['Connection successful', 'Verbindung erfolgreich', 'Conexión exitosa', 'Connessione riuscita'],
  'Accéder à la Page de Connexion (Login)': ['Go to Login Page', 'Zur Anmeldeseite', 'Ir a la Página de Inicio de Sesión', 'Vai alla Pagina di Accesso'],
  'Continuer vers l\'Atelier': ['Continue to Shop Setup', 'Weiter zur Werkstatt', 'Continuar al Taller', 'Continua al Laboratorio'],
  'Continuer vers le Compte Admin': ['Continue to Admin Account', 'Weiter zum Admin-Konto', 'Continuar a la Cuenta Admin', 'Continua all’Account Admin'],
  'Lancer l\'installation': ['Start installation', 'Installation starten', 'Iniciar instalación', 'Avvia installazione'],
  'Requis : PHP >= 8.0': ['Required: PHP >= 8.0', 'Erforderlich: PHP >= 8.0', 'Requerido: PHP >= 8.0', 'Richiesto: PHP >= 8.0'],
  'Requis : Extension pdo_mysql chargée': ['Required: pdo_mysql extension loaded', 'Erforderlich: pdo_mysql-Erweiterung geladen', 'Requerido: Extensión pdo_mysql cargada', 'Richiesto: Estensione pdo_mysql caricata'],
  'Requis : SHA-256 / scrypt & HTTPS': ['Required: SHA-256 / scrypt & HTTPS', 'Erforderlich: SHA-256 / scrypt & HTTPS', 'Requerido: SHA-256 / scrypt y HTTPS', 'Richiesto: SHA-256 / scrypt e HTTPS'],
  'Requis : Droits écriture R/W': ['Required: R/W permissions', 'Erforderlich: Lese-/Schreibrechte', 'Requerido: Permisos lectura/escritura', 'Richiesto: Permessi lettura/scrittura'],
  'Requis : Support navigateur': ['Required: Browser support', 'Erforderlich: Browser-Unterstützung', 'Requerido: Soporte del navegador', 'Richiesto: Supporto browser'],
  'PHP >= 8.0 (Actif)': ['PHP >= 8.0 (Active)', 'PHP >= 8.0 (Aktiv)', 'PHP >= 8.0 (Activo)', 'PHP >= 8.0 (Attivo)'],
  'MySQL prêts': ['MySQL ready', 'MySQL bereit', 'MySQL listo', 'MySQL pronto'],

  // === Settings & Security ===
  'Nom commercial / Raison sociale *': ['Business name / Legal name *', 'Firmenname / Rechtsname *', 'Nombre comercial / Razón social *', 'Nome commerciale / Ragione sociale *'],
  'Forme juridique & Capital': ['Legal form & Capital', 'Rechtsform & Kapital', 'Forma jurídica y Capital', 'Forma giuridica e Capitale'],
  'Email de contact atelier *': ['Workshop contact email *', 'Kontakt-E-Mail Werkstatt *', 'Correo de contacto del taller *', 'Email di contatto laboratorio *'],
  'Téléphone standard *': ['Main phone *', 'Haupttelefon *', 'Teléfono principal *', 'Telefono principale *'],
  'Dispositifs de Sécurité & Règles .htaccess': ['Security Controls & .htaccess Rules', 'Sicherheitsmaßnahmen & .htaccess-Regeln', 'Medidas de Seguridad y Reglas .htaccess', 'Dispositivi di Sicurezza e Regole .htaccess'],
  'Protection des répertoires sensibles, jetons CSRF HMAC, anti brute-force et RBAC': ['Protection of sensitive directories, HMAC CSRF tokens, anti-brute-force and RBAC', 'Schutz sensibler Verzeichnisse, HMAC-CSRF-Tokens, Brute-Force-Schutz und RBAC', 'Protección de directorios sensibles, tokens CSRF HMAC, anti fuerza bruta y RBAC', 'Protezione directory sensibili, token CSRF HMAC, anti brute-force e RBAC'],
  'Protection .htaccess (/config, /var, /install/sql, /server)': ['.htaccess Protection (/config, /var, /install/sql, /server)', '.htaccess-Schutz (/config, /var, /install/sql, /server)', 'Protección .htaccess (/config, /var, /install/sql, /server)', 'Protezione .htaccess (/config, /var, /install/sql, /server)'],
  'Règles actives': ['Rules active', 'Regeln aktiv', 'Reglas activas', 'Regole attive'],
  'Compression HTTP (Brotli / Gzip)': ['HTTP Compression (Brotli / Gzip)', 'HTTP-Komprimierung (Brotli / Gzip)', 'Compresión HTTP (Brotli / Gzip)', 'Compressione HTTP (Brotli / Gzip)'],
  'Jetons CSRF liés à la session (X-CSRF-Token)': ['Session-bound CSRF tokens (X-CSRF-Token)', 'Sitzungsgebundene CSRF-Tokens (X-CSRF-Token)', 'Tokens CSRF vinculados a la sesión (X-CSRF-Token)', 'Token CSRF legati alla sessione (X-CSRF-Token)'],
  'Contrôle d\'accès par rôle (RBAC)': ['Role-Based Access Control (RBAC)', 'Rollenbasierte Zugriffskontrolle (RBAC)', 'Control de acceso por rol (RBAC)', 'Controllo accessi basato sui ruoli (RBAC)'],
  'Anti brute-force & limitation de débit par IP': ['Anti-brute-force & IP rate limiting', 'Brute-Force-Schutz & IP-Ratenbegrenzung', 'Anti fuerza bruta y límite por IP', 'Anti brute-force e limite per IP'],
  'Verrouillage installeur (/var/install.lock)': ['Installer lock (/var/install.lock)', 'Installer-Sperre (/var/install.lock)', 'Bloqueo del instalador (/var/install.lock)', 'Blocco installer (/var/install.lock)'],
  'En-têtes HTTP de sécurité (CSP frame-ancestors, Nosniff, Referrer)': ['Security HTTP headers (CSP frame-ancestors, Nosniff, Referrer)', 'HTTP-Sicherheitsheader (CSP frame-ancestors, Nosniff, Referrer)', 'Cabeceras HTTP de seguridad (CSP frame-ancestors, Nosniff, Referrer)', 'Header HTTP di sicurezza (CSP frame-ancestors, Nosniff, Referrer)'],
  'Appliqués': ['Applied', 'Angewendet', 'Aplicados', 'Applicati'],
  'Chiffrement & Transport HTTPS (Protection CSRF & cookies HttpOnly)': ['HTTPS Encryption & Transport (CSRF protection & HttpOnly cookies)', 'HTTPS-Verschlüsselung & Transport (CSRF-Schutz & HttpOnly-Cookies)', 'Cifrado y Transporte HTTPS (Protección CSRF y cookies HttpOnly)', 'Crittografia e Trasporto HTTPS (Protezione CSRF e cookie HttpOnly)'],
  'HTTP local': ['Local HTTP', 'Lokales HTTP', 'HTTP local', 'HTTP locale'],
  'Audit NF525 & Chaîne d\'intégrité (Scellement SHA-256 déterministe Art. 286 CGI)': ['NF525 Audit & Integrity Chain (SHA-256 sealing)', 'NF525-Audit & Integritätskette (SHA-256-Versiegelung)', 'Auditoría NF525 y Cadena de integridad (Sellado SHA-256)', 'Audit NF525 e Catena di integrità (Sigillo SHA-256)'],
  'Identité Atelier': ['Workshop Identity', 'Werkstattidentität', 'Identidad del Taller', 'Identità Laboratorio'],
  'Facturation & TVA': ['Billing & VAT', 'Abrechnung & MwSt.', 'Facturación e IVA', 'Fatturazione e IVA'],
  'Moyens de paiement': ['Payment Methods', 'Zahlungsarten', 'Métodos de pago', 'Metodi di pagamento'],
  'Notifications': ['Notifications', 'Benachrichtigungen', 'Notificaciones', 'Notifiche'],
  'Sécurité': ['Security', 'Sicherheit', 'Seguridad', 'Sicurezza'],
  'Utilisateurs': ['Users', 'Benutzer', 'Usuarios', 'Utenti'],
  'Profil': ['Profile', 'Profil', 'Perfil', 'Profilo'],
  'Mon profil': ['My profile', 'Mein Profil', 'Mi perfil', 'Il mio profilo'],
  'Enregistrer les modifications': ['Save changes', 'Änderungen speichern', 'Guardar cambios', 'Salva modifiche'],
  'Langue & Thème': ['Language & Theme', 'Sprache & Design', 'Idioma y Tema', 'Lingua e Tema'],
  'Thème de l\'application': ['Application theme', 'App-Design', 'Tema de la aplicación', 'Tema dell\'applicazione'],
  'Choisissez le mode d\'affichage de l\'interface (clair, sombre ou automatique selon votre appareil).': [
    'Choose the interface display mode (light, dark, or automatic based on your device).',
    'Wählen Sie den Anzeigemodus der Oberfläche (hell, dunkel oder automatisch je nach Gerät).',
    'Elija el modo de visualización de la interfaz (claro, oscuro o automático según su dispositivo).',
    'Scegli la modalità di visualizzazione dell\'interfaccia (chiara, scura o automatica in base al dispositivo).',
  ],
  'Clair': ['Light', 'Hell', 'Claro', 'Chiaro'],
  'Sombre': ['Dark', 'Dunkel', 'Oscuro', 'Scuro'],
  'Interface lumineuse classique': ['Classic bright interface', 'Klassische helle Oberfläche', 'Interfaz luminosa clásica', 'Interfaccia chiara classica'],
  'Confort visuel faible luminosité': ['Comfortable low-light mode', 'Augenfreundlich bei wenig Licht', 'Cómodo con poca luz', 'Confortevole con poca luce'],
  'Suit les réglages de votre appareil': ['Follows your device settings', 'Folgt den Geräteeinstellungen', 'Sigue los ajustes del dispositivo', 'Segue le impostazioni del dispositivo'],
  'Préférences enregistrées automatiquement.': ['Preferences saved automatically.', 'Einstellungen automatisch gespeichert.', 'Preferencias guardadas automáticamente.', 'Preferenze salvate automaticamente.'],
  'Langue mise à jour': ['Language updated', 'Sprache aktualisiert', 'Idioma actualizado', 'Lingua aggiornata'],
  'Thème mis à jour': ['Theme updated', 'Design aktualisiert', 'Tema actualizado', 'Tema aggiornato'],
  'Aperçu en direct': ['Live preview', 'Live-Vorschau', 'Vista previa en vivo', 'Anteprima dal vivo'],
  'Apparence actuelle': ['Current appearance', 'Aktuelles Erscheinungsbild', 'Apariencia actual', 'Aspetto attuale'],
  'Mode appliqué immédiatement sur tout l\'espace de travail.': [
    'Mode applied immediately across the entire workspace.',
    'Modus wird sofort im gesamten Arbeitsbereich angewendet.',
    'Modo aplicado inmediatamente en todo el espacio de trabajo.',
    'Modalità applicata immediatamente in tutta l\'area di lavoro.',
  ],
  'Épingler cette section': ['Pin this section', 'Diesen Bereich anheften', 'Fijar esta sección', 'Fissa questa sezione'],
  'Désépingler cette section': ['Unpin this section', 'Diesen Bereich lösen', 'Desfijar esta sección', 'Sblocca questa sezione'],
  'Section épinglée': ['Pinned section', 'Angehefteter Bereich', 'Sección fijada', 'Sezione fissata'],
};

const LANG_INDEX: Record<Exclude<AppLanguage, 'fr'>, number> = {
  en: 0,
  de: 1,
  es: 2,
  it: 3,
};

const PATTERN_RULES: Array<{
  regex: RegExp;
  format: (m: RegExpMatchArray, lang: Exclude<AppLanguage, 'fr'>) => string;
}> = [
  {
    regex: /^Version Core\s*:\s*(.+)$/i,
    format: (m, l) =>
      ({
        en: `Core Version: ${m[1]}`,
        de: `Core-Version: ${m[1]}`,
        es: `Versión Core: ${m[1]}`,
        it: `Versione Core: ${m[1]}`,
      })[l],
  },
  {
    regex: /^Assistant d['’]Installation v(.+)$/i,
    format: (m, l) =>
      ({
        en: `Setup Wizard v${m[1]}`,
        de: `Installationsassistent v${m[1]}`,
        es: `Asistente de Instalación v${m[1]}`,
        it: `Procedura di Installazione v${m[1]}`,
      })[l],
  },
  {
    regex: /^Bienvenue dans l['’]assistant d['’]installation (.+)$/i,
    format: (m, l) =>
      ({
        en: `Welcome to the ${m[1]} setup wizard`,
        de: `Willkommen im Installationsassistenten von ${m[1]}`,
        es: `Bienvenido al asistente de instalación de ${m[1]}`,
        it: `Benvenuto nella procedura di installazione di ${m[1]}`,
      })[l],
  },
  {
    regex: /^Ouvrir la caisse \((.+)\)$/i,
    format: (m, l) =>
      ({
        en: `Open register (${m[1]})`,
        de: `Kasse öffnen (${m[1]})`,
        es: `Abrir caja (${m[1]})`,
        it: `Apri cassa (${m[1]})`,
      })[l],
  },
  {
    regex: /^Connexion à (.+)$/i,
    format: (m, l) =>
      ({
        en: `Sign in to ${m[1]}`,
        de: `Anmelden bei ${m[1]}`,
        es: `Iniciar sesión en ${m[1]}`,
        it: `Accedi a ${m[1]}`,
      })[l],
  },
  {
    regex: /^(.+?)\s*•\s*Atelier & Réparation$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} • Workshop & Repair`,
        de: `${m[1]} • Werkstatt & Reparatur`,
        es: `${m[1]} • Taller y Reparación`,
        it: `${m[1]} • Laboratorio e Riparazione`,
      })[l],
  },
  {
    regex: /^(\d+)\s+IP suivie\(s\)$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} tracked IP(s)`,
        de: `${m[1]} überwachte IP(s)`,
        es: `${m[1]} IP seguida(s)`,
        it: `${m[1]} IP monitorati`,
      })[l],
  },
  {
    regex: /^(\d+)\s+événement\(s\)\s+scellé\(s\)$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} sealed event(s)`,
        de: `${m[1]} versiegelte Ereignisse`,
        es: `${m[1]} evento(s) sellado(s)`,
        it: `${m[1]} evento/i sigillato/i`,
      })[l],
  },
  {
    regex: /^(\d+)\s+dossier\(s\)$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} ticket(s)`,
        de: `${m[1]} Auftrag/Aufträge`,
        es: `${m[1]} expediente(s)`,
        it: `${m[1]} pratica/he`,
      })[l],
  },
  {
    regex: /^(\d+)\s+client\(s\)$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} customer(s)`,
        de: `${m[1]} Kunde(n)`,
        es: `${m[1]} cliente(s)`,
        it: `${m[1]} cliente/i`,
      })[l],
  },
  {
    regex: /^(\d+)\s+article\(s\)$/i,
    format: (m, l) =>
      ({
        en: `${m[1]} item(s)`,
        de: `${m[1]} Artikel`,
        es: `${m[1]} artículo(s)`,
        it: `${m[1]} articolo/i`,
      })[l],
  },
  {
    regex: /^SAV\.APP\s*[—·-]\s*Tous droits réservés$/i,
    format: (_m, l) =>
      ({
        en: 'SAV.APP — All rights reserved',
        de: 'SAV.APP — Alle Rechte vorbehalten',
        es: 'SAV.APP — Todos los derechos reservados',
        it: 'SAV.APP — Tutti i diritti riservati',
      })[l],
  },
];

// Normalize straight vs curly apostrophes for matching
const NORMALIZED_MAP = new Map<string, PhraseEntry>();
for (const [fr, entry] of Object.entries(PHRASE_MAP)) {
  NORMALIZED_MAP.set(fr.replace(/’/g, "'").trim(), entry);
}

export function translatePhrase(rawText: string, lang: AppLanguage): string {
  if (lang === 'fr' || !rawText) return rawText;
  const trimmed = rawText.trim();
  if (!trimmed) return rawText;
  const idx = LANG_INDEX[lang];
  const norm = trimmed.replace(/’/g, "'");
  const exact = NORMALIZED_MAP.get(norm);
  if (exact) {
    return exact[idx];
  }
  for (const rule of PATTERN_RULES) {
    const match = trimmed.match(rule.regex);
    if (match) {
      return rule.format(match, lang);
    }
  }
  return rawText;
}
