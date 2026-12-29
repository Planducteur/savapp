<?php
/**
 * ============================================================================
 * sav.app Enterprise - Point d'Entrée PHP Racine (Architecture type PrestaShop)
 * ============================================================================
 * 1. Charge le noyau partagé /classes/savappCore.php (en-têtes sécurité, ZIP).
 * 2. Décompresse savapp.zip via /var/unpack/ si présent et non encore verrouillé.
 * 3. Redirige vers /install/index.php si /config/settings.inc.php est absent.
 * 4. Sert l'application SPA (/dist/index.html ou /index.html).
 * ============================================================================
 */

declare(strict_types=1);

$rootDir = __DIR__;
$sharedCore = $rootDir . '/classes/savappCore.php';
if (file_exists($sharedCore)) {
    require_once $sharedCore;
    savapp_send_security_headers(false);
}

$unpackDir = $rootDir . '/var/unpack/bootstrap';
$configFile = $rootDir . '/config/settings.inc.php';
$installLock = function_exists('savapp_has_install_lock')
    ? savapp_has_install_lock($rootDir)
    : (file_exists($rootDir . '/var/install.lock') || file_exists($rootDir . '/install/install.lock'));
$coreArchive = $rootDir . '/savapp.zip';

$allowAutoBootstrap = getenv('savapp_ALLOW_AUTO_BOOTSTRAP_ZIP') === 'true' || file_exists($rootDir . '/.allow-bootstrap-extract');
if ($allowAutoBootstrap && file_exists($coreArchive) && !$installLock && !file_exists($rootDir . '/install/index.php')) {
    try {
        if (!function_exists('savapp_extract_to_unpack')) {
            throw new RuntimeException('Noyau savappCore.php introuvable.');
        }
        $expectedSha = strtolower(trim((string)getenv('savapp_BOOTSTRAP_ZIP_SHA256')));
        $hmacSecret = trim((string)getenv('savapp_BOOTSTRAP_ZIP_HMAC_SECRET'));
        $sigFile = $coreArchive . '.sig';
        $sigValid = false;
        if ($hmacSecret !== '' && file_exists($sigFile)) {
            $provided = strtolower(trim((string)file_get_contents($sigFile)));
            if (str_starts_with($provided, 'sha256=')) $provided = substr($provided, 7);
            $actual = hash_hmac_file('sha256', $coreArchive, $hmacSecret);
            $sigValid = preg_match('/^[a-f0-9]{64}$/', $provided) === 1 && hash_equals($actual, $provided);
        } elseif (preg_match('/^[a-f0-9]{64}$/', $expectedSha) === 1) {
            $sigValid = hash_equals($expectedSha, hash_file('sha256', $coreArchive));
        }
        if (!$sigValid) {
            savapp_log($rootDir, 'security', 'SECURITY', 'BOOTSTRAP_ZIP_REJECTED', 'savapp.zip refusé : intégrité SHA-256/HMAC non vérifiée.');
            throw new RuntimeException('Vérification d’intégrité de savapp.zip échouée.');
        }
        savapp_log($rootDir, 'security', 'WARN', 'BOOTSTRAP_ZIP_STARTED', 'Extraction bootstrap savapp.zip vérifiée.');
        $extracted = savapp_extract_to_unpack($coreArchive, $unpackDir, 2500, 100 * 1024 * 1024);
        foreach ($extracted as $rel) {
            if ($rel === 'config/settings.inc.php' || $rel === 'var/install.lock' || $rel === 'install/install.lock' || str_starts_with($rel, 'var/unpack/')) {
                continue;
            }
            $src = savapp_safe_resolve($unpackDir, $rel);
            $dst = savapp_safe_resolve($rootDir, $rel);
            if (!is_dir(dirname($dst))) mkdir(dirname($dst), 0775, true);
            copy($src, $dst);
        }
    } catch (Throwable $e) {
        http_response_code(500);
        header('Content-Type: text/plain; charset=UTF-8');
        echo getenv('savapp_DEBUG') === 'true'
            ? ('Erreur lors de la décompression initiale : ' . $e->getMessage())
            : 'Erreur lors de la décompression initiale.';
        exit;
    }
}

$distHtml = $rootDir . '/dist/index.html';
$rootHtml = $rootDir . '/index.html';
if (!file_exists($configFile) && !$installLock && !file_exists($distHtml) && file_exists($rootDir . '/install/index.php')) {
    header('Location: ./install/index.php', true, 302);
    exit;
}

if (file_exists($distHtml)) {
    header('Content-Type: text/html; charset=UTF-8');
    $html = (string)file_get_contents($distHtml);
    $html = str_replace(['="/assets/', '="./assets/'], '="./dist/assets/', $html);
    echo $html;
    exit;
}
if (file_exists($rootHtml)) {
    header('Content-Type: text/html; charset=UTF-8');
    readfile($rootHtml);
    exit;
}

http_response_code(200);
header('Content-Type: application/json; charset=UTF-8');
echo json_encode([
    'service' => 'sav.app Enterprise PHP Bootstrap',
    'installed' => file_exists($configFile) || $installLock,
    'apiEndpoint' => './api/index.php',
]);
