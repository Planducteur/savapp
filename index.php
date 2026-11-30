<?php
/**
 * ============================================================================
 * SAV.IO Enterprise - Point d'Entrée PHP Racine (Architecture type PrestaShop)
 * ============================================================================
 * 1. Charge le noyau partagé /classes/SavioCore.php (en-têtes sécurité, ZIP).
 * 2. Décompresse savio.zip via /var/unpack/ si présent et non encore verrouillé.
 * 3. Redirige vers /install/index.php si /config/settings.inc.php est absent.
 * 4. Sert l'application SPA (/dist/index.html ou /index.html).
 * ============================================================================
 */

declare(strict_types=1);

$rootDir = __DIR__;
$sharedCore = $rootDir . '/classes/SavioCore.php';
if (file_exists($sharedCore)) {
    require_once $sharedCore;
    savio_send_security_headers(false);
}

$unpackDir = $rootDir . '/var/unpack/bootstrap';
$configFile = $rootDir . '/config/settings.inc.php';
$installLock = $rootDir . '/install/install.lock';
$coreArchive = $rootDir . '/savio.zip';

if (file_exists($coreArchive) && !file_exists($installLock) && !file_exists($rootDir . '/install/index.php')) {
    try {
        if (!function_exists('savio_extract_to_unpack')) {
            throw new RuntimeException('Noyau SavioCore.php introuvable.');
        }
        $extracted = savio_extract_to_unpack($coreArchive, $unpackDir, 2500, 100 * 1024 * 1024);
        foreach ($extracted as $rel) {
            if ($rel === 'config/settings.inc.php' || $rel === 'install/install.lock' || str_starts_with($rel, 'var/unpack/')) {
                continue;
            }
            $src = savio_safe_resolve($unpackDir, $rel);
            $dst = savio_safe_resolve($rootDir, $rel);
            if (!is_dir(dirname($dst))) mkdir(dirname($dst), 0775, true);
            copy($src, $dst);
        }
    } catch (Throwable $e) {
        http_response_code(500);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'Erreur lors de la décompression initiale : ' . $e->getMessage();
        exit;
    }
}

if (!file_exists($configFile) && !file_exists($installLock) && file_exists($rootDir . '/install/index.php')) {
    header('Location: ./install/index.php', true, 302);
    exit;
}

$distHtml = $rootDir . '/dist/index.html';
$rootHtml = $rootDir . '/index.html';
if (file_exists($distHtml)) {
    header('Content-Type: text/html; charset=UTF-8');
    readfile($distHtml);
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
    'service' => 'SAV.IO Enterprise PHP Bootstrap',
    'installed' => file_exists($configFile) || file_exists($installLock),
    'apiEndpoint' => './api/index.php',
]);
