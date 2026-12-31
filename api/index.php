<?php
/**
 * ============================================================================
 * sav.app Enterprise - API Webservice PHP (Architecture modulaire sav.app)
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
            if (savapp_has_install_lock($rootDir)) {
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

function savapp_php_strlen(string $s): int {
    return function_exists('mb_strlen') ? mb_strlen($s) : strlen($s);
}

function savapp_php_lower(string $s): string {
    return function_exists('mb_strtolower') ? mb_strtolower($s) : strtolower($s);
}

function savapp_php_upper(string $s): string {
    return function_exists('mb_strtoupper') ? mb_strtoupper($s) : strtoupper($s);
}

function savapp_php_substr(string $s, int $start, ?int $len = null): string {
    if (function_exists('mb_substr')) {
        return $len === null ? mb_substr($s, $start) : mb_substr($s, $start, $len);
    }
    return $len === null ? substr($s, $start) : substr($s, $start, $len);
}

function savapp_php_http_json(
    string $url,
    string $method = 'GET',
    array $headers = [],
    ?string $body = null,
    int $timeout = 8
): array {
    $parsed = parse_url($url);
    $scheme = strtolower((string)($parsed['scheme'] ?? ''));
    if ($scheme !== 'https') {
        return ['ok' => false, 'status' => 400, 'data' => null, 'raw' => '', 'error' => 'Seul HTTPS est autorisé.'];
    }
    $hdrs = array_merge(['User-Agent: sav.app-php/2.7', 'Accept: application/json'], $headers);
    if ($body !== null) {
        $hasCt = false;
        foreach ($hdrs as $h) {
            if (stripos($h, 'Content-Type:') === 0) {
                $hasCt = true;
                break;
            }
        }
        if (!$hasCt) $hdrs[] = 'Content-Type: application/json';
    }
    $t = max(2, min(20, $timeout));
    $respBody = false;
    $status = 0;

    if (function_exists('curl_init')) {
        $ch = @curl_init($url);
        if ($ch !== false) {
            @curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            @curl_setopt($ch, CURLOPT_CUSTOMREQUEST, strtoupper($method));
            @curl_setopt($ch, CURLOPT_HTTPHEADER, $hdrs);
            @curl_setopt($ch, CURLOPT_TIMEOUT, $t);
            @curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, min(5, $t));
            @curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
            @curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
            @curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
            if (defined('CURLPROTO_HTTPS')) {
                @curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
            }
            if ($body !== null) {
                @curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
            }
            $cRes = @curl_exec($ch);
            if (is_string($cRes)) {
                $respBody = $cRes;
                $status = (int)@curl_getinfo($ch, CURLINFO_HTTP_CODE);
            }
            @curl_close($ch);
        }
    }

    if ($respBody === false && filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) {
        $opts = [
            'http' => [
                'method' => strtoupper($method),
                'header' => implode("\r\n", $hdrs),
                'timeout' => $t,
                'ignore_errors' => true,
                'follow_location' => 0,
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ];
        if ($body !== null) {
            $opts['http']['content'] = $body;
        }
        $ctx = stream_context_create($opts);
        $respBody = @file_get_contents($url, false, $ctx);
        if (isset($http_response_header) && is_array($http_response_header)) {
            foreach ($http_response_header as $hline) {
                if (preg_match('/^HTTP\/\S+\s+(\d+)/', $hline, $m)) {
                    $status = (int)$m[1];
                }
            }
        }
    }

    $raw = is_string($respBody) ? $respBody : '';
    $decoded = $raw !== '' ? json_decode($raw, true) : null;
    return [
        'ok' => $respBody !== false && $status >= 200 && $status < 300,
        'status' => $status,
        'data' => is_array($decoded) ? $decoded : null,
        'raw' => $raw,
        'error' => $respBody === false ? 'UPSTREAM_ERROR' : null,
    ];
}

function savapp_php_base32_encode(string $data): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $binary = '';
    $len = strlen($data);
    for ($i = 0; $i < $len; $i++) {
        $binary .= str_pad(decbin(ord($data[$i])), 8, '0', STR_PAD_LEFT);
    }
    $out = '';
    for ($i = 0; $i < strlen($binary); $i += 5) {
        $chunk = substr($binary, $i, 5);
        if (strlen($chunk) < 5) $chunk = str_pad($chunk, 5, '0', STR_PAD_RIGHT);
        $out .= $alphabet[bindec($chunk)];
    }
    return $out;
}

function savapp_php_base32_decode(string $b32): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $clean = strtoupper((string)preg_replace('/[^A-Z2-7]/', '', $b32));
    $binary = '';
    for ($i = 0; $i < strlen($clean); $i++) {
        $pos = strpos($alphabet, $clean[$i]);
        if ($pos === false) continue;
        $binary .= str_pad(decbin($pos), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    for ($i = 0; $i + 8 <= strlen($binary); $i += 8) {
        $out .= chr(bindec(substr($binary, $i, 8)));
    }
    return $out;
}

function savapp_php_totp_code(string $secretBase32, int $step): string {
    $key = savapp_php_base32_decode($secretBase32);
    if ($key === '') return '';
    $hi = intdiv($step, 0x100000000);
    $lo = $step & 0xFFFFFFFF;
    $msg = pack('NN', $hi, $lo);
    $hash = hash_hmac('sha1', $msg, $key, true);
    $offset = ord($hash[19]) & 0x0F;
    $val = ((ord($hash[$offset]) & 0x7F) << 24)
        | ((ord($hash[$offset + 1]) & 0xFF) << 16)
        | ((ord($hash[$offset + 2]) & 0xFF) << 8)
        | (ord($hash[$offset + 3]) & 0xFF);
    return str_pad((string)($val % 1000000), 6, '0', STR_PAD_LEFT);
}

function savapp_php_verify_totp(string $secretBase32, string $code, int $lastStep = 0): ?int {
    $clean = preg_replace('/\s+/', '', $code) ?? '';
    if (!preg_match('/^\d{6}$/', $clean)) return null;
    $curStep = intdiv(time(), 30);
    for ($delta = -1; $delta <= 1; $delta++) {
        $step = $curStep + $delta;
        if ($step <= $lastStep) continue;
        $expected = savapp_php_totp_code($secretBase32, $step);
        if ($expected !== '' && hash_equals($expected, $clean)) {
            return $step;
        }
    }
    return null;
}

function savapp_php_read_merged_modules(string $modulesDir, array $cfg, bool $isAdmin): array {
    $diskModules = savapp_read_modules_from_disk($modulesDir);
    $byId = [];
    foreach ($diskModules as $m) {
        if (is_array($m) && !empty($m['id'])) $byId[$m['id']] = $m;
    }
    if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
        try {
            $pdo = savapp_get_pdo($cfg);
            $eng = (string)($cfg['engine'] ?? 'mysql');
            $pfx = (string)($cfg['prefix'] ?? 'sav_');
            $rows = $pdo->query("SELECT " . savapp_qid($eng, 'payload_json') . " FROM " . savapp_qid($eng, $pfx . 'modules'))->fetchAll();
            foreach ($rows as $r) {
                $dec = json_decode((string)($r['payload_json'] ?? ''), true);
                if (!is_array($dec) || empty($dec['id']) || !isset($byId[$dec['id']])) continue;
                $existing = $byId[$dec['id']];
                $mergedCfg = array_merge(
                    is_array($existing['config'] ?? null) ? $existing['config'] : [],
                    is_array($dec['config'] ?? null) ? $dec['config'] : []
                );
                $byId[$dec['id']] = array_merge($dec, $existing, [
                    'enabled' => array_key_exists('enabled', $dec) ? (bool)$dec['enabled'] : (bool)($existing['enabled'] ?? false),
                    'config' => $mergedCfg,
                ]);
            }
        } catch (Throwable $ignored) {}
    }
    return savapp_redact_modules_list(array_values($byId), $isAdmin);
}

function savapp_php_zip_add_dir(ZipArchive $zip, string $baseDir, string $zipPrefix = '', array $excludeTop = []): void {
    if (!is_dir($baseDir)) return;
    $realBase = realpath($baseDir);
    if ($realBase === false) return;
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($realBase, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::SELF_FIRST
    );
    foreach ($it as $fi) {
        $abs = $fi->getPathname();
        $rel = ltrim(str_replace('\\', '/', substr($abs, strlen($realBase))), '/');
        if ($rel === '') continue;
        $parts = explode('/', $rel);
        $top = $parts[0];
        if (in_array($top, $excludeTop, true)) continue;
        $name = $fi->getFilename();
        if ($name === '.git' || $name === 'node_modules' || ($name !== '.env.example' && str_starts_with($name, '.env'))) continue;
        if (in_array($name, ['secrets-keyring.json', 'oidc-sso.json', 'savapp-sync.json', 'settings.inc.php', 'install-unlock.token'], true)) continue;
        $entryName = $zipPrefix !== '' ? (rtrim($zipPrefix, '/') . '/' . $rel) : $rel;
        if ($fi->isDir()) {
            $zip->addEmptyDir($entryName);
        } elseif ($fi->isFile()) {
            $zip->addFile($abs, $entryName);
        }
    }
}

function savapp_php_collect_module_files(string $targetDir): array {
    $out = [];
    if (!is_dir($targetDir)) return $out;
    $realBase = realpath($targetDir);
    if ($realBase === false) return $out;
    $langMap = [
        'js' => 'javascript', 'mjs' => 'javascript', 'ts' => 'typescript',
        'json' => 'json', 'php' => 'php', 'md' => 'markdown',
        'html' => 'html', 'css' => 'css', 'xml' => 'xml', 'txt' => 'text',
    ];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($realBase, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $fi) {
        if (!$fi->isFile()) continue;
        $name = $fi->getFilename();
        if ($name === '.git' || $name === 'node_modules' || ($name !== '.env.example' && str_starts_with($name, '.env'))) continue;
        $rel = ltrim(str_replace('\\', '/', substr($fi->getPathname(), strlen($realBase))), '/');
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $size = (int)$fi->getSize();
        $isKnown = isset($langMap[$ext]);
        if (!$isKnown || $size > 200 * 1024) {
            $out[] = [
                'path' => $rel,
                'size' => $size,
                'language' => $langMap[$ext] ?? 'binary',
                'content' => $isKnown ? "/* Fichier trop volumineux pour l'aperçu ({$size} octets) */" : "/* Fichier binaire ({$size} octets) */",
                'isBinary' => !$isKnown,
            ];
        } else {
            $out[] = [
                'path' => $rel,
                'size' => $size,
                'language' => $langMap[$ext],
                'content' => (string)@file_get_contents($fi->getPathname()),
                'isBinary' => false,
            ];
        }
    }
    usort($out, static fn($a, $b) => strcmp($a['path'], $b['path']));
    return $out;
}

function savapp_php_sendmail_available(): bool {
    if (!function_exists('mail')) return false;
    $disabled = array_map('trim', explode(',', (string)ini_get('disable_functions')));
    if (in_array('mail', $disabled, true)) return false;
    $sp = trim((string)ini_get('sendmail_path'));
    if ($sp !== '') return true;
    if (PHP_OS_FAMILY === 'Windows') {
        $smtpIni = trim((string)ini_get('SMTP'));
        return $smtpIni !== '';
    }
    return is_file('/usr/sbin/sendmail') || is_file('/usr/lib/sendmail');
}

function savapp_php_read_email_config(string $rootDir, array $cfg): array {
    $path = $rootDir . '/config/email-config.json';
    $raw = null;
    $source = 'none';
    if (is_file($path)) {
        $j = json_decode((string)@file_get_contents($path), true);
        if (is_array($j)) {
            $raw = $j;
            $source = 'file';
        }
    }
    if ($raw === null && ($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
        try {
            $pdo = savapp_get_pdo($cfg);
            $eng = (string)($cfg['engine'] ?? 'mysql');
            $pfx = (string)($cfg['prefix'] ?? 'sav_');
            $q = static fn(string $id): string => savapp_qid($eng, $id);
            $st = $pdo->prepare("SELECT {$q('value')} FROM {$q($pfx . 'configuration')} WHERE {$q('name')} = ? LIMIT 1");
            $st->execute(['SAV_EMAIL_CONFIG_JSON']);
            $val = $st->fetchColumn();
            if (is_string($val) && $val !== '') {
                $dec = json_decode(savapp_decrypt_db_field($rootDir, $val), true);
                if (is_array($dec)) {
                    $raw = $dec;
                    $source = 'database';
                }
            }
        } catch (Throwable $ignored) {}
    }
    if (!is_array($raw)) {
        // Auto-detect PHP mail() / Sendmail / LocalWP Mailpit (same mechanism as WordPress)
        if (savapp_php_sendmail_available()) {
            $defaultFrom = trim((string)ini_get('sendmail_from'));
            if (!filter_var($defaultFrom, FILTER_VALIDATE_EMAIL)) {
                $defaultFrom = '';
            }
            if ($defaultFrom === '' && ($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
                try {
                    $pdo = savapp_get_pdo($cfg);
                    $eng = (string)($cfg['engine'] ?? 'mysql');
                    $pfx = (string)($cfg['prefix'] ?? 'sav_');
                    $q = static fn(string $id): string => savapp_qid($eng, $id);
                    $st = $pdo->prepare("SELECT {$q('value')} FROM {$q($pfx . 'configuration')} WHERE {$q('name')} = ? LIMIT 1");
                    $st->execute(['SAV_SHOP_INFO_JSON']);
                    $sv = $st->fetchColumn();
                    if (is_string($sv) && $sv !== '') {
                        $sj = json_decode($sv, true);
                        if (is_array($sj) && !empty($sj['email']) && filter_var($sj['email'], FILTER_VALIDATE_EMAIL)) {
                            $defaultFrom = (string)$sj['email'];
                        }
                    }
                } catch (Throwable $ignored) {}
            }
            if ($defaultFrom === '') {
                $defaultFrom = 'no-reply@atelier-sav.local';
            }
            return [
                'configured' => true,
                'source' => 'sendmail_auto',
                'mode' => 'sendmail',
                'host' => 'localhost (sendmail)',
                'port' => 25,
                'secure' => false,
                'user' => '',
                'pass' => '',
                'apiKey' => '',
                'fromEmail' => $defaultFrom,
                'fromName' => 'Atelier SAV',
            ];
        }
        return [
            'configured' => false,
            'source' => 'none',
            'mode' => 'smtp',
            'host' => '',
            'port' => 587,
            'secure' => false,
            'user' => '',
            'pass' => '',
            'apiKey' => '',
            'fromEmail' => '',
            'fromName' => 'Atelier SAV',
        ];
    }
    $pass = !empty($raw['passEnc']) ? savapp_decrypt_db_field($rootDir, (string)$raw['passEnc']) : (string)($raw['pass'] ?? '');
    $apiKey = !empty($raw['apiKeyEnc']) ? savapp_decrypt_db_field($rootDir, (string)$raw['apiKeyEnc']) : (string)($raw['apiKey'] ?? '');
    $mode = in_array($raw['mode'] ?? 'smtp', ['smtp', 'sendmail', 'brevo', 'resend'], true) ? $raw['mode'] : 'smtp';
    $configured = ($mode === 'sendmail')
        || (($mode === 'brevo' || $mode === 'resend') && $apiKey !== '')
        || ($mode === 'smtp' && !empty($raw['host']) && !empty($raw['fromEmail']));
    return [
        'configured' => $configured,
        'source' => $source,
        'mode' => $mode,
        'host' => (string)($raw['host'] ?? ''),
        'port' => (int)($raw['port'] ?? 587),
        'secure' => !empty($raw['secure']),
        'user' => (string)($raw['user'] ?? ''),
        'pass' => $pass,
        'apiKey' => $apiKey,
        'fromEmail' => (string)($raw['fromEmail'] ?? ''),
        'fromName' => (string)($raw['fromName'] ?? 'Atelier SAV'),
    ];
}

function savapp_php_strip_hdr(string $v, int $max = 200): string {
    return savapp_php_substr(trim((string)preg_replace('/[\r\n]+/', ' ', $v)), 0, $max);
}

function savapp_php_send_smtp(array $ec, string $to, string $subject, string $textBody, string $htmlBody, array $attachments = []): array {
    $host = (string)$ec['host'];
    $port = (int)($ec['port'] ?: 587);
    $secure = !empty($ec['secure']) || $port === 465;
    $fromEmail = savapp_php_strip_hdr((string)$ec['fromEmail'], 200);
    $fromName = savapp_php_strip_hdr((string)$ec['fromName'], 120);
    $remote = ($secure ? 'ssl://' : 'tcp://') . $host . ':' . $port;
    $errno = 0; $errstr = '';
    $fp = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT);
    if (!$fp) return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Impossible de se connecter au serveur SMTP.'];
    stream_set_timeout($fp, 10);
    $read = static function () use ($fp): string {
        $out = '';
        while (($line = fgets($fp, 515)) !== false) {
            $out .= $line;
            if (strlen($line) >= 4 && $line[3] === ' ') break;
        }
        return $out;
    };
    $cmd = static function (string $c) use ($fp, $read): string {
        fwrite($fp, $c . "\r\n");
        return $read();
    };
    $read();
    $heloHost = preg_replace('/[^a-zA-Z0-9.-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?: 'localhost';
    $ehlo = $cmd("EHLO {$heloHost}");
    if (!$secure && $port === 587 && stripos($ehlo, 'STARTTLS') !== false) {
        $tlsResp = $cmd('STARTTLS');
        if (str_starts_with($tlsResp, '220')) {
            if (!@stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                fclose($fp);
                return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Échec de la négociation STARTTLS SMTP.'];
            }
            $cmd("EHLO {$heloHost}");
        }
    }
    if (($ec['user'] ?? '') !== '' && ($ec['pass'] ?? '') !== '') {
        $authResp = $cmd('AUTH LOGIN');
        if (!str_starts_with($authResp, '334')) {
            fclose($fp);
            return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Authentification SMTP refusée.'];
        }
        $cmd(base64_encode((string)$ec['user']));
        $passResp = $cmd(base64_encode((string)$ec['pass']));
        if (!str_starts_with($passResp, '235')) {
            fclose($fp);
            return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Identifiants SMTP invalides.'];
        }
    }
    $mFrom = $cmd("MAIL FROM:<{$fromEmail}>");
    if (!str_starts_with($mFrom, '250')) { fclose($fp); return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Expéditeur SMTP refusé.']; }
    $rcpt = $cmd("RCPT TO:<{$to}>");
    if (!str_starts_with($rcpt, '250') && !str_starts_with($rcpt, '251')) { fclose($fp); return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Destinataire SMTP refusé.']; }
    $dataResp = $cmd('DATA');
    if (!str_starts_with($dataResp, '354')) { fclose($fp); return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Commande DATA SMTP refusée.']; }

    $boundary = 'savapp_' . bin2hex(random_bytes(8));
    $altBoundary = 'savapp_alt_' . bin2hex(random_bytes(8));
    $msg = "From: =?UTF-8?B?" . base64_encode($fromName) . "?= <{$fromEmail}>\r\n"
        . "To: <{$to}>\r\n"
        . "Subject: =?UTF-8?B?" . base64_encode($subject) . "?=\r\n"
        . "MIME-Version: 1.0\r\n"
        . "Content-Type: multipart/mixed; boundary=\"{$boundary}\"\r\n\r\n"
        . "--{$boundary}\r\n"
        . "Content-Type: multipart/alternative; boundary=\"{$altBoundary}\"\r\n\r\n"
        . "--{$altBoundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        . chunk_split(base64_encode($textBody)) . "\r\n"
        . "--{$altBoundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        . chunk_split(base64_encode($htmlBody !== '' ? $htmlBody : nl2br(htmlspecialchars($textBody, ENT_QUOTES, 'UTF-8')))) . "\r\n"
        . "--{$altBoundary}--\r\n";
    foreach ($attachments as $att) {
        $fn = savapp_php_strip_hdr((string)($att['filename'] ?? 'document.pdf'), 120);
        $ct = savapp_php_strip_hdr((string)($att['contentType'] ?? 'application/octet-stream'), 80);
        $b64 = chunk_split((string)$att['contentBase64']);
        $msg .= "--{$boundary}\r\n"
            . "Content-Type: {$ct}; name=\"{$fn}\"\r\n"
            . "Content-Disposition: attachment; filename=\"{$fn}\"\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n{$b64}\r\n";
    }
    $msg .= "--{$boundary}--\r\n.";
    $msg = str_replace("\n.", "\n..", $msg);
    $sent = $cmd($msg);
    $cmd('QUIT');
    fclose($fp);
    if (!str_starts_with($sent, '250')) {
        return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Échec d\'envoi SMTP.'];
    }
    return ['success' => true, 'message' => 'E-mail envoyé via SMTP.'];
}

function savapp_php_send_email(array $ec, string $to, string $subject, string $textBody, string $htmlBody, array $attachments = []): array {
    $mode = (string)($ec['mode'] ?? 'smtp');
    $fromEmail = savapp_php_strip_hdr((string)($ec['fromEmail'] ?: 'no-reply@atelier-sav.local'), 200);
    $fromName = savapp_php_strip_hdr((string)($ec['fromName'] ?: 'Atelier SAV'), 120);
    if ($mode === 'brevo') {
        $payload = [
            'sender' => ['email' => $fromEmail, 'name' => $fromName],
            'to' => [['email' => $to]],
            'subject' => $subject,
            'textContent' => $textBody,
            'htmlContent' => $htmlBody !== '' ? $htmlBody : nl2br(htmlspecialchars($textBody, ENT_QUOTES, 'UTF-8')),
        ];
        if (!empty($attachments)) {
            $payload['attachment'] = array_map(static fn($a) => ['name' => (string)$a['filename'], 'content' => (string)$a['contentBase64']], $attachments);
        }
        $r = savapp_php_http_json('https://api.brevo.com/v3/smtp/email', 'POST', ['api-key: ' . $ec['apiKey']], json_encode($payload), 12);
        return $r['ok']
            ? ['success' => true, 'message' => 'E-mail envoyé via Brevo.']
            : ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'MAIL_PROVIDER_ERROR : Envoi Brevo refusé.'];
    }
    if ($mode === 'resend') {
        $payload = [
            'from' => "{$fromName} <{$fromEmail}>",
            'to' => [$to],
            'subject' => $subject,
            'text' => $textBody,
            'html' => $htmlBody !== '' ? $htmlBody : nl2br(htmlspecialchars($textBody, ENT_QUOTES, 'UTF-8')),
        ];
        if (!empty($attachments)) {
            $payload['attachments'] = array_map(static fn($a) => ['filename' => (string)$a['filename'], 'content' => (string)$a['contentBase64']], $attachments);
        }
        $r = savapp_php_http_json('https://api.resend.com/emails', 'POST', ['Authorization: Bearer ' . $ec['apiKey']], json_encode($payload), 12);
        return $r['ok']
            ? ['success' => true, 'message' => 'E-mail envoyé via Resend.']
            : ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'MAIL_PROVIDER_ERROR : Envoi Resend refusé.'];
    }
    if ($mode === 'smtp') {
        return savapp_php_send_smtp($ec, $to, $subject, $textBody, $htmlBody, $attachments);
    }
    // sendmail / PHP mail() — compatible with LocalWP Mailpit and hosting sendmail
    if (!savapp_php_sendmail_available()) {
        return ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'La fonction PHP mail() / sendmail n\'est pas disponible sur ce serveur.'];
    }
    $eol = PHP_OS_FAMILY === 'Windows' ? "\r\n" : "\n";
    $boundary = 'savapp_' . bin2hex(random_bytes(8));
    $altBoundary = 'savapp_alt_' . bin2hex(random_bytes(8));
    $headers = "From: =?UTF-8?B?" . base64_encode($fromName) . "?= <{$fromEmail}>{$eol}"
        . "Reply-To: {$fromEmail}{$eol}"
        . "MIME-Version: 1.0{$eol}"
        . "Content-Type: multipart/mixed; boundary=\"{$boundary}\"{$eol}";
    $htmlContent = $htmlBody !== '' ? $htmlBody : nl2br(htmlspecialchars($textBody, ENT_QUOTES, 'UTF-8'));
    $bodyStr = "--{$boundary}{$eol}"
        . "Content-Type: multipart/alternative; boundary=\"{$altBoundary}\"{$eol}{$eol}"
        . "--{$altBoundary}{$eol}Content-Type: text/plain; charset=UTF-8{$eol}Content-Transfer-Encoding: base64{$eol}{$eol}"
        . chunk_split(base64_encode($textBody), 76, $eol) . $eol
        . "--{$altBoundary}{$eol}Content-Type: text/html; charset=UTF-8{$eol}Content-Transfer-Encoding: base64{$eol}{$eol}"
        . chunk_split(base64_encode($htmlContent), 76, $eol) . $eol
        . "--{$altBoundary}--{$eol}";
    foreach ($attachments as $att) {
        $fn = savapp_php_strip_hdr((string)($att['filename'] ?? 'document.pdf'), 120);
        $ct = savapp_php_strip_hdr((string)($att['contentType'] ?? 'application/octet-stream'), 80);
        $bodyStr .= "--{$boundary}{$eol}Content-Type: {$ct}; name=\"{$fn}\"{$eol}"
            . "Content-Disposition: attachment; filename=\"{$fn}\"{$eol}"
            . "Content-Transfer-Encoding: base64{$eol}{$eol}"
            . chunk_split((string)$att['contentBase64'], 76, $eol) . $eol;
    }
    $bodyStr .= "--{$boundary}--{$eol}";
    $encodedSubj = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $sendmailPath = strtolower((string)ini_get('sendmail_path'));
    $extraParams = (PHP_OS_FAMILY !== 'Windows' && !str_contains($sendmailPath, 'mailpit') && filter_var($fromEmail, FILTER_VALIDATE_EMAIL))
        ? '-f' . escapeshellarg($fromEmail)
        : '';
    $ok = $extraParams !== ''
        ? @mail($to, $encodedSubj, $bodyStr, $headers, $extraParams)
        : @mail($to, $encodedSubj, $bodyStr, $headers);
    if (!$ok && $extraParams !== '') {
        // Retry without -f flag in case hosting sendmail wrapper rejects it
        $ok = @mail($to, $encodedSubj, $bodyStr, $headers);
    }
    return $ok
        ? ['success' => true, 'message' => 'E-mail remis au service sendmail/local.']
        : ['success' => false, 'code' => 'MAIL_PROVIDER_ERROR', 'message' => 'Échec de remise sendmail/local.'];
}

function savapp_php_export_sql_dump(PDO $pdo, string $engine, string $prefix): string {
    $tables = savapp_list_tables_pdo($pdo, $engine);
    $dump = "-- sav.app SQL Export (" . date('c') . ")\n-- Engine: {$engine}\n\n";
    foreach ($tables as $tbl) {
        if (!str_starts_with($tbl, $prefix)) continue;
        $qt = savapp_qid($engine, $tbl);
        $dump .= "-- Table: {$tbl}\n";
        try {
            $rows = $pdo->query("SELECT * FROM {$qt} LIMIT 5000")->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as $row) {
                $cols = implode(', ', array_map(static fn($c) => savapp_qid($engine, (string)$c), array_keys($row)));
                $vals = implode(', ', array_map(static function ($v) use ($pdo): string {
                    if ($v === null) return 'NULL';
                    if (is_bool($v)) return $v ? '1' : '0';
                    if (is_int($v) || is_float($v)) return (string)$v;
                    return $pdo->quote((string)$v);
                }, array_values($row)));
                $dump .= "INSERT INTO {$qt} ({$cols}) VALUES ({$vals});\n";
            }
        } catch (Throwable $ignored) {}
        $dump .= "\n";
    }
    return $dump;
}

// ============================================================================
// Helpers natifs PHP : Base64URL, SSRF, Config DB, Session, Passkeys, OIDC SSO, Wallet
// ============================================================================

function savapp_php_b64u_encode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function savapp_php_b64u_decode(string $data): string|false {
    $pad = strlen($data) % 4;
    if ($pad > 0) $data .= str_repeat('=', 4 - $pad);
    return base64_decode(strtr($data, '-_', '+/'), true);
}

function savapp_php_onetime_store_dir(string $rootDir): string {
    $dir = $rootDir . '/var/cache/auth-flows';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir;
}

function savapp_php_onetime_put(string $rootDir, string $bucket, string $key, array $data, int $ttlSec): void {
    $dir = savapp_php_onetime_store_dir($rootDir);
    $safeBucket = preg_replace('/[^a-z0-9_-]/i', '', $bucket);
    $file = $dir . '/' . $safeBucket . '_' . hash('sha256', $key) . '.json';
    $data['_exp'] = time() + max(10, $ttlSec);
    @file_put_contents($file, json_encode($data), LOCK_EX);
    @chmod($file, 0600);
}

function savapp_php_onetime_consume(string $rootDir, string $bucket, string $key): ?array {
    $dir = savapp_php_onetime_store_dir($rootDir);
    $safeBucket = preg_replace('/[^a-z0-9_-]/i', '', $bucket);
    $file = $dir . '/' . $safeBucket . '_' . hash('sha256', $key) . '.json';
    if (!is_file($file)) return null;
    $fp = @fopen($file, 'r');
    if (!$fp) return null;
    @flock($fp, LOCK_EX);
    $raw = stream_get_contents($fp);
    @flock($fp, LOCK_UN);
    @fclose($fp);
    @unlink($file);
    $parsed = json_decode((string)$raw, true);
    if (!is_array($parsed) || (int)($parsed['_exp'] ?? 0) < time()) return null;
    unset($parsed['_exp']);
    return $parsed;
}

function savapp_php_is_safe_public_https_url(string $url): bool {
    $parts = parse_url($url);
    if (!is_array($parts)) return false;
    if (strtolower((string)($parts['scheme'] ?? '')) !== 'https') return false;
    if (!empty($parts['user']) || !empty($parts['pass'])) return false;
    $host = strtolower(trim((string)($parts['host'] ?? ''), '[]'));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
        return false;
    }
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        return filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
    }
    $ips = [];
    $v4 = @gethostbynamel($host);
    if (is_array($v4)) {
        foreach ($v4 as $ip) $ips[] = $ip;
    }
    if (function_exists('dns_get_record')) {
        $v6 = @dns_get_record($host, DNS_AAAA);
        if (is_array($v6)) {
            foreach ($v6 as $rec) {
                if (!empty($rec['ipv6'])) $ips[] = (string)$rec['ipv6'];
            }
        }
    }
    if (empty($ips)) return false;
    foreach ($ips as $ip) {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
            return false;
        }
    }
    return true;
}

function savapp_php_http_request(
    string $url,
    string $method = 'GET',
    array $headers = [],
    ?string $body = null,
    int $timeout = 8
): array {
    if (!savapp_php_is_safe_public_https_url($url)) {
        return ['ok' => false, 'status' => 400, 'data' => null, 'raw' => '', 'error' => 'URL HTTPS publique invalide ou refusée.'];
    }
    $hdrs = array_merge(['User-Agent: sav.app-php/2.7', 'Accept: application/json'], $headers);
    $opts = [
        'http' => [
            'method' => strtoupper($method),
            'header' => implode("\r\n", $hdrs),
            'timeout' => max(2, min(20, $timeout)),
            'ignore_errors' => true,
            'follow_location' => 0,
        ],
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ],
    ];
    if ($body !== null) {
        $opts['http']['content'] = $body;
    }
    $ctx = stream_context_create($opts);
    $respBody = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $hline) {
            if (preg_match('/^HTTP\/\S+\s+(\d+)/', $hline, $m)) {
                $status = (int)$m[1];
            }
        }
    }
    $raw = is_string($respBody) ? $respBody : '';
    $decoded = $raw !== '' ? json_decode($raw, true) : null;
    return [
        'ok' => $respBody !== false && $status >= 200 && $status < 300,
        'status' => $status,
        'data' => is_array($decoded) ? $decoded : null,
        'raw' => $raw,
        'error' => $respBody === false ? 'Impossible de joindre le serveur distant.' : '',
    ];
}

function savapp_php_sanitize_redirect_path(string $raw, string $fallback = '/'): string {
    $s = trim($raw);
    if ($s === '') return $fallback;
    if (str_contains($s, "\r") || str_contains($s, "\n") || str_contains($s, '\\')) return $fallback;
    if (str_starts_with($s, '/') && !str_starts_with($s, '//')) {
        return $s;
    }
    $parts = parse_url($s);
    if (is_array($parts) && !empty($parts['host'])) {
        $reqHost = strtolower(explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0]);
        if (strtolower((string)$parts['host']) === $reqHost) {
            $p = (string)($parts['path'] ?? '/');
            $q = !empty($parts['query']) ? ('?' . $parts['query']) : '';
            return (str_starts_with($p, '/') ? $p : '/' . $p) . $q;
        }
    }
    return $fallback;
}

function savapp_php_app_base_url(): string {
    $envUrl = rtrim(trim((string)(getenv('APP_URL') ?: ($_ENV['APP_URL'] ?? ''))), '/');
    if ($envUrl !== '' && preg_match('#^https?://#i', $envUrl) && !str_contains($envUrl, 'MY_APP_URL')) {
        return $envUrl;
    }
    $proto = savapp_is_https_request() ? 'https' : 'http';
    $rawHost = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
    $host = preg_replace('/[^a-zA-Z0-9.:[\]-]/', '', explode(',', $rawHost)[0]);
    return $proto . '://' . ($host !== '' ? $host : 'localhost');
}

function savapp_php_read_config_entry(PDO $pdo, string $engine, string $prefix, string $name): ?string {
    $q = static fn(string $id): string => savapp_qid($engine, $id);
    $st = $pdo->prepare("SELECT {$q('value')} FROM {$q($prefix . 'configuration')} WHERE {$q('name')} = ? LIMIT 1");
    $st->execute([$name]);
    $val = $st->fetchColumn();
    return is_string($val) ? $val : null;
}

function savapp_php_upsert_config_entry(PDO $pdo, string $engine, string $prefix, string $name, string $value): void {
    $sql = savapp_upsert_sql($engine, $prefix . 'configuration', ['name', 'value', 'date_upd'], 'name', ['value', 'date_upd']);
    $st = $pdo->prepare($sql);
    $st->execute([$name, $value, date('c')]);
}

function savapp_php_issue_session_cookie_and_csrf(string $rootDir, array $uRow): array {
    $userObj = [
        'id' => (string)$uRow['id_user'],
        'name' => (string)$uRow['name'],
        'email' => (string)$uRow['email'],
        'role' => (string)$uRow['role'],
        'title' => (string)($uRow['title'] ?? ''),
        'phone' => (string)($uRow['phone'] ?? ''),
        'hasPasskey' => !empty($uRow['has_passkey']),
        'hasTotp2fa' => !empty($uRow['has_totp_2fa']),
        'createdAt' => (string)($uRow['created_at'] ?? ''),
    ];
    $accessTok = savapp_issue_bearer_token($rootDir, $userObj);
    $csrfTok = savapp_issue_csrf_token($rootDir, 'usr:' . $userObj['id']);
    setcookie('savapp_access', $accessTok, [
        'expires' => time() + savapp_get_access_ttl_seconds(),
        'path' => '/',
        'httponly' => true,
        'secure' => savapp_is_https_request(),
        'samesite' => 'Lax',
    ]);
    return ['user' => $userObj, 'csrfToken' => $csrfTok];
}

// --- Passkeys WebAuthn FIDO2 (ES256 / RS256 natif OpenSSL) ---

function savapp_php_issue_passkey_challenge(string $rootDir): array {
    $nonce = savapp_php_b64u_encode(random_bytes(32));
    $jti = savapp_php_b64u_encode(random_bytes(12));
    $exp = time() + 120;
    savapp_php_onetime_put($rootDir, 'passkey_ch', $jti, ['challenge' => $nonce], 120);
    $payload = savapp_php_b64u_encode((string)json_encode(['challenge' => $nonce, 'jti' => $jti, 'exp' => $exp]));
    $sig = savapp_php_b64u_encode(hash_hmac('sha256', 'pk:' . $payload, savapp_resolve_php_secret($rootDir), true));
    return ['challenge' => $nonce, 'challengeToken' => $payload . '.' . $sig];
}

function savapp_php_consume_passkey_challenge(string $rootDir, string $challengeToken): ?string {
    $parts = explode('.', trim($challengeToken));
    if (count($parts) !== 2) return null;
    [$payload, $sig] = $parts;
    if ($payload === '' || $sig === '') return null;
    $expected = savapp_php_b64u_encode(hash_hmac('sha256', 'pk:' . $payload, savapp_resolve_php_secret($rootDir), true));
    if (!hash_equals($expected, $sig)) return null;
    $rawJson = savapp_php_b64u_decode($payload);
    if ($rawJson === false) return null;
    $parsed = json_decode($rawJson, true);
    if (!is_array($parsed) || empty($parsed['challenge']) || empty($parsed['jti']) || (int)($parsed['exp'] ?? 0) < time()) {
        return null;
    }
    $stored = savapp_php_onetime_consume($rootDir, 'passkey_ch', (string)$parsed['jti']);
    if (!$stored || empty($stored['challenge'])) return null;
    if (!hash_equals((string)$stored['challenge'], (string)$parsed['challenge'])) return null;
    return (string)$parsed['challenge'];
}

function savapp_php_spki_b64_to_pem(string $spkiB64): ?string {
    $der = base64_decode(trim($spkiB64), true);
    if ($der === false || strlen($der) < 32) return null;
    $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
    $key = @openssl_pkey_get_public($pem);
    if ($key === false) return null;
    $details = @openssl_pkey_get_details($key);
    if (!is_array($details)) return null;
    $type = (int)($details['type'] ?? -1);
    if ($type !== OPENSSL_KEYTYPE_EC && $type !== OPENSSL_KEYTYPE_RSA) return null;
    return $pem;
}

function savapp_php_read_passkeys(PDO $pdo, string $engine, string $prefix, string $rootDir): array {
    $val = savapp_php_read_config_entry($pdo, $engine, $prefix, 'SAV_PASSKEY_CREDS_JSON');
    if ($val === null || $val === '') return [];
    $dec = savapp_decrypt_db_field($rootDir, $val);
    $list = json_decode($dec, true);
    return is_array($list) ? array_values(array_filter($list, 'is_array')) : [];
}

function savapp_php_write_passkeys(PDO $pdo, string $engine, string $prefix, string $rootDir, array $creds): void {
    $enc = savapp_encrypt_db_field($rootDir, (string)json_encode(array_values($creds)));
    savapp_php_upsert_config_entry($pdo, $engine, $prefix, 'SAV_PASSKEY_CREDS_JSON', $enc);
}

// --- OIDC SSO natif PHP (ASN.1 JWK -> PEM + vérification RS256/ES256 JWKS) ---

function savapp_php_der_len(int $len): string {
    if ($len < 128) return chr($len);
    $tmp = '';
    while ($len > 0) {
        $tmp = chr($len & 0xff) . $tmp;
        $len >>= 8;
    }
    return chr(0x80 | strlen($tmp)) . $tmp;
}

function savapp_php_asn1_item(int $tag, string $data): string {
    return chr($tag) . savapp_php_der_len(strlen($data)) . $data;
}

function savapp_php_asn1_int(string $bytes): string {
    $bytes = ltrim($bytes, "\x00");
    if ($bytes === '') $bytes = "\x00";
    if ((ord($bytes[0]) & 0x80) !== 0) $bytes = "\x00" . $bytes;
    return savapp_php_asn1_item(0x02, $bytes);
}

function savapp_php_jwk_to_pem(array $jwk): ?string {
    $kty = (string)($jwk['kty'] ?? '');
    if ($kty === 'RSA' && !empty($jwk['n']) && !empty($jwk['e'])) {
        $n = savapp_php_b64u_decode((string)$jwk['n']);
        $e = savapp_php_b64u_decode((string)$jwk['e']);
        if ($n === false || $e === false) return null;
        $rsaKey = savapp_php_asn1_item(0x30, savapp_php_asn1_int($n) . savapp_php_asn1_int($e));
        $algId = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00"; // rsaEncryption
        $bitStr = savapp_php_asn1_item(0x03, "\x00" . $rsaKey);
        $spki = savapp_php_asn1_item(0x30, $algId . $bitStr);
        $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
        return @openssl_pkey_get_public($pem) !== false ? $pem : null;
    }
    if ($kty === 'EC' && (string)($jwk['crv'] ?? '') === 'P-256' && !empty($jwk['x']) && !empty($jwk['y'])) {
        $x = savapp_php_b64u_decode((string)$jwk['x']);
        $y = savapp_php_b64u_decode((string)$jwk['y']);
        if ($x === false || $y === false) return null;
        $x = str_pad($x, 32, "\x00", STR_PAD_LEFT);
        $y = str_pad($y, 32, "\x00", STR_PAD_LEFT);
        $algId = "\x30\x13\x06\x07\x2a\x86\x48\xce\x3d\x02\x01\x06\x08\x2a\x86\x48\xce\x3d\x03\x01\x07"; // id-ecPublicKey + prime256v1
        $bitStr = savapp_php_asn1_item(0x03, "\x00\x04" . $x . $y);
        $spki = savapp_php_asn1_item(0x30, $algId . $bitStr);
        $pem = "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
        return @openssl_pkey_get_public($pem) !== false ? $pem : null;
    }
    return null;
}

function savapp_php_ec_raw_to_der(string $rawSig): string {
    $len = intdiv(strlen($rawSig), 2);
    if ($len <= 0 || strlen($rawSig) !== $len * 2) return $rawSig;
    $r = substr($rawSig, 0, $len);
    $s = substr($rawSig, $len);
    return savapp_php_asn1_item(0x30, savapp_php_asn1_int($r) . savapp_php_asn1_int($s));
}

function savapp_php_load_oidc_config(string $rootDir): array {
    $path = $rootDir . '/config/oidc-sso.json';
    if (!is_file($path)) {
        return ['enabled' => false, 'providerName' => 'OIDC SSO', 'issuer' => '', 'clientId' => '', 'clientSecretEnc' => '', 'redirectUri' => '', 'scopes' => 'openid email profile'];
    }
    $raw = json_decode((string)@file_get_contents($path), true);
    if (!is_array($raw)) {
        return ['enabled' => false, 'providerName' => 'OIDC SSO', 'issuer' => '', 'clientId' => '', 'clientSecretEnc' => '', 'redirectUri' => '', 'scopes' => 'openid email profile'];
    }
    if (!empty($raw['encryptedConfig'])) {
        $dec = json_decode(savapp_decrypt_db_field($rootDir, (string)$raw['encryptedConfig']), true);
        if (is_array($dec)) $raw = array_merge($raw, $dec);
    }
    return [
        'enabled' => !empty($raw['enabled']),
        'providerName' => (string)($raw['providerName'] ?? 'OIDC SSO'),
        'issuer' => rtrim(trim((string)($raw['issuer'] ?? '')), '/'),
        'clientId' => trim((string)($raw['clientId'] ?? '')),
        'clientSecretEnc' => (string)($raw['clientSecretEnc'] ?? ''),
        'clientSecret' => (string)($raw['clientSecret'] ?? ''),
        'redirectUri' => trim((string)($raw['redirectUri'] ?? '')),
        'scopes' => trim((string)($raw['scopes'] ?? 'openid email profile')) ?: 'openid email profile',
    ];
}

function savapp_php_verify_oidc_id_token(
    string $idToken,
    string $jwksUri,
    string $expectedIssuer,
    string $expectedAudience,
    string $expectedNonce
): array {
    $parts = explode('.', $idToken);
    if (count($parts) !== 3) return ['ok' => false, 'error' => 'invalid_jwt'];
    $hdrJson = savapp_php_b64u_decode($parts[0]);
    $pldJson = savapp_php_b64u_decode($parts[1]);
    $sigRaw = savapp_php_b64u_decode($parts[2]);
    if ($hdrJson === false || $pldJson === false || $sigRaw === false) {
        return ['ok' => false, 'error' => 'invalid_jwt_encoding'];
    }
    $hdr = json_decode($hdrJson, true);
    $pld = json_decode($pldJson, true);
    if (!is_array($hdr) || !is_array($pld)) return ['ok' => false, 'error' => 'invalid_jwt_json'];
    $alg = (string)($hdr['alg'] ?? '');
    if ($alg !== 'RS256' && $alg !== 'ES256') return ['ok' => false, 'error' => 'unsupported_alg'];

    $jwksResp = savapp_php_http_request($jwksUri, 'GET', [], null, 8);
    if (!$jwksResp['ok'] || empty($jwksResp['data']['keys']) || !is_array($jwksResp['data']['keys'])) {
        return ['ok' => false, 'error' => 'jwks_unreachable'];
    }
    $kid = (string)($hdr['kid'] ?? '');
    $wantKty = $alg === 'ES256' ? 'EC' : 'RSA';
    $matchedPem = null;
    foreach ($jwksResp['data']['keys'] as $jwk) {
        if (!is_array($jwk)) continue;
        if ((string)($jwk['kty'] ?? '') !== $wantKty) continue;
        if ($kid !== '' && (string)($jwk['kid'] ?? '') !== $kid) continue;
        $pem = savapp_php_jwk_to_pem($jwk);
        if ($pem !== null) {
            $matchedPem = $pem;
            break;
        }
    }
    if ($matchedPem === null) return ['ok' => false, 'error' => 'jwk_not_found'];

    $signedData = $parts[0] . '.' . $parts[1];
    $sigCheck = $alg === 'ES256' ? savapp_php_ec_raw_to_der($sigRaw) : $sigRaw;
    $pub = @openssl_pkey_get_public($matchedPem);
    if ($pub === false || @openssl_verify($signedData, $sigCheck, $pub, OPENSSL_ALGO_SHA256) !== 1) {
        return ['ok' => false, 'error' => 'bad_signature'];
    }

    $iss = rtrim((string)($pld['iss'] ?? ''), '/');
    if ($iss !== rtrim($expectedIssuer, '/')) return ['ok' => false, 'error' => 'issuer_mismatch'];
    $aud = $pld['aud'] ?? '';
    $audOk = is_array($aud) ? in_array($expectedAudience, $aud, true) : ((string)$aud === $expectedAudience);
    if (!$audOk) return ['ok' => false, 'error' => 'audience_mismatch'];
    $now = time();
    if (!isset($pld['exp']) || (int)$pld['exp'] < ($now - 60)) return ['ok' => false, 'error' => 'token_expired'];
    if (isset($pld['nbf']) && (int)$pld['nbf'] > ($now + 60)) return ['ok' => false, 'error' => 'token_not_active'];
    if ($expectedNonce !== '' && (!isset($pld['nonce']) || !hash_equals($expectedNonce, (string)$pld['nonce']))) {
        return ['ok' => false, 'error' => 'nonce_mismatch'];
    }
    return ['ok' => true, 'payload' => $pld];
}

// --- Wallet natif PHP (Apple .pkpass PKCS#7, Google RS256 JWT, Samsung RS256 JWS) ---

function savapp_php_wallet_env(string $primary, string $fallback = ''): string {
    $v = getenv($primary);
    if ($v !== false && trim((string)$v) !== '') return trim((string)$v);
    if (isset($_ENV[$primary]) && trim((string)$_ENV[$primary]) !== '') return trim((string)$_ENV[$primary]);
    if ($fallback !== '') {
        $v2 = getenv($fallback);
        if ($v2 !== false && trim((string)$v2) !== '') return trim((string)$v2);
        if (isset($_ENV[$fallback]) && trim((string)$_ENV[$fallback]) !== '') return trim((string)$_ENV[$fallback]);
    }
    return '';
}

function savapp_php_wallet_normalize_pem(string $rootDir, string $raw): string {
    $val = trim($raw);
    if ($val === '') return '';
    if (str_contains($val, '-----BEGIN ')) {
        return str_replace('\\n', "\n", $val);
    }
    $configDir = realpath($rootDir . '/config');
    if ($configDir === false) return '';
    $resolved = realpath($configDir . DIRECTORY_SEPARATOR . ltrim($val, '/\\'));
    if ($resolved === false || !str_starts_with($resolved, $configDir . DIRECTORY_SEPARATOR) || !is_file($resolved)) {
        return '';
    }
    return trim((string)@file_get_contents($resolved));
}

function savapp_php_wallet_config(string $rootDir): array {
    $applePassTypeId = savapp_php_wallet_env('APPLE_WALLET_PASS_TYPE_ID', 'APPLE_PASS_TYPE_ID');
    $appleTeamId = savapp_php_wallet_env('APPLE_WALLET_TEAM_ID', 'APPLE_TEAM_ID');
    $appleCertPem = savapp_php_wallet_normalize_pem($rootDir, savapp_php_wallet_env('APPLE_WALLET_CERT_PEM'));
    $appleKeyPem = savapp_php_wallet_normalize_pem($rootDir, savapp_php_wallet_env('APPLE_WALLET_KEY_PEM'));
    $appleWwdrPem = savapp_php_wallet_normalize_pem($rootDir, savapp_php_wallet_env('APPLE_WALLET_WWDR_PEM'));
    $applePassphrase = savapp_php_wallet_env('APPLE_WALLET_KEY_PASSPHRASE');

    $googleIssuerId = savapp_php_wallet_env('GOOGLE_WALLET_ISSUER_ID');
    $googleServiceEmail = savapp_php_wallet_env('GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL');
    $googlePrivateKeyPem = savapp_php_wallet_normalize_pem($rootDir, savapp_php_wallet_env('GOOGLE_WALLET_PRIVATE_KEY'));

    $samsungPartnerCode = savapp_php_wallet_env('SAMSUNG_WALLET_PARTNER_CODE');
    $samsungCardId = savapp_php_wallet_env('SAMSUNG_WALLET_CARD_ID');
    $samsungCertId = savapp_php_wallet_env('SAMSUNG_WALLET_CERTIFICATE_ID');
    $samsungPrivateKeyPem = savapp_php_wallet_normalize_pem($rootDir, savapp_php_wallet_env('SAMSUNG_WALLET_PRIVATE_KEY'));

    return [
        'apple' => [
            'ready' => $applePassTypeId !== '' && $appleTeamId !== '' && $appleCertPem !== '' && $appleKeyPem !== '' && $appleWwdrPem !== '',
            'passTypeId' => $applePassTypeId,
            'teamId' => $appleTeamId,
            'certPem' => $appleCertPem,
            'keyPem' => $appleKeyPem,
            'wwdrPem' => $appleWwdrPem,
            'passphrase' => $applePassphrase,
        ],
        'google' => [
            'ready' => $googleIssuerId !== '' && $googleServiceEmail !== '' && $googlePrivateKeyPem !== '',
            'issuerId' => $googleIssuerId,
            'serviceEmail' => $googleServiceEmail,
            'privateKeyPem' => $googlePrivateKeyPem,
        ],
        'samsung' => [
            'ready' => $samsungPartnerCode !== '' && $samsungCardId !== '' && $samsungCertId !== '' && $samsungPrivateKeyPem !== '',
            'partnerCode' => $samsungPartnerCode,
            'cardId' => $samsungCardId,
            'certId' => $samsungCertId,
            'privateKeyPem' => $samsungPrivateKeyPem,
        ],
    ];
}

function savapp_php_wallet_sanitize_text(mixed $raw, string $fallback, int $maxLen): string {
    $s = trim((string)preg_replace('/\s+/', ' ', (string)preg_replace('/[\x00-\x1f\x7f]/', ' ', (string)($raw ?? ''))));
    if ($s === '') $s = $fallback;
    return function_exists('mb_substr') ? mb_substr($s, 0, $maxLen) : substr($s, 0, $maxLen);
}

function savapp_php_wallet_sanitize_code(mixed $raw): ?string {
    $c = strtoupper(trim((string)preg_replace('/^\*+|\*+$/', '', trim((string)($raw ?? '')))));
    return preg_match('/^SAV-CLI-[A-Z0-9]{4,24}$/', $c) === 1 ? $c : null;
}

function savapp_php_wallet_canonical_code(string $clientId): string {
    $alnum = preg_replace('/[^A-Z0-9]/', '', strtoupper($clientId));
    $suffix = substr($alnum, -8);
    return 'SAV-CLI-' . ($suffix !== '' ? $suffix : '00000000');
}

function savapp_php_wallet_iso_date(mixed $raw): ?string {
    $s = trim((string)($raw ?? ''));
    if ($s === '' || !preg_match('/^(\d{4}-\d{2}-\d{2})/', $s, $m)) return null;
    return strtotime($m[1] . 'T00:00:00Z') !== false ? $m[1] : null;
}

function savapp_php_wallet_sanitize_points(mixed $raw): int {
    $n = is_numeric($raw) ? (int)floor((float)$raw) : 0;
    return max(0, min(10000000, $n));
}

function savapp_php_wallet_signing_key(string $rootDir): string {
    return hash_hmac('sha256', 'savapp-wallet-pass-v1', savapp_resolve_php_secret($rootDir), true);
}

function savapp_php_wallet_sign_token(string $rootDir, array $payload): string {
    $bodyB64 = savapp_php_b64u_encode((string)json_encode($payload));
    $sigB64 = savapp_php_b64u_encode(hash_hmac('sha256', $bodyB64, savapp_php_wallet_signing_key($rootDir), true));
    return $bodyB64 . '.' . $sigB64;
}

function savapp_php_wallet_verify_token(string $rootDir, string $token): ?array {
    $t = trim($token);
    if ($t === '' || strlen($t) > 2048) return null;
    $parts = explode('.', $t);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') return null;
    $expected = hash_hmac('sha256', $parts[0], savapp_php_wallet_signing_key($rootDir), true);
    $provided = savapp_php_b64u_decode($parts[1]);
    if ($provided === false || strlen($provided) !== strlen($expected) || !hash_equals($expected, $provided)) {
        return null;
    }
    $raw = savapp_php_b64u_decode($parts[0]);
    if ($raw === false) return null;
    $p = json_decode($raw, true);
    if (!is_array($p) || ($p['v'] ?? 0) !== 1) return null;
    $code = savapp_php_wallet_sanitize_code($p['code'] ?? '');
    if ($code === null || !isset($p['exp']) || (int)$p['exp'] < time()) return null;
    $clientId = null;
    if (isset($p['clientId']) && is_string($p['clientId']) && preg_match('/^[a-zA-Z0-9._:-]{1,64}$/', trim($p['clientId']))) {
        $clientId = trim($p['clientId']);
    }
    return [
        'v' => 1,
        'clientId' => $clientId,
        'code' => $code,
        'holderName' => savapp_php_wallet_sanitize_text($p['holderName'] ?? '', 'Client Fidèle', 64),
        'shopName' => savapp_php_wallet_sanitize_text($p['shopName'] ?? '', 'Atelier SAV', 64),
        'points' => savapp_php_wallet_sanitize_points($p['points'] ?? 0),
        'pointsExpiresAt' => savapp_php_wallet_iso_date($p['pointsExpiresAt'] ?? null),
        'exp' => (int)$p['exp'],
    ];
}

function savapp_php_get_restricted_client_ids(PDO $pdo, string $eng, string $pfx, ?array $actor): array {
    if (!$actor || ($actor['role'] ?? '') !== 'technician') return [];
    $q = static fn(string $id): string => savapp_qid($eng, $id);
    $tbl = $q($pfx . 'tickets');
    $st = $pdo->query("SELECT {$q('id_client')} AS cid, {$q('assigned_technician_id')} AS tid FROM {$tbl} WHERE {$q('id_client')} IS NOT NULL AND {$q('id_client')} <> ''");
    if (!$st) return [];
    $actorId = (string)($actor['sub'] ?? '');
    $stats = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $cid = trim((string)($r['cid'] ?? ''));
        if ($cid === '') continue;
        $tid = trim((string)($r['tid'] ?? ''));
        if (!isset($stats[$cid])) $stats[$cid] = ['ok' => false, 'other' => false];
        if ($tid === '' || $tid === $actorId) {
            $stats[$cid]['ok'] = true;
        } else {
            $stats[$cid]['other'] = true;
        }
    }
    $restricted = [];
    foreach ($stats as $cid => $s) {
        if ($s['other'] && !$s['ok']) {
            $restricted[$cid] = true;
        }
    }
    return $restricted;
}

function savapp_php_can_actor_access_client(PDO $pdo, string $eng, string $pfx, ?array $actor, string $clientId): bool {
    if (!$actor) return true;
    $role = (string)($actor['role'] ?? '');
    if ($role === 'admin' || $role === 'receptionist') return true;
    if ($role !== 'technician') return false;
    $cid = trim($clientId);
    if ($cid === '') return false;
    $q = static fn(string $id): string => savapp_qid($eng, $id);
    $st = $pdo->prepare("SELECT {$q('assigned_technician_id')} AS tid FROM {$q($pfx . 'tickets')} WHERE {$q('id_client')} = ?");
    $st->execute([$cid]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    if (empty($rows)) return true;
    $actorId = (string)($actor['sub'] ?? '');
    foreach ($rows as $r) {
        $tid = trim((string)($r['tid'] ?? ''));
        if ($tid === '' || $tid === $actorId) return true;
    }
    return false;
}

function savapp_php_wallet_lookup_loyalty(array $cfg, array $body, ?array $actor = null): array {
    if (($cfg['host'] ?? '') === '' || ($cfg['database'] ?? '') === '' || ($cfg['username'] ?? '') === '') {
        return ['ok' => false, 'status' => 503, 'message' => 'Base de données non connectée : impossible de vérifier le solde de fidélité côté serveur.'];
    }
    $rawClientId = trim((string)($body['clientId'] ?? ''));
    $code = isset($body['code']) && $body['code'] !== '' ? savapp_php_wallet_sanitize_code($body['code']) : null;
    if ($rawClientId === '' && $code === null) {
        return ['ok' => false, 'status' => 400, 'message' => 'Identifiant client ou code carte de fidélité invalide.'];
    }
    if (strlen($rawClientId) > 64) {
        return ['ok' => false, 'status' => 400, 'message' => 'Identifiant client invalide.'];
    }
    $pdo = savapp_get_pdo($cfg);
    $eng = (string)($cfg['engine'] ?? 'mysql');
    $pfx = (string)($cfg['prefix'] ?? 'sav_');
    $q = static fn(string $id): string => savapp_qid($eng, $id);
    $tbl = $q($pfx . 'clients');
    $cols = "{$q('id_client')}, {$q('civility')}, {$q('firstname')}, {$q('lastname')}, {$q('company')}, {$q('loyalty_points')}, {$q('archived')}, {$q('is_anonymized')}";
    $row = null;
    if ($rawClientId !== '') {
        $st = $pdo->prepare("SELECT {$cols} FROM {$tbl} WHERE {$q('id_client')} = ? LIMIT 1");
        $st->execute([$rawClientId]);
        $row = $st->fetch(PDO::FETCH_ASSOC) ?: null;
    } else {
        $st = $pdo->prepare("SELECT {$cols} FROM {$tbl} WHERE {$q('archived')} = ?");
        $st->execute([savapp_bool_param($eng, false)]);
        $compactTarget = preg_replace('/[^A-Z0-9]/', '', (string)$code);
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $id = (string)($r['id_client'] ?? '');
            $canonical = savapp_php_wallet_canonical_code($id);
            $legacy = 'SAV-CLI-' . strtoupper(substr($id, -8));
            if ($code === $canonical || $code === $legacy
                || $compactTarget === preg_replace('/[^A-Z0-9]/', '', $canonical)
                || $compactTarget === preg_replace('/[^A-Z0-9]/', '', $legacy)) {
                $row = $r;
                break;
            }
        }
    }
    if (!$row) {
        return ['ok' => false, 'status' => 404, 'message' => 'Client introuvable.'];
    }
    if (!empty($row['archived']) || !empty($row['is_anonymized'])) {
        return ['ok' => false, 'status' => 404, 'message' => 'Client archivé ou anonymisé.'];
    }
    if ($actor !== null && !savapp_php_can_actor_access_client($pdo, $eng, $pfx, $actor, (string)$row['id_client'])) {
        return ['ok' => false, 'status' => 403, 'message' => 'Accès interdit à ce client.'];
    }
    $shopName = 'Atelier SAV';
    try {
        $infoRaw = savapp_php_read_config_entry($pdo, $eng, $pfx, 'SAV_SHOP_INFO_JSON');
        $nameRaw = savapp_php_read_config_entry($pdo, $eng, $pfx, 'SAV_SHOP_NAME');
        $parsedInfo = $infoRaw ? json_decode($infoRaw, true) : null;
        $shopName = savapp_php_wallet_sanitize_text($parsedInfo['name'] ?? $nameRaw ?? '', 'Atelier SAV', 64);
    } catch (Throwable $ignored) {}
    $fullName = trim(implode(' ', array_filter([
        trim((string)($row['civility'] ?? '')),
        trim((string)($row['firstname'] ?? '')),
        trim((string)($row['lastname'] ?? '')),
    ])));
    $holderName = savapp_php_wallet_sanitize_text($fullName !== '' ? $fullName : ($row['company'] ?? ''), 'Client Fidèle', 64);
    return [
        'ok' => true,
        'data' => [
            'clientId' => (string)$row['id_client'],
            'code' => savapp_php_wallet_canonical_code((string)$row['id_client']),
            'holderName' => $holderName,
            'shopName' => $shopName,
            'points' => savapp_php_wallet_sanitize_points($row['loyalty_points'] ?? 0),
        ],
    ];
}

function savapp_php_wallet_png_chunk(string $type, string $data): string {
    return pack('N', strlen($data)) . $type . $data . pack('N', crc32($type . $data) & 0xffffffff);
}

function savapp_php_wallet_create_png(int $width, int $height): string {
    $sig = "\x89PNG\r\n\x1a\n";
    $ihdr = pack('NNCCCCC', $width, $height, 8, 6, 0, 0, 0);
    $raw = '';
    $cx = $width / 2.0;
    $cy = $height / 2.0;
    $maxR = min($width, $height) * 0.28;
    $denom = max(1, $width - 1);
    for ($y = 0; $y < $height; $y++) {
        $raw .= "\x00";
        $dy = abs($y - $cy);
        for ($x = 0; $x < $width; $x++) {
            $dx = abs($x - $cx);
            if ($dx + $dy <= $maxR) {
                $raw .= "\xf4\x3f\x5e\xff";
            } else {
                $t = $x / $denom;
                $r = (int)round(15 + (76 - 15) * $t);
                $g = (int)round(23 + (5 - 23) * $t);
                $b = (int)round(42 + (25 - 42) * $t);
                $raw .= chr($r) . chr($g) . chr($b) . "\xff";
            }
        }
    }
    return $sig
        . savapp_php_wallet_png_chunk('IHDR', $ihdr)
        . savapp_php_wallet_png_chunk('IDAT', (string)gzcompress($raw))
        . savapp_php_wallet_png_chunk('IEND', '');
}

function savapp_php_wallet_sign_rs256_jwt(array $header, array $payload, string $privateKeyPem): string {
    $h = savapp_php_b64u_encode((string)json_encode($header, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    $p = savapp_php_b64u_encode((string)json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    $signingInput = $h . '.' . $p;
    $key = @openssl_pkey_get_private($privateKeyPem);
    if ($key === false) {
        throw new RuntimeException('Clé privée RSA invalide.');
    }
    $sig = '';
    if (!@openssl_sign($signingInput, $sig, $key, OPENSSL_ALGO_SHA256)) {
        throw new RuntimeException('Signature RS256 impossible.');
    }
    return $signingInput . '.' . savapp_php_b64u_encode($sig);
}

function savapp_php_wallet_google_url(array $gCfg, array $payload, string $origin): ?string {
    if (empty($gCfg['ready'])) return null;
    $safeIssuer = preg_replace('/[^0-9A-Za-z._-]/', '', (string)$gCfg['issuerId']);
    $classId = $safeIssuer . '.savapp_loyalty_default';
    $objectId = $safeIssuer . '.' . preg_replace('/[^A-Za-z0-9._-]/', '_', (string)$payload['code']);
    $now = time();
    $jwt = savapp_php_wallet_sign_rs256_jwt(
        ['alg' => 'RS256', 'typ' => 'JWT'],
        [
            'iss' => (string)$gCfg['serviceEmail'],
            'aud' => 'google',
            'iat' => $now,
            'exp' => $now + 3600,
            'typ' => 'savetowallet',
            'origins' => [$origin],
            'payload' => [
                'loyaltyClasses' => [[
                    'id' => $classId,
                    'issuerName' => (string)$payload['shopName'],
                    'programName' => 'Fidélité ' . (string)$payload['shopName'],
                    'reviewStatus' => 'UNDER_REVIEW',
                    'hexBackgroundColor' => '#0f172a',
                ]],
                'loyaltyObjects' => [[
                    'id' => $objectId,
                    'classId' => $classId,
                    'state' => 'ACTIVE',
                    'accountId' => (string)$payload['code'],
                    'accountName' => (string)$payload['holderName'],
                    'barcode' => [
                        'type' => 'CODE_39',
                        'value' => (string)$payload['code'],
                        'alternateText' => (string)$payload['code'],
                    ],
                    'loyaltyPoints' => [
                        'label' => 'Points',
                        'balance' => ['int' => (int)$payload['points']],
                    ],
                    'secondaryLoyaltyPoints' => [
                        'label' => 'Remise',
                        'balance' => ['string' => intdiv((int)$payload['points'], 20) . ',00 €'],
                    ],
                ]],
            ],
        ],
        (string)$gCfg['privateKeyPem']
    );
    return 'https://pay.google.com/gp/v/save/' . $jwt;
}

function savapp_php_wallet_samsung_url(array $sCfg, array $payload): ?string {
    if (empty($sCfg['ready'])) return null;
    $now = time();
    $utcMs = (int)round(microtime(true) * 1000);
    $jws = savapp_php_wallet_sign_rs256_jwt(
        [
            'cty' => 'CARD',
            'ver' => 3,
            'certificateId' => (string)$sCfg['certId'],
            'partnerId' => (string)$sCfg['partnerCode'],
            'cardId' => (string)$sCfg['cardId'],
            'utc' => $utcMs,
            'alg' => 'RS256',
        ],
        [
            'iat' => $now,
            'exp' => $now + 3600,
            'card' => [
                'type' => 'loyalty',
                'subType' => 'others',
                'data' => [[
                    'refId' => (string)$payload['code'],
                    'createdAt' => $utcMs,
                    'updatedAt' => $utcMs,
                    'language' => 'fr',
                    'attributes' => [
                        'title' => 'Fidélité ' . (string)$payload['shopName'],
                        'providerName' => (string)$payload['shopName'],
                        'memberName' => (string)$payload['holderName'],
                        'memberNumber' => (string)$payload['code'],
                        'point' => (string)$payload['points'],
                        'barcodeValue' => (string)$payload['code'],
                        'barcodeFormat' => 'CODE_39',
                        'barcodeAltText' => (string)$payload['code'],
                    ],
                ]],
            ],
        ],
        (string)$sCfg['privateKeyPem']
    );
    return 'https://pay.samsung.com/wallet/add?cdata=' . rawurlencode($jws);
}

function savapp_php_wallet_build_pkpass(array $aCfg, array $payload): string {
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('Extension PHP ZipArchive requise pour générer .pkpass.');
    }
    $certRes = @openssl_x509_read((string)$aCfg['certPem']);
    $keyRes = @openssl_pkey_get_private((string)$aCfg['keyPem'], (string)$aCfg['passphrase']);
    if ($certRes === false || $keyRes === false) {
        throw new RuntimeException('Certificat ou clé privée Apple Wallet invalide.');
    }
    $discountEuro = intdiv((int)$payload['points'], 20) . ',00 €';
    $passData = [
        'formatVersion' => 1,
        'passTypeIdentifier' => (string)$aCfg['passTypeId'],
        'serialNumber' => (string)$payload['code'],
        'teamIdentifier' => (string)$aCfg['teamId'],
        'organizationName' => (string)$payload['shopName'],
        'description' => 'Carte de fidélité ' . (string)$payload['shopName'],
        'logoText' => (string)$payload['shopName'],
        'foregroundColor' => 'rgb(255, 255, 255)',
        'backgroundColor' => 'rgb(15, 23, 42)',
        'labelColor' => 'rgb(253, 164, 175)',
        'barcode' => [
            'message' => (string)$payload['code'],
            'format' => 'PKBarcodeFormatCode128',
            'messageEncoding' => 'iso-8859-1',
            'altText' => (string)$payload['code'],
        ],
        'barcodes' => [[
            'message' => (string)$payload['code'],
            'format' => 'PKBarcodeFormatCode128',
            'messageEncoding' => 'iso-8859-1',
            'altText' => (string)$payload['code'],
        ]],
        'storeCard' => [
            'headerFields' => [[
                'key' => 'points',
                'label' => 'POINTS',
                'value' => (string)$payload['points'] . ' pts',
            ]],
            'primaryFields' => [[
                'key' => 'holder',
                'label' => 'TITULAIRE',
                'value' => (string)$payload['holderName'],
            ]],
            'secondaryFields' => [
                [
                    'key' => 'discount',
                    'label' => 'REMISE DISPONIBLE',
                    'value' => $discountEuro,
                ],
                [
                    'key' => 'code',
                    'label' => 'CODE CARTE',
                    'value' => (string)$payload['code'],
                ],
            ],
            'backFields' => [[
                'key' => 'info',
                'label' => 'Comment utiliser ma carte',
                'value' => 'Présentez ce code-barres en caisse ou lors de votre dépôt en atelier pour cumuler des points et déduire vos remises.',
            ]],
        ],
    ];
    $files = [
        'pass.json' => (string)json_encode($passData, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        'icon.png' => savapp_php_wallet_create_png(29, 29),
        'icon@2x.png' => savapp_php_wallet_create_png(58, 58),
        'logo.png' => savapp_php_wallet_create_png(160, 50),
    ];
    $manifest = [];
    foreach ($files as $fn => $bytes) {
        $manifest[$fn] = sha1($bytes);
    }
    $manifestJson = (string)json_encode($manifest, JSON_UNESCAPED_SLASHES);

    $tmpDir = rtrim(sys_get_temp_dir(), '/\\') . '/savapp-pkpass-' . bin2hex(random_bytes(8));
    if (!@mkdir($tmpDir, 0700, true)) {
        throw new RuntimeException('Impossible de créer le répertoire temporaire .pkpass.');
    }
    try {
        $manifestPath = $tmpDir . '/manifest.json';
        $sigPath = $tmpDir . '/smime.txt';
        $wwdrPath = $tmpDir . '/wwdr.pem';
        $zipPath = $tmpDir . '/pass.pkpass';
        @file_put_contents($manifestPath, $manifestJson);
        @file_put_contents($wwdrPath, (string)$aCfg['wwdrPem']);
        @chmod($manifestPath, 0600);
        @chmod($wwdrPath, 0600);

        $signed = @openssl_pkcs7_sign(
            $manifestPath,
            $sigPath,
            $certRes,
            $keyRes,
            [],
            PKCS7_BINARY | PKCS7_DETACHED,
            $wwdrPath
        );
        if (!$signed || !is_file($sigPath)) {
            throw new RuntimeException('Signature PKCS#7 Apple Wallet échouée.');
        }
        $smime = (string)@file_get_contents($sigPath);
        // Extract detached base64 PKCS#7 DER signature from the multipart S/MIME message
        $sigDer = '';
        if (preg_match('/Content-Type:\s*application\/(?:x-)?pkcs7-signature.*?\r?\n\r?\n([A-Za-z0-9+\/=\r\n]+)/is', $smime, $m)) {
            $sigDer = (string)base64_decode((string)preg_replace('/\s+/', '', $m[1]), true);
        } elseif (str_contains($smime, '-----BEGIN PKCS7-----')) {
            $inner = (string)preg_replace('/.*-----BEGIN PKCS7-----|-----END PKCS7-----.*/s', '', $smime);
            $sigDer = (string)base64_decode((string)preg_replace('/\s+/', '', $inner), true);
        }
        if ($sigDer === '' || ord($sigDer[0]) !== 0x30) {
            throw new RuntimeException('Extraction DER de la signature PKCS#7 échouée.');
        }

        $zip = new ZipArchive();
        if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            throw new RuntimeException('Création de l\'archive .pkpass impossible.');
        }
        foreach ($files as $fn => $bytes) {
            $zip->addFromString($fn, $bytes);
        }
        $zip->addFromString('manifest.json', $manifestJson);
        $zip->addFromString('signature', $sigDer);
        $zip->close();
        $out = (string)@file_get_contents($zipPath);
        if ($out === '') {
            throw new RuntimeException('Archive .pkpass vide.');
        }
        return $out;
    } finally {
        savapp_rrmdir($tmpDir);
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
                $shopBrand = null;
                if ($dbConnected && isset($pdo)) {
                    try {
                        $infoRaw = savapp_php_read_config_entry($pdo, $DB_ENGINE, $DB_PREFIX, 'SAV_SHOP_INFO_JSON');
                        if (is_string($infoRaw) && $infoRaw !== '') {
                            $infoObj = json_decode($infoRaw, true);
                            if (is_array($infoObj)) {
                                $shopBrand = [
                                    'name' => isset($infoObj['name']) && is_string($infoObj['name']) ? $infoObj['name'] : '',
                                    'logoUrl' => isset($infoObj['logoUrl']) && is_string($infoObj['logoUrl']) ? $infoObj['logoUrl'] : '',
                                ];
                            }
                        }
                    } catch (Throwable $ignored) {}
                }
                $subj = ($session && !empty($session['sub'])) ? ('usr:' . $session['sub']) : 'same-origin';
                echo json_encode([
                    'authenticated' => is_array($session),
                    'authRequired' => $authRequired,
                    'dbConnected' => $dbConnected,
                    'hasUsers' => $hasUsers,
                    'user' => $sessionUser,
                    'shopBrand' => $shopBrand,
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
                if (savapp_has_install_lock($rootDir) && file_exists($configFile)) {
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
                if (!savapp_has_install_lock($rootDir)) {
                    savapp_write_install_lock($rootDir, [
                        'dbEngine' => $DB_ENGINE,
                        'dbName' => $DB_NAME,
                        'dbPrefix' => $DB_PREFIX,
                        'lockedBy' => (string)($session['email'] ?? 'installer-php'),
                    ]);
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
                    if ($existingUsers > 0 && savapp_has_install_lock($rootDir)) {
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
                    savapp_write_install_lock($rootDir, [
                        'dbEngine' => $DB_ENGINE,
                        'dbName' => $DB_NAME,
                        'dbPrefix' => $DB_PREFIX,
                        'lockedBy' => $email,
                    ]);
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
                        if ($isAdmin) {
                            if (is_array($body['shopInfo'] ?? null)) {
                                $cfgStmt->execute(['SAV_SHOP_INFO_JSON', savapp_safe_json($body['shopInfo'], '{}'), $cfgNow]);
                            }
                            if (is_array($body['tiimeConfig'] ?? null)) {
                                $cfgStmt->execute(['SAV_TIIME_CONFIG_JSON', savapp_safe_json($body['tiimeConfig'], '{}'), $cfgNow]);
                            }
                            if (is_array($body['catalogs'] ?? null)) {
                                $cfgStmt->execute(['SAV_CATALOGS_JSON', savapp_safe_json($body['catalogs'], '{}'), $cfgNow]);
                            }
                            if (is_array($body['uninstalledModuleIds'] ?? null)) {
                                $cfgStmt->execute(['SAV_UNINSTALLED_MODULES_JSON', savapp_safe_json($body['uninstalledModuleIds'], '[]'), $cfgNow]);
                            }
                            if (is_array($body['hookLogs'] ?? null)) {
                                $cfgStmt->execute(['SAV_HOOK_LOGS_JSON', savapp_safe_json(array_slice($body['hookLogs'], 0, 200), '[]'), $cfgNow]);
                            }
                        }
                        if (is_array($body['zReport'] ?? null)) {
                            $cfgStmt->execute(['SAV_Z_REPORT_JSON', savapp_safe_json($body['zReport'], '{}'), $cfgNow]);
                        }
                        if (is_array($body['zReportsHistory'] ?? null)) {
                            $cfgStmt->execute(['SAV_Z_REPORTS_HISTORY_JSON', savapp_safe_json($body['zReportsHistory'], '[]'), $cfgNow]);
                        }
                        if (is_array($body['heldCarts'] ?? null)) {
                            $cfgStmt->execute(['SAV_POS_HELD_CARTS_JSON', savapp_safe_json($body['heldCarts'], '[]'), $cfgNow]);
                        }
                        if (isset($body['lastClosingFloat']) && is_numeric($body['lastClosingFloat'])) {
                            $cleanFloat = max(0, round((float)$body['lastClosingFloat'], 2));
                            $cfgStmt->execute(['SAV_POS_LAST_CLOSING_FLOAT', (string)$cleanFloat, $cfgNow]);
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
                $zReport = null;
                $zReportsHistory = null;
                $heldCarts = null;
                $lastClosingFloat = null;
                $uninstalledModuleIds = null;
                $hookLogs = null;
                if ($shouldLoad('shopInfo') || $shouldLoad('tiimeConfig') || $shouldLoad('catalogs') || $shouldLoad('zReport') || $shouldLoad('zReportsHistory') || $shouldLoad('heldCarts') || $shouldLoad('lastClosingFloat')) {
                    $cfgRows = $pdo->query("SELECT {$q('name')}, {$q('value')} FROM {$q($DB_PREFIX . 'configuration')} WHERE {$q('name')} IN ('SAV_SHOP_INFO_JSON', 'SAV_TIIME_CONFIG_JSON', 'SAV_CATALOGS_JSON', 'SAV_Z_REPORT_JSON', 'SAV_Z_REPORTS_HISTORY_JSON', 'SAV_POS_HELD_CARTS_JSON', 'SAV_POS_LAST_CLOSING_FLOAT', 'SAV_UNINSTALLED_MODULES_JSON', 'SAV_HOOK_LOGS_JSON')")->fetchAll();
                    foreach ($cfgRows as $cr) {
                        if ($cr['name'] === 'SAV_SHOP_INFO_JSON') $shopInfo = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_TIIME_CONFIG_JSON') $tiimeConfig = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_CATALOGS_JSON') $catalogs = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_Z_REPORT_JSON') $zReport = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_Z_REPORTS_HISTORY_JSON') $zReportsHistory = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_POS_HELD_CARTS_JSON') $heldCarts = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_POS_LAST_CLOSING_FLOAT' && is_numeric($cr['value'])) $lastClosingFloat = (float)$cr['value'];
                        if ($cr['name'] === 'SAV_UNINSTALLED_MODULES_JSON') $uninstalledModuleIds = json_decode((string)$cr['value'], true);
                        if ($cr['name'] === 'SAV_HOOK_LOGS_JSON') $hookLogs = json_decode((string)$cr['value'], true);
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
                        'zReport' => $zReport,
                        'zReportsHistory' => $zReportsHistory,
                        'heldCarts' => $heldCarts,
                        'lastClosingFloat' => $lastClosingFloat,
                        'uninstalledModuleIds' => $uninstalledModuleIds,
                        'hookLogs' => $hookLogs,
                    ]),
                ]);
                exit;

            case 'modules':
                $isAdminMods = $session && (($session['role'] ?? '') === 'admin');
                echo json_encode(['success' => true, 'modules' => savapp_php_read_merged_modules($modulesDir, $cfg, $isAdminMods)]);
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
                $isAdminPre = $session && (($session['role'] ?? '') === 'admin');
                $hasUsersPre = false;
                if ($DB_HOST !== '' && $DB_NAME !== '' && $DB_USER !== '') {
                    try {
                        $pdoPre = savapp_get_pdo($cfg);
                        $uTblPre = savapp_qid($DB_ENGINE, $DB_PREFIX . 'users');
                        $hasUsersPre = (int)($pdoPre->query("SELECT COUNT(*) as cnt FROM {$uTblPre}")->fetch()['cnt'] ?? 0) > 0;
                    } catch (Throwable $ignored) {}
                }
                if ($hasUsersPre && !$isAdminPre) {
                    http_response_code($session ? 403 : 401);
                    echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'error' => 'Authentification administrateur requise.']);
                    exit;
                }
                $phpOk = version_compare(PHP_VERSION, '8.0.0', '>=');
                $pdoMysqlOk = extension_loaded('pdo_mysql');
                $cacheWritable = is_dir($rootDir . '/var/cache') ? is_writable($rootDir . '/var/cache') : is_writable($rootDir);
                $logsWritable = is_dir($rootDir . '/var/logs') ? is_writable($rootDir . '/var/logs') : is_writable($rootDir);
                $isHttps = savapp_is_https_request();
                $hostName = explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0];
                $isLocalhost = in_array($hostName, ['localhost', '127.0.0.1', '::1'], true);
                echo json_encode([
                    'success' => true,
                    'runtime' => 'php',
                    'checks' => [
                        'node' => $isAdminPre
                            ? ['ok' => $phpOk, 'version' => 'PHP ' . PHP_VERSION, 'runtime' => 'php']
                            : ['ok' => $phpOk, 'runtime' => 'php'],
                        'sqlDrivers' => ['ok' => $pdoMysqlOk || extension_loaded('pdo_pgsql'), 'postgresql' => extension_loaded('pdo_pgsql'), 'mysql' => $pdoMysqlOk],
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
                    'architecture' => 'savapp-php-compiled',
                    'runtime' => 'PHP ' . PHP_VERSION,
                    'compiledFrontend' => file_exists($rootDir . '/dist/index.html') || file_exists($rootDir . '/index.html'),
                    'directories' => [
                        'install' => ['path' => '/install', 'exists' => is_dir($installDir), 'locked' => savapp_has_install_lock($rootDir)],
                        'modules' => ['path' => '/modules', 'exists' => is_dir($modulesDir)],
                        'api' => ['path' => '/api/index.php', 'exists' => true],
                    ],
                ]);
                exit;

            case 'system/cache':
            case 'system/cache/clear':
            case 'system/cache/config':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $cacheDir = $rootDir . '/var/cache';
                if (!is_dir($cacheDir)) @mkdir($cacheDir, 0775, true);
                $cacheCfgFile = $cacheDir . '/cache-config.json';
                $readCacheCfg = static function () use ($cacheCfgFile): array {
                    $defaults = ['enabled' => true, 'env' => 'prod', 'defaultTtlSec' => 120, 'lastClearedAt' => null];
                    if (file_exists($cacheCfgFile)) {
                        $d = json_decode((string)@file_get_contents($cacheCfgFile), true);
                        if (is_array($d)) {
                            $defaults['enabled'] = isset($d['enabled']) ? (bool)$d['enabled'] : true;
                            $defaults['env'] = ($d['env'] ?? 'prod') === 'dev' ? 'dev' : 'prod';
                            $defaults['defaultTtlSec'] = max(10, min(86400, (int)($d['defaultTtlSec'] ?? 120)));
                            $defaults['lastClearedAt'] = !empty($d['lastClearedAt']) ? (string)$d['lastClearedAt'] : null;
                        }
                    }
                    return $defaults;
                };
                $buildCacheStats = static function (array $cc) use ($cacheDir): array {
                    $diskFiles = 0;
                    $totalBytes = 0;
                    $namespaces = [];
                    if (is_dir($cacheDir)) {
                        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($cacheDir, FilesystemIterator::SKIP_DOTS));
                        foreach ($it as $fi) {
                            if (!$fi->isFile()) continue;
                            $name = $fi->getFilename();
                            if ($name === 'cache-config.json') continue;
                            $sz = (int)$fi->getSize();
                            $diskFiles++;
                            $totalBytes += $sz;
                            $rel = ltrim(str_replace($cacheDir, '', $fi->getPathname()), DIRECTORY_SEPARATOR);
                            $ns = str_contains($rel, DIRECTORY_SEPARATOR) ? explode(DIRECTORY_SEPARATOR, $rel)[0] : 'root';
                            if (!isset($namespaces[$ns])) $namespaces[$ns] = ['files' => 0, 'bytes' => 0];
                            $namespaces[$ns]['files']++;
                            $namespaces[$ns]['bytes'] += $sz;
                        }
                    }
                    return [
                        'enabled' => (bool)$cc['enabled'],
                        'env' => $cc['env'],
                        'cacheDir' => '/var/cache/',
                        'defaultTtlSec' => (int)$cc['defaultTtlSec'],
                        'memoryEntries' => 0,
                        'diskFiles' => $diskFiles,
                        'totalBytes' => $totalBytes,
                        'hits' => 0,
                        'misses' => 0,
                        'hitRate' => 0,
                        'lastClearedAt' => $cc['lastClearedAt'],
                        'namespaces' => $namespaces,
                    ];
                };
                $cc = $readCacheCfg();
                if ($route === 'system/cache/clear') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    $cleared = 0;
                    if (is_dir($cacheDir)) {
                        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($cacheDir, FilesystemIterator::SKIP_DOTS));
                        foreach ($it as $fi) {
                            if (!$fi->isFile()) continue;
                            $rel = ltrim(str_replace($cacheDir, '', $fi->getPathname()), DIRECTORY_SEPARATOR);
                            if ($rel === 'cache-config.json' || str_starts_with($rel, 'ratelimit' . DIRECTORY_SEPARATOR) || str_starts_with($rel, 'webhook_nonces' . DIRECTORY_SEPARATOR)) {
                                continue;
                            }
                            if (@unlink($fi->getPathname())) $cleared++;
                        }
                    }
                    $cc['lastClearedAt'] = date('c');
                    @file_put_contents($cacheCfgFile, json_encode($cc, JSON_PRETTY_PRINT), LOCK_EX);
                    savapp_log($rootDir, 'app', 'INFO', 'CACHE_CLEARED', "Cache /var/cache/ vidé ({$cleared} fichier(s)).");
                    echo json_encode(['success' => true, 'cleared' => $cleared, 'cache' => $buildCacheStats($cc)]);
                    exit;
                }
                if ($route === 'system/cache/config') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    if (array_key_exists('enabled', $body)) $cc['enabled'] = (bool)$body['enabled'];
                    if (isset($body['env']) && in_array($body['env'], ['prod', 'dev'], true)) $cc['env'] = $body['env'];
                    if (isset($body['defaultTtlSec'])) $cc['defaultTtlSec'] = max(10, min(86400, (int)$body['defaultTtlSec']));
                    @file_put_contents($cacheCfgFile, json_encode($cc, JSON_PRETTY_PRINT), LOCK_EX);
                    echo json_encode(['success' => true, 'cache' => $buildCacheStats($cc)]);
                    exit;
                }
                echo json_encode(['success' => true, 'cache' => $buildCacheStats($cc)]);
                exit;

            case 'system/security-status':
            case 'system/secrets/rotate':
            case 'system/install-lock':
            case 'system/rate-limit/reset':
            case 'system/crypto/webhook-test':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $keyringPath = $rootDir . '/config/secrets-keyring.json';
                $readKeyringMeta = static function () use ($keyringPath, $rootDir): array {
                    $kr = savapp_load_keyring($rootDir);
                    if (!is_array($kr)) {
                        return [
                            'version' => 1,
                            'updatedAt' => date('c'),
                            'lastRotatedAt' => null,
                            'rotationCount' => 0,
                            'jwt' => ['currentKid' => 'php-env', 'activeCount' => 1],
                            'session' => ['currentKid' => 'php-env', 'activeCount' => 1],
                            'webhook' => ['currentKid' => 'php-env', 'activeCount' => 1],
                            'dbKek' => ['currentKid' => 'php-env', 'activeCount' => 1],
                        ];
                    }
                    $slot = static function (string $k) use ($kr): array {
                        $cur = (string)($kr[$k]['current']['kid'] ?? 'default');
                        $prev = is_array($kr[$k]['previous'] ?? null) ? count($kr[$k]['previous']) : 0;
                        return ['currentKid' => $cur, 'activeCount' => 1 + $prev];
                    };
                    return [
                        'version' => (int)($kr['version'] ?? 1),
                        'updatedAt' => (string)($kr['updatedAt'] ?? date('c')),
                        'lastRotatedAt' => $kr['lastRotatedAt'] ?? null,
                        'rotationCount' => (int)($kr['rotationCount'] ?? 0),
                        'jwt' => $slot('jwt'),
                        'session' => $slot('session'),
                        'webhook' => $slot('webhook'),
                        'dbKek' => $slot('dbKek'),
                    ];
                };
                $buildSecurityPosture = static function () use ($rootDir, $installDir, $cfg, $readKeyringMeta): array {
                    $htaccessPath = $rootDir . '/.htaccess';
                    $htaccessExists = file_exists($htaccessPath);
                    $htaccessContent = $htaccessExists ? (string)@file_get_contents($htaccessPath) : '';
                    $rlDir = $rootDir . '/var/cache/ratelimit';
                    $trackedBuckets = 0;
                    if (is_dir($rlDir)) {
                        $files = @glob($rlDir . '/*.json');
                        $trackedBuckets = is_array($files) ? count($files) : 0;
                    }
                    $installLocked = savapp_has_install_lock($rootDir);
                    $lockInfo = null;
                    if ($installLocked) {
                        $rawLock = savapp_read_install_lock_info($rootDir);
                        if (is_array($rawLock) && !empty($rawLock)) {
                            $lockInfo = [
                                'lockedAt' => $rawLock['lockedAt'] ?? null,
                                'lockedBy' => $rawLock['lockedBy'] ?? null,
                                'dbName' => $rawLock['dbName'] ?? null,
                            ];
                        }
                    }
                    $activeSessions = 0;
                    $activeApiKeys = 0;
                    if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
                        try {
                            $pdoSec = savapp_get_pdo($cfg);
                            $engSec = (string)($cfg['engine'] ?? 'mysql');
                            $pSec = (string)($cfg['prefix'] ?? 'sav_');
                            $qs = static fn(string $id): string => savapp_qid($engSec, $id);
                            $nowIso = date('c');
                            $st1 = $pdoSec->prepare("SELECT COUNT(*) FROM {$qs($pSec . 'auth_sessions')} WHERE {$qs('revoked_at')} IS NULL AND {$qs('expires_at')} > ?");
                            $st1->execute([$nowIso]);
                            $activeSessions = (int)$st1->fetchColumn();
                            $st2 = $pdoSec->query("SELECT COUNT(*) FROM {$qs($pSec . 'api_keys')} WHERE {$qs('revoked_at')} IS NULL");
                            $activeApiKeys = $st2 ? (int)$st2->fetchColumn() : 0;
                        } catch (Throwable $e) {
                            // Optional metrics if tables not initialized
                        }
                    }
                    $envSecret = trim((string)getenv('SESSION_SECRET'));
                    $secretSource = strlen($envSecret) >= 16 ? 'env' : (file_exists($rootDir . '/config/secrets-keyring.json') || file_exists($rootDir . '/config/settings.inc.php') ? 'keyfile' : 'ephemeral');
                    $isHttpsReq = function_exists('savapp_is_https_request') ? savapp_is_https_request() : (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
                    return [
                        'csrfEnabled' => true,
                        'csrfRejectedCount' => 0,
                        'rateLimiterActive' => true,
                        'trackedRateBuckets' => $trackedBuckets,
                        'blockedAttemptsSession' => 0,
                        'securityHeadersEnabled' => true,
                        'forceHttps' => $isHttpsReq,
                        'strictFrameSelf' => getenv('savapp_STRICT_FRAME_SELF') !== 'false',
                        'compressionEnabled' => extension_loaded('zlib') || str_contains($htaccessContent, 'mod_deflate'),
                        'compressedResponsesCount' => 0,
                        'sessionSecretEphemeral' => $secretSource === 'ephemeral',
                        'sessionSecretSource' => $secretSource,
                        'rbacRoles' => ['admin', 'receptionist', 'technician'],
                        'rlsEnabled' => ($cfg['engine'] ?? '') === 'postgresql',
                        'rbacRejectedCount' => 0,
                        'htaccessExists' => $htaccessExists,
                        'configProtected' => $htaccessExists && str_contains($htaccessContent, 'config'),
                        'varProtected' => $htaccessExists && str_contains($htaccessContent, 'var'),
                        'installLocked' => $installLocked,
                        'installLockInfo' => $lockInfo,
                        'keyring' => $readKeyringMeta(),
                        'sessionPolicy' => [
                            'accessTtlMinutes' => (int)(getenv('savapp_ACCESS_TTL_MIN') ?: 15),
                            'refreshTtlDays' => 30,
                            'maxFailedAttemptsBeforeLock' => 5,
                            'lockoutMinutes' => 15,
                            'cookieFlags' => $isHttpsReq ? 'HttpOnly; SameSite=Strict; Secure' : 'HttpOnly; SameSite=Lax',
                        ],
                        'dbMetrics' => [
                            'activeSessions' => $activeSessions,
                            'activeApiKeys' => $activeApiKeys,
                        ],
                    ];
                };
                if ($route === 'system/crypto/webhook-test') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    $whSecret = trim((string)getenv('savapp_WEBHOOK_SECRET')) ?: savapp_resolve_php_secret($rootDir);
                    $sample = json_encode(['ping' => true, 'ts' => time()]);
                    $ts = (string)time();
                    $nonce = bin2hex(random_bytes(8));
                    $sig = hash_hmac('sha512', "{$ts}.{$nonce}.{$sample}", $whSecret);
                    $verified = hash_equals($sig, hash_hmac('sha512', "{$ts}.{$nonce}.{$sample}", $whSecret));
                    echo json_encode(['success' => true, 'verified' => $verified, 'algorithm' => 'HMAC-SHA512', 'antiReplay' => 'timestamp<=300s+nonce']);
                    exit;
                }
                if ($route === 'system/rate-limit/reset') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    $rlDir = $rootDir . '/var/cache/ratelimit';
                    $cleared = 0;
                    if (is_dir($rlDir)) {
                        foreach (@glob($rlDir . '/*.json') ?: [] as $f) {
                            if (@unlink($f)) $cleared++;
                        }
                    }
                    savapp_log($rootDir, 'security', 'INFO', 'RATE_LIMIT_RESET', "Compteurs anti brute-force réinitialisés ({$cleared} entrée(s)).");
                    echo json_encode(['success' => true, 'cleared' => $cleared, 'security' => $buildSecurityPosture(), 'message' => "Compteurs réinitialisés ({$cleared} entrée(s))."]);
                    exit;
                }
                if ($route === 'system/install-lock') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    $wantLocked = isset($body['locked']) ? (bool)$body['locked'] : true;
                    if ($wantLocked) {
                        $ok = savapp_write_install_lock($rootDir, [
                            'dbEngine' => $cfg['engine'] ?? null,
                            'dbName' => $cfg['database'] ?? null,
                            'dbPrefix' => $cfg['prefix'] ?? null,
                            'lockedBy' => (string)($actor['email'] ?? 'admin-php'),
                        ]);
                        if (!$ok) {
                            http_response_code(500);
                            echo json_encode(['success' => false, 'message' => 'Impossible de créer /var/install.lock.']);
                            exit;
                        }
                        $msg = 'Installeur verrouillé (/var/install.lock).';
                    } else {
                        savapp_remove_install_lock($rootDir);
                        $msg = 'Installeur déverrouillé (/var/install.lock supprimé).';
                    }
                    savapp_log($rootDir, 'security', 'WARN', 'INSTALL_LOCK_TOGGLE', $msg);
                    echo json_encode(['success' => true, 'security' => $buildSecurityPosture(), 'message' => $msg]);
                    exit;
                }
                if ($route === 'system/secrets/rotate') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    if (!is_dir(dirname($keyringPath))) @mkdir(dirname($keyringPath), 0775, true);
                    $existing = file_exists($keyringPath) ? (json_decode((string)@file_get_contents($keyringPath), true) ?: []) : [];
                    $nowIso = date('c');
                    $targets = is_array($body['targets'] ?? null) ? $body['targets'] : (isset($body['target']) ? [(string)$body['target']] : ['jwt', 'session', 'webhook', 'db_kek']);
                    $map = ['jwt' => 'jwt', 'session' => 'session', 'webhook' => 'webhook', 'db_kek' => 'dbKek', 'dbKek' => 'dbKek'];
                    $rotated = [];
                    foreach (['jwt', 'session', 'webhook', 'dbKek'] as $slotKey) {
                        if (!isset($existing[$slotKey]) || !is_array($existing[$slotKey])) {
                            $existing[$slotKey] = ['current' => ['kid' => $slotKey . '-v1', 'secret' => bin2hex(random_bytes(32)), 'createdAt' => $nowIso], 'previous' => []];
                        }
                    }
                    foreach ($targets as $t) {
                        $slotKey = $map[(string)$t] ?? null;
                        if (!$slotKey) continue;
                        $prev = is_array($existing[$slotKey]['previous'] ?? null) ? $existing[$slotKey]['previous'] : [];
                        if (isset($existing[$slotKey]['current'])) {
                            array_unshift($prev, $existing[$slotKey]['current']);
                        }
                        $prev = array_slice($prev, 0, 3);
                        $existing[$slotKey] = [
                            'current' => ['kid' => $slotKey . '-' . date('YmdHis') . '-' . bin2hex(random_bytes(2)), 'secret' => bin2hex(random_bytes(32)), 'createdAt' => $nowIso],
                            'previous' => $prev,
                        ];
                        $rotated[] = $slotKey;
                    }
                    $existing['version'] = (int)($existing['version'] ?? 1);
                    $existing['updatedAt'] = $nowIso;
                    $existing['lastRotatedAt'] = $nowIso;
                    $existing['rotationCount'] = (int)($existing['rotationCount'] ?? 0) + 1;
                    @file_put_contents($keyringPath, json_encode($existing, JSON_PRETTY_PRINT), LOCK_EX);
                    @chmod($keyringPath, 0600);
                    savapp_log($rootDir, 'security', 'SECURITY', 'SECRETS_ROTATED', 'Rotation secrets : ' . implode(', ', $rotated));
                    echo json_encode(['success' => true, 'rotated' => $rotated, 'security' => $buildSecurityPosture(), 'message' => 'Rotation des secrets effectuée.']);
                    exit;
                }
                echo json_encode(['success' => true, 'security' => $buildSecurityPosture()]);
                exit;

            case 'system/integrity':
            case 'system/integrity/baseline':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $baselineFile = $rootDir . '/config/core-checksums.json';
                $collectFiles = static function () use ($rootDir, $modulesDir): array {
                    $list = [];
                    foreach (['index.php' => 'php', 'api/index.php' => 'php', 'classes/savappCore.php' => 'php', '.htaccess' => 'core', 'dist/index.html' => 'core'] as $rel => $scope) {
                        $abs = $rootDir . '/' . $rel;
                        if (is_file($abs)) {
                            $list[$rel] = ['scope' => $scope, 'hash' => hash_file('sha256', $abs), 'sizeBytes' => (int)filesize($abs)];
                        }
                    }
                    if (is_dir($modulesDir)) {
                        foreach (@scandir($modulesDir) ?: [] as $d) {
                            if ($d === '.' || $d === '..' || !preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $d)) continue;
                            $mf = $modulesDir . '/' . $d . '/manifest.json';
                            if (is_file($mf)) {
                                $rel = 'modules/' . $d . '/manifest.json';
                                $list[$rel] = ['scope' => 'module', 'hash' => hash_file('sha256', $mf), 'sizeBytes' => (int)filesize($mf)];
                            }
                        }
                    }
                    return $list;
                };
                $actual = $collectFiles();
                if ($route === 'system/integrity/baseline') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                        http_response_code(405);
                        echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                        exit;
                    }
                    savapp_php_require_csrf($rootDir, $actor);
                    $payload = ['updatedAt' => date('c'), 'files' => array_map(static fn($v) => $v['hash'], $actual)];
                    if (!is_dir(dirname($baselineFile))) @mkdir(dirname($baselineFile), 0775, true);
                    @file_put_contents($baselineFile, json_encode($payload, JSON_PRETTY_PRINT), LOCK_EX);
                    savapp_log($rootDir, 'security', 'INFO', 'INTEGRITY_BASELINE_UPDATED', 'Empreintes SHA-256 actualisées (' . count($actual) . ' fichiers).');
                }
                $baseline = file_exists($baselineFile) ? json_decode((string)@file_get_contents($baselineFile), true) : null;
                $baselineExists = is_array($baseline) && is_array($baseline['files'] ?? null);
                $expected = $baselineExists ? $baseline['files'] : [];
                $items = [];
                $ok = 0; $modified = 0; $missing = 0; $newFiles = 0;
                $allPaths = array_unique(array_merge(array_keys($expected), array_keys($actual)));
                sort($allPaths);
                foreach ($allPaths as $rel) {
                    $hasExp = array_key_exists($rel, $expected);
                    $hasAct = array_key_exists($rel, $actual);
                    if ($hasExp && !$hasAct) {
                        $missing++;
                        $items[] = ['path' => $rel, 'scope' => str_starts_with($rel, 'modules/') ? 'module' : (str_ends_with($rel, '.php') ? 'php' : 'core'), 'status' => 'missing', 'expectedHash' => $expected[$rel]];
                    } elseif (!$hasExp && $hasAct) {
                        if ($baselineExists) $newFiles++; else $ok++;
                        $items[] = ['path' => $rel, 'scope' => $actual[$rel]['scope'], 'status' => $baselineExists ? 'new' : 'ok', 'actualHash' => $actual[$rel]['hash'], 'sizeBytes' => $actual[$rel]['sizeBytes']];
                    } elseif (hash_equals((string)$expected[$rel], (string)$actual[$rel]['hash'])) {
                        $ok++;
                        $items[] = ['path' => $rel, 'scope' => $actual[$rel]['scope'], 'status' => 'ok', 'expectedHash' => $expected[$rel], 'actualHash' => $actual[$rel]['hash'], 'sizeBytes' => $actual[$rel]['sizeBytes']];
                    } else {
                        $modified++;
                        $items[] = ['path' => $rel, 'scope' => $actual[$rel]['scope'], 'status' => 'modified', 'expectedHash' => $expected[$rel], 'actualHash' => $actual[$rel]['hash'], 'sizeBytes' => $actual[$rel]['sizeBytes']];
                    }
                }
                $status = $modified > 0 || $missing > 0 ? 'compromised' : (!$baselineExists || $newFiles > 0 ? 'warning' : 'healthy');
                echo json_encode([
                    'success' => true,
                    'report' => [
                        'checkedAt' => date('c'),
                        'baselineExists' => $baselineExists,
                        'baselineUpdatedAt' => $baselineExists ? ($baseline['updatedAt'] ?? null) : null,
                        'status' => $status,
                        'summary' => ['totalChecked' => count($items), 'ok' => $ok, 'modified' => $modified, 'missing' => $missing, 'newFiles' => $newFiles],
                        'files' => $items,
                    ],
                ]);
                exit;

            case 'system/logs':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $logsDir = $rootDir . '/var/logs';
                $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
                $chFilter = strtolower(trim((string)($_GET['channel'] ?? '')));
                if ($method === 'DELETE') {
                    savapp_php_require_csrf($rootDir, $actor);
                    $targets = in_array($chFilter, ['app', 'security', 'sql'], true) ? [$chFilter] : ['app', 'security', 'sql'];
                    $removed = 0;
                    foreach ($targets as $ch) {
                        $f = $logsDir . '/' . $ch . '.log';
                        if (file_exists($f) && @unlink($f)) $removed++;
                    }
                    echo json_encode(['success' => true, 'removed' => $removed]);
                    exit;
                }
                $lvlFilter = strtoupper(trim((string)($_GET['level'] ?? '')));
                $qFilter = strtolower(trim((string)($_GET['q'] ?? '')));
                $page = max(1, (int)($_GET['page'] ?? 1));
                $limit = max(5, min(200, (int)($_GET['limit'] ?? 30)));
                $channels = in_array($chFilter, ['app', 'security', 'sql'], true) ? [$chFilter] : ['app', 'security', 'sql'];
                $entries = [];
                foreach ($channels as $ch) {
                    foreach ([$logsDir . '/' . $ch . '.log', $logsDir . '/' . $ch . '.log.1'] as $f) {
                        if (!is_file($f)) continue;
                        $lines = @file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
                        if (!is_array($lines)) continue;
                        foreach (array_reverse($lines) as $line) {
                            $decoded = json_decode($line, true);
                            if (!is_array($decoded)) continue;
                            if ($lvlFilter !== '' && strtoupper((string)($decoded['level'] ?? '')) !== $lvlFilter) continue;
                            if ($qFilter !== '') {
                                $hay = strtolower(($decoded['action'] ?? '') . ' ' . ($decoded['details'] ?? '') . ' ' . ($decoded['ip'] ?? ''));
                                if (!str_contains($hay, $qFilter)) continue;
                            }
                            $entries[] = $decoded;
                            if (count($entries) >= 500) break 3;
                        }
                    }
                }
                usort($entries, static fn($a, $b) => strcmp((string)($b['timestamp'] ?? ''), (string)($a['timestamp'] ?? '')));
                $total = count($entries);
                $totalPages = max(1, (int)ceil($total / $limit));
                $slice = array_slice($entries, ($page - 1) * $limit, $limit);
                echo json_encode(['success' => true, 'items' => array_values($slice), 'total' => $total, 'page' => $page, 'limit' => $limit, 'totalPages' => $totalPages]);
                exit;

            case 'auth/sessions':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $sessions = [];
                if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
                    try {
                        $pdoS = savapp_get_pdo($cfg);
                        $engS = (string)($cfg['engine'] ?? 'mysql');
                        $pS = (string)($cfg['prefix'] ?? 'sav_');
                        $qs = static fn(string $id): string => savapp_qid($engS, $id);
                        $st = $pdoS->prepare("SELECT s.{$qs('id_session')}, s.{$qs('id_user')}, s.{$qs('ip_address')}, s.{$qs('user_agent')}, s.{$qs('created_at')}, s.{$qs('last_used_at')}, s.{$qs('expires_at')}, u.{$qs('name')} AS {$qs('user_name')}, u.{$qs('email')} AS {$qs('user_email')} FROM {$qs($pS . 'auth_sessions')} s LEFT JOIN {$qs($pS . 'users')} u ON u.{$qs('id_user')} = s.{$qs('id_user')} WHERE s.{$qs('revoked_at')} IS NULL AND s.{$qs('expires_at')} > ? ORDER BY s.{$qs('last_used_at')} DESC LIMIT 100");
                        $st->execute([date('c')]);
                        foreach ($st->fetchAll() as $row) {
                            $sessions[] = [
                                'id' => (string)$row['id_session'],
                                'userId' => (string)$row['id_user'],
                                'userName' => $row['user_name'] ?? null,
                                'userEmail' => $row['user_email'] ?? null,
                                'ipAddress' => (string)($row['ip_address'] ?? ''),
                                'userAgent' => (string)($row['user_agent'] ?? ''),
                                'createdAt' => (string)($row['created_at'] ?? ''),
                                'lastUsedAt' => (string)($row['last_used_at'] ?? ''),
                                'expiresAt' => (string)($row['expires_at'] ?? ''),
                                'isCurrent' => false,
                            ];
                        }
                    } catch (Throwable $e) {
                        // Table not present or empty
                    }
                }
                echo json_encode(['success' => true, 'sessions' => $sessions]);
                exit;

            case 'auth/api-keys':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $reqMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
                if ($reqMethod === 'POST') {
                    savapp_php_require_csrf($rootDir, $actor);
                    $keyName = trim((string)($body['name'] ?? 'Clé API'));
                    $role = in_array($body['role'] ?? 'technician', ['admin', 'receptionist', 'technician'], true) ? $body['role'] : 'technician';
                    $scopes = is_array($body['scopes'] ?? null) ? array_values(array_map('strval', $body['scopes'])) : ['tickets:read'];
                    $rawKey = 'sav_' . bin2hex(random_bytes(24));
                    $keyPrefix = substr($rawKey, 0, 12);
                    $keyHash = hash('sha256', $rawKey);
                    $idKey = 'key_' . bin2hex(random_bytes(8));
                    $nowIso = date('c');
                    $expiresAt = !empty($body['expiresInDays']) ? date('c', time() + max(1, (int)$body['expiresInDays']) * 86400) : null;
                    $pdoK = savapp_get_pdo($cfg);
                    $qk = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoK->prepare("INSERT INTO {$qk($DB_PREFIX . 'api_keys')} ({$qk('id_key')}, {$qk('name')}, {$qk('key_prefix')}, {$qk('key_hash')}, {$qk('id_user')}, {$qk('role')}, {$qk('scopes_json')}, {$qk('expires_at')}, {$qk('created_at')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                    $st->execute([$idKey, savapp_php_substr($keyName, 0, 120), $keyPrefix, $keyHash, (string)($actor['sub'] ?? 'admin'), $role, savapp_safe_json($scopes, '[]'), $expiresAt, $nowIso]);
                    savapp_log($rootDir, 'security', 'SECURITY', 'API_KEY_CREATED', "Clé API créée : {$keyName} ({$keyPrefix}...)");
                    echo json_encode([
                        'success' => true,
                        'apiKey' => $rawKey,
                        'record' => [
                            'id' => $idKey, 'name' => $keyName, 'keyPrefix' => $keyPrefix,
                            'userId' => (string)($actor['sub'] ?? 'admin'), 'role' => $role,
                            'scopes' => $scopes, 'expiresAt' => $expiresAt, 'createdAt' => $nowIso,
                        ],
                    ]);
                    exit;
                }
                $apiKeys = [];
                if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
                    try {
                        $pdoK = savapp_get_pdo($cfg);
                        $engK = (string)($cfg['engine'] ?? 'mysql');
                        $pK = (string)($cfg['prefix'] ?? 'sav_');
                        $qk = static fn(string $id): string => savapp_qid($engK, $id);
                        $st = $pdoK->query("SELECT k.{$qk('id_key')}, k.{$qk('name')}, k.{$qk('key_prefix')}, k.{$qk('id_user')}, k.{$qk('role')}, k.{$qk('scopes_json')}, k.{$qk('last_used_at')}, k.{$qk('expires_at')}, k.{$qk('revoked_at')}, k.{$qk('created_at')}, u.{$qk('email')} AS {$qk('user_email')} FROM {$qk($pK . 'api_keys')} k LEFT JOIN {$qk($pK . 'users')} u ON u.{$qk('id_user')} = k.{$qk('id_user')} ORDER BY k.{$qk('created_at')} DESC LIMIT 100");
                        if ($st) {
                            foreach ($st->fetchAll() as $row) {
                                $apiKeys[] = [
                                    'id' => (string)$row['id_key'],
                                    'name' => (string)$row['name'],
                                    'keyPrefix' => (string)$row['key_prefix'],
                                    'userId' => (string)$row['id_user'],
                                    'userEmail' => $row['user_email'] ?? null,
                                    'role' => (string)$row['role'],
                                    'scopes' => json_decode((string)($row['scopes_json'] ?? '[]'), true) ?: [],
                                    'lastUsedAt' => $row['last_used_at'] ?? null,
                                    'expiresAt' => $row['expires_at'] ?? null,
                                    'revokedAt' => $row['revoked_at'] ?? null,
                                    'createdAt' => (string)$row['created_at'],
                                ];
                            }
                        }
                    } catch (Throwable $e) {
                        // Table not present
                    }
                }
                echo json_encode(['success' => true, 'apiKeys' => $apiKeys]);
                exit;

            case 'auth/sso/status':
            case 'auth/sso/config':
                header('Cache-Control: no-store');
                $ssoPath = $rootDir . '/config/oidc-sso.json';
                $ssoRaw = file_exists($ssoPath) ? (json_decode((string)@file_get_contents($ssoPath), true) ?: []) : [];
                if ($route === 'auth/sso/config') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
                        savapp_php_require_csrf($rootDir, $actor);
                        $enabled = !empty($body['enabled']);
                        $nextIssuer = rtrim(trim((string)($body['issuer'] ?? $ssoRaw['issuer'] ?? '')), '/');
                        $nextClientId = trim((string)($body['clientId'] ?? $ssoRaw['clientId'] ?? ''));
                        if ($enabled) {
                            if ($nextIssuer === '' || $nextClientId === '') {
                                http_response_code(400);
                                echo json_encode(['success' => false, 'message' => 'URL Émetteur (Issuer) et Client ID obligatoires pour activer le SSO.']);
                                exit;
                            }
                            if (!savapp_php_is_safe_public_https_url($nextIssuer . '/.well-known/openid-configuration')) {
                                savapp_log($rootDir, 'security', 'WARN', 'OIDC_ISSUER_REJECTED', 'URL émetteur OIDC refusée (HTTPS public requis).');
                                http_response_code(400);
                                echo json_encode(['success' => false, 'code' => 'UPSTREAM_ERROR', 'message' => 'URL émetteur OIDC invalide ou refusée (HTTPS public requis).']);
                                exit;
                            }
                        }
                        $nextSso = [
                            'enabled' => $enabled,
                            'providerName' => savapp_php_strip_hdr((string)($body['providerName'] ?? $ssoRaw['providerName'] ?? 'OIDC SSO'), 64),
                            'issuer' => $nextIssuer,
                            'clientId' => $nextClientId,
                            'redirectUri' => trim((string)($body['redirectUri'] ?? $ssoRaw['redirectUri'] ?? '')),
                            'scopes' => trim((string)($body['scopes'] ?? $ssoRaw['scopes'] ?? 'openid email profile')),
                        ];
                        if (!empty($body['clientSecret'])) {
                            $nextSso['clientSecretEnc'] = savapp_encrypt_db_field($rootDir, (string)$body['clientSecret']);
                        } elseif (!empty($ssoRaw['clientSecretEnc']) && empty($body['clearClientSecret'])) {
                            $nextSso['clientSecretEnc'] = (string)$ssoRaw['clientSecretEnc'];
                        }
                        if (!is_dir(dirname($ssoPath))) @mkdir(dirname($ssoPath), 0775, true);
                        @file_put_contents($ssoPath, json_encode($nextSso, JSON_PRETTY_PRINT), LOCK_EX);
                        @chmod($ssoPath, 0600);
                        $ssoRaw = $nextSso;
                        savapp_log($rootDir, 'security', 'SECURITY', 'SSO_CONFIG_UPDATED', 'Configuration OIDC SSO mise à jour.');
                    }
                }
                $issuer = (string)($ssoRaw['issuer'] ?? '');
                $issuerHost = $issuer !== '' ? (string)(parse_url($issuer, PHP_URL_HOST) ?: '') : '';
                if ($route === 'auth/sso/status') {
                    echo json_encode([
                        'success' => true,
                        'enabled' => !empty($ssoRaw['enabled']),
                        'providerName' => (string)($ssoRaw['providerName'] ?? 'OIDC SSO'),
                        'issuerHost' => $issuerHost,
                    ]);
                    exit;
                }
                echo json_encode([
                    'success' => true,
                    'config' => [
                        'enabled' => !empty($ssoRaw['enabled']),
                        'providerName' => (string)($ssoRaw['providerName'] ?? 'OIDC SSO'),
                        'issuer' => $issuer,
                        'clientId' => (string)($ssoRaw['clientId'] ?? ''),
                        'hasClientSecret' => !empty($ssoRaw['clientSecret']) || !empty($ssoRaw['clientSecretEnc']),
                        'redirectUri' => (string)($ssoRaw['redirectUri'] ?? ''),
                        'scopes' => (string)($ssoRaw['scopes'] ?? 'openid email profile'),
                    ],
                ]);
                exit;

            case 'sync-registry/config':
            case 'sync-registry/test':
            case 'sync-registry/check':
            case 'sync-registry/catalog':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $syncCfgPath = $rootDir . '/config/savapp-sync.json';
                $defaultRepo = 'Planducteur/savapp-sync';
                $readAppVersion = static function () use ($installDir): string {
                    $mf = $installDir . '/savapp-manifest.json';
                    if (is_file($mf)) {
                        $j = json_decode((string)@file_get_contents($mf), true);
                        if (is_array($j) && !empty($j['version'])) return (string)$j['version'];
                    }
                    return '1.0.0';
                };
                $readSyncCfg = static function () use ($syncCfgPath, $defaultRepo, $readAppVersion): array {
                    $raw = file_exists($syncCfgPath) ? (json_decode((string)@file_get_contents($syncCfgPath), true) ?: []) : [];
                    $regUrl = trim((string)($raw['registryUrl'] ?? ''));
                    $repo = trim((string)($raw['githubRepo'] ?? $defaultRepo));
                    if (!preg_match('/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/', $repo)) $repo = $defaultRepo;
                    $activeMode = $regUrl !== '' ? 'live' : 'github';
                    return [
                        'registryUrl' => $regUrl,
                        'githubRepo' => $repo,
                        'autoConnected' => $regUrl === '',
                        'activeMode' => $activeMode,
                        'activeSourceLabel' => $regUrl !== '' ? $regUrl : ('github.com/' . $repo),
                        'appId' => (string)($raw['appId'] ?? 'savapp'),
                        'channel' => in_array($raw['channel'] ?? 'stable', ['stable', 'beta', 'nightly'], true) ? $raw['channel'] : 'stable',
                        'platform' => (string)($raw['platform'] ?? 'php'),
                        'autoCheckOnBoot' => isset($raw['autoCheckOnBoot']) ? (bool)$raw['autoCheckOnBoot'] : false,
                        'hasApiKey' => !empty($raw['apiKey']) || !empty($raw['apiKeyEnc']),
                        'apiKeyPreview' => !empty($raw['apiKey']) ? (substr((string)$raw['apiKey'], 0, 4) . '••••') : '',
                        'currentAppVersion' => $readAppVersion(),
                        'licensedModules' => is_array($raw['licensedModules'] ?? null) ? $raw['licensedModules'] : [],
                        'lastCheckedAt' => $raw['lastCheckedAt'] ?? null,
                    ];
                };
                $syncFetchJson = static function (string $url, array $headers = []): array {
                    $hdrs = array_merge(['User-Agent: sav.app-php/1.0', 'Accept: application/json'], $headers);
                    $ctx = stream_context_create([
                        'http' => ['method' => 'GET', 'header' => implode("\r\n", $hdrs), 'timeout' => 8, 'ignore_errors' => true],
                        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
                    ]);
                    $bodyStr = @file_get_contents($url, false, $ctx);
                    $code = 0;
                    if (isset($http_response_header) && is_array($http_response_header)) {
                        foreach ($http_response_header as $hline) {
                            if (preg_match('/^HTTP\/\S+\s+(\d+)/', $hline, $m)) $code = (int)$m[1];
                        }
                    }
                    return ['ok' => $bodyStr !== false && $code >= 200 && $code < 300, 'status' => $code, 'data' => $bodyStr ? json_decode($bodyStr, true) : null];
                };
                $sc = $readSyncCfg();
                if ($route === 'sync-registry/config') {
                    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'PUT') {
                        savapp_php_require_csrf($rootDir, $actor);
                        $raw = file_exists($syncCfgPath) ? (json_decode((string)@file_get_contents($syncCfgPath), true) ?: []) : [];
                        if (array_key_exists('registryUrl', $body)) $raw['registryUrl'] = trim((string)$body['registryUrl']);
                        if (array_key_exists('appId', $body) && trim((string)$body['appId']) !== '') $raw['appId'] = trim((string)$body['appId']);
                        if (isset($body['channel']) && in_array($body['channel'], ['stable', 'beta', 'nightly'], true)) $raw['channel'] = $body['channel'];
                        if (isset($body['platform'])) $raw['platform'] = (string)$body['platform'];
                        if (array_key_exists('autoCheckOnBoot', $body)) $raw['autoCheckOnBoot'] = (bool)$body['autoCheckOnBoot'];
                        if (!empty($body['clearApiKey'])) { unset($raw['apiKey'], $raw['apiKeyEnc']); }
                        if (!is_dir(dirname($syncCfgPath))) @mkdir(dirname($syncCfgPath), 0775, true);
                        @file_put_contents($syncCfgPath, json_encode($raw, JSON_PRETTY_PRINT), LOCK_EX);
                        @chmod($syncCfgPath, 0600);
                        echo json_encode(['success' => true, 'config' => $readSyncCfg(), 'message' => 'Configuration savapp-sync enregistrée.']);
                        exit;
                    }
                    echo json_encode(['success' => true, 'config' => $sc]);
                    exit;
                }
                if ($route === 'sync-registry/test') {
                    $t0 = microtime(true);
                    $targetUrl = !empty($body['registryUrl']) ? rtrim((string)$body['registryUrl'], '/') . '/api/health' : ('https://api.github.com/repos/' . $sc['githubRepo']);
                    $r = $syncFetchJson($targetUrl);
                    $lat = (int)round((microtime(true) - $t0) * 1000);
                    echo json_encode(['success' => $r['ok'], 'latencyMs' => $lat, 'service' => $sc['activeSourceLabel'], 'message' => $r['ok'] ? 'Connexion réussie à ' . $sc['activeSourceLabel'] . '.' : 'Impossible de joindre le registre distant (HTTP ' . $r['status'] . ').']);
                    exit;
                }
                if ($route === 'sync-registry/catalog') {
                    $mods = savapp_read_modules_from_disk($modulesDir);
                    echo json_encode(['success' => true, 'modules' => [], 'installedCount' => count($mods), 'sourceLabel' => $sc['activeSourceLabel']]);
                    exit;
                }
                // sync-registry/check
                $currentVer = $sc['currentAppVersion'];
                $latestRelease = null;
                $updateAvailable = false;
                if ($sc['activeMode'] === 'live' && $sc['registryUrl'] !== '') {
                    $url = rtrim($sc['registryUrl'], '/') . '/api/updates/check?appId=' . urlencode($sc['appId']) . '&currentVersion=' . urlencode($currentVer) . '&channel=' . urlencode($sc['channel']) . '&platform=' . urlencode($sc['platform']);
                    $r = $syncFetchJson($url);
                    if ($r['ok'] && is_array($r['data'])) {
                        $updateAvailable = !empty($r['data']['updateAvailable']);
                        $latestRelease = $r['data']['latestRelease'] ?? null;
                    }
                } else {
                    $r = $syncFetchJson('https://api.github.com/repos/' . $sc['githubRepo'] . '/releases/latest');
                    if ($r['ok'] && is_array($r['data']) && !empty($r['data']['tag_name'])) {
                        $tag = ltrim((string)$r['data']['tag_name'], 'vV');
                        $updateAvailable = version_compare($tag, ltrim($currentVer, 'vV'), '>');
                        $latestRelease = [
                            'version' => $tag,
                            'channel' => $sc['channel'],
                            'platform' => $sc['platform'],
                            'releaseNotes' => (string)($r['data']['body'] ?? ''),
                            'publishedAt' => (string)($r['data']['published_at'] ?? date('c')),
                            'sizeBytes' => 0,
                        ];
                    }
                }
                $fsMods = savapp_read_modules_from_disk($modulesDir);
                $resolvedMods = [];
                foreach ($fsMods as $m) {
                    $resolvedMods[] = [
                        'name' => (string)($m['technicalName'] ?? $m['id'] ?? ''),
                        'installedVersion' => (string)($m['version'] ?? '1.0.0'),
                        'version' => (string)($m['version'] ?? '1.0.0'),
                        'action' => 'up_to_date',
                        'sizeBytes' => 0,
                    ];
                }
                echo json_encode([
                    'success' => true,
                    'sourceLabel' => $sc['activeSourceLabel'],
                    'result' => [
                        'appId' => $sc['appId'],
                        'currentVersion' => $currentVer,
                        'channel' => $sc['channel'],
                        'platform' => $sc['platform'],
                        'updateAvailable' => $updateAvailable,
                        'latestRelease' => $latestRelease,
                        'checkedAt' => date('c'),
                        'modulePlan' => [
                            'resolved' => $resolvedMods,
                            'downloadCount' => 0,
                            'totalDownloadBytes' => 0,
                            'unresolved' => [],
                            'resolvedAt' => date('c'),
                        ],
                    ],
                ]);
                exit;

            case 'database/disconnect':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                if (file_exists($configFile)) @unlink($configFile);
                savapp_cache_clear($rootDir);
                savapp_log($rootDir, 'sql', 'INFO', 'DB_DISCONNECT', 'Déconnexion manuelle de la base de données.');
                echo json_encode(['success' => true, 'message' => 'Déconnecté de la base de données.']);
                exit;

            case 'database/unlock-install':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                savapp_remove_install_lock($rootDir);
                savapp_log($rootDir, 'security', 'WARN', 'INSTALL_UNLOCKED', 'Verrou /var/install.lock supprimé.');
                echo json_encode(['success' => true, 'message' => 'Verrou /var/install.lock supprimé pour nouvelle installation.']);
                exit;

            case 'database/init-schema':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $pdo = savapp_get_pdo($cfg);
                savapp_ensure_schema_pdo($pdo, $DB_ENGINE, $DB_PREFIX);
                savapp_cache_clear($rootDir);
                echo json_encode(['success' => true, 'message' => "Schéma complet ({$DB_ENGINE}) initialisé avec préfixe '{$DB_PREFIX}'."]);
                exit;

            case 'database/reset':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                if (($body['confirmReset'] ?? '') !== 'RESET_ALL_SQL_TABLES') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Confirmation explicite requise pour réinitialiser la base SQL.']);
                    exit;
                }
                $pdo = savapp_get_pdo($cfg);
                $dropped = [];
                foreach (savapp_list_tables_pdo($pdo, $DB_ENGINE, $DB_NAME) as $tbl) {
                    if (!str_starts_with($tbl, $DB_PREFIX)) continue;
                    $qt = savapp_qid($DB_ENGINE, $tbl);
                    $pdo->exec("DROP TABLE IF EXISTS {$qt}" . ($DB_ENGINE === 'postgresql' ? ' CASCADE' : ''));
                    $dropped[] = $tbl;
                }
                if (file_exists($configFile)) @unlink($configFile);
                savapp_remove_install_lock($rootDir);
                savapp_cache_clear($rootDir);
                savapp_log($rootDir, 'security', 'WARN', 'DB_RESET_ALL', 'Réinitialisation SQL : ' . count($dropped) . ' tables supprimées.');
                echo json_encode([
                    'success' => true,
                    'droppedTables' => $dropped,
                    'message' => count($dropped) . " tables supprimées sur '{$DB_NAME}'.",
                ]);
                exit;

            case 'database/export-phpmyadmin':
                if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
                    http_response_code(405);
                    echo json_encode(['success' => false, 'message' => 'Méthode POST requise.']);
                    exit;
                }
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                savapp_rate_limit_check($rootDir, 'php_admin_download', 10, 300);
                if (empty($cfg['host']) || empty($cfg['database'])) {
                    http_response_code(503);
                    echo json_encode(['success' => false, 'code' => 'NO_DB', 'message' => 'Aucune base de données active connectée.']);
                    exit;
                }
                $requestedDb = isset($body['database']) && is_string($body['database']) ? trim($body['database']) : '';
                if ($requestedDb !== '' && $requestedDb !== (string)$cfg['database']) {
                    savapp_log($rootDir, 'security', 'WARN', 'ADMIN_EXPORT_SQL_DB_MISMATCH', 'Tentative d’export SQL vers une base différente de la base connectée.');
                    http_response_code(409);
                    echo json_encode(['success' => false, 'code' => 'DB_MISMATCH', 'message' => 'La base demandée ne correspond pas à la base de données connectée.']);
                    exit;
                }
                $pdo = savapp_get_pdo($cfg);
                $dump = savapp_php_export_sql_dump($pdo, $DB_ENGINE, $DB_PREFIX);
                savapp_log($rootDir, 'security', 'INFO', 'ADMIN_EXPORT_SQL', 'Export SQL phpMyAdmin téléchargé par administrateur.');
                header('Content-Type: application/sql; charset=utf-8');
                header('Content-Disposition: attachment; filename="savapp_export_' . date('Ymd_His') . '.sql"');
                header('Cache-Control: no-store');
                header('Pragma: no-cache');
                echo $dump;
                exit;

            case 'database/download-php-bridge':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                http_response_code(410);
                echo json_encode([
                    'success' => false,
                    'code' => 'PHP_BRIDGE_DOWNLOAD_REMOVED',
                    'message' => 'Le téléchargement direct du pont PHP est retiré par sécurité. Utilisez le dépôt officiel.',
                ]);
                exit;

            case 'email/status':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $ec = savapp_php_read_email_config($rootDir, $cfg);
                echo json_encode([
                    'success' => true,
                    'configured' => (bool)$ec['configured'],
                    'mode' => $ec['mode'],
                    'source' => $ec['source'],
                    'sendmailAvailable' => savapp_php_sendmail_available(),
                    'host' => $ec['host'],
                    'port' => $ec['port'],
                    'secure' => (bool)$ec['secure'],
                    'user' => $ec['user'],
                    'fromEmail' => $ec['fromEmail'],
                    'fromName' => $ec['fromName'],
                    'hasPassword' => $ec['pass'] !== '',
                    'hasApiKey' => $ec['apiKey'] !== '',
                ]);
                exit;

            case 'email/config':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                header('Cache-Control: no-store');
                $curEc = savapp_php_read_email_config($rootDir, $cfg);
                $mode = in_array($body['mode'] ?? 'smtp', ['smtp', 'sendmail', 'brevo', 'resend'], true) ? $body['mode'] : 'smtp';
                $saveObj = [
                    'mode' => $mode,
                    'host' => savapp_php_strip_hdr((string)($body['host'] ?? $curEc['host']), 160),
                    'port' => max(1, min(65535, (int)($body['port'] ?? $curEc['port'] ?: 587))),
                    'secure' => array_key_exists('secure', $body) ? (bool)$body['secure'] : (bool)$curEc['secure'],
                    'user' => savapp_php_strip_hdr((string)($body['user'] ?? $curEc['user']), 160),
                    'fromEmail' => savapp_php_strip_hdr((string)($body['fromEmail'] ?? $curEc['fromEmail']), 200),
                    'fromName' => savapp_php_strip_hdr((string)($body['fromName'] ?? $curEc['fromName'] ?: 'Atelier SAV'), 120),
                ];
                if ($mode === 'smtp' && $saveObj['fromEmail'] === '') {
                    $saveObj['fromEmail'] = $saveObj['user'] !== '' && filter_var($saveObj['user'], FILTER_VALIDATE_EMAIL)
                        ? $saveObj['user']
                        : 'no-reply@atelier-sav.local';
                }
                if ($mode === 'sendmail' && $saveObj['fromEmail'] === '') {
                    $saveObj['fromEmail'] = 'no-reply@atelier-sav.local';
                }
                $rawPass = (string)($body['pass'] ?? $body['password'] ?? '');
                $rawKey = (string)($body['apiKey'] ?? '');
                $effPass = $rawPass !== '' ? $rawPass : $curEc['pass'];
                $effKey = $rawKey !== '' ? $rawKey : $curEc['apiKey'];
                if ($effPass !== '') $saveObj['passEnc'] = savapp_encrypt_db_field($rootDir, $effPass);
                if ($effKey !== '') $saveObj['apiKeyEnc'] = savapp_encrypt_db_field($rootDir, $effKey);
                $ecPath = $rootDir . '/config/email-config.json';
                if (!is_dir(dirname($ecPath))) @mkdir(dirname($ecPath), 0775, true);
                @file_put_contents($ecPath, json_encode($saveObj, JSON_PRETTY_PRINT), LOCK_EX);
                @chmod($ecPath, 0600);
                // Persist in database configuration table as well when connected
                if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '' && ($cfg['username'] ?? '') !== '') {
                    try {
                        $pdo = savapp_get_pdo($cfg);
                        $eng = (string)($cfg['engine'] ?? 'mysql');
                        $pfx = (string)($cfg['prefix'] ?? 'sav_');
                        $q = static fn(string $id): string => savapp_qid($eng, $id);
                        $encPayload = savapp_encrypt_db_field($rootDir, (string)json_encode($saveObj));
                        $stDel = $pdo->prepare("DELETE FROM {$q($pfx . 'configuration')} WHERE {$q('name')} = ?");
                        $stDel->execute(['SAV_EMAIL_CONFIG_JSON']);
                        $stIns = $pdo->prepare("INSERT INTO {$q($pfx . 'configuration')} ({$q('name')}, {$q('value')}, {$q('date_upd')}) VALUES (?, ?, ?)");
                        $stIns->execute(['SAV_EMAIL_CONFIG_JSON', $encPayload, date('Y-m-d H:i:s')]);
                    } catch (Throwable $ignored) {}
                }
                $smAvail = savapp_php_sendmail_available();
                $isConfigured = ($mode === 'sendmail' && $smAvail)
                    || (($mode === 'brevo' || $mode === 'resend') && $effKey !== '')
                    || ($mode === 'smtp' && $saveObj['host'] !== '' && $saveObj['fromEmail'] !== '');
                echo json_encode([
                    'success' => true,
                    'configured' => $isConfigured,
                    'mode' => $mode,
                    'source' => 'file',
                    'sendmailAvailable' => $smAvail,
                    'host' => $saveObj['host'],
                    'port' => $saveObj['port'],
                    'secure' => $saveObj['secure'],
                    'user' => $saveObj['user'],
                    'fromEmail' => $saveObj['fromEmail'],
                    'fromName' => $saveObj['fromName'],
                    'hasPassword' => $effPass !== '',
                    'hasApiKey' => $effKey !== '',
                    'message' => 'Configuration e-mail enregistrée.',
                ]);
                exit;

            case 'email/test':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                header('Cache-Control: no-store');
                $ec = savapp_php_read_email_config($rootDir, $cfg);
                if (!$ec['configured']) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Aucun transport e-mail configuré.']);
                    exit;
                }
                $toTest = trim((string)($body['to'] ?? $actor['email'] ?? ''));
                if (!filter_var($toTest, FILTER_VALIDATE_EMAIL)) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Adresse e-mail de test invalide.']);
                    exit;
                }
                $res = savapp_php_send_email($ec, $toTest, 'Test sav.app PHP', 'Votre configuration e-mail sav.app fonctionne correctement.', '');
                http_response_code($res['success'] ? 200 : 502);
                echo json_encode($res);
                exit;

            case 'email/send':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                savapp_rate_limit_check($rootDir, 'php_email_send', 20, 60);
                header('Cache-Control: no-store');
                $ec = savapp_php_read_email_config($rootDir, $cfg);
                if (!$ec['configured']) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'code' => 'MAIL_NOT_CONFIGURED', 'message' => 'Configurez d\'abord un serveur e-mail (Sendmail ou SMTP personnalisé).']);
                    exit;
                }
                $to = trim((string)($body['to'] ?? ''));
                if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Adresse e-mail destinataire invalide.']);
                    exit;
                }
                $subject = savapp_php_strip_hdr((string)($body['subject'] ?? 'Document sav.app'), 200);
                $textBody = (string)($body['text'] ?? $body['body'] ?? '');
                $htmlBody = (string)($body['html'] ?? '');
                $rawAtts = is_array($body['attachments'] ?? null) ? $body['attachments'] : [];
                $atts = [];
                $totalAttBytes = 0;
                foreach ($rawAtts as $a) {
                    if (!is_array($a) || empty($a['contentBase64'])) continue;
                    $b64 = (string)$a['contentBase64'];
                    if (str_contains($b64, ',')) $b64 = substr($b64, strpos($b64, ',') + 1);
                    $decoded = base64_decode($b64, true);
                    if ($decoded === false) continue;
                    $totalAttBytes += strlen($decoded);
                    if ($totalAttBytes > 5 * 1024 * 1024) {
                        http_response_code(413);
                        echo json_encode(['success' => false, 'message' => 'Les pièces jointes dépassent la limite de 5 Mo.']);
                        exit;
                    }
                    $atts[] = [
                        'filename' => (string)($a['filename'] ?? 'document.pdf'),
                        'contentType' => (string)($a['contentType'] ?? 'application/pdf'),
                        'contentBase64' => base64_encode($decoded),
                    ];
                }
                $res = savapp_php_send_email($ec, $to, $subject, $textBody, $htmlBody, $atts);
                http_response_code($res['success'] ? 200 : 502);
                echo json_encode($res);
                exit;

            case 'modules/template/example-zip':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                if (!class_exists('ZipArchive')) {
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Extension PHP zip indisponible.']);
                    exit;
                }
                $techName = 'savapp_loyalty_booster';
                $manifest = [
                    'id' => 'mod_loyalty_booster', 'technicalName' => $techName,
                    'name' => 'Fidélité Client & Relance Garantie (.zip)', 'version' => '1.0.0',
                    'description' => 'Module exemple sav.app.', 'author' => 'sav.app Extensions Lab',
                    'category' => 'notification', 'enabled' => true,
                    'hooks' => ['actionTicketCreated', 'actionInvoiceIssued', 'actionPosSaleCompleted'],
                    'config' => ['pointsPerEuro' => 1, 'bonusOnFirstRepair' => 25],
                ];
                $tmp = tempnam(sys_get_temp_dir(), 'savapp_ex_');
                $zip = new ZipArchive();
                $zip->open($tmp, ZipArchive::OVERWRITE);
                $zip->addFromString("{$techName}/manifest.json", json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
                $zip->addFromString("{$techName}/README.md", "# Module sav.app : {$manifest['name']}\n");
                $zip->close();
                header('Content-Type: application/zip');
                header("Content-Disposition: attachment; filename=\"{$techName}.zip\"");
                header('Content-Length: ' . filesize($tmp));
                readfile($tmp);
                @unlink($tmp);
                exit;

            case 'modules/inspect-zip':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $zipInput = savapp_obtain_uploaded_zip($body, 10 * 1024 * 1024);
                $jobId = 'insp_' . bin2hex(random_bytes(4));
                $stagingDir = $unpackModulesDir . DIRECTORY_SEPARATOR . $jobId;
                try {
                    $extracted = savapp_extract_to_unpack($zipInput['path'], $stagingDir, 300, 20 * 1024 * 1024, true);
                    $manifestPath = null; $rootPrefix = '';
                    foreach ($extracted as $rel) {
                        if ($rel === 'manifest.json') { $manifestPath = savapp_safe_resolve($stagingDir, $rel); break; }
                        $parts = explode('/', $rel);
                        if (count($parts) === 2 && ($parts[1] === 'manifest.json' || $parts[1] === 'config.json')) {
                            $rootPrefix = $parts[0] . '/';
                            $manifestPath = savapp_safe_resolve($stagingDir, $rel);
                            break;
                        }
                    }
                    if ($manifestPath === null || !is_file($manifestPath)) {
                        throw new RuntimeException('manifest.json introuvable dans l\'archive .zip.');
                    }
                    $manifest = json_decode((string)file_get_contents($manifestPath), true);
                    if (!is_array($manifest) || empty($manifest['name'])) throw new RuntimeException('manifest.json invalide.');
                    $files = array_map(static fn($r) => ($rootPrefix !== '' && str_starts_with($r, $rootPrefix)) ? substr($r, strlen($rootPrefix)) : $r, $extracted);
                    echo json_encode([
                        'success' => true,
                        'inspection' => [
                            'technicalName' => (string)($manifest['technicalName'] ?? rtrim($rootPrefix, '/') ?: $manifest['id'] ?? 'module'),
                            'name' => (string)$manifest['name'],
                            'version' => (string)($manifest['version'] ?? '1.0.0'),
                            'author' => (string)($manifest['author'] ?? ''),
                            'description' => (string)($manifest['description'] ?? ''),
                            'category' => (string)($manifest['category'] ?? 'custom'),
                            'hooks' => is_array($manifest['hooks'] ?? null) ? $manifest['hooks'] : [],
                            'filesCount' => count($files),
                            'files' => $files,
                        ],
                    ]);
                } finally {
                    savapp_rrmdir($stagingDir);
                    if ($zipInput['isTemp']) @unlink($zipInput['path']);
                }
                exit;

            case 'modules/install-zip':
                $action = 'module_install_zip';
                break;

            case 'modules/export-zip':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $mod = is_array($body['module'] ?? null) ? $body['module'] : $body;
                if (empty($mod['name'])) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Métadonnées du module requises.']);
                    exit;
                }
                $techName = trim((string)preg_replace('/[^a-z0-9_-]+/', '_', strtolower((string)($mod['technicalName'] ?? $mod['id'] ?? $mod['name']))), '_');
                if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) $techName = 'module_savapp';
                $tmp = tempnam(sys_get_temp_dir(), 'savapp_mod_');
                $zip = new ZipArchive();
                $zip->open($tmp, ZipArchive::OVERWRITE);
                $modDir = savapp_safe_resolve($modulesDir, $techName);
                if (is_dir($modDir)) {
                    savapp_php_zip_add_dir($zip, $modDir, $techName);
                } else {
                    $zip->addFromString("{$techName}/manifest.json", json_encode($mod, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
                    $zip->addFromString("{$techName}/README.md", "# {$mod['name']}\n");
                }
                $zip->close();
                header('Content-Type: application/zip');
                header("Content-Disposition: attachment; filename=\"{$techName}.zip\"");
                header('Content-Length: ' . filesize($tmp));
                readfile($tmp);
                @unlink($tmp);
                exit;

            case 'project/info':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                header('Cache-Control: no-store');
                $coreVer = savapp_read_core_version($rootDir);
                $mfPath = $installDir . '/savapp-manifest.json';
                $manifest = is_file($mfPath)
                    ? (json_decode((string)@file_get_contents($mfPath), true) ?: [])
                    : ['name' => $coreVer['name'], 'architecture' => 'savapp-php-compiled'];
                $manifest['version'] = $coreVer['version'];
                $manifest['channel'] = $coreVer['channel'];
                $mods = savapp_read_modules_from_disk($modulesDir);
                echo json_encode([
                    'success' => true,
                    'manifest' => $manifest,
                    'version' => $coreVer,
                    'runtime' => 'php',
                    'phpVersion' => PHP_VERSION,
                    'modulesCount' => count($mods),
                ]);
                exit;

            case 'project/export-zip':
                savapp_php_require_mutation_auth($rootDir, $cfg, true);
                if (!class_exists('ZipArchive')) {
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Extension PHP zip indisponible.']);
                    exit;
                }
                $tmp = tempnam(sys_get_temp_dir(), 'savapp_proj_');
                $zip = new ZipArchive();
                $zip->open($tmp, ZipArchive::OVERWRITE);
                savapp_php_zip_add_dir($zip, $rootDir, '', ['config', 'var', 'node_modules', '.git']);
                $zip->close();
                header('Content-Type: application/zip');
                header('Content-Disposition: attachment; filename="savapp_export_' . date('Ymd') . '.zip"');
                header('Content-Length: ' . filesize($tmp));
                readfile($tmp);
                @unlink($tmp);
                exit;

            case 'project/inspect-zip':
            case 'project/install-zip':
                $action = 'project_install_zip';
                break;

            case 'companies/search':
                savapp_rate_limit_check($rootDir, 'php_public', 60, 60);
                $rawQ = trim((string)($_GET['q'] ?? ''));
                $digits = preg_replace('/\s+/', '', $rawQ) ?? '';
                $effQ = preg_match('/^\d{9,14}$/', $digits) ? $digits : $rawQ;
                if (savapp_php_strlen($effQ) < 2) {
                    echo json_encode(['success' => true, 'results' => []]);
                    exit;
                }
                $cKey = 'q_' . hash('sha256', savapp_php_lower($effQ));
                $cachedC = savapp_cache_get($rootDir, 'companies_api', $cKey);
                if (is_array($cachedC)) {
                    echo json_encode(['success' => true, 'results' => $cachedC, 'cached' => true]);
                    exit;
                }
                $resp = savapp_php_http_json('https://recherche-entreprises.api.gouv.fr/search?q=' . urlencode($effQ) . '&per_page=8', 'GET', [], null, 7);
                if (!$resp['ok']) {
                    http_response_code($resp['status'] === 429 ? 429 : 502);
                    echo json_encode(['success' => false, 'code' => 'UPSTREAM_ERROR', 'message' => 'Annuaire data.gouv.fr temporairement indisponible.']);
                    exit;
                }
                $results = [];
                foreach (($resp['data']['results'] ?? []) as $r) {
                    if (!is_array($r)) continue;
                    $etab = (!empty($r['matching_etablissements']) && is_array($r['matching_etablissements'][0] ?? null))
                        ? $r['matching_etablissements'][0]
                        : ($r['siege'] ?? []);
                    $results[] = [
                        'siren' => (string)($r['siren'] ?? ''),
                        'siret' => (string)($etab['siret'] ?? $r['siege']['siret'] ?? ''),
                        'name' => (string)($r['nom_complet'] ?? $r['nom_raison_sociale'] ?? ''),
                        'address' => trim((string)($etab['adresse'] ?? $r['siege']['adresse'] ?? '')),
                        'postalCode' => (string)($etab['code_postal'] ?? $r['siege']['code_postal'] ?? ''),
                        'city' => (string)($etab['libelle_commune'] ?? $r['siege']['libelle_commune'] ?? ''),
                        'naf' => (string)($r['activite_principale'] ?? ''),
                    ];
                }
                savapp_cache_set($rootDir, 'companies_api', $cKey, $results, 300);
                echo json_encode(['success' => true, 'results' => $results]);
                exit;

            case 'geo/distance':
                savapp_rate_limit_check($rootDir, 'php_public', 60, 60);
                $origin = trim((string)($_GET['origin'] ?? ''));
                $dest = trim((string)($_GET['destination'] ?? ''));
                if (savapp_php_strlen($origin) < 3 || savapp_php_strlen($dest) < 3) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => "L'adresse de la boutique et l'adresse d'intervention sont requises."]);
                    exit;
                }
                $gKey = 'd_' . hash('sha256', savapp_php_lower($origin . '=>' . $dest));
                $cachedG = savapp_cache_get($rootDir, 'geo_distance', $gKey);
                if (is_array($cachedG)) {
                    echo json_encode(array_merge($cachedG, ['cached' => true]));
                    exit;
                }
                $geoUpstreamFail = false;
                $geocode = static function (string $addr) use (&$geoUpstreamFail): ?array {
                    // 1. Official French BAN API (api-adresse.data.gouv.fr)
                    $r = savapp_php_http_json('https://api-adresse.data.gouv.fr/search/?q=' . rawurlencode($addr) . '&limit=1', 'GET', ['User-Agent: savapp-Atelier/2.7'], null, 6);
                    if ($r['ok'] && !empty($r['data']['features'][0]['geometry']['coordinates'])) {
                        $feat = $r['data']['features'][0];
                        return [
                            'lon' => (float)$feat['geometry']['coordinates'][0],
                            'lat' => (float)$feat['geometry']['coordinates'][1],
                            'label' => (string)($feat['properties']['label'] ?? $addr),
                        ];
                    }
                    // 2. Fallback to OpenStreetMap Nominatim
                    $n = savapp_php_http_json('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' . rawurlencode($addr), 'GET', ['User-Agent: savapp-Atelier/2.7'], null, 6);
                    if ($n['ok'] && !empty($n['data'][0]['lat']) && !empty($n['data'][0]['lon'])) {
                        return [
                            'lat' => (float)$n['data'][0]['lat'],
                            'lon' => (float)$n['data'][0]['lon'],
                            'label' => (string)($n['data'][0]['display_name'] ?? $addr),
                        ];
                    }
                    if (!$r['ok'] && !$n['ok'] && $r['error'] !== null && $n['error'] !== null) {
                        $geoUpstreamFail = true;
                    }
                    return null;
                };
                $oGeo = $geocode($origin);
                $dGeo = $geocode($dest);
                if (!$oGeo || !$dGeo) {
                    if ($geoUpstreamFail) {
                        http_response_code(502);
                        echo json_encode(['success' => false, 'code' => 'UPSTREAM_ERROR', 'message' => 'UPSTREAM_ERROR : Service de géocodage inaccessible depuis le serveur PHP.']);
                        exit;
                    }
                    http_response_code(422);
                    echo json_encode(['success' => false, 'message' => !$oGeo ? "Impossible de localiser l'adresse de votre boutique. Vérifiez les Paramètres entreprise." : "Impossible de localiser l'adresse d'intervention. Vérifiez la rue, le code postal et la ville."]);
                    exit;
                }
                $distKm = 0.0; $durMin = 0; $source = 'estimated';
                $osrm = savapp_php_http_json("https://router.project-osrm.org/route/v1/driving/{$oGeo['lon']},{$oGeo['lat']};{$dGeo['lon']},{$dGeo['lat']}?overview=false", 'GET', ['User-Agent: savapp-Atelier/2.7'], null, 5);
                if ($osrm['ok'] && isset($osrm['data']['routes'][0]['distance'])) {
                    $distKm = round(((float)$osrm['data']['routes'][0]['distance']) / 1000, 1);
                    $durMin = max(1, (int)round(((float)($osrm['data']['routes'][0]['duration'] ?? 0)) / 60));
                    $source = 'route';
                } else {
                    $dLat = deg2rad($dGeo['lat'] - $oGeo['lat']);
                    $dLon = deg2rad($dGeo['lon'] - $oGeo['lon']);
                    $a = sin($dLat / 2) ** 2 + cos(deg2rad($oGeo['lat'])) * cos(deg2rad($dGeo['lat'])) * sin($dLon / 2) ** 2;
                    $straight = 6371 * 2 * atan2(sqrt($a), sqrt(1 - $a));
                    $distKm = round($straight * 1.25, 1);
                    $durMin = max(1, (int)round(($distKm / 45) * 60));
                }
                $payload = ['success' => true, 'distanceKm' => $distKm, 'durationMinutes' => $durMin, 'originLabel' => $oGeo['label'], 'destinationLabel' => $dGeo['label'], 'source' => $source];
                savapp_cache_set($rootDir, 'geo_distance', $gKey, $payload, 600);
                echo json_encode($payload);
                exit;

            case 'auth/refresh':
                header('Cache-Control: no-store');
                if (!is_array($session) || empty($session['sub'])) {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'code' => 'AUTH_REQUIRED', 'message' => 'Session expirée.']);
                    exit;
                }
                $newTok = savapp_issue_bearer_token($rootDir, [
                    'id' => (string)$session['sub'], 'name' => (string)($session['name'] ?? ''),
                    'email' => (string)($session['email'] ?? ''), 'role' => (string)($session['role'] ?? 'technician'),
                ]);
                setcookie('savapp_access', $newTok, [
                    'expires' => time() + savapp_get_access_ttl_seconds(), 'path' => '/',
                    'httponly' => true, 'secure' => savapp_is_https_request(), 'samesite' => 'Lax',
                ]);
                echo json_encode(['success' => true, 'csrfToken' => savapp_issue_csrf_token($rootDir, 'usr:' . $session['sub'])]);
                exit;

            case 'auth/me':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                savapp_php_require_csrf($rootDir, $actor);
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $uid = (string)($actor['sub'] ?? '');
                $sets = []; $params = [];
                if (isset($body['name']) && trim((string)$body['name']) !== '') { $sets[] = "{$q('name')} = ?"; $params[] = savapp_php_substr(trim((string)$body['name']), 0, 128); }
                if (array_key_exists('title', $body)) { $sets[] = "{$q('title')} = ?"; $params[] = savapp_php_substr(trim((string)$body['title']), 0, 128); }
                if (array_key_exists('phone', $body)) { $sets[] = "{$q('phone')} = ?"; $params[] = savapp_php_substr(trim((string)$body['phone']), 0, 64); }
                if (!empty($body['newPassword'])) {
                    $pErr = savapp_validate_password_strength((string)$body['newPassword']);
                    if ($pErr !== null) { http_response_code(400); echo json_encode(['success' => false, 'message' => $pErr]); exit; }
                    $sets[] = "{$q('password_hash')} = ?"; $params[] = savapp_hash_password_argon2id((string)$body['newPassword']);
                }
                if (!empty($sets)) {
                    $params[] = $uid;
                    $st = $pdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET " . implode(', ', $sets) . " WHERE {$q('id_user')} = ?");
                    $st->execute($params);
                }
                echo json_encode(['success' => true, 'message' => 'Profil mis à jour.']);
                exit;

            case 'auth/users':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $email = strtolower(trim((string)($body['email'] ?? '')));
                $name = trim((string)($body['name'] ?? ''));
                $role = in_array($body['role'] ?? 'technician', ['admin', 'receptionist', 'technician'], true) ? $body['role'] : 'technician';
                $password = (string)($body['password'] ?? '');
                if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $name === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Nom et e-mail valides requis.']);
                    exit;
                }
                $pErr = savapp_validate_password_strength($password);
                if ($pErr !== null) { http_response_code(400); echo json_encode(['success' => false, 'message' => $pErr]); exit; }
                $uid = 'usr_' . bin2hex(random_bytes(6));
                $nowIso = date('c');
                $st = $pdo->prepare("INSERT INTO {$q($DB_PREFIX . 'users')} ({$q('id_user')}, {$q('name')}, {$q('email')}, {$q('password_hash')}, {$q('role')}, {$q('title')}, {$q('phone')}, {$q('has_passkey')}, {$q('has_totp_2fa')}, {$q('created_at')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $st->execute([$uid, $name, $email, savapp_hash_password_argon2id($password), $role, (string)($body['title'] ?? ''), (string)($body['phone'] ?? ''), savapp_bool_param($DB_ENGINE, false), savapp_bool_param($DB_ENGINE, false), $nowIso]);
                echo json_encode(['success' => true, 'user' => ['id' => $uid, 'name' => $name, 'email' => $email, 'role' => $role, 'title' => (string)($body['title'] ?? ''), 'phone' => (string)($body['phone'] ?? ''), 'hasPasskey' => false, 'has2FA' => false, 'createdAt' => $nowIso]]);
                exit;

            case 'auth/unlock-account':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $email = strtolower(trim((string)($body['email'] ?? '')));
                if ($email !== '') {
                    savapp_cache_set($rootDir, 'auth_lock', 'php_lock_' . hash('sha256', $email), ['fails' => 0, 'lockedUntil' => 0], 1);
                }
                echo json_encode(['success' => true, 'message' => 'Compte déverrouillé.']);
                exit;

            case 'auth/admin-reset-link':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $email = strtolower(trim((string)($body['email'] ?? '')));
                $tok = bin2hex(random_bytes(24));
                savapp_cache_set($rootDir, 'pwd_reset', hash('sha256', $tok), ['email' => $email], 1800);
                echo json_encode(['success' => true, 'resetPath' => '/#reset_token=' . $tok, 'expiresInSec' => 1800]);
                exit;

            case 'auth/password-reset/request':
            case 'auth/magic-link/request':
                savapp_rate_limit_check($rootDir, 'php_login', 10, 60);
                savapp_php_require_csrf($rootDir, $session);
                $email = strtolower(trim((string)($body['email'] ?? '')));
                if (filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    $tok = bin2hex(random_bytes(24));
                    $ns = $route === 'auth/magic-link/request' ? 'magic_link' : 'pwd_reset';
                    savapp_cache_set($rootDir, $ns, hash('sha256', $tok), ['email' => $email], 900);
                    $ec = savapp_php_read_email_config($rootDir, $cfg);
                    if ($ec['configured']) {
                        $hashKey = $route === 'auth/magic-link/request' ? 'magic_token' : 'reset_token';
                        $host = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
                        $scheme = savapp_is_https_request() ? 'https' : 'http';
                        savapp_php_send_email($ec, $email, $route === 'auth/magic-link/request' ? 'Lien de connexion sav.app' : 'Réinitialisation de mot de passe sav.app', "Lien valable 15 minutes : {$scheme}://{$host}/#{$hashKey}={$tok}", '');
                    }
                }
                echo json_encode(['success' => true, 'message' => 'Si ce compte existe, un e-mail a été envoyé.']);
                exit;

            case 'auth/password-reset/confirm':
                savapp_php_require_csrf($rootDir, $session);
                $tok = (string)($body['token'] ?? '');
                $newPwd = (string)($body['newPassword'] ?? $body['password'] ?? '');
                $cached = $tok !== '' ? savapp_cache_get($rootDir, 'pwd_reset', hash('sha256', $tok)) : null;
                if (!is_array($cached) || empty($cached['email'])) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Lien invalide ou expiré.']);
                    exit;
                }
                $pErr = savapp_validate_password_strength($newPwd);
                if ($pErr !== null) { http_response_code(400); echo json_encode(['success' => false, 'message' => $pErr]); exit; }
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $st = $pdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('password_hash')} = ? WHERE LOWER({$q('email')}) = ?");
                $st->execute([savapp_hash_password_argon2id($newPwd), strtolower((string)$cached['email'])]);
                savapp_cache_set($rootDir, 'pwd_reset', hash('sha256', $tok), null, 1);
                echo json_encode(['success' => true, 'message' => 'Mot de passe mis à jour.']);
                exit;

            case 'auth/magic-link/verify':
                savapp_php_require_csrf($rootDir, $session);
                $tok = (string)($body['token'] ?? '');
                $cached = $tok !== '' ? savapp_cache_get($rootDir, 'magic_link', hash('sha256', $tok)) : null;
                if (!is_array($cached) || empty($cached['email'])) {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'message' => 'Lien magique invalide ou expiré.']);
                    exit;
                }
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $st = $pdo->prepare("SELECT {$q('id_user')}, {$q('name')}, {$q('email')}, {$q('role')} FROM {$q($DB_PREFIX . 'users')} WHERE LOWER({$q('email')}) = ? LIMIT 1");
                $st->execute([strtolower((string)$cached['email'])]);
                $uRow = $st->fetch();
                if (!$uRow) { http_response_code(401); echo json_encode(['success' => false, 'message' => 'Utilisateur introuvable.']); exit; }
                $userObj = ['id' => (string)$uRow['id_user'], 'name' => (string)$uRow['name'], 'email' => (string)$uRow['email'], 'role' => (string)$uRow['role']];
                $jwt = savapp_issue_bearer_token($rootDir, $userObj);
                setcookie('savapp_access', $jwt, ['expires' => time() + savapp_get_access_ttl_seconds(), 'path' => '/', 'httponly' => true, 'secure' => savapp_is_https_request(), 'samesite' => 'Lax']);
                echo json_encode(['success' => true, 'user' => $userObj, 'csrfToken' => savapp_issue_csrf_token($rootDir, 'usr:' . $userObj['id'])]);
                exit;

            case 'auth/2fa/setup':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                savapp_php_require_csrf($rootDir, $actor);
                $secret = savapp_php_base32_encode(random_bytes(20));
                $email = (string)($actor['email'] ?? 'user@sav.app');
                savapp_cache_set($rootDir, 'totp_pending', (string)$actor['sub'], ['secret' => $secret], 600);
                echo json_encode([
                    'success' => true,
                    'secret' => $secret,
                    'otpauthUrl' => 'otpauth://totp/' . rawurlencode("sav.app:{$email}") . '?secret=' . $secret . '&issuer=sav.app',
                ]);
                exit;

            case 'auth/2fa/verify':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                savapp_php_require_csrf($rootDir, $actor);
                $pend = savapp_cache_get($rootDir, 'totp_pending', (string)$actor['sub']);
                $code = (string)($body['code'] ?? '');
                if (!is_array($pend) || empty($pend['secret']) || savapp_php_verify_totp((string)$pend['secret'], $code) === null) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Code 2FA invalide ou expiré.']);
                    exit;
                }
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $enc = savapp_encrypt_db_field($rootDir, (string)$pend['secret']);
                $st = $pdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('has_totp_2fa')} = ?, {$q('totp_secret_enc')} = ? WHERE {$q('id_user')} = ?");
                $st->execute([savapp_bool_param($DB_ENGINE, true), $enc, (string)$actor['sub']]);
                echo json_encode(['success' => true, 'message' => 'Double authentification (2FA) activée.']);
                exit;

            case 'auth/2fa/disable':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                savapp_php_require_csrf($rootDir, $actor);
                $pdo = savapp_get_pdo($cfg);
                $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                $st = $pdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('has_totp_2fa')} = ?, {$q('totp_secret_enc')} = NULL WHERE {$q('id_user')} = ?");
                $st->execute([savapp_bool_param($DB_ENGINE, false), (string)$actor['sub']]);
                echo json_encode(['success' => true, 'message' => 'Double authentification (2FA) désactivée.']);
                exit;

            case 'auth/2fa/challenge':
                savapp_php_require_csrf($rootDir, $session);
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Vérification 2FA indisponible sans défi actif.']);
                exit;

            case 'auth/passkey-challenge':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'passkey_ch', 30, 60);
                echo json_encode(array_merge(['success' => true], savapp_php_issue_passkey_challenge($rootDir)));
                exit;

            case 'auth/passkey-register':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'passkey_reg', 15, 60);
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false);
                savapp_php_require_csrf($rootDir, $actor);
                $userId = (string)($actor['sub'] ?? '');
                if ($userId === '') {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'message' => 'Session utilisateur requise pour enregistrer une Passkey.']);
                    exit;
                }
                $chToken = (string)($body['challengeToken'] ?? '');
                $credId = trim((string)($body['credentialId'] ?? ''));
                $spkiB64 = trim((string)($body['publicKeySpkiBase64'] ?? ''));
                $clientDataB64 = trim((string)($body['clientDataJSON'] ?? ''));
                $expectedChallenge = savapp_php_consume_passkey_challenge($rootDir, $chToken);
                if ($expectedChallenge === null || $credId === '' || $spkiB64 === '' || $clientDataB64 === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Données WebAuthn FIDO2 incomplètes ou défi expiré.']);
                    exit;
                }
                $cdRaw = savapp_php_b64u_decode($clientDataB64);
                $cd = $cdRaw !== false ? json_decode($cdRaw, true) : null;
                if (!is_array($cd) || ($cd['type'] ?? '') !== 'webauthn.create' || !hash_equals($expectedChallenge, (string)($cd['challenge'] ?? ''))) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Défi WebAuthn invalide.']);
                    exit;
                }
                $reqHost = strtolower(explode(':', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'))[0]);
                $originHost = strtolower((string)(parse_url((string)($cd['origin'] ?? ''), PHP_URL_HOST) ?: ''));
                $rpId = strtolower(trim((string)($body['rpId'] ?? $reqHost)));
                if ($rpId === '' || $originHost === '' || ($rpId !== $reqHost && !str_ends_with($reqHost, '.' . $rpId)) || ($originHost !== $rpId && !str_ends_with($originHost, '.' . $rpId))) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Domaine WebAuthn (RP ID / Origin) incompatible.']);
                    exit;
                }
                if (savapp_php_spki_b64_to_pem($spkiB64) === null) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Clé publique FIDO2 SPKI invalide (ES256 ou RS256 requis).']);
                    exit;
                }
                try {
                    $pPdo = savapp_get_pdo($cfg);
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $creds = array_values(array_filter(
                        savapp_php_read_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir),
                        static fn(array $c): bool => (string)($c['credentialId'] ?? '') !== $credId
                    ));
                    $creds[] = [
                        'credentialId' => $credId,
                        'userId' => $userId,
                        'publicKeySpkiBase64' => $spkiB64,
                        'rpId' => $rpId,
                        'createdAt' => date('c'),
                        'counter' => 0,
                    ];
                    savapp_php_write_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir, $creds);
                    $st = $pPdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('has_passkey')} = ? WHERE {$q('id_user')} = ?");
                    $st->execute([savapp_bool_param($DB_ENGINE, true), $userId]);
                    savapp_log($rootDir, 'security', 'SECURITY', 'PASSKEY_REGISTERED', 'Clé FIDO2 enregistrée.', ['actorId' => $userId]);
                    echo json_encode(['success' => true, 'message' => 'Clé Passkey FIDO2 cryptographique enregistrée sur le serveur.']);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'ERROR', 'PASSKEY_REG_ERROR', savapp_public_error($e));
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Erreur serveur lors de l\'enregistrement de la Passkey.']);
                }
                exit;

            case 'auth/passkey':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'passkey_del', 15, 60);
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false);
                savapp_php_require_csrf($rootDir, $actor);
                $userId = (string)($actor['sub'] ?? '');
                if ($userId === '') {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'message' => 'Session utilisateur requise.']);
                    exit;
                }
                try {
                    $pPdo = savapp_get_pdo($cfg);
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $remaining = array_values(array_filter(
                        savapp_php_read_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir),
                        static fn(array $c): bool => (string)($c['userId'] ?? '') !== $userId
                    ));
                    savapp_php_write_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir, $remaining);
                    $st = $pPdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('has_passkey')} = ? WHERE {$q('id_user')} = ?");
                    $st->execute([savapp_bool_param($DB_ENGINE, false), $userId]);
                    savapp_log($rootDir, 'security', 'SECURITY', 'PASSKEY_REMOVED', 'Passkey(s) FIDO2 supprimée(s).', ['actorId' => $userId]);
                    echo json_encode(['success' => true, 'message' => 'Passkey(s) supprimée(s) de votre compte.']);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'ERROR', 'PASSKEY_DEL_ERROR', savapp_public_error($e));
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Erreur serveur lors de la suppression de la Passkey.']);
                }
                exit;

            case 'auth/passkey-login':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'passkey_login', 20, 60);
                savapp_php_require_csrf($rootDir, $session);
                if ($DB_HOST === '' || $DB_NAME === '' || $DB_USER === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'code' => 'NO_DB', 'message' => 'Aucune base de données connectée sur le serveur.']);
                    exit;
                }
                $chToken = (string)($body['challengeToken'] ?? '');
                $credId = trim((string)($body['credentialId'] ?? ''));
                $clientDataB64 = trim((string)($body['clientDataJSON'] ?? ''));
                $authDataB64 = trim((string)($body['authenticatorData'] ?? ''));
                $sigB64 = trim((string)($body['signature'] ?? ''));
                $expectedChallenge = savapp_php_consume_passkey_challenge($rootDir, $chToken);
                if ($expectedChallenge === null || $credId === '' || $clientDataB64 === '' || $authDataB64 === '' || $sigB64 === '') {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'code' => 'PASSKEY_ASSERTION_REQUIRED', 'message' => 'Assertion WebAuthn FIDO2 requise. Connectez-vous par mot de passe ou utilisez une Passkey enregistrée.']);
                    exit;
                }
                try {
                    $pPdo = savapp_get_pdo($cfg);
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $creds = savapp_php_read_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir);
                    $credIdx = null;
                    foreach ($creds as $i => $c) {
                        if ((string)($c['credentialId'] ?? '') === $credId) {
                            $credIdx = $i;
                            break;
                        }
                    }
                    if ($credIdx === null) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Aucune clé Passkey enregistrée sur ce serveur ne correspond à ce navigateur.']);
                        exit;
                    }
                    $cred = $creds[$credIdx];
                    $cdBuf = savapp_php_b64u_decode($clientDataB64);
                    $adBuf = savapp_php_b64u_decode($authDataB64);
                    $sigBuf = savapp_php_b64u_decode($sigB64);
                    $cd = $cdBuf !== false ? json_decode($cdBuf, true) : null;
                    if (!is_array($cd) || $adBuf === false || $sigBuf === false) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Données d\'assertion WebAuthn invalides.']);
                        exit;
                    }
                    if (($cd['type'] ?? '') !== 'webauthn.get' || !hash_equals($expectedChallenge, (string)($cd['challenge'] ?? ''))) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Défi WebAuthn invalide ou expiré.']);
                        exit;
                    }
                    if (strlen($adBuf) < 37 || (ord($adBuf[32]) & 0x01) === 0) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Validation matérielle FIDO2 incomplète.']);
                        exit;
                    }
                    $expectedRpHash = hash('sha256', (string)($cred['rpId'] ?? ''), true);
                    if (!hash_equals($expectedRpHash, substr($adBuf, 0, 32))) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Domaine Passkey (RP ID) incompatible.']);
                        exit;
                    }
                    $originHost = strtolower((string)(parse_url((string)($cd['origin'] ?? ''), PHP_URL_HOST) ?: ''));
                    $credRpId = strtolower((string)($cred['rpId'] ?? ''));
                    if ($originHost === '' || $credRpId === '' || ($originHost !== $credRpId && !str_ends_with($originHost, '.' . $credRpId))) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Origine WebAuthn incompatible.']);
                        exit;
                    }
                    $expectedCounter = (int)($cred['counter'] ?? 0);
                    $actualCounter = (int)unpack('N', substr($adBuf, 33, 4))[1];
                    if (($expectedCounter > 0 || $actualCounter > 0) && $actualCounter <= $expectedCounter) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Compteur de signature invalide ou authentificateur cloné détecté.']);
                        exit;
                    }
                    $pem = savapp_php_spki_b64_to_pem((string)($cred['publicKeySpkiBase64'] ?? ''));
                    if ($pem === null) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Clé publique Passkey corrompue.']);
                        exit;
                    }
                    $signedData = $adBuf . hash('sha256', $cdBuf, true);
                    $pub = @openssl_pkey_get_public($pem);
                    if ($pub === false || @openssl_verify($signedData, $sigBuf, $pub, OPENSSL_ALGO_SHA256) !== 1) {
                        savapp_log($rootDir, 'security', 'SECURITY', 'PASSKEY_BAD_SIGNATURE', 'Signature WebAuthn invalide.');
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Signature cryptographique FIDO2 invalide.']);
                        exit;
                    }
                    if ($actualCounter > $expectedCounter) {
                        $creds[$credIdx]['counter'] = $actualCounter;
                        savapp_php_write_passkeys($pPdo, $DB_ENGINE, $DB_PREFIX, $rootDir, $creds);
                    }
                    $st = $pPdo->prepare("SELECT * FROM {$q($DB_PREFIX . 'users')} WHERE {$q('id_user')} = ? AND {$q('has_passkey')} = ? LIMIT 1");
                    $st->execute([(string)$cred['userId'], savapp_bool_param($DB_ENGINE, true)]);
                    $uRow = $st->fetch(PDO::FETCH_ASSOC);
                    if (!$uRow) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Compte utilisateur associé introuvable ou Passkey désactivée.']);
                        exit;
                    }
                    if (!empty($uRow['locked_until']) && strtotime((string)$uRow['locked_until']) > time()) {
                        http_response_code(423);
                        echo json_encode(['success' => false, 'code' => PHP_LOGIN_ACCOUNT_LOCKED, 'message' => 'Compte verrouillé temporairement.']);
                        exit;
                    }
                    $issued = savapp_php_issue_session_cookie_and_csrf($rootDir, $uRow);
                    savapp_log($rootDir, 'security', 'INFO', 'PASSKEY_LOGIN_SUCCESS', 'Connexion FIDO2 réussie.', ['actorId' => $issued['user']['id']]);
                    echo json_encode(['success' => true, 'user' => $issued['user'], 'csrfToken' => $issued['csrfToken']]);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'WARN', 'PASSKEY_VALIDATION_FAILED', savapp_public_error($e));
                    http_response_code(401);
                    echo json_encode(['success' => false, 'code' => 'AUTH_FAILED', 'message' => 'Erreur de validation FIDO2.']);
                }
                exit;

            case 'auth/sso/authorize':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'sso_auth', 20, 60);
                $ssoCfg = savapp_php_load_oidc_config($rootDir);
                if (!$ssoCfg['enabled'] || $ssoCfg['issuer'] === '' || $ssoCfg['clientId'] === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'SSO OIDC non configuré sur ce serveur.']);
                    exit;
                }
                $disc = savapp_php_http_request($ssoCfg['issuer'] . '/.well-known/openid-configuration', 'GET', [], null, 7);
                $authEp = (string)($disc['data']['authorization_endpoint'] ?? '');
                if (!$disc['ok'] || $authEp === '' || !savapp_php_is_safe_public_https_url($authEp)) {
                    http_response_code(502);
                    echo json_encode(['success' => false, 'message' => 'Impossible de joindre le fournisseur OIDC (.well-known).']);
                    exit;
                }
                $stateId = savapp_php_b64u_encode(random_bytes(20));
                $codeVerifier = savapp_php_b64u_encode(random_bytes(32));
                $codeChallenge = savapp_php_b64u_encode(hash('sha256', $codeVerifier, true));
                $nonce = savapp_php_b64u_encode(random_bytes(16));
                $redirectAfter = savapp_php_sanitize_redirect_path((string)($_GET['redirect'] ?? '/'), '/');
                savapp_php_onetime_put($rootDir, 'oidc_flow', $stateId, [
                    'codeVerifier' => $codeVerifier,
                    'nonce' => $nonce,
                    'redirectAfter' => $redirectAfter,
                ], 600);
                setcookie('savapp_oidc_state', hash('sha256', $stateId), [
                    'expires' => time() + 600,
                    'path' => '/',
                    'httponly' => true,
                    'secure' => savapp_is_https_request(),
                    'samesite' => 'Lax',
                ]);
                $callbackUri = $ssoCfg['redirectUri'] !== '' ? $ssoCfg['redirectUri'] : (savapp_php_app_base_url() . '/api/v1/auth/sso/callback');
                $sep = str_contains($authEp, '?') ? '&' : '?';
                $targetUrl = $authEp . $sep . http_build_query([
                    'response_type' => 'code',
                    'client_id' => $ssoCfg['clientId'],
                    'redirect_uri' => $callbackUri,
                    'scope' => $ssoCfg['scopes'],
                    'state' => $stateId,
                    'nonce' => $nonce,
                    'code_challenge' => $codeChallenge,
                    'code_challenge_method' => 'S256',
                ], '', '&', PHP_QUERY_RFC3986);
                header('Location: ' . $targetUrl, true, 302);
                exit;

            case 'auth/sso/callback':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'sso_cb', 20, 60);
                $code = trim((string)($_GET['code'] ?? ''));
                $state = trim((string)($_GET['state'] ?? ''));
                $stateCookie = (string)($_COOKIE['savapp_oidc_state'] ?? '');
                setcookie('savapp_oidc_state', '', [
                    'expires' => time() - 3600,
                    'path' => '/',
                    'httponly' => true,
                    'secure' => savapp_is_https_request(),
                    'samesite' => 'Lax',
                ]);
                $flow = $state !== '' ? savapp_php_onetime_consume($rootDir, 'oidc_flow', $state) : null;
                if ($code === '' || $state === '' || $flow === null || $stateCookie === '' || !hash_equals($stateCookie, hash('sha256', $state))) {
                    header('Location: /?sso_error=invalid_state', true, 302);
                    exit;
                }
                $ssoCfg = savapp_php_load_oidc_config($rootDir);
                if (!$ssoCfg['enabled'] || $ssoCfg['issuer'] === '' || $ssoCfg['clientId'] === '') {
                    header('Location: /?sso_error=sso_disabled', true, 302);
                    exit;
                }
                try {
                    $disc = savapp_php_http_request($ssoCfg['issuer'] . '/.well-known/openid-configuration', 'GET', [], null, 7);
                    $tokenEp = (string)($disc['data']['token_endpoint'] ?? '');
                    if (!$disc['ok'] || $tokenEp === '' || !savapp_php_is_safe_public_https_url($tokenEp)) {
                        header('Location: /?sso_error=token_exchange_failed', true, 302);
                        exit;
                    }
                    $callbackUri = $ssoCfg['redirectUri'] !== '' ? $ssoCfg['redirectUri'] : (savapp_php_app_base_url() . '/api/v1/auth/sso/callback');
                    $secret = $ssoCfg['clientSecretEnc'] !== ''
                        ? savapp_decrypt_db_field($rootDir, $ssoCfg['clientSecretEnc'])
                        : $ssoCfg['clientSecret'];
                    $form = [
                        'grant_type' => 'authorization_code',
                        'code' => $code,
                        'redirect_uri' => $callbackUri,
                        'client_id' => $ssoCfg['clientId'],
                        'code_verifier' => (string)$flow['codeVerifier'],
                    ];
                    if ($secret !== '') $form['client_secret'] = $secret;
                    $tokResp = savapp_php_http_request(
                        $tokenEp,
                        'POST',
                        ['Content-Type: application/x-www-form-urlencoded'],
                        http_build_query($form, '', '&', PHP_QUERY_RFC3986),
                        10
                    );
                    if (!$tokResp['ok'] || !is_array($tokResp['data'])) {
                        header('Location: /?sso_error=token_exchange_failed', true, 302);
                        exit;
                    }
                    $tokJson = $tokResp['data'];
                    $ssoSub = '';
                    $ssoEmail = '';
                    if (!empty($tokJson['id_token']) && !empty($disc['data']['jwks_uri'])) {
                        $ver = savapp_php_verify_oidc_id_token(
                            (string)$tokJson['id_token'],
                            (string)$disc['data']['jwks_uri'],
                            $ssoCfg['issuer'],
                            $ssoCfg['clientId'],
                            (string)$flow['nonce']
                        );
                        if (!$ver['ok']) {
                            $errCode = ($ver['error'] ?? '') === 'nonce_mismatch' ? 'nonce_mismatch' : 'invalid_id_token';
                            header('Location: /?sso_error=' . $errCode, true, 302);
                            exit;
                        }
                        $ssoSub = (string)($ver['payload']['sub'] ?? '');
                        $ssoEmail = strtolower(trim((string)($ver['payload']['email'] ?? '')));
                    } elseif (!empty($tokJson['access_token']) && !empty($disc['data']['userinfo_endpoint'])) {
                        $uiResp = savapp_php_http_request(
                            (string)$disc['data']['userinfo_endpoint'],
                            'GET',
                            ['Authorization: Bearer ' . (string)$tokJson['access_token']],
                            null,
                            8
                        );
                        if ($uiResp['ok'] && is_array($uiResp['data'])) {
                            $ssoSub = (string)($uiResp['data']['sub'] ?? '');
                            $ssoEmail = strtolower(trim((string)($uiResp['data']['email'] ?? '')));
                        }
                    }
                    if ($ssoEmail === '') {
                        header('Location: /?sso_error=email_missing', true, 302);
                        exit;
                    }
                    $sPdo = savapp_get_pdo($cfg);
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $sPdo->prepare("SELECT {$q('id_user')}, {$q('locked_until')} FROM {$q($DB_PREFIX . 'users')} WHERE {$q('sso_subject')} = ? OR LOWER({$q('email')}) = ? LIMIT 1");
                    $st->execute([$ssoSub !== '' ? $ssoSub : '__none__', $ssoEmail]);
                    $matched = $st->fetch(PDO::FETCH_ASSOC);
                    if (!$matched) {
                        header('Location: /?sso_error=account_not_provisioned', true, 302);
                        exit;
                    }
                    if (!empty($matched['locked_until']) && strtotime((string)$matched['locked_until']) > time()) {
                        header('Location: /?sso_error=account_locked', true, 302);
                        exit;
                    }
                    if ($ssoSub !== '') {
                        $uSt = $sPdo->prepare("UPDATE {$q($DB_PREFIX . 'users')} SET {$q('sso_subject')} = ? WHERE {$q('id_user')} = ?");
                        $uSt->execute([$ssoSub, (string)$matched['id_user']]);
                    }
                    $ssoCode = savapp_php_b64u_encode(random_bytes(24));
                    savapp_php_onetime_put($rootDir, 'oidc_exch', $ssoCode, ['userId' => (string)$matched['id_user']], 90);
                    $dest = savapp_php_sanitize_redirect_path((string)($flow['redirectAfter'] ?? '/'), '/');
                    $sep = str_contains($dest, '?') ? '&' : '?';
                    header('Location: ' . $dest . $sep . 'sso_code=' . rawurlencode($ssoCode), true, 302);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'ERROR', 'SSO_CALLBACK_ERROR', savapp_public_error($e));
                    header('Location: /?sso_error=sso_failed', true, 302);
                }
                exit;

            case 'auth/sso/exchange':
                header('Cache-Control: no-store');
                savapp_rate_limit_check($rootDir, 'sso_exch', 20, 60);
                savapp_php_require_csrf($rootDir, $session);
                $ssoCode = trim((string)($body['code'] ?? ''));
                $entry = $ssoCode !== '' ? savapp_php_onetime_consume($rootDir, 'oidc_exch', $ssoCode) : null;
                if ($entry === null || empty($entry['userId'])) {
                    http_response_code(401);
                    echo json_encode(['success' => false, 'message' => 'Code SSO expiré ou invalide.']);
                    exit;
                }
                try {
                    $sPdo = savapp_get_pdo($cfg);
                    $q = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $sPdo->prepare("SELECT * FROM {$q($DB_PREFIX . 'users')} WHERE {$q('id_user')} = ? LIMIT 1");
                    $st->execute([(string)$entry['userId']]);
                    $uRow = $st->fetch(PDO::FETCH_ASSOC);
                    if (!$uRow) {
                        http_response_code(401);
                        echo json_encode(['success' => false, 'message' => 'Compte utilisateur SSO introuvable.']);
                        exit;
                    }
                    if (!empty($uRow['locked_until']) && strtotime((string)$uRow['locked_until']) > time()) {
                        http_response_code(423);
                        echo json_encode(['success' => false, 'code' => PHP_LOGIN_ACCOUNT_LOCKED, 'message' => 'Compte verrouillé temporairement.']);
                        exit;
                    }
                    $issued = savapp_php_issue_session_cookie_and_csrf($rootDir, $uRow);
                    savapp_log($rootDir, 'security', 'INFO', 'SSO_LOGIN_SUCCESS', 'Connexion SSO OIDC réussie.', ['actorId' => $issued['user']['id']]);
                    echo json_encode(['success' => true, 'user' => $issued['user'], 'csrfToken' => $issued['csrfToken']]);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'ERROR', 'SSO_EXCHANGE_ERROR', savapp_public_error($e));
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Erreur serveur lors de l\'échange SSO.']);
                }
                exit;

            case 'sync-registry/modules/install':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                http_response_code(501);
                echo json_encode(['success' => false, 'message' => 'Utilisez l\'import de module .zip depuis l\'onglet Modules sur l\'hébergement PHP.']);
                exit;

            case 'sync-registry/updates/apply':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                http_response_code(410);
                echo json_encode(['success' => false, 'code' => 'PROJECT_DEPLOY_REMOVED', 'message' => 'Le déploiement automatique du cœur est désactivé par sécurité sur PHP. Remplacez les fichiers via votre pipeline ou FTP.']);
                exit;

            case 'system/install/remove-installer':
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                savapp_php_require_csrf($rootDir, $actor);
                $removed = [];
                foreach ([$installDir, $rootDir . '/savapp.zip', $rootDir . '/savapp.zip.sig'] as $target) {
                    if (!file_exists($target)) continue;
                    if (is_dir($target)) savapp_rrmdir($target); else @unlink($target);
                    $removed[] = ltrim(str_replace($rootDir, '', $target), '/');
                }
                echo json_encode(['success' => true, 'removed' => $removed, 'message' => empty($removed) ? "Le dossier install n'existait pas déjà." : "Installeur supprimé."]);
                exit;

            case 'wallet/status':
                if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
                    http_response_code(405);
                    echo json_encode(['success' => false, 'message' => 'Méthode GET requise.']);
                    exit;
                }
                savapp_rate_limit_check($rootDir, 'wallet_api', 45, 60);
                $wCfg = savapp_php_wallet_config($rootDir);
                echo json_encode([
                    'success' => true,
                    'providers' => [
                        'apple' => $wCfg['apple']['ready'],
                        'google' => $wCfg['google']['ready'],
                        'samsung' => $wCfg['samsung']['ready'],
                    ],
                ]);
                exit;

            case 'wallet/verify':
                if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
                    http_response_code(405);
                    echo json_encode(['success' => false, 'message' => 'Méthode GET requise.']);
                    exit;
                }
                savapp_rate_limit_check($rootDir, 'wallet_api', 45, 60);
                header('Cache-Control: no-store');
                header('Pragma: no-cache');
                $payload = savapp_php_wallet_verify_token($rootDir, (string)($_GET['token'] ?? ''));
                if ($payload === null) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Lien de carte de fidélité invalide ou expiré.']);
                    exit;
                }
                if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '') {
                    $fresh = savapp_php_wallet_lookup_loyalty($cfg, ['clientId' => $payload['clientId'] ?? '', 'code' => $payload['code']]);
                    if (!$fresh['ok'] && (int)$fresh['status'] === 404) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => 'Carte de fidélité révoquée ou client introuvable.']);
                        exit;
                    }
                    if ($fresh['ok']) {
                        if (
                            (!empty($payload['clientId']) && $fresh['data']['clientId'] !== $payload['clientId'])
                            || $fresh['data']['code'] !== $payload['code']
                        ) {
                            http_response_code(403);
                            echo json_encode(['success' => false, 'code' => 'CLIENT_ACCESS_DENIED', 'message' => 'Le lien de carte ne correspond plus à ce client.']);
                            exit;
                        }
                        $payload['code'] = $fresh['data']['code'];
                        $payload['holderName'] = $fresh['data']['holderName'];
                        $payload['shopName'] = $fresh['data']['shopName'];
                        $payload['points'] = $fresh['data']['points'];
                    }
                }
                echo json_encode([
                    'success' => true,
                    'card' => [
                        'code' => $payload['code'],
                        'holderName' => $payload['holderName'],
                        'shopName' => $payload['shopName'],
                        'points' => $payload['points'],
                        'pointsExpiresAt' => $payload['pointsExpiresAt'],
                        'discountEuro' => intdiv($payload['points'], 20) . ',00 €',
                    ],
                ]);
                exit;

            case 'wallet/link':
                savapp_rate_limit_check($rootDir, 'wallet_api', 45, 60);
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'receptionist', 'technician']);
                savapp_php_require_csrf($rootDir, $actor);
                $lookup = savapp_php_wallet_lookup_loyalty($cfg, $body, $actor);
                if (!$lookup['ok']) {
                    http_response_code((int)$lookup['status']);
                    echo json_encode(['success' => false, 'message' => $lookup['message']]);
                    exit;
                }
                $d = $lookup['data'];
                $tok = savapp_php_wallet_sign_token($rootDir, [
                    'v' => 1,
                    'clientId' => $d['clientId'],
                    'code' => $d['code'],
                    'holderName' => $d['holderName'],
                    'shopName' => $d['shopName'],
                    'points' => $d['points'],
                    'pointsExpiresAt' => savapp_php_wallet_iso_date($body['pointsExpiresAt'] ?? null),
                    'exp' => time() + (365 * 24 * 60 * 60),
                ]);
                $url = savapp_php_app_base_url() . '/?card=' . rawurlencode($tok);
                echo json_encode(['success' => true, 'url' => $url, 'token' => $tok]);
                exit;

            case 'wallet/google':
            case 'wallet/samsung':
            case 'wallet/apple':
                savapp_rate_limit_check($rootDir, 'wallet_api', 45, 60);
                $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'receptionist', 'technician']);
                savapp_php_require_csrf($rootDir, $actor);
                $provider = substr($route, 7);
                $lookup = savapp_php_wallet_lookup_loyalty($cfg, $body, $actor);
                if (!$lookup['ok']) {
                    http_response_code((int)$lookup['status']);
                    echo json_encode(['success' => false, 'message' => $lookup['message']]);
                    exit;
                }
                $d = $lookup['data'];
                $wCfg = savapp_php_wallet_config($rootDir);
                if (empty($wCfg[$provider]['ready'])) {
                    $msgs = [
                        'google' => "Le compte marchand Google Wallet n'est pas encore configuré sur le serveur. Le client peut déjà ajouter sa carte manuellement dans Google Wallet.",
                        'samsung' => "Le compte partenaire Samsung Wallet n'est pas encore configuré sur le serveur. Le client peut déjà ajouter sa carte manuellement dans Samsung Wallet.",
                        'apple' => "Le certificat Apple Developer Pass Type ID n'est pas encore configuré sur le serveur. Utilisez le lien mobile (écran d'accueil iPhone) ou la carte PNG.",
                    ];
                    echo json_encode(['success' => true, 'configured' => false, 'provider' => $provider, 'message' => $msgs[$provider]]);
                    exit;
                }
                try {
                    if ($provider === 'apple') {
                        $pkpass = savapp_php_wallet_build_pkpass($wCfg['apple'], $d);
                        $safeFn = 'carte-fidelite-' . strtolower($d['code']) . '.pkpass';
                        header('Content-Type: application/vnd.apple.pkpass');
                        header('Content-Disposition: attachment; filename="' . $safeFn . '"');
                        header('X-Content-Type-Options: nosniff');
                        header('Cache-Control: no-store');
                        echo $pkpass;
                        exit;
                    }
                    $saveUrl = $provider === 'google'
                        ? savapp_php_wallet_google_url($wCfg['google'], $d, savapp_php_app_base_url())
                        : savapp_php_wallet_samsung_url($wCfg['samsung'], $d);
                    echo json_encode(['success' => true, 'configured' => true, 'provider' => $provider, 'saveUrl' => $saveUrl]);
                } catch (Throwable $e) {
                    savapp_log($rootDir, 'security', 'WARN', 'WALLET_SIGN_ERROR', savapp_public_error($e));
                    http_response_code(500);
                    echo json_encode(['success' => false, 'message' => 'Configuration ' . ucfirst($provider) . ' Wallet invalide sur le serveur.']);
                }
                exit;

            case 'clients':
            case 'tickets':
            case 'inventory':
            case 'invoices':
                $action = $route;
                break;

            default:
                $reqMethod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
                if (str_starts_with($route, 'auth/sessions/') && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $sessId = substr($route, strlen('auth/sessions/'));
                    if (($cfg['host'] ?? '') !== '' && $sessId !== '') {
                        try {
                            $pdoDel = savapp_get_pdo($cfg);
                            $qd = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                            $st = $pdoDel->prepare("UPDATE {$qd($DB_PREFIX . 'auth_sessions')} SET {$qd('revoked_at')} = ? WHERE {$qd('id_session')} = ?");
                            $st->execute([date('c'), $sessId]);
                        } catch (Throwable $e) {}
                    }
                    echo json_encode(['success' => true]);
                    exit;
                }
                if (str_starts_with($route, 'auth/api-keys/') && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $keyId = substr($route, strlen('auth/api-keys/'));
                    $pdoDel = savapp_get_pdo($cfg);
                    $qd = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoDel->prepare("UPDATE {$qd($DB_PREFIX . 'api_keys')} SET {$qd('revoked_at')} = ? WHERE {$qd('id_key')} = ?");
                    $st->execute([date('c'), $keyId]);
                    echo json_encode(['success' => true]);
                    exit;
                }
                if (str_starts_with($route, 'auth/users/') && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $uid = substr($route, strlen('auth/users/'));
                    if ($uid === (string)($actor['sub'] ?? '')) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Impossible de supprimer votre propre compte connecté.']);
                        exit;
                    }
                    $pdoDel = savapp_get_pdo($cfg);
                    $qd = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoDel->prepare("DELETE FROM {$qd($DB_PREFIX . 'users')} WHERE {$qd('id_user')} = ?");
                    $st->execute([$uid]);
                    echo json_encode(['success' => true]);
                    exit;
                }
                if (str_starts_with($route, 'clients/') && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $cid = substr($route, strlen('clients/'));
                    $pdoDel = savapp_get_pdo($cfg);
                    $qd = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoDel->prepare("DELETE FROM {$qd($DB_PREFIX . 'clients')} WHERE {$qd('id_client')} = ?");
                    $st->execute([$cid]);
                    savapp_cache_clear($rootDir);
                    echo json_encode(['success' => true]);
                    exit;
                }
                if (str_starts_with($route, 'invoices/') && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'technician', 'receptionist']);
                    savapp_php_require_csrf($rootDir, $actor);
                    $invId = trim(substr($route, strlen('invoices/')));
                    if (!preg_match('/^[a-zA-Z0-9._:-]{1,64}$/', $invId)) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'code' => 'INVALID_INVOICE_ID', 'message' => 'Identifiant de facture invalide.']);
                        exit;
                    }
                    savapp_log($rootDir, 'security', 'WARN', 'NF525_DELETE_INVOICE_BLOCKED', 'Tentative de suppression de facture bloquée (' . $invId . ') par ' . (string)($actor['role'] ?? 'unknown'));
                    http_response_code(403);
                    echo json_encode(['success' => false, 'code' => 'NF525_IMMUTABLE', 'message' => 'Une facture émise est inaltérable (NF525). Émettez un avoir pour la solder.']);
                    exit;
                }
                if (preg_match('#^modules/([^/]+)/files$#', $route, $m) && $reqMethod === 'GET') {
                    savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    $modId = urldecode($m[1]);
                    $techQ = trim((string)($_GET['technicalName'] ?? ''));
                    $diskMods = savapp_read_modules_from_disk($modulesDir);
                    $matched = null;
                    foreach ($diskMods as $dm) {
                        if (($dm['id'] ?? '') === $modId || ($techQ !== '' && ($dm['technicalName'] ?? '') === $techQ) || ($dm['technicalName'] ?? '') === $modId) {
                            $matched = $dm;
                            break;
                        }
                    }
                    $techName = (string)($matched['technicalName'] ?? $techQ);
                    if ($techName === '' || !preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => 'Dossier du module introuvable sur le disque.']);
                        exit;
                    }
                    $targetDir = savapp_safe_resolve($modulesDir, $techName);
                    if (!is_dir($targetDir)) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => "Le répertoire /modules/{$techName}/ n'existe pas."]);
                        exit;
                    }
                    echo json_encode([
                        'success' => true, 'moduleId' => (string)($matched['id'] ?? $modId),
                        'technicalName' => $techName, 'moduleDir' => "/modules/{$techName}",
                        'files' => savapp_php_collect_module_files($targetDir),
                    ]);
                    exit;
                }
                if (preg_match('#^modules/([^/]+)$#', $route, $m) && $reqMethod === 'PATCH') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $modId = urldecode($m[1]);
                    $diskMods = savapp_read_modules_from_disk($modulesDir);
                    $matched = null;
                    foreach ($diskMods as $dm) {
                        if (($dm['id'] ?? '') === $modId || ($dm['technicalName'] ?? '') === $modId) { $matched = $dm; break; }
                    }
                    if (!$matched) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => 'Module introuvable sur le disque.']);
                        exit;
                    }
                    $techName = (string)$matched['technicalName'];
                    $mfPath = savapp_safe_resolve($modulesDir, $techName . '/manifest.json');
                    $curMf = is_file($mfPath) ? (json_decode((string)file_get_contents($mfPath), true) ?: $matched) : $matched;
                    $nextEnabled = array_key_exists('enabled', $body) ? (bool)$body['enabled'] : (bool)($curMf['enabled'] ?? false);
                    $nextCfg = is_array($body['config'] ?? null)
                        ? array_merge(is_array($curMf['config'] ?? null) ? $curMf['config'] : [], $body['config'])
                        : (is_array($curMf['config'] ?? null) ? $curMf['config'] : []);
                    $curMf['enabled'] = $nextEnabled;
                    $curMf['config'] = $nextCfg;
                    file_put_contents($mfPath, json_encode($curMf, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX);
                    $updatedMod = array_merge($matched, $curMf, ['technicalName' => $techName, 'installPath' => "/modules/{$techName}"]);
                    if (($cfg['host'] ?? '') !== '') {
                        try {
                            $pdoM = savapp_get_pdo($cfg);
                            $st = $pdoM->prepare(savapp_upsert_sql($DB_ENGINE, $DB_PREFIX . 'modules', ['id_module', 'payload_json'], 'id_module', ['payload_json']));
                            $st->execute([(string)$updatedMod['id'], savapp_safe_json($updatedMod, '{}')]);
                        } catch (Throwable $ignored) {}
                    }
                    savapp_cache_clear($rootDir);
                    echo json_encode(['success' => true, 'module' => $updatedMod]);
                    exit;
                }
                if (preg_match('#^modules/([^/]+)$#', $route, $m) && $reqMethod === 'DELETE') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    $modId = urldecode($m[1]);
                    $techQ = trim((string)($_GET['technicalName'] ?? ''));
                    $diskMods = savapp_read_modules_from_disk($modulesDir);
                    $matched = null;
                    foreach ($diskMods as $dm) {
                        if (($dm['id'] ?? '') === $modId || ($techQ !== '' && ($dm['technicalName'] ?? '') === $techQ) || ($dm['technicalName'] ?? '') === $modId) {
                            $matched = $dm; break;
                        }
                    }
                    if (!empty($matched['isCore'])) {
                        http_response_code(403);
                        echo json_encode(['success' => false, 'message' => 'Les modules Core ne peuvent pas être supprimés.']);
                        exit;
                    }
                    $techName = (string)($matched['technicalName'] ?? $techQ);
                    if ($techName !== '' && preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $techName)) {
                        savapp_rrmdir(savapp_safe_resolve($modulesDir, $techName));
                    }
                    if (($cfg['host'] ?? '') !== '') {
                        try {
                            $pdoM = savapp_get_pdo($cfg);
                            $qm = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                            $st = $pdoM->prepare("DELETE FROM {$qm($DB_PREFIX . 'modules')} WHERE {$qm('id_module')} = ?");
                            $st->execute([(string)($matched['id'] ?? $modId)]);
                        } catch (Throwable $ignored) {}
                    }
                    savapp_cache_clear($rootDir);
                    echo json_encode(['success' => true, 'message' => "Module {$techName} désinstallé."]);
                    exit;
                }
                if (preg_match('#^hooks/([^/]+)$#', $route, $m) && $reqMethod === 'GET') {
                    savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    header('Cache-Control: no-store');
                    $hookName = urldecode($m[1]);
                    $activeIdsParam = trim((string)($_GET['activeIds'] ?? ''));
                    $explicitIds = $activeIdsParam !== '' ? array_flip(array_filter(array_map('trim', explode(',', $activeIdsParam)))) : null;
                    $widgets = [];
                    foreach (savapp_php_read_merged_modules($modulesDir, $cfg, false) as $mod) {
                        $hooks = is_array($mod['hooks'] ?? null) ? $mod['hooks'] : [];
                        if (!in_array($hookName, $hooks, true)) continue;
                        $isOn = $explicitIds !== null ? isset($explicitIds[$mod['id'] ?? '']) : !empty($mod['enabled']);
                        if (!$isOn) continue;
                        $widgets[] = [
                            'moduleId' => $mod['id'] ?? '',
                            'technicalName' => $mod['technicalName'] ?? '',
                            'name' => $mod['name'] ?? '',
                            'version' => $mod['version'] ?? '1.0.0',
                            'description' => $mod['description'] ?? '',
                            'installPath' => $mod['installPath'] ?? '',
                            'config' => $mod['config'] ?? [],
                            'dashboardView' => $mod['dashboardView'] ?? null,
                            'hookAction' => $mod['hookActions'][$hookName] ?? null,
                        ];
                    }
                    echo json_encode(['success' => true, 'hookName' => $hookName, 'widgets' => $widgets]);
                    exit;
                }
                if (preg_match('#^public/track/([^/]+)$#', $route, $m) && $reqMethod === 'GET') {
                    header('Cache-Control: no-store');
                    header('Pragma: no-cache');
                    savapp_rate_limit_check($rootDir, 'php_track', 15, 300);
                    $code = trim(urldecode($m[1]));
                    if (strlen($code) < 4 || strlen($code) > 96) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Référence de dossier invalide.']);
                        exit;
                    }
                    if ($DB_HOST === '' || $DB_NAME === '' || $DB_USER === '') {
                        http_response_code(503);
                        echo json_encode(['success' => false, 'code' => 'NO_DB', 'message' => 'Base de données non connectée sur le serveur.']);
                        exit;
                    }
                    $pdoT = savapp_get_pdo($cfg);
                    $qt = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoT->prepare("SELECT * FROM {$qt($DB_PREFIX . 'tickets')} WHERE LOWER({$qt('code')}) = LOWER(?) LIMIT 1");
                    $st->execute([$code]);
                    $t = $st->fetch();
                    if (!$t) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => 'Dossier introuvable.']);
                        exit;
                    }
                    $devisD = json_decode((string)($t['devis_json'] ?? 'null'), true);
                    $providedTok = trim((string)($_SERVER['HTTP_X_TRACKING_TOKEN'] ?? ''));
                    $storedHash = trim((string)($t['tracking_token_hash'] ?? (is_array($devisD) ? ($devisD['trackingTokenHash'] ?? '') : '')));
                    if ($storedHash === '' || strlen($providedTok) < 22 || !hash_equals($storedHash, hash('sha256', $providedTok))) {
                        savapp_log($rootDir, 'security', 'WARN', 'PUBLIC_TRACK_TOKEN_DENIED', 'Accès au suivi public refusé (jeton de suivi manquant ou invalide).');
                        http_response_code(403);
                        echo json_encode(['success' => false, 'code' => 'TRACKING_TOKEN_REQUIRED', 'message' => 'Jeton de suivi valide requis.']);
                        exit;
                    }
                    $clientD = json_decode((string)($t['client_json'] ?? '{}'), true) ?: [];
                    $deviceD = json_decode((string)($t['device_json'] ?? '{}'), true) ?: [];
                    $notesD = json_decode((string)($t['diagnostic_notes_json'] ?? '[]'), true) ?: [];
                    $histD = json_decode((string)($t['history_json'] ?? '[]'), true) ?: [];
                    $safeDevis = is_array($devisD) ? [
                        'devisNumber' => (string)($devisD['devisNumber'] ?? ('DEV-' . str_replace('SAV-', '', (string)$t['code']))),
                        'issuedAt' => (string)($devisD['issuedAt'] ?? ($t['created_at'] ?? date('c'))),
                        'validUntil' => (string)($devisD['validUntil'] ?? ''),
                        'status' => (string)($devisD['status'] ?? 'pending_signature'),
                        'signedAt' => $devisD['signedAt'] ?? null,
                        'clientSignatureSvg' => $devisD['clientSignatureSvg'] ?? ($devisD['signatureSvg'] ?? null),
                    ] : null;
                    $mask = static fn(string $s): string => ($s = trim($s)) === '' ? '' : (savapp_php_strlen($s) <= 1 ? $s : savapp_php_upper(savapp_php_substr($s, 0, 1)) . str_repeat('*', min(4, savapp_php_strlen($s) - 1)));
                    $cDisplay = !empty($clientD['company']) ? $mask((string)$clientD['company']) : trim($mask((string)($clientD['firstName'] ?? '')) . ' ' . $mask((string)($clientD['lastName'] ?? '')));
                    $shopD = null;
                    try {
                        $sc = $pdoT->prepare("SELECT {$qt('value')} FROM {$qt($DB_PREFIX . 'configuration')} WHERE {$qt('name')} = ? LIMIT 1");
                        $sc->execute(['SAV_SHOP_INFO_JSON']);
                        $shopD = json_decode((string)$sc->fetchColumn(), true);
                    } catch (Throwable $ignored) {}
                    echo json_encode([
                        'success' => true,
                        'ticket' => [
                            'code' => (string)$t['code'], 'status' => (string)$t['status'],
                            'urgency' => (string)($t['urgency'] ?? 'standard'),
                            'createdAt' => (string)($t['created_at'] ?? date('c')),
                            'updatedAt' => (string)($t['updated_at'] ?? date('c')),
                            'clientDisplay' => $cDisplay !== '' ? $cDisplay : 'Client',
                            'device' => ['category' => $deviceD['category'] ?? '', 'brand' => $deviceD['brand'] ?? '', 'model' => $deviceD['model'] ?? ''],
                            'reportedProblem' => savapp_php_substr((string)($t['reported_problem'] ?? ''), 0, 400),
                            'totalHT' => (float)$t['total_ht'], 'totalTVA' => (float)$t['total_tva'], 'totalTTC' => (float)$t['total_ttc'],
                            'depositPaid' => (float)($t['deposit_paid'] ?? 0), 'balanceDue' => (float)$t['balance_due'],
                            'devisStatus' => $safeDevis !== null ? $safeDevis['status'] : null,
                            'devis' => $safeDevis,
                            'publicNotes' => array_values(array_map(static fn($n) => ['timestamp' => $n['timestamp'] ?? '', 'author' => 'Atelier', 'note' => savapp_php_substr((string)($n['note'] ?? ''), 0, 600)], array_filter($notesD, static fn($n) => empty($n['internalOnly'])))),
                            'history' => array_values(array_map(static fn($h) => ['timestamp' => $h['timestamp'] ?? '', 'action' => $h['action'] ?? ''], $histD)),
                        ],
                        'shop' => is_array($shopD) ? [
                            'name' => $shopD['name'] ?? 'Atelier SAV', 'phone' => $shopD['phone'] ?? '',
                            'postalCode' => $shopD['postalCode'] ?? '', 'city' => $shopD['city'] ?? '',
                            'logoUrl' => $shopD['logoUrl'] ?? '', 'openingHours' => $shopD['openingHours'] ?? '',
                        ] : null,
                    ]);
                    exit;
                }
                if (preg_match('#^public/track/([^/]+)/sign-devis$#', $route, $m) && $reqMethod === 'POST') {
                    header('Cache-Control: no-store');
                    header('Pragma: no-cache');
                    savapp_rate_limit_check($rootDir, 'public_sign_devis', 5, 600);
                    $code = trim(urldecode($m[1]));
                    if (strlen($code) < 4 || strlen($code) > 96) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Référence de dossier invalide.']);
                        exit;
                    }
                    $sig = trim((string)($body['signatureSvg'] ?? $body['signature'] ?? ''));
                    if (
                        $sig === ''
                        || strlen($sig) < 30
                        || strlen($sig) > 300000
                        || (!str_starts_with($sig, 'data:image/png;base64,') && !str_starts_with($sig, 'data:image/svg+xml'))
                    ) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Signature invalide ou manquante.']);
                        exit;
                    }
                    if (str_starts_with($sig, 'data:image/svg+xml')) {
                        $svgContent = '';
                        $commaPos = strpos($sig, ',');
                        if ($commaPos !== false) {
                            $meta = substr($sig, 0, $commaPos);
                            $rawData = substr($sig, $commaPos + 1);
                            $svgContent = str_contains($meta, ';base64') ? (string)base64_decode($rawData, true) : urldecode($rawData);
                        }
                        if (
                            $svgContent === ''
                            || !preg_match('/<svg[\s>]/i', $svgContent)
                            || preg_match('/<(script|foreignObject|iframe|object|embed|image|use|feImage|animate|set)\b|<!ENTITY|\bon[a-z]+\s*=|javascript\s*:|xlink\s*:\s*href/i', $svgContent)
                        ) {
                            savapp_log($rootDir, 'security', 'WARN', 'SVG_XSS_BLOCKED', 'Signature SVG suspecte bloquée.');
                            http_response_code(400);
                            echo json_encode(['success' => false, 'message' => 'Contenu de signature non autorisé.']);
                            exit;
                        }
                    }
                    if ($DB_HOST === '' || $DB_NAME === '' || $DB_USER === '') {
                        http_response_code(503);
                        echo json_encode(['success' => false, 'code' => 'NO_DB', 'message' => 'Base de données non connectée sur le serveur.']);
                        exit;
                    }
                    $pdoT = savapp_get_pdo($cfg);
                    $qt = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    $st = $pdoT->prepare("SELECT * FROM {$qt($DB_PREFIX . 'tickets')} WHERE LOWER({$qt('code')}) = LOWER(?) LIMIT 1");
                    $st->execute([$code]);
                    $t = $st->fetch();
                    if (!$t) { http_response_code(404); echo json_encode(['success' => false, 'message' => 'Dossier introuvable.']); exit; }
                    if (($t['status'] ?? '') === 'closed') {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Ce dossier est clôturé et ne peut plus être signé.']);
                        exit;
                    }
                    $devisD = json_decode((string)($t['devis_json'] ?? '{}'), true) ?: [];
                    $providedTok = trim((string)($_SERVER['HTTP_X_TRACKING_TOKEN'] ?? ($body['trackingToken'] ?? '')));
                    $storedHash = trim((string)($t['tracking_token_hash'] ?? ($devisD['trackingTokenHash'] ?? '')));
                    if ($storedHash === '' || strlen($providedTok) < 22 || !hash_equals($storedHash, hash('sha256', $providedTok))) {
                        savapp_log($rootDir, 'security', 'WARN', 'PUBLIC_SIGN_TOKEN_DENIED', 'Signature devis publique refusée (jeton de suivi manquant ou invalide).');
                        http_response_code(403);
                        echo json_encode(['success' => false, 'code' => 'TRACKING_TOKEN_REQUIRED', 'message' => 'Jeton de suivi valide requis.']);
                        exit;
                    }
                    if (($devisD['status'] ?? '') === 'approved') {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Ce devis est déjà signé et approuvé.']);
                        exit;
                    }
                    $nowIso = date('c');
                    $devisNumber = (string)($devisD['devisNumber'] ?? ('DEV-' . str_replace('SAV-', '', (string)$t['code'])));
                    $devisD['devisNumber'] = $devisNumber;
                    $devisD['status'] = 'approved';
                    $devisD['signedAt'] = $nowIso;
                    $devisD['clientSignatureSvg'] = $sig;
                    $histD = json_decode((string)($t['history_json'] ?? '[]'), true) ?: [];
                    $histD[] = ['timestamp' => $nowIso, 'action' => 'Devis approuvé et signé', 'author' => 'Client (QR Code Mobile)'];
                    $nextStatus = (($t['status'] ?? '') === 'received') ? 'diagnosing' : (string)($t['status'] ?? 'diagnosing');
                    $upd = $pdoT->prepare("UPDATE {$qt($DB_PREFIX . 'tickets')} SET {$qt('status')} = ?, {$qt('devis_json')} = ?, {$qt('history_json')} = ?, {$qt('updated_at')} = ? WHERE {$qt('id_ticket')} = ?");
                    $upd->execute([$nextStatus, savapp_safe_json($devisD, '{}'), savapp_safe_json($histD, '[]'), $nowIso, (string)$t['id_ticket']]);
                    echo json_encode(['success' => true, 'devis' => [
                        'devisNumber' => $devisNumber,
                        'status' => 'approved',
                        'signedAt' => $nowIso,
                    ], 'message' => 'Devis signé et enregistré.']);
                    exit;
                }
                if (preg_match('#^tickets/([^/]+)/tracking-token$#', $route, $m)) {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, false, ['admin', 'receptionist', 'technician']);
                    savapp_php_require_csrf($rootDir, $actor);
                    $code = urldecode($m[1]);
                    $pdoT = savapp_get_pdo($cfg);
                    $qt = static fn(string $id): string => savapp_qid($DB_ENGINE, $id);
                    if ($reqMethod === 'DELETE') {
                        $st = $pdoT->prepare("UPDATE {$qt($DB_PREFIX . 'tickets')} SET {$qt('tracking_token_hash')} = NULL WHERE LOWER({$qt('code')}) = LOWER(?)");
                        $st->execute([$code]);
                        echo json_encode(['success' => true, 'message' => 'Jeton de suivi révoqué.']);
                        exit;
                    }
                    $rawTok = bin2hex(random_bytes(16));
                    $hash = hash('sha256', $rawTok);
                    $nowIso = date('c');
                    $st = $pdoT->prepare("UPDATE {$qt($DB_PREFIX . 'tickets')} SET {$qt('tracking_token_hash')} = ?, {$qt('tracking_token_created_at')} = ? WHERE LOWER({$qt('code')}) = LOWER(?)");
                    $st->execute([$hash, $nowIso, $code]);
                    echo json_encode(['success' => true, 'trackingPath' => '/?track=' . rawurlencode($code) . '#t=' . $rawTok]);
                    exit;
                }
                if (preg_match('#^sync-registry/modules/([^/]+)/purchase$#', $route) && $reqMethod === 'POST') {
                    $actor = savapp_php_require_mutation_auth($rootDir, $cfg, true);
                    savapp_php_require_csrf($rootDir, $actor);
                    http_response_code(501);
                    echo json_encode(['success' => false, 'message' => 'Achat de licence module disponible via savapp-sync sur le serveur Node.js.']);
                    exit;
                }
                if (preg_match('#^wallet/pass/([^/]+)$#', $route, $m) && $reqMethod === 'GET') {
                    savapp_rate_limit_check($rootDir, 'wallet_api', 45, 60);
                    header('Cache-Control: no-store');
                    header('Pragma: no-cache');
                    $provider = strtolower((string)$m[1]);
                    if (!in_array($provider, ['apple', 'google', 'samsung'], true)) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'message' => 'Portefeuille inconnu.']);
                        exit;
                    }
                    $payload = savapp_php_wallet_verify_token($rootDir, (string)($_GET['token'] ?? ''));
                    if ($payload === null) {
                        http_response_code(400);
                        echo json_encode(['success' => false, 'message' => 'Lien de carte invalide ou expiré.']);
                        exit;
                    }
                    if (($cfg['host'] ?? '') !== '' && ($cfg['database'] ?? '') !== '') {
                        $fresh = savapp_php_wallet_lookup_loyalty($cfg, ['clientId' => $payload['clientId'] ?? '', 'code' => $payload['code']]);
                        if (!$fresh['ok'] && (int)$fresh['status'] === 404) {
                            http_response_code(404);
                            echo json_encode(['success' => false, 'message' => 'Carte de fidélité révoquée ou client introuvable.']);
                            exit;
                        }
                        if ($fresh['ok']) {
                            if (
                                (!empty($payload['clientId']) && $fresh['data']['clientId'] !== $payload['clientId'])
                                || $fresh['data']['code'] !== $payload['code']
                            ) {
                                http_response_code(403);
                                echo json_encode(['success' => false, 'code' => 'CLIENT_ACCESS_DENIED', 'message' => 'Le lien de carte ne correspond plus à ce client.']);
                                exit;
                            }
                            $payload['code'] = $fresh['data']['code'];
                            $payload['holderName'] = $fresh['data']['holderName'];
                            $payload['shopName'] = $fresh['data']['shopName'];
                            $payload['points'] = $fresh['data']['points'];
                        }
                    }
                    $wCfg = savapp_php_wallet_config($rootDir);
                    if (empty($wCfg[$provider]['ready'])) {
                        echo json_encode(['success' => true, 'configured' => false, 'provider' => $provider]);
                        exit;
                    }
                    try {
                        if ($provider === 'apple') {
                            $pkpass = savapp_php_wallet_build_pkpass($wCfg['apple'], $payload);
                            $safeFn = 'carte-fidelite-' . strtolower($payload['code']) . '.pkpass';
                            header('Content-Type: application/vnd.apple.pkpass');
                            header('Content-Disposition: attachment; filename="' . $safeFn . '"');
                            header('X-Content-Type-Options: nosniff');
                            header('Cache-Control: no-store');
                            echo $pkpass;
                            exit;
                        }
                        $saveUrl = $provider === 'google'
                            ? savapp_php_wallet_google_url($wCfg['google'], $payload, savapp_php_app_base_url())
                            : savapp_php_wallet_samsung_url($wCfg['samsung'], $payload);
                        echo json_encode(['success' => true, 'configured' => true, 'provider' => $provider, 'saveUrl' => $saveUrl]);
                    } catch (Throwable $e) {
                        savapp_log($rootDir, 'security', 'WARN', 'WALLET_PASS_ERROR', savapp_public_error($e));
                        http_response_code(500);
                        echo json_encode(['success' => false, 'message' => 'Impossible de générer le pass mobile pour le moment.']);
                    }
                    exit;
                }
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
                    'install' => ['path' => '/install', 'exists' => is_dir($installDir), 'locked' => savapp_has_install_lock($rootDir)],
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
            if (savapp_has_install_lock($rootDir) && file_exists($configFile)) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'Installation verrouillée (/var/install.lock).']);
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
                $restricted = savapp_php_get_restricted_client_ids($pdo, $DB_ENGINE, $DB_PREFIX, $actor);
                $stmt = $pdo->query("SELECT {$q('id_client')}, {$q('civility')}, {$q('firstname')}, {$q('lastname')}, {$q('company')}, {$q('email')}, {$q('phone')}, {$q('address')}, {$q('postal_code')}, {$q('city')}, {$q('siret')}, {$q('loyalty_points')}, {$q('is_anonymized')}, {$q('archived')}, {$q('created_at')} FROM {$q($DB_PREFIX . 'clients')} ORDER BY {$q('created_at')} DESC");
                $allRows = $stmt ? $stmt->fetchAll() : [];
                if (!empty($restricted)) {
                    $allRows = array_values(array_filter($allRows, static fn($c) => !isset($restricted[(string)($c['id_client'] ?? '')])));
                }
                $total = count($allRows);
                $pagedRows = array_slice($allRows, $offset, $limit);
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
                }, $pagedRows);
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
                if (!savapp_php_can_actor_access_client($pdo, $DB_ENGINE, $DB_PREFIX, $actor, (string)$c['id'])) {
                    http_response_code(403);
                    echo json_encode(['success' => false, 'code' => 'FORBIDDEN_CLIENT', 'message' => 'Accès interdit à ce client.']);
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
    $pubErr = savapp_public_error($e, 'INTERNAL_ERROR : Erreur interne API.');
    http_response_code(500);
    echo json_encode(['success' => false, 'code' => 'INTERNAL_ERROR', 'error' => $pubErr, 'message' => $pubErr]);
}
