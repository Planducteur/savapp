<?php
/**
 * ============================================================================
 * sav.app Enterprise - Installeur Web PHP (Dossier /install/ type PrestaShop)
 * ============================================================================
 * Étapes :
 * 1. Vérification environnement PHP (PHP 8+, ext-zip, pdo_mysql, écriture /var/unpack, /modules, /config)
 * 2. Décompression optionnelle d'un package savapp.zip / module.zip via /var/unpack/
 * 3. Connexion MySQL / MariaDB, exécution de /install/sql/schema.sql
 * 4. Création du compte administrateur & génération de /config/settings.inc.php
 * 5. Verrouillage automatique hors /install via /var/install.lock
 * ============================================================================
 */

declare(strict_types=1);

$rootDir = dirname(__DIR__);
require_once $rootDir . '/classes/savappCore.php';
savapp_send_security_headers(false);

$installDir = __DIR__;
$coreVersion = savapp_read_core_version($rootDir);
$configFile = $rootDir . '/config/settings.inc.php';
$unpackDir = $rootDir . '/var/unpack/install';
$modulesDir = $rootDir . '/modules';

function esc(string $v): string {
    return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

if (savapp_has_install_lock($rootDir) && file_exists($configFile)) {
    http_response_code(403);
    echo '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Installation verrouillée</title></head>';
    echo '<body style="font-family:system-ui;background:#0f172a;color:#e2e8f0;padding:40px;">';
    echo '<div style="max-width:600px;margin:0 auto;background:#020617;border:1px solid #334155;border-radius:14px;padding:28px;">';
    echo '<h2>Sécurité : Installation verrouillée</h2>';
    echo '<p>sav.app est déjà installé (<code>/var/install.lock</code> présent). Vous pouvez supprimer définitivement le dossier <code>/install</code> en production.</p>';
    echo '<a href="../index.php" style="color:#60a5fa;">Accéder à l\'application</a>';
    echo '</div></body></html>';
    exit;
}

$checks = [
    'php' => version_compare(PHP_VERSION, '8.0.0', '>='),
    'zip' => class_exists('ZipArchive'),
    'pdo_mysql' => extension_loaded('pdo_mysql'),
    'pdo_pgsql' => extension_loaded('pdo_pgsql'),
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
    savapp_rate_limit_check($rootDir, 'php_install', 15, 60);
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

    if ($action === 'unpack_zip') {
        savapp_log($rootDir, 'security', 'SECURITY', 'PHP_INSTALL_UNPACK_DISABLED', "Tentative d'upload ZIP bloquée dans /install/index.php (fonctionnalité désactivée pour sécurité).", ['status' => 'blocked']);
        http_response_code(410);
        $error = "L'import d'archives .zip depuis l'installeur PHP est désactivé par sécurité. Déployez vos fichiers via SFTP/CI-CD avant de lancer la configuration SQL.";
    } elseif ($action === 'install_db') {
        $dbHost = trim((string)($_POST['db_host'] ?? '127.0.0.1'));
        $dbEngine = savapp_normalize_db_engine((string)($_POST['db_engine'] ?? 'mysql'), $dbHost, (int)($_POST['db_port'] ?? 0));
        $dbPort = (int)($_POST['db_port'] ?? ($dbEngine === 'postgresql' ? 5432 : 3306));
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
            savapp_validate_db_host($dbHost, $dbPort);
            if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
                throw new RuntimeException("Email administrateur valide requis.");
            }
            $pwdErr = savapp_validate_password_strength($adminPass);
            if ($pwdErr !== null) {
                throw new RuntimeException($pwdErr);
            }

            $pdo = savapp_get_pdo([
                'engine' => $dbEngine,
                'host' => $dbHost,
                'port' => $dbPort,
                'database' => $dbName,
                'username' => $dbUser,
                'password' => $dbPass,
                'prefix' => $dbPrefix,
            ]);

            savapp_ensure_schema_pdo($pdo, $dbEngine, $dbPrefix);

            $nowSql = $dbEngine === 'postgresql' ? date('c') : date('Y-m-d H:i:s');
            $nowIso = date('c');
            $cfgSql = savapp_upsert_sql($dbEngine, $dbPrefix . 'configuration', ['name', 'value', 'date_upd'], 'name', ['value', 'date_upd']);
            $cfgStmt = $pdo->prepare($cfgSql);
            $cfgStmt->execute(['SAV_SHOP_NAME', $shopName, $nowSql]);
            $cfgStmt->execute(['SAV_SHOP_INFO_JSON', json_encode(['name' => $shopName, 'defaultTvaRate' => 20, 'intakeFeeDefault' => 20], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) ?: '{}', $nowSql]);

            $adminId = 'usr_admin_' . time();
            $passHash = savapp_hash_password_argon2id($adminPass);
            $usrSql = savapp_upsert_sql(
                $dbEngine,
                $dbPrefix . 'users',
                ['id_user', 'name', 'email', 'password_hash', 'role', 'title', 'has_passkey', 'has_totp_2fa', 'created_at'],
                'id_user',
                ['name', 'password_hash']
            );
            $usrStmt = $pdo->prepare($usrSql);
            $usrStmt->execute([
                $adminId,
                $adminName,
                $adminEmail,
                $passHash,
                'admin',
                'Directeur & Administrateur',
                savapp_bool_param($dbEngine, false),
                savapp_bool_param($dbEngine, false),
                $nowIso,
            ]);

            // Générer /config/settings.inc.php
            if (!is_dir($rootDir . '/config')) {
                mkdir($rootDir . '/config', 0775, true);
            }
            $appSecret = bin2hex(random_bytes(32));
            $settingsContent = "<?php\n"
                . "// Fichier généré par l'installeur sav.app le " . date('c') . "\n"
                . "define('_DB_ENGINE_', " . var_export($dbEngine, true) . ");\n"
                . "define('_DB_SERVER_', " . var_export($dbHost, true) . ");\n"
                . "define('_DB_PORT_', " . var_export($dbPort, true) . ");\n"
                . "define('_DB_NAME_', " . var_export($dbName, true) . ");\n"
                . "define('_DB_USER_', " . var_export($dbUser, true) . ");\n"
                . "define('_DB_PASSWD_', " . var_export($dbPass, true) . ");\n"
                . "define('_DB_PREFIX_', " . var_export($dbPrefix, true) . ");\n"
                . "define('_savapp_SECRET_', " . var_export($appSecret, true) . ");\n"
                . "define('_savapp_INSTALLED_', true);\n";
            file_put_contents($configFile, $settingsContent);
            chmod($configFile, 0600);
            savapp_write_install_lock($rootDir, [
                'dbEngine' => $dbEngine,
                'dbHost' => $dbHost,
                'dbPort' => $dbPort,
                'dbName' => $dbName,
                'dbPrefix' => $dbPrefix,
                'lockedBy' => $adminEmail,
            ]);

            $success = "Installation PHP terminée ({$dbEngine}) ! Tables '{$dbPrefix}*' créées, configuration écrite dans /config/settings.inc.php et verrou enregistré dans /var/install.lock. Vous pouvez désormais supprimer le dossier /install/.";
        } catch (Throwable $e) {
            savapp_log($rootDir, 'app', 'ERROR', 'PHP_INSTALL_ERROR', $e->getMessage());
            $error = savapp_public_error($e, "Erreur lors de l'installation. Vérifiez les paramètres SQL et consultez les journaux.");
        }
    }
}
?>
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= esc(strtoupper($coreVersion['name'])) ?> — Assistant d'Installation v<?= esc($coreVersion['shortVersion']) ?></title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 24px; }
    .wrap { max-width: 860px; margin: 0 auto; display: grid; gap: 20px; }
    .card { background: #020617; border: 1px solid #1e293b; border-radius: 16px; padding: 24px; }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
    .brand-logo { width: 38px; height: 38px; border-radius: 10px; background: #fff; padding: 4px; object-fit: contain; box-sizing: border-box; }
    .brand-badge { font-size: 12px; padding: 3px 8px; border-radius: 6px; background: #172554; color: #60a5fa; border: 1px solid #1e40af; font-family: ui-monospace, monospace; }
    h1, h2 { margin-top: 0; }
    label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 4px; margin-top: 10px; }
    input, select { width: 100%; box-sizing: border-box; padding: 9px 12px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 13px; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .btn { margin-top: 16px; background: #2563eb; color: #fff; border: 0; border-radius: 10px; padding: 10px 18px; font-weight: 600; cursor: pointer; font-size: 13px; }
    .ok { color: #34d399; }
    .ko { color: #f87171; }
    .alert { padding: 12px 16px; border-radius: 10px; font-size: 13px; }
    .alert-ok { background: #064e3b; border: 1px solid #059669; color: #a7f3d0; }
    .alert-err { background: #7f1d1d; border: 1px solid #dc2626; color: #fecaca; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 6px; font-size: 12px; }
    .footer { text-align: center; font-size: 12px; color: #64748b; font-family: ui-monospace, monospace; padding: 8px 0 16px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="brand">
        <img class="brand-logo" src="../public/favicon.svg" alt="<?= esc(strtoupper($coreVersion['name'])) ?>" />
        <strong style="font-size:18px;letter-spacing:-0.01em;"><?= esc(strtoupper($coreVersion['name'])) ?></strong>
        <span class="brand-badge">Assistant d'Installation v<?= esc($coreVersion['shortVersion']) ?></span>
      </div>
      <p style="font-size:13px;color:#94a3b8;margin-top:0;">Version Core : <code><?= esc($coreVersion['fullVersion']) ?></code> · Dossier d'installation : <code>/install/</code> · API PHP : <code>/api/index.php</code></p>
      <?php if ($success): ?><div class="alert alert-ok"><?= esc($success) ?></div><?php endif; ?>
      <?php if ($error): ?><div class="alert alert-err"><?= esc($error) ?></div><?php endif; ?>
      <ul style="font-size:13px;line-height:1.8;">
        <li>PHP >= 8.0 (actuel <?= esc(PHP_VERSION) ?>) : <strong class="<?= $checks['php'] ? 'ok' : 'ko' ?>"><?= $checks['php'] ? 'OK' : 'MANQUANT' ?></strong></li>
        <li>Extension ZipArchive : <strong class="<?= $checks['zip'] ? 'ok' : 'ko' ?>"><?= $checks['zip'] ? 'OK' : 'MANQUANT' ?></strong></li>
        <li>Extension PDO MySQL / MariaDB : <strong class="<?= $checks['pdo_mysql'] ? 'ok' : 'ko' ?>"><?= $checks['pdo_mysql'] ? 'OK' : 'ABSENT' ?></strong> · PDO PostgreSQL : <strong class="<?= $checks['pdo_pgsql'] ? 'ok' : 'ko' ?>"><?= $checks['pdo_pgsql'] ? 'OK' : 'ABSENT' ?></strong></li>
        <li>Écriture <code>/var/unpack/</code> &amp; <code>/modules/</code> &amp; <code>/config/</code> : <strong class="<?= ($checks['unpack_writable'] && $checks['modules_writable'] && $checks['config_writable']) ? 'ok' : 'ko' ?>"><?= ($checks['unpack_writable'] && $checks['modules_writable'] && $checks['config_writable']) ? 'OK' : 'DROITS REQUIS' ?></strong></li>
      </ul>
    </div>

    <div class="card">
      <h2>1. Déploiement des fichiers</h2>
      <p style="font-size:13px;color:#94a3b8;margin-bottom:0;">Pour des raisons de sécurité (prévention d'exécution de code non signé), l'upload direct d'archives <code>.zip</code> est désactivé dans l'installeur web. Déployez vos fichiers via SFTP ou votre pipeline CI/CD avant de configurer la base de données ci-dessous.</p>
    </div>

    <div class="card">
      <h2>2. Base de données (MySQL 8 / MariaDB / PostgreSQL) &amp; Compte Administrateur</h2>
      <form method="post">
        <input type="hidden" name="action" value="install_db" />
        <input type="hidden" name="csrf_token" value="<?= esc($installCsrfToken) ?>" />
        <div class="grid2">
          <div><label>Moteur SQL</label><select name="db_engine"><option value="mysql">MySQL 8 / MariaDB</option><option value="postgresql">PostgreSQL / Supabase</option></select></div>
          <div><label>Préfixe des tables</label><input name="db_prefix" value="sav_" required /></div>
          <div><label>Hôte SQL</label><input name="db_host" value="127.0.0.1" required /></div>
          <div><label>Port (3306 MySQL / 5432 PostgreSQL)</label><input name="db_port" type="number" value="3306" required /></div>
          <div><label>Nom de la base</label><input name="db_name" placeholder="savapp_prod" required /></div>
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

    <div class="footer"><?= esc($coreVersion['copyright']) ?> · Version Core : <?= esc($coreVersion['fullVersion']) ?></div>
  </div>
</body>
</html>
