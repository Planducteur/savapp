<?php
/**
 * ============================================================================
 * SAV.IO - Passerelle API PHP MySQL / MariaDB & ZIP Engine (OVH / Hostinger / VPS)
 * ============================================================================
 * Déployable directement dans 'www/' (OVH) ou 'public_html/' (Hostinger)
 * Inclut la gestion SQL PDO + décompression ZIP (/var/unpack/) + modules (/modules/)
 * ============================================================================
 */

declare(strict_types=1);

$apiCore = dirname(__DIR__) . '/api/index.php';
if (file_exists($apiCore)) {
    require $apiCore;
    exit;
}

// Mode autonome si savio_api.php est déposé seul dans www/ ou public_html/
header('Content-Type: application/json; charset=UTF-8');
$requestOrigin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
$requestHost = (string)($_SERVER['HTTP_HOST'] ?? '');
if ($requestOrigin !== '' && $requestHost !== '') {
    $parsedOriginHost = parse_url($requestOrigin, PHP_URL_HOST);
    $serverHostOnly = explode(':', $requestHost)[0];
    if ($parsedOriginHost === $serverHostOnly) {
        header('Access-Control-Allow-Origin: ' . $requestOrigin);
        header('Vary: Origin');
    }
}
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-SAVIO-CONFIG');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$rootDir = __DIR__;
$unpackModulesDir = $rootDir . '/var/unpack/modules';
$modulesDir = $rootDir . '/modules';
$configFile = $rootDir . '/config/settings.inc.php';

$DB_HOST   = '';
$DB_PORT   = 3306;
$DB_NAME   = '';
$DB_USER   = '';
$DB_PASS   = '';
$DB_PREFIX = 'sav_';

if (file_exists($configFile)) {
    include_once $configFile;
    if (defined('_DB_SERVER_')) $DB_HOST = (string)_DB_SERVER_;
    if (defined('_DB_PORT_'))   $DB_PORT = (int)_DB_PORT_;
    if (defined('_DB_NAME_'))   $DB_NAME = (string)_DB_NAME_;
    if (defined('_DB_USER_'))   $DB_USER = (string)_DB_USER_;
    if (defined('_DB_PASSWD_')) $DB_PASS = (string)_DB_PASSWD_;
    if (defined('_DB_PREFIX_')) $DB_PREFIX = (string)_DB_PREFIX_;
}

if (!file_exists($configFile) && !empty($_SERVER['HTTP_X_SAVIO_CONFIG'])) {
    $dynamicConfig = json_decode((string)$_SERVER['HTTP_X_SAVIO_CONFIG'], true);
    if (is_array($dynamicConfig)) {
        if (!empty($dynamicConfig['host']))     $DB_HOST = (string)$dynamicConfig['host'];
        if (!empty($dynamicConfig['port']))     $DB_PORT = (int)$dynamicConfig['port'];
        if (!empty($dynamicConfig['database'])) $DB_NAME = (string)$dynamicConfig['database'];
        if (!empty($dynamicConfig['username'])) $DB_USER = (string)$dynamicConfig['username'];
        if (isset($dynamicConfig['password']))  $DB_PASS = (string)$dynamicConfig['password'];
        if (!empty($dynamicConfig['prefix']))   $DB_PREFIX = (string)$dynamicConfig['prefix'];
    }
}

if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $DB_PREFIX)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'error' => 'Préfixe de table invalide.']);
    exit;
}

function getStandalonePDO(string $host, int $port, string $dbname, string $user, string $pass): PDO {
    $clean = strtolower(trim(trim($host), '[]'));
    if (
        $clean === '' ||
        $clean === '0.0.0.0' ||
        $clean === '::' ||
        $clean === 'metadata.google.internal' ||
        $clean === 'metadata.goog' ||
        $clean === '169.254.169.254' ||
        $clean === '100.100.100.200' ||
        str_starts_with($clean, '169.254.') ||
        str_starts_with($clean, 'fe80:') ||
        $port < 1 ||
        $port > 65535
    ) {
        throw new RuntimeException('Hôte ou port SQL refusé.');
    }
    $dsn = "mysql:host={$host};port={$port};dbname={$dbname};charset=utf8mb4";
    return new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

$action = (string)($_GET['action'] ?? 'health');
$body = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($body)) $body = [];

try {
    switch ($action) {
        case 'health':
            echo json_encode([
                'status' => 'ok',
                'service' => 'SAV.IO PHP API Bridge Standalone',
                'php_version' => PHP_VERSION,
                'zip_archive_enabled' => class_exists('ZipArchive'),
                'unpack_dir' => is_dir($unpackModulesDir),
                'modules_dir' => is_dir($modulesDir),
                'time' => date('c'),
            ]);
            break;

        case 'test':
            $start = microtime(true);
            $pdo = getStandalonePDO($DB_HOST, $DB_PORT, $DB_NAME, $DB_USER, $DB_PASS);
            $info = $pdo->query('SELECT VERSION() as v, DATABASE() as db, NOW() as server_now')->fetch();
            $latency = round((microtime(true) - $start) * 1000, 2);
            $tblStmt = $pdo->prepare('SELECT count(*) as cnt FROM information_schema.tables WHERE table_schema = ?');
            $tblStmt->execute([$DB_NAME]);
            echo json_encode([
                'success' => true,
                'message' => "Connexion réussie au serveur MySQL {$DB_HOST}:{$DB_PORT}",
                'latencyMs' => $latency,
                'version' => $info['v'] ?? '',
                'database' => $info['db'] ?? $DB_NAME,
                'tablesCount' => (int)($tblStmt->fetch()['cnt'] ?? 0),
                'serverTime' => $info['server_now'] ?? date('c'),
            ]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Déployez le dossier /api/ complet pour accéder aux endpoints ZIP & Modules.']);
            break;
    }
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
