// ---------- Compte : connexion Google + liste sur le serveur (api.php) ----------
let googleClientId = '';

async function api(action, body, { keepalive = false } = {}) {
  const t0 = Date.now();
  const res = await fetch(`api.php?action=${action}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    keepalive,
    headers: { 'X-CineRadar': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try { data = await res.json(); } catch { throw Object.assign(new Error('API indisponible'), { status: 0 }); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erreur ' + res.status), { status: res.status });
  if (Number.isInteger(data.now)) clockOffset = Math.round(data.now - (t0 + Date.now()) / 2);
  return data;
}

function saveLists() {
  fetchLiked(); // titre tout juste aimé : ses recommandations
  if (state.user) pushLists();
  else store.set('lists', state.lists); // mode local (sans serveur)
}

// ---------- Synchronisation entre appareils ----------
// Chaque envoi est fusionné titre par titre sur le serveur (la modification la plus récente gagne),
// puis l'appareil reprend la liste fusionnée. Au retour sur l'onglet, la liste est relue.
let editSeq = 0;      // compteur de modifications locales
let syncedAt = 0;     // dernière synchronisation réussie avec le serveur
let pushTimer = null; // envoi programmé
let pushing = null;   // envoi en cours
let clockOffset = 0;  // écart entre l'horloge du serveur et celle de l'appareil
let retryDelay = 0;   // nouvel essai après un échec (3 s, 10 s, 30 s, puis toutes les minutes)
let failNotified = false;

// Date d'une modification, à l'heure du serveur : la plus récente gagne entre les appareils
const stamp = () => Date.now() + clockOffset;

// Dernier état connu du serveur, titre par titre : on n'envoie que ce qui a changé sur l'appareil
const serverSnap = { movie: new Map(), tv: new Map() };
const sig = (i) => `${i.u || 0}|${i.status || ''}|${i.src || ''}|${(i.genres || []).join(',')}|${i.rate || 0}|${i.like || 0}|${(i.prog || []).join('.')}`;
function snapServer(lists) {
  for (const t of ['movie', 'tv']) serverSnap[t] = new Map((lists[t] || []).map((i) => [i.id, sig(i)]));
  // copie sur l'appareil : à la prochaine ouverture, l'appli s'affiche tout de suite avec
  saveListsCache(lists);
}
const saveListsCache = debounce((lists) => {
  if (!state.user) return;
  store.set('listsCache', { movie: lists.movie || [], tv: lists.tv || [], cal: lists.cal || [...state.cal],
    gone: lists.gone || { movie: [...state.gone.movie], tv: [...state.gone.tv] } });
}, 500);
let booting = true; // pendant la vérification de la session au chargement : pas d'envoi ni de relecture
const changedItems = () => ({
  movie: state.lists.movie.filter((i) => serverSnap.movie.get(i.id) !== sig(i)),
  tv: state.lists.tv.filter((i) => serverSnap.tv.get(i.id) !== sig(i)),
});

// Modifications pas encore confirmées par le serveur, gardées sur l'appareil :
// elles survivent à une coupure réseau ou à la fermeture de l'appli, et repartent au prochain essai
const outboxKey = () => 'outbox:' + (state.user?.email || '');
function writeOutbox() {
  if (!state.user) return;
  const prev = store.get(outboxKey(), null);
  const removed = { movie: { ...prev?.removed?.movie, ...state.removed.movie }, tv: { ...prev?.removed?.tv, ...state.removed.tv } };
  store.set(outboxKey(), { lists: changedItems(), removed, cal: [...state.cal] });
}
const hasOutbox = () => !!state.user && !!store.get(outboxKey(), null);

function pushLists() {
  editSeq++;
  writeOutbox();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(flushLists, 600);
}

async function flushLists({ keepalive = false } = {}) {
  clearTimeout(pushTimer);
  pushTimer = null;
  if (!state.user || booting) return; // au démarrage, enter() envoie la boîte d'envoi
  while (pushing) await pushing;
  if (!hasOutbox()) return;
  const seq = editSeq;
  writeOutbox();
  const box = store.get(outboxKey(), null);
  state.removed = { movie: {}, tv: {} }; // désormais dans la boîte d'envoi
  // seuls les titres modifiés partent : l'envoi reste petit, donc garanti même à la fermeture de la page
  const body = { lists: box.lists, removed: box.removed, cal: box.cal };
  const small = keepalive && JSON.stringify(body).length < 60000;
  pushing = (async () => {
    try {
      const res = await api('save', body, { keepalive: small });
      syncedAt = Date.now();
      retryDelay = 0;
      failNotified = false;
      if (res.lists) snapServer(res.lists);
      if (seq === editSeq) {
        localStorage.removeItem('cineradar.' + outboxKey()); // tout est confirmé
        if (!pushTimer && res.lists) adoptLists(res.lists);
      }
    } catch (e) {
      if (e.status === 401) return showLogin('Ta session a expiré, reconnecte-toi.');
      if (keepalive) return; // page en train de se fermer : la boîte d'envoi repartira à la réouverture
      if (!failNotified) toast('Hors connexion : tes changements seront envoyés dès que possible');
      failNotified = true;
      retryDelay = Math.min(60000, retryDelay ? retryDelay * 3 : 3000);
      clearTimeout(pushTimer);
      pushTimer = setTimeout(flushLists, retryDelay);
    } finally {
      pushing = null;
    }
  })();
  return pushing;
}
window.addEventListener('online', () => { if (hasOutbox()) flushLists(); });

// Remplace la liste locale par celle du serveur (sans redessiner si rien n'a changé)
function adoptLists(lists) {
  snapServer(lists);
  if (lists.gone) for (const t of ['movie', 'tv']) state.gone[t] = new Set(lists.gone[t] || []);
  if (Array.isArray(lists.cal)) {
    const cal = new Set(lists.cal);
    if (cal.size !== state.cal.size || [...cal].some((x) => !state.cal.has(x))) { state.cal = cal; render(); }
  }
  const next = { movie: lists.movie || [], tv: lists.tv || [] };
  if (JSON.stringify(next) === JSON.stringify(state.lists)) return;
  state.lists = next;
  fetchLiked(); // titres aimés sur un autre appareil
  render();
}

// Relit la liste du serveur (modifications faites sur un autre appareil)
async function pullLists() {
  if (!state.user || pushing || booting) return;
  if (pushTimer || hasOutbox()) return flushLists(); // envoyer d'abord : le serveur renvoie la liste fusionnée
  const seq = editSeq;
  try {
    const lists = await api('lists');
    syncedAt = Date.now();
    if (seq === editSeq && !pushTimer && !pushing && state.user && !hasOutbox()) adoptLists(lists);
  } catch (e) {
    if (e.status === 401) showLogin('Ta session a expiré, reconnecte-toi.');
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (pushTimer) flushLists({ keepalive: true }); }
  else pullLists().then(autoClassify);
});
window.addEventListener('pagehide', () => { if (pushTimer) flushLists({ keepalive: true }); });
window.addEventListener('focus', () => pullLists());
// page restaurée depuis la mémoire du navigateur (retour arrière, onglet rouvert sur mobile)
window.addEventListener('pageshow', (e) => { if (e.persisted) pullLists(); });

// Paramètres : version de l'appli, en petit tout en bas (la synchro est automatique)
function renderSyncInfo() {
  $('#appVersion').textContent = `Popcorn · version ${APP_VERSION}`;
}

setInterval(() => { if (document.visibilityState === 'visible') pullLists(); }, 60000);

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}

function authError(msg) {
  el.authError.textContent = msg;
  el.authError.hidden = !msg;
}

async function showLogin(error = '', withGoogle = true) {
  booting = false;
  hideSplash();
  localStorage.removeItem('cineradar.me');
  localStorage.removeItem('cineradar.listsCache');
  state.user = null;
  state.lists = { movie: [], tv: [] };
  renderUser();
  render();
  closeSheet();
  if (el.imp.open) el.imp.close();
  if (settingsDlg?.open) settingsDlg.close();
  el.auth.hidden = false;
  document.body.classList.add('locked');
  authError(error);
  if (!withGoogle) return;
  try {
    await loadGoogle();
    google.accounts.id.initialize({ client_id: googleClientId, callback: onGoogleCredential, ux_mode: 'popup' });
    el.gBtn.innerHTML = '';
    google.accounts.id.renderButton(el.gBtn, {
      theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'fr', width: 280,
    });
  } catch {
    authError('Impossible de charger la connexion Google. Vérifie ta connexion internet.');
  }
}

async function onGoogleCredential({ credential }) {
  authError('');
  try {
    const user = await api('login', { credential });
    if (!user.pseudo) store.set('askPseudo', true); // nouveau : on choisit son pseudo
    // un compte était déjà affiché dans cette page : on repart de zéro (amis, fiches, erreurs en mémoire)
    if (appStarted) return location.reload();
    await enter(user);
  } catch (e) {
    authError('Connexion refusée : ' + e.message);
  }
}

// Ajoute à une liste les changements de la boîte d'envoi (le plus récent gagne)
function mergeBox(lists, box) {
  const out = { movie: [...(lists.movie || [])], tv: [...(lists.tv || [])] };
  for (const t of ['movie', 'tv']) {
    for (const it of box.lists?.[t] || []) {
      const i = out[t].findIndex((x) => x.id === it.id);
      if (i < 0) out[t].push(it); else if ((it.u || 0) >= (out[t][i].u || 0)) out[t][i] = it;
    }
    const rm = box.removed?.[t] || {};
    out[t] = out[t].filter((x) => !(x.id in rm) || (x.u || 0) > rm[x.id]);
  }
  return out;
}

async function enter(user) {
  let lists;
  try {
    lists = await withRetry(() => api('lists'));
  } catch (e) {
    return e.status === 401 ? showLogin() : showOffline();
  }
  // autre compte sur cet appareil : ne reprend ni les plateformes ni les notifications du précédent
  if (store.get('lastUser', store.get('me', null)?.email) !== user.email) {
    setPlats([], 0);
    localStorage.removeItem('cineradar.pushSig2');
    await dropPush();
  }
  store.set('lastUser', user.email);
  state.user = user;
  store.set('me', user); // affichage immédiat aux prochaines ouvertures
  // changements faits ici mais jamais arrivés au serveur (réseau coupé, appli fermée) : on les envoie d'abord
  const box = store.get(outboxKey(), null);
  const seqBox = editSeq;
  if (box) {
    try {
      const res = await api('save', { lists: box.lists, removed: box.removed, cal: box.cal });
      if (editSeq === seqBox) localStorage.removeItem('cineradar.' + outboxKey()); // sinon : nouveaux changements à envoyer
      lists = { ...lists, ...res.lists };
    } catch { /* on garde la boîte : nouvel essai à la prochaine modification ou ouverture */ }
  }
  snapServer(lists);
  // envoi raté, ou titre modifié pendant l'envoi : ces changements restent affichés (et repartiront)
  const left = store.get(outboxKey(), null);
  state.lists = left ? mergeBox(lists, left) : { movie: lists.movie || [], tv: lists.tv || [] };
  state.cal = new Set([...(lists.cal || []), ...(left?.cal || [])]);
  for (const t of ['movie', 'tv']) state.gone[t] = new Set([...(lists.gone?.[t] || []), ...Object.keys(left?.removed?.[t] || {}).map(Number)]);
  syncedAt = Date.now();

  // Première connexion : on reprend la liste créée sans compte sur cet appareil
  const local = store.get('lists', null);
  if (!state.lists.movie.length && !state.lists.tv.length && (local?.movie?.length || local?.tv?.length)) {
    state.lists = { movie: local.movie || [], tv: local.tv || [] };
    localStorage.removeItem('cineradar.lists');
    pushLists();
    toast('Ta liste de cet appareil a été ajoutée à ton compte');
  }

  // Titres sans classement (ajoutés avant l'arrivée de « À voir / Déjà vu ») : « Déjà vu » par défaut
  let unclassified = 0;
  // u = 1 : l'emporte sur l'ancien « sans classement » mais jamais sur un vrai changement fait ailleurs
  for (const i of [...state.lists.movie, ...state.lists.tv]) if (!i.status) { i.status = 'seen'; i.u ||= 1; unclassified++; }
  // « À classer » n'existe plus : ces titres passent en « À voir »
  for (const i of [...state.lists.movie, ...state.lists.tv]) if (i.status === 'wait') { i.status = 'todo'; i.u = stamp(); unclassified++; }
  if (unclassified) pushLists();

  el.auth.hidden = true;
  hideSplash();
  document.body.classList.remove('locked');
  renderUser();
  if (!appStarted) startApp(); else { fetchLiked(); render(); }
  booting = false;
  if (hasOutbox()) flushLists(); // modifiés pendant le démarrage
  restoreNav();
  autoClassify();
  if (state.user && fr.list === null) loadFriends(); // demandes d'ami : pastille sur l'onglet « Amis »
  if (store.get('askPseudo', false)) {
    localStorage.removeItem('cineradar.askPseudo');
    if (!user.pseudo) setTimeout(() => openPseudo(true), 600);
  }
  setTimeout(offerInstall, 4000); // proposition d'installer l'appli, sans gêner l'arrivée
  initPush();
  pullPrefs();
}

function renderUser() {
  const u = state.user;
  el.userBtn.hidden = !u;
  el.userMenu.hidden = true;
  if (!u) return;
  const letter = document.createElement('span');
  letter.textContent = (u.name || u.email || '?').trim()[0].toUpperCase();
  el.userBtn.replaceChildren(letter);
  if (u.picture) {
    const img = new Image();
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => el.userBtn.replaceChildren(img); // la photo remplace l'initiale une fois chargée
    img.src = u.picture;
  }
  el.userMenu.querySelector('.who').innerHTML = `<b>${esc(u.name || u.pseudo || u.email)}</b><span>${esc(u.pseudo ? '@' + u.pseudo : u.email)}</span>`;
  $('#setName').textContent = u.name || '';
  $('#setEmail').textContent = u.email || '';
  $('#setPseudo').textContent = u.pseudo || 'Pas encore choisi : tes amis ne peuvent pas t’ajouter';
  $('#pseudoBtn').textContent = u.pseudo ? 'Modifier' : 'Choisir';
}

async function logout() {
  el.userMenu.hidden = true;
  if (pushTimer || pushing) await flushLists(); // envoie la dernière modification en attente
  await dropPush(); // plus de notifications de ce compte sur cet appareil
  try { await api('logout', {}); } catch { /* le cookie expirera de lui-même */ }
  window.google?.accounts?.id?.disableAutoSelect();
  showLogin();
}

el.userBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  el.userMenu.hidden = !el.userMenu.hidden;
  if (!el.userMenu.hidden) pullLists();
});
document.addEventListener('click', (e) => {
  if (!el.userMenu.hidden && !e.target.closest('#userMenu')) el.userMenu.hidden = true;
});
$('#logoutBtn').addEventListener('click', logout);

// ---------- Paramètres ----------
const settingsDlg = $('#settingsDialog');
$('#settingsBtn').addEventListener('click', () => {
  el.userMenu.hidden = true;
  renderSyncInfo();
  renderCronInfo();
  settingsDlg.showModal();
  settingsDlg.focus(); // pas de cercle de focus sur la croix à l’ouverture
  pullLists().then(renderSyncInfo);
});
// Apparence : sombre (par défaut) ou clair, mémorisé sur l'appareil
// (appliqué dès le chargement par un petit script dans <head>, sans éclair de l'autre thème)
function setTheme(t) {
  const light = t === 'light';
  if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  $('meta[name="theme-color"]').content = light ? '#f4f4f7' : '#0a0a0c';
  store.set('theme', light ? 'light' : 'dark');
  renderThemeSeg();
}
function renderThemeSeg() {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  document.querySelectorAll('[data-theme-set]').forEach((b) => {
    b.classList.toggle('on', b.dataset.themeSet === cur);
    b.setAttribute('aria-pressed', b.dataset.themeSet === cur);
  });
}
renderThemeSeg();
// menu du profil : « Thème  Sombre | Clair » (le menu reste ouvert)
el.userMenu.addEventListener('click', (e) => {
  const th = e.target.closest('[data-theme-set]');
  if (th) setTheme(th.dataset.themeSet);
});
settingsDlg.addEventListener('click', (e) => {
  if (e.target === settingsDlg || e.target.closest('[data-set-close]')) settingsDlg.close();
});

// RGPD : télécharger toutes ses données (fichier JSON)
$('#exportBtn').addEventListener('click', async () => {
  el.userMenu.hidden = true;
  try {
    const data = await api('export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'popcorn-mes-donnees.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    toast(err.message || 'Téléchargement impossible');
  }
});

// Sécurité : ferme toutes les sessions ouvertes ailleurs (téléphone perdu, ordinateur partagé…)
$('#logoutAllBtn').addEventListener('click', async () => {
  const ok = await askConfirm({
    title: 'Déconnecter tes autres appareils ?',
    text: 'Tous tes autres appareils et navigateurs seront déconnectés de Popcorn. Celui-ci reste connecté.',
    ok: 'Déconnecter',
  });
  if (!ok) return;
  try {
    await api('logout-all', {});
    toast('Autres appareils déconnectés');
  } catch (err) {
    toast(err.status === 0 ? 'Hors ligne : réessaie plus tard' : err.message || 'Impossible pour le moment');
  }
});

// RGPD : supprimer définitivement son compte et sa liste
$('#deleteBtn').addEventListener('click', async () => {
  el.userMenu.hidden = true;
  const ok = await askConfirm({
    title: 'Supprimer ton compte ?',
    text: 'Ton compte Popcorn et toute ta liste (films, séries, agenda) seront supprimés définitivement. Cette action est irréversible.',
    ok: 'Supprimer',
  });
  if (!ok) return;
  try {
    await api('delete', {});
    window.google?.accounts?.id?.disableAutoSelect();
    try { localStorage.clear(); } catch { /* rien à nettoyer */ }
    showLogin();
    toast('Compte supprimé');
  } catch (err) {
    toast(err.message || 'Suppression impossible');
  }
});

// ---------- Démarrage ----------
// Noms des catégories en français (films + séries)
let genresLoaded = false;
async function loadGenres() {
  if (genresLoaded) return;
  genresLoaded = true;
  try {
    const [m, t] = await Promise.all([tmdb('/genre/movie/list'), tmdb('/genre/tv/list')]);
    for (const g of [...m.genres, ...t.genres]) state.genreNames[g.id] = g.name;
    render();
  } catch {
    genresLoaded = false; // nouvel essai au prochain démarrage
  }
}

let appStarted = false;
function startApp() {
  appStarted = true;
  render();
  loadGenres();
  fetchLiked();
  backfillGenres();
}

// Titres de la liste enregistrés sans genres (anciens ajouts) : on les complète une fois,
// car le profil de goûts des recommandations en dépend
async function backfillGenres() {
  const missing = ['movie', 'tv'].flatMap((t) => state.lists[t].filter((i) => !i.genres?.length).map((i) => [t, i]));
  if (!missing.length) return;
  await Promise.all(missing.map(([t, i]) => tmdb(`/${t}/${i.id}`)
    .then((d) => { i.genres = (d.genres || []).map((g) => g.id); })
    .catch(() => {})));
  saveLists();
  render();
}

// Connexion Google obligatoire : rien n'est affiché tant qu'on n'est pas connecté
// Affichage immédiat avec la dernière liste connue (et les changements pas encore envoyés),
// pendant que le serveur confirme la session : plus de page d'accueil à chaque actualisation
function startFromCache() {
  const me = store.get('me', null);
  const cache = store.get('listsCache', null);
  if (!me?.email || !cache) return;
  state.user = me;
  const box = store.get(outboxKey(), null);
  const lists = mergeBox(cache, box || {});
  for (const t of ['movie', 'tv']) serverSnap[t] = new Map((cache[t] || []).map((i) => [i.id, sig(i)]));
  state.lists = lists;
  state.cal = new Set(cache.cal || []);
  for (const t of ['movie', 'tv']) state.gone[t] = new Set(cache.gone?.[t] || []);
  el.auth.hidden = true;
  hideSplash();
  document.body.classList.remove('locked');
  renderUser();
  startApp();
  restoreNav();
}

function hideSplash() { $('#splash')?.remove(); }

async function boot() {
  startFromCache();
  try {
    const cfg = await withRetry(() => api('config'));
    googleClientId = cfg.clientId || '';
    vapidPub = cfg.vapid || '';
    cronAt = cfg.cronAt || 0;
  } catch {
    return showOffline();
  }
  if (!googleClientId) {
    return showLogin('La connexion Google n’est pas encore configurée sur le serveur.', false);
  }
  let me;
  try {
    me = await withRetry(() => api('me'));
  } catch (e) {
    // seul le serveur peut dire que la session n'est plus valable (401) ; un réseau lent ne déconnecte pas
    return e.status === 401 ? showLogin() : showOffline();
  }
  await enter(me);
}

// Réessaie un appel au serveur après une erreur réseau (0,8 s, 2,5 s, 6 s), jamais après un refus
async function withRetry(fn) {
  let last;
  for (const wait of [0, 800, 2500, 6000]) {
    if (wait) await sleep(wait);
    try { return await fn(); } catch (e) {
      if (e.status && e.status < 500) throw e; // 401, 403… : réponse claire du serveur
      last = e;
    }
  }
  throw last;
}

// Serveur injoignable : on le dit, sans déconnecter ; nouvel essai au retour du réseau
function showOffline() {
  hideSplash();
  if (state.user && appStarted) { // liste déjà affichée depuis l'appareil : on reste dessus
    toast('Hors connexion : affichage de ta dernière liste');
    addEventListener('online', () => location.reload(), { once: true });
    return;
  }
  el.auth.hidden = false;
  document.body.classList.add('locked');
  el.gBtn.innerHTML = '';
  el.authError.hidden = false;
  el.authError.innerHTML = 'Impossible de joindre Popcorn. Vérifie ta connexion internet.<br><button type="button" class="btn ghost" id="retryBoot">Réessayer</button>';
  $('#retryBoot').addEventListener('click', () => location.reload());
  addEventListener('online', () => location.reload(), { once: true });
}

// ---------- Actualiser la page : on reste au même endroit ----------
// Mémoire de l'onglet (sessionStorage) : survit à une actualisation, pas à une nouvelle visite,
// qui s'ouvre toujours sur « Pour toi ».
const NAV_KEY = 'cineradar.nav';
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function saveNav() {
  if (!state.user) return sessionStorage.removeItem(NAV_KEY); // déconnecté : rien pour le compte suivant
  try {
    sessionStorage.setItem(NAV_KEY, JSON.stringify({
      view: state.view, type: state.type, section: state.section, selected: state.selected,
      listFilter: state.listFilter, genre: state.genre, agendaFilter: state.agendaFilter,
      recoLimit: state.recoLimit, listLimit: state.listLimit, q: el.q.value, y: Math.round(scrollY),
      sheet: el.sheet.classList.contains('open') && el.sheet.dataset.id
        ? { type: el.sheet.dataset.type || state.type, item: state.index.get(k(+el.sheet.dataset.id, el.sheet.dataset.type || state.type)) || null }
        : null,
    }));
  } catch { /* stockage indisponible : on repartira de l'accueil */ }
}
window.addEventListener('pagehide', saveNav);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNav(); });

// ouverture depuis une notification : directement sur l'Agenda
if (new URLSearchParams(location.search).get('view') === 'agenda') {
  sessionStorage.setItem(NAV_KEY, JSON.stringify({ ...(JSON.parse(sessionStorage.getItem(NAV_KEY) || 'null') || {}), view: 'agenda', q: '', sheet: null, y: 0 }));
  history.replaceState(history.state, '', location.pathname);
}
let savedNav = null;
try { savedNav = JSON.parse(sessionStorage.getItem(NAV_KEY)); } catch { /* rien */ }
if (savedNav) {
  for (const key of ['view', 'type', 'section', 'selected', 'listFilter', 'genre', 'agendaFilter', 'recoLimit', 'listLimit']) {
    if (savedNav[key] !== undefined && savedNav[key] !== null) state[key] = savedNav[key];
  }
}

// après le chargement de la liste : recherche, fiche ouverte et position dans la page
function restoreNav() {
  const nav = savedNav;
  savedNav = null;
  if (!nav) return;
  // titres sélectionnés dans Ma liste : leurs équivalents ne sont pas chargés d'avance
  for (const t of ['movie', 'tv']) if (state.selected[t]) fetchReco(t, state.selected[t]);
  if (nav.q) { el.q.value = nav.q; showSearch(true); runSearch(); }
  if (nav.sheet?.item) openSheet(nav.sheet.item, nav.sheet.type);
  if (nav.y > 0) {
    // la page se remplit petit à petit (affiches, recommandations) : on attend qu'elle soit assez haute
    const until = Date.now() + 5000;
    let stop = false;
    const cancel = () => { stop = true; };
    addEventListener('wheel', cancel, { once: true, passive: true });
    addEventListener('touchstart', cancel, { once: true, passive: true });
    (function tryScroll() {
      if (stop) return;
      const tall = document.documentElement.scrollHeight >= nav.y + innerHeight;
      scrollTo({ top: nav.y });
      if (!tall && Date.now() < until) setTimeout(tryScroll, 150);
    })();
  }
}

boot();

// ---------- Filtres de « Pour toi » (mémorisés sur l'appareil) ----------
// Toucher un morceau de la phrase ouvre le panneau sur ce seul réglage
const filterDlg = $('#filterDialog');
const FP_TITLE = { genre: 'Quel genre ?', years: 'De quelles années ?', opts: 'Plus de filtres', sort: 'Dans quel ordre ?' };
el.filters.addEventListener('click', (e) => {
  const part = e.target.closest('[data-fp]')?.dataset.fp;
  if (!part) return;
  $('#fdTitle').textContent = FP_TITLE[part];
  filterDlg.querySelectorAll('[data-part]').forEach((n) => { n.hidden = n.dataset.part !== part; });
  filterDlg.showModal();
  filterDlg.focus(); // pas de cercle de focus sur le premier choix
});
filterDlg.addEventListener('click', (e) => {
  if (e.target === filterDlg) return filterDlg.close(); // à côté du panneau
  const lang = e.target.closest('[data-lang]')?.dataset.lang; // '' = en français, '*' = toutes, sinon langue d'origine
  if (lang !== undefined) {
    state.filters.frOnly = !lang;
    state.filters.lang = lang === '*' ? '' : lang;
    state.recoLimit = RECO_PAGE;
    render();
    requestAnimationFrame(() => $(`#langs [data-lang="${lang}"]`)?.focus()); // pastilles redessinées : le clavier garde sa place
    return;
  }
  const chip = e.target.closest('[data-genre]'), sortBtn = e.target.closest('[data-sort]');
  if (!chip && !sortBtn) return;
  if (chip) {
    const v = chip.dataset.genre;
    state.genre[state.type] = v === TRUE_STORY ? v : v ? +v : null;
  } else {
    state.filters.sort = sortBtn.dataset.sort;
    store.set('filters', state.filters);
  }
  state.recoLimit = RECO_PAGE;
  filterDlg.close(); // un seul choix possible : le panneau se referme tout seul
  render();
});
// Curseur « Années » : les deux poignées ne se croisent pas ; aux extrémités = sans limite
for (const id of ['#yrFrom', '#yrTo']) {
  $(id).addEventListener('input', (e) => {
    const a = $('#yrFrom'), b = $('#yrTo'), lo = +a.min, hi = +a.max;
    if (+a.value > +b.value) (e.target === a ? a : b).value = e.target === a ? b.value : a.value;
    state.filters.yFrom = +a.value > lo ? +a.value : 0;
    state.filters.yTo = +b.value < hi ? +b.value : null;
    paintYearRange(lo, hi, +a.value, +b.value);
    store.set('filters', state.filters);
    state.recoLimit = RECO_PAGE;
    render();
  });
}
$('#fMine').addEventListener('change', (e) => setMineFilter(e.target.checked));
$('#fAnime').addEventListener('change', (e) => {
  state.filters.noAnime = e.target.checked;
  store.set('filters', state.filters);
  state.recoLimit = RECO_PAGE;
  render();
});

