<?php
/*
  Выдаёт CSRF-токен и серверное время открытия формы.
  Страницы сайта остаются HTML: токен запрашивает скрипт формы.
*/

ini_set('display_errors', '0');
require __DIR__ . '/lead-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

if (!isset($_SERVER['REQUEST_METHOD']) || $_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Токен формы выдаётся только при открытии страницы.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$origin = isset($_SERVER['HTTP_ORIGIN']) ? (string) $_SERVER['HTTP_ORIGIN'] : '';
if ($origin !== '') {
    $host = isset($_SERVER['HTTP_HOST']) ? preg_replace('/:\d+$/', '', (string) $_SERVER['HTTP_HOST']) : '';
    $from = parse_url($origin, PHP_URL_HOST);
    if (!is_string($from) || strcasecmp($from, $host) !== 0) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'error' => 'Токен формы выдаётся только сайту ACG.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

$issued = lead_guard_issue();
echo json_encode(['ok' => true, 'token' => $issued['token']], JSON_UNESCAPED_UNICODE);
