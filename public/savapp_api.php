<?php
/**
 * ============================================================================
 * sav.app - Passerelle API PHP (redirection unique vers /api/index.php)
 * ============================================================================
 * Le mode autonome legacy (auth HMAC maison et sonde SQL directe) a été
 * définitivement retiré pour supprimer toute surface d'authentification parallèle.
 * Déployez le serveur Node.js principal ou le dossier /api/ complet.
 * ============================================================================
 */

declare(strict_types=1);

$apiCore = dirname(__DIR__) . '/api/index.php';
if (file_exists($apiCore)) {
    require $apiCore;
    exit;
}

http_response_code(410);
header('Content-Type: application/json; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header("Content-Security-Policy: frame-ancestors 'self'");
echo json_encode([
    'success' => false,
    'code' => 'STANDALONE_BRIDGE_REMOVED',
    'error' => 'Mode autonome legacy retiré. Déployez le serveur Node.js ou le dossier /api/ complet.',
]);
