-- ====================================================================
-- sav.app - SCRIPT D'INITIALISATION COMPLET BASE DE DONNÉES
-- Compatible : OVH Web Cloud, Hostinger hPanel, o2switch, cPanel
-- SGBD Recommandé : MariaDB 10.5+ / 11.x ou MySQL 8.0+
-- Encodage : UTF-8 Unicode (utf8mb4_unicode_ci) - Moteur InnoDB
-- Standard : NF525 / BOFIP / RGPD France
-- ====================================================================

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET time_zone = "+00:00";

-- --------------------------------------------------------
-- Table: `sav_configuration`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_configuration`;
CREATE TABLE `sav_configuration` (
  `id_config` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(64) NOT NULL,
  `value` TEXT DEFAULT NULL,
  `date_upd` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_config`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sav_configuration` (`name`, `value`, `date_upd`) VALUES
('SAV_SHOP_NAME', 'sav.app Atelier Électronique', NOW()),
('SAV_DEFAULT_TVA', '20.00', NOW()),
('SAV_INTAKE_FEE_DEFAULT', '20.00', NOW()),
('SAV_DEPOSIT_PAID_DEFAULT', '0.00', NOW()),
('SAV_TIIME_ENABLED', '1', NOW()),
('SAV_TIIME_AUTO_SYNC', '1', NOW()),
('SAV_NF525_STRICT', '1', NOW());

-- --------------------------------------------------------
-- Table: `sav_users`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_users`;
CREATE TABLE `sav_users` (
  `id_user` VARCHAR(32) NOT NULL,
  `first_name` VARCHAR(64) DEFAULT NULL,
  `last_name` VARCHAR(64) DEFAULT NULL,
  `name` VARCHAR(128) NOT NULL,
  `email` VARCHAR(128) NOT NULL,
  `role` ENUM('admin','technician','receptionist') NOT NULL,
  `title` VARCHAR(128) DEFAULT NULL,
  `has_passkey` TINYINT(1) DEFAULT 1,
  `has_totp_2fa` TINYINT(1) DEFAULT 1,
  PRIMARY KEY (`id_user`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sav_users` (`id_user`, `first_name`, `last_name`, `name`, `email`, `role`, `title`, `has_passkey`, `has_totp_2fa`) VALUES
('usr_1', 'Alexandre', 'Mercier', 'Alexandre Mercier', 'admin@sav.app', 'admin', 'Directeur Général & Administrateur', 1, 1),
('usr_2', 'Thomas', 'Dubois', 'Thomas Dubois', 'tech@sav.app', 'technician', 'Technicien Micro-Soudure & Console', 1, 0),
('usr_3', 'Sophie', 'Laurent', 'Sophie Laurent', 'accueil@sav.app', 'receptionist', 'Responsable Accueil & Facturation', 0, 1);

-- --------------------------------------------------------
-- Table: `sav_clients`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_clients`;
CREATE TABLE `sav_clients` (
  `id_client` VARCHAR(32) NOT NULL,
  `civility` ENUM('M.','Mme') NOT NULL,
  `firstname` VARCHAR(64) NOT NULL,
  `lastname` VARCHAR(64) NOT NULL,
  `email` VARCHAR(128) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `address` TEXT DEFAULT NULL,
  `siret` VARCHAR(32) DEFAULT NULL,
  `loyalty_points` INT(11) NOT NULL DEFAULT 0,
  `rgpd_consent_date` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `is_anonymized` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id_client`),
  INDEX `idx_client_email` (`email`),
  INDEX `idx_client_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sav_clients` (`id_client`, `civility`, `firstname`, `lastname`, `email`, `phone`, `address`, `siret`, `loyalty_points`, `rgpd_consent_date`, `is_anonymized`) VALUES
('cli_1', 'M.', 'Julien', 'Moreau', 'julien.moreau@email.fr', '06 12 34 56 78', '14 rue de la République, 75011 Paris', NULL, 185, NOW(), 0),
('cli_2', 'Mme', 'Camille', 'Roux', 'camille.roux@pro-studio.fr', '07 89 01 23 45', '8 avenue Victor Hugo, 69002 Lyon', '84930219400012', 420, NOW(), 0),
('cli_3', 'M.', 'Lucas', 'Bernard', 'lucas.bernard@gmail.com', '06 55 44 33 22', '3 impasse des Lilas, 33000 Bordeaux', NULL, 75, NOW(), 0);

-- --------------------------------------------------------
-- Table: `sav_tickets`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_tickets`;
CREATE TABLE `sav_tickets` (
  `id_ticket` VARCHAR(32) NOT NULL,
  `code` VARCHAR(32) NOT NULL,
  `id_client` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `urgency` VARCHAR(16) NOT NULL DEFAULT 'standard',
  `device_json` JSON NOT NULL,
  `reported_problem` TEXT NOT NULL,
  `symptoms_json` JSON NOT NULL,
  `diagnostic_notes_json` JSON NOT NULL,
  `allocated_parts_json` JSON NOT NULL,
  `labor_items_json` JSON NOT NULL,
  `intake_fee` DECIMAL(10,2) NOT NULL DEFAULT 20.00,
  `deposit_paid` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_tva` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `balance_due` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `devis_json` JSON DEFAULT NULL,
  `tiime_invoice_json` JSON DEFAULT NULL,
  `history_json` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_ticket`),
  UNIQUE KEY `code` (`code`),
  INDEX `idx_ticket_client` (`id_client`),
  INDEX `idx_ticket_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Table: `sav_inventory`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_inventory`;
CREATE TABLE `sav_inventory` (
  `id_item` VARCHAR(32) NOT NULL,
  `sku` VARCHAR(64) NOT NULL,
  `barcode` VARCHAR(32) DEFAULT NULL,
  `name` VARCHAR(128) NOT NULL,
  `category` VARCHAR(64) NOT NULL,
  `stock_type` ENUM('atelier','boutique') NOT NULL,
  `quantity` INT(11) NOT NULL DEFAULT 0,
  `min_threshold` INT(11) NOT NULL DEFAULT 2,
  `buy_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `sell_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `tva_rate` DECIMAL(4,2) NOT NULL DEFAULT 20.00,
  `sell_price_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `shelf_location` VARCHAR(64) DEFAULT NULL,
  `supplier` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id_item`),
  UNIQUE KEY `sku` (`sku`),
  INDEX `idx_stock_type` (`stock_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sav_inventory` (`id_item`, `sku`, `barcode`, `name`, `category`, `stock_type`, `quantity`, `min_threshold`, `buy_price_ht`, `sell_price_ht`, `tva_rate`, `sell_price_ttc`, `shelf_location`, `supplier`) VALUES
('inv_1', 'PS5-HDMI-V2', '3700123456789', 'Port HDMI 2.1 Renforcé Sony PS5 OEM', 'Connectique', 'atelier', 18, 5, 4.20, 19.90, 20.00, 23.88, 'Bac A-12', 'SOSav Pro'),
('inv_2', 'IPH15P-OLED-ORI', '3700987654321', 'Écran OLED iPhone 15 Pro Remanufacturé Origine', 'Écrans', 'atelier', 6, 2, 85.00, 169.00, 20.00, 202.80, 'Armoire Sécurisée E-03', 'Brico-Phone Pro'),
('inv_3', 'NSW-OLED-BATT', '3700555666777', 'Batterie Nintendo Switch OLED 4310mAh', 'Batteries', 'atelier', 11, 3, 9.50, 29.00, 20.00, 34.80, 'Bac B-04', 'Direct Import Shenzhen'),
('inv_4', 'CAB-USBC-60W', '3700111222333', 'Câble USB-C Tressé Haute Résistance 1.5m 60W', 'Accessoires', 'boutique', 34, 10, 2.10, 9.90, 20.00, 11.88, 'Rayon Caisse R1', 'Anker Distribution'),
('inv_5', 'PROT-IPH15-VERRE', '3700444333222', 'Verre Trempé 9H Privacy iPhone 15 / 15 Pro', 'Protection', 'boutique', 45, 15, 0.90, 14.90, 20.00, 17.88, 'Rayon Caisse R2', 'Mobilax');

-- --------------------------------------------------------
-- Table: `sav_pos_sales`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_pos_sales`;
CREATE TABLE `sav_pos_sales` (
  `id_sale` VARCHAR(32) NOT NULL,
  `sale_number` VARCHAR(32) NOT NULL,
  `timestamp` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `cashier_name` VARCHAR(128) NOT NULL,
  `items_json` JSON NOT NULL,
  `total_ht` DECIMAL(10,2) NOT NULL,
  `total_tva` DECIMAL(10,2) NOT NULL,
  `total_ttc` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(16) NOT NULL,
  PRIMARY KEY (`id_sale`),
  UNIQUE KEY `sale_number` (`sale_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- Table: `sav_audit_trail_nf525`
-- --------------------------------------------------------
DROP TABLE IF EXISTS `sav_audit_trail_nf525`;
CREATE TABLE `sav_audit_trail_nf525` (
  `id_log` VARCHAR(32) NOT NULL,
  `timestamp` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `user_id` VARCHAR(32) NOT NULL,
  `user_name` VARCHAR(128) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `entity_type` VARCHAR(32) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `details` TEXT NOT NULL,
  `integrity_hash` VARCHAR(128) NOT NULL,
  PRIMARY KEY (`id_log`),
  INDEX `idx_audit_timestamp` (`timestamp`),
  INDEX `idx_audit_entity` (`entity_type`, `entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sav_audit_trail_nf525` (`id_log`, `timestamp`, `user_id`, `user_name`, `action`, `entity_type`, `entity_id`, `details`, `integrity_hash`) VALUES
('aud_genesis', NOW(), 'usr_1', 'Alexandre Mercier', 'INIT_SYSTEME', 'rgpd', 'sys_genesis', 'Initialisation du schéma MySQL NF525 conforme OVH / Hostinger', 'sha256-000000000000genesisblock001');

SET FOREIGN_KEY_CHECKS = 1;
COMMIT;
