// Tests de CinéRadar dans un vrai navigateur (Chrome sans fenêtre), avec un faux serveur (api.php simulé).
// Les appels TMDB sont réels : il faut config.js (clé TMDB) et une connexion internet.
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
html = html.replace('  <script src="config.js"', `<script>${fs.readFileSync(path.join(__dirname, 'mock-server.js'), 'utf8')}</script>\n  <script src="config.js"`);
html = html.replace('</body>', `<script>${fs.readFileSync(path.join(__dirname, 'suite.js'), 'utf8')}</script></body>`);
const page = path.join(tmp, 'test.html');
fs.writeFileSync(page, html);

const dom = execFileSync(chrome, [
  '--headless=new', '--disable-gpu', '--allow-file-access-from-files', `--user-data-dir=${path.join(tmp, 'profile')}`,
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
