<?php
/**
 * ============================================================================
 * SAV.IO Enterprise - API Webservice PHP (Architecture type PrestaShop)
 * ============================================================================
 * S'appuie sur le noyau partagé /classes/SavioCore.php (zéro duplication) :
 * - En-têtes sécurité HTTP + compression Gzip + anti brute-force
 * - Cache /var/cache/ & journaux rotatifs /var/logs/
 * - Contrôle d'accès Bearer/RBAC pour mutations sensibles
 * - Pagination SQL (page, limit) sur clients, tickets, invoices, inventory
 * - Décompression sécurisée /var/unpack/ & gestion /modules/
 * ============================================================================
 */

declare(strict_types=1);

$rootDir = is_dir(dirname(__DIR__) . '/modules') || is_dir(dirname(__DIR__) . '/install')
    ? dirname(__DIR__)
    : __DIR__;

require_once $rootDir . '/classes/SavioCore.php';

savio_send_security_headers(true);
savio_handle_same_origin_cors();

$unpackModulesDir = $rootDir . '/var/unpack/modules';
$unpackProjectDir = $rootDir . '/var/unpack/project';
$modulesDir = $rootDir . '/modules';
$installDir = $rootDir . '/install';
$configFile = $rootDir . '/config/settings.inc.php';

$cfg = savio_load_db_config($rootDir);
$DB_HOST = $cfg['host'];
$DB_PORT = $cfg['port'];
$DB_NAME = $cfg['database'];
$DB_USER = $cfg['username'];
$DB_PASS = $cfg['password'];
$DB_PREFIX = $cfg['prefix'];

function savio_obtain_uploaded_zip(array $body, int $maxZipBytes): array {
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
        $tmp = tempnam(sys_get_temp_dir(), 'savio_zip_');
        if ($tmp === false) {
            throw new RuntimeException('Impossible de créer un fichier temporaire.');
        }
        file_put_contents($tmp, $raw);
        return ['path' => $tmp, 'isTemp' => true];
    }
    throw new RuntimeException("Aucun fichier .zip fourni (multipart 'file' ou JSON 'zipBase64').");
}

function savio_php_require_mutation_auth(string $rootDir, array $cfg, bool $adminOnly = false): void {
    if ($cfg['host'] === '' || $cfg['database'] === '' || $cfg['username'] === '') {
        return;
    }
    try {
        $pdo = savio_get_pdo($cfg);
        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$cfg['prefix']}users`")->fetch()['cnt'] ?? 0);
        if ($cnt === 0) return;
    } catch (Throwable $ignored) {
        return;
    }
    $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    if (!str_starts_with($authHeader, 'Bearer ') || strlen(trim(substr($authHeader, 7))) < 16) {
        savio_log($rootDir, 'security', 'SECURITY', 'PHP_AUTH_REJECTED', 'Jeton Bearer manquant sur action PHP protégée');
        http_response_code(401);
        echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'error' => 'Authentification Bearer requise.']);
        exit;
    }
    $token = trim(substr($authHeader, 7));
    $payload = savio_verify_bearer_token($rootDir, $token);
    if (!is_array($payload)) {
        savio_log($rootDir, 'security', 'SECURITY', 'PHP_TOKEN_INVALID', 'Jeton Bearer invalide, forgé ou expiré');
        http_response_code(401);
        echo json_encode(['success' => false, 'code' => 'TOKEN_INVALID', 'error' => 'Session invalide ou expirée.']);
        exit;
    }
    if ($adminOnly && ($payload['role'] ?? '') !== 'admin') {
        savio_log($rootDir, 'security', 'SECURITY', 'PHP_RBAC_DENIED', "Rôle '{$payload['role']}' refusé sur action admin PHP", [
            'actorId' => (string)$payload['sub'],
            'actorRole' => (string)($payload['role'] ?? ''),
        ]);
        http_response_code(403);
        echo json_encode(['success' => false, 'code' => 'FORBIDDEN_ROLE', 'error' => 'Droits administrateur requis.']);
        exit;
    }
}

function savio_php_get_session(string $rootDir): ?array {
    $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    if (!str_starts_with($authHeader, 'Bearer ')) return null;
    $token = trim(substr($authHeader, 7));
    return $token !== '' ? savio_verify_bearer_token($rootDir, $token) : null;
}

function savio_php_require_csrf(string $rootDir, ?array $session = null): void {
    $csrf = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if ($csrf === '' || !savio_verify_csrf_token_php($rootDir, $csrf, $session)) {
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
        $session = savio_php_get_session($rootDir);
        switch ($route) {
            case 'auth/csrf':
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode(['success' => true, 'csrfToken' => savio_issue_csrf_token($rootDir, $subj)]);
                exit;

            case 'auth/session':
                $authRequired = false;
                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdo = savio_get_pdo($cfg);
                        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}users`")->fetch()['cnt'] ?? 0);
                        $authRequired = $cnt > 0;
                    } catch (Throwable $ignored) {
                    }
                }
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode([
                    'authenticated' => is_array($session),
                    'authRequired' => $authRequired,
                    'user' => $session,
                    'csrfToken' => savio_issue_csrf_token($rootDir, $subj),
                ]);
                exit;

            case 'auth/login':
                savio_rate_limit_check($rootDir, 'php_auth_login', 10, 300);
                savio_php_require_csrf($rootDir, $session);
                $email = strtolower(trim((string)($body['email'] ?? '')));
                $password = (string)($body['password'] ?? '');
                if ($email === '' || $password === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Email et mot de passe requis.']);
                    exit;
                }
                $pdo = savio_get_pdo($cfg);
                $stmt = $pdo->prepare("SELECT `id_user`, `name`, `email`, `password_hash`, `role`, `title`, `phone`, `has_passkey`, `has_totp_2fa` FROM `{$DB_PREFIX}users` WHERE LOWER(`email`) = ? LIMIT 1");
                $stmt->execute([$email]);
                $row = $stmt->fetch();
                if (!$row || empty($row['password_hash']) || !password_verify($password, (string)$row['password_hash'])) {
                    savio_log($rootDir, 'security', 'WARN', 'PHP_LOGIN_FAILED', "Échec de connexion pour {$email}");
                    http_response_code(401);
                    echo json_encode(['success' => false, 'message' => 'Email ou mot de passe incorrect.']);
                    exit;
                }
                if (savio_needs_password_rehash_argon2id((string)$row['password_hash'])) {
                    try {
                        $newHash = savio_hash_password_argon2id($password);
                        $rehashStmt = $pdo->prepare("UPDATE `{$DB_PREFIX}users` SET `password_hash` = ? WHERE `id_user` = ?");
                        $rehashStmt->execute([$newHash, $row['id_user']]);
                    } catch (Throwable $ignored) {
                    }
                }
                $user = [
                    'id' => $row['id_user'],
                    'name' => $row['name'],
                    'email' => $row['email'],
                    'role' => $row['role'],
                    'title' => $row['title'] ?? '',
                    'phone' => $row['phone'] ?? '',
                    'hasPasskey' => (bool)$row['has_passkey'],
                    'has2FA' => (bool)$row['has_totp_2fa'],
                ];
                $token = savio_issue_bearer_token($rootDir, $user);
                $csrf = savio_issue_csrf_token($rootDir, 'usr:' . $user['id']);
                echo json_encode(['success' => true, 'user' => $user, 'token' => $token, 'csrfToken' => $csrf]);
                exit;

            case 'database/status':
                $isAdmin = $session && (($session['role'] ?? '') === 'admin');
                $configured = ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '');
                if (!$configured) {
                    echo json_encode(['connected' => false, 'configured' => false, 'hasUsers' => false]);
                    exit;
                }
                try {
                    $pdo = savio_get_pdo($cfg);
                    $uCount = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}users`")->fetch()['cnt'] ?? 0);
                    if (!$isAdmin) {
                        echo json_encode(['connected' => true, 'configured' => true, 'hasUsers' => $uCount > 0]);
                        exit;
                    }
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

            case 'database/pull':
                savio_php_require_mutation_auth($rootDir, $cfg, false);
                $pdo = savio_get_pdo($cfg);
                $users = [];
                foreach ($pdo->query("SELECT `id_user`, `name`, `email`, `role`, `title`, `phone`, `has_passkey`, `has_totp_2fa`, `created_at` FROM `{$DB_PREFIX}users`")->fetchAll() as $u) {
                    $users[] = [
                        'id' => $u['id_user'],
                        'name' => $u['name'],
                        'email' => $u['email'],
                        'role' => $u['role'],
                        'title' => $u['title'] ?? '',
                        'phone' => $u['phone'] ?? '',
                        'hasPasskey' => (bool)$u['has_passkey'],
                        'has2FA' => (bool)$u['has_totp_2fa'],
                        'createdAt' => $u['created_at'] ?? '',
                    ];
                }
                $clients = [];
                foreach ($pdo->query("SELECT * FROM `{$DB_PREFIX}clients` ORDER BY `created_at` DESC")->fetchAll() as $c) {
                    $clients[] = [
                        'id' => $c['id_client'],
                        'civility' => $c['civility'] ?? 'M.',
                        'firstName' => $c['firstname'] ?? '',
                        'lastName' => $c['lastname'] ?? '',
                        'email' => $c['email'] ?? '',
                        'phone' => $c['phone'] ?? '',
                        'address' => savio_decrypt_db_field($rootDir, (string)($c['address'] ?? '')),
                        'siret' => $c['siret'] ?? null,
                        'loyaltyPoints' => (int)($c['loyalty_points'] ?? 0),
                        'anonymized' => (bool)($c['is_anonymized'] ?? false),
                        'createdAt' => $c['created_at'] ?? '',
                    ];
                }
                $tickets = [];
                foreach ($pdo->query("SELECT `payload_json` FROM `{$DB_PREFIX}tickets`")->fetchAll() as $t) {
                    $dec = json_decode((string)$t['payload_json'], true);
                    if (is_array($dec)) $tickets[] = $dec;
                }
                $invoices = [];
                foreach ($pdo->query("SELECT `payload_json` FROM `{$DB_PREFIX}invoices`")->fetchAll() as $inv) {
                    $dec = json_decode((string)$inv['payload_json'], true);
                    if (is_array($dec)) $invoices[] = $dec;
                }
                $inventory = $pdo->query("SELECT `id_part` as `id`, `name`, `sku`, `category`, `stock_qty` as `stockQty`, `min_threshold` as `minThreshold`, `buy_price_ht` as `buyPriceHT`, `sell_price_ttc` as `sellPriceTTC`, `supplier` FROM `{$DB_PREFIX}inventory`")->fetchAll();
                $modules = savio_read_modules_from_disk($modulesDir);
                $cfgRows = $pdo->query("SELECT `name`, `value` FROM `{$DB_PREFIX}configuration`")->fetchAll();
                $shopInfo = null;
                foreach ($cfgRows as $cr) {
                    if ($cr['name'] === 'SAV_SHOP_INFO_JSON') {
                        $shopInfo = json_decode((string)$cr['value'], true);
                    }
                }
                echo json_encode([
                    'success' => true,
                    'data' => [
                        'users' => $users,
                        'clients' => $clients,
                        'tickets' => $tickets,
                        'invoices' => $invoices,
                        'inventory' => $inventory,
                        'modules' => $modules,
                        'shopInfo' => $shopInfo,
                    ],
                ]);
                exit;

            case 'modules':
                echo json_encode(['success' => true, 'modules' => savio_read_modules_from_disk($modulesDir)]);
                exit;

            case 'webhooks/payment':
                savio_rate_limit_check($rootDir, 'php_webhook', 60, 60);
                $whSecret = trim((string)getenv('SAVIO_WEBHOOK_SECRET'));
                if ($whSecret === '') {
                    $whSecret = savio_resolve_php_secret($rootDir);
                }
                $check = savio_verify_hmac_sha512_antireplay(
                    $rootDir,
                    $rawBody,
                    (string)($_SERVER['HTTP_X_SAVIO_SIGNATURE'] ?? ''),
                    (string)($_SERVER['HTTP_X_SAVIO_TIMESTAMP'] ?? ''),
                    (string)($_SERVER['HTTP_X_SAVIO_NONCE'] ?? ''),
                    $whSecret
                );
                if (!$check['valid']) {
                    savio_log($rootDir, 'security', 'SECURITY', 'PHP_WEBHOOK_BLOCKED', (string)($check['code'] ?? 'INVALID'));
                    http_response_code(($check['code'] ?? '') === 'REPLAY_ATTACK_DETECTED' ? 409 : 401);
                    echo json_encode(['success' => false, 'code' => $check['code'], 'message' => $check['message']]);
                    exit;
                }
                echo json_encode(['success' => true, 'verified' => true, 'algorithm' => 'HMAC-SHA512', 'antiReplay' => 'timestamp<=300s+nonce']);
                exit;

            case 'system/architecture':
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
        }
    }

    switch ($action) {
        case 'health':
            echo json_encode([
                'status' => 'ok',
                'service' => 'SAV.IO PHP API Webservice (PrestaShop Architecture)',
                'php_version' => PHP_VERSION,
                'zip_archive_enabled' => class_exists('ZipArchive'),
                'pdo_mysql_enabled' => extension_loaded('pdo_mysql'),
                'directories' => [
                    'install' => is_dir($installDir),
                    'unpack_modules' => is_dir($unpackModulesDir),
                    'unpack_project' => is_dir($unpackProjectDir),
                    'cache' => is_dir($rootDir . '/var/cache'),
                    'logs' => is_dir($rootDir . '/var/logs'),
                    'modules' => is_dir($modulesDir),
                    'classes' => is_dir($rootDir . '/classes'),
                    'config_present' => file_exists($configFile),
                ],
                'time' => date('c'),
            ]);
            break;

        case 'unpack_status':
            echo json_encode([
                'success' => true,
                'directories' => [
                    'install' => ['path' => '/install', 'exists' => is_dir($installDir), 'locked' => file_exists($installDir . '/install.lock')],
                    'unpackModules' => ['path' => '/var/unpack/modules', 'exists' => is_dir($unpackModulesDir), 'writable' => is_writable($unpackModulesDir) || is_writable($rootDir)],
                    'unpackProject' => ['path' => '/var/unpack/project', 'exists' => is_dir($unpackProjectDir), 'writable' => is_writable($unpackProjectDir) || is_writable($rootDir)],
                    'cache' => ['path' => '/var/cache', 'exists' => is_dir($rootDir . '/var/cache'), 'writable' => is_writable($rootDir . '/var/cache') || is_writable($rootDir)],
                    'logs' => ['path' => '/var/logs', 'exists' => is_dir($rootDir . '/var/logs'), 'writable' => is_writable($rootDir . '/var/logs') || is_writable($rootDir)],
                    'modules' => ['path' => '/modules', 'exists' => is_dir($modulesDir), 'count' => count(savio_read_modules_from_disk($modulesDir))],
                    'api' => ['path' => '/api/index.php', 'exists' => file_exists($rootDir . '/api/index.php')],
                ],
            ]);
            break;

        case 'cache_clear':
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $cleared = savio_cache_clear($rootDir);
            savio_log($rootDir, 'app', 'INFO', 'PHP_CACHE_CLEARED', "Cache /var/cache/ vidé via PHP ({$cleared} fichiers)");
            echo json_encode(['success' => true, 'clearedFiles' => $cleared, 'message' => "Cache PHP vidé ({$cleared} fichiers)."]);
            break;

        case 'test':
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $start = microtime(true);
            $pdo = savio_get_pdo($cfg);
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
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $pdo = savio_get_pdo($cfg);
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
            savio_cache_clear($rootDir);
            echo json_encode([
                'success' => true,
                'message' => "Schéma complet ({$executed} instructions SQL) initialisé avec préfixe '{$DB_PREFIX}'.",
            ]);
            break;

        case 'modules_list':
            $cachedModules = savio_cache_get($rootDir, 'modules', 'all_php');
            if ($cachedModules !== null) {
                header('X-SAVIO-Cache: HIT');
                echo json_encode(['success' => true, 'modules' => $cachedModules, 'cached' => true]);
                break;
            }
            $diskModules = savio_read_modules_from_disk($modulesDir);
            $byId = [];
            foreach ($diskModules as $m) $byId[$m['id']] = $m;
            if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                try {
                    $pdo = savio_get_pdo($cfg);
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
            savio_cache_set($rootDir, 'modules', 'all_php', $list, 120);
            echo json_encode(['success' => true, 'modules' => $list]);
            break;

        case 'module_install_zip':
            savio_rate_limit_check($rootDir, 'php_zip_upload', 15, 300);
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $zipInput = savio_obtain_uploaded_zip($body, 10 * 1024 * 1024);
            $zipPath = $zipInput['path'];
            $jobId = 'mod_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3));
            $stagingDir = $unpackModulesDir . DIRECTORY_SEPARATOR . $jobId;
            try {
                $extracted = savio_extract_to_unpack($zipPath, $stagingDir, 300, 20 * 1024 * 1024);
                $rootPrefix = '';
                $manifestPath = null;
                if (in_array('manifest.json', $extracted, true)) {
                    $manifestPath = savio_safe_resolve($stagingDir, 'manifest.json');
                } else {
                    foreach ($extracted as $rel) {
                        $parts = explode('/', $rel);
                        if (count($parts) === 2 && ($parts[1] === 'manifest.json' || $parts[1] === 'config.json')) {
                            $rootPrefix = $parts[0] . '/';
                            $manifestPath = savio_safe_resolve($stagingDir, $rel);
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

                $targetDir = savio_safe_resolve($modulesDir, $techName);
                if (!is_dir($targetDir)) mkdir($targetDir, 0775, true);

                $finalFiles = [];
                foreach ($extracted as $rel) {
                    $inner = ($rootPrefix !== '' && str_starts_with($rel, $rootPrefix)) ? substr($rel, strlen($rootPrefix)) : $rel;
                    if ($inner === '') continue;
                    $src = savio_safe_resolve($stagingDir, $rel);
                    $dst = savio_safe_resolve($targetDir, $inner);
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
                file_put_contents(savio_safe_resolve($targetDir, 'manifest.json'), json_encode($moduleObj, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));

                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdo = savio_get_pdo($cfg);
                        $stmt = $pdo->prepare("INSERT INTO `{$DB_PREFIX}modules` (`id_module`, `payload_json`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `payload_json` = VALUES(`payload_json`)");
                        $stmt->execute([$moduleObj['id'], json_encode($moduleObj)]);
                    } catch (Throwable $ignored) {
                    }
                }

                savio_cache_clear($rootDir);
                savio_log($rootDir, 'app', 'INFO', 'PHP_MODULE_INSTALLED', "Module {$techName} installé via PHP");
                echo json_encode([
                    'success' => true,
                    'module' => $moduleObj,
                    'unpackDir' => "/var/unpack/modules/{$jobId}",
                    'extractedFiles' => $finalFiles,
                ]);
            } finally {
                savio_rrmdir($stagingDir);
                if ($zipInput['isTemp']) @unlink($zipPath);
            }
            break;

        case 'module_uninstall':
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $techName = trim((string)($body['technicalName'] ?? $_GET['technicalName'] ?? ''));
            $moduleId = trim((string)($body['id'] ?? $_GET['id'] ?? ''));
            if ($techName === '' || !preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) {
                throw new RuntimeException('Nom technique de module invalide.');
            }
            $targetDir = savio_safe_resolve($modulesDir, $techName);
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
            savio_rrmdir($targetDir);
            if ($moduleId !== '' && $DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                try {
                    $pdo = savio_get_pdo($cfg);
                    $stmt = $pdo->prepare("DELETE FROM `{$DB_PREFIX}modules` WHERE `id_module` = ?");
                    $stmt->execute([$moduleId]);
                } catch (Throwable $ignored) {
                }
            }
            savio_cache_clear($rootDir);
            echo json_encode(['success' => true, 'message' => "Module {$techName} désinstallé."]);
            break;

        case 'project_install_zip':
            savio_rate_limit_check($rootDir, 'php_zip_upload', 15, 300);
            savio_php_require_mutation_auth($rootDir, $cfg, true);
            $zipInput = savio_obtain_uploaded_zip($body, 50 * 1024 * 1024);
            $zipPath = $zipInput['path'];
            $jobId = 'prj_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3));
            $stagingDir = $unpackProjectDir . DIRECTORY_SEPARATOR . $jobId;
            try {
                $extracted = savio_extract_to_unpack($zipPath, $stagingDir, 2500, 100 * 1024 * 1024);
                $deployed = 0;
                foreach ($extracted as $rel) {
                    if ((str_starts_with($rel, 'modules/') || str_starts_with($rel, 'install/') || str_starts_with($rel, 'public/') || str_starts_with($rel, 'api/') || str_starts_with($rel, 'classes/'))
                        && $rel !== 'install/install.lock' && $rel !== 'config/settings.inc.php' && $rel !== 'config/core-checksums.json') {
                        $src = savio_safe_resolve($stagingDir, $rel);
                        $dst = savio_safe_resolve($rootDir, $rel);
                        if (!is_dir(dirname($dst))) mkdir(dirname($dst), 0775, true);
                        copy($src, $dst);
                        $deployed++;
                    }
                }
                savio_cache_clear($rootDir);
                echo json_encode([
                    'success' => true,
                    'unpackDir' => "/var/unpack/project/{$jobId}",
                    'extractedCount' => $deployed,
                    'message' => "Package projet décompressé dans /var/unpack/project/{$jobId} et déployé ({$deployed} fichiers).",
                ]);
            } finally {
                savio_rrmdir($stagingDir);
                if ($zipInput['isTemp']) @unlink($zipPath);
            }
            break;

        case 'clients':
            savio_php_require_mutation_auth($rootDir, $cfg, false);
            $pdo = savio_get_pdo($cfg);
            if ($_SERVER['REQUEST_METHOD'] === 'GET') {
                $page = max(1, (int)($_GET['page'] ?? 1));
                $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
                $offset = ($page - 1) * $limit;
                $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}clients`")->fetch()['cnt'] ?? 0);
                $stmt = $pdo->prepare("SELECT * FROM `{$DB_PREFIX}clients` ORDER BY `id_client` DESC LIMIT ? OFFSET ?");
                $stmt->bindValue(1, $limit, PDO::PARAM_INT);
                $stmt->bindValue(2, $offset, PDO::PARAM_INT);
                $stmt->execute();
                echo json_encode(['success' => true, 'data' => $stmt->fetchAll(), 'total' => $total, 'page' => $page, 'limit' => $limit]);
            } elseif ($_SERVER['REQUEST_METHOD'] === 'POST') {
                $stmt = $pdo->prepare("
                    INSERT INTO `{$DB_PREFIX}clients`
                    (`id_client`, `civility`, `firstname`, `lastname`, `email`, `phone`, `address`, `siret`, `loyalty_points`, `rgpd_consent_date`, `is_anonymized`, `created_at`)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?)
                    ON DUPLICATE KEY UPDATE
                    `civility` = VALUES(`civility`), `firstname` = VALUES(`firstname`), `lastname` = VALUES(`lastname`),
                    `email` = VALUES(`email`), `phone` = VALUES(`phone`), `address` = VALUES(`address`),
                    `siret` = VALUES(`siret`), `loyalty_points` = VALUES(`loyalty_points`)
                ");
                $stmt->execute([
                    $body['id'] ?? ('cli_' . time()),
                    $body['civility'] ?? 'M.',
                    $body['firstName'] ?? '',
                    $body['lastName'] ?? '',
                    $body['email'] ?? '',
                    $body['phone'] ?? '',
                    $body['address'] ?? '',
                    $body['siret'] ?? null,
                    (int)($body['loyaltyPoints'] ?? 0),
                    !empty($body['anonymized']) ? 1 : 0,
                    date('c'),
                ]);
                savio_cache_clear($rootDir);
                echo json_encode(['success' => true, 'message' => 'Client synchronisé sur MySQL']);
            }
            break;

        case 'tickets':
        case 'invoices':
        case 'inventory':
            savio_php_require_mutation_auth($rootDir, $cfg, false);
            $pdo = savio_get_pdo($cfg);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $orderCol = $action === 'tickets' ? 'id_ticket' : ($action === 'invoices' ? 'id_invoice' : 'name');
            $orderDir = $action === 'inventory' ? 'ASC' : 'DESC';
            $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `{$DB_PREFIX}{$action}`")->fetch()['cnt'] ?? 0);
            $stmt = $pdo->prepare("SELECT * FROM `{$DB_PREFIX}{$action}` ORDER BY `{$orderCol}` {$orderDir} LIMIT ? OFFSET ?");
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
    savio_log($rootDir, 'app', 'ERROR', 'PHP_API_EXCEPTION', $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
