<?php
/*
  Приём заявки с HTML-форм. Страницы сайта не переводятся на PHP.
  PHPMailer 7.5.0 лежит в vendor и подключается файлами, без Composer.
  Пароль SMTP читается только из private/mail-config.php снаружи этой папки.
*/

ini_set('display_errors', '0');
date_default_timezone_set('Europe/Minsk');

const MAIL_TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

$CONFIG = [
    'to'          => 'karolino2000@gmail.com',
    'from'        => 'Karolino3000@gmail.com',
    'from_name'   => 'carolino.by',
    'subject'     => 'Клиент хочет: ',
    'smtp'        => null,
    'max_files'   => 10,
    'max_file'    => 10 * 1024 * 1024,
    'max_total'   => 40 * 1024 * 1024,
    'max_pixels'  => 40 * 1000 * 1000,
    'max_message' => 1000,
    'max_request' => 42 * 1024 * 1024,
    'min_fill_ms' => 1500,
    'rate_limit'  => 5,
    'phone_limit' => 3,
    'rate_window' => 600,
];

require __DIR__ . '/lead-guard.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');

set_exception_handler(function ($error) {
    error_log('mail.php: ' . $error->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['ok' => false, 'error' => 'Заявка не отправилась. Попробуйте ещё раз или позвоните: +375 33 622-52-22.'], JSON_UNESCAPED_UNICODE);
    exit;
});

function mail_reply($code, array $body)
{
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

function mail_fail($code, $message)
{
    mail_reply($code, ['ok' => false, 'error' => $message]);
}

function mail_config_path()
{
    $env = getenv('ACG_MAIL_CONFIG');
    if (is_string($env) && $env !== '' && is_file($env)) {
        return $env;
    }
    $outside = dirname(__DIR__) . '/private/mail-config.php';
    return is_file($outside) ? $outside : '';
}

function mail_config_is_public($path)
{
    $public = realpath(__DIR__);
    $file = realpath($path);
    if ($public === false || $file === false) {
        return false;
    }
    $public = rtrim(str_replace('\\', '/', $public), '/') . '/';
    $file = str_replace('\\', '/', $file);
    return strpos($file, $public) === 0;
}

function mail_plain($value, $limit)
{
    $text = trim(strip_tags((string) $value));
    $text = preg_replace('/\s+/u', ' ', $text);
    return function_exists('mb_substr') ? mb_substr($text, 0, $limit, 'UTF-8') : substr($text, 0, $limit);
}

function mail_phone($value)
{
    $digits = preg_replace('/\D+/', '', (string) $value);
    if (strpos($digits, '80') === 0 && strlen($digits) === 11) {
        $digits = '375' . substr($digits, 2);
    }
    if (!preg_match('/^375(15|16|17|21|22|23|24|25|29|33|44)(\d{3})(\d{2})(\d{2})$/', $digits, $m)) {
        return null;
    }
    return "+375 ($m[1]) $m[2]-$m[3]-$m[4]";
}

function mail_files()
{
    foreach (['upload', 'photos'] as $key) {
        if (empty($_FILES[$key]['name'])) {
            continue;
        }
        $bag = $_FILES[$key];
        if (!is_array($bag['name'])) {
            foreach ($bag as $field => $value) {
                $bag[$field] = [$value];
            }
        }
        return $bag;
    }
    return null;
}

function mail_detected_mime($path)
{
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo) {
            $mime = (string) finfo_file($finfo, $path);
            finfo_close($finfo);
            if ($mime !== '') {
                return $mime;
            }
        }
    }
    $info = @getimagesize($path);
    return is_array($info) && isset($info['mime']) ? (string) $info['mime'] : '';
}

function mail_safe_image($path, $mime)
{
    $head = (string) file_get_contents($path, false, null, 0, 512);
    if ($head === '') {
        return false;
    }
    if (preg_match('/<\?php|<\?=|<svg|<html|<script|<!doctype/i', $head)) {
        return false;
    }
    if ($mime === 'image/jpeg') {
        return strncmp($head, "\xFF\xD8\xFF", 3) === 0;
    }
    if ($mime === 'image/png') {
        return strncmp($head, "\x89PNG\r\n\x1A\n", 8) === 0;
    }
    if ($mime === 'image/webp') {
        return strncmp($head, 'RIFF', 4) === 0 && substr($head, 8, 4) === 'WEBP';
    }
    return false;
}

function mail_photos(array $config)
{
    $bag = mail_files();
    if (!$bag) {
        return [];
    }
    if (count($bag['name']) > $config['max_files']) {
        mail_fail(422, 'Можно отправить до 10 фотографий.');
    }
    $photos = [];
    $seen = [];
    $total = 0;
    foreach ($bag['name'] as $i => $original) {
        if ($bag['error'][$i] === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        if (in_array($bag['error'][$i], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) || $bag['size'][$i] > $config['max_file']) {
            mail_fail(422, 'Фотография должна быть непустой и не больше 10 МБ.');
        }
        if ($bag['error'][$i] !== UPLOAD_ERR_OK || !is_uploaded_file($bag['tmp_name'][$i]) || !$bag['size'][$i]) {
            mail_fail(422, 'Фото не загрузилось. Попробуйте ещё раз.');
        }
        $ext = strtolower(pathinfo((string) $original, PATHINFO_EXTENSION));
        if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) {
            mail_fail(422, 'Выберите фотографию JPG, PNG или WebP.');
        }
        $info = @getimagesize($bag['tmp_name'][$i]);
        $mime = is_array($info) && isset($info['mime']) ? $info['mime'] : '';
        $detected = mail_detected_mime($bag['tmp_name'][$i]);
        if ($info === false || !isset(MAIL_TYPES[$mime]) || $detected !== $mime || !mail_safe_image($bag['tmp_name'][$i], $mime)) {
            mail_fail(422, 'Выберите фотографию JPG, PNG или WebP.');
        }
        if ($info[0] * $info[1] > $config['max_pixels']) {
            mail_fail(422, 'Нужно фото JPG, PNG или WebP до 10 МБ и 40 мегапикселей.');
        }
        $hash = hash_file('sha256', $bag['tmp_name'][$i]);
        if (isset($seen[$hash])) {
            mail_fail(422, 'Выберите разные фотографии без повторов.');
        }
        $seen[$hash] = true;
        $total += $bag['size'][$i];
        if ($total > $config['max_total']) {
            mail_fail(422, 'Фото слишком большие. Уберите часть и отправьте ещё раз.');
        }
        $photos[] = [
            'path' => $bag['tmp_name'][$i],
            'name' => bin2hex(random_bytes(8)) . '.' . MAIL_TYPES[$mime],
            'mime' => $mime,
        ];
    }
    return $photos;
}

function mail_cleanup(array $photos)
{
    foreach ($photos as $photo) {
        if (!empty($photo['path']) && is_file($photo['path'])) {
            @unlink($photo['path']);
        }
    }
}

function mail_library()
{
    $dir = __DIR__ . '/vendor/phpmailer/phpmailer/src';
    foreach (['Exception.php', 'PHPMailer.php', 'SMTP.php'] as $file) {
        if (!is_file($dir . '/' . $file)) {
            error_log('mail.php: нет ' . $file);
            mail_fail(500, 'Заявка не отправилась: почтовая библиотека не найдена. Позвоните: +375 33 622-52-22.');
        }
    }
    require_once $dir . '/Exception.php';
    require_once $dir . '/PHPMailer.php';
    require_once $dir . '/SMTP.php';
}

function mail_telegram(array $config, $text, array $photos)
{
    $telegram = isset($config['telegram']) && is_array($config['telegram']) ? $config['telegram'] : [];
    $token = isset($telegram['token']) ? (string) $telegram['token'] : '';
    $chat = isset($telegram['chat']) ? (string) $telegram['chat'] : '';
    if ($token === '' || $chat === '' || !function_exists('curl_init')) {
        return false;
    }
    $data = ['chat_id' => $chat];
    if ($photos) {
        $media = [];
        foreach ($photos as $i => $photo) {
            $part = 'photo' . $i;
            $data[$part] = new CURLFile($photo['path'], $photo['mime'], $photo['name']);
            $media[] = ['type' => 'photo', 'media' => 'attach://' . $part];
        }
        $media[0]['caption'] = function_exists('mb_substr') ? mb_substr($text, 0, 1000, 'UTF-8') : substr($text, 0, 1000);
        $data['media'] = json_encode($media);
        $url = 'https://api.telegram.org/bot' . $token . '/sendMediaGroup';
    } else {
        $data['text'] = $text;
        $url = 'https://api.telegram.org/bot' . $token . '/sendMessage';
    }
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $data);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
    $ca = __DIR__ . '/cacert.pem';
    if (is_file($ca)) {
        curl_setopt($ch, CURLOPT_CAINFO, $ca);
    }
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);
    curl_setopt($ch, CURLOPT_TIMEOUT, $photos ? 45 : 20);
    $result = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $decoded = json_decode((string) $result, true);
    return $code === 200 && is_array($decoded) && !empty($decoded['ok']);
}

function mail_dry()
{
    $ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '';
    return getenv('ACG_MAIL_DRY') === '1' && in_array($ip, ['127.0.0.1', '::1'], true);
}

$configPath = mail_config_path();
if ($configPath !== '') {
    if (mail_config_is_public($configPath)) {
        error_log('mail.php: конфиг с паролем лежит в публичной папке');
        mail_fail(500, 'Заявка не отправилась: почта сайта настроена небезопасно. Позвоните: +375 33 622-52-22.');
    }
    $loaded = require $configPath;
    if (is_array($loaded)) {
        $CONFIG = array_replace($CONFIG, $loaded);
    }
}

$screen = lead_guard_screen($_POST, $_SERVER, $CONFIG['min_fill_ms']);
if ($screen) {
    if ($screen[0] === 200) {
        mail_reply(200, ['ok' => true]);
    }
    if ($screen[0] === 405) {
        header('Allow: POST');
    }
    mail_fail($screen[0], $screen[1]);
}
if (!empty($_SERVER['CONTENT_LENGTH']) && (int) $_SERVER['CONTENT_LENGTH'] > (int) $CONFIG['max_request']) {
    mail_fail(413, 'Фото слишком большие. Уберите часть и отправьте ещё раз.');
}
if (empty($_POST) && empty($_FILES) && !empty($_SERVER['CONTENT_LENGTH'])) {
    mail_fail(413, 'Фото слишком большие. Уберите часть и отправьте ещё раз.');
}

$phone = mail_phone(isset($_POST['phone']) ? $_POST['phone'] : '');
if (!$phone) {
    mail_fail(422, 'Введите корректный телефон с кодом страны, например +375 29 123-45-67.');
}
$name = mail_plain(isset($_POST['name']) ? $_POST['name'] : '', 80);
$car = mail_plain(isset($_POST['car_brand']) ? $_POST['car_brand'] : '', 80);
$message = mail_plain(isset($_POST['message']) ? $_POST['message'] : '', $CONFIG['max_message']);
$place = mail_plain(isset($_POST['pos-name']) ? $_POST['pos-name'] : '', 120);
$insurance = mail_plain(isset($_POST['insurance']) ? $_POST['insurance'] : '', 40);
if (!in_array($insurance, ['автогражданка', 'КАСКО', 'нет, за свой счёт', 'нужна консультация'], true)) {
    $insurance = '';
}
$photos = mail_photos($CONFIG);
register_shutdown_function('mail_cleanup', $photos);
if (count($photos) < 3) {
    mail_fail(422, 'Добавьте минимум 3 фото повреждений.');
}
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '0.0.0.0';
if (!lead_guard_allow($ip, $phone, $CONFIG['rate_limit'], $CONFIG['phone_limit'], $CONFIG['rate_window'])) {
    mail_fail(429, 'Слишком много заявок подряд. Подождите 10 минут или позвоните: +375 33 622-52-22.');
}

$smtp = is_array($CONFIG['smtp']) ? $CONFIG['smtp'] : [];
$ready = !empty($smtp['host']) && !empty($smtp['user']) && !empty($smtp['pass']);
if (!$ready && !mail_dry()) {
    error_log('mail.php: SMTP не настроен');
    mail_fail(500, 'Заявка не отправилась: почта сайта ещё не настроена. Позвоните: +375 33 622-52-22.');
}
if ($ready && !extension_loaded('openssl') && !mail_dry()) {
    error_log('mail.php: нет расширения openssl');
    mail_fail(500, 'Заявка не отправилась: на сервере не включено шифрование почты. Позвоните: +375 33 622-52-22.');
}

mail_library();

if ($place === '') {
    $place = $photos || $message !== '' ? 'Оценка стоимости ремонта' : 'Обратный звонок';
}
$rows = [
    ['Форма', $place],
    ['Имя', $name],
    ['Телефон', $phone],
    ['Марка', $car],
    ['Страховая', $insurance],
    ['Сообщение', $message],
];
$html = '<table>';
$text = '';
foreach ($rows as $item) {
    if ($item[1] === '') {
        continue;
    }
    $safe = htmlspecialchars($item[1], ENT_QUOTES, 'UTF-8');
    $html .= '<tr><th>' . $item[0] . '</th><td>' . nl2br($safe) . '</td></tr>';
    $text .= $item[0] . ': ' . $item[1] . "\n";
}
$html .= '</table>';
$subject = 'Клиент хочет: ' . $place;

$mail = new PHPMailer\PHPMailer\PHPMailer(true);
try {
    if ($ready) {
        $mail->isSMTP();
        $mail->Host = (string) $smtp['host'];
        $mail->Port = isset($smtp['port']) ? (int) $smtp['port'] : 465;
        $mail->SMTPAuth = true;
        $mail->Username = (string) $smtp['user'];
        $mail->Password = (string) $smtp['pass'];
        $secure = isset($smtp['secure']) ? (string) $smtp['secure'] : 'ssl';
        $mail->SMTPSecure = $secure === 'tls'
            ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS
            : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS;
        $mail->Timeout = 20;
        $ca = __DIR__ . '/cacert.pem';
        if (is_file($ca)) {
            $mail->SMTPOptions = ['ssl' => [
                'cafile' => $ca,
                'verify_peer' => true,
                'verify_peer_name' => true,
            ]];
        }
    }
    $language = __DIR__ . '/vendor/phpmailer/phpmailer/language/';
    if (is_dir($language)) {
        $mail->setLanguage('ru', $language);
    }
    $mail->CharSet = PHPMailer\PHPMailer\PHPMailer::CHARSET_UTF8;
    $mail->setFrom($CONFIG['from'], $CONFIG['from_name']);
    $mail->addAddress($CONFIG['to']);
    $mail->Subject = $subject;
    $mail->isHTML(true);
    $mail->Body = $html;
    $mail->AltBody = $text;
    foreach ($photos as $photo) {
        $mail->addAttachment($photo['path'], $photo['name'], 'base64', $photo['mime']);
    }
    if (mail_dry()) {
        lead_guard_consume();
        mail_cleanup($photos);
        mail_reply(200, ['ok' => true]);
    }
    $mail->send();
} catch (Exception $e) {
    error_log('mail.php: ' . $mail->ErrorInfo);
    mail_telegram($CONFIG, $text, $photos);
    mail_cleanup($photos);
    mail_fail(502, 'Письмо не отправилось. Попробуйте ещё раз через минуту или позвоните: +375 33 622-52-22.');
}

mail_telegram($CONFIG, $text, $photos);
lead_guard_consume();
mail_cleanup($photos);

mail_reply(200, ['ok' => true]);
