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
ini_set('display_errors', '0');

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
$DB_ENGINE = $cfg['engine'];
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
        $uTbl = savapp_qid($cfg['engine'], $cfg['prefix'] . 'users');
        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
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

function savapp_safe_json(mixed $value, string $fallback = 'null'): string {
    $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    return is_string($encoded) ? $encoded : $fallback;
}

function savapp_is_https_request(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') return true;
    $proto = strtolower(trim((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')));
    return $proto === 'https';
}

function savapp_is_schema_mismatch_error(Throwable $e): bool {
    if (!($e instanceof PDOException)) return false;
    $sqlState = (string)($e->errorInfo[0] ?? $e->getCode());
    $driverCode = (int)($e->errorInfo[1] ?? 0);
    if (in_array($sqlState, ['42S02', '42S22', '42P01', '42703', '22007', '01000', '22001', '22032'], true)) {
        return true;
    }
    return in_array($driverCode, [1265, 1292, 1364, 1366, 1406, 3140], true);
}

function savapp_upsert_ticket_pdo(PDO $pdo, string $engine, string $DB_PREFIX, array $t): void {
    if (empty($t['id']) || empty($t['code'])) return;
    $cols = [
        'id_ticket', 'code', 'id_client', 'client_json', 'status', 'urgency',
        'assigned_technician_id', 'assigned_technician_name', 'device_json',
        'reported_problem', 'symptoms_json', 'diagnostic_notes_json',
        'allocated_parts_json', 'labor_items_json', 'intake_fee', 'qualirepar_bonus',
        'deposit_paid', 'total_ht', 'total_tva', 'total_ttc', 'balance_due',
        'devis_json', 'tiime_invoice_json', 'invoice_id', 'invoice_number',
        'applied_credits_json', 'history_json', 'origin_intervention_id',
        'origin_intervention_number', 'created_at', 'updated_at',
    ];
    $updateCols = array_values(array_filter($cols, static fn(string $c): bool => $c !== 'id_ticket' && $c !== 'created_at'));
    $sql = savapp_upsert_sql($engine, $DB_PREFIX . 'tickets', $cols, 'id_ticket', $updateCols);
    $tStmt = $pdo->prepare($sql);
    $tStmt->execute([
        substr((string)$t['id'], 0, 64),
        substr((string)$t['code'], 0, 64),
        substr((string)($t['clientId'] ?? ''), 0, 64),
        savapp_safe_json($t['client'] ?? null, 'null'),
        substr((string)($t['status'] ?? 'received'), 0, 32),
        substr((string)($t['urgency'] ?? 'standard'), 0, 32),
        !empty($t['assignedTechnicianId']) ? substr((string)$t['assignedTechnicianId'], 0, 64) : null,
        !empty($t['assignedTechnicianName']) ? substr((string)$t['assignedTechnicianName'], 0, 128) : null,
        savapp_safe_json($t['device'] ?? [], '{}'),
        (string)($t['reportedProblem'] ?? ''),
        savapp_safe_json($t['symptoms'] ?? [], '[]'),
        savapp_safe_json($t['diagnosticNotes'] ?? [], '[]'),
        savapp_safe_json($t['allocatedParts'] ?? [], '[]'),
        savapp_safe_json($t['laborItems'] ?? [], '[]'),
        (float)($t['intakeFee'] ?? 0),
        (float)($t['qualireparBonus'] ?? 0),
        (float)($t['depositPaid'] ?? 0),
        (float)($t['totalHT'] ?? 0),
        (float)($t['totalTVA'] ?? 0),
        (float)($t['totalTTC'] ?? 0),
        (float)($t['balanceDue'] ?? 0),
        isset($t['devis']) ? savapp_safe_json($t['devis'], 'null') : null,
        isset($t['tiimeInvoice']) ? savapp_safe_json($t['tiimeInvoice'], 'null') : null,
        !empty($t['invoiceId']) ? substr((string)$t['invoiceId'], 0, 64) : null,
        !empty($t['invoiceNumber']) ? substr((string)$t['invoiceNumber'], 0, 64) : null,
        savapp_safe_json($t['appliedAdjustments'] ?? $t['appliedCredits'] ?? [], '[]'),
        savapp_safe_json($t['history'] ?? [], '[]'),
        !empty($t['originInterventionId']) ? substr((string)$t['originInterventionId'], 0, 64) : null,
        !empty($t['originInterventionNumber']) ? substr((string)$t['originInterventionNumber'], 0, 64) : null,
        (string)($t['createdAt'] ?? date('c')),
        (string)($t['updatedAt'] ?? date('c')),
    ]);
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
                $sessionUser = null;
                if (is_array($session)) {
                    $sessionUser = [
                        'id' => (string)($session['id'] ?? $session['sub'] ?? ''),
                        'sub' => (string)($session['sub'] ?? $session['id'] ?? ''),
                        'email' => (string)($session['email'] ?? ''),
                        'role' => (string)($session['role'] ?? 'technician'),
                        'name' => (string)($session['name'] ?? $session['email'] ?? ''),
                        'title' => (string)($session['title'] ?? ''),
                    ];
                }
                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdo = savapp_get_pdo($cfg);
                        $dbConnected = true;
                        $uTbl = savapp_qid($DB_ENGINE, $DB_PREFIX . 'users');
                        $cnt = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
                        $hasUsers = $cnt > 0;
                        $authRequired = $hasUsers;
                        if ($sessionUser !== null && $sessionUser['id'] !== '') {
                            $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                            $uStmt = $pdo->prepare("SELECT {$q('id_user')}, {$q('name')}, {$q('email')}, {$q('role')}, {$q('title')}, {$q('phone')}, {$q('has_passkey')}, {$q('has_totp_2fa')}, {$q('created_at')} FROM {$uTbl} WHERE {$q('id_user')} = ? LIMIT 1");
                            $uStmt->execute([$sessionUser['id']]);
                            $uRow = $uStmt->fetch();
                            if ($uRow) {
                                $sessionUser = [
                                    'id' => (string)$uRow['id_user'],
                                    'name' => (string)$uRow['name'],
                                    'email' => (string)$uRow['email'],
                                    'role' => (string)$uRow['role'],
                                    'title' => (string)($uRow['title'] ?? ''),
                                    'phone' => (string)($uRow['phone'] ?? ''),
                                    'hasPasskey' => (bool)$uRow['has_passkey'],
                                    'has2FA' => (bool)$uRow['has_totp_2fa'],
                                    'createdAt' => (string)($uRow['created_at'] ?? ''),
                                ];
                            }
                        }
                    } catch (Throwable $ignored) {
                    }
                }
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode([
                    'authenticated' => is_array($session),
                    'authRequired' => $authRequired,
                    'dbConnected' => $dbConnected,
                    'hasUsers' => $hasUsers,
                    'user' => $sessionUser,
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
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $stmt = $lPdo->prepare("SELECT {$q('id_user')}, {$q('name')}, {$q('email')}, {$q('password_hash')}, {$q('role')}, {$q('title')}, {$q('has_passkey')}, {$q('has_totp_2fa')}, {$q('created_at')} FROM {$q($DB_PREFIX . 'users')} WHERE LOWER({$q('email')}) = ? LIMIT 1");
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
                    $isHttps = savapp_is_https_request();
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

            case 'auth/logout':
                $isHttps = savapp_is_https_request();
                setcookie('savapp_access', '', [
                    'expires' => time() - 3600,
                    'path' => '/',
                    'httponly' => true,
                    'secure' => $isHttps,
                    'samesite' => 'Lax',
                ]);
                echo json_encode(['success' => true, 'message' => 'Session fermée.']);
                exit;

            case 'database/test-connection':
                $tHost = trim((string)($body['host'] ?? '127.0.0.1'));
                $tEngine = savapp_normalize_db_engine((string)($body['engine'] ?? ''), $tHost, (int)($body['port'] ?? 0));
                $tPort = (int)($body['port'] ?? ($tEngine === 'postgresql' ? 5432 : 3306));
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
                    $tPdo = savapp_get_pdo([
                        'engine' => $tEngine,
                        'host' => $tHost,
                        'port' => $tPort,
                        'database' => $tDb,
                        'username' => $tUser,
                        'password' => $tPass,
                        'prefix' => $tPrefix,
                        'ssl' => $body['ssl'] ?? null,
                        'sslRejectUnauthorized' => $body['sslRejectUnauthorized'] ?? true,
                    ]);
                    $latencyMs = (int)round((microtime(true) - $t0) * 1000);
                    $ver = (string)($tPdo->query('SELECT VERSION() as v')->fetch()['v'] ?? ($tEngine === 'postgresql' ? 'PostgreSQL' : 'MySQL'));
                    $tables = savapp_list_tables_pdo($tPdo, $tEngine, $tDb);
                    $hasUsers = false;
                    if (in_array($tPrefix . 'users', $tables, true)) {
                        $uTbl = savapp_qid($tEngine, $tPrefix . 'users');
                        $uCnt = (int)($tPdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
                        $hasUsers = $uCnt > 0;
                    }
                    echo json_encode([
                        'success' => true,
                        'engine' => $tEngine,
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
                $cEngine = savapp_normalize_db_engine((string)($body['engine'] ?? ''), $cHost, (int)($body['port'] ?? 0));
                $cPort = (int)($body['port'] ?? ($cEngine === 'postgresql' ? 5432 : 3306));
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
                    $cPdo = savapp_get_pdo([
                        'engine' => $cEngine,
                        'host' => $cHost,
                        'port' => $cPort,
                        'database' => $cDb,
                        'username' => $cUser,
                        'password' => $cPass,
                        'prefix' => $cPrefix,
                        'ssl' => $body['ssl'] ?? null,
                        'sslRejectUnauthorized' => $body['sslRejectUnauthorized'] ?? true,
                    ]);
                    $latencyMs = (int)round((microtime(true) - $t0) * 1000);
                    if ($initIfMissing) {
                        savapp_ensure_schema_pdo($cPdo, $cEngine, $cPrefix);
                    }
                    $hasUsers = false;
                    $tablesAfter = savapp_list_tables_pdo($cPdo, $cEngine, $cDb);
                    if (in_array($cPrefix . 'users', $tablesAfter, true)) {
                        $uTbl = savapp_qid($cEngine, $cPrefix . 'users');
                        $uCnt = (int)($cPdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
                        $hasUsers = $uCnt > 0;
                    }
                    if (!is_dir($rootDir . '/config')) {
                        mkdir($rootDir . '/config', 0775, true);
                    }
                    $appSecret = defined('_savapp_SECRET_') ? _savapp_SECRET_ : bin2hex(random_bytes(32));
                    $settingsContent = "<?php\n"
                        . "// Fichier généré par l'installeur sav.app le " . date('c') . "\n"
                        . "define('_DB_ENGINE_', " . var_export($cEngine, true) . ");\n"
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
                    $ver = (string)($cPdo->query('SELECT VERSION() as v')->fetch()['v'] ?? ($cEngine === 'postgresql' ? 'PostgreSQL' : 'MySQL'));
                    echo json_encode([
                        'success' => true,
                        'engine' => $cEngine,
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
                    $uTbl = savapp_qid($DB_ENGINE, $DB_PREFIX . 'users');
                    $existingUsers = (int)($bPdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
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
                    $usrSql = savapp_upsert_sql(
                        $DB_ENGINE,
                        $DB_PREFIX . 'users',
                        ['id_user', 'name', 'email', 'password_hash', 'role', 'title', 'has_passkey', 'has_totp_2fa', 'created_at'],
                        'id_user',
                        ['name', 'password_hash']
                    );
                    $usrStmt = $bPdo->prepare($usrSql);
                    $usrStmt->execute([
                        $adminId,
                        $fullName,
                        $email,
                        $passHash,
                        'admin',
                        'Directeur & Administrateur',
                        savapp_bool_param($DB_ENGINE, false),
                        savapp_bool_param($DB_ENGINE, false),
                        $nowIso,
                    ]);
                    $shopInfoPayload = is_array($body['shopInfo'] ?? null) ? $body['shopInfo'] : [];
                    $shopName = trim((string)($shopInfoPayload['name'] ?? 'Mon Atelier SAV'));
                    $cfgSql = savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'configuration', ['name', 'value', 'date_upd'], 'name', ['value', 'date_upd']);
                    $cfgStmt = $bPdo->prepare($cfgSql);
                    $cfgStmt->execute(['SAV_SHOP_NAME', $shopName, $nowIso]);
                    $cfgStmt->execute(['SAV_SHOP_INFO_JSON', savapp_safe_json($shopInfoPayload, '{}'), $nowIso]);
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
                    $uTbl = savapp_qid($DB_ENGINE, $DB_PREFIX . 'users');
                    $uCount = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$uTbl}")->fetch()['cnt'] ?? 0);
                    $ver = (string)($pdo->query('SELECT VERSION() as v')->fetch()['v'] ?? ($DB_ENGINE === 'postgresql' ? 'PostgreSQL' : 'MySQL'));
                    echo json_encode([
                        'connected' => true,
                        'configured' => true,
                        'engine' => $DB_ENGINE,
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
                $runSyncTx = static function () use ($pdo, $DB_ENGINE, $DB_PREFIX, $body, $actor, $rootDir): void {
                    $pdo->beginTransaction();
                    try {
                        if (is_array($body['clients'] ?? null)) {
                            $cCols = [
                                'id_client', 'civility', 'firstname', 'lastname', 'company', 'email',
                                'phone', 'address', 'postal_code', 'city', 'siret', 'loyalty_points',
                                'rgpd_consent_date', 'is_anonymized', 'archived', 'created_at',
                            ];
                            $cUpd = array_values(array_filter($cCols, static fn(string $c): bool => $c !== 'id_client' && $c !== 'created_at'));
                            $cStmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'clients', $cCols, 'id_client', $cUpd));
                            foreach ($body['clients'] as $c) {
                                if (!is_array($c) || empty($c['id'])) continue;
                                $createdAt = (string)($c['createdAt'] ?? date('c'));
                                $rgpdDate = (string)($c['rgpdConsentDate'] ?? $createdAt);
                                $cStmt->execute([
                                    substr((string)$c['id'], 0, 64),
                                    substr((string)($c['civility'] ?? 'M.'), 0, 16),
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
                                    substr($rgpdDate, 0, 64),
                                    savapp_bool_param($DB_ENGINE, !empty($c['anonymized'])),
                                    savapp_bool_param($DB_ENGINE, !empty($c['archived'])),
                                    substr($createdAt, 0, 64),
                                ]);
                            }
                        }

                        if (is_array($body['tickets'] ?? null)) {
                            foreach ($body['tickets'] as $t) {
                                if (!is_array($t) || empty($t['id']) || empty($t['code'])) continue;
                                if (($actor['role'] ?? '') === 'technician') {
                                    $assignedId = (string)($t['assignedTechnicianId'] ?? '');
                                    if ($assignedId !== '' && $assignedId !== (string)($actor['sub'] ?? '')) continue;
                                }
                                savapp_upsert_ticket_pdo($pdo, $DB_ENGINE, $DB_PREFIX, $t);
                            }
                        }

                        if (is_array($body['inventory'] ?? null)) {
                            $iCols = [
                                'id_item', 'sku', 'barcode', 'name', 'category', 'sub_category', 'brand', 'model',
                                'stock_type', 'quantity', 'min_threshold', 'buy_price_ht', 'sell_price_ht',
                                'tva_rate', 'sell_price_ttc', 'shelf_location', 'supplier', 'compatibility_json',
                                'warranty_months', 'warranty_terms',
                            ];
                            $iUpd = array_values(array_filter($iCols, static fn(string $c): bool => $c !== 'id_item'));
                            $iStmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'inventory', $iCols, 'id_item', $iUpd));
                            foreach ($body['inventory'] as $item) {
                                if (!is_array($item) || empty($item['id']) || empty($item['sku'])) continue;
                                $iStmt->execute([
                                    substr((string)$item['id'], 0, 64),
                                    substr((string)$item['sku'], 0, 128),
                                    isset($item['barcode']) ? substr((string)$item['barcode'], 0, 64) : null,
                                    substr((string)($item['name'] ?? ''), 0, 191),
                                    substr((string)($item['category'] ?? ''), 0, 128),
                                    isset($item['subCategory']) ? substr((string)$item['subCategory'], 0, 128) : null,
                                    isset($item['brand']) ? substr((string)$item['brand'], 0, 128) : null,
                                    isset($item['model']) ? substr((string)$item['model'], 0, 128) : null,
                                    ($item['stockType'] ?? 'atelier') === 'boutique' ? 'boutique' : 'atelier',
                                    (int)($item['quantity'] ?? 0),
                                    (int)($item['minThreshold'] ?? 2),
                                    (float)($item['buyPriceHT'] ?? 0),
                                    (float)($item['sellPriceHT'] ?? 0),
                                    (float)($item['tvaRate'] ?? 20),
                                    (float)($item['sellPriceTTC'] ?? 0),
                                    $item['locationShelf'] ?? $item['shelfLocation'] ?? null,
                                    $item['supplier'] ?? null,
                                    isset($item['compatibility']) ? savapp_safe_json($item['compatibility'], '[]') : null,
                                    isset($item['warrantyMonths']) ? (int)$item['warrantyMonths'] : null,
                                    $item['warrantyTerms'] ?? null,
                                ]);
                            }
                        }

                        $syncPayload = static function (string $table, string $pk, mixed $items, ?string $extraCol = null, ?callable $extraFn = null) use ($pdo, $DB_ENGINE, $DB_PREFIX): void {
                            if (!is_array($items)) return;
                            $cols = $extraCol !== null ? [$pk, $extraCol, 'payload_json'] : [$pk, 'payload_json'];
                            $upd = $extraCol !== null ? [$extraCol, 'payload_json'] : ['payload_json'];
                            $stmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . $table, $cols, $pk, $upd));
                            foreach ($items as $it) {
                                if (!is_array($it) || empty($it['id'])) continue;
                                $params = $extraCol !== null
                                    ? [substr((string)$it['id'], 0, 64), $extraFn ? $extraFn($it) : $it['id'], savapp_safe_json($it, '{}')]
                                    : [substr((string)$it['id'], 0, 64), savapp_safe_json($it, '{}')];
                                $stmt->execute($params);
                            }
                        };

                        $syncPayload('invoices', 'id_invoice', $body['invoices'] ?? null, 'invoice_number', static fn($x) => substr((string)($x['invoiceNumber'] ?? $x['number'] ?? $x['id']), 0, 64));
                        $syncPayload('devis', 'id_devis', $body['devisList'] ?? null, 'devis_number', static fn($x) => substr((string)($x['devisNumber'] ?? $x['number'] ?? $x['id']), 0, 64));
                        $syncPayload('credit_notes', 'id_credit', $body['creditNotes'] ?? null, 'credit_number', static fn($x) => substr((string)($x['creditNumber'] ?? $x['number'] ?? $x['id']), 0, 64));
                        $syncPayload('vouchers', 'id_voucher', $body['vouchers'] ?? null, 'code', static fn($x) => substr((string)($x['code'] ?? $x['id']), 0, 64));
                        $syncPayload('agenda_events', 'id_event', $body['agendaEvents'] ?? null);
                        $syncPayload('interventions', 'id_intervention', $body['interventions'] ?? null, 'intervention_number', static fn($x) => substr((string)($x['interventionNumber'] ?? $x['number'] ?? $x['id']), 0, 64));
                        $syncPayload('warranties', 'id_warranty', $body['warranties'] ?? null);
                        $syncPayload('police_register', 'id_entry', $body['policeRegister'] ?? null, 'entry_number', static fn($x) => (int)($x['entryNumber'] ?? 0));
                        $syncPayload('catalog_services', 'id_service', $body['catalogServices'] ?? null);
                        $syncPayload('stock_movements', 'id_movement', $body['stockMovements'] ?? null);
                        if (($actor['role'] ?? '') === 'admin' || ($actor['role'] ?? '') === 'receptionist') {
                            $syncPayload('expenses', 'id_expense', $body['expenses'] ?? null);
                        }
                        if (($actor['role'] ?? '') === 'admin') {
                            $syncPayload('modules', 'id_module', $body['modules'] ?? null);
                        }

                        if (is_array($body['posSalesHistory'] ?? null)) {
                            $sCols = ['id_sale', 'sale_number', 'timestamp', 'cashier_name', 'items_json', 'total_ht', 'total_tva', 'total_ttc', 'payment_method', 'payload_json'];
                            $sUpd = array_values(array_filter($sCols, static fn(string $c): bool => $c !== 'id_sale'));
                            $sStmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'pos_sales', $sCols, 'id_sale', $sUpd));
                            foreach ($body['posSalesHistory'] as $s) {
                                if (!is_array($s) || empty($s['id'])) continue;
                                $sStmt->execute([
                                    substr((string)$s['id'], 0, 64),
                                    substr((string)($s['saleNumber'] ?? $s['id']), 0, 64),
                                    substr((string)($s['timestamp'] ?? date('c')), 0, 64),
                                    substr((string)($s['cashierName'] ?? ''), 0, 128),
                                    savapp_safe_json($s['items'] ?? [], '[]'),
                                    (float)($s['totalHT'] ?? 0),
                                    (float)($s['totalTVA'] ?? 0),
                                    (float)($s['totalTTC'] ?? 0),
                                    substr((string)($s['paymentMethod'] ?? 'card'), 0, 32),
                                    savapp_safe_json($s, '{}'),
                                ]);
                            }
                        }

                        if (is_array($body['auditLogs'] ?? null)) {
                            $aTbl = savapp_qid($DB_ENGINE, $DB_PREFIX . 'audit_trail_nf525');
                            $aCols = implode(', ', array_map(static fn($c) => savapp_qid($DB_ENGINE, $c), ['id_log', 'timestamp', 'user_id', 'user_name', 'action', 'entity_type', 'entity_id', 'details', 'integrity_hash']));
                            $aSql = $DB_ENGINE === 'postgresql'
                                ? "INSERT INTO {$aTbl} ({$aCols}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (" . savapp_qid($DB_ENGINE, 'id_log') . ") DO NOTHING"
                                : "INSERT IGNORE INTO {$aTbl} ({$aCols}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
                            $aStmt = $pdo->prepare($aSql);
                            foreach ($body['auditLogs'] as $a) {
                                if (!is_array($a) || empty($a['id'])) continue;
                                $aStmt->execute([
                                    substr((string)$a['id'], 0, 96),
                                    substr((string)($a['timestamp'] ?? date('c')), 0, 64),
                                    substr((string)($a['userId'] ?? ''), 0, 64),
                                    substr((string)($a['userName'] ?? ''), 0, 128),
                                    substr((string)($a['action'] ?? ''), 0, 96),
                                    substr((string)($a['entityType'] ?? 'rgpd'), 0, 32),
                                    substr((string)($a['entityId'] ?? ''), 0, 96),
                                    (string)($a['details'] ?? ''),
                                    substr((string)($a['integrityHash'] ?? ''), 0, 191),
                                ]);
                            }
                        }

                        $cfgNow = $DB_ENGINE === 'postgresql' ? date('c') : date('Y-m-d H:i:s');
                        $cfgStmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'configuration', ['name', 'value', 'date_upd'], 'name', ['value', 'date_upd']));
                        if (is_array($body['shopInfo'] ?? null)) {
                            $cfgStmt->execute(['SAV_SHOP_INFO_JSON', savapp_safe_json($body['shopInfo'], '{}'), $cfgNow]);
                        }
                        if (is_array($body['tiimeConfig'] ?? null)) {
                            $cfgStmt->execute(['SAV_TIIME_CONFIG_JSON', savapp_safe_json($body['tiimeConfig'], '{}'), $cfgNow]);
                        }
                        if (is_array($body['catalogs'] ?? null)) {
                            $cfgStmt->execute(['SAV_CATALOGS_JSON', savapp_safe_json($body['catalogs'], '{}'), $cfgNow]);
                        }

                        $pdo->commit();
                    } catch (Throwable $e) {
                        if ($pdo->inTransaction()) $pdo->rollBack();
                        throw $e;
                    }
                };

                try {
                    $runSyncTx();
                    savapp_cache_clear($rootDir);
                    echo json_encode(['success' => true, 'syncedAt' => date('c')]);
                } catch (Throwable $e) {
                    if (savapp_is_schema_mismatch_error($e)) {
                        try {
                            savapp_ensure_schema_pdo($pdo, $DB_ENGINE, $DB_PREFIX);
                            $runSyncTx();
                            savapp_cache_clear($rootDir);
                            echo json_encode(['success' => true, 'syncedAt' => date('c'), 'schemaUpgraded' => true]);
                            exit;
                        } catch (Throwable $retryErr) {
                            $e = $retryErr;
                        }
                    }
                    savapp_log($rootDir, 'sql', 'ERROR', 'PHP_DB_SYNC_ERROR', $e->getMessage());
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => $e->getMessage()]);
                }
                exit;

            case 'database/pull':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $isAdminActor = ($actor['role'] ?? '') === 'admin';
                $actorId = (string)($actor['sub'] ?? '');
                $mode = (string)($_GET['mode'] ?? 'full');
                $sectionsParam = (string)($_GET['sections'] ?? '');
                $sections = $sectionsParam !== '' ? array_flip(explode(',', $sectionsParam)) : null;

                $shouldLoad = static fn(string $name) => $sections === null || isset($sections[$name]) || $mode === 'full';
                $pullPayload = static function (string $table) use ($pdo, $q, $DB_PREFIX): array {
                    $out = [];
                    try {
                        foreach ($pdo->query("SELECT {$q('payload_json')} FROM {$q($DB_PREFIX . $table)}")->fetchAll() as $r) {
                            $dec = json_decode((string)($r['payload_json'] ?? ''), true);
                            if (is_array($dec)) $out[] = $dec;
                        }
                    } catch (Throwable $ignored) {}
                    return $out;
                };

                $users = [];
                if ($shouldLoad('users')) {
                    foreach ($pdo->query("SELECT {$q('id_user')}, {$q('name')}, {$q('email')}, {$q('role')}, {$q('title')}, {$q('phone')}, {$q('has_passkey')}, {$q('has_totp_2fa')}, {$q('created_at')} FROM {$q($DB_PREFIX . 'users')} LIMIT 100")->fetchAll() as $u) {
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
                    foreach ($pdo->query("SELECT {$q('id_client')}, {$q('civility')}, {$q('firstname')}, {$q('lastname')}, {$q('company')}, {$q('email')}, {$q('phone')}, {$q('address')}, {$q('postal_code')}, {$q('city')}, {$q('siret')}, {$q('loyalty_points')}, {$q('is_anonymized')}, {$q('archived')}, {$q('created_at')} FROM {$q($DB_PREFIX . 'clients')} ORDER BY {$q('created_at')} DESC LIMIT {$clientLimit}")->fetchAll() as $c) {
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
                    $tColNames = ['id_ticket', 'code', 'id_client', 'client_json', 'status', 'urgency', 'assigned_technician_id', 'assigned_technician_name', 'device_json', 'reported_problem', 'symptoms_json', 'diagnostic_notes_json', 'allocated_parts_json', 'labor_items_json', 'intake_fee', 'qualirepar_bonus', 'deposit_paid', 'total_ht', 'total_tva', 'total_ttc', 'balance_due', 'devis_json', 'tiime_invoice_json', 'invoice_id', 'invoice_number', 'applied_credits_json', 'history_json', 'origin_intervention_id', 'origin_intervention_number', 'created_at', 'updated_at'];
                    $tCols = implode(', ', array_map($q, $tColNames));
                    $tSql = ($actor['role'] ?? '') === 'technician'
                        ? "SELECT {$tCols} FROM {$q($DB_PREFIX . 'tickets')} WHERE ({$q('assigned_technician_id')} IS NULL OR {$q('assigned_technician_id')} = ?) ORDER BY {$q('created_at')} DESC LIMIT {$ticketLimit}"
                        : "SELECT {$tCols} FROM {$q($DB_PREFIX . 'tickets')} ORDER BY {$q('created_at')} DESC LIMIT {$ticketLimit}";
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
                            'symptoms' => json_decode((string)($t['symptoms_json'] ?? '[]'), true) ?: [],
                            'diagnosticNotes' => json_decode((string)($t['diagnostic_notes_json'] ?? '[]'), true) ?: [],
                            'allocatedParts' => json_decode((string)($t['allocated_parts_json'] ?? '[]'), true) ?: [],
                            'laborItems' => json_decode((string)($t['labor_items_json'] ?? '[]'), true) ?: [],
                            'intakeFee' => (float)($t['intake_fee'] ?? 0),
                            'qualireparBonus' => (float)($t['qualirepar_bonus'] ?? 0),
                            'depositPaid' => (float)($t['deposit_paid'] ?? 0),
                            'totalHT' => (float)$t['total_ht'],
                            'totalTVA' => (float)$t['total_tva'],
                            'totalTTC' => (float)$t['total_ttc'],
                            'balanceDue' => (float)$t['balance_due'],
                            'devis' => json_decode((string)($t['devis_json'] ?? 'null'), true),
                            'tiimeInvoice' => json_decode((string)($t['tiime_invoice_json'] ?? 'null'), true),
                            'invoiceId' => $t['invoice_id'],
                            'invoiceNumber' => $t['invoice_number'],
                            'appliedAdjustments' => json_decode((string)($t['applied_credits_json'] ?? '[]'), true) ?: [],
                            'history' => json_decode((string)($t['history_json'] ?? '[]'), true) ?: [],
                            'originInterventionId' => $t['origin_intervention_id'] ?? null,
                            'originInterventionNumber' => $t['origin_intervention_number'] ?? null,
                            'createdAt' => $t['created_at'],
                            'updatedAt' => $t['updated_at'],
                        ]);
                    }
                }

                $invoices = [];
                if ($shouldLoad('invoices')) {
                    $invLimit = $mode === 'light' ? 50 : 200;
                    foreach ($pdo->query("SELECT {$q('id_invoice')}, {$q('invoice_number')}, {$q('payload_json')} FROM {$q($DB_PREFIX . 'invoices')} ORDER BY {$q('id_invoice')} DESC LIMIT {$invLimit}")->fetchAll() as $inv) {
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
                    $invRows = $pdo->query("SELECT {$q('id_item')}, {$q('sku')}, {$q('barcode')}, {$q('name')}, {$q('category')}, {$q('sub_category')}, {$q('brand')}, {$q('model')}, {$q('stock_type')}, {$q('quantity')}, {$q('min_threshold')}, {$q('buy_price_ht')}, {$q('sell_price_ht')}, {$q('tva_rate')}, {$q('sell_price_ttc')}, {$q('shelf_location')}, {$q('supplier')}, {$q('compatibility_json')}, {$q('warranty_months')}, {$q('warranty_terms')} FROM {$q($DB_PREFIX . 'inventory')} ORDER BY {$q('name')} ASC LIMIT {$invCountLimit}")->fetchAll();
                    foreach ($invRows as $ir) {
                        $inventory[] = [
                            'id' => $ir['id_item'],
                            'sku' => $ir['sku'],
                            'barcode' => $ir['barcode'] ?? null,
                            'name' => $ir['name'],
                            'category' => $ir['category'],
                            'subCategory' => $ir['sub_category'] ?? null,
                            'brand' => $ir['brand'] ?? null,
                            'model' => $ir['model'] ?? null,
                            'stockType' => $ir['stock_type'],
                            'quantity' => (int)$ir['quantity'],
                            'minThreshold' => (int)$ir['min_threshold'],
                            'buyPriceHT' => (float)$ir['buy_price_ht'],
                            'sellPriceHT' => (float)$ir['sell_price_ht'],
                            'tvaRate' => (float)$ir['tva_rate'],
                            'sellPriceTTC' => (float)$ir['sell_price_ttc'],
                            'locationShelf' => $ir['shelf_location'] ?? null,
                            'supplier' => $ir['supplier'] ?? null,
                            'compatibility' => json_decode((string)($ir['compatibility_json'] ?? '[]'), true) ?: [],
                            'warrantyMonths' => isset($ir['warranty_months']) ? (int)$ir['warranty_months'] : null,
                            'warrantyTerms' => $ir['warranty_terms'] ?? null,
                        ];
                    }
                }

                $posSalesHistory = [];
                if ($shouldLoad('posSalesHistory')) {
                    try {
                        foreach ($pdo->query("SELECT * FROM {$q($DB_PREFIX . 'pos_sales')} ORDER BY {$q('timestamp')} DESC LIMIT 200")->fetchAll() as $s) {
                            $dec = isset($s['payload_json']) ? json_decode((string)$s['payload_json'], true) : null;
                            $posSalesHistory[] = (is_array($dec) && !empty($dec['id'])) ? $dec : [
                                'id' => $s['id_sale'],
                                'saleNumber' => $s['sale_number'],
                                'timestamp' => $s['timestamp'],
                                'cashierName' => $s['cashier_name'],
                                'items' => json_decode((string)($s['items_json'] ?? '[]'), true) ?: [],
                                'totalHT' => (float)$s['total_ht'],
                                'totalTVA' => (float)$s['total_tva'],
                                'totalTTC' => (float)$s['total_ttc'],
                                'paymentMethod' => $s['payment_method'],
                            ];
                        }
                    } catch (Throwable $ignored) {}
                }

                $auditLogs = [];
                if ($shouldLoad('auditLogs')) {
                    try {
                        foreach ($pdo->query("SELECT * FROM {$q($DB_PREFIX . 'audit_trail_nf525')} ORDER BY {$q('timestamp')} DESC LIMIT 200")->fetchAll() as $a) {
                            $auditLogs[] = [
                                'id' => $a['id_log'],
                                'timestamp' => $a['timestamp'],
                                'userId' => $a['user_id'],
                                'userName' => $a['user_name'],
                                'action' => $a['action'],
                                'entityType' => $a['entity_type'],
                                'entityId' => $a['entity_id'],
                                'details' => $a['details'],
                                'integrityHash' => $a['integrity_hash'],
                            ];
                        }
                    } catch (Throwable $ignored) {}
                }

                $modules = $shouldLoad('modules') ? savapp_redact_modules_list(savapp_read_modules_from_disk($modulesDir), $isAdminActor) : [];
                $shopInfo = null;
                $tiimeConfig = null;
                $catalogs = null;
                if ($shouldLoad('shopInfo') || $shouldLoad('tiimeConfig') || $shouldLoad('catalogs')) {
                    $cfgRows = $pdo->query("SELECT {$q('name')}, {$q('value')} FROM {$q($DB_PREFIX . 'configuration')} WHERE {$q('name')} IN ('SAV_SHOP_INFO_JSON', 'SAV_TIIME_CONFIG_JSON', 'SAV_CATALOGS_JSON')")->fetchAll();
                    foreach ($cfgRows as $cr) {
                        if ($cr['name'] === 'SAV_SHOP_INFO_JSON') $shopInfo = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_TIIME_CONFIG_JSON') $tiimeConfig = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_CATALOGS_JSON') $catalogs = json_decode((string)$cr['value'], true);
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
                        'devisList' => $shouldLoad('devisList') ? $pullPayload('devis') : [],
                        'creditNotes' => $shouldLoad('creditNotes') ? $pullPayload('credit_notes') : [],
                        'vouchers' => $shouldLoad('vouchers') ? $pullPayload('vouchers') : [],
                        'agendaEvents' => $shouldLoad('agendaEvents') ? $pullPayload('agenda_events') : [],
                        'interventions' => $shouldLoad('interventions') ? $pullPayload('interventions') : [],
                        'warranties' => $shouldLoad('warranties') ? $pullPayload('warranties') : [],
                        'policeRegister' => $shouldLoad('policeRegister') ? $pullPayload('police_register') : [],
                        'expenses' => $shouldLoad('expenses') ? $pullPayload('expenses') : [],
                        'stockMovements' => $shouldLoad('stockMovements') ? $pullPayload('stock_movements') : [],
                        'catalogServices' => $shouldLoad('catalogServices') ? $pullPayload('catalog_services') : [],
                        'inventory' => $inventory,
                        'posSalesHistory' => $posSalesHistory,
                        'auditLogs' => $auditLogs,
                        'modules' => $modules,
                        'shopInfo' => $shopInfo,
                        'tiimeConfig' => $tiimeConfig,
                        'catalogs' => $catalogs,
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

            case 'clients':
            case 'tickets':
                $action = $route;
                break;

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
            $infoSql = $DB_ENGINE === 'postgresql'
                ? 'SELECT VERSION() as v, current_database() as db, NOW() as server_now'
                : 'SELECT VERSION() as v, DATABASE() as db, NOW() as server_now';
            $info = $pdo->query($infoSql)->fetch();
            $latency = round((microtime(true) - $start) * 1000, 2);
            $tblCount = count(savapp_list_tables_pdo($pdo, $DB_ENGINE, $DB_NAME));
            echo json_encode([
                'success' => true,
                'engine' => $DB_ENGINE,
                'message' => "Connexion réussie au serveur {$DB_ENGINE} {$DB_HOST}:{$DB_PORT}",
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
            savapp_ensure_schema_pdo($pdo, $DB_ENGINE, $DB_PREFIX);
            savapp_cache_clear($rootDir);
            echo json_encode([
                'success' => true,
                'message' => "Schéma complet ({$DB_ENGINE}) initialisé avec préfixe '{$DB_PREFIX}'.",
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
                    $rows = $pdo->query("SELECT " . savapp_qid($DB_ENGINE, 'payload_json') . " FROM " . savapp_qid($DB_ENGINE, $DB_PREFIX . 'modules'))->fetchAll();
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
                        $stmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'modules', ['id_module', 'payload_json'], 'id_module', ['payload_json']));
                        $stmt->execute([$moduleObj['id'], savapp_safe_json($moduleObj, '{}')]);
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
                    $stmt = $pdo->prepare("DELETE FROM " . savapp_qid($DB_ENGINE, $DB_PREFIX . 'modules') . " WHERE " . savapp_qid($DB_ENGINE, 'id_module') . " = ?");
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
            $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
            if ($_SERVER['REQUEST_METHOD'] === 'GET') {
                $page = max(1, (int)($_GET['page'] ?? 1));
                $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
                $offset = ($page - 1) * $limit;
                $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$q($DB_PREFIX . 'clients')}")->fetch()['cnt'] ?? 0);
                $stmt = $pdo->prepare("SELECT {$q('id_client')}, {$q('civility')}, {$q('firstname')}, {$q('lastname')}, {$q('company')}, {$q('email')}, {$q('phone')}, {$q('address')}, {$q('postal_code')}, {$q('city')}, {$q('siret')}, {$q('loyalty_points')}, {$q('is_anonymized')}, {$q('archived')}, {$q('created_at')} FROM {$q($DB_PREFIX . 'clients')} ORDER BY {$q('created_at')} DESC LIMIT ? OFFSET ?");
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
                $cCols = ['id_client', 'civility', 'firstname', 'lastname', 'company', 'email', 'phone', 'address', 'postal_code', 'city', 'siret', 'loyalty_points', 'rgpd_consent_date', 'is_anonymized', 'created_at'];
                $cUpd = ['civility', 'firstname', 'lastname', 'company', 'email', 'phone', 'address', 'postal_code', 'city', 'siret', 'loyalty_points'];
                $nowIso = date('c');
                $stmt = $pdo->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'clients', $cCols, 'id_client', $cUpd));
                $stmt->execute([
                    $c['id'],
                    $c['civility'],
                    savapp_encrypt_db_field($rootDir, (string)$c['firstName']),
                    savapp_encrypt_db_field($rootDir, (string)$c['lastName']),
                    ($c['company'] !== null && $c['company'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['company']) : null,
                    savapp_encrypt_db_field($rootDir, (string)$c['email']),
                    savapp_encrypt_db_field($rootDir, (string)$c['phone']),
                    savapp_encrypt_db_field($rootDir, (string)$c['address']),
                    ($c['postalCode'] !== null && $c['postalCode'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['postalCode']) : null,
                    ($c['city'] !== null && $c['city'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['city']) : null,
                    ($c['siret'] !== null && $c['siret'] !== '') ? savapp_encrypt_db_field($rootDir, (string)$c['siret']) : null,
                    $c['loyaltyPoints'],
                    $nowIso,
                    savapp_bool_param($DB_ENGINE, !empty($c['anonymized'])),
                    $nowIso,
                ]);
                savapp_cache_clear($rootDir);
                echo json_encode(['success' => true, 'clientId' => $c['id'], 'message' => 'Client synchronisé']);
            } else {
                http_response_code(405);
                echo json_encode(['success' => false, 'error' => 'Méthode non autorisée.']);
            }
            break;

        case 'tickets':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
            if ($_SERVER['REQUEST_METHOD'] === 'POST') {
                savapp_php_require_csrf($rootDir, $actor);
                $t = is_array($body['ticket'] ?? null) ? $body['ticket'] : $body;
                if (!is_array($t) || empty($t['id']) || empty($t['code'])) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Identifiant et code du ticket SAV requis.']);
                    exit;
                }
                if (($actor['role'] ?? '') === 'technician') {
                    $assignedId = (string)($t['assignedTechnicianId'] ?? '');
                    if ($assignedId !== '' && $assignedId !== (string)($actor['sub'] ?? '')) {
                        http_response_code(403);
                        echo json_encode(['success' => false, 'code' => 'FORBIDDEN_ROW', 'message' => 'Accès interdit à ce dossier.']);
                        exit;
                    }
                }
                try {
                    savapp_upsert_ticket_pdo($pdo, $DB_ENGINE, $DB_PREFIX, $t);
                } catch (Throwable $te) {
                    if (savapp_is_schema_mismatch_error($te)) {
                        savapp_ensure_schema_pdo($pdo, $DB_ENGINE, $DB_PREFIX);
                        savapp_upsert_ticket_pdo($pdo, $DB_ENGINE, $DB_PREFIX, $t);
                    } else {
                        throw $te;
                    }
                }
                savapp_cache_clear($rootDir);
                echo json_encode(['success' => true, 'ticketId' => (string)$t['id'], 'code' => (string)$t['code']]);
                break;
            }
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $isTech = ($actor['role'] ?? '') === 'technician';
            $where = $isTech ? "WHERE ({$q('assigned_technician_id')} IS NULL OR {$q('assigned_technician_id')} = ?)" : '';
            $cntStmt = $pdo->prepare("SELECT COUNT(*) as cnt FROM {$q($DB_PREFIX . 'tickets')} {$where}");
            $cntStmt->execute($isTech ? [(string)($actor['sub'] ?? '')] : []);
            $total = (int)($cntStmt->fetch()['cnt'] ?? 0);
            $tColNames = ['id_ticket', 'code', 'id_client', 'client_json', 'status', 'urgency', 'assigned_technician_id', 'assigned_technician_name', 'device_json', 'reported_problem', 'symptoms_json', 'diagnostic_notes_json', 'allocated_parts_json', 'labor_items_json', 'intake_fee', 'qualirepar_bonus', 'deposit_paid', 'total_ht', 'total_tva', 'total_ttc', 'balance_due', 'devis_json', 'tiime_invoice_json', 'invoice_id', 'invoice_number', 'applied_credits_json', 'history_json', 'origin_intervention_id', 'origin_intervention_number', 'created_at', 'updated_at'];
            $tCols = implode(', ', array_map($q, $tColNames));
            $sql = "SELECT {$tCols} FROM {$q($DB_PREFIX . 'tickets')} {$where} ORDER BY {$q('created_at')} DESC LIMIT ? OFFSET ?";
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
                'symptoms' => json_decode((string)($t['symptoms_json'] ?? '[]'), true) ?: [],
                'diagnosticNotes' => json_decode((string)($t['diagnostic_notes_json'] ?? '[]'), true) ?: [],
                'allocatedParts' => json_decode((string)($t['allocated_parts_json'] ?? '[]'), true) ?: [],
                'laborItems' => json_decode((string)($t['labor_items_json'] ?? '[]'), true) ?: [],
                'intakeFee' => (float)($t['intake_fee'] ?? 0),
                'qualireparBonus' => (float)($t['qualirepar_bonus'] ?? 0),
                'depositPaid' => (float)($t['deposit_paid'] ?? 0),
                'totalHT' => (float)$t['total_ht'],
                'totalTVA' => (float)$t['total_tva'],
                'totalTTC' => (float)$t['total_ttc'],
                'balanceDue' => (float)$t['balance_due'],
                'devis' => json_decode((string)($t['devis_json'] ?? 'null'), true),
                'tiimeInvoice' => json_decode((string)($t['tiime_invoice_json'] ?? 'null'), true),
                'invoiceId' => $t['invoice_id'],
                'invoiceNumber' => $t['invoice_number'],
                'appliedAdjustments' => json_decode((string)($t['applied_credits_json'] ?? '[]'), true) ?: [],
                'history' => json_decode((string)($t['history_json'] ?? '[]'), true) ?: [],
                'originInterventionId' => $t['origin_intervention_id'] ?? null,
                'originInterventionNumber' => $t['origin_intervention_number'] ?? null,
                'createdAt' => $t['created_at'],
                'updatedAt' => $t['updated_at'],
            ]), $stmt->fetchAll());
            header('Cache-Control: no-store');
            echo json_encode(['success' => true, 'data' => $items, 'total' => $total, 'page' => $page, 'limit' => $limit]);
            break;

        case 'invoices':
            $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'receptionist']);
            $pdo = savapp_get_pdo($cfg);
            $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$q($DB_PREFIX . 'invoices')}")->fetch()['cnt'] ?? 0);
            $stmt = $pdo->prepare("SELECT {$q('id_invoice')}, {$q('invoice_number')}, {$q('payload_json')} FROM {$q($DB_PREFIX . 'invoices')} ORDER BY {$q('id_invoice')} DESC LIMIT ? OFFSET ?");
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
            $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = min(100, max(5, (int)($_GET['limit'] ?? 25)));
            $offset = ($page - 1) * $limit;
            $total = (int)($pdo->query("SELECT COUNT(*) as cnt FROM {$q($DB_PREFIX . 'inventory')}")->fetch()['cnt'] ?? 0);
            $stmt = $pdo->prepare("SELECT {$q('id_item')}, {$q('sku')}, {$q('barcode')}, {$q('name')}, {$q('category')}, {$q('sub_category')}, {$q('brand')}, {$q('model')}, {$q('stock_type')}, {$q('quantity')}, {$q('min_threshold')}, {$q('buy_price_ht')}, {$q('sell_price_ht')}, {$q('tva_rate')}, {$q('sell_price_ttc')}, {$q('shelf_location')}, {$q('supplier')}, {$q('compatibility_json')}, {$q('warranty_months')}, {$q('warranty_terms')} FROM {$q($DB_PREFIX . 'inventory')} ORDER BY {$q('name')} ASC LIMIT ? OFFSET ?");
            $stmt->bindValue(1, $limit, PDO::PARAM_INT);
            $stmt->bindValue(2, $offset, PDO::PARAM_INT);
            $stmt->execute();
            $items = array_map(static fn($ir) => [
                'id' => $ir['id_item'],
                'sku' => $ir['sku'],
                'barcode' => $ir['barcode'] ?? null,
                'name' => $ir['name'],
                'category' => $ir['category'],
                'subCategory' => $ir['sub_category'] ?? null,
                'brand' => $ir['brand'] ?? null,
                'model' => $ir['model'] ?? null,
                'stockType' => $ir['stock_type'],
                'quantity' => (int)$ir['quantity'],
                'minThreshold' => (int)$ir['min_threshold'],
                'buyPriceHT' => (float)$ir['buy_price_ht'],
                'sellPriceHT' => (float)$ir['sell_price_ht'],
                'tvaRate' => (float)$ir['tva_rate'],
                'sellPriceTTC' => (float)$ir['sell_price_ttc'],
                'locationShelf' => $ir['shelf_location'] ?? null,
                'supplier' => $ir['supplier'] ?? null,
                'compatibility' => json_decode((string)($ir['compatibility_json'] ?? '[]'), true) ?: [],
                'warrantyMonths' => isset($ir['warranty_months']) ? (int)$ir['warranty_months'] : null,
                'warrantyTerms' => $ir['warranty_terms'] ?? null,
            ], $stmt->fetchAll());
            echo json_encode(['success' => true, 'data' => $items, 'total' => $total, 'page' => $page, 'limit' => $limit]);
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
