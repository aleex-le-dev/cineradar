<?php
// Popcorn — mini API : connexion Google + une liste par compte.
// Actions : config, me, login, logout, lists, save, export, delete, prefs, push-*, pseudo, friends…   (api.php?action=…)
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");
header('X-Frame-Options: DENY');
header('Referrer-Policy: same-origin');

const COOKIE = 'cr_auth';
const SESSION_DAYS = 30;
const MAX_ITEMS = 2000;      // par catégorie
const DATA_DIR = __DIR__ . '/data';

$cfgFile = __DIR__ . '/api-config.php';
$cfg = is_file($cfgFile) ? require $cfgFile : [];
$CLIENT_ID = (string) ($cfg['google_client_id'] ?? '');
$SECRET = (string) ($cfg['secret'] ?? '');

function out(mixed $data, int $code = 200): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $msg, int $code): never { out(['error' => $msg], $code); }

function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function unb64u(string $s): string { return (string) base64_decode(strtr($s, '-_', '+/')); }

// ---------- Session : cookie signé (HMAC), pas de fichier de session ----------
function setAuthCookie(string $value, int $expires): void {
    setcookie(COOKIE, $value, [
        'expires' => $expires, 'path' => '/', 'secure' => true,
        'httponly' => true, 'samesite' => 'Lax',
    ]);
}

function issueSession(array $user, string $secret): void {
    $user['exp'] = time() + SESSION_DAYS * 86400;
    $user['iat'] ??= time(); // date de connexion : « Déconnecter mes autres appareils » refuse les plus anciennes
    $payload = b64u(json_encode($user, JSON_UNESCAPED_UNICODE));
    setAuthCookie($payload . '.' . b64u(hash_hmac('sha256', $payload, $secret, true)), $user['exp']);
}

function currentUser(string $secret): ?array {
    $raw = $_COOKIE[COOKIE] ?? '';
    if (!str_contains($raw, '.')) return null;
    [$payload, $sig] = explode('.', $raw, 2);
    if (!hash_equals(b64u(hash_hmac('sha256', $payload, $secret, true)), $sig)) return null;
    $user = json_decode(unb64u($payload), true);
    if (!is_array($user) || ($user['exp'] ?? 0) < time() || empty($user['sub'])) return null;
    // sessions ouvertes avant « Déconnecter mes autres appareils » : refusées
    $rev = (int) (readGuarded(authFile($user, $secret))['rev'] ?? 0);
    if ($rev && (int) ($user['iat'] ?? 0) < $rev) return null;
    return $user;
}
function authFile(array $user, string $secret): string { return substr(dataFile($user, $secret), 0, -4) . '.auth.php'; }

function publicUser(array $u): array {
    return ['name' => $u['name'] ?? '', 'email' => $u['email'] ?? '', 'picture' => $u['picture'] ?? ''];
}

// ---------- Stockage : un fichier par compte ----------
// Les fichiers sont en .php et commencent par un "exit" : même appelés depuis le web, ils ne révèlent rien.
function dataFile(array $user, string $secret): string {
    if (!is_dir(DATA_DIR)) {
        mkdir(DATA_DIR, 0750, true);
        file_put_contents(DATA_DIR . '/.htaccess', "Require all denied\nOptions -Indexes\n");
        file_put_contents(DATA_DIR . '/index.php', "<?php http_response_code(404);\n");
    }
    return DATA_DIR . '/' . hash_hmac('sha256', 'user:' . $user['sub'], $secret) . '.php';
}

const GUARD = "<?php http_response_code(404); exit; ?>\n";

function loadLists(string $file): array {
    if (!is_file($file)) return ['movie' => [], 'tv' => []];
    $json = json_decode(substr((string) file_get_contents($file), strlen(GUARD)), true);
    return is_array($json) ? $json : ['movie' => [], 'tv' => []];
}

function cleanItem(mixed $i): ?array {
    if (!is_array($i) || !is_int($i['id'] ?? null) || $i['id'] <= 0) return null;
    $path = fn($p) => is_string($p) && preg_match('#^/[\w.-]{1,100}$#', $p) ? $p : null;
    $str = fn($s, $n) => is_string($s) ? mb_substr($s, 0, $n) : '';
    return [
        'id' => $i['id'],
        'title' => $str($i['title'] ?? '', 300),
        'year' => preg_match('/^\d{4}$/', (string) ($i['year'] ?? '')) ? (string) $i['year'] : '',
        'poster' => $path($i['poster'] ?? null),
        'backdrop' => $path($i['backdrop'] ?? null),
        'vote' => is_numeric($i['vote'] ?? null) ? max(0, min(10, round((float) $i['vote'], 1))) : 0,
        'votes' => is_int($i['votes'] ?? null) ? max(0, $i['votes']) : 0,
        'overview' => $str($i['overview'] ?? '', 2000),
        'genres' => array_values(array_slice(array_filter(is_array($i['genres'] ?? null) ? $i['genres'] : [], 'is_int'), 0, 10)),
        'status' => in_array($i['status'] ?? null, ['seen', 'todo', 'wait'], true) ? $i['status'] : null, // déjà vu / à voir / à classer
        'src' => ($i['src'] ?? null) === 'netflix' ? 'netflix' : null,                         // importé de Netflix
        'u' => is_int($i['u'] ?? null) && $i['u'] > 0 ? $i['u'] : 0,                            // dernière modification (ms)
        'rate' => is_int($i['rate'] ?? null) && $i['rate'] >= 1 && $i['rate'] <= 5 ? $i['rate'] : 0, // ancienne note (étoiles)
        'like' => in_array($i['like'] ?? null, [1, -1], true) ? $i['like'] : 0,                  // j'ai aimé / pas aimé
        // séries : dernier épisode vu [saison, épisode]
        'prog' => is_array($i['prog'] ?? null) && count($i['prog']) === 2 && is_int($i['prog'][0]) && is_int($i['prog'][1])
            && $i['prog'][0] >= 0 && $i['prog'][0] < 1000 && $i['prog'][1] >= 0 && $i['prog'][1] < 10000 ? array_values($i['prog']) : null,
    ];
}

const TOMBSTONE_DAYS = 180;
// heure du serveur (ms) : les appareils datent leurs modifications avec, même si leur horloge est décalée
function nowMs(): int { return (int) (microtime(true) * 1000); }

// Titres retirés volontairement (pour qu'un import Netflix ne les remette pas)
function goneIds(mixed $del): array {
    $out = [];
    foreach (['movie', 'tv'] as $t) {
        $ids = [];
        foreach ((array) (((array) $del)[$t] ?? []) as $id => $ts) if (ctype_digit((string) $id)) $ids[] = (int) $id;
        $out[$t] = $ids;
    }
    return $out;
}

// Évènements déjà ajoutés à Google Agenda ("tv:123:2026-12-06"), oubliés 60 jours après leur date
function cleanCal(array $keys): array {
    $min = date('Y-m-d', time() - 60 * 86400);
    $ok = [];
    foreach ($keys as $key) {
        if (is_string($key) && preg_match('/^(movie|tv):\d{1,9}:(\d{4}-\d{2}-\d{2})$/', $key, $m) && $m[2] >= $min) $ok[$key] = true;
    }
    return array_slice(array_keys($ok), 0, 3000);
} // titres retirés : mémorisés pour que les autres appareils les retirent aussi

// Fusion titre par titre entre le serveur et un appareil : la modification la plus récente gagne.
// Un appareil resté ouvert avec une ancienne liste ne peut donc plus écraser les changements faits ailleurs.
function saveLists(string $file, mixed $lists, mixed $removed, mixed $cal = []): array {
    if (!is_array($lists)) fail('Liste invalide', 400);
    $lock = fopen($file . '.lock', 'c');
    if ($lock) flock($lock, LOCK_EX);
    try {
        $server = loadLists($file);
        $minTs = (int) (microtime(true) * 1000) - TOMBSTONE_DAYS * 86400000;
        $out = ['del' => [], 'cal' => cleanCal(array_merge($server['cal'] ?? [], is_array($cal) ? $cal : []))];
        foreach (['movie', 'tv'] as $type) {
            // titres retirés (serveur + appareil), en gardant la date la plus récente
            $del = [];
            foreach ([$server['del'][$type] ?? [], is_array($removed[$type] ?? null) ? $removed[$type] : []] as $src) {
                foreach ($src as $id => $ts) {
                    if (ctype_digit((string) $id) && is_int($ts) && $ts > $minTs) $del[(string) $id] = max($del[(string) $id] ?? 0, $ts);
                }
            }
            $byId = [];
            foreach ($server[$type] ?? [] as $it) if ($c = cleanItem($it)) $byId[$c['id']] = $c;
            $items = is_array($lists[$type] ?? null) ? array_slice($lists[$type], 0, MAX_ITEMS) : [];
            foreach ($items as $it) {
                $c = cleanItem($it);
                if (!$c) continue;
                $s = $byId[$c['id']] ?? null;
                if ($s === null) { $byId[$c['id']] = $c; continue; }
                $win = $c['u'] > $s['u'] ? $c : $s;           // égalité : la version du serveur reste
                $other = $win === $c ? $s : $c;
                if (!$win['genres']) $win['genres'] = $other['genres'];
                if (!$win['src']) $win['src'] = $other['src'];
                $byId[$c['id']] = $win;
            }
            $out[$type] = [];
            foreach ($byId as $id => $it) {
                if (($del[(string) $id] ?? -1) >= $it['u']) continue; // retiré après sa dernière modification
                unset($del[(string) $id]);                              // ré-ajouté depuis : la marque ne sert plus
                $out[$type][] = $it;
            }
            $out[$type] = array_slice($out[$type], 0, MAX_ITEMS);
            $out['del'][$type] = (object) $del;
        }
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        file_put_contents($tmp, GUARD . json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
        rename($tmp, $file); // écriture atomique
        return ['movie' => $out['movie'], 'tv' => $out['tv'], 'cal' => $out['cal'], 'gone' => goneIds($out['del'])];
    } finally {
        if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    }
}

// RGPD : les comptes inactifs depuis 3 ans sont supprimés (vérifié de temps en temps)
const INACTIVE_DAYS = 3 * 365;
function purgeInactive(): void {
    if (random_int(1, 50) !== 1 || !is_dir(DATA_DIR)) return;
    $limit = time() - INACTIVE_DAYS * 86400;
    foreach (glob(DATA_DIR . '/*.php') ?: [] as $f) {
        $b = basename($f);
        if ($b !== 'index.php' && $b[0] !== '_' && filemtime($f) < $limit) { @unlink($f); @unlink($f . '.lock'); }
    }
}

// ---------- Vérification du jeton Google ----------
function verifyGoogle(string $credential, string $clientId): array {
    $ch = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($credential));
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
    $body = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $t = $status === 200 ? json_decode((string) $body, true) : null;
    if (!is_array($t)
        || ($t['aud'] ?? '') !== $clientId
        || !in_array($t['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true)
        || (int) ($t['exp'] ?? 0) < time()
        || empty($t['sub'])
    ) fail('Connexion Google refusée', 401);
    return [
        'sub' => (string) $t['sub'],
        'email' => (string) ($t['email'] ?? ''),
        'name' => (string) ($t['name'] ?? $t['given_name'] ?? ''),
        'picture' => (string) ($t['picture'] ?? ''),
    ];
}

// ---------- Routage ----------
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

// ---------- Notifications le jour d'une sortie (Web Push) ----------
// L'appareil envoie ses prochaines dates de sortie ; chaque matin (tâche planifiée vers 9 h),
// le serveur envoie une notification « vide » aux appareils concernés. Le service worker
// vient alors lire le texte du jour (action push-today) : aucun contenu ne passe par le service de push.
const PUSH_TZ = 'Europe/Paris';
const PUSH_HOSTS = '/(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com|web\.push\.apple\.com)$/';

function ensureDataDir(): void {
    if (is_dir(DATA_DIR)) return;
    mkdir(DATA_DIR, 0750, true);
    file_put_contents(DATA_DIR . '/.htaccess', "Require all denied\nOptions -Indexes\n");
    file_put_contents(DATA_DIR . '/index.php', "<?php http_response_code(404);\n");
}
function readGuarded(string $f): ?array {
    if (!is_file($f)) return null;
    $j = json_decode(substr((string) file_get_contents($f), strlen(GUARD)), true);
    return is_array($j) ? $j : null;
}
function writeGuarded(string $f, array $data): void {
    $tmp = $f . '.' . bin2hex(random_bytes(4)) . '.tmp';
    file_put_contents($tmp, GUARD . json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    rename($tmp, $f);
}

// clés VAPID du serveur (créées une fois, gardées dans data/, hors de git)
function vapidKeys(): array {
    $f = DATA_DIR . '/_vapid.php';
    if ($j = readGuarded($f)) return $j;
    ensureDataDir();
    $k = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
    openssl_pkey_export($k, $pem);
    $d = openssl_pkey_get_details($k);
    $pad = fn($v) => str_pad($d['ec'][$v], 32, "\0", STR_PAD_LEFT);
    $j = ['pem' => $pem, 'pub' => b64u("\x04" . $pad('x') . $pad('y'))];
    writeGuarded($f, $j);
    return $j;
}

function prefsFile(array $user, string $secret): string { return substr(dataFile($user, $secret), 0, -4) . '.prefs.php'; }
// ---------- Amis : pseudo unique (registre commun) + liste d'amis par compte ----------
// data/_pseudos.php : "pseudo en minuscules" => ["h" => compte, "p" => pseudo tel qu'écrit]
// <compte>.social.php : ["pseudo" => …, "friends" => [comptes…]] (les amis sont gardés par compte :
// un changement de pseudo ne casse rien)
const PSEUDO_RE = '/^[\p{L}\p{N}_.-]{3,20}$/u';
const MAX_FRIENDS = 200;
function userHash(array $user, string $secret): string { return basename(dataFile($user, $secret), '.php'); }
function socialFile(string $h): string { return DATA_DIR . '/' . $h . '.social.php'; }
function pseudoKey(string $p): string { return mb_strtolower(trim($p)); }
function loadPseudos(): array { return readGuarded(DATA_DIR . '/_pseudos.php') ?? []; }
function loadSocial(string $h): array {
    $s = readGuarded(socialFile($h)) ?? [];
    return ['pseudo' => (string) ($s['pseudo'] ?? ''), 'friends' => array_values(array_filter($s['friends'] ?? [], 'is_string')),
        'ignored' => array_values(array_filter($s['ignored'] ?? [], 'is_string'))];
}
// amis réciproques : chacun a ajouté l'autre (sinon, rien n'est visible)
function isMutual(string $h, string $fh): bool {
    return in_array($fh, loadSocial($h)['friends'], true) && in_array($h, loadSocial($fh)['friends'], true);
}
// comptes qui m'ont ajouté (demandes d'ami) : lus dans les fichiers des autres comptes
function addedMe(string $h): array {
    $out = [];
    foreach (glob(DATA_DIR . '/*.social.php') ?: [] as $f) {
        $fh = basename($f, '.social.php');
        if ($fh !== $h && in_array($h, loadSocial($fh)['friends'], true)) $out[] = $fh;
    }
    return $out;
}
// compte derrière un pseudo (null si inconnu ou compte supprimé entre-temps)
function pseudoOwner(array $reg, string $p): ?string {
    $e = $reg[pseudoKey($p)] ?? null;
    return $e && is_file(socialFile($e['h'])) && loadSocial($e['h'])['pseudo'] !== '' ? $e['h'] : null;
}
// modification du registre : un seul à la fois
function withPseudos(callable $fn): mixed {
    ensureDataDir();
    $lock = fopen(DATA_DIR . '/_pseudos.lock', 'c');
    flock($lock, LOCK_EX);
    try { return $fn(loadPseudos()); } finally { flock($lock, LOCK_UN); fclose($lock); }
}
// titres aimés (déjà vus + « J'ai aimé ») d'un compte, sans rien d'autre de sa liste
function likedOf(string $h): array {
    $l = loadLists(DATA_DIR . '/' . $h . '.php');
    $keep = ['id', 'title', 'year', 'poster', 'backdrop', 'vote', 'votes', 'overview', 'genres'];
    $out = [];
    foreach (['movie', 'tv'] as $t) {
        $out[$t] = [];
        foreach ($l[$t] ?? [] as $i) {
            $like = ($i['like'] ?? 0) ?: (($i['rate'] ?? 0) ? (($i['rate'] >= 3) ? 1 : -1) : 0);
            if (($i['status'] ?? '') === 'seen' && $like === 1) $out[$t][] = array_intersect_key($i, array_flip($keep));
        }
    }
    return $out;
}
function publicMe(array $user, string $secret): array {
    return publicUser($user) + ['pseudo' => loadSocial(userHash($user, $secret))['pseudo']];
}
function pushFile(array $user, string $secret): string { return substr(dataFile($user, $secret), 0, -4) . '.push.php'; }
function loadPush(string $f): array { return readGuarded($f) ?? ['subs' => [], 'events' => []]; }

// signature ES256 : openssl donne du DER, le JWT veut r||s sur 64 octets
function derToRaw(string $der): string {
    $o = 2;
    if (ord($der[1]) & 0x80) $o += ord($der[1]) & 0x7f;
    $int = function () use ($der, &$o) {
        $o++;                       // 0x02 (INTEGER)
        $len = ord($der[$o++]);
        $v = substr($der, $o, $len);
        $o += $len;
        return str_pad(ltrim($v, "\0"), 32, "\0", STR_PAD_LEFT);
    };
    return $int() . $int();
}
function vapidAuth(string $endpoint, array $v): string {
    $u = parse_url($endpoint);
    $h = b64u(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
    $c = b64u(json_encode(['aud' => $u['scheme'] . '://' . $u['host'], 'exp' => time() + 12 * 3600, 'sub' => 'https://pandou.salutalex.fr/']));
    openssl_sign("$h.$c", $der, $v['pem'], OPENSSL_ALGO_SHA256);
    return 'vapid t=' . "$h.$c." . b64u(derToRaw($der)) . ', k=' . $v['pub'];
}
// renvoie le code HTTP du service de push (201 = envoyé ; 404/410 = abonnement expiré)
function sendPush(string $endpoint, array $v): int {
    $ch = curl_init($endpoint);
    curl_setopt_array($ch, [
        CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['Authorization: ' . vapidAuth($endpoint, $v), 'TTL: 43200', 'Urgency: normal', 'Content-Length: 0'],
    ]);
    curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code;
}
// adresse fournie par le service de push du navigateur (Google, Apple, Mozilla, Microsoft, Samsung…) :
// https, vrai nom de domaine, jamais une adresse IP ni un réseau interne
function validEndpoint(mixed $e): bool {
    if (!is_string($e) || strlen($e) > 2000 || !str_starts_with($e, 'https://')) return false;
    $host = strtolower((string) parse_url($e, PHP_URL_HOST));
    if (preg_match(PUSH_HOSTS, $host)) return true;
    if (!preg_match('/^([a-z0-9-]+\.)+[a-z]{2,}$/', $host) || preg_match('/(^|\.)(localhost|local|internal|lan|home|salutalex\.fr)$/', $host)) return false;
    $ips = @gethostbynamel($host) ?: [];
    if (!$ips) return false;
    foreach ($ips as $ip) if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    return true;
}
function pushToAll(string $f, array &$p, array $v): int {
    $sent = 0;
    foreach ($p['subs'] as $i => $s) {
        $code = sendPush($s['endpoint'], $v);
        if ($code === 404 || $code === 410) unset($p['subs'][$i]); // appareil désabonné
        elseif ($code >= 200 && $code < 300) $sent++;
    }
    $p['subs'] = array_values($p['subs']);
    writeGuarded($f, $p);
    return $sent;
}
// ---------- Sorties du jour recalculées par le serveur (TMDB) ----------
// La tâche de 9 h relit les dates sur TMDB pour chaque titre de la liste : si une date a bougé
// depuis la dernière ouverture de l'appli, la notification reste juste.
function tmdbKey(): string {
    static $key = null;
    if ($key !== null) return $key;
    global $cfg;
    return $key = (string) ($cfg['tmdb_key'] ?? '');
}
// plusieurs appels TMDB en parallèle (8 à la fois) : clé => réponse décodée, ou null si échec
function tmdbMulti(array $paths): array {
    $key = tmdbKey();
    $out = [];
    if ($key === '') return array_fill_keys(array_keys($paths), null);
    foreach (array_chunk($paths, 8, true) as $batch) {
        $mh = curl_multi_init();
        $hs = [];
        foreach ($batch as $k => $path) {
            $url = 'https://api.themoviedb.org/3' . $path . (str_contains($path, '?') ? '&' : '?') . 'language=fr-FR';
            $headers = ['Accept: application/json'];
            if (strlen($key) > 40) $headers[] = 'Authorization: Bearer ' . $key; else $url .= '&api_key=' . urlencode($key);
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_HTTPHEADER => $headers]);
            curl_multi_add_handle($mh, $ch);
            $hs[$k] = $ch;
        }
        do { $st = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $st === CURLM_OK);
        foreach ($hs as $k => $ch) {
            $ok = curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200;
            $j = $ok ? json_decode((string) curl_multi_getcontent($ch), true) : null;
            $out[$k] = is_array($j) ? $j : null;
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
        }
        curl_multi_close($mh);
    }
    return $out;
}
// plateformes d'abonnement en France, noms courts (« Prime Video », « Disney+ »…), 2 au plus
function frPlatforms(?array $wp): array {
    $names = [];
    $list = $wp['results']['FR']['flatrate'] ?? [];
    usort($list, fn($a, $b) => ($a['display_priority'] ?? 99) <=> ($b['display_priority'] ?? 99));
    foreach ($list as $x) {
        $n = (string) ($x['provider_name'] ?? '');
        if ($n === '' || stripos($n, 'channel') !== false) continue;
        $n = preg_replace('/\s+(standard\s+)?with\s+ads$/i', '', $n);
        $n = strtr($n, ['Amazon Prime Video' => 'Prime Video', 'Disney Plus' => 'Disney+', 'Apple TV Plus' => 'Apple TV+', 'Paramount Plus' => 'Paramount+']);
        $names[$n] = true;
    }
    return array_slice(array_keys($names), 0, 2);
}
// Séries américaines diffusées le soir (HBO, ABC, AMC…) : c'est la nuit en France, dispo le lendemain.
// Les plateformes mondiales (Netflix, Prime Video, Disney+…) sortent à la même date partout.
const GLOBAL_STREAMERS = '/^(netflix|prime video|amazon( prime video)?|amazon studios|disney\+|apple tv\+?|hulu|paramount\+|peacock|max|crunchyroll)$/i';
function liteTitle(string $type, array $d): array {
    if ($type === 'tv') {
        $net = $d['networks'][0] ?? [];
        $late = !preg_match(GLOBAL_STREAMERS, (string) ($net['name'] ?? '')) && in_array($net['origin_country'] ?? '', ['US', 'CA'], true);
        $eps = [];
        foreach (['last_episode_to_air', 'next_episode_to_air'] as $f) {
            $e = $d[$f] ?? null;
            if (is_array($e) && !empty($e['air_date'])) $eps[] = [(string) $e['air_date'], (int) $e['season_number'], (int) $e['episode_number']];
        }
        return ['eps' => $eps, 'late' => $late, 'net' => (string) ($net['name'] ?? ''), 'fr' => frPlatforms($d['watch/providers'] ?? null),
            'done' => in_array($d['status'] ?? '', ['Ended', 'Canceled'], true)];
    }
    $rel = [];
    foreach ($d['release_dates']['results'] ?? [] as $r) {
        if (($r['iso_3166_1'] ?? '') !== 'FR') continue;
        foreach ($r['release_dates'] ?? [] as $x) if (in_array($x['type'] ?? 0, [2, 3, 4], true)) $rel[] = [substr((string) $x['release_date'], 0, 10), (int) $x['type']];
    }
    return ['rel' => $rel, 'date' => (string) ($d['release_date'] ?? ''), 'fr' => frPlatforms($d['watch/providers'] ?? null), 'done' => false];
}
function liteEvent(string $type, array $L, string $today): ?string {
    $where = $L['fr'] ? implode(', ', $L['fr']) : ($L['net'] ?? '');
    if ($type === 'tv') {
        foreach ($L['eps'] as [$date, $s, $e]) {
            $fr = $L['late'] ? date('Y-m-d', strtotime($date . ' +1 day')) : $date;
            if ($fr !== $today) continue;
            $what = $e === 1 ? ($s === 1 ? 'Nouvelle série · Saison 1 · Épisode 1' : "Saison $s · Épisode 1") : "Saison $s · Épisode $e";
            return $what . ($where ? " · $where" : '');
        }
        return null;
    }
    foreach ($L['rel'] as [$date, $t]) {
        if ($date !== $today) continue;
        return $t === 4 ? 'En streaming' . ($where ? " · $where" : '') : 'Au cinéma';
    }
    if (!$L['rel'] && $L['date'] === $today) return 'Sortie';
    return null;
}
// sorties du jour pour un compte, à partir de sa liste ; null si TMDB est injoignable
function computeToday(array $lists, string $today, array &$cache): ?array {
    $want = [];
    $minYear = (int) date('Y') - 1;
    foreach ($lists['tv'] ?? [] as $i) $want['tv:' . $i['id']] = $i;
    foreach ($lists['movie'] ?? [] as $i) if (($i['year'] ?? '') === '' || (int) $i['year'] >= $minYear) $want['movie:' . $i['id']] = $i;
    $fetch = [];
    foreach ($want as $k => $i) {
        $c = $cache[$k] ?? null;
        $ttl = !empty($c['L']['done']) ? 7 * 86400 : 6 * 3600; // séries terminées : relues chaque semaine
        if (!$c || $c['t'] < time() - $ttl) {
            [$type, $id] = explode(':', $k);
            $fetch[$k] = "/$type/$id?append_to_response=" . ($type === 'movie' ? 'release_dates,watch/providers' : 'watch/providers');
        }
    }
    $failed = 0;
    foreach (tmdbMulti($fetch) as $k => $d) {
        if ($d === null) { $failed++; continue; }
        $cache[$k] = ['t' => time(), 'L' => liteTitle(explode(':', $k)[0], $d)];
    }
    if ($fetch && $failed > count($fetch) / 2) return null; // TMDB en panne : on garde les dates de l'appareil
    $ev = [];
    foreach ($want as $k => $i) {
        if (!isset($cache[$k])) continue;
        $type = explode(':', $k)[0];
        $l = liteEvent($type, $cache[$k]['L'], $today);
        if ($l !== null) $ev[] = ['d' => $today, 't' => (string) $i['title'], 'l' => $l, 'p' => (string) ($i['poster'] ?? '')];
    }
    return $ev;
}
function loadTmdbCache(): array {
    $c = readGuarded(DATA_DIR . '/_tmdb.php') ?? [];
    return array_filter($c, fn($x) => ($x['t'] ?? 0) > time() - 8 * 86400);
}

function todayParis(): string { return (new DateTimeImmutable('now', new DateTimeZone(PUSH_TZ)))->format('Y-m-d'); }
function todayNotification(array $p): array {
    if (($p['testAt'] ?? 0) > time() - 300) {
        return ['title' => "🎬 Sortie aujourd'hui", 'body' => 'Film test — Saison 1 · Épisode 1 · Netflix', 'url' => './?view=agenda'];
    }
    $today = todayParis();
    // calculé par la tâche de 9 h (dates TMDB du jour), sinon les dates envoyées par l'appareil
    $ev = ($p['today']['d'] ?? '') === $today ? $p['today']['ev']
        : array_values(array_filter($p['events'] ?? [], fn($e) => $e['d'] === $today));
    if (!$ev) return [];
    // « Sortie aujourd'hui », puis : titre — saison · épisode · plateforme
    $line = fn($e) => $e['t'] . ($e['l'] ? ' — ' . $e['l'] : '');
    if (count($ev) === 1) {
        $e = $ev[0];
        return ['title' => "🎬 Sortie aujourd'hui", 'body' => $line($e), 'url' => './?view=agenda',
            'image' => $e['p'] ? 'https://image.tmdb.org/t/p/w500' . $e['p'] : ''];
    }
    return ['title' => '🎬 ' . count($ev) . " sorties aujourd'hui", 'body' => implode("\n", array_map($line, $ev)), 'url' => './?view=agenda'];
}

// Tâche planifiée (Plesk) : https://…/api.php?action=cron&key=… chaque jour vers 9 h
if (($_GET['action'] ?? '') === 'cron') {
    if (strlen($SECRET) < 32 || !hash_equals(hash_hmac('sha256', 'cron', $SECRET), (string) ($_GET['key'] ?? ''))) fail('Refusé', 403);
    set_time_limit(300);
    ignore_user_abort(true);
    $v = vapidKeys();
    $today = todayParis();
    $users = 0; $sent = 0; $fromTmdb = 0;
    $cache = loadTmdbCache();
    foreach (glob(DATA_DIR . '/*.push.php') ?: [] as $f) {
        $p = loadPush($f);
        if (($p['sent'] ?? '') === $today || !$p['subs']) continue;
        $ev = computeToday(loadLists(substr($f, 0, -strlen('.push.php')) . '.php'), $today, $cache);
        if ($ev === null) $ev = array_values(array_filter($p['events'] ?? [], fn($e) => $e['d'] === $today));
        else $fromTmdb++;
        $p['today'] = ['d' => $today, 'ev' => array_slice($ev, 0, 20)];
        if (!$ev) { writeGuarded($f, $p); continue; }
        $p['sent'] = $today; // une seule notification par jour, même si la tâche tourne deux fois
        $users++;
        $sent += pushToAll($f, $p, $v);
    }
    ensureDataDir();
    writeGuarded(DATA_DIR . '/_tmdb.php', $cache);
    // dernière exécution : affichée dans le menu du compte (on voit tout de suite si la tâche ne tourne plus)
    writeGuarded(DATA_DIR . '/_cron.php', ['at' => time(), 'date' => $today, 'users' => $users, 'sent' => $sent, 'tmdb' => $fromTmdb]);
    out(['ok' => true, 'date' => $today, 'users' => $users, 'sent' => $sent]);
}

// Protection CSRF : en-tête impossible à envoyer depuis un autre site sans CORS
if (($_SERVER['HTTP_X_CINERADAR'] ?? '') !== '1') fail('Requête refusée', 403);

if ($action === 'config') out(['clientId' => $CLIENT_ID, 'vapid' => vapidKeys()['pub'], 'cronAt' => (int) (readGuarded(DATA_DIR . '/_cron.php')['at'] ?? 0)]);
if ($CLIENT_ID === '' || strlen($SECRET) < 32) fail('Serveur non configuré (api-config.php)', 500);

$body = $method === 'POST' ? json_decode((string) file_get_contents('php://input'), true) : null;

switch ("$method $action") {
    case 'POST login':
        $user = verifyGoogle((string) ($body['credential'] ?? ''), $CLIENT_ID);
        issueSession($user, $SECRET);
        out(publicMe($user, $SECRET));

    case 'POST logout':
        setAuthCookie('', time() - 3600);
        out(['ok' => true]);

    // « Déconnecter mes autres appareils » : toutes les sessions plus anciennes sont refusées ; celle-ci est renouvelée
    case 'POST logout-all':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        ensureDataDir();
        $now = time();
        writeGuarded(authFile($user, $SECRET), ['rev' => $now]);
        unset($user['exp']);
        $user['iat'] = $now;
        issueSession($user, $SECRET);
        out(['ok' => true]);

    case 'GET me':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        // session prolongée à chaque visite (au plus une fois par jour) : on ne se fait plus déconnecter
        // 30 jours après la connexion si on utilise le site régulièrement
        if (($user['exp'] ?? 0) - time() < (SESSION_DAYS - 1) * 86400) { unset($user['exp']); issueSession($user, $SECRET); }
        out(publicMe($user, $SECRET));

    case 'GET lists':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $file = dataFile($user, $SECRET);
        // date de dernière activité (durée de conservation) : la liste, et les fichiers rarement réécrits
        foreach ([$file, prefsFile($user, $SECRET), socialFile(userHash($user, $SECRET))] as $f) if (is_file($f)) @touch($f);
        purgeInactive();
        $l = loadLists($file);
        out(['movie' => $l['movie'] ?? [], 'tv' => $l['tv'] ?? [], 'cal' => $l['cal'] ?? [], 'gone' => goneIds($l['del'] ?? []), 'now' => nowMs()]);

    case 'POST save':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $merged = saveLists(dataFile($user, $SECRET), $body['lists'] ?? null, $body['removed'] ?? [], $body['cal'] ?? []);
        out(['ok' => true, 'lists' => $merged, 'now' => nowMs()]);

    // RGPD : droit d'accès / portabilité (toutes les données détenues sur le compte)
    case 'GET export':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        header('Content-Disposition: attachment; filename="popcorn-mes-donnees.json"');
        out([
            'service' => 'Popcorn — https://pandou.salutalex.fr',
            'exporte_le' => date('c'),
            'compte' => publicUser($user),
            'listes' => array_intersect_key(loadLists(dataFile($user, $SECRET)), ['movie' => 1, 'tv' => 1]),
            'preferences' => readGuarded(prefsFile($user, $SECRET)) ?? [],
            'amis' => (function () use ($user, $SECRET) {
                $s = loadSocial(userHash($user, $SECRET));
                $names = array_column(loadPseudos(), 'p', 'h');
                return ['pseudo' => $s['pseudo'], 'amis' => array_values(array_filter(array_map(fn($h) => $names[$h] ?? null, $s['friends'])))];
            })(),
        ]);

    // RGPD : droit à l'effacement (supprime la liste et ferme la session)
    case 'POST delete':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $file = dataFile($user, $SECRET);
        if (is_file($file) && !unlink($file)) fail('Suppression impossible', 500);
        @unlink($file . '.lock');
        @unlink(pushFile($user, $SECRET)); // abonnements aux notifications et dates de sortie
        @unlink(prefsFile($user, $SECRET)); // mes plateformes
        @unlink(authFile($user, $SECRET));  // date de « Déconnecter mes autres appareils »
        $h = userHash($user, $SECRET); // pseudo libéré, liste d'amis effacée
        withPseudos(function ($reg) use ($h) {
            $reg = array_filter($reg, fn($e) => $e['h'] !== $h);
            writeGuarded(DATA_DIR . '/_pseudos.php', $reg);
        });
        @unlink(socialFile($h));
        setAuthCookie('', time() - 3600);
        out(['ok' => true]);

    // ----- Préférences (mes plateformes), partagées entre les appareils -----
    case 'GET prefs':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        out(readGuarded(prefsFile($user, $SECRET)) ?? ['plats' => [], 'u' => 0]);

    case 'POST prefs':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $f = prefsFile($user, $SECRET);
        $cur = readGuarded($f) ?? ['plats' => [], 'u' => 0];
        $u = is_int($body['u'] ?? null) ? $body['u'] : 0;
        if ($u > ($cur['u'] ?? 0)) { // le plus récent gagne
            $plats = array_values(array_unique(array_filter(is_array($body['plats'] ?? null) ? $body['plats'] : [],
                fn($x) => is_string($x) && preg_match('/^[a-z0-9]{2,20}$/', $x))));
            $cur = ['plats' => array_slice($plats, 0, 30), 'u' => $u];
            ensureDataDir();
            writeGuarded($f, $cur);
        }
        out($cur);

    // ----- Pseudo et amis -----
    case 'GET pseudo-check': // disponibilité, pendant la saisie
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $p = trim((string) ($_GET['p'] ?? ''));
        if (!preg_match(PSEUDO_RE, $p)) out(['ok' => false, 'why' => 'invalid']);
        $owner = pseudoOwner(loadPseudos(), $p);
        out(['ok' => $owner === null || $owner === userHash($user, $SECRET), 'why' => 'taken']);

    case 'POST pseudo':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $p = trim((string) ($body['pseudo'] ?? ''));
        if (!preg_match(PSEUDO_RE, $p)) fail('Pseudo : 3 à 20 lettres, chiffres, « _ », « . » ou « - »', 400);
        $h = userHash($user, $SECRET);
        withPseudos(function ($reg) use ($p, $h) {
            $owner = pseudoOwner($reg, $p);
            if ($owner !== null && $owner !== $h) fail('Ce pseudo est déjà pris', 409);
            $reg = array_filter($reg, fn($e) => $e['h'] !== $h); // l'ancien pseudo est libéré
            $reg[pseudoKey($p)] = ['h' => $h, 'p' => $p];
            $s = loadSocial($h);
            $s['pseudo'] = $p;
            writeGuarded(socialFile($h), $s);
            writeGuarded(DATA_DIR . '/_pseudos.php', $reg);
        });
        out(['ok' => true, 'pseudo' => $p]);

    case 'GET friends':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $s = loadSocial(userHash($user, $SECRET));
        $names = array_column(loadPseudos(), 'p', 'h');
        $list = [];
        $h = userHash($user, $SECRET);
        foreach ($s['friends'] as $fh) {
            if (!isset($names[$fh]) || !is_file(socialFile($fh))) continue; // compte supprimé
            $mutual = in_array($h, loadSocial($fh)['friends'], true);
            $l = $mutual ? likedOf($fh) : ['movie' => [], 'tv' => []];
            $list[] = ['pseudo' => $names[$fh], 'mutual' => $mutual, 'movie' => count($l['movie']), 'tv' => count($l['tv'])];
        }
        // demandes : m'ont ajouté, pas encore ajoutés en retour ni ignorés
        $req = [];
        foreach (addedMe($h) as $fh) {
            if (isset($names[$fh]) && !in_array($fh, $s['friends'], true) && !in_array($fh, $s['ignored'], true)) $req[] = $names[$fh];
        }
        out(['pseudo' => $s['pseudo'], 'friends' => $list, 'requests' => $req]);

    case 'POST friend-add':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $h = userHash($user, $SECRET);
        $fh = pseudoOwner(loadPseudos(), (string) ($body['pseudo'] ?? '')) ?? fail('Aucun compte avec ce pseudo', 404);
        if ($fh === $h) fail("C'est ton propre pseudo", 400);
        $s = loadSocial($h);
        if (!in_array($fh, $s['friends'], true)) {
            if (count($s['friends']) >= MAX_FRIENDS) fail('Trop d\'amis (' . MAX_FRIENDS . ' au maximum)', 400);
            $s['friends'][] = $fh;
            $s['ignored'] = array_values(array_diff($s['ignored'], [$fh]));
            writeGuarded(socialFile($h), $s);
        }
        $mutual = in_array($h, loadSocial($fh)['friends'], true);
        $l = $mutual ? likedOf($fh) : ['movie' => [], 'tv' => []];
        out(['pseudo' => loadPseudos()[pseudoKey((string) $body['pseudo'])]['p'], 'mutual' => $mutual, 'movie' => count($l['movie']), 'tv' => count($l['tv'])]);

    // ignorer une demande d'ami (elle ne s'affiche plus ; l'autre ne voit toujours rien)
    case 'POST friend-ignore':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $h = userHash($user, $SECRET);
        $fh = pseudoOwner(loadPseudos(), (string) ($body['pseudo'] ?? '')) ?? fail('Aucun compte avec ce pseudo', 404);
        $s = loadSocial($h);
        if (!in_array($fh, $s['ignored'], true)) { $s['ignored'] = array_slice([...$s['ignored'], $fh], -500); writeGuarded(socialFile($h), $s); }
        out(['ok' => true]);

    case 'POST friend-del':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $h = userHash($user, $SECRET);
        $fh = pseudoOwner(loadPseudos(), (string) ($body['pseudo'] ?? ''));
        $s = loadSocial($h);
        $s['friends'] = array_values(array_filter($s['friends'], fn($x) => $x !== $fh));
        writeGuarded(socialFile($h), $s);
        out(['ok' => true]);

    // titres aimés d'un ami (seulement si on s'est ajoutés tous les deux)
    case 'GET friend':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $fh = pseudoOwner(loadPseudos(), (string) ($_GET['p'] ?? '')) ?? fail('Aucun compte avec ce pseudo', 404);
        $h = userHash($user, $SECRET);
        if (!in_array($fh, loadSocial($h)['friends'], true)) fail("Ajoute-le d'abord à tes amis", 403);
        if (!isMutual($h, $fh)) fail("En attente : il doit t'ajouter aussi pour que vous voyiez vos listes", 403);
        out(likedOf($fh));

    // ----- Notifications -----
    case 'POST push-sub':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $sub = $body['sub'] ?? null;
        if (!validEndpoint($sub['endpoint'] ?? null)) fail('Abonnement invalide', 400);
        $f = pushFile($user, $SECRET);
        $p = loadPush($f);
        $p['subs'] = array_values(array_filter($p['subs'], fn($s) => $s['endpoint'] !== $sub['endpoint']));
        $p['subs'][] = ['endpoint' => $sub['endpoint']];
        $p['subs'] = array_slice($p['subs'], -5); // 5 appareils au plus
        writeGuarded($f, $p);
        out(['ok' => true]);

    case 'POST push-unsub':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $f = pushFile($user, $SECRET);
        $p = loadPush($f);
        $p['subs'] = array_values(array_filter($p['subs'], fn($s) => $s['endpoint'] !== ($body['endpoint'] ?? '')));
        if (!$p['subs']) { @unlink($f); out(['ok' => true]); } // plus aucun appareil : on oublie aussi les dates
        writeGuarded($f, $p);
        out(['ok' => true]);

    case 'POST push-events':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $f = pushFile($user, $SECRET);
        if (!is_file($f)) out(['ok' => true]); // pas abonné : rien à garder
        $p = loadPush($f);
        $clean = [];
        foreach (array_slice(is_array($body['events'] ?? null) ? $body['events'] : [], 0, 300) as $e) {
            if (!is_array($e) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($e['d'] ?? ''))) continue;
            $clean[] = [
                'd' => $e['d'],
                't' => mb_substr(is_string($e['t'] ?? null) ? $e['t'] : '', 0, 200),
                'l' => mb_substr(is_string($e['l'] ?? null) ? $e['l'] : '', 0, 120),
                'p' => is_string($e['p'] ?? null) && preg_match('#^/[\w.-]{1,100}$#', $e['p']) ? $e['p'] : '',
            ];
        }
        $p['events'] = $clean;
        writeGuarded($f, $p);
        out(['ok' => true]);

    case 'GET push-today':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        out(todayNotification(loadPush(pushFile($user, $SECRET))));

    case 'POST push-test':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $f = pushFile($user, $SECRET);
        $p = loadPush($f);
        if (!$p['subs']) fail('Aucun appareil abonné', 400);
        // envoi différé (15 s au plus) : on répond tout de suite, l'appli peut être fermée entre-temps
        $delay = max(0, min(30, (int) ($body['delay'] ?? 0)));
        if ($delay) {
            ignore_user_abort(true);
            set_time_limit(90);
            echo json_encode(['ok' => true, 'delay' => $delay]);
            if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
            else { header('Connection: close'); @ob_end_flush(); flush(); }
            sleep($delay);
            $p = loadPush($f);
            $p['testAt'] = time();
            pushToAll($f, $p, vapidKeys());
            exit;
        }
        $p['testAt'] = time();
        out(['ok' => true, 'sent' => pushToAll($f, $p, vapidKeys())]);

    default:
        fail('Action inconnue', 404);
}
