<?php
/**
 * ============================================================================
 * SAV.IO Enterprise - Noyau PHP Partagé (/classes/SavioCore.php)
 * ============================================================================
 * Centralise sans duplication :
 * - En-têtes HTTP de sécurité & compression Gzip
 * - Chargement /config/settings.inc.php & connexion PDO sécurisée
 * - Moteur de cache /var/cache/ & journaux rotatifs /var/logs/
 * - Anti brute-force par IP, vérification Bearer/CSRF & rôles
 * - Extraction ZIP sécurisée via /var/unpack/ (anti Zip-Slip & symlinks)
 * ============================================================================
 */

declare(strict_types=1);

function savio_send_security_headers(bool $isJson = true): void {
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com");
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(self), microphone=(), geolocation=()');
    header('X-SAVIO-NF525-Compliance: STRICT-ENFORCED');
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
    if ($isJson) {
        header('Content-Type: application/json; charset=UTF-8');
        if (!headers_sent() && extension_loaded('zlib') && !ini_get('zlib.output_compression')) {
            @ob_start('ob_gzhandler');
        }
    }
}

function savio_handle_same_origin_cors(): void {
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
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, X-SAVIO-CONFIG');
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(200);
        exit;
    }
}

function savio_client_ip(): string {
    $fwd = (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
    if ($fwd !== '') {
        return trim(explode(',', $fwd)[0]);
    }
    return (string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
}

function savio_log(string $rootDir, string $channel, string $level, string $action, string $details, array $meta = []): void {
    $logsDir = $rootDir . '/var/logs';
    if (!is_dir($logsDir)) {
        @mkdir($logsDir, 0775, true);
    }
    $file = $logsDir . '/' . preg_replace('/[^a-z]/', '', strtolower($channel)) . '.log';
    if (file_exists($file) && filesize($file) > 2 * 1024 * 1024) {
        @rename($file, $file . '.1');
    }
    $safeDetails = preg_replace('/(password|passwd|secret|token|authorization)["\']?\s*[:=]\s*["\']?[^"\'\s,}]+/i', '$1=[MASQUÉ]', $details) ?? $details;
    $entry = [
        'id' => 'php_log_' . time() . '_' . bin2hex(random_bytes(3)),
        'timestamp' => date('c'),
        'level' => $level,
        'channel' => $channel,
        'action' => $action,
        'actorId' => $meta['actorId'] ?? null,
        'actorRole' => $meta['actorRole'] ?? null,
        'ip' => $meta['ip'] ?? savio_client_ip(),
        'status' => $meta['status'] ?? ($level === 'SECURITY' || $level === 'ERROR' ? 'blocked' : 'ok'),
        'details' => substr($safeDetails, 0, 800),
    ];
    @file_put_contents($file, json_encode($entry, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
}

function savio_rate_limit_check(string $rootDir, string $bucket, int $maxRequests, int $windowSec): void {
    $dir = $rootDir . '/var/cache/ratelimit';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    $ip = savio_client_ip();
    $file = $dir . '/' . hash('sha256', $bucket . ':' . $ip) . '.json';
    $now = time();
    $hits = [];
    if (file_exists($file)) {
        $decoded = json_decode((string)@file_get_contents($file), true);
        if (is_array($decoded)) {
            $hits = array_values(array_filter($decoded, static fn($ts) => is_int($ts) && ($now - $ts) < $windowSec));
        }
    }
    $hits[] = $now;
    @file_put_contents($file, json_encode($hits), LOCK_EX);
    if (count($hits) > $maxRequests) {
        savio_log($rootDir, 'security', 'SECURITY', 'PHP_RATE_LIMIT', "Seuil anti brute-force dépassé ({$bucket})", ['ip' => $ip, 'status' => 'blocked']);
        header('Retry-After: ' . $windowSec);
        http_response_code(429);
        echo json_encode(['success' => false, 'code' => 'RATE_LIMITED', 'error' => "Trop de requêtes. Réessayez dans {$windowSec}s."]);
        exit;
    }
}

function savio_cache_get(string $rootDir, string $namespace, string $key): mixed {
    $env = 'prod';
    $path = $rootDir . "/var/cache/{$env}/" . preg_replace('/[^a-z0-9_-]/i', '_', $namespace) . '/' . hash('sha256', $key) . '.json';
    if (!file_exists($path)) return null;
    $data = json_decode((string)@file_get_contents($path), true);
    if (!is_array($data) || !isset($data['expiresAt']) || (int)$data['expiresAt'] < time() * 1000) {
        @unlink($path);
        return null;
    }
    return $data['payload'] ?? null;
}

function savio_cache_set(string $rootDir, string $namespace, string $key, mixed $payload, int $ttlSec = 60): void {
    $env = 'prod';
    $dir = $rootDir . "/var/cache/{$env}/" . preg_replace('/[^a-z0-9_-]/i', '_', $namespace);
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    $path = $dir . '/' . hash('sha256', $key) . '.json';
    $envelope = [
        'key' => $key,
        'namespace' => $namespace,
        'createdAt' => time() * 1000,
        'expiresAt' => (time() + max(5, $ttlSec)) * 1000,
        'payload' => $payload,
    ];
    @file_put_contents($path, json_encode($envelope, JSON_UNESCAPED_UNICODE), LOCK_EX);
}

function savio_cache_clear(string $rootDir): int {
    $cacheRoot = $rootDir . '/var/cache';
    if (!is_dir($cacheRoot)) return 0;
    $count = 0;
    $iter = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($cacheRoot, RecursiveDirectoryIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($iter as $file) {
        if ($file->isFile() && $file->getExtension() === 'json') {
            @unlink($file->getPathname());
            $count++;
        }
    }
    return $count;
}

function savio_validate_db_host(string $host, int $port = 3306): void {
    $clean = strtolower(trim(trim($host), '[]'));
    if ($clean === '') return;
    if (
        $clean === '0.0.0.0' ||
        $clean === '::' ||
        $clean === '::0' ||
        $clean === 'metadata.google.internal' ||
        $clean === 'metadata.goog' ||
        $clean === '169.254.169.254' ||
        $clean === '100.100.100.200' ||
        str_starts_with($clean, '169.254.') ||
        str_starts_with($clean, 'fe80:') ||
        str_contains($clean, "\0") ||
        preg_match('/[\s\/@\\\\]/', $clean)
    ) {
        throw new RuntimeException('Hôte SQL refusé pour des raisons de sécurité réseau.');
    }
    if ($port < 1 || $port > 65535) {
        throw new RuntimeException('Port SQL invalide (1–65535).');
    }
}

function savio_resolve_php_secret(string $rootDir): string {
    $envSecret = trim((string)getenv('SESSION_SECRET'));
    if (strlen($envSecret) >= 16) return $envSecret;
    $configFile = $rootDir . '/config/settings.inc.php';
    if (file_exists($configFile)) {
        include_once $configFile;
        if (defined('_SAVIO_SECRET_') && strlen((string)_SAVIO_SECRET_) >= 16) {
            return (string)_SAVIO_SECRET_;
        }
    }
    return '';
}

function savio_issue_bearer_token(string $rootDir, array $user): string {
    $secret = savio_resolve_php_secret($rootDir);
    if ($secret === '') {
        throw new RuntimeException('Clé de signature _SAVIO_SECRET_ non configurée.');
    }
    $nowMs = (int)(microtime(true) * 1000);
    $payloadArr = [
        'sub' => (string)($user['id'] ?? ''),
        'email' => (string)($user['email'] ?? ''),
        'role' => (string)($user['role'] ?? 'technician'),
        'iat' => $nowMs,
        'exp' => $nowMs + (7 * 24 * 60 * 60 * 1000),
    ];
    $payloadB64 = rtrim(strtr(base64_encode((string)json_encode($payloadArr)), '+/', '-_'), '=');
    $sigRaw = hash_hmac('sha256', $payloadB64, $secret, true);
    $sigB64 = rtrim(strtr(base64_encode($sigRaw), '+/', '-_'), '=');
    return $payloadB64 . '.' . $sigB64;
}

function savio_issue_csrf_token(string $rootDir, string $subject = 'same-origin'): string {
    $secret = savio_resolve_php_secret($rootDir);
    if ($secret === '') {
        $secret = hash('sha256', __DIR__ . '|' . ($_SERVER['HTTP_HOST'] ?? 'localhost'));
    }
    $ts = (string)(int)(microtime(true) * 1000);
    $nonce = bin2hex(random_bytes(8));
    $mode = str_starts_with($subject, 'usr:') ? 'u' : 's';
    $eff = $mode === 's' ? 'same-origin' : $subject;
    $body = "{$ts}.{$nonce}.{$mode}";
    $sigRaw = hash_hmac('sha256', "{$eff}:{$body}", $secret, true);
    $sig = rtrim(strtr(base64_encode($sigRaw), '+/', '-_'), '=');
    return "{$body}.{$sig}";
}

function savio_verify_csrf_token_php(string $rootDir, string $token, ?array $session = null): bool {
    $parts = explode('.', trim($token));
    if (count($parts) !== 4) return false;
    [$tsStr, $nonce, $mode, $sig] = $parts;
    $ts = (float)$tsStr;
    if ($ts <= 0 || ((microtime(true) * 1000) - $ts) > (12 * 60 * 60 * 1000)) return false;
    $secret = savio_resolve_php_secret($rootDir);
    if ($secret === '') {
        $secret = hash('sha256', __DIR__ . '|' . ($_SERVER['HTTP_HOST'] ?? 'localhost'));
    }
    if ($mode === 'u') {
        if (!$session || empty($session['sub'])) return false;
        $eff = 'usr:' . $session['sub'];
    } elseif ($mode === 's') {
        $origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
        $host = strtolower(explode(':', (string)($_SERVER['HTTP_HOST'] ?? ''))[0]);
        if ($origin !== '' && $host !== '') {
            $originHost = strtolower((string)parse_url($origin, PHP_URL_HOST));
            if ($originHost !== $host) return false;
        }
        $eff = 'same-origin';
    } else {
        return false;
    }
    $expectedRaw = hash_hmac('sha256', "{$eff}:{$tsStr}.{$nonce}.{$mode}", $secret, true);
    $expected = rtrim(strtr(base64_encode($expectedRaw), '+/', '-_'), '=');
    return hash_equals($expected, $sig);
}

function savio_verify_bearer_token(string $rootDir, string $token): ?array {
    $parts = explode('.', trim($token));
    if (count($parts) !== 2) return null;
    [$payloadB64, $sigB64] = $parts;
    if ($payloadB64 === '' || $sigB64 === '') return null;
    $secret = savio_resolve_php_secret($rootDir);
    if ($secret === '') return null;
    $expectedRaw = hash_hmac('sha256', $payloadB64, $secret, true);
    $expectedB64 = rtrim(strtr(base64_encode($expectedRaw), '+/', '-_'), '=');
    if (!hash_equals($expectedB64, $sigB64)) {
        return null;
    }
    $decoded = base64_decode(strtr($payloadB64, '-_', '+/'), true);
    if ($decoded === false) return null;
    $payload = json_decode($decoded, true);
    if (!is_array($payload) || empty($payload['sub']) || empty($payload['exp']) || ($payload['exp'] / 1000) < time()) {
        return null;
    }
    return $payload;
}

function savio_hash_password_argon2id(string $password): string {
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    $options = defined('PASSWORD_ARGON2ID')
        ? ['memory_cost' => 65536, 'time_cost' => 3, 'threads' => 1]
        : [];
    return password_hash($password, $algo, $options);
}

function savio_needs_password_rehash_argon2id(string $storedHash): bool {
    if ($storedHash === '') return false;
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    return password_needs_rehash($storedHash, $algo);
}

function savio_derive_db_cipher_key(string $rootDir): string {
    $secret = savio_resolve_php_secret($rootDir);
    if ($secret === '') {
        throw new RuntimeException('Clé de chiffrement serveur manquante.');
    }
    return hash_hkdf('sha256', $secret, 32, 'savio-pii-and-secrets-v1', 'savio-db-aes256gcm-salt');
}

function savio_encrypt_db_field(string $rootDir, string $plaintext): string {
    if ($plaintext === '') return '';
    if (str_starts_with($plaintext, 'enc:xchacha20:') || str_starts_with($plaintext, 'enc:aes256gcm:')) {
        return $plaintext;
    }
    $key = savio_derive_db_cipher_key($rootDir);
    if (function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_encrypt')) {
        $nonce = random_bytes(SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
        $cipher = sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($plaintext, '', $nonce, $key);
        return 'enc:xchacha20:' .
            rtrim(strtr(base64_encode($nonce), '+/', '-_'), '=') . '.' .
            rtrim(strtr(base64_encode($cipher), '+/', '-_'), '=');
    }
    $iv = random_bytes(12);
    $tag = '';
    $encrypted = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    if ($encrypted === false || $tag === '') {
        throw new RuntimeException('Échec du chiffrement AES-256-GCM.');
    }
    return 'enc:aes256gcm:' .
        rtrim(strtr(base64_encode($iv), '+/', '-_'), '=') . '.' .
        rtrim(strtr(base64_encode($tag), '+/', '-_'), '=') . '.' .
        rtrim(strtr(base64_encode($encrypted), '+/', '-_'), '=');
}

function savio_decrypt_db_field(string $rootDir, string $encoded): string {
    if ($encoded === '') return '';
    $key = savio_derive_db_cipher_key($rootDir);
    $b64UrlDecode = static function (string $val): string|false {
        $pad = strlen($val) % 4;
        if ($pad > 0) $val .= str_repeat('=', 4 - $pad);
        return base64_decode(strtr($val, '-_', '+/'), true);
    };
    if (str_starts_with($encoded, 'enc:xchacha20:') && function_exists('sodium_crypto_aead_xchacha20poly1305_ietf_decrypt')) {
        $parts = explode('.', substr($encoded, strlen('enc:xchacha20:')));
        if (count($parts) !== 2) return $encoded;
        $nonce = $b64UrlDecode($parts[0]);
        $cipher = $b64UrlDecode($parts[1]);
        if ($nonce === false || $cipher === false) return $encoded;
        $plain = sodium_crypto_aead_xchacha20poly1305_ietf_decrypt($cipher, '', $nonce, $key);
        return $plain !== false ? $plain : $encoded;
    }
    if (str_starts_with($encoded, 'enc:aes256gcm:')) {
        $parts = explode('.', substr($encoded, strlen('enc:aes256gcm:')));
        if (count($parts) !== 3) return $encoded;
        $iv = $b64UrlDecode($parts[0]);
        $tag = $b64UrlDecode($parts[1]);
        $data = $b64UrlDecode($parts[2]);
        if ($iv === false || $tag === false || $data === false) return $encoded;
        $plain = openssl_decrypt($data, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        return $plain !== false ? $plain : $encoded;
    }
    return $encoded;
}

function savio_verify_hmac_sha512_antireplay(
    string $rootDir,
    string $rawBody,
    string $signatureHeader,
    string $timestampHeader,
    string $nonceHeader,
    string $secret,
    int $maxAgeSec = 300
): array {
    $nowSec = time();
    if (!ctype_digit(trim($timestampHeader))) {
        return ['valid' => false, 'code' => 'TIMESTAMP_MISSING', 'message' => 'Horodatage absent ou invalide.'];
    }
    $ts = (int)trim($timestampHeader);
    if (($nowSec - $ts) > $maxAgeSec || ($ts - $nowSec) > 60) {
        return ['valid' => false, 'code' => 'REPLAY_TIMESTAMP_EXPIRED', 'message' => 'Requête expirée (> 5 minutes).'];
    }
    $nonce = trim($nonceHeader);
    if (strlen($nonce) < 8 || strlen($nonce) > 128) {
        return ['valid' => false, 'code' => 'NONCE_MISSING', 'message' => 'Identifiant unique manquant.'];
    }

    $replayDir = $rootDir . '/var/cache/webhook_nonces';
    if (!is_dir($replayDir)) @mkdir($replayDir, 0775, true);
    $nonceFile = $replayDir . '/' . hash('sha256', $nonce) . '.lock';
    if (file_exists($nonceFile) && ((int)@file_get_contents($nonceFile)) > $nowSec) {
        return ['valid' => false, 'code' => 'REPLAY_ATTACK_DETECTED', 'message' => 'Attaque par rejeu bloquée.'];
    }

    $sigHex = str_starts_with($signatureHeader, 'sha512=') ? substr($signatureHeader, 7) : $signatureHeader;
    if (!preg_match('/^[a-f0-9]{128}$/i', $sigHex)) {
        return ['valid' => false, 'code' => 'WEBHOOK_SIGNATURE_INVALID', 'message' => 'Signature HMAC-SHA512 invalide.'];
    }
    $expected = hash_hmac('sha512', "{$ts}.{$nonce}.{$rawBody}", $secret);
    if (!hash_equals(strtolower($expected), strtolower($sigHex))) {
        return ['valid' => false, 'code' => 'WEBHOOK_SIGNATURE_INVALID', 'message' => 'Signature HMAC-SHA512 invalide.'];
    }
    @file_put_contents($nonceFile, (string)($nowSec + $maxAgeSec), LOCK_EX);
    return ['valid' => true, 'timestamp' => $ts, 'nonce' => $nonce];
}

function savio_load_db_config(string $rootDir): array {
    $configFile = $rootDir . '/config/settings.inc.php';
    $cfg = ['host' => '', 'port' => 3306, 'database' => '', 'username' => '', 'password' => '', 'prefix' => 'sav_', 'configFileExists' => file_exists($configFile)];
    if ($cfg['configFileExists']) {
        include_once $configFile;
        if (defined('_DB_SERVER_')) $cfg['host'] = (string)_DB_SERVER_;
        if (defined('_DB_PORT_'))   $cfg['port'] = (int)_DB_PORT_;
        if (defined('_DB_NAME_'))   $cfg['database'] = (string)_DB_NAME_;
        if (defined('_DB_USER_'))   $cfg['username'] = (string)_DB_USER_;
        if (defined('_DB_PASSWD_')) $cfg['password'] = (string)_DB_PASSWD_;
        if (defined('_DB_PREFIX_')) $cfg['prefix'] = (string)_DB_PREFIX_;
    } elseif (!empty($_SERVER['HTTP_X_SAVIO_CONFIG'])) {
        $dyn = json_decode((string)$_SERVER['HTTP_X_SAVIO_CONFIG'], true);
        if (is_array($dyn)) {
            if (!empty($dyn['host']))     $cfg['host'] = (string)$dyn['host'];
            if (!empty($dyn['port']))     $cfg['port'] = (int)$dyn['port'];
            if (!empty($dyn['database'])) $cfg['database'] = (string)$dyn['database'];
            if (!empty($dyn['username'])) $cfg['username'] = (string)$dyn['username'];
            if (isset($dyn['password']))  $cfg['password'] = (string)$dyn['password'];
            if (!empty($dyn['prefix']))   $cfg['prefix'] = (string)$dyn['prefix'];
        }
    }
    if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $cfg['prefix'])) {
        throw new RuntimeException('Préfixe de table invalide.');
    }
    savio_validate_db_host($cfg['host'], (int)$cfg['port']);
    return $cfg;
}

function savio_get_pdo(array $cfg): PDO {
    if ($cfg['host'] === '' || $cfg['database'] === '' || $cfg['username'] === '') {
        throw new RuntimeException('Identifiants MySQL non configurés.');
    }
    savio_validate_db_host((string)$cfg['host'], (int)$cfg['port']);
    $dsn = "mysql:host={$cfg['host']};port={$cfg['port']};dbname={$cfg['database']};charset=utf8mb4";
    return new PDO($dsn, $cfg['username'], $cfg['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function savio_sanitize_rel_path(string $raw): string {
    $norm = str_replace('\\', '/', $raw);
    $norm = preg_replace('#^(\./)+#', '', $norm) ?? $norm;
    if ($norm === '' || str_contains($norm, "\0") || str_starts_with($norm, '/') || preg_match('/^[a-zA-Z]:/', $norm)) {
        throw new RuntimeException("Chemin d'archive dangereux : {$raw}");
    }
    $parts = array_values(array_filter(explode('/', $norm), static fn($p) => $p !== ''));
    foreach ($parts as $seg) {
        if ($seg === '..' || $seg === '.' || $seg === '.git' || $seg === 'node_modules' || (str_starts_with($seg, '.env') && $seg !== '.env.example')) {
            throw new RuntimeException("Segment interdit dans l'archive : {$raw}");
        }
    }
    return implode('/', $parts);
}

function savio_safe_resolve(string $baseDir, string $relPath): string {
    if (!is_dir($baseDir)) {
        mkdir($baseDir, 0775, true);
    }
    $realBase = realpath($baseDir);
    if ($realBase === false) {
        throw new RuntimeException('Répertoire de base introuvable.');
    }
    $target = $realBase . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relPath);
    $normTarget = str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $target);
    if ($normTarget !== $realBase && !str_starts_with($normTarget, $realBase . DIRECTORY_SEPARATOR)) {
        throw new RuntimeException("Traversée de chemin refusée : {$relPath}");
    }
    return $normTarget;
}

function savio_extract_to_unpack(string $zipPath, string $stagingDir, int $maxFiles, int $maxBytes): array {
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('Extension PHP ZipArchive (ext-zip) manquante.');
    }
    $zip = new ZipArchive();
    if ($zip->open($zipPath) !== true) {
        throw new RuntimeException("Impossible d'ouvrir le fichier .zip.");
    }
    if ($zip->numFiles === 0 || $zip->numFiles > $maxFiles) {
        $zip->close();
        throw new RuntimeException('Nombre de fichiers invalide dans le .zip.');
    }
    if (!is_dir($stagingDir)) mkdir($stagingDir, 0775, true);

    $totalSize = 0;
    $extracted = [];
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $stat = $zip->statIndex($i);
        $extAttr = (int)($stat['external_attributes'] ?? 0);
        if ((($extAttr >> 16) & 0170000) === 0120000) {
            $zip->close();
            throw new RuntimeException('Les liens symboliques ne sont pas autorisés dans le ZIP.');
        }
        $entryName = (string)($stat['name'] ?? '');
        $size = max(0, (int)($stat['size'] ?? 0));
        $totalSize += $size;
        if ($totalSize > $maxBytes) {
            $zip->close();
            throw new RuntimeException('Taille décompressée maximale dépassée.');
        }
        if (str_ends_with(str_replace('\\', '/', $entryName), '/')) {
            $dirRel = savio_sanitize_rel_path(rtrim($entryName, '/\\'));
            if ($dirRel !== '') savio_safe_resolve($stagingDir, $dirRel);
            continue;
        }
        $rel = savio_sanitize_rel_path($entryName);
        if ($rel === '') continue;
        $dest = savio_safe_resolve($stagingDir, $rel);
        if (!is_dir(dirname($dest))) mkdir(dirname($dest), 0775, true);
        $stream = $zip->getStream($entryName);
        if ($stream === false) continue;
        $out = fopen($dest, 'wb');
        if ($out !== false) {
            stream_copy_to_stream($stream, $out);
            fclose($out);
            $extracted[] = $rel;
        }
        fclose($stream);
    }
    $zip->close();
    return $extracted;
}

function savio_rrmdir(string $dir): void {
    if (!is_dir($dir)) return;
    $items = scandir($dir);
    if ($items === false) return;
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $path = $dir . DIRECTORY_SEPARATOR . $item;
        is_dir($path) ? savio_rrmdir($path) : @unlink($path);
    }
    @rmdir($dir);
}

function savio_read_modules_from_disk(string $modulesDir): array {
    if (!is_dir($modulesDir)) return [];
    $out = [];
    $dirs = scandir($modulesDir);
    if ($dirs === false) return [];
    foreach ($dirs as $d) {
        if ($d === '.' || $d === '..' || !preg_match('/^[a-zA-Z][a-zA-Z0-9_-]{1,48}$/', $d)) continue;
        $manifest = $modulesDir . DIRECTORY_SEPARATOR . $d . DIRECTORY_SEPARATOR . 'manifest.json';
        if (!file_exists($manifest)) continue;
        $decoded = json_decode((string)file_get_contents($manifest), true);
        if (is_array($decoded) && !empty($decoded['id']) && !empty($decoded['name'])) {
            $decoded['technicalName'] = $decoded['technicalName'] ?? $d;
            $decoded['installPath'] = "/modules/{$d}";
            $out[] = $decoded;
        }
    }
    return $out;
}
