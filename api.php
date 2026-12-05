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
        if (basename($f) !== 'index.php' && filemtime($f) < $limit) { @unlink($f); @unlink($f . '.lock'); }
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

// Protection CSRF : en-tête impossible à envoyer depuis un autre site sans CORS
if (($_SERVER['HTTP_X_CINERADAR'] ?? '') !== '1') fail('Requête refusée', 403);

if ($action === 'config') out(['clientId' => $CLIENT_ID]);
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
        setAuthCookie('', time() - 3600);
        out(['ok' => true]);

    default:
        fail('Action inconnue', 404);
}
