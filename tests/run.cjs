// Tests de Popcorn dans un vrai navigateur (Chrome sans fenêtre), avec un faux serveur (api.php simulé).
// Les appels TMDB sont réels : il faut api-config.php (tmdb_key) et une connexion internet.
// Usage : node tests/run.cjs        (CHROME=chemin/vers/chrome pour un autre navigateur)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const chrome = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => fs.existsSync(p));
if (!chrome) { console.error('Chrome introuvable : définis CHROME=…'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cineradar-tests-'));
const fileUrl = (p) => 'file:///' + p.split(String.fromCharCode(92)).join('/').replace(/ /g, '%20');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace('<head>', `<head><base href="${fileUrl(root)}/">`);
// clé TMDB du serveur (api-config.php, jamais commité) : le faux serveur s'en sert pour relayer tmdb.php vers TMDB
const cfgPhp = fs.existsSync(path.join(root, 'api-config.php')) ? fs.readFileSync(path.join(root, 'api-config.php'), 'utf8') : '';
const tmdbKey = (cfgPhp.match(/'tmdb_key'\s*=>\s*'([^']*)'/) || [])[1] || '';
html = html.replace('  <script src="app.js', `<script>window.__TMDB_KEY = ${JSON.stringify(tmdbKey)};\n${fs.readFileSync(path.join(__dirname, 'mock-server.js'), 'utf8')}</script>\n  <script src="app.js`);
html = html.replace('</body>', `<script>${fs.readFileSync(path.join(__dirname, 'suite.js'), 'utf8')}</script></body>`);
// En-têtes de sécurité : chaque script inline d'index.html doit être autorisé par son empreinte dans .htaccess
{
  const src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const csp = fs.readFileSync(path.join(root, '.htaccess'), 'utf8');
  for (const [, code] of src.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    const h = require('crypto').createHash('sha256').update(code).digest('base64');
    if (!csp.includes(`'sha256-${h}'`)) { console.error(`.htaccess : script inline non autorisé, ajoute 'sha256-${h}' à script-src`); process.exit(1); }
  }
}
const page = path.join(tmp, 'test.html');
fs.writeFileSync(page, html);

const dom = execFileSync(chrome, [
  '--headless=new', '--disable-gpu', '--window-size=1200,900', '--allow-file-access-from-files', `--user-data-dir=${path.join(tmp, 'profile')}`,
  '--virtual-time-budget=90000', '--dump-dom', fileUrl(page),
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 240000 });
const m = dom.match(/<pre id="RESULTS">([\s\S]*?)<\/pre>/);
fs.rmSync(tmp, { recursive: true, force: true });
if (!m) { console.error('Aucun résultat : la page n’a pas fini les tests'); process.exit(1); }
const out = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
console.log(out);
const failed = out.split('\n').filter((l) => !l.startsWith('ok ')).length;
console.log(failed ? `\n${failed} échec(s)` : '\nTout est bon');
process.exit(failed ? 1 : 0);
