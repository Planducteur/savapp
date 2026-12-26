<?php
/**
 * ============================================================================
 * sav.app Enterprise - API Webservice PHP (Architecture type PrestaShop)
 * ============================================================================
 * S'appuie sur le noyau partagé /classes/savappCore.php (zéro duplication) :
 * - En-têtes sécurité HTTP + compression Gzip + anti brute-force
 * - Cache /var/cache/ & journaux rotatifs /var/logs/
 * - Contrôle d'accès Bearer/RBAC pour mutations sensibles
 * - Pagination SQL (page, limit) sur clients, tickets, invoices, inventory
 * - Décompression sécurisée /var/unpack/ & gestion /modules/
 * ============================================================================
 */

declare(strict_types=1);

const PHP_LOGIN_ACCOUNT_LOCKED = 'ACCOUNT_LOCKED';
const PHP_LOGIN_MFA_REQUIRED = 'MFA_REQUIRED';

$rootDir = is_dir(dirname(__DIR__) . '/modules') || is_dir(dirname(__DIR__) . '/install')
    ? dirname(__DIR__)
    : __DIR__;

require_once $rootDir . '/classes/savappCore.php';

savapp_send_security_headers(true);
savapp_handle_same_origin_cors();

$unpackModulesDir = $rootDir . '/var/unpack/modules';
$unpackProjectDir = $rootDir . '/var/unpack/project';
$modulesDir = $rootDir . '/modules';
$installDir = $rootDir . '/install';
$configFile = $rootDir . '/config/settings.inc.php';

$cfg = savapp_load_db_config($rootDir);
$DB_HOST = $cfg['host'];
$DB_PORT = $cfg['port'];
$DB_NAME = $cfg['database'];
$DB_USER = $cfg['username'];
$DB_PASS = $cfg['password'];
$DB_PREFIX = $cfg['prefix'];

function savapp_obtain_uploaded_zip(array $body, int $maxZipBytes): array {
    if (isset($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
        if ((int)($_FILES['file']['size'] ?? 0) > $maxZipBytes) {
            throw new RuntimeException('Le fichier .zip dépasse la taille maximale autorisée.');
        }
        return ['path' => (string)$_FILES['file']['tmp_name'], 'isTemp' => false];
    }
    if (!empty($body['zipBase64'])) {
        $b64 = (string)$body['zipBase64'];
        if (str_contains($b64, ',')) {
            $b64 = substr($b64, strpos($b64, ',') + 1);
        }
        $raw = base64_decode($b64, true);
        if ($raw === false || strlen($raw) > $maxZipBytes) {
            throw new RuntimeException('Contenu zipBase64 invalide ou trop volumineux.');
        }
        $tmp = tempnam(sys_get_temp_dir(), 'savapp_zip_');
        if ($tmp === false) {
            throw new RuntimeException('Impossible de créer un fichier temporaire.');
        }
        file_put_contents($tmp, $raw);
        return ['path' => $tmp, 'isTemp' => true];
    }
    throw new RuntimeException("Aucun fichier .zip fourni (multipart 'file' ou JSON 'zipBase64').");
}

function savapp_php_require_mutation_auth(string $rootDir, array $cfg, bool $adminOnly = false, ?array $allowedRoles = null): array {
    if ($cfg['host'] === '' || $cfg['database'] === '' || $cfg['username'] === '') {
        http_response_code(503);
        echo json_encode(['success' => false, 'code' => 'NO_DB', 'error' => 'Base de données non configurée.']);
        exit;
    }
    try {
        $pdo = savapp_get_pdo($cfg);
        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$cfg['prefix']}users`")->fetch()['cnt'] ?? 0);
        if ($cnt === 0) {
            if (file_exists($rootDir . '/install/install.lock')) {
                http_response_code(401);
                echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'error' => 'Authentification requise.']);
                exit;
            }
            return ['sub' => 'bootstrap', 'role' => 'admin'];
        }
    } catch (Throwable $ignored) {
        http_response_code(503);
        echo json_encode(['success' => false, 'code' => 'DB_UNAVAILABLE', 'error' => 'Base de données indisponible.']);
        exit;
    }
    $payload = savapp_php_get_session($rootDir);
    if (!is_array($payload)) {
        savapp_log($rootDir, 'security', 'SECURITY', 'PHP_AUTH_REJECTED', 'Session absente ou invalide sur action PHP protégée');
        http_response_code(401);
        echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'error' => 'Authentification requise.']);
        exit;
    }
    $role = (string)($payload['role'] ?? '');
    $roles = $allowedRoles ?? ($adminOnly ? ['admin'] : ['admin', 'technician', 'receptionist']);
    if (!in_array($role, $roles, true)) {
        savapp_log($rootDir, 'security', 'SECURITY', 'PHP_RBAC_DENIED', "Rôle '{$role}' refusé sur action PHP", [
            'actorId' => (string)($payload['sub'] ?? ''),
            'actorRole' => $role,
        ]);
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'FORBIDDEN_ROLE', 'error' => 'Droits insuffisants.']);
        exit;
    }
    return $payload;
}

function savapp_php_get_session(string $rootDir): ?array {
    $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    if (str_starts_with($authHeader, 'Bearer ')) {
        $token = trim(substr($authHeader, 7));
        if ($token !== '') return savapp_verify_bearer_token($rootDir, $token);
    }
    $cookieToken = trim((string)($_COOKIE['savapp_access'] ?? ''));
    return $cookieToken !== '' ? savapp_verify_bearer_token($rootDir, $cookieToken) : null;
}

function savapp_php_require_csrf(string $rootDir, ?array $session = null): void {
    $csrf = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($csrf === '' || !savapp_verify_csrf_token_php($rootDir, $csrf, $session)) {
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'CSRF_INVALID', 'message' => 'Jeton CSRF invalide ou expiré.']);
        exit;
    }
}

$action = (string)($_GET['action'] ?? 'health');
$route = trim((string)($_GET['route'] ?? ''), '/');
$rawBody = (string)file_get_contents('php://input');
$body = json_decode($rawBody, true);
if (!is_array($body)) $body = [];

try {
    if ($route !== '') {
        $session = savapp_php_get_session($rootDir);
        switch ($route) {
            case 'auth/csrf':
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode(['success' => true, 'csrfToken' => savapp_issue_csrf_token($rootDir, $subj)]);
                exit;

            case 'auth/session':
                $authRequired = false;
                $dbConnected = false;
                $hasUsers = false;
                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdo = savapp_get_pdo($cfg);
                        $dbConnected = true;
                        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}users`")->fetch()['cnt'] ?? 0);
                        $hasUsers = $cnt > 0;
                        $authRequired = $hasUsers;
                    } catch (Throwable $ignored) {
                    }
                }
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode([
                    'authenticated' => is_array($session),
                    'authRequired' => $authRequired,
                    'dbConnected' => $dbConnected,
                    'hasUsers' => $hasUsers,
                    'user' => $session,
                    'csrfToken' => savapp_issue_csrf_token($rootDir, $subj),
                ]);
                exit;

            case 'auth/login':
                if (getenv('savapp_ENABLE_PHP_LOGIN') === 'false') {
                    http_response_code(403);
                    echo json_encode([
                        'success' => false,
                        'code' => 'PHP_LOGIN_DISABLED',
                        'message' => 'La connexion PHP directe est désactivée. Utilisez le serveur principal sécurisé.',
                    ]);
                    exit;
                }
                savapp_rate_limit_check($rootDir, 'php_login', 20, 60);
                if ($DB_HOST === '' || $DB_NAME === '' || $DB_USER === '') {
                    http_response_code(503);
                    echo json_encode(['success' => false, 'code' => 'NO_DB', 'message' => 'Base de données non configurée.']);
                    exit;
                }
                $loginEmail = strtolower(trim((string)($body['email'] ?? '')));
                $loginPass = (string)($body['password'] ?? '');
                if ($loginEmail === '' || $loginPass === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Email et mot de passe requis.']);
                    exit;
                }
                $lockKey = 'php_lock_' . hash('sha256', $loginEmail);
                $lockState = savapp_cache_get($rootDir, 'auth_lock', $lockKey);
                if (is_array($lockState) && !empty($lockState['lockedUntil']) && (int)$lockState['lockedUntil'] > time()) {
                    http_response_code(423);
                    echo json_encode([
                        'success' => false,
                        'code' => PHP_LOGIN_ACCOUNT_LOCKED,
                        'message' => 'Compte temporairement verrouillé suite à trop de tentatives. Réessayez plus tard.',
                    ]);
                    exit;
                }
                try {
                    $lPdo = savapp_get_pdo($cfg);
                    $stmt = $lPdo->prepare("SELECT `id_user`, `name`, `email`, `password_hash`, `role`, `title`, `has_passkey`, `has_totp_2fa`, `created_at` FROM `{$DB_PREFIX}users` WHERE LOWER(`email`) = ? LIMIT 1");
                    $stmt->execute([$loginEmail]);
                    $uRow = $stmt->fetch();
                    if (!$uRow || empty($uRow['password_hash']) || !password_verify($loginPass, (string)$uRow['password_hash'])) {
                        $fails = (is_array($lockState) ? (int)($lockState['fails'] ?? 0) : 0) + 1;
                        $lockedUntil = $fails >= 5 ? time() + 900 : 0;
                        savapp_cache_set($rootDir, 'auth_lock', $lockKey, ['fails' => $fails, 'lockedUntil' => $lockedUntil], 900);
                        savapp_log($rootDir, 'security', 'WARN', 'PHP_LOGIN_FAILED', 'Tentative de connexion PHP invalide', ['fails' => $fails]);
                        if ($lockedUntil > 0) {
                            http_response_code(423);
                            echo json_encode([
                                'success' => false,
                                'code' => PHP_LOGIN_ACCOUNT_LOCKED,
                                'message' => 'Compte temporairement verrouillé suite à trop de tentatives.',
                            ]);
                        } else {
                            http_response_code(401);
                            echo json_encode(['success' => false, 'message' => 'Identifiants invalides.']);
                        }
                        exit;
                    }
                    if (!empty($uRow['has_totp_2fa'])) {
                        http_response_code(403);
                        echo json_encode([
                            'success' => false,
                            'code' => PHP_LOGIN_MFA_REQUIRED,
                            'message' => 'Authentification à deux facteurs (2FA) requise via le serveur principal.',
                        ]);
                        exit;
                    }
                    savapp_cache_set($rootDir, 'auth_lock', $lockKey, ['fails' => 0, 'lockedUntil' => 0], 1);
                    $userObj = [
                        'id' => (string)$uRow['id_user'],
                        'name' => (string)$uRow['name'],
                        'email' => (string)$uRow['email'],
                        'role' => (string)$uRow['role'],
                        'title' => (string)($uRow['title'] ?? ''),
                        'hasPasskey' => (bool)$uRow['has_passkey'],
                        'hasTotp2fa' => (bool)$uRow['has_totp_2fa'],
                        'createdAt' => (string)($uRow['created_at'] ?? ''),
                    ];
                    $token = savapp_issue_bearer_token($rootDir, $userObj);
                    $csrfToken = savapp_issue_csrf_token($rootDir, 'usr:' . $userObj['id']);
                    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
                    setcookie('savapp_access', $token, [
                        'expires' => time() + savapp_get_access_ttl_seconds(),
                        'path' => '/',
                        'httponly' => true,
                        'secure' => $isHttps,
                        'samesite' => 'Lax',
                    ]);
                    echo json_encode([
                        'success' => true,
                        'user' => $userObj,
                        'csrfToken' => $csrfToken,
                    ]);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'ERROR', 'PHP_API_EXCEPTION', savapp_public_error($e));
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Erreur serveur lors de la connexion.']);
                }
                exit;

            case 'database/test-connection':
                $tHost = trim((string)($body['host'] ?? '127.0.0.1'));
                $tPort = (int)($body['port'] ?? 3306);
                $tDb = trim((string)($body['database'] ?? ''));
                $tUser = trim((string)($body['username'] ?? ''));
                $tPass = (string)($body['password'] ?? '');
                $tPrefix = trim((string)($body['prefix'] ?? 'sav_'));
                if ($tDb === '' || $tUser === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Nom de base et utilisateur SQL obligatoires.']);
                    exit;
                }
                if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $tPrefix)) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Préfixe SQL invalide.']);
                    exit;
                }
                try {
                    savapp_validate_db_host($tHost, $tPort);
                    $t0 = microtime(true);
                    $tPdo = new PDO("mysql:host={$tHost};port={$tPort};dbname={$tDb};charset=utf8mb4", $tUser, $tPass, [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_TIMEOUT => 5,
                    ]);
                    $latencyMs = (int)round((microtime(true) - $t0) * 1000);
                    $ver = (string)($tPdo->query('SELECT VERSION() as v')->fetch()['v'] ?? 'MySQL');
                    $tables = $tPdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
                    $hasUsers = false;
                    if (in_array($tPrefix . 'users', $tables, true)) {
                        $uCnt = (int)($tPdo->query("SELECT COUNT(*) as cnt FROM `{$tPrefix}users`")->fetch()['cnt'] ?? 0);
                        $hasUsers = $uCnt > 0;
                    }
                    echo json_encode([
                        'success' => true,
                        'latencyMs' => $latencyMs,
                        'message' => 'Connexion SQL réussie.',
                        'version' => $ver,
                        'tableCount' => count($tables),
                        'hasUsers' => $hasUsers,
                    ]);
                } catch (Throwable $e) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'latencyMs' => 0, 'message' => $e->getMessage()]);
                }
                exit;

            case 'database/connect':
                if (file_exists($installDir . '/install.lock') && file_exists($configFile)) {
                    $isAdmin = $session && (($session['role'] ?? '') === 'admin');
                    if (!$isAdmin) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Authentification administrateur requise.']);
                        exit;
                    }
                }
                $cHost = trim((string)($body['host'] ?? '127.0.0.1'));
                $cPort = (int)($body['port'] ?? 3306);
                $cDb = trim((string)($body['database'] ?? ''));
                $cUser = trim((string)($body['username'] ?? ''));
                $cPass = (string)($body['password'] ?? '');
                $cPrefix = trim((string)($body['prefix'] ?? 'sav_'));
                $initIfMissing = (bool)($body['initIfMissing'] ?? true);
                if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $cPrefix) || $cDb === '' || $cUser === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Paramètres de base de données invalides.']);
                    exit;
                }
                try {
                    savapp_validate_db_host($cHost, $cPort);
                    $t0 = microtime(true);
                    $cPdo = new PDO("mysql:host={$cHost};port={$cPort};dbname={$cDb};charset=utf8mb4", $cUser, $cPass, [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_EMULATE_PREPARES => false,
                    ]);
                    $latencyMs = (int)round((microtime(true) - $t0) * 1000);
                    $tables = $cPdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
                    if ($initIfMissing && !in_array($cPrefix . 'users', $tables, true)) {
                        $schemaPath = $installDir . '/sql/schema.sql';
                        if (!file_exists($schemaPath)) {
                            throw new RuntimeException('Fichier /install/sql/schema.sql introuvable.');
                        }
                        $sqlRaw = str_replace(["\r\n", "\r", '{{PREFIX}}'], ["\n", "\n", $cPrefix], (string)file_get_contents($schemaPath));
                        $sqlClean = (string)preg_replace('/^--.*$/m', '', $sqlRaw);
                        foreach (preg_split('/;\s*(?:\n|$)/', $sqlClean) ?: [] as $stmt) {
                            $trimmed = trim($stmt);
                            if ($trimmed !== '') {
                                $cPdo->exec($trimmed);
                            }
                        }
                    }
                    $hasUsers = false;
                    $tablesAfter = $cPdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
                    if (in_array($cPrefix . 'users', $tablesAfter, true)) {
                        $uCnt = (int)($cPdo->query("SELECT COUNT(*) as cnt FROM `{$cPrefix}users`")->fetch()['cnt'] ?? 0);
                        $hasUsers = $uCnt > 0;
                    }
                    if (!is_dir($rootDir . '/config')) {
                        mkdir($rootDir . '/config', 0775, true);
                    }
                    $appSecret = defined('_savapp_SECRET_') ? _savapp_SECRET_ : bin2hex(random_bytes(32));
                    $settingsContent = "<?php\n"
                        . "// Fichier généré par l'installeur sav.app le " . date('c') . "\n"
                        . "define('_DB_SERVER_', " . var_export($cHost, true) . ");\n"
                        . "define('_DB_PORT_', " . var_export($cPort, true) . ");\n"
                        . "define('_DB_NAME_', " . var_export($cDb, true) . ");\n"
                        . "define('_DB_USER_', " . var_export($cUser, true) . ");\n"
                        . "define('_DB_PASSWD_', " . var_export($cPass, true) . ");\n"
                        . "define('_DB_PREFIX_', " . var_export($cPrefix, true) . ");\n"
                        . "define('_savapp_SECRET_', " . var_export($appSecret, true) . ");\n"
                        . "define('_savapp_INSTALLED_', true);\n";
                    file_put_contents($configFile, $settingsContent);
                    @chmod($configFile, 0600);
                    $ver = (string)($cPdo->query('SELECT VERSION() as v')->fetch()['v'] ?? 'MySQL');
                    echo json_encode([
                        'success' => true,
                        'engine' => 'mysql',
                        'host' => $cHost,
                        'port' => $cPort,
                        'database' => $cDb,
                        'user' => $cUser,
                        'version' => $ver,
                        'latencyMs' => $latencyMs,
                        'hasUsers' => $hasUsers,
                        'message' => 'Base de données connectée et initialisée.',
                    ]);
                } catch (Throwable $e) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
                }
                exit;

            case 'database/commit-install-env':
                if (!file_exists($installDir . '/install.lock')) {
                    file_put_contents($installDir . '/install.lock', date('c'));
                }
                echo json_encode(['success' => true]);
                exit;

            case 'database/abort-install':
                echo json_encode(['success' => true]);
                exit;

            case 'auth/bootstrap':
                if ($DB_HOST === '' || $DB_NAME === '' || $DB_USER === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Base de données non configurée.']);
                    exit;
                }
                try {
                    $bPdo = savapp_get_pdo($cfg);
                    $existingUsers = (int)($bPdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}users`")->fetch()['cnt'] ?? 0);
                    if ($existingUsers > 0 && file_exists($installDir . '/install.lock')) {
                        http_response_code(403);
                        echo json_encode(['success' => false, 'message' => 'Un compte administrateur existe déjà.']);
                        exit;
                    }
                    $firstName = trim((string)($body['firstName'] ?? ''));
                    $lastName = trim((string)($body['lastName'] ?? ''));
                    $fullName = trim($firstName . ' ' . $lastName) ?: 'Administrateur';
                    $email = strtolower(trim((string)($body['email'] ?? '')));
                    $password = (string)($body['password'] ?? '');
                    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                        throw new RuntimeException('Email administrateur invalide.');
                    }
                    $pwdErr = savapp_validate_password_strength($password);
                    if ($pwdErr !== null) {
                        throw new RuntimeException($pwdErr);
                    }
                    $adminId = 'usr_admin_' . time();
                    $passHash = savapp_hash_password_argon2id($password);
                    $nowIso = date('c');
                    $usrStmt = $bPdo->prepare("INSERT INTO `{$DB_PREFIX}users` (`id_user`, `name`, `email`, `password_hash`, `role`, `title`, `has_passkey`, `has_totp_2fa`, `created_at`) VALUES (?, ?, ?, ?, 'admin', 'Directeur & Administrateur', 0, 0, ?) ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `password_hash` = VALUES(`password_hash`)");
                    $usrStmt->execute([$adminId, $fullName, $email, $passHash, $nowIso]);
                    $shopInfoPayload = is_array($body['shopInfo'] ?? null) ? $body['shopInfo'] : [];
                    $shopName = trim((string)($shopInfoPayload['name'] ?? 'Mon Atelier SAV'));
                    $cfgStmt = $bPdo->prepare("INSERT INTO `{$DB_PREFIX}configuration` (`name`, `value`, `date_upd`) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `date_upd` = NOW()");
                    $cfgStmt->execute(['SAV_SHOP_NAME', $shopName]);
                    $cfgStmt->execute(['SAV_SHOP_INFO_JSON', json_encode($shopInfoPayload)]);
                    file_put_contents($installDir . '/install.lock', $nowIso);
                    $adminUser = [
                        'id' => $adminId,
                        'name' => $fullName,
                        'email' => $email,
                        'role' => 'admin',
                        'title' => 'Directeur & Administrateur',
                        'hasPasskey' => false,
                        'hasTotp2fa' => false,
                        'createdAt' => $nowIso,
                    ];
                    $token = savapp_issue_bearer_token($rootDir, $adminUser);
                    $csrfToken = savapp_issue_csrf_token($rootDir, 'usr:' . $adminId);
                    echo json_encode([
                        'success' => true,
                        'user' => $adminUser,
                        'token' => $token,
                        'csrfToken' => $csrfToken,
                    ]);
                } catch (Throwable $e) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
                }
                exit;

            case 'database/status':
                $isAdmin = $session && (($session['role'] ?? '') === 'admin');
                $configured = ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '');
                if (!$isAdmin) {
                    http_response_code($session ? 403 : 401);
                    echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Authentification administrateur requise.']);
                    exit;
                }
                if (!$configured) {
                    echo json_encode(['connected' => false, 'configured' => false, 'hasUsers' => false]);
                    exit;
                }
                try {
                    $pdo = savapp_get_pdo($cfg);
                    $uCount = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}users`")->fetch()['cnt'] ?? 0);
                    $ver = (string)($pdo->query('SELECT VERSION() as v')->fetch()['v'] ?? 'MySQL');
                    echo json_encode([
                        'connected' => true,
                        'configured' => true,
                        'engine' => 'mariadb',
                        'host' => $DB_HOST,
                        'port' => $DB_PORT,
                        'database' => $DB_NAME,
                        'user' => $DB_USER,
                        'prefix' => $DB_PREFIX,
                        'version' => $ver,
                        'hasUsers' => $uCount > 0,
                    ]);
                } catch (Throwable $e) {
                    echo json_encode(['connected' => false, 'configured' => true, 'hasUsers' => false]);
                }
                exit;

            case 'database/sync':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                savapp_php_require_csrf($rootDir, $actor);
                $pdo = savapp_get_pdo($cfg);
                $pdo->beginTransaction();
                try {
                    if (is_array($body['clients'] ?? null)) {
                        $cStmt = $pdo->prepare("
                            INSERT INTO `{$DB_PREFIX}clients`
                            (`id_client`, `civility`, `firstname`, `lastname`, `company`, `email`, `phone`, `address`, `postal_code`, `city`, `siret`, `loyalty_points`, `is_anonymized`, `archived`, `created_at`)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE
                            `civility` = VALUES(`civility`), `firstname` = VALUES(`firstname`), `lastname` = VALUES(`lastname`),
                            `company` = VALUES(`company`), `email` = VALUES(`email`), `phone` = VALUES(`phone`),
                            `address` = VALUES(`address`), `postal_code` = VALUES(`postal_code`), `city` = VALUES(`city`),
                            `siret` = VALUES(`siret`), `loyalty_points` = VALUES(`loyalty_points`),
                            `is_anonymized` = VALUES(`is_anonymized`), `archived` = VALUES(`archived`)
                        ");
                        foreach ($body['clients'] as $c) {
                            if (!is_array($c) || empty($c['id'])) continue;
                            $cStmt->execute([
                                (string)$c['id'],
                                (string)($c['civility'] ?? 'M.'),
                                savapp_encrypt_db_field($rootDir, (string)($c['firstName'] ?? '')),
                                savapp_encrypt_db_field($rootDir, (string)($c['lastName'] ?? '')),
                                !empty($c['company']) ? savapp_encrypt_db_field($rootDir, (string)$c['company']) : null,
                                savapp_encrypt_db_field($rootDir, (string)($c['email'] ?? '')),
                                savapp_encrypt_db_field($rootDir, (string)($c['phone'] ?? '')),
                                savapp_encrypt_db_field($rootDir, (string)($c['address'] ?? '')),
                                !empty($c['postalCode']) ? savapp_encrypt_db_field($rootDir, (string)$c['postalCode']) : null,
                                !empty($c['city']) ? savapp_encrypt_db_field($rootDir, (string)$c['city']) : null,
                                !empty($c['siret']) ? savapp_encrypt_db_field($rootDir, (string)$c['siret']) : null,
                                (int)($c['loyaltyPoints'] ?? 0),
                                !empty($c['anonymized']) ? 1 : 0,
                                !empty($c['archived']) ? 1 : 0,
                                (string)($c['createdAt'] ?? date('c')),
                            ]);
                        }
                    }

                    if (is_array($body['tickets'] ?? null)) {
                        $tStmt = $pdo->prepare("
                            INSERT INTO `{$DB_PREFIX}tickets`
                            (`id_ticket`, `code`, `id_client`, `client_json`, `status`, `urgency`, `assigned_technician_id`, `assigned_technician_name`, `device_json`, `reported_problem`, `symptoms_json`, `diagnostic_notes_json`, `allocated_parts_json`, `labor_items_json`, `intake_fee`, `qualirepar_bonus`, `deposit_paid`, `total_ht`, `total_tva`, `total_ttc`, `balance_due`, `devis_json`, `tiime_invoice_json`, `invoice_id`, `invoice_number`, `applied_credits_json`, `history_json`, `origin_intervention_id`, `origin_intervention_number`, `created_at`, `updated_at`)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE
                            `status` = VALUES(`status`), `urgency` = VALUES(`urgency`),
                            `assigned_technician_id` = VALUES(`assigned_technician_id`), `assigned_technician_name` = VALUES(`assigned_technician_name`),
                            `client_json` = VALUES(`client_json`), `device_json` = VALUES(`device_json`), `reported_problem` = VALUES(`reported_problem`),
                            `symptoms_json` = VALUES(`symptoms_json`), `diagnostic_notes_json` = VALUES(`diagnostic_notes_json`),
                            `allocated_parts_json` = VALUES(`allocated_parts_json`), `labor_items_json` = VALUES(`labor_items_json`),
                            `intake_fee` = VALUES(`intake_fee`), `qualirepar_bonus` = VALUES(`qualirepar_bonus`), `deposit_paid` = VALUES(`deposit_paid`),
                            `total_ht` = VALUES(`total_ht`), `total_tva` = VALUES(`total_tva`), `total_ttc` = VALUES(`total_ttc`), `balance_due` = VALUES(`balance_due`),
                            `devis_json` = VALUES(`devis_json`), `tiime_invoice_json` = VALUES(`tiime_invoice_json`),
                            `invoice_id` = VALUES(`invoice_id`), `invoice_number` = VALUES(`invoice_number`),
                            `applied_credits_json` = VALUES(`applied_credits_json`), `history_json` = VALUES(`history_json`),
                            `updated_at` = VALUES(`updated_at`)
                        ");
                        foreach ($body['tickets'] as $t) {
                            if (!is_array($t) || empty($t['id']) || empty($t['code'])) continue;
                            $tStmt->execute([
                                (string)$t['id'],
                                (string)$t['code'],
                                (string)($t['clientId'] ?? ''),
                                json_encode($t['client'] ?? null),
                                (string)($t['status'] ?? 'RECUEILLI'),
                                (string)($t['urgency'] ?? 'normale'),
                                $t['assignedTechnicianId'] ?? null,
                                $t['assignedTechnicianName'] ?? null,
                                json_encode($t['device'] ?? []),
                                (string)($t['reportedProblem'] ?? ''),
                                json_encode($t['symptoms'] ?? []),
                                json_encode($t['diagnosticNotes'] ?? []),
                                json_encode($t['allocatedParts'] ?? []),
                                json_encode($t['laborItems'] ?? []),
                                (float)($t['intakeFee'] ?? 0),
                                (float)($t['qualireparBonus'] ?? 0),
                                (float)($t['depositPaid'] ?? 0),
                                (float)($t['totalHT'] ?? 0),
                                (float)($t['totalTVA'] ?? 0),
                                (float)($t['totalTTC'] ?? 0),
                                (float)($t['balanceDue'] ?? 0),
                                isset($t['devis']) ? json_encode($t['devis']) : null,
                                isset($t['tiimeInvoice']) ? json_encode($t['tiimeInvoice']) : null,
                                $t['invoiceId'] ?? null,
                                $t['invoiceNumber'] ?? null,
                                isset($t['appliedCredits']) ? json_encode($t['appliedCredits']) : null,
                                json_encode($t['history'] ?? []),
                                $t['originInterventionId'] ?? null,
                                $t['originInterventionNumber'] ?? null,
                                (string)($t['createdAt'] ?? date('c')),
                                (string)($t['updatedAt'] ?? date('c')),
                            ]);
                        }
                    }

                    if (is_array($body['inventory'] ?? null)) {
                        $iStmt = $pdo->prepare("
                            INSERT INTO `{$DB_PREFIX}inventory`
                            (`id_item`, `sku`, `barcode`, `name`, `category`, `sub_category`, `brand`, `model`, `stock_type`, `quantity`, `min_threshold`, `buy_price_ht`, `sell_price_ht`, `tva_rate`, `sell_price_ttc`, `shelf_location`, `supplier`, `compatibility_json`, `warranty_months`, `warranty_terms`)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE
                            `sku` = VALUES(`sku`), `barcode` = VALUES(`barcode`), `name` = VALUES(`name`),
                            `category` = VALUES(`category`), `sub_category` = VALUES(`sub_category`), `brand` = VALUES(`brand`), `model` = VALUES(`model`),
                            `stock_type` = VALUES(`stock_type`), `quantity` = VALUES(`quantity`), `min_threshold` = VALUES(`min_threshold`),
                            `buy_price_ht` = VALUES(`buy_price_ht`), `sell_price_ht` = VALUES(`sell_price_ht`), `tva_rate` = VALUES(`tva_rate`),
                            `sell_price_ttc` = VALUES(`sell_price_ttc`), `shelf_location` = VALUES(`shelf_location`), `supplier` = VALUES(`supplier`),
                            `compatibility_json` = VALUES(`compatibility_json`), `warranty_months` = VALUES(`warranty_months`), `warranty_terms` = VALUES(`warranty_terms`)
                        ");
                        foreach ($body['inventory'] as $item) {
                            if (!is_array($item) || empty($item['id']) || empty($item['sku'])) continue;
                            $iStmt->execute([
                                (string)$item['id'],
                                (string)$item['sku'],
                                $item['barcode'] ?? null,
                                (string)($item['name'] ?? ''),
                                (string)($item['category'] ?? ''),
                                $item['subCategory'] ?? null,
                                $item['brand'] ?? null,
                                $item['model'] ?? null,
                                ($item['stockType'] ?? 'atelier') === 'boutique' ? 'boutique' : 'atelier',
                                (int)($item['quantity'] ?? 0),
                                (int)($item['minThreshold'] ?? 2),
                                (float)($item['buyPriceHT'] ?? 0),
                                (float)($item['sellPriceHT'] ?? 0),
                                (float)($item['tvaRate'] ?? 20),
                                (float)($item['sellPriceTTC'] ?? 0),
                                $item['shelfLocation'] ?? null,
                                $item['supplier'] ?? null,
                                isset($item['compatibility']) ? json_encode($item['compatibility']) : null,
                                isset($item['warrantyMonths']) ? (int)$item['warrantyMonths'] : null,
                                $item['warrantyTerms'] ?? null,
                            ]);
                        }
                    }

                    if (is_array($body['invoices'] ?? null)) {
                        $invStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}invoices` (`id_invoice`, `invoice_number`, `payload_json`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `invoice_number` = VALUES(`invoice_number`), `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['invoices'] as $inv) {
                            if (!is_array($inv) || empty($inv['id'])) continue;
                            $invStmt->execute([(string)$inv['id'], (string)($inv['invoiceNumber'] ?? $inv['number'] ?? $inv['id']), json_encode($inv)]);
                        }
                    }

                    if (is_array($body['devisList'] ?? null)) {
                        $dStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}devis` (`id_devis`, `devis_number`, `payload_json`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `devis_number` = VALUES(`devis_number`), `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['devisList'] as $dv) {
                            if (!is_array($dv) || empty($dv['id'])) continue;
                            $dStmt->execute([(string)$dv['id'], (string)($dv['devisNumber'] ?? $dv['number'] ?? $dv['id']), json_encode($dv)]);
                        }
                    }

                    if (is_array($body['creditNotes'] ?? null)) {
                        $cnStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}credit_notes` (`id_credit`, `credit_number`, `payload_json`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `credit_number` = VALUES(`credit_number`), `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['creditNotes'] as $cn) {
                            if (!is_array($cn) || empty($cn['id'])) continue;
                            $cnStmt->execute([(string)$cn['id'], (string)($cn['creditNumber'] ?? $cn['number'] ?? $cn['id']), json_encode($cn)]);
                        }
                    }

                    if (is_array($body['vouchers'] ?? null)) {
                        $vStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}vouchers` (`id_voucher`, `code`, `payload_json`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `code` = VALUES(`code`), `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['vouchers'] as $vc) {
                            if (!is_array($vc) || empty($vc['id'])) continue;
                            $vStmt->execute([(string)$vc['id'], (string)($vc['code'] ?? $vc['id']), json_encode($vc)]);
                        }
                    }

                    if (is_array($body['agendaEvents'] ?? null)) {
                        $agStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}agenda_events` (`id_event`, `payload_json`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['agendaEvents'] as $ag) {
                            if (!is_array($ag) || empty($ag['id'])) continue;
                            $agStmt->execute([(string)$ag['id'], json_encode($ag)]);
                        }
                    }

                    if (is_array($body['interventions'] ?? null)) {
                        $inStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}interventions` (`id_intervention`, `intervention_number`, `payload_json`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `intervention_number` = VALUES(`intervention_number`), `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['interventions'] as $it) {
                            if (!is_array($it) || empty($it['id'])) continue;
                            $inStmt->execute([(string)$it['id'], (string)($it['interventionNumber'] ?? $it['number'] ?? $it['id']), json_encode($it)]);
                        }
                    }

                    if (is_array($body['catalogServices'] ?? null)) {
                        $csStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}catalog_services` (`id_service`, `payload_json`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`)");
                        foreach ($body['catalogServices'] as $cs) {
                            if (!is_array($cs) || empty($cs['id'])) continue;
                            $csStmt->execute([(string)$cs['id'], json_encode($cs)]);
                        }
                    }

                    $cfgStmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}configuration` (`name`, `value`, `date_upd`) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `date_upd` = NOW()");
                    if (is_array($body['shopInfo'] ?? null)) {
                        $cfgStmt->execute(['SAV_SHOP_INFO_JSON', json_encode($body['shopInfo'])]);
                    }
                    if (is_array($body['tiimeConfig'] ?? null)) {
                        $cfgStmt->execute(['SAV_TIIME_CONFIG_JSON', json_encode($body['tiimeConfig'])]);
                    }
                    if (is_array($body['catalogs'] ?? null)) {
                        $cfgStmt->execute(['SAV_CATALOGS_JSON', json_encode($body['catalogs'])]);
                    }

                    $pdo->commit();
                    savapp_cache_clear($rootDir);
                    echo json_encode(['success' => true, 'syncedAt' => date('c')]);
                } catch (Throwable $e) {
                    if ($pdo->inTransaction()) $pdo->rollBack();
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
                }
                exit;

            case 'database/pull':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                $pdo = savapp_get_pdo($cfg);
                $isAdminActor = ($actor['role'] ?? '') === 'admin';
                $actorId = (string)($actor['sub'] ?? '');
                $mode = (string)($_GET['mode'] ?? 'full');
                $sectionsParam = (string)($_GET['sections'] ?? '');
                $sections = $sectionsParam !== '' ? array_flip(explode(',', $sectionsParam)) : null;

                $shouldLoad = static fn(string $name) => $sections === null || isset($sections[$name]) || $mode === 'full';

                $users = [];
                if ($shouldLoad('users')) {
                    foreach ($pdo->query("SELECT `id_user`, `name`, `email`, `role`, `title`, `phone`, `has_passkey`, `has_totp_2fa`, `created_at` FROM `{$DB_PREFIX}users` LIMIT 100")->fetchAll() as $u) {
                        $users[] = [
                            'id' => $u['id_user'],
                            'name' => $u['name'],
                            'email' => $u['email'],
                            'role' => $u['role'],
                            'title' => $u['title'] ?? '',
                            'phone' => ($isAdminActor || (string)$u['id_user'] === $actorId) ? ($u['phone'] ?? '') : '',
                            'hasPasskey' => (bool)$u['has_passkey'],
                            'has2FA' => (bool)$u['has_totp_2fa'],
                            'createdAt' => $u['created_at'] ?? '',
                        ];
                    }
                }

                $clients = [];
                if ($shouldLoad('clients')) {
                    $clientLimit = $mode === 'light' ? 50 : 500;
                    foreach ($pdo->query("SELECT `id_client`, `civility`, `firstname`, `lastname`, `company`, `email`, `phone`, `address`, `postal_code`, `city`, `siret`, `loyalty_points`, `is_anonymized`, `archived`, `created_at` FROM `{$DB_PREFIX}clients` ORDER BY `created_at` DESC LIMIT {$clientLimit}")->fetchAll() as $c) {
                        $clients[] = savapp_redact_client_for_actor($actor, [
                            'id' => $c['id_client'],
                            'civility' => $c['civility'] ?? 'M.',
                            'firstName' => savapp_decrypt_db_field($rootDir, (string)($c['firstname'] ?? '')),
                            'lastName' => savapp_decrypt_db_field($rootDir, (string)($c['lastname'] ?? '')),
                            'company' => isset($c['company']) && $c['company'] !== null && $c['company'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['company']) : null,
                            'email' => savapp_decrypt_db_field($rootDir, (string)($c['email'] ?? '')),
                            'phone' => savapp_decrypt_db_field($rootDir, (string)($c['phone'] ?? '')),
                            'address' => savapp_decrypt_db_field($rootDir, (string)($c['address'] ?? '')),
                            'postalCode' => isset($c['postal_code']) && $c['postal_code'] !== null && $c['postal_code'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['postal_code']) : null,
                            'city' => isset($c['city']) && $c['city'] !== null && $c['city'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['city']) : null,
                            'siret' => isset($c['siret']) && $c['siret'] !== null && $c['siret'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['siret']) : null,
                            'loyaltyPoints' => (int)($c['loyalty_points'] ?? 0),
                            'anonymized' => (bool)($c['is_anonymized'] ?? false),
                            'archived' => (bool)($c['archived'] ?? false),
                            'createdAt' => $c['created_at'] ?? '',
                        ]);
                    }
                }

                $tickets = [];
                $accessibleTicketIds = [];
                if ($shouldLoad('tickets')) {
                    $ticketLimit = $mode === 'light' ? 50 : 200;
                    $tSql = ($actor['role'] ?? '') === 'technician'
                        ? "SELECT `id_ticket`, `code`, `id_client`, `client_json`, `status`, `urgency`, `assigned_technician_id`, `assigned_technician_name`, `device_json`, `reported_problem`, `total_ht`, `total_tva`, `total_ttc`, `balance_due`, `invoice_id`, `invoice_number`, `created_at`, `updated_at` FROM `{$DB_PREFIX}tickets` WHERE (`assigned_technician_id` IS NULL OR `assigned_technician_id` = ?) ORDER BY `created_at` DESC LIMIT {$ticketLimit}"
                        : "SELECT `id_ticket`, `code`, `id_client`, `client_json`, `status`, `urgency`, `assigned_technician_id`, `assigned_technician_name`, `device_json`, `reported_problem`, `total_ht`, `total_tva`, `total_ttc`, `balance_due`, `invoice_id`, `invoice_number`, `created_at`, `updated_at` FROM `{$DB_PREFIX}tickets` ORDER BY `created_at` DESC LIMIT {$ticketLimit}";
                    $tStmt = $pdo->prepare($tSql);
                    $tStmt->execute(($actor['role'] ?? '') === 'technician' ? [$actorId] : []);
                    foreach ($tStmt->fetchAll() as $t) {
                        $accessibleTicketIds[(string)$t['id_ticket']] = true;
                        $tickets[] = savapp_redact_ticket_for_actor($actor, [
                            'id' => $t['id_ticket'],
                            'code' => $t['code'],
                            'clientId' => $t['id_client'],
                            'client' => json_decode((string)($t['client_json'] ?? 'null'), true),
                            'status' => $t['status'],
                            'urgency' => $t['urgency'],
                            'assignedTechnicianId' => $t['assigned_technician_id'],
                            'assignedTechnicianName' => $t['assigned_technician_name'],
                            'device' => json_decode((string)($t['device_json'] ?? 'null'), true),
                            'reportedProblem' => $t['reported_problem'],
                            'totalHT' => (float)$t['total_ht'],
                            'totalTVA' => (float)$t['total_tva'],
                            'totalTTC' => (float)$t['total_ttc'],
                            'balanceDue' => (float)$t['balance_due'],
                            'invoiceId' => $t['invoice_id'],
                            'invoiceNumber' => $t['invoice_number'],
                            'createdAt' => $t['created_at'],
                            'updatedAt' => $t['updated_at'],
                        ]);
                    }
                }

                $invoices = [];
                if ($shouldLoad('invoices')) {
                    $invLimit = $mode === 'light' ? 50 : 200;
                    foreach ($pdo->query("SELECT `id_invoice`, `invoice_number`, `payload_json` FROM `{$DB_PREFIX}invoices` ORDER BY `id_invoice` DESC LIMIT {$invLimit}")->fetchAll() as $inv) {
                        $dec = json_decode((string)$inv['payload_json'], true);
                        if (!is_array($dec)) continue;
                        if (($actor['role'] ?? '') === 'technician') {
                            $linkedTicket = (string)($dec['ticketId'] ?? '');
                            if ($linkedTicket === '' || !isset($accessibleTicketIds[$linkedTicket])) continue;
                        }
                        $invoices[] = $dec;
                    }
                }

                $inventory = [];
                if ($shouldLoad('inventory')) {
                    $invCountLimit = $mode === 'light' ? 100 : 500;
                    $inventory = $pdo->query("SELECT `id_item` as `id`, `sku`, `name`, `category`, `sub_category` as `subCategory`, `brand`, `model`, `stock_type` as `stockType`, `quantity`, `min_threshold` as `minThreshold`, `buy_price_ht` as `buyPriceHT`, `sell_price_ht` as `sellPriceHT`, `tva_rate` as `tvaRate`, `sell_price_ttc` as `sellPriceTTC`, `supplier` FROM `{$DB_PREFIX}inventory` ORDER BY `name` ASC LIMIT {$invCountLimit}")->fetchAll();
                }

                $modules = $shouldLoad('modules') ? savapp_redact_modules_list(savapp_read_modules_from_disk($modulesDir), $isAdminActor) : [];
                $shopInfo = null;
                if ($shouldLoad('shopInfo')) {
                    $cfgRows = $pdo->query("SELECT `name`, `value` FROM `{$DB_PREFIX}configuration` WHERE `name` = 'SAV_SHOP_INFO_JSON'")->fetchAll();
                    foreach ($cfgRows as $cr) {
                        $shopInfo = json_decode((string)$cr['value'], true);
                    }
                }

                header('Cache-Control: no-store');
                echo json_encode([
                    'success' => true,
                    'mode' => $mode,
                    'data' => savapp_redact_full_state_for_actor($actor, [
                        'users' => $users,
                        'clients' => $clients,
                        'tickets' => $tickets,
                        'invoices' => $invoices,
                        'inventory' => $inventory,
                        'modules' => $modules,
                        'shopInfo' => $shopInfo,
                    ]),
                ]);
                exit;

            case 'modules':
                $isAdminMods = $session && (($session['role'] ?? '') === 'admin');
                echo json_encode(['success' => true, 'modules' => savapp_redact_modules_list(savapp_read_modules_from_disk($modulesDir), $isAdminMods)]);
                exit;

            case 'webhooks/payment':
                savapp_rate_limit_check($rootDir, 'php_webhook', 60, 60);
                $whSecret = trim((string)getenv('savapp_WEBHOOK_SECRET'));
                if ($whSecret === '') {
                    $whSecret = savapp_resolve_php_secret($rootDir);
                }
                $check = savapp_verify_hmac_sha512_antireplay(
                    $rootDir,
                    $rawBody,
                    (string)($_SERVER['HTTP_X_savapp_SIGNATURE'] ?? ''),
                    (string)($_SERVER['HTTP_X_savapp_TIMESTAMP'] ?? ''),
                    (string)($_SERVER['HTTP_X_savapp_NONCE'] ?? ''),
                    $whSecret
                );
                if (!$check['valid']) {
                    savapp_log($rootDir, 'security', 'SECURITY', 'PHP_WEBHOOK_BLOCKED', (string)($check['code'] ?? 'INVALID'));
                    http_response_code(($check['code'] ?? '') === 'REPLAY_ATTACK_DETECTED' ? 409 : 401);
                    echo json_encode(['success' => false, 'code' => $check['code'], 'message' => $check['message']]);
                    exit;
                }
                echo json_encode(['success' => true, 'verified' => true, 'algorithm' => 'HMAC-SHA512', 'antiReplay' => 'timestamp<=300s+nonce']);
                exit;

            case 'system/prerequisites':
                header('Cache-Control: no-store');
                $phpOk = version_compare(PHP_VERSION, '8.0.0', '>=');
                $pdoMysqlOk = extension_loaded('pdo_mysql');
                $cacheWritable = is_dir($rootDir . '/var/cache') ? is_writable($rootDir . '/var/cache') : is_writable($rootDir);
                $logsWritable = is_dir($rootDir . '/var/logs') ? is_writable($rootDir . '/var/logs') : is_writable($rootDir);
                $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
                $hostName = explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0];
                $isLocalhost = in_array($hostName, ['localhost', '127.0.0.1', '::1'], true);
                echo json_encode([
                    'success' => true,
                    'runtime' => 'php',
                    'checks' => [
                        'node' => ['ok' => $phpOk, 'version' => 'PHP ' . PHP_VERSION, 'runtime' => 'php'],
                        'sqlDrivers' => ['ok' => $pdoMysqlOk, 'postgresql' => extension_loaded('pdo_pgsql'), 'mysql' => $pdoMysqlOk],
                        'crypto' => ['ok' => function_exists('random_bytes')],
                        'storage' => ['ok' => $cacheWritable && $logsWritable, 'cacheWritable' => $cacheWritable, 'logsWritable' => $logsWritable],
                        'transport' => ['ok' => $isHttps || $isLocalhost, 'https' => $isHttps, 'localhost' => $isLocalhost],
                    ],
                ]);
                exit;

            case 'system/architecture':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                echo json_encode([
                    'architecture' => 'prestashop-php-compiled',
                    'runtime' => 'PHP ' . PHP_VERSION,
                    'compiledFrontend' => file_exists($rootDir . '/dist/index.html') || file_exists($rootDir . '/index.html'),
                    'directories' => [
                        'install' => ['path' => '/install', 'exists' => is_dir($installDir), 'locked' => file_exists($installDir . '/install.lock')],
                        'modules' => ['path' => '/modules', 'exists' => is_dir($modulesDir)],
                        'api' => ['path' => '/api/index.php', 'exists' => true],
                    ],
                ]);
                exit;

            default:
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Route API introuvable.']);
                exit;
        }
    }

    switch ($action) {
        case 'health':
            echo json_encode(['status' => 'ok']);
            break;

        case 'unpack_status':
            if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                http_response_code(405);
                echo json_encode(['success' => false, 'error' => 'Méthode POST requise.']);
                exit;
            }
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            header('Cache-Control: no-store');
            echo json_encode([
                'success' => true,
                'directories' => [
                    'install' => ['path' => '/install', 'exists' => is_dir($installDir), 'locked' => file_exists($installDir . '/install.lock')],
                    'unpackModules' => ['path' => '/var/unpack/modules', 'exists' => is_dir($unpackModulesDir), 'writable' => is_writable($unpackModulesDir) || is_writable($rootDir)],
                    'unpackProject' => ['path' => '/var/unpack/project', 'exists' => is_dir($unpackProjectDir), 'writable' => is_writable($unpackProjectDir) || is_writable($rootDir)],
                    'cache' => ['path' => '/var/cache', 'exists' => is_dir($rootDir . '/var/cache'), 'writable' => is_writable($rootDir . '/var/cache') || is_writable($rootDir)],
                    'logs' => ['path' => '/var/logs', 'exists' => is_dir($rootDir . '/var/logs'), 'writable' => is_writable($rootDir . '/var/logs') || is_writable($rootDir)],
                    'modules' => ['path' => '/modules', 'exists' => is_dir($modulesDir), 'count' => count(savapp_read_modules_from_disk($modulesDir))],
                    'api' => ['path' => '/api/index.php', 'exists' => file_exists($rootDir . '/api/index.php')],
                ],
            ]);
            break;

        case 'cache_clear':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            $cleared = savapp_cache_clear($rootDir);
            savapp_log($rootDir, 'app', 'INFO', 'PHP_CACHE_CLEARED', "Cache /var/cache/ vidé via PHP ({$cleared} fichiers)");
            echo json_encode(['success' => true, 'clearedFiles' => $cleared, 'message' => "Cache PHP vidé ({$cleared} fichiers)."]);
            break;

        case 'test':
            if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                http_response_code(405);
                echo json_encode(['success' => false, 'error' => 'Méthode POST requise.']);
                exit;
            }
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            $start = microtime(true);
            $pdo = savapp_get_pdo($cfg);
            $info = $pdo->query('SELECT VERSION() as v, DATABASE() as db, NOW() as server_now')->fetch();
            $latency = round((microtime(true) - $start) * 1000, 2);
            $tblStmt = $pdo->prepare('SELECT count(*) as cnt FROM information_schema.tables WHERE table_schema = ?');
            $tblStmt->execute([$DB_NAME]);
            $tblCount = (int)($tblStmt->fetch()['cnt'] ?? 0);
            echo json_encode([
                'success' => true,
                'message' => "Connexion réussie au serveur MySQL {$DB_HOST}:{$DB_PORT}",
                'latencyMs' => $latency,
                'version' => $info['v'] ?? '',
                'database' => $info['db'] ?? $DB_NAME,
                'tablesCount' => $tblCount,
                'serverTime' => $info['server_now'] ?? date('c'),
            ]);
            break;

        case 'init_tables':
            if (file_exists($installDir . '/install.lock') && file_exists($configFile)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Installation verrouillée (/install/install.lock).']);
                exit;
            }
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            $pdo = savapp_get_pdo($cfg);
            $schemaFile = $installDir . '/sql/schema.sql';
            if (!file_exists($schemaFile)) {
                throw new RuntimeException('Fichier /install/sql/schema.sql introuvable.');
            }
            $sqlRaw = str_replace('{{PREFIX}}', $DB_PREFIX, (string)file_get_contents($schemaFile));
            $executed = 0;
            foreach (explode(";\n", $sqlRaw) as $stmt) {
                $trimmed = trim($stmt);
                if ($trimmed !== '' && !str_starts_with($trimmed, '--')) {
                    $pdo->exec($trimmed);
                    $executed++;
                }
            }
            savapp_cache_clear($rootDir);
            echo json_encode([
                'success' => true,
                'message' => "Schéma complet ({$executed} instructions SQL) initialisé avec préfixe '{$DB_PREFIX}'.",
            ]);
            break;

        case 'modules_list':
            $mlSession = savapp_php_get_session($rootDir);
            $isAdminMl = $mlSession && (($mlSession['role'] ?? '') === 'admin');
            $cachedModules = savapp_cache_get($rootDir, 'modules', 'all_php');
            if ($cachedModules !== null) {
                header('X-savapp-Cache: HIT');
                echo json_encode(['success' => true, 'modules' => savapp_redact_modules_list($cachedModules, $isAdminMl), 'cached' => true]);
                break;
            }
            $diskModules = savapp_read_modules_from_disk($modulesDir);
            $byId = [];
            foreach ($diskModules as $m) $byId[$m['id']] = $m;
            if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                try {
                    $pdo = savapp_get_pdo($cfg);
                    $rows = $pdo->query("SELECT payload_json FROM `{$DB_PREFIX}modules`")->fetchAll();
                    foreach ($rows as $r) {
                        $dec = json_decode((string)$r['payload_json'], true);
                        if (is_array($dec) && !empty($dec['id'])) {
                            $byId[$dec['id']] = array_merge($byId[$dec['id']] ?? [], $dec);
                        }
                    }
                } catch (Throwable $ignored) {
                }
            }
            $list = array_values($byId);
            savapp_cache_set($rootDir, 'modules', 'all_php', $list, 120);
            echo json_encode(['success' => true, 'modules' => savapp_redact_modules_list($list, $isAdminMl)]);
            break;

        case 'module_install_zip':
            savapp_rate_limit_check($rootDir, 'php_zip_upload', 15, 300);
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            $zipInput = savapp_obtain_uploaded_zip($body, 10 * 1024 * 1024);
            $zipPath = $zipInput['path'];
            $jobId = 'mod_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3));
            $stagingDir = $unpackModulesDir . DIRECTORY_SEPARATOR . $jobId;
            try {
                $extracted = savapp_extract_to_unpack($zipPath, $stagingDir, 300, 20 * 1024 * 1024, true);
                $rootPrefix = '';
                $manifestPath = null;
                if (in_array('manifest.json', $extracted, true)) {
                    $manifestPath = savapp_safe_resolve($stagingDir, 'manifest.json');
                } else {
                    foreach ($extracted as $rel) {
                        $parts = explode('/', $rel);
                        if (count($parts) === 2 && ($parts[1] === 'manifest.json' || $parts[1] === 'config.json')) {
                            $rootPrefix = $parts[0] . '/';
                            $manifestPath = savapp_safe_resolve($stagingDir, $rel);
                            break;
                        }
                    }
                }
                if ($manifestPath === null || !file_exists($manifestPath)) {
                    throw new RuntimeException("manifest.json introuvable dans l'archive .zip.");
                }
                $manifest = json_decode((string)file_get_contents($manifestPath), true);
                if (!is_array($manifest) || empty($manifest['name'])) {
                    throw new RuntimeException('manifest.json invalide.');
                }
                $rawTech = (string)($manifest['technicalName'] ?? ($rootPrefix !== '' ? rtrim($rootPrefix, '/') : ($manifest['id'] ?? $manifest['name'])));
                $techName = trim((string)preg_replace('/[^a-z0-9_-]+/', '_', strtolower($rawTech)), '_');
                if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) {
                    throw new RuntimeException('Nom technique de module invalide.');
                }

                $targetDir = savapp_safe_resolve($modulesDir, $techName);
                if (!is_dir($targetDir)) mkdir($targetDir, 0775, true);

                $finalFiles = [];
                foreach ($extracted as $rel) {
                    $inner = ($rootPrefix !== '' && str_starts_with($rel, $rootPrefix)) ? substr($rel, strlen($rootPrefix)) : $rel;
                    if ($inner === '' || !savapp_is_allowed_module_extension($inner)) continue;
                    $src = savapp_safe_resolve($stagingDir, $rel);
                    $dst = savapp_safe_resolve($targetDir, $inner);
                    if (!is_dir(dirname($dst))) mkdir(dirname($dst), 0775, true);
                    copy($src, $dst);
                    $finalFiles[] = $inner;
                }

                $moduleObj = array_merge($manifest, [
                    'id' => $manifest['id'] ?? ('mod_' . $techName),
                    'technicalName' => $techName,
                    'source' => 'zip',
                    'isCore' => false,
                    'installedAt' => date('c'),
                    'installPath' => "/modules/{$techName}",
                ]);
                file_put_contents(savapp_safe_resolve($targetDir, 'manifest.json'), json_encode($moduleObj, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));

                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdo = savapp_get_pdo($cfg);
                        $stmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}modules` (`id_module`, `payload_json`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`)");
                        $stmt->execute([$moduleObj['id'], json_encode($moduleObj)]);
                    } catch (Throwable $ignored) {
                    }
                }

                savapp_cache_clear($rootDir);
                savapp_log($rootDir, 'app', 'INFO', 'PHP_MODULE_INSTALLED', "Module {$techName} installé via PHP");
                echo json_encode([
                    'success' => true,
                    'module' => $moduleObj,
                    'unpackDir' => "/var/unpack/modules/{$jobId}",
                    'extractedFiles' => $finalFiles,
                ]);
            } finally {
                savapp_rrmdir($stagingDir);
                if ($zipInput['isTemp']) @unlink($zipPath);
            }
            break;

        case 'module_uninstall':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
            savapp_php_require_csrf($rootDir, $actor);
            $techName = trim((string)($body['technicalName'] ?? $_GET['technicalName'] ?? ''));
            $moduleId = trim((string)($body['id'] ?? $_GET['id'] ?? ''));
            if ($techName === '' || !preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) {
                throw new RuntimeException('Nom technique de module invalide.');
            }
            $targetDir = savapp_safe_resolve($modulesDir, $techName);
            $manifestFile = $targetDir . DIRECTORY_SEPARATOR . 'manifest.json';
            if (file_exists($manifestFile)) {
                $m = json_decode((string)file_get_contents($manifestFile), true);
                if (!empty($m['isCore'])) {
                    http_response_code(403);
                    echo json_encode(['success' => false, 'error' => 'Les modules Core ne peuvent pas être supprimés.']);
                    exit;
                }
                if ($moduleId === '' && !empty($m['id'])) $moduleId = (string)$m['id'];
            }
            savapp_rrmdir($targetDir);
            if ($moduleId !== '' && $DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                try {
                    $pdo = savapp_get_pdo($cfg);
                    $stmt = $pdo->prepare("DELETE FROM `{$DB_PREFIX}modules` WHERE `id_module` = ?");
                    $stmt->execute([$moduleId]);
                } catch (Throwable $ignored) {
                }
            }
            savapp_cache_clear($rootDir);
            echo json_encode(['success' => true, 'message' => "Module {$techName} désinstallé."]);
            break;

        case 'project_install_zip':
            savapp_log($rootDir, 'security', 'SECURITY', 'PHP_PROJECT_ZIP_REMOVED', 'Tentative d’appel à project_install_zip (action retirée pour prévention RCE).');
            http_response_code(410);
            echo json_encode([
                'success' => false,
                'code' => 'PROJECT_DEPLOY_REMOVED',
                'error' => 'Déploiement ZIP projet désactivé et retiré par sécurité. Déployez les mises à jour via votre pipeline CI/CD.',
            ]);
            exit;

        case 'clients':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            if ($_SERVER['REQUEST_METHOD'] === 'GET') {
                $page = max(1, (int)($_GET['page'] ?? 1));
                $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
                $offset = ($page - 1) * $limit;
                $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}clients`")->fetch()['cnt'] ?? 0);
                $stmt = $pdo->prepare("SELECT `id_client`, `civility`, `firstname`, `lastname`, `company`, `email`, `phone`, `address`, `postal_code`, `city`, `siret`, `loyalty_points`, `is_anonymized`, `archived`, `created_at` FROM `{$DB_PREFIX}clients` ORDER BY `created_at` DESC LIMIT ? OFFSET ?");
                $stmt->bindValue(1, $limit, PDO::PARAM_INT);
                $stmt->bindValue(2, $offset, PDO::PARAM_INT);
                $stmt->execute();
                $items = array_map(static function ($c) use ($rootDir, $actor) {
                    return savapp_redact_client_for_actor($actor, [
                        'id' => $c['id_client'],
                        'civility' => $c['civility'] ?? 'M.',
                        'firstName' => savapp_decrypt_db_field($rootDir, (string)($c['firstname'] ?? '')),
                        'lastName' => savapp_decrypt_db_field($rootDir, (string)($c['lastname'] ?? '')),
                        'company' => isset($c['company']) && $c['company'] !== null && $c['company'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['company']) : null,
                        'email' => savapp_decrypt_db_field($rootDir, (string)($c['email'] ?? '')),
                        'phone' => savapp_decrypt_db_field($rootDir, (string)($c['phone'] ?? '')),
                        'address' => savapp_decrypt_db_field($rootDir, (string)($c['address'] ?? '')),
                        'postalCode' => isset($c['postal_code']) && $c['postal_code'] !== null && $c['postal_code'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['postal_code']) : null,
                        'city' => isset($c['city']) && $c['city'] !== null && $c['city'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['city']) : null,
                        'siret' => isset($c['siret']) && $c['siret'] !== null && $c['siret'] !== '' ? savapp_decrypt_db_field($rootDir, (string)$c['siret']) : null,
                        'loyaltyPoints' => (int)($c['loyalty_points'] ?? 0),
                        'anonymized' => (bool)($c['is_anonymized'] ?? false),
                        'archived' => (bool)($c['archived'] ?? false),
                        'createdAt' => $c['created_at'] ?? '',
                    ]);
                }, $stmt->fetchAll());
                header('Cache-Control: no-store');
                echo json_encode(['success' => true, 'data' => $items, 'total' => $total, 'page' => $page, 'limit' => $limit]);
            } elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
                savapp_php_require_csrf($rootDir, $actor);
                try {
                    $c = savapp_sanitize_client_dto(is_array($body['client'] ?? null) ? $body['client'] : $body);
                } catch (InvalidArgumentException $ve) {
                    savapp_log($rootDir, 'security', 'WARN', 'PHP_CLIENT_DTO_INVALID', $ve->getMessage());
                    http_response_code(400);
                    echo json_encode(['success' => false, 'code' => 'INVALID_INPUT', 'error' => 'Données client invalides.']);
                    exit;
                }
                $encFirstName = savapp_encrypt_db_field($rootDir, (string)$c['firstName']);
                $encLastName = savapp_encrypt_db_field($rootDir, (string)$c['lastName']);
                $encCompany = ($c['company'] !== null && $c['company'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['company']) : null;
                $encEmail = savapp_encrypt_db_field($rootDir, (string)$c['email']);
                $encPhone = savapp_encrypt_db_field($rootDir, (string)$c['phone']);
                $encAddr = savapp_encrypt_db_field($rootDir, (string)$c['address']);
                $encPostalCode = ($c['postalCode'] !== null && $c['postalCode'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['postalCode']) : null;
                $encCity = ($c['city'] !== null && $c['city'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['city']) : null;
                $encSiret = ($c['siret'] !== null && $c['siret'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['siret']) : null;
                $stmt = $pdo->prepare("
                    INSERT INTO `{$DB_PREFIX}clients`
                    (`id_client`, `civility`, `firstname`, `lastname`, `company`, `email`, `phone`, `address`, `postal_code`, `city`, `siret`, `loyalty_points`, `rgpd_consent_date`, `is_anonymized`, `created_at`)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)
                    ON DUPLICATE KEY UPDATE
                    `civility` = VALUES(`civility`), `firstname` = VALUES(`firstname`), `lastname` = VALUES(`lastname`),
                    `company` = VALUES(`company`), `email` = VALUES(`email`), `phone` = VALUES(`phone`),
                    `address` = VALUES(`address`), `postal_code` = VALUES(`postal_code`), `city` = VALUES(`city`),
                    `siret` = VALUES(`siret`), `loyalty_points` = VALUES(`loyalty_points`)
                ");
                $stmt->execute([
                    $c['id'],
                    $c['civility'],
                    $encFirstName,
                    $encLastName,
                    $encCompany,
                    $encEmail,
                    $encPhone,
                    $encAddr,
                    $encPostalCode,
                    $encCity,
                    $encSiret,
                    $c['loyaltyPoints'],
                    $c['anonymized'],
                    date('c'),
                ]);
                savapp_cache_clear($rootDir);
                echo json_encode(['success' => true, 'clientId' => $c['id'], 'message' => 'Client synchronisé sur MySQL']);
            } else {
                http_response_code(405);
                echo json_encode(['success' => false, 'error' => 'Méthode non autorisée.']);
            }
            break;

        case 'tickets':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $isTech = ($actor['role'] ?? '') === 'technician';
            $where = $isTech ? "WHERE (`assigned_technician_id` IS NULL OR `assigned_technician_id` = ?)" : '';
            $cntStmt = $pdo->prepare("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}tickets` {$where}");
            $cntStmt->execute($isTech ? [(string)($actor['sub'] ?? '')] : []);
            $total = (int)($cntStmt->fetch()['cnt'] ?? 0);
            $sql = "SELECT `id_ticket`, `code`, `id_client`, `client_json`, `status`, `urgency`, `assigned_technician_id`, `assigned_technician_name`, `device_json`, `reported_problem`, `total_ht`, `total_tva`, `total_ttc`, `balance_due`, `invoice_id`, `invoice_number`, `created_at`, `updated_at` FROM `{$DB_PREFIX}tickets` {$where} ORDER BY `created_at` DESC LIMIT ? OFFSET ?";
            $stmt = $pdo->prepare($sql);
            $idx = 1;
            if ($isTech) $stmt->bindValue($idx++, (string)($actor['sub'] ?? ''), PDO::PARAM_STR);
            $stmt->bindValue($idx++, $limit, PDO::PARAM_INT);
            $stmt->bindValue($idx, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $items = array_map(static fn($t) => savapp_redact_ticket_for_actor($actor, [
                'id' => $t['id_ticket'],
                'code' => $t['code'],
                'clientId' => $t['id_client'],
                'client' => json_decode((string)($t['client_json'] ?? 'null'), true),
                'status' => $t['status'],
                'urgency' => $t['urgency'],
                'assignedTechnicianId' => $t['assigned_technician_id'],
                'assignedTechnicianName' => $t['assigned_technician_name'],
                'device' => json_decode((string)($t['device_json'] ?? 'null'), true),
                'reportedProblem' => $t['reported_problem'],
                'totalHT' => (float)$t['total_ht'],
                'totalTVA' => (float)$t['total_tva'],
                'totalTTC' => (float)$t['total_ttc'],
                'balanceDue' => (float)$t['balance_due'],
                'invoiceId' => $t['invoice_id'],
                'invoiceNumber' => $t['invoice_number'],
                'createdAt' => $t['created_at'],
                'updatedAt' => $t['updated_at'],
            ]), $stmt->fetchAll());
            header('Cache-Control: no-store');
            echo json_encode(['success' => true, 'data' => $items, 'total' => $total, 'page' => $page, 'limit' => $limit]);
            break;

        case 'invoices':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}invoices`")->fetch()['cnt'] ?? 0);
            $stmt = $pdo->prepare("SELECT `id_invoice`, `invoice_number`, `payload_json` FROM `{$DB_PREFIX}invoices` ORDER BY `id_invoice` DESC LIMIT ? OFFSET ?");
            $stmt->bindValue(1, $limit, PDO::PARAM_INT);
            $stmt->bindValue(2, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $items = [];
            foreach ($stmt->fetchAll() as $row) {
                $dec = json_decode((string)($row['payload_json'] ?? ''), true);
                if (is_array($dec)) {
                    $items[] = [
                        'id' => $dec['id'] ?? $row['id_invoice'],
                        'invoiceNumber' => $dec['invoiceNumber'] ?? $row['invoice_number'],
                        'ticketId' => $dec['ticketId'] ?? null,
                        'totalHT' => $dec['totalHT'] ?? 0,
                        'totalTVA' => $dec['totalTVA'] ?? 0,
                        'totalTTC' => $dec['totalTTC'] ?? 0,
                        'status' => $dec['status'] ?? null,
                        'issuedAt' => $dec['issuedAt'] ?? null,
                    ];
                }
            }
            header('Cache-Control: no-store');
            echo json_encode(['success' => true, 'data' => $items, 'total' => $total, 'page' => $page, 'limit' => $limit]);
            break;

        case 'inventory':
            savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}inventory`")->fetch()['cnt'] ?? 0);
            $stmt = $pdo->prepare("SELECT `id_item` as `id`, `sku`, `name`, `category`, `sub_category` as `subCategory`, `brand`, `model`, `stock_type` as `stockType`, `quantity`, `min_threshold` as `minThreshold`, `buy_price_ht` as `buyPriceHT`, `sell_price_ht` as `sellPriceHT`, `tva_rate` as `tvaRate`, `sell_price_ttc` as `sellPriceTTC`, `supplier` FROM `{$DB_PREFIX}inventory` ORDER BY `name` ASC LIMIT ? OFFSET ?");
            $stmt->bindValue(1, $limit, PDO::PARAM_INT);
            $stmt->bindValue(2, $offset, PDO::PARAM_INT);
            $stmt->execute();
            echo json_encode(['success' => true, 'data' => $stmt->fetchAll(), 'total' => $total, 'page' => $page, 'limit' => $limit]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Action API inconnue']);
            break;
    }
} catch (Throwable $e) {
    savapp_log($rootDir, 'security', 'ERROR', 'PHP_API_EXCEPTION', $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'code' => 'INTERNAL_ERROR', 'error' => savapp_public_error($e, 'INTERNAL_ERROR : Erreur interne API.')]);
}
