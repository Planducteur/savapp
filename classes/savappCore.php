<?php
/**
 * ============================================================================
 * sav.app Enterprise - Noyau PHP Partagé (/classes/savappCore.php)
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

function savapp_send_security_headers(bool $isJson = true): void {
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('Cross-Origin-Resource-Policy: same-origin');
    header('X-Permitted-Cross-Domain-Policies: none');
    header('X-XSS-Protection: 0');
    $frameAncestors = getenv('savapp_STRICT_FRAME_SELF') === 'false'
        ? "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com"
        : "frame-ancestors 'self'";
    header("Content-Security-Policy: default-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; script-src 'self' https://fonts.googleapis.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://recherche-entreprises.api.gouv.fr; {$frameAncestors}");
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(self), microphone=(), geolocation=()');
    header('X-savapp-NF525-Compliance: STRICT-ENFORCED');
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

function savapp_handle_same_origin_cors(): void {
    $requestOrigin = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
    $allowlistRaw = trim((string)getenv('savapp_CORS_ALLOWED_ORIGINS'));
    if ($requestOrigin !== '' && $allowlistRaw !== '') {
        $allowed = array_filter(array_map('trim', explode(',', $allowlistRaw)));
        if (in_array($requestOrigin, $allowed, true)) {
            header('Access-Control-Allow-Origin: ' . $requestOrigin);
            header('Access-Control-Allow-Credentials: true');
            header('Vary: Origin');
        }
    }
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    $allowDynCfg = getenv('savapp_ALLOW_DYNAMIC_DB_CONFIG') === 'true';
    $allowedHeaders = $allowDynCfg
        ? 'Content-Type, Authorization, X-CSRF-Token, X-savapp-CONFIG'
        : 'Content-Type, Authorization, X-CSRF-Token';
    header('Access-Control-Allow-Headers: ' . $allowedHeaders);
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(200);
        exit;
    }
}

function savapp_public_error(Throwable $e, string $fallback = 'INTERNAL_ERROR : Erreur interne du serveur.'): string {
    $debug = getenv('savapp_DEBUG') === 'true';
    $isProd = strtolower((string)(getenv('NODE_ENV') ?: getenv('APP_ENV') ?: 'production')) === 'production';
    $override = getenv('savapp_ALLOW_UNSAFE_PROD_OVERRIDE') === 'true';
    if ($debug && (!$isProd || $override)) {
        return $e->getMessage();
    }
    return $fallback;
}

function savapp_redact_module_config_secrets(mixed $config, bool $isAdmin): array {
    if (!is_array($config)) return [];
    if ($isAdmin) return $config;
    $out = [];
    foreach ($config as $k => $v) {
        if (preg_match('/secret|token|apikey|api_key|password|privatekey|webhooksecret|clientsecret/i', (string)$k)) {
            $out[$k] = '';
            if (!empty($v)) {
                $out[$k . '_configured'] = true;
            }
        } elseif (is_array($v) && array_keys($v) !== range(0, count($v) - 1)) {
            $out[$k] = savapp_redact_module_config_secrets($v, false);
        } else {
            $out[$k] = $v;
        }
    }
    return $out;
}

function savapp_redact_modules_list(array $modules, bool $isAdmin): array {
    if ($isAdmin) return $modules;
    return array_values(array_map(static function ($m) {
        if (!is_array($m)) return $m;
        $m['config'] = savapp_redact_module_config_secrets($m['config'] ?? [], false);
        return $m;
    }, $modules));
}

function savapp_is_allowed_module_extension(string $relPath, ?bool $allowPhp = null): bool {
    $allowPhp = $allowPhp ?? (getenv('savapp_ALLOW_PHP_MODULES') === 'true');
    $ext = strtolower((string)pathinfo($relPath, PATHINFO_EXTENSION));
    if ($ext === '') return false;
    $allowed = ['json', 'js', 'mjs', 'ts', 'tsx', 'css', 'html', 'md', 'txt', 'svg', 'png', 'jpg', 'jpeg', 'webp', 'xml'];
    if ($allowPhp) {
        $allowed[] = 'php';
    }
    return in_array($ext, $allowed, true);
}

function savapp_can_actor_access_ticket(?array $actor, array $ticket): bool {
    if (!$actor) return false;
    $role = (string)($actor['role'] ?? '');
    if ($role === 'admin' || $role === 'receptionist') return true;
    if ($role === 'technician') {
        $assignedId = $ticket['assignedTechnicianId'] ?? $ticket['assigned_technician_id'] ?? null;
        return $assignedId === null || $assignedId === '' || (string)$assignedId === (string)($actor['sub'] ?? '');
    }
    return false;
}

function savapp_redact_client_for_actor(?array $actor, array $client): array {
    $role = (string)($actor['role'] ?? '');
    if ($role === 'admin' || $role === 'receptionist') return $client;
    unset($client['internalNotes'], $client['internal_notes'], $client['loyaltyHistory'], $client['documents'], $client['extra_json']);
    return $client;
}

function savapp_redact_ticket_for_actor(?array $actor, array $ticket): array {
    $role = (string)($actor['role'] ?? '');
    if ($role === 'admin' || $role === 'receptionist') return $ticket;
    if (isset($ticket['client']) && is_array($ticket['client'])) {
        $ticket['client'] = savapp_redact_client_for_actor($actor, $ticket['client']);
    }
    return $ticket;
}

function savapp_redact_full_state_for_actor(?array $actor, array $state): array {
    $role = (string)($actor['role'] ?? '');
    if ($role === 'admin') return $state;
    $actorId = (string)($actor['sub'] ?? '');
    $state['users'] = array_values(array_map(static function ($u) use ($actorId) {
        return [
            'id' => $u['id'] ?? '',
            'name' => $u['name'] ?? '',
            'email' => $u['email'] ?? '',
            'role' => $u['role'] ?? '',
            'title' => $u['title'] ?? '',
            'phone' => ((string)($u['id'] ?? '') === $actorId) ? ($u['phone'] ?? '') : '',
            'hasPasskey' => (bool)($u['hasPasskey'] ?? false),
            'has2FA' => (bool)($u['has2FA'] ?? false),
            'createdAt' => $u['createdAt'] ?? '',
        ];
    }, $state['users'] ?? []));
    $state['clients'] = array_values(array_map(static fn($c) => savapp_redact_client_for_actor($actor, $c), $state['clients'] ?? []));
    $state['tickets'] = array_values(array_map(
        static fn($t) => savapp_redact_ticket_for_actor($actor, $t),
        array_filter($state['tickets'] ?? [], static fn($t) => is_array($t) && savapp_can_actor_access_ticket($actor, $t))
    ));
    if (isset($state['tiimeConfig']) && is_array($state['tiimeConfig'])) {
        $state['tiimeConfig']['configured'] = !empty($state['tiimeConfig']['apiKey']);
        $state['tiimeConfig']['apiKey'] = '';
    }
    return $state;
}

function savapp_sanitize_client_dto(array $input): array {
    $civility = (string)($input['civility'] ?? 'M.');
    if (!in_array($civility, ['M.', 'Mme', 'Autre', 'Société'], true)) {
        $civility = 'M.';
    }
    $firstName = mb_substr(trim((string)($input['firstName'] ?? '')), 0, 128);
    $lastName = mb_substr(trim((string)($input['lastName'] ?? '')), 0, 128);
    $company = isset($input['company']) ? mb_substr(trim((string)$input['company']), 0, 191) : null;
    if ($firstName === '' && $lastName === '' && ($company === null || $company === '')) {
        throw new InvalidArgumentException('Nom, prénom ou société requis.');
    }
    $email = mb_substr(strtolower(trim((string)($input['email'] ?? ''))), 0, 191);
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Adresse e-mail client invalide.');
    }
    $id = trim((string)($input['id'] ?? ('cli_' . bin2hex(random_bytes(6)))));
    if (!preg_match('/^[a-zA-Z0-9_-]{3,64}$/', $id)) {
        throw new InvalidArgumentException('Identifiant client invalide.');
    }
    $siret = isset($input['siret']) && trim((string)$input['siret']) !== ''
        ? preg_replace('/\s+/', '', (string)$input['siret'])
        : null;
    if ($siret !== null && !preg_match('/^[0-9]{9,14}$/', $siret)) {
        throw new InvalidArgumentException('Numéro SIRET/SIREN invalide.');
    }
    return [
        'id' => $id,
        'civility' => $civility,
        'firstName' => $firstName,
        'lastName' => $lastName,
        'company' => $company !== '' ? $company : null,
        'email' => $email,
        'phone' => mb_substr(trim((string)($input['phone'] ?? '')), 0, 64),
        'address' => mb_substr(trim((string)($input['address'] ?? '')), 0, 1000),
        'postalCode' => isset($input['postalCode']) ? mb_substr(trim((string)$input['postalCode']), 0, 32) : null,
        'city' => isset($input['city']) ? mb_substr(trim((string)$input['city']), 0, 128) : null,
        'siret' => $siret,
        'loyaltyPoints' => max(0, (int)($input['loyaltyPoints'] ?? 0)),
        'anonymized' => !empty($input['anonymized']) ? 1 : 0,
    ];
}

function savapp_client_ip(): string {
    $remoteAddr = trim((string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'));
    $trustedRaw = trim((string)(getenv('savapp_TRUSTED_PROXIES') ?: ''));
    if ($trustedRaw !== '' && $remoteAddr !== '') {
        $trustedProxies = array_filter(array_map('trim', explode(',', $trustedRaw)));
        if (in_array($remoteAddr, $trustedProxies, true)) {
            $fwd = (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
            if ($fwd !== '') {
                $candidate = trim(explode(',', $fwd)[0]);
                if (filter_var($candidate, FILTER_VALIDATE_IP) !== false) {
                    return $candidate;
                }
            }
        }
    }
    return $remoteAddr !== '' ? $remoteAddr : '127.0.0.1';
}

function savapp_log(string $rootDir, string $channel, string $level, string $action, string $details, array $meta = []): void {
    $logsDir = $rootDir . '/var/logs';
    if (!is_dir($logsDir)) {
        @mkdir($logsDir, 0775, true);
    }
    $file = $logsDir . '/' . preg_replace('/[^a-z]/', '', strtolower($channel)) . '.log';
    $maxBackups = 3;
    $maxAgeSec = 30 * 24 * 60 * 60;
    $now = time();
    for ($i = 1; $i <= $maxBackups; $i++) {
        $cand = $file . '.' . $i;
        if (file_exists($cand) && ($now - @filemtime($cand)) > $maxAgeSec) {
            @unlink($cand);
        }
    }
    if (file_exists($file) && filesize($file) > 2 * 1024 * 1024) {
        $oldest = $file . '.' . $maxBackups;
        if (file_exists($oldest)) @unlink($oldest);
        for ($i = $maxBackups - 1; $i >= 1; $i--) {
            $src = $file . '.' . $i;
            if (file_exists($src)) @rename($src, $file . '.' . ($i + 1));
        }
        @rename($file, $file . '.1');
    }
    $safeDetails = preg_replace('/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/i', '[CLÉ PRIVÉE MASQUÉE]', $details) ?? $details;
    $safeDetails = preg_replace('/\b(Bearer)\s+[A-Za-z0-9\-._~+\/]+=*/i', '$1 [MASQUÉ]', $safeDetails) ?? $safeDetails;
    $safeDetails = preg_replace('/(password|passwd|secret|token|authorization|api[-_]?key|set-cookie|cookie|x-csrf-token|x-install-token|x-tracking-token)["\']?\s*[:=]\s*["\']?[^"\'\s,;&}]+/i', '$1=[MASQUÉ]', $safeDetails) ?? $safeDetails;
    $safeDetails = preg_replace('/([#?&](?:reset_token|magic_token|token|t)=)[^&\s"\'#]+/i', '$1[MASQUÉ]', $safeDetails) ?? $safeDetails;
    $entry = [
        'id' => 'php_log_' . time() . '_' . bin2hex(random_bytes(3)),
        'timestamp' => date('c'),
        'level' => $level,
        'channel' => $channel,
        'action' => $action,
        'actorId' => $meta['actorId'] ?? null,
        'actorRole' => $meta['actorRole'] ?? null,
        'ip' => $meta['ip'] ?? savapp_client_ip(),
        'status' => $meta['status'] ?? ($level === 'SECURITY' || $level === 'ERROR' ? 'blocked' : 'ok'),
        'details' => substr($safeDetails, 0, 800),
    ];
    @file_put_contents($file, json_encode($entry, JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX);
}

function savapp_rate_limit_check(string $rootDir, string $bucket, int $maxRequests, int $windowSec): void {
    $dir = $rootDir . '/var/cache/ratelimit';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    $ip = savapp_client_ip();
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
        savapp_log($rootDir, 'security', 'SECURITY', 'PHP_RATE_LIMIT', "Seuil anti brute-force dépassé ({$bucket})", ['ip' => $ip, 'status' => 'blocked']);
        header('Retry-After: ' . $windowSec);
        http_response_code(429);
        echo json_encode(['success' => false, 'code' => 'RATE_LIMITED', 'error' => "Trop de requêtes. Réessayez dans {$windowSec}s."]);
        exit;
    }
}

function savapp_cache_get(string $rootDir, string $namespace, string $key): mixed {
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

function savapp_cache_set(string $rootDir, string $namespace, string $key, mixed $payload, int $ttlSec = 60): void {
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

function savapp_cache_clear(string $rootDir): int {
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

function savapp_validate_db_host(string $host, int $port = 3306): void {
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

function savapp_load_keyring(string $rootDir): ?array {
    static $cache = [];
    if (array_key_exists($rootDir, $cache)) return $cache[$rootDir];
    $path = $rootDir . '/config/secrets-keyring.json';
    if (!file_exists($path)) {
        $cache[$rootDir] = null;
        return null;
    }
    $decoded = json_decode((string)@file_get_contents($path), true);
    $cache[$rootDir] = is_array($decoded) ? $decoded : null;
    return $cache[$rootDir];
}

function savapp_resolve_php_secret(string $rootDir): string {
    $envSecret = trim((string)getenv('SESSION_SECRET'));
    if (strlen($envSecret) >= 16) return $envSecret;
    $keyring = savapp_load_keyring($rootDir);
    if (is_array($keyring)) {
        $krSecret = (string)($keyring['session']['current']['secret'] ?? '');
        if (strlen($krSecret) >= 16) return $krSecret;
    }
    $configFile = $rootDir . '/config/settings.inc.php';
    if (file_exists($configFile)) {
        include_once $configFile;
        if (defined('_savapp_SECRET_') && strlen((string)_savapp_SECRET_) >= 16) {
            return (string)_savapp_SECRET_;
        }
    }
    return '';
}

function savapp_get_access_ttl_seconds(): int {
    $mins = (int)(getenv('savapp_ACCESS_TTL_MIN') ?: 15);
    $clamped = max(5, min(1440, $mins));
    return $clamped * 60;
}

function savapp_issue_bearer_token(string $rootDir, array $user): string {
    $secret = savapp_resolve_php_secret($rootDir);
    if ($secret === '') {
        throw new RuntimeException('Clé de signature _savapp_SECRET_ non configurée.');
    }
    $nowMs = (int)(microtime(true) * 1000);
    $payloadArr = [
        'sub' => (string)($user['id'] ?? ''),
        'email' => (string)($user['email'] ?? ''),
        'role' => (string)($user['role'] ?? 'technician'),
        'iat' => $nowMs,
        'exp' => $nowMs + (savapp_get_access_ttl_seconds() * 1000),
    ];
    $payloadB64 = rtrim(strtr(base64_encode((string)json_encode($payloadArr)), '+/', '-_'), '=');
    $sigRaw = hash_hmac('sha256', $payloadB64, $secret, true);
    $sigB64 = rtrim(strtr(base64_encode($sigRaw), '+/', '-_'), '=');
    return $payloadB64 . '.' . $sigB64;
}

function savapp_issue_csrf_token(string $rootDir, string $subject = 'same-origin'): string {
    $secret = savapp_resolve_php_secret($rootDir);
    if ($secret === '') {
        throw new RuntimeException('Secret CSRF serveur manquant (SESSION_SECRET, _savapp_SECRET_ ou secrets-keyring.json requis).');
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

function savapp_verify_csrf_token_php(string $rootDir, string $token, ?array $session = null): bool {
    $parts = explode('.', trim($token));
    if (count($parts) !== 4) return false;
    [$tsStr, $nonce, $mode, $sig] = $parts;
    $ts = (float)$tsStr;
    if ($ts <= 0 || ((microtime(true) * 1000) - $ts) > (12 * 60 * 60 * 1000)) return false;
    $secret = savapp_resolve_php_secret($rootDir);
    if ($secret === '') {
        return false;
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

function savapp_is_jwt_revoked(string $rootDir, array $payload): bool {
    $sid = trim((string)($payload['sid'] ?? ''));
    $jti = trim((string)($payload['jti'] ?? ''));
    if ($sid === '' && $jti === '') return false;

    $now = time();
    $files = [
        $rootDir . '/revoked-sessions.json',
        $rootDir . '/config/revoked-sessions.json',
    ];
    foreach ($files as $file) {
        if (!is_file($file) || !is_readable($file)) continue;
        $raw = @file_get_contents($file);
        if (!is_string($raw) || $raw === '') continue;
        $map = json_decode($raw, true);
        if (!is_array($map)) continue;
        foreach ([$sid, $jti] as $candidate) {
            if ($candidate === '' || !array_key_exists($candidate, $map)) continue;
            $val = $map[$candidate];
            if ($val === true || (is_numeric($val) && (int)$val >= $now)) {
                return true;
            }
        }
    }

    try {
        $cfg = savapp_load_db_config($rootDir);
        if ($cfg['host'] !== '' && $cfg['database'] !== '' && $cfg['username'] !== '') {
            $pdo = savapp_get_pdo($cfg);
            $p = $cfg['prefix'];
            if ($sid !== '') {
                try {
                    $st = $pdo->prepare("SELECT 1 FROM `{$p}revoked_tokens` WHERE `sid` = ? LIMIT 1");
                    $st->execute([$sid]);
                    if ($st->fetchColumn() !== false) return true;
                } catch (Throwable) {
                    // Table may not exist yet pre-migration
                }
                try {
                    $st = $pdo->prepare("SELECT `revoked_at` FROM `{$p}auth_sessions` WHERE `id_session` = ? LIMIT 1");
                    $st->execute([$sid]);
                    $revokedAt = $st->fetchColumn();
                    if ($revokedAt !== false && $revokedAt !== null && trim((string)$revokedAt) !== '') {
                        return true;
                    }
                } catch (Throwable) {
                    // Table may not exist yet pre-migration
                }
            }
            if ($jti !== '') {
                try {
                    $st = $pdo->prepare("SELECT 1 FROM `{$p}revoked_tokens` WHERE `jti` = ? LIMIT 1");
                    $st->execute([$jti]);
                    if ($st->fetchColumn() !== false) return true;
                } catch (Throwable) {
                    // Table may not exist yet pre-migration
                }
            }
        }
    } catch (Throwable) {
        // Non-fatal if DB config is unavailable; file revocation check already ran
    }

    return false;
}

function savapp_verify_node_ed25519_jwt(string $rootDir, string $token): ?array {
    if (!function_exists('sodium_crypto_sign_verify_detached')) return null;
    $parts = explode('.', trim($token));
    if (count($parts) !== 3) return null;
    [$hdrB64, $payloadB64, $sigB64] = $parts;
    $b64UrlDecode = static function (string $val): string|false {
        $pad = strlen($val) % 4;
        if ($pad > 0) $val .= str_repeat('=', 4 - $pad);
        return base64_decode(strtr($val, '-_', '+/'), true);
    };
    $hdrRaw = $b64UrlDecode($hdrB64);
    $payloadRaw = $b64UrlDecode($payloadB64);
    $sigRaw = $b64UrlDecode($sigB64);
    if ($hdrRaw === false || $payloadRaw === false || $sigRaw === false || strlen($sigRaw) !== 64) return null;
    $hdr = json_decode($hdrRaw, true);
    if (!is_array($hdr) || ($hdr['alg'] ?? '') !== 'EdDSA') return null;
    $keyring = savapp_load_keyring($rootDir);
    if (!is_array($keyring)) return null;
    $candidates = [];
    if (!empty($keyring['jwt']['current'])) $candidates[] = $keyring['jwt']['current'];
    foreach ($keyring['jwt']['previous'] ?? [] as $prev) {
        if (is_array($prev)) $candidates[] = $prev;
    }
    $kid = (string)($hdr['kid'] ?? '');
    if ($kid !== '') {
        usort($candidates, static fn($a, $b) => (($b['kid'] ?? '') === $kid ? 1 : 0) <=> (($a['kid'] ?? '') === $kid ? 1 : 0));
    }
    $signingInput = "{$hdrB64}.{$payloadB64}";
    foreach ($candidates as $kv) {
        $pem = (string)($kv['publicKeyPem'] ?? '');
        if ($pem === '') continue;
        $derB64 = preg_replace('/-----(BEGIN|END) PUBLIC KEY-----|\s+/', '', $pem);
        $der = base64_decode((string)$derB64, true);
        if ($der === false || strlen($der) < 32) continue;
        $rawPub = substr($der, -32);
        if (@sodium_crypto_sign_verify_detached($sigRaw, $signingInput, $rawPub)) {
            $payload = json_decode($payloadRaw, true);
            if (!is_array($payload) || empty($payload['sub']) || empty($payload['exp'])) return null;
            if ((int)$payload['exp'] < time()) return null;
            if (savapp_is_jwt_revoked($rootDir, $payload)) return null;
            return $payload;
        }
    }
    return null;
}

function savapp_verify_bearer_token(string $rootDir, string $token): ?array {
    $parts = explode('.', trim($token));
    if (count($parts) === 3) {
        return savapp_verify_node_ed25519_jwt($rootDir, $token);
    }
    if (count($parts) !== 2) return null;
    [$payloadB64, $sigB64] = $parts;
    if ($payloadB64 === '' || $sigB64 === '') return null;
    $secret = savapp_resolve_php_secret($rootDir);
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

function savapp_validate_password_strength(string $password): ?string {
    $len = function_exists('mb_strlen') ? mb_strlen($password, 'UTF-8') : strlen($password);
    if ($len < 13) {
        return 'Le mot de passe doit contenir au moins 13 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.';
    }
    if (
        !preg_match('/[a-z]/', $password) ||
        !preg_match('/[A-Z]/', $password) ||
        !preg_match('/[0-9]/', $password) ||
        !preg_match('/[^a-zA-Z0-9\s]/', $password)
    ) {
        return 'Le mot de passe doit contenir au moins une majuscule, une minuscule, un chiffre et un caractère spécial.';
    }
    return null;
}

function savapp_hash_password_argon2id(string $password): string {
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    $options = defined('PASSWORD_ARGON2ID')
        ? ['memory_cost' => 65536, 'time_cost' => 3, 'threads' => 1]
        : [];
    return password_hash($password, $algo, $options);
}

function savapp_needs_password_rehash_argon2id(string $storedHash): bool {
    if ($storedHash === '') return false;
    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    return password_needs_rehash($storedHash, $algo);
}

function savapp_derive_db_cipher_key(string $rootDir): string {
    $secret = savapp_resolve_php_secret($rootDir);
    if ($secret === '') {
        throw new RuntimeException('Clé de chiffrement serveur manquante.');
    }
    return hash_hkdf('sha256', $secret, 32, 'savapp-pii-and-secrets-v1', 'savapp-db-aes256gcm-salt');
}

function savapp_encrypt_db_field(string $rootDir, string $plaintext): string {
    if ($plaintext === '') return '';
    if (str_starts_with($plaintext, 'enc:v2:') || str_starts_with($plaintext, 'enc:xchacha20:') || str_starts_with($plaintext, 'enc:aes256gcm:')) {
        return $plaintext;
    }
    $keyring = savapp_load_keyring($rootDir);
    $kekCurrent = is_array($keyring) ? ($keyring['dbKek']['current'] ?? null) : null;
    if (is_array($kekCurrent) && !empty($kekCurrent['kid']) && !empty($kekCurrent['secret'])) {
        $key = hash_hkdf('sha256', (string)$kekCurrent['secret'], 32, 'savapp-pii-and-secrets-v1', 'savapp-db-aes256gcm-salt');
        $iv = random_bytes(12);
        $tag = '';
        $encrypted = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($encrypted === false || $tag === '') {
            throw new RuntimeException('Échec du chiffrement AES-256-GCM (v2).');
        }
        return 'enc:v2:' . $kekCurrent['kid'] . ':aes256gcm:' .
            rtrim(strtr(base64_encode($iv), '+/', '-_'), '=') . '.' .
            rtrim(strtr(base64_encode($tag), '+/', '-_'), '=') . '.' .
            rtrim(strtr(base64_encode($encrypted), '+/', '-_'), '=');
    }
    $key = savapp_derive_db_cipher_key($rootDir);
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

function savapp_decrypt_db_field(string $rootDir, string $encoded): string {
    if ($encoded === '') return '';
    $b64UrlDecode = static function (string $val): string|false {
        $pad = strlen($val) % 4;
        if ($pad > 0) $val .= str_repeat('=', 4 - $pad);
        return base64_decode(strtr($val, '-_', '+/'), true);
    };
    if (str_starts_with($encoded, 'enc:v2:')) {
        $rest = substr($encoded, strlen('enc:v2:'));
        $marker = ':aes256gcm:';
        $idx = strpos($rest, $marker);
        if ($idx === false || $idx <= 0) return $encoded;
        $kid = substr($rest, 0, $idx);
        $parts = explode('.', substr($rest, $idx + strlen($marker)));
        if (count($parts) !== 3) return $encoded;
        $iv = $b64UrlDecode($parts[0]);
        $tag = $b64UrlDecode($parts[1]);
        $data = $b64UrlDecode($parts[2]);
        if ($iv === false || $tag === false || $data === false) return $encoded;
        $keyring = savapp_load_keyring($rootDir);
        $keks = [];
        if (is_array($keyring)) {
            if (!empty($keyring['dbKek']['current'])) $keks[] = $keyring['dbKek']['current'];
            foreach ($keyring['dbKek']['previous'] ?? [] as $prev) {
                if (is_array($prev)) $keks[] = $prev;
            }
        }
        usort($keks, static fn($a, $b) => (($b['kid'] ?? '') === $kid ? 1 : 0) <=> (($a['kid'] ?? '') === $kid ? 1 : 0));
        foreach ($keks as $kek) {
            if (empty($kek['secret'])) continue;
            $key = hash_hkdf('sha256', (string)$kek['secret'], 32, 'savapp-pii-and-secrets-v1', 'savapp-db-aes256gcm-salt');
            $plain = openssl_decrypt($data, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
            if ($plain !== false) return $plain;
        }
        return $encoded;
    }
    $key = savapp_derive_db_cipher_key($rootDir);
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

function savapp_verify_hmac_sha512_antireplay(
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

function savapp_normalize_db_engine(string $rawEngine, string $host = '', int $port = 0): string {
    $e = strtolower(trim($rawEngine));
    $h = strtolower(trim($host));
    $isSupabase = str_contains($h, 'supabase');
    if ($e === 'postgresql' || $e === 'postgres' || $e === 'pgsql' || $e === 'supabase' || $isSupabase) {
        return 'postgresql';
    }
    if ($e === 'mysql' || $e === 'mariadb') {
        return 'mysql';
    }
    if ($port === 5432 || $port === 6543) {
        return 'postgresql';
    }
    return 'mysql';
}

function savapp_load_db_config(string $rootDir): array {
    $configFile = $rootDir . '/config/settings.inc.php';
    $cfg = ['engine' => 'mysql', 'host' => '', 'port' => 3306, 'database' => '', 'username' => '', 'password' => '', 'prefix' => 'sav_', 'configFileExists' => file_exists($configFile)];
    $rawEngine = '';
    if ($cfg['configFileExists']) {
        include_once $configFile;
        if (defined('_DB_ENGINE_')) $rawEngine = (string)_DB_ENGINE_;
        if (defined('_DB_SERVER_')) $cfg['host'] = (string)_DB_SERVER_;
        if (defined('_DB_PORT_'))   $cfg['port'] = (int)_DB_PORT_;
        if (defined('_DB_NAME_'))   $cfg['database'] = (string)_DB_NAME_;
        if (defined('_DB_USER_'))   $cfg['username'] = (string)_DB_USER_;
        if (defined('_DB_PASSWD_')) $cfg['password'] = (string)_DB_PASSWD_;
        if (defined('_DB_PREFIX_')) $cfg['prefix'] = (string)_DB_PREFIX_;
    } elseif (getenv('savapp_ALLOW_DYNAMIC_DB_CONFIG') === 'true' && !empty($_SERVER['HTTP_X_savapp_CONFIG'])) {
        $dyn = json_decode((string)$_SERVER['HTTP_X_savapp_CONFIG'], true);
        if (is_array($dyn)) {
            if (!empty($dyn['engine']))   $rawEngine = (string)$dyn['engine'];
            if (!empty($dyn['host']))     $cfg['host'] = (string)$dyn['host'];
            if (!empty($dyn['port']))     $cfg['port'] = (int)$dyn['port'];
            if (!empty($dyn['database'])) $cfg['database'] = (string)$dyn['database'];
            if (!empty($dyn['username'])) $cfg['username'] = (string)$dyn['username'];
            if (isset($dyn['password']))  $cfg['password'] = (string)$dyn['password'];
            if (!empty($dyn['prefix']))   $cfg['prefix'] = (string)$dyn['prefix'];
        }
    }
    $cfg['engine'] = savapp_normalize_db_engine($rawEngine, (string)$cfg['host'], (int)$cfg['port']);
    if ($cfg['port'] <= 0) {
        $cfg['port'] = $cfg['engine'] === 'postgresql' ? 5432 : 3306;
    }
    if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $cfg['prefix'])) {
        throw new RuntimeException('Préfixe de table invalide.');
    }
    savapp_validate_db_host($cfg['host'], (int)$cfg['port']);
    return $cfg;
}

function savapp_qid(string $engine, string $identifier): string {
    return $engine === 'postgresql' ? '"' . str_replace('"', '""', $identifier) . '"' : '`' . str_replace('`', '``', $identifier) . '`';
}

function savapp_bool_param(string $engine, mixed $value): bool|int {
    return $engine === 'postgresql' ? (bool)$value : ($value ? 1 : 0);
}

function savapp_list_tables_pdo(PDO $pdo, string $engine, string $dbName = ''): array {
    if ($engine === 'postgresql') {
        $stmt = $pdo->query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
        return $stmt ? $stmt->fetchAll(PDO::FETCH_COLUMN) : [];
    }
    $stmt = $pdo->query('SHOW TABLES');
    return $stmt ? $stmt->fetchAll(PDO::FETCH_COLUMN) : [];
}

function savapp_upsert_sql(string $engine, string $table, array $cols, string $pkCol, array $updateCols): string {
    $tbl = savapp_qid($engine, $table);
    $quotedCols = array_map(static fn(string $c): string => savapp_qid($engine, $c), $cols);
    $placeholders = implode(', ', array_fill(0, count($cols), '?'));
    $colList = implode(', ', $quotedCols);
    if ($engine === 'postgresql') {
        $pk = savapp_qid($engine, $pkCol);
        $updates = array_map(static fn(string $c): string => savapp_qid($engine, $c) . ' = EXCLUDED.' . savapp_qid($engine, $c), $updateCols);
        return "INSERT INTO {$tbl} ({$colList}) VALUES ({$placeholders}) ON CONFLICT ({$pk}) DO UPDATE SET " . implode(', ', $updates);
    }
    $updates = array_map(static fn(string $c): string => savapp_qid($engine, $c) . ' = VALUES(' . savapp_qid($engine, $c) . ')', $updateCols);
    return "INSERT INTO {$tbl} ({$colList}) VALUES ({$placeholders}) ON DUPLICATE KEY UPDATE " . implode(', ', $updates);
}

function savapp_resolve_mysql_ssl_ca(): ?string {
    $rawCa = trim((string)(getenv('DB_SSL_CA') ?: ''));
    if ($rawCa !== '') {
        if (str_contains($rawCa, '-----BEGIN')) {
            $pem = str_replace('\\n', "\n", $rawCa);
            $tmpFile = sys_get_temp_dir() . '/savapp_mysql_ca_' . sha1($pem) . '.pem';
            if (!is_file($tmpFile)) {
                @file_put_contents($tmpFile, $pem, LOCK_EX);
                @chmod($tmpFile, 0600);
            }
            return is_file($tmpFile) ? $tmpFile : null;
        }
        return is_file($rawCa) && is_readable($rawCa) ? $rawCa : null;
    }
    foreach (['/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt', '/etc/ssl/cert.pem'] as $sysCa) {
        if (is_file($sysCa) && is_readable($sysCa)) {
            return $sysCa;
        }
    }
    return null;
}

function savapp_get_pdo(array $cfg): PDO {
    if ($cfg['host'] === '' || $cfg['database'] === '' || $cfg['username'] === '') {
        throw new RuntimeException('Identifiants de base de données non configurés.');
    }
    $engine = savapp_normalize_db_engine((string)($cfg['engine'] ?? ''), (string)$cfg['host'], (int)($cfg['port'] ?? 0));
    $port = (int)($cfg['port'] ?? ($engine === 'postgresql' ? 5432 : 3306));
    savapp_validate_db_host((string)$cfg['host'], $port);
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 7,
    ];

    $host = strtolower(trim((string)$cfg['host']));
    $isLocal = ($host === 'localhost' || $host === '127.0.0.1' || $host === '::1');
    $rejectUnauthEnv = strtolower(trim((string)(getenv('DB_SSL_REJECT_UNAUTHORIZED') ?: '')));
    $verifyServerCert = $rejectUnauthEnv !== 'false' && (($cfg['sslRejectUnauthorized'] ?? true) !== false);

    if ($engine === 'postgresql') {
        $isSupabase = str_contains($host, 'supabase');
        $sslMode = ($isSupabase || !$isLocal) ? 'require' : 'prefer';
        if (isset($cfg['ssl']) && $cfg['ssl'] === false && !$isSupabase) {
            $sslMode = 'disable';
        }
        $dsn = "pgsql:host={$cfg['host']};port={$port};dbname={$cfg['database']};sslmode={$sslMode}";
        return new PDO($dsn, $cfg['username'], $cfg['password'], $options);
    }

    $dsn = "mysql:host={$cfg['host']};port={$port};dbname={$cfg['database']};charset=utf8mb4";
    $sslCa = (!$isLocal || trim((string)(getenv('DB_SSL_CA') ?: '')) !== '')
        ? savapp_resolve_mysql_ssl_ca()
        : null;

    if ($sslCa !== null && defined('PDO::MYSQL_ATTR_SSL_CA')) {
        $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;
    }
    if ((!$isLocal || $sslCa !== null) && defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
        $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = $verifyServerCert;
    }

    return new PDO($dsn, $cfg['username'], $cfg['password'], $options);
}

function savapp_ensure_schema_pdo(PDO $pdo, string $engine, string $prefix): void {
    if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,19}$/', $prefix)) {
        throw new RuntimeException('Préfixe de table invalide.');
    }
    $p = $prefix;
    if ($engine === 'postgresql') {
        $stmts = [
            "CREATE TABLE IF NOT EXISTS \"{$p}configuration\" (\"name\" VARCHAR(128) PRIMARY KEY, \"value\" TEXT DEFAULT NULL, \"date_upd\" TIMESTAMPTZ NOT NULL DEFAULT NOW())",
            "CREATE TABLE IF NOT EXISTS \"{$p}users\" (\"id_user\" VARCHAR(64) PRIMARY KEY, \"first_name\" VARCHAR(64) DEFAULT NULL, \"last_name\" VARCHAR(64) DEFAULT NULL, \"name\" VARCHAR(128) NOT NULL, \"email\" VARCHAR(128) NOT NULL UNIQUE, \"password_hash\" VARCHAR(255) DEFAULT NULL, \"role\" VARCHAR(32) NOT NULL DEFAULT 'technician', \"title\" VARCHAR(128) DEFAULT NULL, \"phone\" VARCHAR(64) DEFAULT NULL, \"has_passkey\" BOOLEAN DEFAULT FALSE, \"has_totp_2fa\" BOOLEAN DEFAULT FALSE, \"failed_login_attempts\" INTEGER NOT NULL DEFAULT 0, \"locked_until\" VARCHAR(64) DEFAULT NULL, \"last_failed_login_at\" VARCHAR(64) DEFAULT NULL, \"totp_secret_enc\" TEXT DEFAULT NULL, \"totp_backup_codes_json\" TEXT DEFAULT NULL, \"totp_last_step\" BIGINT NOT NULL DEFAULT 0, \"password_updated_at\" VARCHAR(64) DEFAULT NULL, \"sso_subject\" VARCHAR(191) DEFAULT NULL, \"created_at\" VARCHAR(64) DEFAULT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}auth_sessions\" (\"id_session\" VARCHAR(64) PRIMARY KEY, \"id_user\" VARCHAR(64) NOT NULL, \"refresh_token_hash\" VARCHAR(128) NOT NULL, \"prev_refresh_hash\" VARCHAR(128) DEFAULT NULL, \"user_agent\" VARCHAR(255) DEFAULT NULL, \"ip_address\" VARCHAR(64) DEFAULT NULL, \"expires_at\" VARCHAR(64) NOT NULL, \"revoked_at\" VARCHAR(64) DEFAULT NULL, \"last_used_at\" VARCHAR(64) NOT NULL, \"created_at\" VARCHAR(64) NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}auth_tokens\" (\"id_token\" VARCHAR(64) PRIMARY KEY, \"id_user\" VARCHAR(64) NOT NULL, \"purpose\" VARCHAR(32) NOT NULL, \"token_hash\" VARCHAR(128) NOT NULL UNIQUE, \"expires_at\" VARCHAR(64) NOT NULL, \"used_at\" VARCHAR(64) DEFAULT NULL, \"created_ip\" VARCHAR(64) DEFAULT NULL, \"created_at\" VARCHAR(64) NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}revoked_tokens\" (\"id_token\" VARCHAR(64) PRIMARY KEY, \"id_user\" VARCHAR(64) DEFAULT NULL, \"sid\" VARCHAR(64) DEFAULT NULL, \"jti\" VARCHAR(128) NOT NULL UNIQUE, \"expires_at\" VARCHAR(64) NOT NULL, \"revoked_at\" VARCHAR(64) NOT NULL, \"created_at\" VARCHAR(64) NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}api_keys\" (\"id_key\" VARCHAR(64) PRIMARY KEY, \"name\" VARCHAR(128) NOT NULL, \"key_prefix\" VARCHAR(32) NOT NULL, \"key_hash\" VARCHAR(128) NOT NULL UNIQUE, \"id_user\" VARCHAR(64) NOT NULL, \"role\" VARCHAR(32) NOT NULL, \"scopes_json\" TEXT NOT NULL, \"last_used_at\" VARCHAR(64) DEFAULT NULL, \"expires_at\" VARCHAR(64) DEFAULT NULL, \"revoked_at\" VARCHAR(64) DEFAULT NULL, \"created_at\" VARCHAR(64) NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}clients\" (\"id_client\" VARCHAR(64) PRIMARY KEY, \"civility\" VARCHAR(16) NOT NULL DEFAULT 'M.', \"firstname\" TEXT NOT NULL DEFAULT '', \"lastname\" TEXT NOT NULL DEFAULT '', \"company\" TEXT DEFAULT NULL, \"email\" TEXT NOT NULL DEFAULT '', \"phone\" TEXT NOT NULL DEFAULT '', \"address\" TEXT DEFAULT NULL, \"postal_code\" TEXT DEFAULT NULL, \"city\" TEXT DEFAULT NULL, \"siret\" TEXT DEFAULT NULL, \"loyalty_points\" INTEGER NOT NULL DEFAULT 0, \"internal_notes\" TEXT DEFAULT NULL, \"rgpd_consent_date\" VARCHAR(64) NOT NULL DEFAULT '', \"is_anonymized\" BOOLEAN NOT NULL DEFAULT FALSE, \"archived\" BOOLEAN NOT NULL DEFAULT FALSE, \"created_at\" VARCHAR(64) NOT NULL DEFAULT '', \"extra_json\" TEXT DEFAULT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}tickets\" (\"id_ticket\" VARCHAR(64) PRIMARY KEY, \"code\" VARCHAR(64) NOT NULL UNIQUE, \"id_client\" VARCHAR(64) NOT NULL, \"client_json\" TEXT DEFAULT NULL, \"status\" VARCHAR(32) NOT NULL, \"urgency\" VARCHAR(32) NOT NULL DEFAULT 'standard', \"assigned_technician_id\" VARCHAR(64) DEFAULT NULL, \"assigned_technician_name\" VARCHAR(128) DEFAULT NULL, \"device_json\" TEXT NOT NULL, \"reported_problem\" TEXT NOT NULL, \"symptoms_json\" TEXT NOT NULL, \"diagnostic_notes_json\" TEXT NOT NULL, \"allocated_parts_json\" TEXT NOT NULL, \"labor_items_json\" TEXT NOT NULL, \"intake_fee\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"qualirepar_bonus\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"deposit_paid\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"total_ht\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"total_tva\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"total_ttc\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"balance_due\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"devis_json\" TEXT DEFAULT NULL, \"tiime_invoice_json\" TEXT DEFAULT NULL, \"invoice_id\" VARCHAR(64) DEFAULT NULL, \"invoice_number\" VARCHAR(64) DEFAULT NULL, \"applied_credits_json\" TEXT DEFAULT NULL, \"history_json\" TEXT NOT NULL, \"origin_intervention_id\" VARCHAR(64) DEFAULT NULL, \"origin_intervention_number\" VARCHAR(64) DEFAULT NULL, \"tracking_token_hash\" VARCHAR(128) DEFAULT NULL, \"tracking_token_created_at\" VARCHAR(64) DEFAULT NULL, \"created_at\" VARCHAR(64) DEFAULT NULL, \"updated_at\" VARCHAR(64) DEFAULT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}inventory\" (\"id_item\" VARCHAR(64) PRIMARY KEY, \"sku\" VARCHAR(128) NOT NULL UNIQUE, \"barcode\" VARCHAR(64) DEFAULT NULL, \"name\" VARCHAR(191) NOT NULL, \"category\" VARCHAR(128) NOT NULL, \"sub_category\" VARCHAR(128) DEFAULT NULL, \"brand\" VARCHAR(128) DEFAULT NULL, \"model\" VARCHAR(128) DEFAULT NULL, \"stock_type\" VARCHAR(32) NOT NULL DEFAULT 'atelier', \"quantity\" INTEGER NOT NULL DEFAULT 0, \"min_threshold\" INTEGER NOT NULL DEFAULT 2, \"buy_price_ht\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"sell_price_ht\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"tva_rate\" NUMERIC(5,2) NOT NULL DEFAULT 20.00, \"sell_price_ttc\" NUMERIC(10,2) NOT NULL DEFAULT 0.00, \"shelf_location\" VARCHAR(128) DEFAULT NULL, \"supplier\" VARCHAR(128) DEFAULT NULL, \"compatibility_json\" TEXT DEFAULT NULL, \"warranty_months\" INTEGER DEFAULT NULL, \"warranty_terms\" TEXT DEFAULT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}catalog_services\" (\"id_service\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}invoices\" (\"id_invoice\" VARCHAR(64) PRIMARY KEY, \"invoice_number\" VARCHAR(64) NOT NULL, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}devis\" (\"id_devis\" VARCHAR(64) PRIMARY KEY, \"devis_number\" VARCHAR(64) NOT NULL, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}credit_notes\" (\"id_credit\" VARCHAR(64) PRIMARY KEY, \"credit_number\" VARCHAR(64) NOT NULL, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}vouchers\" (\"id_voucher\" VARCHAR(64) PRIMARY KEY, \"code\" VARCHAR(64) NOT NULL, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}agenda_events\" (\"id_event\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}interventions\" (\"id_intervention\" VARCHAR(64) PRIMARY KEY, \"intervention_number\" VARCHAR(64) NOT NULL, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}warranties\" (\"id_warranty\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}police_register\" (\"id_entry\" VARCHAR(64) PRIMARY KEY, \"entry_number\" INTEGER NOT NULL DEFAULT 0, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}pos_sales\" (\"id_sale\" VARCHAR(64) PRIMARY KEY, \"sale_number\" VARCHAR(64) NOT NULL, \"timestamp\" VARCHAR(64) NOT NULL, \"cashier_name\" VARCHAR(128) NOT NULL, \"items_json\" TEXT NOT NULL, \"total_ht\" NUMERIC(10,2) NOT NULL, \"total_tva\" NUMERIC(10,2) NOT NULL, \"total_ttc\" NUMERIC(10,2) NOT NULL, \"payment_method\" VARCHAR(32) NOT NULL, \"payload_json\" TEXT DEFAULT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}expenses\" (\"id_expense\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}stock_movements\" (\"id_movement\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}audit_trail_nf525\" (\"id_log\" VARCHAR(96) PRIMARY KEY, \"timestamp\" VARCHAR(64) NOT NULL, \"user_id\" VARCHAR(64) NOT NULL, \"user_name\" VARCHAR(128) NOT NULL, \"action\" VARCHAR(96) NOT NULL, \"entity_type\" VARCHAR(32) NOT NULL, \"entity_id\" VARCHAR(96) NOT NULL, \"details\" TEXT NOT NULL, \"integrity_hash\" VARCHAR(191) NOT NULL)",
            "CREATE TABLE IF NOT EXISTS \"{$p}modules\" (\"id_module\" VARCHAR(64) PRIMARY KEY, \"payload_json\" TEXT NOT NULL)",
        ];
        foreach ($stmts as $sql) $pdo->exec($sql);
        $alters = [
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"rgpd_consent_date\" VARCHAR(64) NOT NULL DEFAULT ''",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"created_at\" VARCHAR(64) NOT NULL DEFAULT ''",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"company\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"postal_code\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"city\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"internal_notes\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"archived\" BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE \"{$p}clients\" ADD COLUMN IF NOT EXISTS \"extra_json\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"client_json\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"assigned_technician_id\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"assigned_technician_name\" VARCHAR(128) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"qualirepar_bonus\" NUMERIC(10,2) NOT NULL DEFAULT 0.00",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"invoice_id\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"invoice_number\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"applied_credits_json\" TEXT DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"origin_intervention_id\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"origin_intervention_number\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"tracking_token_hash\" VARCHAR(128) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"tracking_token_created_at\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"created_at\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}tickets\" ADD COLUMN IF NOT EXISTS \"updated_at\" VARCHAR(64) DEFAULT NULL",
            "ALTER TABLE \"{$p}pos_sales\" ADD COLUMN IF NOT EXISTS \"payload_json\" TEXT DEFAULT NULL",
        ];
        foreach ($alters as $sql) {
            try { $pdo->exec($sql); } catch (Throwable $ignored) {}
        }
        return;
    }

    $stmts = [
        "CREATE TABLE IF NOT EXISTS `{$p}configuration` (`name` VARCHAR(128) NOT NULL, `value` LONGTEXT DEFAULT NULL, `date_upd` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (`name`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}users` (`id_user` VARCHAR(64) NOT NULL, `first_name` VARCHAR(64) DEFAULT NULL, `last_name` VARCHAR(64) DEFAULT NULL, `name` VARCHAR(128) NOT NULL, `email` VARCHAR(128) NOT NULL, `password_hash` VARCHAR(255) DEFAULT NULL, `role` VARCHAR(32) NOT NULL DEFAULT 'technician', `title` VARCHAR(128) DEFAULT NULL, `phone` VARCHAR(64) DEFAULT NULL, `has_passkey` TINYINT(1) DEFAULT 0, `has_totp_2fa` TINYINT(1) DEFAULT 0, `failed_login_attempts` INT(11) NOT NULL DEFAULT 0, `locked_until` VARCHAR(64) DEFAULT NULL, `last_failed_login_at` VARCHAR(64) DEFAULT NULL, `totp_secret_enc` TEXT DEFAULT NULL, `totp_backup_codes_json` TEXT DEFAULT NULL, `totp_last_step` BIGINT NOT NULL DEFAULT 0, `password_updated_at` VARCHAR(64) DEFAULT NULL, `sso_subject` VARCHAR(191) DEFAULT NULL, `created_at` VARCHAR(64) DEFAULT NULL, PRIMARY KEY (`id_user`), UNIQUE KEY `uniq_email` (`email`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}auth_sessions` (`id_session` VARCHAR(64) NOT NULL, `id_user` VARCHAR(64) NOT NULL, `refresh_token_hash` VARCHAR(128) NOT NULL, `prev_refresh_hash` VARCHAR(128) DEFAULT NULL, `user_agent` VARCHAR(255) DEFAULT NULL, `ip_address` VARCHAR(64) DEFAULT NULL, `expires_at` VARCHAR(64) NOT NULL, `revoked_at` VARCHAR(64) DEFAULT NULL, `last_used_at` VARCHAR(64) NOT NULL, `created_at` VARCHAR(64) NOT NULL, PRIMARY KEY (`id_session`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}auth_tokens` (`id_token` VARCHAR(64) NOT NULL, `id_user` VARCHAR(64) NOT NULL, `purpose` VARCHAR(32) NOT NULL, `token_hash` VARCHAR(128) NOT NULL, `expires_at` VARCHAR(64) NOT NULL, `used_at` VARCHAR(64) DEFAULT NULL, `created_ip` VARCHAR(64) DEFAULT NULL, `created_at` VARCHAR(64) NOT NULL, PRIMARY KEY (`id_token`), UNIQUE KEY `uniq_token_hash` (`token_hash`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}revoked_tokens` (`id_token` VARCHAR(64) NOT NULL, `id_user` VARCHAR(64) DEFAULT NULL, `sid` VARCHAR(64) DEFAULT NULL, `jti` VARCHAR(128) NOT NULL, `expires_at` VARCHAR(64) NOT NULL, `revoked_at` VARCHAR(64) NOT NULL, `created_at` VARCHAR(64) NOT NULL, PRIMARY KEY (`id_token`), UNIQUE KEY `uniq_jti` (`jti`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}api_keys` (`id_key` VARCHAR(64) NOT NULL, `name` VARCHAR(128) NOT NULL, `key_prefix` VARCHAR(32) NOT NULL, `key_hash` VARCHAR(128) NOT NULL, `id_user` VARCHAR(64) NOT NULL, `role` VARCHAR(32) NOT NULL, `scopes_json` TEXT NOT NULL, `last_used_at` VARCHAR(64) DEFAULT NULL, `expires_at` VARCHAR(64) DEFAULT NULL, `revoked_at` VARCHAR(64) DEFAULT NULL, `created_at` VARCHAR(64) NOT NULL, PRIMARY KEY (`id_key`), UNIQUE KEY `uniq_key_hash` (`key_hash`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}clients` (`id_client` VARCHAR(64) NOT NULL, `civility` VARCHAR(16) NOT NULL DEFAULT 'M.', `firstname` TEXT NOT NULL, `lastname` TEXT NOT NULL, `company` TEXT DEFAULT NULL, `email` TEXT NOT NULL, `phone` TEXT NOT NULL, `address` TEXT DEFAULT NULL, `postal_code` TEXT DEFAULT NULL, `city` TEXT DEFAULT NULL, `siret` TEXT DEFAULT NULL, `loyalty_points` INT(11) NOT NULL DEFAULT 0, `internal_notes` TEXT DEFAULT NULL, `rgpd_consent_date` VARCHAR(64) NOT NULL DEFAULT '', `is_anonymized` TINYINT(1) NOT NULL DEFAULT 0, `archived` TINYINT(1) NOT NULL DEFAULT 0, `created_at` VARCHAR(64) NOT NULL DEFAULT '', `extra_json` LONGTEXT DEFAULT NULL, PRIMARY KEY (`id_client`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}tickets` (`id_ticket` VARCHAR(64) NOT NULL, `code` VARCHAR(64) NOT NULL, `id_client` VARCHAR(64) NOT NULL, `client_json` LONGTEXT DEFAULT NULL, `status` VARCHAR(32) NOT NULL, `urgency` VARCHAR(32) NOT NULL DEFAULT 'standard', `assigned_technician_id` VARCHAR(64) DEFAULT NULL, `assigned_technician_name` VARCHAR(128) DEFAULT NULL, `device_json` LONGTEXT NOT NULL, `reported_problem` TEXT NOT NULL, `symptoms_json` LONGTEXT NOT NULL, `diagnostic_notes_json` LONGTEXT NOT NULL, `allocated_parts_json` LONGTEXT NOT NULL, `labor_items_json` LONGTEXT NOT NULL, `intake_fee` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `qualirepar_bonus` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `deposit_paid` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `total_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `total_tva` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `total_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `balance_due` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `devis_json` LONGTEXT DEFAULT NULL, `tiime_invoice_json` LONGTEXT DEFAULT NULL, `invoice_id` VARCHAR(64) DEFAULT NULL, `invoice_number` VARCHAR(64) DEFAULT NULL, `applied_credits_json` LONGTEXT DEFAULT NULL, `history_json` LONGTEXT NOT NULL, `origin_intervention_id` VARCHAR(64) DEFAULT NULL, `origin_intervention_number` VARCHAR(64) DEFAULT NULL, `tracking_token_hash` VARCHAR(128) DEFAULT NULL, `tracking_token_created_at` VARCHAR(64) DEFAULT NULL, `created_at` VARCHAR(64) DEFAULT NULL, `updated_at` VARCHAR(64) DEFAULT NULL, PRIMARY KEY (`id_ticket`), UNIQUE KEY `uniq_code` (`code`), INDEX `idx_tickets_status_created` (`status`, `created_at`), INDEX `idx_tickets_assigned` (`assigned_technician_id`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}inventory` (`id_item` VARCHAR(64) NOT NULL, `sku` VARCHAR(128) NOT NULL, `barcode` VARCHAR(64) DEFAULT NULL, `name` VARCHAR(191) NOT NULL, `category` VARCHAR(128) NOT NULL, `sub_category` VARCHAR(128) DEFAULT NULL, `brand` VARCHAR(128) DEFAULT NULL, `model` VARCHAR(128) DEFAULT NULL, `stock_type` VARCHAR(32) NOT NULL DEFAULT 'atelier', `quantity` INT(11) NOT NULL DEFAULT 0, `min_threshold` INT(11) NOT NULL DEFAULT 2, `buy_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `sell_price_ht` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `tva_rate` DECIMAL(5,2) NOT NULL DEFAULT 20.00, `sell_price_ttc` DECIMAL(10,2) NOT NULL DEFAULT 0.00, `shelf_location` VARCHAR(128) DEFAULT NULL, `supplier` VARCHAR(128) DEFAULT NULL, `compatibility_json` LONGTEXT DEFAULT NULL, `warranty_months` INT(11) DEFAULT NULL, `warranty_terms` TEXT DEFAULT NULL, PRIMARY KEY (`id_item`), UNIQUE KEY `uniq_sku` (`sku`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}catalog_services` (`id_service` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_service`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}invoices` (`id_invoice` VARCHAR(64) NOT NULL, `invoice_number` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_invoice`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}devis` (`id_devis` VARCHAR(64) NOT NULL, `devis_number` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_devis`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}credit_notes` (`id_credit` VARCHAR(64) NOT NULL, `credit_number` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_credit`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}vouchers` (`id_voucher` VARCHAR(64) NOT NULL, `code` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_voucher`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}agenda_events` (`id_event` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_event`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}interventions` (`id_intervention` VARCHAR(64) NOT NULL, `intervention_number` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_intervention`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}warranties` (`id_warranty` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_warranty`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}police_register` (`id_entry` VARCHAR(64) NOT NULL, `entry_number` INT(11) NOT NULL DEFAULT 0, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_entry`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}pos_sales` (`id_sale` VARCHAR(64) NOT NULL, `sale_number` VARCHAR(64) NOT NULL, `timestamp` VARCHAR(64) NOT NULL, `cashier_name` VARCHAR(128) NOT NULL, `items_json` LONGTEXT NOT NULL, `total_ht` DECIMAL(10,2) NOT NULL, `total_tva` DECIMAL(10,2) NOT NULL, `total_ttc` DECIMAL(10,2) NOT NULL, `payment_method` VARCHAR(32) NOT NULL, `payload_json` LONGTEXT DEFAULT NULL, PRIMARY KEY (`id_sale`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}expenses` (`id_expense` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_expense`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}stock_movements` (`id_movement` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_movement`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}audit_trail_nf525` (`id_log` VARCHAR(96) NOT NULL, `timestamp` VARCHAR(64) NOT NULL, `user_id` VARCHAR(64) NOT NULL, `user_name` VARCHAR(128) NOT NULL, `action` VARCHAR(96) NOT NULL, `entity_type` VARCHAR(32) NOT NULL, `entity_id` VARCHAR(96) NOT NULL, `details` TEXT NOT NULL, `integrity_hash` VARCHAR(191) NOT NULL, PRIMARY KEY (`id_log`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
        "CREATE TABLE IF NOT EXISTS `{$p}modules` (`id_module` VARCHAR(64) NOT NULL, `payload_json` LONGTEXT NOT NULL, PRIMARY KEY (`id_module`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
    ];
    foreach ($stmts as $sql) $pdo->exec($sql);
    $alters = [
        "ALTER TABLE `{$p}configuration` MODIFY COLUMN `name` VARCHAR(128) NOT NULL",
        "ALTER TABLE `{$p}configuration` MODIFY COLUMN `value` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}users` MODIFY COLUMN `id_user` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}users` MODIFY COLUMN `role` VARCHAR(32) NOT NULL DEFAULT 'technician'",
        "ALTER TABLE `{$p}users` MODIFY COLUMN `created_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}clients` ADD COLUMN `company` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` ADD COLUMN `postal_code` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` ADD COLUMN `city` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` ADD COLUMN `internal_notes` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` ADD COLUMN `archived` TINYINT(1) NOT NULL DEFAULT 0",
        "ALTER TABLE `{$p}clients` ADD COLUMN `created_at` VARCHAR(64) NOT NULL DEFAULT ''",
        "ALTER TABLE `{$p}clients` ADD COLUMN `extra_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `id_client` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `civility` VARCHAR(16) NOT NULL DEFAULT 'M.'",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `firstname` TEXT NOT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `lastname` TEXT NOT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `company` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `email` TEXT NOT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `phone` TEXT NOT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `address` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `postal_code` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `city` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `siret` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `rgpd_consent_date` VARCHAR(64) NOT NULL DEFAULT ''",
        "ALTER TABLE `{$p}clients` MODIFY COLUMN `created_at` VARCHAR(64) NOT NULL DEFAULT ''",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `client_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `assigned_technician_id` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `assigned_technician_name` VARCHAR(128) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `qualirepar_bonus` DECIMAL(10,2) NOT NULL DEFAULT 0.00",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `invoice_id` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `invoice_number` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `applied_credits_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `origin_intervention_id` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `origin_intervention_number` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `tracking_token_hash` VARCHAR(128) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `tracking_token_created_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `created_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` ADD COLUMN `updated_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `id_ticket` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `code` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `id_client` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `client_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `status` VARCHAR(32) NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `urgency` VARCHAR(32) NOT NULL DEFAULT 'standard'",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `device_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `symptoms_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `diagnostic_notes_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `allocated_parts_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `labor_items_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `devis_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `tiime_invoice_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `applied_credits_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `history_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `tracking_token_created_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `created_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}tickets` MODIFY COLUMN `updated_at` VARCHAR(64) DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `sub_category` VARCHAR(128) DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `brand` VARCHAR(128) DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `model` VARCHAR(128) DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `compatibility_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `warranty_months` INT(11) DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` ADD COLUMN `warranty_terms` TEXT DEFAULT NULL",
        "ALTER TABLE `{$p}inventory` MODIFY COLUMN `id_item` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}inventory` MODIFY COLUMN `sku` VARCHAR(128) NOT NULL",
        "ALTER TABLE `{$p}inventory` MODIFY COLUMN `stock_type` VARCHAR(32) NOT NULL DEFAULT 'atelier'",
        "ALTER TABLE `{$p}inventory` MODIFY COLUMN `compatibility_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}pos_sales` ADD COLUMN `payload_json` LONGTEXT DEFAULT NULL",
        "ALTER TABLE `{$p}pos_sales` MODIFY COLUMN `id_sale` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}pos_sales` MODIFY COLUMN `sale_number` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}pos_sales` MODIFY COLUMN `timestamp` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}pos_sales` MODIFY COLUMN `items_json` LONGTEXT NOT NULL",
        "ALTER TABLE `{$p}pos_sales` MODIFY COLUMN `payment_method` VARCHAR(32) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `id_log` VARCHAR(96) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `timestamp` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `user_id` VARCHAR(64) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `action` VARCHAR(96) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `entity_id` VARCHAR(96) NOT NULL",
        "ALTER TABLE `{$p}audit_trail_nf525` MODIFY COLUMN `integrity_hash` VARCHAR(191) NOT NULL",
    ];
    foreach ($alters as $sql) {
        try { $pdo->exec($sql); } catch (Throwable $ignored) {}
    }
}

function savapp_sanitize_rel_path(string $raw): string {
    $norm = str_replace('\\', '/', $raw);
    $norm = preg_replace('#^(\./)+#', '', $norm) ?? $norm;
    if ($norm === '' || str_contains($norm, "\0") || str_starts_with($norm, '/') || preg_match('/^[a-zA-Z]:/', $norm)) {
        throw new RuntimeException("Chemin d'archive dangereux : {$raw}");
    }
    $forbiddenSegments = ['.git', 'node_modules', 'dist', 'build'];
    $secretFilenames = [
        '.env',
        '.env.local',
        '.env.production',
        '.env.development',
        'settings.inc.php',
        'install.lock',
        'core-checksums.json',
        'ed25519-private.pem',
        'ed25519-public.pem',
        'webhook-secret.key',
        'app-secret.key',
        'secrets-keyring.json',
        'oidc-sso.json',
        'savapp-sync.json',
        'install-unlock.token',
    ];
    $parts = array_values(array_filter(explode('/', $norm), static fn($p) => $p !== ''));
    foreach ($parts as $seg) {
        $lowerSeg = strtolower($seg);
        if ($seg === '..' || $seg === '.') {
            throw new RuntimeException("Traversée de chemin interdite dans l'archive : {$raw}");
        }
        if ((str_starts_with($lowerSeg, '.env') && $lowerSeg !== '.env.example') || in_array($lowerSeg, $secretFilenames, true)) {
            throw new RuntimeException("Fichier sensible interdit dans l'archive : {$raw}");
        }
        if (str_ends_with($lowerSeg, '.key') || str_ends_with($lowerSeg, '.pem')) {
            throw new RuntimeException("Fichier de secret ou clé interdit dans l'archive : {$raw}");
        }
        if (in_array($lowerSeg, $forbiddenSegments, true)) {
            throw new RuntimeException("Répertoire système exclu dans l'archive : {$raw}");
        }
    }
    return implode('/', $parts);
}

function savapp_safe_resolve(string $baseDir, string $relPath): string {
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

function savapp_verify_zip_magic_bytes(string $zipPath): void {
    $fh = @fopen($zipPath, 'rb');
    if ($fh === false) {
        throw new RuntimeException("Impossible d'ouvrir le fichier .zip.");
    }
    $header = fread($fh, 4);
    fclose($fh);
    if ($header === false || strlen($header) < 4) {
        throw new RuntimeException("Fichier d'archive invalide ou corrompu (en-tête ZIP absent).");
    }
    $b0 = ord($header[0]);
    $b1 = ord($header[1]);
    $b2 = ord($header[2]);
    $b3 = ord($header[3]);
    $isPkZip = $b0 === 0x50 && $b1 === 0x4b && ($b2 === 0x03 || $b2 === 0x05) && ($b3 === 0x04 || $b3 === 0x06);
    if (!$isPkZip) {
        throw new RuntimeException('Signature binaire PKZIP invalide (fichier non conforme .zip rejeté).');
    }
}

function savapp_extract_to_unpack(string $zipPath, string $stagingDir, int $maxFiles, int $maxBytes, bool $enforceExtAllowlist = false, ?bool $allowPhp = null): array {
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException('Extension PHP ZipArchive (ext-zip) manquante.');
    }
    savapp_verify_zip_magic_bytes($zipPath);
    $zip = new ZipArchive();
    if ($zip->open($zipPath) !== true) {
        throw new RuntimeException("Impossible d'ouvrir le fichier .zip.");
    }
    if ($zip->numFiles === 0 || $zip->numFiles > $maxFiles) {
        $zip->close();
        throw new RuntimeException('Nombre de fichiers invalide dans le .zip.');
    }
    if (!is_dir($stagingDir)) mkdir($stagingDir, 0775, true);

    $declaredTotalSize = 0;
    $actualTotalBytes = 0;
    $extracted = [];
    for ($i = 0; $i < $zip->numFiles; $i++) {
        $stat = $zip->statIndex($i);
        if (!is_array($stat)) {
            $zip->close();
            savapp_rrmdir($stagingDir);
            throw new RuntimeException("Entrée ZIP illisible.");
        }
        $encMethod = (int)($stat['encryption_method'] ?? 0);
        if ($encMethod !== 0) {
            $zip->close();
            savapp_rrmdir($stagingDir);
            throw new RuntimeException('Les archives chiffrées par mot de passe ne sont pas autorisées.');
        }
        $extAttr = (int)($stat['external_attributes'] ?? 0);
        if ((($extAttr >> 16) & 0170000) === 0120000) {
            $zip->close();
            savapp_rrmdir($stagingDir);
            throw new RuntimeException('Les liens symboliques ne sont pas autorisés dans le ZIP.');
        }
        $entryName = (string)($stat['name'] ?? '');
        $declaredSize = max(0, (int)($stat['size'] ?? 0));
        $declaredTotalSize += $declaredSize;
        if ($declaredTotalSize > $maxBytes) {
            $zip->close();
            savapp_rrmdir($stagingDir);
            throw new RuntimeException('Taille décompressée maximale dépassée (protection Zip-Bomb).');
        }
        if (str_ends_with(str_replace('\\', '/', $entryName), '/')) {
            $dirRel = savapp_sanitize_rel_path(rtrim($entryName, '/\\'));
            if ($dirRel !== '') savapp_safe_resolve($stagingDir, $dirRel);
            continue;
        }
        $rel = savapp_sanitize_rel_path($entryName);
        if ($rel === '') continue;
        if ($enforceExtAllowlist && !savapp_is_allowed_module_extension($rel, $allowPhp)) {
            $zip->close();
            savapp_rrmdir($stagingDir);
            throw new RuntimeException("Extension de fichier non autorisée dans l'archive : {$rel}");
        }
        $dest = savapp_safe_resolve($stagingDir, $rel);
        if (!is_dir(dirname($dest))) mkdir(dirname($dest), 0775, true);
        $stream = $zip->getStream($entryName);
        if ($stream === false) continue;
        $out = fopen($dest, 'wb');
        if ($out !== false) {
            while (!feof($stream)) {
                $chunk = fread($stream, 8192);
                if ($chunk === false) {
                    fclose($out);
                    fclose($stream);
                    @unlink($dest);
                    $zip->close();
                    savapp_rrmdir($stagingDir);
                    throw new RuntimeException("Erreur lors de la lecture du flux ZIP : {$rel}");
                }
                $chunkLen = strlen($chunk);
                $actualTotalBytes += $chunkLen;
                if ($actualTotalBytes > $maxBytes) {
                    fclose($out);
                    fclose($stream);
                    @unlink($dest);
                    $zip->close();
                    savapp_rrmdir($stagingDir);
                    throw new RuntimeException('Ratio de décompression anormal détecté (protection anti Zip-Bomb).');
                }
                if ($chunkLen > 0) {
                    fwrite($out, $chunk);
                }
            }
            fclose($out);
            $extracted[] = $rel;
        }
        fclose($stream);
    }
    $zip->close();
    return $extracted;
}

function savapp_rrmdir(string $dir): void {
    if (!is_dir($dir)) return;
    $items = scandir($dir);
    if ($items === false) return;
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $path = $dir . DIRECTORY_SEPARATOR . $item;
        is_dir($path) ? savapp_rrmdir($path) : @unlink($path);
    }
    @rmdir($dir);
}

function savapp_read_modules_from_disk(string $modulesDir): array {
    static $cache = [];
    if (array_key_exists($modulesDir, $cache)) return $cache[$modulesDir];
    if (!is_dir($modulesDir)) {
        $cache[$modulesDir] = [];
        return [];
    }
    $out = [];
    $dirs = scandir($modulesDir);
    if ($dirs === false) {
        $cache[$modulesDir] = [];
        return [];
    }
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
    $cache[$modulesDir] = $out;
    return $out;
}

function savapp_install_lock_path(string $rootDir): string {
    return rtrim($rootDir, '/\\') . '/var/install.lock';
}

function savapp_legacy_install_lock_path(string $rootDir): string {
    return rtrim($rootDir, '/\\') . '/install/install.lock';
}

function savapp_resolve_install_lock_path(string $rootDir): string {
    $primary = savapp_install_lock_path($rootDir);
    if (file_exists($primary)) return $primary;
    return savapp_legacy_install_lock_path($rootDir);
}

function savapp_has_install_lock(string $rootDir): bool {
    return file_exists(savapp_install_lock_path($rootDir)) || file_exists(savapp_legacy_install_lock_path($rootDir));
}

function savapp_read_install_lock_info(string $rootDir): ?array {
    if (!savapp_has_install_lock($rootDir)) return null;
    $path = savapp_resolve_install_lock_path($rootDir);
    $raw = @file_get_contents($path);
    if ($raw === false) return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function savapp_write_install_lock(string $rootDir, array $meta = []): bool {
    $lockPath = savapp_install_lock_path($rootDir);
    $lockDir = dirname($lockPath);
    if (!is_dir($lockDir) && !@mkdir($lockDir, 0755, true)) {
        return false;
    }
    $payload = array_merge([
        'locked' => true,
        'lockedAt' => date('c'),
        'lockedBy' => 'installer',
    ], $meta);
    $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($json === false) return false;
    $ok = @file_put_contents($lockPath, $json, LOCK_EX) !== false;
    if ($ok) {
        @chmod($lockPath, 0600);
        // Nettoyage automatique de l'ancien emplacement dans /install
        $legacyPath = savapp_legacy_install_lock_path($rootDir);
        if (file_exists($legacyPath)) {
            @unlink($legacyPath);
        }
    }
    return $ok;
}

function savapp_remove_install_lock(string $rootDir): bool {
    $ok = true;
    foreach ([savapp_install_lock_path($rootDir), savapp_legacy_install_lock_path($rootDir)] as $target) {
        if (file_exists($target) && !@unlink($target)) {
            $ok = false;
        }
    }
    return $ok;
}

function savapp_read_core_version(string $rootDir): array {
    $root = rtrim($rootDir, '/\\');
    $versionFile = $root . '/version.json';
    $legacyManifest = $root . '/install/savapp-manifest.json';
    $meta = is_file($versionFile) ? (json_decode((string)@file_get_contents($versionFile), true) ?: []) : [];
    $legacy = is_file($legacyManifest) ? (json_decode((string)@file_get_contents($legacyManifest), true) ?: []) : [];
    $name = trim((string)($meta['name'] ?? '')) ?: 'SAV.APP';
    $version = trim((string)($meta['version'] ?? '')) ?: (trim((string)($legacy['version'] ?? '')) ?: '2.7.0');
    $channel = trim((string)($meta['channel'] ?? '')) ?: 'stable';
    $copyright = trim((string)($meta['copyright'] ?? '')) ?: (strtoupper($name) . ' — Tous droits réservés');
    $parts = explode('.', ltrim($version, 'vV'));
    $shortVersion = count($parts) >= 2 ? ($parts[0] . '.' . $parts[1]) : $version;
    return [
        'name' => $name,
        'version' => $version,
        'channel' => $channel,
        'releasedAt' => isset($meta['releasedAt']) ? (string)$meta['releasedAt'] : null,
        'copyright' => $copyright,
        'fullVersion' => $channel !== '' ? "{$version}-{$channel}" : $version,
        'shortVersion' => $shortVersion,
    ];
}


