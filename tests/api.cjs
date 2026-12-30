// Tests du vrai serveur (api.php, tmdb.php) avec PHP en local, dans un dossier temporaire : aucune donnée réelle.
// Usage : node tests/api.cjs        (PHP=chemin/vers/php si « php » n'est pas dans le PATH)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const winget = path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages');
const php = [process.env.PHP, 'php',
  ...(fs.existsSync(winget) ? fs.readdirSync(winget).filter((d) => d.startsWith('PHP.PHP') && !d.endsWith('.db')).map((d) => path.join(winget, d, 'php.exe')) : []),
].find((p) => p && spawnSync(p, ['-v']).status === 0);
if (!php) { console.error('PHP introuvable : installe PHP 8 ou définis PHP=…'); process.exit(2); }

const root = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'popcorn-api-'));
const SECRET = 's'.repeat(64);
for (const f of ['api.php', 'tmdb.php']) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
fs.writeFileSync(path.join(tmp, 'api-config.php'), `<?php return ['google_client_id' => 'x', 'secret' => '${SECRET}', 'tmdb_key' => 'x'];`);

const now = () => Math.floor(Date.now() / 1000);
const hmac = (s, enc) => crypto.createHmac('sha256', SECRET).update(s).digest(enc);
const cookie = (sub, extra = {}) => {
  const p = Buffer.from(JSON.stringify({ sub, email: sub + '@example.com', name: sub, iat: now() - 100, exp: now() + 9999, ...extra })).toString('base64url');
  return `cr_auth=${p}.${hmac(p, 'base64url')}`;
};
const file = (sub, ext = '') => path.join(tmp, 'data', hmac('user:' + sub, 'hex') + ext + '.php');

let failed = 0;
const check = (name, ok, info) => { if (!ok) failed++; console.log(`${ok ? 'ok' : 'ÉCHEC'} ${name}${ok ? '' : ' ' + JSON.stringify(info)}`); };

(async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const ext = process.platform === 'win32'
    ? ['-d', `extension_dir=${path.join(spawnSync(php, ['-r', 'echo dirname(PHP_BINARY);']).stdout.toString(), 'ext')}`, '-d', 'extension=mbstring', '-d', 'extension=openssl', '-d', 'extension=curl'] : [];
  const srv = spawn(php, [...ext, '-S', `127.0.0.1:${port}`, '-t', tmp], { stdio: 'ignore' });
  const call = async (action, ck, body) => {
    const r = await fetch(`http://127.0.0.1:${port}/api.php?action=${action}`, {
      method: body ? 'POST' : 'GET', headers: { 'X-CineRadar': '1', ...(ck ? { cookie: ck } : {}) }, body: body && JSON.stringify(body),
    });
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch { j = { text }; }
    return { s: r.status, j, set: r.headers.get('set-cookie') || '' };
  };
  const relay = async (ck) => (await fetch(`http://127.0.0.1:${port}/tmdb.php?p=/interdit`, { headers: ck ? { cookie: ck } : {} })).status;
  try {
    for (let i = 0; ; i++) {
      try { await fetch(`http://127.0.0.1:${port}/api.php`); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)); }
    }
    let r;
    const A = cookie('a'), B = cookie('b');
    const film = (id, u, more = {}) => ({ id, title: 'Film ' + id, status: 'todo', u, ...more });
    const t = Date.now();

    // connexion
    check('sans cookie : refusé', (r = await call('me')).s === 401, r);
    check('cookie valide : accepté', (r = await call('me', A)).s === 200 && r.j.email === 'a@example.com', r);
    check('connexion prolongée', /cr_auth=/.test(r.set), r.set);
    check('cookie modifié : refusé', (r = await call('me', A.slice(0, -3) + 'AAA')).s === 401, r);
    check('cookie expiré : refusé', (r = await call('me', cookie('a', { exp: now() - 1 }))).s === 401, r);
    check('relais TMDB sans compte : refusé', await relay() === 401);
    check('relais TMDB, cookie expiré : refusé', await relay(cookie('a', { exp: now() - 1 })) === 401);
    check('relais TMDB connecté : passe', await relay(A) === 400); // 400 = connecté, mais adresse interdite

    // fusion des listes
    const save = (ck, movie, removed = {}) => call('save', ck, { lists: { movie, tv: [] }, removed });
    await save(A, [film(1, t), film(2, t)]);
    r = await save(A, [film(1, t + 5, { status: 'seen', like: 1 }), film(2, t - 5, { status: 'seen' })]);
    const st = (id) => r.j.lists.movie.find((i) => i.id === id)?.status;
    check('fusion : le plus récent gagne', st(1) === 'seen' && st(2) === 'todo', r);
    r = await save(A, [], { movie: { 2: t + 10 } });
    check('titre retiré', !st(2) && st(1) === 'seen', r);
    r = await save(A, [film(2, t + 1)]);
    check('un ancien appareil ne remet pas un titre retiré', !st(2), r);

    // fichier abîmé : erreur, et rien n'est écrasé
    const good = fs.readFileSync(file('a'));
    fs.writeFileSync(file('a'), good.subarray(0, good.length - 20));
    check('liste illisible : erreur, pas une liste vide', (r = await call('lists', A)).s === 500 && !!r.j.error, r);
    check('liste illisible : pas écrasée', (r = await save(A, [film(9, t)])).s === 500 && fs.readFileSync(file('a')).length === good.length - 20, r);
    fs.writeFileSync(file('a'), good);

    // amis
    await call('pseudo', A, { pseudo: 'Alice' });
    await call('pseudo', B, { pseudo: 'Bob' });
    check('pseudo déjà pris', (r = await call('pseudo', B, { pseudo: 'alice' })).s === 409, r);
    await call('friend-add', B, { pseudo: 'Alice' });
    check('ami non réciproque : liste cachée', (r = await call('friend&p=Alice', B)).s === 403, r);
    await save(A, [film(3, t)]);
    await call('friend-add', A, { pseudo: 'Bob' });
    r = await call('friend&p=Alice', B);
    check('ami réciproque : titres aimés seulement', r.s === 200 && r.j.movie.map((i) => i.id).join() === '1', r);

    // déconnexions
    r = await call('logout-all', A, {});
    const A2 = r.set.split(';')[0];
    check('« Déconnecter mes autres appareils »', (await call('me', A)).s === 401 && (await call('me', A2)).s === 200, r);
    r = await call('delete', A2, {});
    check('compte supprimé : fichiers effacés', r.s === 200 && !fs.existsSync(file('a')) && !fs.existsSync(file('a', '.social')), r);
    check('compte supprimé : anciens appareils refusés', (r = await call('save', A, { lists: { movie: [film(1, t)], tv: [] } })).s === 401 && !fs.existsSync(file('a')), r);
    check('compte supprimé : nouvelle connexion possible', (r = await call('lists', cookie('a', { iat: now() + 1 }))).s === 200 && !r.j.movie.length, r);
  } catch (e) { check('exception', false, String(e.stack)); }
  const closed = new Promise((r) => srv.once('exit', r));
  srv.kill();
  await closed;
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `\n${failed} échec(s)` : '\nServeur : tout est bon');
  process.exit(failed ? 1 : 0);
})();
