<?php
/*
  Защита заявок: сессия, CSRF, чужой сайт, скрытое поле, серверное время и повтор.
  Подключается из mail.php и form-token.php. Сам по адресу ничего не отдаёт.
*/

if (isset($_SERVER['SCRIPT_FILENAME']) && realpath((string) $_SERVER['SCRIPT_FILENAME']) === __FILE__) {
    http_response_code(404);
    exit;
}

function lead_guard_https()
{
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    $forwarded = isset($_SERVER['HTTP_X_FORWARDED_PROTO']) ? strtolower((string) $_SERVER['HTTP_X_FORWARDED_PROTO']) : '';
    return $forwarded === 'https';
}

function lead_guard_session()
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('acg_lead');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => lead_guard_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function lead_guard_issue()
{
    lead_guard_session();
    $now = (int) round(microtime(true) * 1000);
    $fresh = empty($_SESSION['lead_csrf']) || empty($_SESSION['lead_issued']) || ($now - (int) $_SESSION['lead_issued'] > 7200000);
    if ($fresh) {
        $_SESSION['lead_csrf'] = bin2hex(random_bytes(32));
        $_SESSION['lead_issued'] = $now;
    }
    return [
        'token' => (string) $_SESSION['lead_csrf'],
        'issued' => (int) $_SESSION['lead_issued'],
    ];
}

function lead_guard_screen(array $post, array $server, $minMs)
{
    if (!isset($server['REQUEST_METHOD']) || $server['REQUEST_METHOD'] !== 'POST') {
        return [405, 'Заявка принимается только из формы на сайте.'];
    }
    $origin = isset($server['HTTP_ORIGIN']) ? (string) $server['HTTP_ORIGIN'] : '';
    if ($origin !== '') {
        $host = isset($server['HTTP_HOST']) ? preg_replace('/:\d+$/', '', (string) $server['HTTP_HOST']) : '';
        $from = parse_url($origin, PHP_URL_HOST);
        if (!is_string($from) || strcasecmp($from, $host) !== 0) {
            return [403, 'Заявка принимается только с сайта ACG.'];
        }
    }
    if (!empty($post['check_val'])) {
        return [200, ''];
    }
    lead_guard_session();
    $token = isset($post['csrf']) ? (string) $post['csrf'] : '';
    $saved = isset($_SESSION['lead_csrf']) ? (string) $_SESSION['lead_csrf'] : '';
    $issued = isset($_SESSION['lead_issued']) ? (int) $_SESSION['lead_issued'] : 0;
    if ($token === '' || $saved === '' || !hash_equals($saved, $token) || $issued < 1) {
        return [403, 'Обновите страницу и отправьте заявку ещё раз.'];
    }
    $elapsed = (int) round(microtime(true) * 1000) - $issued;
    if ($elapsed < (int) $minMs) {
        return [422, 'Подождите секунду и нажмите кнопку ещё раз.'];
    }
    if ($elapsed > 7200000) {
        return [403, 'Обновите страницу и отправьте заявку ещё раз.'];
    }
    return null;
}

function lead_guard_consume()
{
    lead_guard_session();
    unset($_SESSION['lead_csrf'], $_SESSION['lead_issued']);
}

function lead_guard_allow($ip, $phone, $ipLimit, $phoneLimit, $window)
{
    return lead_guard_slot('ip:' . lead_guard_ip_key($ip), $ipLimit, $window)
        && lead_guard_slot('phone:' . preg_replace('/\D+/', '', (string) $phone), $phoneLimit, $window);
}

function lead_guard_ip_key($ip)
{
    $bin = @inet_pton((string) $ip);
    if ($bin === false || strlen($bin) !== 16) {
        return (string) $ip;
    }
    $mapped = substr($bin, 0, 12) === str_repeat("\0", 10) . "\xff\xff";
    $nat64 = substr($bin, 0, 12) === "\x00\x64\xff\x9b" . str_repeat("\0", 8);
    return $mapped || $nat64 ? inet_ntop(substr($bin, 12)) : bin2hex(substr($bin, 0, 8)) . '::/64';
}

function lead_guard_slot($key, $limit, $window)
{
    $handle = @fopen(sys_get_temp_dir() . '/acg-lead-' . hash('sha256', $key) . '.json', 'c+');
    if (!$handle) {
        return true;
    }
    flock($handle, LOCK_EX);
    $now = time();
    $times = json_decode((string) stream_get_contents($handle), true);
    $times = array_values(array_filter(is_array($times) ? $times : [], function ($t) use ($now, $window) {
        return $now - (int) $t < (int) $window;
    }));
    $free = count($times) < (int) $limit;
    if ($free) {
        $times[] = $now;
        ftruncate($handle, 0);
        rewind($handle);
        fwrite($handle, json_encode($times));
    }
    flock($handle, LOCK_UN);
    fclose($handle);
    return $free;
}
