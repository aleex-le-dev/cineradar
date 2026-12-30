<?php
// Popcorn — relais TMDB : l'appli appelle tmdb.php?p=/movie/123&… et le serveur ajoute la clé.
// La clé TMDB reste sur le serveur (api-config.php), elle n'est plus envoyée aux navigateurs.
// Seules les adresses dont l'appli a besoin passent (lecture seule).
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('Referrer-Policy: same-origin');

function bye(int $code, string $msg): never {
    http_response_code($code);
    header('Cache-Control: no-store');
    echo json_encode(['status_message' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') bye(405, 'GET seulement');

$cfgFile = __DIR__ . '/api-config.php';
$cfg = is_file($cfgFile) ? require $cfgFile : [];
$key = (string) ($cfg['tmdb_key'] ?? '');
if ($key === '') bye(503, 'Clé TMDB absente du serveur (api-config.php : tmdb_key)');

// réservé aux personnes connectées : même cookie signé que api.php
// shortcut: ne vérifie pas « Déconnecter mes autres appareils », à ajouter si le relais donne un jour accès à des données privées
$raw = is_string($_COOKIE['cr_auth'] ?? null) ? $_COOKIE['cr_auth'] : '';
[$payload, $sig] = array_pad(explode('.', $raw, 2), 2, '');
$secret = (string) ($cfg['secret'] ?? '');
$good = rtrim(strtr(base64_encode(hash_hmac('sha256', $payload, $secret, true)), '+/', '-_'), '=');
$user = json_decode((string) base64_decode(strtr($payload, '-_', '+/')), true);
if (strlen($secret) < 32 || !hash_equals($good, $sig) || ($user['exp'] ?? 0) < time()) bye(401, 'Non connecté');

// adresses utilisées par l'appli, et rien d'autre
$path = (string) ($_GET['p'] ?? '');
$ok = '#^/(search/(multi|tv|movie)'
    . '|discover/(movie|tv)'
    . '|genre/(movie|tv)/list'
    . '|(movie|tv)/\d{1,9}(/(recommendations|similar|keywords|watch/providers|videos|season/\d{1,4}/videos))?'
    . ')$#';
if (!preg_match($ok, $path)) bye(400, 'Adresse non autorisée');

// paramètres : noms simples, valeurs courtes ; jamais de clé venant du navigateur
$query = [];
foreach ($_GET as $name => $value) {
    if ($name === 'p' || $name === 'api_key' || !is_string($value)) continue;
    if (!preg_match('/^[a-z_]{1,30}(\.(gte|lte))?$/', (string) $name) || strlen($value) > 200) bye(400, 'Paramètre refusé');
    $query[$name] = $value;
}
// PHP remplace les « . » des noms de paramètres par « _ » : on les remet pour TMDB
$fixed = [];
foreach ($query as $name => $value) $fixed[preg_replace('/_(gte|lte)$/', '.$1', (string) $name)] = $value;

$url = 'https://api.themoviedb.org/3' . $path . '?' . http_build_query($fixed);
$headers = ['Accept: application/json'];
if (strlen($key) > 40) $headers[] = 'Authorization: Bearer ' . $key;
else $url .= '&api_key=' . urlencode($key);

$ch = curl_init($url);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_HTTPHEADER => $headers]);
$body = curl_exec($ch);
$code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);
if ($body === false || $code === 0) bye(502, 'TMDB injoignable');

http_response_code($code);
// le navigateur peut garder la réponse quelques minutes (l'appli a aussi son propre cache)
header('Cache-Control: ' . ($code === 200 ? 'private, max-age=600' : 'no-store'));
echo $body;
