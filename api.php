<?php
// CinéRadar — mini API : connexion Google + une liste par compte.
// Actions : config, me, login, logout, lists, save, export, delete   (api.php?action=…)
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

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
    return $user;
}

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
function todayParis(): string { return (new DateTimeImmutable('now', new DateTimeZone(PUSH_TZ)))->format('Y-m-d'); }
function todayNotification(array $p): array {
    if (($p['testAt'] ?? 0) > time() - 300) {
        return ['title' => "🎬 Aujourd'hui : Film test", 'body' => 'Les notifications marchent ! Tu seras prévenu le jour des sorties de ta liste, vers 9 h.', 'url' => './?view=agenda'];
    }
    $today = todayParis();
    $ev = array_values(array_filter($p['events'] ?? [], fn($e) => $e['d'] === $today));
    if (!$ev) return [];
    if (count($ev) === 1) {
        $e = $ev[0];
        return ['title' => "🎬 Aujourd'hui : " . $e['t'], 'body' => $e['l'] ?: 'Sortie du jour', 'url' => './?view=agenda',
            'image' => $e['p'] ? 'https://image.tmdb.org/t/p/w500' . $e['p'] : ''];
    }
    $names = array_map(fn($e) => $e['t'] . ($e['l'] ? ' (' . $e['l'] . ')' : ''), $ev);
    return ['title' => '🎬 ' . count($ev) . " sorties aujourd'hui", 'body' => implode(' · ', $names), 'url' => './?view=agenda'];
}

// Tâche planifiée (Plesk) : https://…/api.php?action=cron&key=… chaque jour vers 9 h
if (($_GET['action'] ?? '') === 'cron') {
    if (strlen($SECRET) < 32 || !hash_equals(hash_hmac('sha256', 'cron', $SECRET), (string) ($_GET['key'] ?? ''))) fail('Refusé', 403);
    $v = vapidKeys();
    $today = todayParis();
    $users = 0; $sent = 0;
    foreach (glob(DATA_DIR . '/*.push.php') ?: [] as $f) {
        $p = loadPush($f);
        if (($p['sent'] ?? '') === $today || !$p['subs']) continue;
        if (!array_filter($p['events'] ?? [], fn($e) => $e['d'] === $today)) continue;
        $p['sent'] = $today; // une seule notification par jour, même si la tâche tourne deux fois
        $users++;
        $sent += pushToAll($f, $p, $v);
    }
    out(['ok' => true, 'date' => $today, 'users' => $users, 'sent' => $sent]);
}

// Protection CSRF : en-tête impossible à envoyer depuis un autre site sans CORS
if (($_SERVER['HTTP_X_CINERADAR'] ?? '') !== '1') fail('Requête refusée', 403);

if ($action === 'config') out(['clientId' => $CLIENT_ID, 'vapid' => vapidKeys()['pub']]);
if ($CLIENT_ID === '' || strlen($SECRET) < 32) fail('Serveur non configuré (api-config.php)', 500);

$body = $method === 'POST' ? json_decode((string) file_get_contents('php://input'), true) : null;

switch ("$method $action") {
    case 'POST login':
        $user = verifyGoogle((string) ($body['credential'] ?? ''), $CLIENT_ID);
        issueSession($user, $SECRET);
        out(publicUser($user));

    case 'POST logout':
        setAuthCookie('', time() - 3600);
        out(['ok' => true]);

    case 'GET me':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        // session prolongée à chaque visite (au plus une fois par jour) : on ne se fait plus déconnecter
        // 30 jours après la connexion si on utilise le site régulièrement
        if (($user['exp'] ?? 0) - time() < (SESSION_DAYS - 1) * 86400) { unset($user['exp']); issueSession($user, $SECRET); }
        out(publicUser($user));

    case 'GET lists':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $file = dataFile($user, $SECRET);
        if (is_file($file)) @touch($file); // date de dernière activité (durée de conservation)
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
        header('Content-Disposition: attachment; filename="cineradar-mes-donnees.json"');
        out([
            'service' => 'CinéRadar — https://pandou.salutalex.fr',
            'exporte_le' => date('c'),
            'compte' => publicUser($user),
            'listes' => array_intersect_key(loadLists(dataFile($user, $SECRET)), ['movie' => 1, 'tv' => 1]),
        ]);

    // RGPD : droit à l'effacement (supprime la liste et ferme la session)
    case 'POST delete':
        $user = currentUser($SECRET) ?? fail('Non connecté', 401);
        $file = dataFile($user, $SECRET);
        if (is_file($file) && !unlink($file)) fail('Suppression impossible', 500);
        @unlink($file . '.lock');
        @unlink(pushFile($user, $SECRET)); // abonnements aux notifications et dates de sortie
        setAuthCookie('', time() - 3600);
        out(['ok' => true]);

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
