<?php
/**
 * ============================================================================
 * SAV.IO Enterprise - Installeur Web PHP (Dossier /install/ type PrestaShop)
 * ============================================================================
 * Étapes :
 * 1. Vérification environnement PHP (PHP 8+, ext-zip, pdo_mysql, écriture /var/unpack, /modules, /config)
 * 2. Décompression optionnelle d'un package savio.zip / module.zip via /var/unpack/
 * 3. Connexion MySQL / MariaDB, exécution de /install/sql/schema.sql
 * 4. Création du compte administrateur & génération de /config/settings.inc.php
 * 5. Verrouillage automatique via /install/install.lock
 * ============================================================================
 */

declare(strict_types=1);

$rootDir = dirname(__DIR__);
require_once $rootDir . '/classes/SavioCore.php';
savio_send_security_headers(false);

$installDir = __DIR__;
$lockFile = $installDir . '/install.lock';
$configFile = $rootDir . '/config/settings.inc.php';
$unpackDir = $rootDir . '/var/unpack/install';
$modulesDir = $rootDir . '/modules';

function esc(string $v): string {
    return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

if (file_exists($lockFile) && file_exists($configFile)) {
    http_response_code(403);
    echo '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Installation verrouillée</title></head>';
    echo '<body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:40px;">';
    echo '<div style="max-width:600px;margin:0 auto;background:#020617;border:1px solid #334155;border-radius:14px;padding:28px;">';
    echo '<h2>Sécurité : Dossier /install verrouillé</h2>';
    echo '<p>SAV.IO est déjà installé (<code>/install/install.lock</code> présent). Supprimez ou renommez le dossier <code>/install</code> en production.</p>';
    echo '<a href="../index.php" style="color:#60a5fa;">Accéder à l\'application</a>';
    echo '</div></body></html>';
    exit;
}

$checks = [
    'php' => version_compare(PHP_VERSION, '8.0.0', '>='),
    'zip' => class_exists('ZipArchive'),
    'pdo_mysql' => extension_loaded('pdo_mysql'),
    'json' => extension_loaded('json'),
    'unpack_writable' => is_dir($rootDir . '/var/unpack') ? is_writable($rootDir . '/var/unpack') : is_writable($rootDir),
    'modules_writable' => is_dir($modulesDir) ? is_writable($modulesDir) : is_writable($rootDir),
    'config_writable' => is_dir($rootDir . '/config') ? is_writable($rootDir . '/config') : is_writable($rootDir),
];

if (session_status() !== PHP_SESSION_ACTIVE) {
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => $isHttps,
        'samesite' => 'Lax',
        'path' => '/',
    ]);
    session_start();
}
if (empty($_SESSION['install_csrf_token'])) {
    $_SESSION['install_csrf_token'] = bin2hex(random_bytes(32));
}
$installCsrfToken = (string)$_SESSION['install_csrf_token'];

$error = null;
$success = null;
$unpackLogs = [];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    savio_rate_limit_check($rootDir, 'php_install', 15, 60);
    $originHeader = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
    $hostHeader = explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0];
    if ($originHeader !== '' && $hostHeader !== '' && parse_url($originHeader, PHP_URL_HOST) !== $hostHeader) {
        http_response_code(403);
        exit('Origine non autorisée.');
    }
    $postedCsrf = (string)($_POST['csrf_token'] ?? '');
    if ($postedCsrf === '' || !hash_equals($installCsrfToken, $postedCsrf)) {
        http_response_code(403);
        exit('Jeton CSRF invalide ou expiré. Rechargez la page.');
    }
    $action = (string)($_POST['action'] ?? 'install_db');

    if ($action === 'unpack_zip' && isset($_FILES['package_zip']) && $_FILES['package_zip']['error'] === UPLOAD_ERR_OK) {
        try {
            if (!$checks['zip']) {
                throw new RuntimeException("L'extension PHP ZipArchive est requise.");
            }
            $tmpZip = (string)$_FILES['package_zip']['tmp_name'];
            $jobDir = $unpackDir . '/job_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3));
            $extracted = savio_extract_to_unpack($tmpZip, $jobDir, 2500, 100 * 1024 * 1024);

            $copiedCount = 0;
            foreach ($extracted as $rel) {
                // Promotion uniquement pour modules/, public/, api/ (jamais settings.inc.php ni install.lock)
                if (str_starts_with($rel, 'modules/') && !savio_is_allowed_module_extension($rel)) {
                    continue;
                }
                if ((str_starts_with($rel, 'modules/') || str_starts_with($rel, 'public/') || str_starts_with($rel, 'api/'))
                    && $rel !== 'config/settings.inc.php' && $rel !== 'install/install.lock') {
                    $stagePath = savio_safe_resolve($jobDir, $rel);
                    $destPath = savio_safe_resolve($rootDir, $rel);
                    if (!is_dir(dirname($destPath))) mkdir(dirname($destPath), 0775, true);
                    if (copy($stagePath, $destPath)) {
                        $copiedCount++;
                    }
                }
            }
            savio_log($rootDir, 'app', 'INFO', 'PHP_INSTALL_UNPACK', "Archive ZIP décompressée ({$copiedCount} fichiers promus).");
            $unpackLogs[] = "Archive décompressée dans /var/unpack/install/" . basename($jobDir);
            $unpackLogs[] = "{$copiedCount} fichier(s) déployé(s) dans /modules/, /public/ et /api/.";
            $success = "Archive .zip décompressée et appliquée via /var/unpack/ ({$copiedCount} fichiers).";
        } catch (Throwable $e) {
            savio_log($rootDir, 'security', 'WARN', 'PHP_INSTALL_UNPACK_ERROR', $e->getMessage(), ['status' => 'blocked']);
            $error = savio_public_error($e, "Erreur lors de la décompression de l'archive.");
        }
    } elseif ($action === 'install_db') {
        $dbHost = trim((string)($_POST['db_host'] ?? '127.0.0.1'));
        $dbPort = (int)($_POST['db_port'] ?? 3306);
        $dbName = trim((string)($_POST['db_name'] ?? ''));
        $dbUser = trim((string)($_POST['db_user'] ?? ''));
        $dbPass = (string)($_POST['db_pass'] ?? '');
        $dbPrefix = trim((string)($_POST['db_prefix'] ?? 'sav_'));
        $shopName = trim((string)($_POST['shop_name'] ?? 'Mon Atelier SAV'));
        $adminEmail = strtolower(trim((string)($_POST['admin_email'] ?? '')));
        $adminName = trim((string)($_POST['admin_name'] ?? 'Administrateur'));
        $adminPass = (string)($_POST['admin_pass'] ?? '');

        try {
            if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $dbPrefix)) {
                throw new RuntimeException("Préfixe SQL invalide (utilisez par ex. sav_).");
            }
            if ($dbName === '' || $dbUser === '') {
                throw new RuntimeException("Nom de base et utilisateur SQL obligatoires.");
            }
            savio_validate_db_host($dbHost, $dbPort);
            if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException("Email administrateur valide requis.");
            }
            $pwdErr = savio_validate_password_strength($adminPass);
            if ($pwdErr !== null) {
                throw new RuntimeException($pwdErr);
            }

            $dsn = "mysql:host={$dbHost};port={$dbPort};dbname={$dbName};charset=utf8mb4";
            $pdo = new PDO($dsn, $dbUser, $dbPass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);

            $schemaPath = $installDir . '/sql/schema.sql';
            if (!file_exists($schemaPath)) {
                throw new RuntimeException("Fichier /install/sql/schema.sql introuvable.");
            }
            $sqlRaw = str_replace('{{PREFIX}}', $dbPrefix, (string)file_get_contents($schemaPath));
            foreach (explode(";\n", $sqlRaw) as $stmt) {
                $trimmed = trim($stmt);
                if ($trimmed !== '' && !str_starts_with($trimmed, '--')) {
                    $pdo->exec($trimmed);
                }
            }

            // Enregistrer la configuration boutique
            $cfgStmt = $pdo->prepare("INSERT INTO `{$dbPrefix}configuration` (`name`, `value`, `date_upd`) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `date_upd` = NOW()");
            $cfgStmt->execute(['SAV_SHOP_NAME', $shopName]);
            $cfgStmt->execute(['SAV_SHOP_INFO_JSON', json_encode(['name' => $shopName, 'defaultTvaRate' => 20, 'intakeFeeDefault' => 20])]);

            // Créer le compte administrateur
            $adminId = 'usr_admin_' . time();
            $passHash = savio_hash_password_argon2id($adminPass);
            $usrStmt = $pdo->prepare("INSERT INTO `{$dbPrefix}users` (`id_user`, `name`, `email`, `password_hash`, `role`, `title`, `has_passkey`, `has_totp_2fa`, `created_at`) VALUES (?, ?, ?, ?, 'admin', 'Directeur & Administrateur', 0, 0, ?) ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `password_hash` = VALUES(`password_hash`)");
            $usrStmt->execute([$adminId, $adminName, $adminEmail, $passHash, date('c')]);

            // Générer /config/settings.inc.php
            if (!is_dir($rootDir . '/config')) {
                mkdir($rootDir . '/config', 0775, true);
            }
            $appSecret = bin2hex(random_bytes(32));
            $settingsContent = "<?php\n"
                . "// Fichier généré par l'installeur SAV.IO le " . date('c') . "\n"
                . "define('_DB_SERVER_', " . var_export($dbHost, true) . ");\n"
                . "define('_DB_PORT_', " . var_export($dbPort, true) . ");\n"
                . "define('_DB_NAME_', " . var_export($dbName, true) . ");\n"
                . "define('_DB_USER_', " . var_export($dbUser, true) . ");\n"
                . "define('_DB_PASSWD_', " . var_export($dbPass, true) . ");\n"
                . "define('_DB_PREFIX_', " . var_export($dbPrefix, true) . ");\n"
                . "define('_SAVIO_SECRET_', " . var_export($appSecret, true) . ");\n"
                . "define('_SAVIO_INSTALLED_', true);\n";
            file_put_contents($configFile, $settingsContent);
            chmod($configFile, 0600);
            file_put_contents($lockFile, date('c'));

            $success = "Installation PHP terminée ! Tables '{$dbPrefix}*' créées, configuration écrite dans /config/settings.inc.php et /install verrouillé.";
        } catch (Throwable $e) {
            savio_log($rootDir, 'app', 'ERROR', 'PHP_INSTALL_ERROR', $e->getMessage());
            $error = savio_public_error($e, "Erreur lors de l'installation. Vérifiez les paramètres SQL et consultez les journaux.");
        }
    }
}
?>
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SAV.IO — Installeur PHP &amp; Décompression</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 24px; }
    .wrap { max-width: 860px; margin: 0 auto; display: grid; gap: 20px; }
    .card { background: #020617; border: 1px solid #1e293b; border-radius: 16px; padding: 24px; }
    h1, h2 { margin-top: 0; }
    label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 4px; margin-top: 10px; }
    input { width: 100%; box-sizing: border-box; padding: 9px 12px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 13px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .btn { margin-top: 16px; background: #2563eb; color: #fff; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 600; cursor: pointer; font-size: 13px; }
    .ok { color: #34d399; }
    .ko { color: #f87171; }
    .alert { padding: 12px 16px; border-radius: 10px; font-size: 13px; }
    .alert-ok { background: #064e3b; border: 1px solid #059669; color: #a7f3d0; }
    .alert-err { background: #7f1d1d; border: 1px solid #dc2626; color: #fecaca; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 6px; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>Assistant d'Installation PHP SAV.IO (Architecture PrestaShop)</h1>
      <p style="font-size:13px;color:#94a3b8;">Dossier d'installation : <code>/install/</code> · Dossier de décompression : <code>/var/unpack/</code> · Dossier des modules : <code>/modules/</code> · API PHP : <code>/api/index.php</code></p>
      <?php if ($success): ?><div class="alert alert-ok"><?= esc($success) ?></div><?php endif; ?>
      <?php if ($error): ?><div class="alert alert-err"><?= esc($error) ?></div><?php endif; ?>
      <ul style="font-size:13px;line-height:1.8;">
        <li>PHP >= 8.0 (actuel <?= esc(PHP_VERSION) ?>) : <strong class="<?= $checks['php'] ? 'ok' : 'ko' ?>"><?= $checks['php'] ? 'OK' : 'MANQUANT' ?></strong></li>
        <li>Extension ZipArchive : <strong class="<?= $checks['zip'] ? 'ok' : 'ko' ?>"><?= $checks['zip'] ? 'OK' : 'MANQUANT' ?></strong></li>
        <li>Extension PDO MySQL : <strong class="<?= $checks['pdo_mysql'] ? 'ok' : 'ko' ?>"><?= $checks['pdo_mysql'] ? 'OK' : 'MANQUANT' ?></strong></li>
        <li>Écriture <code>/var/unpack/</code> &amp; <code>/modules/</code> &amp; <code>/config/</code> : <strong class="<?= ($checks['unpack_writable'] && $checks['modules_writable'] && $checks['config_writable']) ? 'ok' : 'ko' ?>"><?= ($checks['unpack_writable'] && $checks['modules_writable'] && $checks['config_writable']) ? 'OK' : 'DROITS REQUIS' ?></strong></li>
      </ul>
    </div>

    <div class="card">
      <h2>1. Décompresser un package Projet ou Module (.zip via /var/unpack/)</h2>
      <form method="post" enctype="multipart/form-data">
        <input type="hidden" name="action" value="unpack_zip" />
        <input type="hidden" name="csrf_token" value="<?= esc($installCsrfToken) ?>" />
        <label>Archive .zip (package SAV.IO ou module)</label>
        <input type="file" name="package_zip" accept=".zip" required />
        <button class="btn" type="submit">Décompresser dans /var/unpack/ et Déployer</button>
      </form>
      <?php if ($unpackLogs): ?>
        <ul style="font-size:12px;color:#34d399;margin-top:10px;">
          <?php foreach ($unpackLogs as $l): ?><li><?= esc($l) ?></li><?php endforeach; ?>
        </ul>
      <?php endif; ?>
    </div>

    <div class="card">
      <h2>2. Base de données MySQL / MariaDB &amp; Compte Administrateur</h2>
      <form method="post">
        <input type="hidden" name="action" value="install_db" />
        <input type="hidden" name="csrf_token" value="<?= esc($installCsrfToken) ?>" />
        <div class="grid2">
          <div><label>Hôte MySQL</label><input name="db_host" value="127.0.0.1" required /></div>
          <div><label>Port</label><input name="db_port" type="number" value="3306" required /></div>
          <div><label>Nom de la base</label><input name="db_name" placeholder="savio_prod" required /></div>
          <div><label>Préfixe des tables</label><input name="db_prefix" value="sav_" required /></div>
          <div><label>Utilisateur SQL</label><input name="db_user" required /></div>
          <div><label>Mot de passe SQL</label><input name="db_pass" type="password" /></div>
        </div>
        <div class="grid2">
          <div><label>Nom de l'atelier</label><input name="shop_name" value="Mon Atelier SAV" required /></div>
          <div><label>Nom Administrateur</label><input name="admin_name" value="Administrateur" required /></div>
          <div><label>Email Administrateur</label><input name="admin_email" type="email" required /></div>
          <div><label>Mot de passe Administrateur (min 8, Maj/Min/Chiffre)</label><input name="admin_pass" type="password" minlength="8" required /></div>
        </div>
        <button class="btn" type="submit">Exécuter /install/sql/schema.sql et Installer</button>
      </form>
    </div>
  </div>
</body>
</html>
