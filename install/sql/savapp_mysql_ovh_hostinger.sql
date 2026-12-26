-- ====================================================================
-- sav.app - SCRIPT D'INITIALISATION COMPLET BASE DE DONNÉES
-- Compatible : OVH Web Cloud, Hostinger hPanel, o2switch, cPanel, Local
-- SGBD Recommandé : MySQL 8.0+ / 8.4+ ou MariaDB 10.5+ / 11.x
-- Encodage : UTF-8 Unicode (utf8mb4_unicode_ci) - Moteur InnoDB
-- Standard : NF525 / BOFIP / RGPD France
-- Non destructif (CREATE TABLE IF NOT EXISTS + INSERT IGNORE)
-- ====================================================================

SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET time_zone = "+00:00";

CREATE TABLE IF NOT EXISTS `sav_configuration` (
  `name` VARCHAR(128) NOT NULL,
  `value` LONGTEXT DEFAULT NULL,
  `date_upd` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `sav_configuration` (`name`, `value`, `date_upd`) VALUES
('SAV_SHOP_NAME', 'sav.app Atelier Électronique', NOW()),
('SAV_DEFAULT_TVA', '20.00', NOW()),
('SAV_INTAKE_FEE_DEFAULT', '20.00', NOW()),
('SAV_DEPOSIT_PAID_DEFAULT', '0.00', NOW()),
('SAV_TIIME_ENABLED', '1', NOW()),
('SAV_TIIME_AUTO_SYNC', '1', NOW()),
('SAV_NF525_STRICT', '1', NOW());

CREATE TABLE IF NOT EXISTS `sav_users` (
  `id_user` VARCHAR(64) NOT NULL,
  `first_name` VARCHAR(64) DEFAULT NULL,
  `last_name` VARCHAR(64) DEFAULT NULL,
  `name` VARCHAR(128) NOT NULL,
  `email` VARCHAR(128) NOT NULL,
  `password_hash` VARCHAR(255) DEFAULT NULL,
  `role` VARCHAR(32) NOT NULL DEFAULT 'technician',
  `title` VARCHAR(128) DEFAULT NULL,
  `phone` VARCHAR(64) DEFAULT NULL,
  `has_passkey` TINYINT(1) DEFAULT 0,
  `has_totp_2fa` TINYINT(1) DEFAULT 0,
  `failed_login_attempts` INT(11) NOT NULL DEFAULT 0,
  `locked_until` VARCHAR(64) DEFAULT NULL,
  `last_failed_login_at` VARCHAR(64) DEFAULT NULL,
  `totp_secret_enc` TEXT DEFAULT NULL,
  `totp_backup_codes_json` TEXT DEFAULT NULL,
  `totp_last_step` BIGINT NOT NULL DEFAULT 0,
  `password_updated_at` VARCHAR(64) DEFAULT NULL,
  `sso_subject` VARCHAR(191) DEFAULT NULL,
  `created_at` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id_user`),
  UNIQUE KEY `uniq_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_auth_sessions` (
  `id_session` VARCHAR(64) NOT NULL,
  `id_user` VARCHAR(64) NOT NULL,
  `refresh_token_hash` VARCHAR(128) NOT NULL,
  `prev_refresh_hash` VARCHAR(128) DEFAULT NULL,
  `user_agent` VARCHAR(255) DEFAULT NULL,
  `ip_address` VARCHAR(64) DEFAULT NULL,
  `expires_at` VARCHAR(64) NOT NULL,
  `revoked_at` VARCHAR(64) DEFAULT NULL,
  `last_used_at` VARCHAR(64) NOT NULL,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id_session`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_auth_tokens` (
  `id_token` VARCHAR(64) NOT NULL,
  `id_user` VARCHAR(64) NOT NULL,
  `purpose` VARCHAR(32) NOT NULL,
  `token_hash` VARCHAR(128) NOT NULL,
  `expires_at` VARCHAR(64) NOT NULL,
  `used_at` VARCHAR(64) DEFAULT NULL,
  `created_ip` VARCHAR(64) DEFAULT NULL,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id_token`),
  UNIQUE KEY `uniq_token_hash` (`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_revoked_tokens` (
  `id_token` VARCHAR(64) NOT NULL,
  `id_user` VARCHAR(64) DEFAULT NULL,
  `sid` VARCHAR(64) DEFAULT NULL,
  `jti` VARCHAR(128) NOT NULL,
  `expires_at` VARCHAR(64) NOT NULL,
  `revoked_at` VARCHAR(64) NOT NULL,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id_token`),
  UNIQUE KEY `uniq_jti` (`jti`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_api_keys` (
  `id_key` VARCHAR(64) NOT NULL,
  `name` VARCHAR(128) NOT NULL,
  `key_prefix` VARCHAR(32) NOT NULL,
  `key_hash` VARCHAR(128) NOT NULL,
  `id_user` VARCHAR(64) NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `scopes_json` TEXT NOT NULL,
  `last_used_at` VARCHAR(64) DEFAULT NULL,
  `expires_at` VARCHAR(64) DEFAULT NULL,
  `revoked_at` VARCHAR(64) DEFAULT NULL,
  `created_at` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`id_key`),
  UNIQUE KEY `uniq_key_hash` (`key_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_clients` (
  `id_client` VARCHAR(64) NOT NULL,
  `civility` VARCHAR(16) NOT NULL DEFAULT 'M.',
  `firstname` TEXT NOT NULL,
  `lastname` TEXT NOT NULL,
  `company` TEXT DEFAULT NULL,
  `email` TEXT NOT NULL,
  `phone` TEXT NOT NULL,
  `address` TEXT DEFAULT NULL,
  `postal_code` TEXT DEFAULT NULL,
  `city` TEXT DEFAULT NULL,
  `siret` TEXT DEFAULT NULL,
  `loyalty_points` INT(11) NOT NULL DEFAULT 0,
  `internal_notes` TEXT DEFAULT NULL,
  `rgpd_consent_date` VARCHAR(64) NOT NULL DEFAULT '',
  `is_anonymized` TINYINT(1) NOT NULL DEFAULT 0,
  `archived` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` VARCHAR(64) NOT NULL DEFAULT '',
  `extra_json` LONGTEXT DEFAULT NULL,
  PRIMARY KEY (`id_client`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_tickets` (
  `id_ticket` VARCHAR(64) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `id_client` VARCHAR(64) NOT NULL,
  `client_json` LONGTEXT DEFAULT NULL,
  `status` VARCHAR(32) NOT NULL,
  `urgency` VARCHAR(32) NOT NULL DEFAULT 'standard',
  `assigned_technician_id` VARCHAR(64) DEFAULT NULL,
  `assigned_technician_name` VARCHAR(128) DEFAULT NULL,
  `device_json` LONGTEXT NOT NULL,
  `reported_problem` TEXT NOT NULL,
  `symptoms_json` LONGTEXT NOT NULL,
  `diagnostic_notes_json` LONGTEXT NOT NULL,
  `allocated_parts_json` LONGTEXT NOT NULL,
  `labor_items_json` LONGTEXT NOT NULL,
  `intake_fee` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `qualirepar_bonus` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `deposit_paid` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_tva` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `total_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `balance_due` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `devis_json` LONGTEXT DEFAULT NULL,
  `tiime_invoice_json` LONGTEXT DEFAULT NULL,
  `invoice_id` VARCHAR(64) DEFAULT NULL,
  `invoice_number` VARCHAR(64) DEFAULT NULL,
  `applied_credits_json` LONGTEXT DEFAULT NULL,
  `history_json` LONGTEXT NOT NULL,
  `origin_intervention_id` VARCHAR(64) DEFAULT NULL,
  `origin_intervention_number` VARCHAR(64) DEFAULT NULL,
  `tracking_token_hash` VARCHAR(128) DEFAULT NULL,
  `tracking_token_created_at` VARCHAR(64) DEFAULT NULL,
  `created_at` VARCHAR(64) DEFAULT NULL,
  `updated_at` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id_ticket`),
  UNIQUE KEY `uniq_code` (`code`),
  INDEX `idx_tickets_status_created` (`status`, `created_at`),
  INDEX `idx_tickets_assigned` (`assigned_technician_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_inventory` (
  `id_item` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(128) NOT NULL,
  `barcode` VARCHAR(64) DEFAULT NULL,
  `name` VARCHAR(191) NOT NULL,
  `category` VARCHAR(128) NOT NULL,
  `sub_category` VARCHAR(128) DEFAULT NULL,
  `brand` VARCHAR(128) DEFAULT NULL,
  `model` VARCHAR(128) DEFAULT NULL,
  `stock_type` VARCHAR(32) NOT NULL DEFAULT 'atelier',
  `quantity` INT(11) NOT NULL DEFAULT 0,
  `min_threshold` INT(11) NOT NULL DEFAULT 2,
  `buy_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `sell_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `tva_rate` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
  `sell_price_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `shelf_location` VARCHAR(128) DEFAULT NULL,
  `supplier` VARCHAR(128) DEFAULT NULL,
  `compatibility_json` LONGTEXT DEFAULT NULL,
  `warranty_months` INT(11) DEFAULT NULL,
  `warranty_terms` TEXT DEFAULT NULL,
  PRIMARY KEY (`id_item`),
  UNIQUE KEY `uniq_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_catalog_services` (
  `id_service` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_service`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_invoices` (
  `id_invoice` VARCHAR(64) NOT NULL,
  `invoice_number` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_invoice`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_devis` (
  `id_devis` VARCHAR(64) NOT NULL,
  `devis_number` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_devis`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_credit_notes` (
  `id_credit` VARCHAR(64) NOT NULL,
  `credit_number` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_credit`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_vouchers` (
  `id_voucher` VARCHAR(64) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_voucher`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_agenda_events` (
  `id_event` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_event`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_interventions` (
  `id_intervention` VARCHAR(64) NOT NULL,
  `intervention_number` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_intervention`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_warranties` (
  `id_warranty` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_warranty`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_police_register` (
  `id_entry` VARCHAR(64) NOT NULL,
  `entry_number` INT(11) NOT NULL DEFAULT 0,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_entry`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_pos_sales` (
  `id_sale` VARCHAR(64) NOT NULL,
  `sale_number` VARCHAR(64) NOT NULL,
  `timestamp` VARCHAR(64) NOT NULL,
  `cashier_name` VARCHAR(128) NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `total_ht` DECIMAL(10,2) NOT NULL,
  `total_tva` DECIMAL(10,2) NOT NULL,
  `total_ttc` DECIMAL(10,2) NOT NULL,
  `payment_method` VARCHAR(32) NOT NULL,
  `payload_json` LONGTEXT DEFAULT NULL,
  PRIMARY KEY (`id_sale`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_expenses` (
  `id_expense` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_expense`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_stock_movements` (
  `id_movement` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_movement`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_audit_trail_nf525` (
  `id_log` VARCHAR(96) NOT NULL,
  `timestamp` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `user_name` VARCHAR(128) NOT NULL,
  `action` VARCHAR(96) NOT NULL,
  `entity_type` VARCHAR(32) NOT NULL,
  `entity_id` VARCHAR(96) NOT NULL,
  `details` TEXT NOT NULL,
  `integrity_hash` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`id_log`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sav_modules` (
  `id_module` VARCHAR(64) NOT NULL,
  `payload_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id_module`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
COMMIT;
