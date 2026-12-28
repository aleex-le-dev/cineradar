// ---------- Config ----------
const APP_VERSION = 105;                   // affichée dans le menu du compte
// TMDB passe par le relais du serveur (tmdb.php) : la clé n'est jamais envoyée au navigateur
const API = 'tmdb.php';
const IMG = 'https://image.tmdb.org/t/p/';
const LANG = 'fr-FR';
const YEAR_FROM_DEFAULT = 2000;           // curseur « Années » : début par défaut
const MIN_VOTES = 80;                      // ignore les notes peu fiables
const CACHE_TTL = 3 * 24 * 3600 * 1000;    // 3 jours
const RECO_PAGE = 24;                      // recos affichées d'un coup, la suite arrive en défilant
const LIST_PAGE = 24;                      // titres de Ma liste affichés d'un coup, idem
const IMPORT_MAX = 200;                    // titres max importés en une fois
const LABEL = {
  movie: { search: 'Rechercher un film ou une série…', empty: 'Cherche un film que tu aimes pour commencer' },
  tv:    { search: 'Rechercher un film ou une série…', empty: 'Cherche une série que tu aimes pour commencer' },
};

const ICON = {
  plus:  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
  x:     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cal:   '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M12 12.5v5M9.5 15h5"/></svg>',
  calDone: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/></svg>',
  up:    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M2 21h4V9H2v12zm20-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L13.17 1 6.59 7.59C6.18 7.95 6 8.45 6 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.18l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>',
  down:  '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M15 3H6c-.83 0-1.54.5-1.84 1.18l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z"/></svg>',
  eye:   '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
};

// ---------- Storage ----------
const store = {
  get(k, fallback) {
    try { return JSON.parse(localStorage.getItem('cineradar.' + k)) ?? fallback; }
    catch { return fallback; }
  },
  set(k, v) {
    try { localStorage.setItem('cineradar.' + k, JSON.stringify(v)); }
    catch { /* quota plein : on ignore, le cache sera refait */ }
  },
};

// ancienne clé TMDB gardée dans le navigateur (avant le relais du serveur) : effacée
try { localStorage.removeItem('cineradar.key'); } catch { /* stockage indisponible */ }

const state = {
  type: store.get('type', 'movie'),
  lists: { movie: [], tv: [] },
  user: null,                     // compte Google connecté (null = mode local)
  reco: store.get('reco', {}),   // "movie:123" -> { t, items }
  pending: new Set(),
  results: [],
  recoLimit: RECO_PAGE,
  listLimit: LIST_PAGE,
  selected: { movie: null, tv: null }, // titre de « Ma liste » dont on affiche les équivalents
  section: 'reco',                // page d'accueil : « Pour toi » ; l'autre : « Ma liste »
  listFilter: { movie: 'todo', tv: 'todo' }, // filtre de Ma liste : todo (à voir, par défaut) / seen (déjà vu)
  genre: { movie: null, tv: null },   // catégorie choisie dans « Pour toi »
  genreNames: {},                     // id TMDB -> nom en français
  // En français à chaque ouverture (langue choisie dans « plus de filtres » : le temps de la visite) ; « Sans animés » garde le dernier choix
  filters: { noAnime: !!store.get('filters', {}).noAnime, frOnly: true, // « Sur mes plateformes » : seulement si on coche la case (il s'activait tout seul avant : remis à zéro une fois)
  mine: store.get('mineOptIn', false) && !!store.get('filters', {}).mine, sort: ['reco', 'year'].includes(store.get('filters', {}).sort) ? store.get('filters', {}).sort : 'vote',
  // curseur « Années » : de 2000 à aujourd'hui par défaut (yFrom 0 = sans limite, choisi exprès)
  yFrom: store.get('filters', {}).yFrom ?? YEAR_FROM_DEFAULT, yTo: store.get('filters', {}).yTo ?? null },
  index: new Map(),               // "movie:123" -> item (pour retrouver un item au clic)
  view: 'list',                   // 'list' (onglets Films / Séries) ou 'agenda'
  agendaFilter: 'all',            // all / season / episode / movie
  undo: null,                     // suppressions annulables une par une : { type, steps: [[items]…] }
  removed: { movie: {}, tv: {} }, // titres retirés pas encore envoyés au serveur : id -> date (ms)
  gone: { movie: new Set(), tv: new Set() }, // titres retirés volontairement (l'import Netflix ne les remet pas)
  cal: new Set(),                 // évènements déjà ajoutés à Google Agenda : "tv:123:2026-12-06"
  plats: new Set(store.get('plats', { ids: [] }).ids), // mes plateformes (Netflix, Canal+…)
};

// ---------- DOM ----------
const $ = (s) => document.querySelector(s);
const el = {
  q: $('#q'), clearQ: $('#clearQ'), results: $('#results'), home: $('#home'),
  myList: $('#myList'), listCount: $('#listCount'), reco: $('#reco'), genres: $('#genres'), filters: $('#filters'),
  sheet: $('#sheet'), sheetBody: $('#sheetBody'), toast: $('#toast'),

  imp: $('#importDialog'), impFile: $('#impFile'), impInfo: $('#impInfo'), impProfile: $('#impProfile'),
  impGo: $('#impGo'), impBar: $('#impBar'), impStatus: $('#impStatus'), impResult: $('#impResult'),
  auth: $('#auth'), gBtn: $('#gBtn'), authError: $('#authError'),
  userBtn: $('#userBtn'), userMenu: $('#userMenu'),
  agenda: $('#agenda'), agendaBody: $('#agendaBody'), agendaFilter: $('#agendaFilter'),
};

// ---------- Utils ----------
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const k = (id, type = state.type) => `${type}:${id}`;
const byRating = (a, b) => b.vote - a.vote || b.votes - a.votes;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const inList = (id, type = state.type) => state.lists[type].some((i) => i.id === id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function norm(m) {
  return {
    id: m.id,
    title: m.title ?? m.name ?? '',
    year: (m.release_date || m.first_air_date || '').slice(0, 4),
    poster: m.poster_path,
    backdrop: m.backdrop_path,
    vote: Math.round((m.vote_average || 0) * 10) / 10,
    votes: m.vote_count || 0,
    overview: m.overview || '',
    genres: m.genre_ids || m.genres?.map((g) => g.id) || [],
    lang: m.original_language || '',
    fr: !!m.overview,   // fiche traduite en français (requêtes en fr-FR) : indice d'une sortie en France
  };
}

let toastTimer;
// titre raccourci dans les messages : la fin du message (et « Annuler ») reste lisible sur mobile
const shortTitle = (t = '') => (t.length > 24 ? t.slice(0, 22).trimEnd() + '…' : t);
function toast(msg, action = null) {
  // message dans son propre bloc : coupé par « … » s'il est long, le bouton d'action reste visible
  el.toast.replaceChildren(Object.assign(document.createElement('span'), { className: 'toast-msg', textContent: msg }));
  el.toast.classList.toggle('has-action', !!action);
  if (action) {
    // bouton d'action (ex. « Annuler ») : le message reste plus longtemps
    const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: action.label });
    btn.addEventListener('click', () => { el.toast.classList.remove('show'); action.run(); }, { once: true });
    el.toast.append(btn);
  }
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), action ? 8000 : 1800);
}

// Annuler une suppression : les titres reviennent avec leur classement (date de modification récente,
// pour l'emporter sur la suppression déjà envoyée aux autres appareils)
function restore(items, type) {
  const now = stamp() + 1; // toujours après la suppression, même annulée dans la même milliseconde
  const back = items.filter((i) => !inList(i.id, type)).map((i) => ({ ...i, u: now }));
  for (const i of back) { delete state.removed[type][i.id]; state.gone[type].delete(i.id); }
  state.lists[type].push(...back);
  saveLists();
  render();
  for (const i of back) fetchReco(type, i.id);
  toast(back.length > 1 ? `${back.length} titres restaurés` : back.length ? `« ${back[0].title} » restauré` : 'Déjà dans ta liste');
}

// ---------- API ----------
// File d'attente : max 8 requêtes TMDB en parallèle (utile pour les gros imports)
const queue = [];
let active = 0;
function enqueue(fn, priority, type) {
  return new Promise((resolve, reject) => {
    queue[priority ? 'unshift' : 'push']({ fn, resolve, reject, priority, type });
    pump();
  });
}
function pump() {
  if (active >= 8 || !queue.length) return;
  active++;
  // l'onglet affiché (Films ou Séries) passe devant ; l'autre se charge ensuite, en arrière-plan
  const next = queue.findIndex((j) => j.priority || !j.type || j.type === state.type);
  const [{ fn, resolve, reject }] = queue.splice(Math.max(0, next), 1);
  fn().then(resolve, reject).finally(() => { active--; pump(); });
}

function tmdb(path, params = {}, { priority = false } = {}) {
  return enqueue(async () => {
    const url = new URL(API, location.href);
    url.searchParams.set('p', path);
    url.searchParams.set('language', LANG);
    for (const [p, v] of Object.entries(params)) url.searchParams.set(p, v);
    const headers = { accept: 'application/json' };

    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers });
      if (res.status === 429 && attempt < 3) { await sleep(1000 * (attempt + 1)); continue; }
      if (!res.ok) throw new Error('TMDB ' + res.status);
      return res.json();
    }
  }, priority, path.match(/^\/(movie|tv)\//)?.[1]);
}

async function fetchReco(type, id) {
  const key = k(id, type);
  const cached = state.reco[key];
  // v3 = recos avec genres, langue et version française (les anciens caches sont rechargés)
  if ((cached && cached.v === 3 && Date.now() - cached.t < CACHE_TTL) || state.pending.has(key)) return;

  state.pending.add(key);
  render();
  try {
    const [p1, p2] = await Promise.all([
      tmdb(`/${type}/${id}/recommendations`, { page: 1 }),
      tmdb(`/${type}/${id}/recommendations`, { page: 2 }).catch(() => ({ results: [] })),
    ]);
    let raw = [...p1.results, ...p2.results];
    if (!raw.length) raw = (await tmdb(`/${type}/${id}/similar`)).results;

    const seen = new Set();
    const items = raw
      .map(norm)
      .filter((r) => r.poster && !seen.has(r.id) && seen.add(r.id))
      .map(({ overview, ...r }) => r); // le résumé est chargé à l'ouverture de la fiche (cache plus léger)
    state.reco[key] = { v: 3, t: Date.now(), items };
    saveRecoSoon();
  } catch (e) {
    if (e.message !== '401') console.warn('Recos indisponibles pour', key, e);
  } finally {
    state.pending.delete(key);
    render();
  }
}

function saveReco() {
  // On ne garde en cache que ce qui correspond à la liste actuelle
  const keep = new Set([
    ...state.lists.movie.map((i) => k(i.id, 'movie')),
    ...state.lists.tv.map((i) => k(i.id, 'tv')),
  ]);
  for (const key of Object.keys(state.reco)) if (!keep.has(key)) delete state.reco[key];
  store.set('reco', state.reco);
}
const saveRecoSoon = debounce(saveReco, 2000); // écriture localStorage groupée (bloque le fil principal)

// ---------- Liste ----------
function add(item, type = state.type, { silent = false } = {}) {
  if (!item || inList(item.id, type)) return false;
  // classé dès l'ajout (« À voir » ou « Déjà vu » choisi sur l'affiche) ; sans choix : « À voir »
  state.lists[type].push({ ...item, status: item.status || 'todo', u: stamp() });
  delete state.removed[type][item.id];
  state.gone[type].delete(item.id);
  saveLists();
  if (!silent) { toast(`« ${item.title} » ajouté`); offerPush(); }
  render();
  fetchReco(type, item.id);
  return true;
}

// Interrupteur « À voir | Déjà vu » (affiches, recherche, fiche) : ajoute le titre déjà classé,
// ou change son classement s'il est dans la liste
function statusSwitch(item, type, extra = '') {
  const st = state.lists[type].find((i) => i.id === item.id)?.status;
  const b = (status, label, cls = '') => `<span class="st ${st === status ? 'on' : ''}${cls}" data-status="${status}" data-id="${item.id}" data-type="${type}" role="button" tabindex="0" aria-pressed="${st === status}">${label}</span>`;
  // sur ordinateur, au survol de « Déjà vu » : j'ai aimé / pas aimé, pour classer en un clic
  const lk = likeOf(state.lists[type].find((i) => i.id === item.id) || {});
  const q = (v, icon, label) => `<span class="ql ${st === 'seen' && lk === v ? 'on' : ''}" data-quick-like="${v}" data-id="${item.id}" data-type="${type}" role="button" tabindex="0" title="${label}" aria-label="Déjà vu : ${label}">${icon}</span>`;
  // « Déjà vu » se transforme en deux pouces au survol (le texte laisse la place aux icônes)
  const seenLabel = extra ? 'Déjà vu'
    : `<span class="st-txt">Déjà vu</span><span class="st-like">${q(1, ICON.up, 'J’ai aimé')}${q(0, 'Vu', 'Sans avis')}${q(-1, ICON.down, 'Pas aimé')}</span>`;
  const open = !extra && quickOpen === k(item.id, type) ? ' ql-open' : '';
  return `<span class="status-toggle ${extra}" role="group" aria-label="À voir ou déjà vu ?">${b('todo', 'À voir')}${b('seen', seenLabel, open)}</span>`;
}
// Mobile (pas de survol) : toucher « Déjà vu » affiche les pouces quelques secondes
let quickOpen = null, quickTimer = 0;
const canHover = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
function openQuickLike(id, type) {
  quickOpen = k(id, type);
  clearTimeout(quickTimer);
  quickTimer = setTimeout(closeQuickLike, 6000);
}
function closeQuickLike() {
  if (!quickOpen) return;
  quickOpen = null;
  clearTimeout(quickTimer);
  render();
}
// Pouces de « Déjà vu » (survol sur ordinateur, toucher sur mobile) : vu + avis en un clic, ajouté à la liste si besoin
function quickLike(id, like, type) {
  quickOpen = null; clearTimeout(quickTimer);
  const snap = classSnap(id, type);
  let item = state.lists[type].find((i) => i.id === id);
  if (!item) {
    const found = state.index.get(k(id, type));
    if (!found) return;
    add({ ...found, status: 'seen' }, type, { silent: true });
    item = state.lists[type].find((i) => i.id === id);
    offerPush();
  }
  item.status = 'seen';
  item.like = like; // 0 = vu, sans avis
  item.rate = 0;
  item.u = stamp();
  saveLists();
  render();
  toast(`« ${shortTitle(item.title)} » : déjà vu${like ? ` · ${like > 0 ? 'j’ai aimé' : 'pas aimé'}` : ''}`, undoAction(id, type, snap, item.title));
}
function chooseStatus(id, status, type) {
  if (inList(id, type)) return setStatus(id, status, type);
  const item = state.index.get(k(id, type));
  if (!item) return;
  add({ ...item, status }, type, { silent: true });
  toast(`« ${shortTitle(item.title)} » ajouté : ${status === 'seen' ? 'déjà vu' : 'à voir'}`, undoAction(id, type, null, item.title));
  offerPush();
}

// ---------- « Annuler » un classement (À voir / Déjà vu / pouces) ----------
// snap = classement d'avant (null : le titre n'était pas dans la liste, l'annulation le retire)
const CLASS_KEYS = ['status', 'like', 'rate'];
function classSnap(id, type) {
  const it = state.lists[type].find((i) => i.id === id);
  return it ? Object.fromEntries(CLASS_KEYS.map((key) => [key, it[key]])) : null;
}
const undoAction = (id, type, snap, title) => ({ label: 'Annuler', run: () => undoClass(id, type, snap, title) });
function undoClass(id, type, snap, title) {
  const it = state.lists[type].find((i) => i.id === id);
  if (!snap) {
    if (!it) return;
    state.lists[type] = state.lists[type].filter((i) => i.id !== id);
    state.removed[type][id] = stamp(); state.gone[type].add(id); // retiré aussi sur les autres appareils
    saveReco();
  } else {
    if (!it) return;
    for (const key of CLASS_KEYS) { if (snap[key] === undefined) delete it[key]; else it[key] = snap[key]; }
    it.u = stamp();
  }
  saveLists();
  render();
  // fiche ouverte sur ce titre : ses boutons suivent
  if (typeof sheetActions === 'function' && !el.sheet.hidden && +el.sheet.dataset.id === id && el.sheet.dataset.type === type) {
    const item = it || state.index.get(k(id, type));
    if (item) setHTML($('#sheetActions'), sheetActions(item, type));
    setHTML($('#sheetMine'), mineHTML(id, type));
  }
  toast(`« ${shortTitle(title)} » : annulé`);
}

// Classement rapide d'un titre de Ma liste : « À voir » / « Déjà vu »
function setStatus(id, status, type = state.type) {
  const item = state.lists[type].find((i) => i.id === id);
  if (!item) return;
  if (item.status === status) return; // interrupteur : le côté actif ne change rien
  const snap = classSnap(id, type);
  item.status = status;
  item.u = stamp(); // date de modification : la plus récente gagne entre les appareils
  saveLists();
  render();
  toast(`« ${shortTitle(item.title)} » : ${item.status === 'seen' ? 'déjà vu' : 'à voir'}`, undoAction(id, type, snap, item.title));
}

// Titre importé de Netflix mais déjà présent : icône Netflix + « Déjà vu » s'il n'était pas classé
function markNetflix(type, id) {
  const item = state.lists[type].find((i) => i.id === id);
  if (!item) return;
  const before = item.src + item.status;
  item.src = 'netflix';
  if (!item.status || item.status === 'wait') item.status = 'seen'; // vu sur Netflix
  if (item.src + item.status !== before) item.u = stamp();
  saveLists();
}

function remove(id, type = state.type) {
  const item = state.lists[type].find((i) => i.id === id);
  state.lists[type] = state.lists[type].filter((i) => i.id !== id);
  if (item) { state.removed[type][id] = stamp(); state.gone[type].add(id); } // les autres appareils le retireront aussi
  saveLists();
  saveReco();
  if (item) { offerUndo(type, [item]); toast(`« ${item.title} » retiré`); }
  render();
}

// « Annuler » à côté des filtres de Ma liste : chaque clic défait la dernière suppression
// (un titre, ou toute la liste vidée). Le bouton disparaît 5 s après la dernière action.
const UNDO_MS = 5000;
let undoTimer;
// décompte 5 → 1 affiché sur le bouton, puis il disparaît
function armUndo() {
  clearInterval(undoTimer);
  state.undoUntil = Date.now() + UNDO_MS;
  undoTimer = setInterval(() => {
    if (Date.now() >= state.undoUntil) { clearInterval(undoTimer); state.undo = null; }
    render();
  }, 250);
}
function offerUndo(type, items) {
  const steps = state.undo?.type === type ? state.undo.steps : [];
  state.undo = { type, steps: [...steps, items] };
  armUndo();
}
function undoLast() {
  const u = state.undo;
  if (!u?.steps.length) return;
  const items = u.steps.pop();
  if (u.steps.length) armUndo();
  else { state.undo = null; clearInterval(undoTimer); }
  restore(items, u.type);
}

function toggle(item, type = state.type) {
  inList(item.id, type) ? remove(item.id, type) : add(item, type);
}

function setType(type) {
  if (state.type === type) return;
  state.type = type;
  state.recoLimit = RECO_PAGE;
  state.listLimit = LIST_PAGE;
  store.set('type', type);
  render();
}

// Animé = animation d'origine japonaise, coréenne ou chinoise (les dessins animés occidentaux restent)
const ANIMATION = 16;
const isAnime = (r) => r.genres?.includes(ANIMATION) && ['ja', 'ko', 'zh', 'cn'].includes(r.lang);
// Version française : titre d'origine française, ou disponible sur une plateforme en France
// (abonnement, location, achat). TMDB ne dit pas si la VF existe : c'est le meilleur indice disponible.
const AVAIL_TTL = 7 * 24 * 3600 * 1000;
const avail = store.get('avail', {});          // "movie:123" -> [disponible en France ?, date]
const availPending = new Set();
const saveAvailSoon = debounce(() => store.set('avail', avail), 2000);

function availability(r, type = state.type) {
  if (r.lang === 'fr') return true;
  const a = avail[k(r.id, type)];
  return a && Date.now() - a[1] < AVAIL_TTL ? a[0] : undefined;
}

// ---------- Mes plateformes ----------
// Reconnues par leur nom chez TMDB / JustWatch (les offres « via Amazon Channel » sont ignorées)
const PLATFORMS = [
  ['netflix', 'Netflix', /^netflix/i],
  ['prime', 'Prime Video', /prime video/i],
  ['disney', 'Disney+', /^disney/i],
  ['canal', 'Canal+', /^canal/i],
  ['max', 'HBO Max', /^(hbo )?max\b/i],
  ['apple', 'Apple TV+', /^apple tv/i],
  ['paramount', 'Paramount+', /^paramount/i],
  ['francetv', 'france.tv', /^france ?\.?tv/i],
  ['arte', 'Arte', /^arte\b/i],
  ['tf1', 'TF1+', /^tf1/i],
  ['m6', 'M6+', /^m6/i],
  ['crunchyroll', 'Crunchyroll', /crunchyroll/i],
  ['adn', 'ADN', /^adn\b|animation digital/i],
];
const platOf = (name) => (/channel/i.test(name) ? null : PLATFORMS.find(([, , re]) => re.test(name)) || null);
// nom court pour l'affichage (« Amazon Prime Video with Ads » → « Prime Video »)
const shortPlat = (name) => platOf(name)?.[1] || name.replace(/\s+(standard\s+)?with\s+ads$/i, '');
// plateformes où le titre est inclus (abonnement ou gratuit)
const platIds = (p) => [...new Set(['flatrate', 'free', 'ads'].flatMap((g) => p?.[g] || [])
  .map((x) => platOf(x.provider_name)?.[0]).filter(Boolean))];
const isMinePlat = (name) => state.plats.has(platOf(name)?.[0]);
// sur une de mes plateformes ? undefined tant que ce n'est pas vérifié
function onMyPlats(r, type = state.type) {
  const a = avail[k(r.id, type)];
  if (!a || Date.now() - a[1] >= AVAIL_TTL || !Array.isArray(a[2])) return undefined;
  return a[2].some((id) => state.plats.has(id));
}

function checkAvailability(items, type = state.type) {
  for (const r of items) {
    const key = k(r.id, type);
    if (availPending.has(key)) continue;
    availPending.add(key);
    getProviders(type, r.id)
      .then((p) => {
        avail[key] = [!!p && WATCH_GROUPS.some(([g]) => p[g]?.length), Date.now(), platIds(p)];
        saveAvailSoon();
      })
      // en cas d'erreur : considéré indisponible pendant 10 min (évite de relancer en boucle)
      .catch(() => { avail[key] = [false, Date.now() - AVAIL_TTL + 10 * 60 * 1000]; })
      .finally(() => { availPending.delete(key); render(); });
  }
}

// « Histoire vraie » : TMDB n'a pas ce genre, on lit les mots-clés de chaque titre
// (based on true story, biography, true crime…), mémorisés sur l'appareil 30 jours
const TRUE_STORY = 'vraie';
const TRUE_RE = /true story|true events|real events|real life|biograph|true crime|based on real person|historical figure|memoir|docudrama/i;
const KW_TTL = 30 * 24 * 3600 * 1000;
const kw = store.get('kw', {});              // "movie:123" -> [histoire vraie ?, date]
const kwPending = new Set();
const saveKwSoon = debounce(() => store.set('kw', kw), 2000);

function trueStory(r, type = state.type) {
  const a = kw[k(r.id, type)];
  return a && Date.now() - a[1] < KW_TTL ? a[0] : undefined;
}

function checkTrueStory(items, type = state.type) {
  for (const r of items) {
    const key = k(r.id, type);
    if (kwPending.has(key)) continue;
    kwPending.add(key);
    tmdb(`/${type}/${r.id}/keywords`)
      .then((d) => {
        const words = d.keywords || d.results || []; // films : keywords, séries : results
        kw[key] = [words.some((w) => TRUE_RE.test(w.name)), Date.now()];
        saveKwSoon();
      })
      // en cas d'erreur : considéré « non » pendant 10 min (évite de relancer en boucle)
      .catch(() => { kw[key] = [false, Date.now() - KW_TTL + 10 * 60 * 1000]; })
      .finally(() => { kwPending.delete(key); render(); });
  }
}

// Sources des recommandations : uniquement les titres vus ET aimés (ni « À voir », ni « Pas aimé », ni sans avis)
const liked = (list) => list.filter((i) => i.status === 'seen' && likeOf(i) === 1);

function computeReco() {
  const list = state.lists[state.type];
  const mine = new Set(list.map((i) => i.id)); // aucun titre de la liste n'est recommandé, « À voir » compris
  const map = new Map();
  for (const it of liked(list)) {
    const c = state.reco[k(it.id)];
    if (!c) continue;
    c.items.forEach((r, pos) => {
      if (mine.has(r.id)) return;
      // TMDB classe ses recommandations par pertinence : la 1re compte 1, la dernière presque 0
      const w = 1 - pos / c.items.length;
      const e = map.get(r.id);
      if (e) { e.hits++; e.score += w; }
      else map.set(r.id, { ...r, hits: 1, score: w });
    });
  }
  const taste = tasteProfile(liked(list));
  return [...map.values()].filter((r) => r.votes >= MIN_VOTES && fitsTaste(r, taste)).sort(recoSort());
}

// Mon avis sur un titre « Déjà vu » : 1 = j'ai aimé, -1 = je n'ai pas aimé, 0 = pas encore dit
// (anciennes notes en étoiles : 3 et plus = aimé)
const likeOf = (i) => i.like || (i.rate ? (i.rate >= 3 ? 1 : -1) : 0);
// titres vus sans avis : proposés à l'ouverture de l'appli (« Tu as des films à classer ! »)
const needsLike = (i) => i.status === 'seen' && !likeOf(i);
// Tri des recommandations : par note, par année (plus récents d'abord), ou par recommandation (titres de la liste qui le proposent et rang TMDB)
const byScore = (a, b) => b.score - a.score || byRating(a, b);
const byYear = (a, b) => (+b.year || 0) - (+a.year || 0) || byRating(a, b);
const recoSort = () => ({ reco: byScore, year: byYear })[state.filters.sort] || byRating;

// ---------- Goûts : les recommandations restent dans le domaine de Ma liste ----------
// Genres « de format » (animation, jeunesse, téléréalité, documentaire…) : proposés seulement
// s'ils représentent au moins 10 % de la liste. Ex. : pas de dessins animés si on n'en regarde pas.
const FORMAT_GENRES = [16, 10762, 10764, 10767, 10763, 99, 10766];
function tasteProfile(list) {
  const known = list.filter((i) => i.genres?.length);
  const counts = new Map();
  for (const i of known) for (const g of i.genres) counts.set(g, (counts.get(g) || 0) + 1);
  return { n: known.length, counts };
}
function fitsTaste(r, taste) {
  if (!taste.n || !r.genres?.length) return true; // genres inconnus : pas de filtre
  const min = Math.max(1, taste.n * 0.1);
  if (FORMAT_GENRES.some((g) => r.genres.includes(g) && (taste.counts.get(g) || 0) < min)) return false;
  return r.genres.some((g) => taste.counts.has(g)); // au moins un genre en commun avec la liste
}

// Équivalents d'un seul titre de la liste (colonne de droite quand un titre est sélectionné)
function recoFor(id) {
  const mine = new Set(state.lists[state.type].map((i) => i.id));
  const item = state.lists[state.type].find((i) => i.id === id);
  // même format que le titre choisi : pas de dessin animé pour une série en prises de vues réelles
  const own = item?.genres?.length ? item.genres : null;
  const items = state.reco[k(id)]?.items || [];
  return items
    .map((r, pos) => ({ ...r, score: 1 - pos / items.length }))
    .filter((r) => !mine.has(r.id) && r.votes >= MIN_VOTES
      && !(own && FORMAT_GENRES.some((g) => r.genres?.includes(g) && !own.includes(g))))
    .sort(byRating); // équivalents d'un titre : toujours les mieux notés d'abord
}

// Catégorie principale d'un titre (1er genre TMDB) : undefined pendant le chargement, null si inconnue
const mainGenres = new Map();
function mainGenre(item, type = state.type) {
  const key = k(item.id, type);
  if (mainGenres.has(key)) return mainGenres.get(key);
  mainGenres.set(key, undefined);
  getDetails(type, item.id)
    .then((d) => mainGenres.set(key, d.genres?.[0]?.id ?? null))
    .catch(() => mainGenres.set(key, null)) // sans catégorie connue : pas de filtre
    .finally(render);
  return undefined;
}

// Titre de « Ma liste » sélectionné, par catégorie (null = toutes les recommandations)
function selectedItem() {
  if (state.section !== 'list') return null; // équivalents d'un titre : seulement depuis Ma liste
  const id = state.selected[state.type];
  return id ? state.lists[state.type].find((i) => i.id === id) || null : null;
}

// ---------- Rendu ----------
// Affiches : le navigateur choisit la plus petite taille suffisante pour l'écran
// (w154 ≈ 15 Ko, w185 ≈ 21 Ko au lieu de w342 ≈ 52 Ko). TMDB les sert en WebP automatiquement.
const POSTER_SRCSET = (p) => `${IMG}w92${p} 92w, ${IMG}w154${p} 154w, ${IMG}w185${p} 185w`;
const POSTER_SIZES = '(min-width: 860px) 160px, (min-width: 600px) 140px, 30vw';
function poster(item) {
  return item.poster
    ? `<img src="${IMG}w154${item.poster}" srcset="${POSTER_SRCSET(item.poster)}" sizes="${POSTER_SIZES}"
        width="154" height="231" alt="${esc(item.title)}" loading="lazy" decoding="async">`
    : `<div class="noimg">${esc(item.title)}</div>`;
}

// Titre sélectionné, affiché seul à gauche de ses recommandations
function focusHTML(item) {
  const p = item.poster;
  return `
    <button class="card focus-card" data-open="${item.id}" aria-label="Voir la fiche de ${esc(item.title)}">
      ${p
        ? `<img src="${IMG}w342${p}" srcset="${IMG}w185${p} 185w, ${IMG}w342${p} 342w, ${IMG}w500${p} 500w"
            sizes="(min-width: 860px) 240px, 36vw" width="342" height="513" alt="" decoding="async">`
        : `<div class="noimg">${esc(item.title)}</div>`}
      ${item.vote ? `<span class="badge">${item.vote.toFixed(1)}</span>` : ''}
    </button>
    <h3>${esc(item.title)}</h3>
    <p class="muted">${[item.year, item.votes ? `${item.votes.toLocaleString('fr-FR')} votes` : ''].filter(Boolean).join(' · ')}</p>
    <button class="btn ghost" data-open="${item.id}">Voir la fiche</button>`;
}

// Ne touche au DOM que si le contenu a changé : évite de reconstruire les grilles
// (et de redécoder les images) à chaque mise à jour pendant les chargements
function setHTML(node, html) {
  if (node._html === html) return;
  node._html = html;
  node.innerHTML = html;
}

function tile(item, mode, selected = false) {
  state.index.set(k(item.id), item);
  const st = item.status;
  const waiting = mode === 'list' && st === 'wait';
  const act = mode === 'list'
    ? `<span class="act remove" data-remove="${item.id}" role="button" tabindex="0" aria-label="Retirer de ma liste" title="Retirer">${ICON.x}</span>`
      + (selected ? `<span class="fiche" data-open="${item.id}" role="button" tabindex="0">Fiche</span>` : '')
      // classement rapide : interrupteur « À voir | Déjà vu » (mêmes mots et même ordre que les filtres)
      + statusSwitch(item, state.type)
      // (plus de badge « N » pour les titres importés de Netflix : on le prenait pour « disponible sur Netflix »)
    // recommandations : même interrupteur, le titre est ajouté directement « À voir » ou « Déjà vu »
    : statusSwitch(item, state.type);
  const hits = item.hits > 1 ? `<span class="hits" title="Recommandé par ${item.hits} titres de ta liste">×${item.hits}</span>` : '';
  // Ma liste : un toucher sélectionne le titre (ses équivalents à droite) ; recos : ouvre la fiche
  const click = mode === 'list' ? `data-pick="${item.id}"` : `data-open="${item.id}"`;
  return `
    <div class="tile ${selected ? 'selected' : ''} ${waiting ? 'is-wait' : ''}">
      <button class="card" ${click} aria-pressed="${selected}">
        ${poster(item)}
        ${item.vote ? `<span class="badge">${item.vote.toFixed(1)}</span>` : ''}
        ${hits}
        ${mode === 'list' && item.prog?.[0] ? `<span class="prog-badge" title="Dernier épisode vu">S${item.prog[0]} · É${item.prog[1]}</span>` : ''}
        ${act}
      </button>
      <div class="name">${esc(item.title)}</div>
    </div>`;
}

// Le rendu est regroupé sur une frame : évite des centaines de rendus pendant un import
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderNow(); });
}

function renderNow() {
  renderPage();
  syncFoot();
  watchMore(); // la suite (Ma liste, recommandations) se charge en approchant du bas
}
// le bas du site (« Fait par amour… », mentions) n'apparaît qu'une fois tout chargé :
// sinon il serait au milieu des affiches, et repoussé plus bas à chaque paquet
function syncFoot() {
  const pending = [...document.querySelectorAll('[data-list-more], [data-more][data-auto]')].some((n) => n.offsetParent);
  document.body.classList.toggle('more-pending', pending);
}
function renderPage() {
  const { type } = state;
  const agendaOn = state.view === 'agenda';
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active',
    state.view === 'list' ? b.dataset.type === type : b.dataset.view === state.view));
  el.q.placeholder = LABEL[type].search;
  applyView();
  if (!deck.el.hidden) deckSync();
  syncHomeLayer();
  if (agendaOn) return renderAgenda();
  if (state.view === 'friends') return renderFriends();

  // Deux pages : « Pour toi » (recommandations, accueil) et « Ma liste »
  const onList = state.section === 'list';
  document.querySelectorAll('#homeSeg [data-sec]').forEach((b) => {
    const on = b.dataset.sec === state.section;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on);
  });
  $('#segCount').textContent = state.lists[type].length || '';
  $('#listBlock').hidden = !onList;

  // Ma liste
  const fullList = [...state.lists[type]].sort(byRating);
  el.listCount.textContent = fullList.length ? `${fullList.length} titre${fullList.length > 1 ? 's' : ''}` : '';
  el.myList.classList.add('as-grid'); // Ma liste : toujours en grille

  // Filtre de Ma liste : Tout / À voir / Déjà vu
  const lf = state.listFilter[type];
  const nWait = fullList.filter(needsLike).length; // vus, sans avis
  const nTodo = fullList.filter((i) => i.status === 'todo').length;
  const nSeen = fullList.filter((i) => i.status === 'seen').length;
  if (lf !== 'todo' && lf !== 'seen') state.listFilter[type] = 'todo'; // anciens filtres « Tout » / « À classer »
  const undo = state.undo?.type === type ? state.undo.steps : null;
  $('#listFilter').hidden = !fullList.length && !undo;
  setHTML($('#listFilter'), (fullList.length ? [['todo', 'À voir', nTodo], ['seen', 'Déjà vu', nSeen]]
    .map(([v, label, n]) => `<button class="chip ${state.listFilter[type] === v ? 'on' : ''}" data-lf="${v}">${label} <span>${n}</span></button>`).join('') : '')
    + (undo ? (() => {
      const last = undo[undo.length - 1];
      const what = last.length > 1 ? `les ${last.length} titres retirés` : `« ${esc(last[0].title)} »`;
      return `<button class="chip undo" data-undo title="Remettre ${what} dans ta liste">↶ Annuler <span class="cd">${Math.max(1, Math.ceil((state.undoUntil - Date.now()) / 1000))}</span></button>`;
    })() : ''));
  // Bandeau « N titres à classer » (vus, sans avis) : ouvre les cartes à glisser
  const banner = $('#classifyBanner');
  banner.hidden = !nWait;
  if (nWait) {
    banner.querySelector('b').textContent = `${nWait} titre${nWait > 1 ? 's' : ''} à classer`;
    setHTML(banner.querySelector('.cb-thumbs'), fullList.filter((i) => needsLike(i) && i.poster).slice(0, 3)
      .map((i) => `<img src="${IMG}w92${i.poster}" alt="" width="46" height="69" decoding="async">`).join(''));
  }
  const lfNow = state.listFilter[type];
  const list = fullList.filter((i) => i.status === lfNow);
  const sel = selectedItem();
  // Ma liste reste en haut. Titre sélectionné : sous la liste, lui seul à gauche et ses recommandations à droite.
  $('#recoZone').classList.toggle('split', !!sel);
  $('#recoZone').hidden = onList && !sel; // Ma liste : les équivalents n'apparaissent qu'après un toucher
  el.reco.className = sel ? 'mini-grid' : 'grid';
  $('#focus').hidden = !sel;
  setHTML($('#focus'), sel ? focusHTML(sel) : '');
  if (!sel) state.selected[type] = null;
  // affichage par paquets : la suite arrive quand on approche du bas (plus léger avec une grande liste)
  setHTML(el.myList, list.length
    ? list.slice(0, state.listLimit).map((i) => tile(i, 'list', sel?.id === i.id)).join('')
      + (list.length > state.listLimit ? '<div class="more-sentinel" data-list-more aria-hidden="true"></div>' : '')
    : fullList.length
      ? `<div class="empty">Aucun titre « ${{ todo: 'À voir', seen: 'Déjà vu', wait: 'À classer' }[lfNow]} » pour l'instant.<br>Classe tes titres avec l'interrupteur « À voir / Déjà vu » en bas des affiches.</div>`
      : `<div class="empty">${LABEL[type].empty}<button class="btn ghost empty-import" data-import><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>Importer mon historique Netflix</button></div>`);
  requestAnimationFrame(updateListProgress);

  // Colonne de droite : équivalents du titre sélectionné, sinon toutes les recommandations
  // le sélecteur en haut nomme déjà la page : titre seulement pour les équivalents d'un titre
  $('#recoTitle').textContent = sel ? 'Équivalents' : '';
  $('#recoTitle').closest('.row-head').hidden = !sel;
  $('#recoReset').hidden = !sel;
  // Titre sélectionné : aucun filtre, uniquement des recommandations de sa catégorie principale
  const selGenre = sel ? mainGenre(sel) : null;      // undefined = en cours de chargement
  const genreLoading = !!sel && selGenre === undefined;
  // sous-titre seulement pour les équivalents d'un titre : sa catégorie
  const subGenre = sel && selGenre && state.genreNames[selGenre];
  $('#recoSub').hidden = !subGenre;
  $('#recoSub').textContent = subGenre ? `Même catégorie : ${subGenre}` : '';
  document.querySelectorAll('[data-sort]').forEach((b) => {
    const on = b.dataset.sort === state.filters.sort;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
  });

  // Recommandations + filtres (animés, version française) + catégorie
  const raw = sel
    ? (genreLoading ? [] : recoFor(sel.id).filter((r) => !selGenre || r.genres?.includes(selGenre)))
    : computeReco();
  // Équivalents d'un titre : en français par défaut, filtres langue et plateformes seulement
  const mineOn = state.filters.mine && state.plats.size > 0;
  const f = sel ? { noAnime: false, frOnly: state.filters.frOnly, lang: state.filters.lang, mine: mineOn } : { ...state.filters, mine: mineOn };
  el.filters.hidden = !raw.length;
  $('#fAnime').closest('label').hidden = !!sel;
  $('#fAnime').checked = f.noAnime;
  $('#fMine').closest('label').hidden = !state.plats.size;
  $('#fMine').checked = f.mine;
  const yr = sel ? null : syncYearRange(raw);
  const anyLang = raw.filter((r) => !(f.noAnime && isAnime(r))
    && (!yr || ((+r.year || 0) >= yr.from && (+r.year || 0) <= yr.to)));
  // Langue d'origine : seulement celles présentes dans les recommandations, les plus fréquentes d'abord
  const langs = new Map(f.lang ? [[f.lang, 0]] : []); // la langue choisie reste visible, même à 0
  for (const r of anyLang) if (langName(r.lang)) langs.set(r.lang, (langs.get(r.lang) || 0) + 1);
  const langChip = (v, label, on) => `<button type="button" class="chip ${on ? 'on' : ''}" data-lang="${v}" aria-pressed="${on}">${label}</button>`;
  setHTML($('#langs'), langChip('', 'En français', f.frOnly) + langChip('*', `Toutes <span>${anyLang.length}</span>`, !f.frOnly && !f.lang)
    + [...langs].sort((a, b) => b[1] - a[1]).map(([l, n]) => langChip(esc(l), `VO ${esc(langName(l).toLowerCase())} <span>${n}</span>`, f.lang === l)).join(''));
  const base = f.lang ? anyLang.filter((r) => r.lang === f.lang) : anyLang;

  // Vérifications au fil de l'eau, les mieux notés d'abord, page par page :
  //  - en français (sauf autre langue choisie) : disponibilité en France
  //  - catégorie « Histoire vraie » : mots-clés TMDB du titre
  const g = sel ? null : state.genre[type];
  const isTrue = g === TRUE_STORY;
  const pool = g && !isTrue ? base.filter((r) => r.genres?.includes(g)) : base;
  const okAvail = (r) => {
    const a = f.frOnly ? availability(r) : true;
    const m = f.mine ? onMyPlats(r) : true;
    if (a === false || m === false) return false;
    return a === undefined || m === undefined ? undefined : true;
  };
  const status = (r) => {
    const a = okAvail(r);
    const t = isTrue ? trueStory(r) : true;
    if (a === false || t === false) return false;
    return a === undefined || t === undefined ? undefined : true;
  };
  let unchecked = false, checking = false, checkingWhat = '';
  if (f.frOnly || f.mine || isTrue) {
    const win = pool.slice(0, isTrue ? state.recoLimit * 2 + 40 : state.recoLimit + 30);
    const needFr = f.frOnly || f.mine ? win.filter((r) => okAvail(r) === undefined) : [];
    const needKw = isTrue ? win.filter((r) => trueStory(r) === undefined && okAvail(r) !== false) : [];
    if (needFr.length) checkAvailability(needFr);
    if (needKw.length) checkTrueStory(needKw);
    checking = needFr.length + needKw.length > 0;
    checkingWhat = needKw.length ? 'Recherche des histoires vraies…'
      : f.mine ? 'Recherche sur tes plateformes…' : 'Vérification de la disponibilité en France…';
    unchecked = pool.some((r) => status(r) === undefined);
  }
  const all = f.frOnly || f.mine ? base.filter((r) => okAvail(r) === true) : base;

  const counts = new Map();
  for (const r of all) for (const id of r.genres || []) if (state.genreNames[id]) counts.set(id, (counts.get(id) || 0) + 1);
  if (g && !isTrue && !counts.has(g)) state.genre[type] = null;
  const current = sel ? null : state.genre[type];
  const trueCount = all.filter((r) => trueStory(r) === true).length;
  setHTML(el.genres, `<button class="chip ${current ? '' : 'on'}" data-genre="">Tout <span>${all.length}</span></button>`
    + `<button class="chip ${isTrue ? 'on' : ''}" data-genre="${TRUE_STORY}">Histoire vraie${trueCount ? ` <span>${trueCount}</span>` : ''}</button>`
    + [...counts].sort((a, b) => b[1] - a[1]).map(([id, n]) =>
      `<button class="chip ${current === id ? 'on' : ''}" data-genre="${id}">${esc(state.genreNames[id])} <span>${n}</span></button>`).join(''));
  const reco = isTrue
    ? all.filter((r) => trueStory(r) === true)
    : current ? all.filter((r) => r.genres?.includes(current)) : all;

  renderPhrase({ sel, f, genre: isTrue ? 'Histoire vraie' : state.genreNames[current], n: reco.length });

  const loading = sel ? genreLoading || state.pending.has(k(sel.id)) : [...state.pending].some((p) => p.startsWith(type + ':'));
  const checkingNote = checking ? `<p class="checking muted">${checkingWhat}</p>` : '';
  if (reco.length) {
    const shown = reco.slice(0, state.recoLimit);
    const more = reco.length - shown.length;
    setHTML(el.reco, shown.map((i) => tile(i, 'reco')).join('')
      + checkingNote
      + (more > 0 || (unchecked && !checking)
        ? `<button class="btn ghost more" data-more ${more > 0 ? 'data-auto' : ''}>Afficher plus${more > 0 ? ` (${more})` : ''}</button>`
        : ''));
  } else if (loading || checking) {
    setHTML(el.reco, Array.from({ length: 9 }, () => '<div class="tile"><div class="card skel"></div></div>').join(''));
  } else {
    setHTML(el.reco, `<div class="empty">${fullList.length
      ? (sel ? 'Aucun équivalent de la même catégorie pour ce titre.'
        : raw.length ? 'Aucun titre ne correspond à ces filtres.'
          : !liked(fullList).length ? 'Les recommandations se basent uniquement sur les titres que tu as aimés. Mets « Déjà vu » puis « J’ai aimé » sur au moins un titre.'
          : 'Pas encore de recommandations pour ces titres.')
      : 'Ajoute des films et séries que tu aimes avec la recherche en haut : tes recommandations apparaîtront ici.'}</div>`);
  }
}

// Filtres en une phrase : « Je veux voir tous les films de 2000 à 2026, les mieux notés » (en français : par défaut, non affiché)
function renderPhrase({ sel, f, genre, n }) {
  const tv = state.type === 'tv', what = tv ? 'séries' : 'films';
  const from = $('#yrFrom').value, to = $('#yrTo').value;
  const text = {
    genre: genre ? `les ${what} « ${genre} »` : `${tv ? 'toutes' : 'tous'} les ${what}`,
    years: $('#yrText').textContent === 'Toutes' ? 'de toutes les années' : from === to ? `de ${from}` : `de ${from} à ${to}`,
    opts: [f.lang ? `VO ${langName(f.lang).toLowerCase()}` : !f.frOnly && 'toutes langues', f.mine && 'sur mes plateformes', f.noAnime && 'sans animés'].filter(Boolean).join(', ') || 'plus de filtres',
    sort: { vote: `les mieux ${tv ? 'notées' : 'notés'}`, year: `les plus ${tv ? 'récentes' : 'récents'}`, reco: `les plus ${tv ? 'recommandées' : 'recommandés'}` }[state.filters.sort],
  };
  $('#phLead').hidden = !!sel;
  for (const b of el.filters.querySelectorAll('[data-fp]')) {
    b.hidden = !!sel && b.dataset.fp !== 'opts'; // équivalents d'un titre : langue et plateformes seulement
    if (b.textContent !== text[b.dataset.fp]) b.textContent = text[b.dataset.fp];
  }
  $('#fdOk').textContent = n ? `Voir ${n > 1 ? `les ${n} ${what}` : tv ? 'la série' : 'le film'}` : 'Fermer';
}

function renderResults() {
  const items = state.results;
  if (!items.length) {
    el.results.innerHTML = '<div class="empty-search">Aucun résultat</div>';
    return;
  }
  el.results.innerHTML = items.map((i) => {
    state.index.set(k(i.id, i.type), i);
    return `
      <div class="res" data-open="${i.id}" data-type="${i.type}" role="button" tabindex="0">
        ${i.poster ? `<img class="thumb" src="${IMG}w92${i.poster}" srcset="${IMG}w92${i.poster} 1x, ${IMG}w154${i.poster} 2x" width="46" height="69" alt="" loading="lazy" decoding="async">` : '<div class="thumb"></div>'}
        <div class="meta">
          <div class="t">${esc(i.title)}</div>
          <div class="s"><span class="kind">${i.type === 'tv' ? 'Série' : 'Film'}</span> ${i.year || '—'}${i.vote ? ` · <b>★ ${i.vote.toFixed(1)}</b>` : ''}</div>
        </div>
        ${statusSwitch(i, i.type, 'inline')}
      </div>`;
  }).join('');
}

// ---------- Recherche ----------
let searchSeq = 0;
const runSearch = debounce(async () => {
  const query = el.q.value.trim();
  if (!query) return;
  const seq = ++searchSeq;
  try {
    // Films ET séries : "Gossip Girl" doit se trouver même depuis l'onglet Films
    const data = await tmdb('/search/multi', { query, include_adult: false }, { priority: true });
    if (seq !== searchSeq) return; // une recherche plus récente a été lancée
    state.results = data.results
      .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
      .slice(0, 15)
      .map((r) => ({ ...norm(r), type: r.media_type }));
    renderResults();
  } catch (e) {
    if (e.message !== '401') toast('Recherche impossible');
  }
}, 250);

function showSearch(on) {
  if (on) pushLayer('search'); else dropLayer('search');
  el.results.hidden = !on;
  applyView();
  el.clearQ.hidden = !el.q.value;
}

// Affiche la vue active (Ma liste ou Agenda), masquée pendant une recherche
function applyView() {
  const searching = !el.results.hidden;
  el.home.hidden = searching || state.view !== 'list';
  el.agenda.hidden = searching || state.view !== 'agenda';
  $('#friends').hidden = searching || state.view !== 'friends';
}

function closeSearch() {
  el.q.value = '';
  searchSeq++;
  state.results = [];
  showSearch(false);
}

el.q.addEventListener('input', () => {
  const has = !!el.q.value.trim();
  showSearch(has);
  if (has) runSearch();
});
el.q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSearch(); el.q.blur(); } });
el.clearQ.addEventListener('click', () => { closeSearch(); el.q.focus(); });


// ---------- Curseur « Années » de « Pour toi » : de … à … ----------
// Bornes : de l'année la plus ancienne des recommandations à l'année en cours (jamais après).
// Renvoie la plage à garder : jamais au-delà de l'année en cours ; sans début si la poignée est au bout
// (les titres sans année restent alors affichés).
function syncYearRange(raw) {
  const now = new Date().getFullYear();
  const years = raw.map((r) => +r.year).filter((y) => y > 1800);
  const lo = Math.min(now, ...years), hi = now;
  const from = Math.min(Math.max(state.filters.yFrom ?? lo, lo), hi);
  const to = Math.max(Math.min(state.filters.yTo ?? hi, hi), from);
  const a = $('#yrFrom'), b = $('#yrTo');
  for (const i of [a, b]) { i.min = lo; i.max = hi; }
  a.value = from; b.value = to;
  paintYearRange(lo, hi, from, to);
  return { from: from > lo ? from : -Infinity, to };
}
function paintYearRange(lo, hi, from, to) {
  const span = hi - lo || 1, w = $('#yearRange .yr-track');
  w.style.setProperty('--a', ((from - lo) / span) * 100 + '%');
  w.style.setProperty('--b', ((to - lo) / span) * 100 + '%');
  $('#yrText').textContent = from === lo && to === hi ? 'Toutes' : from === to ? from : `${from} – ${to}`;
}
// ---------- Fiche détail ----------
function openSheet(item, type = state.type) {
  if (!item) return;
  const on = inList(item.id, type);
  el.sheet.dataset.id = item.id;
  el.sheet.dataset.type = type;
  el.sheetBody.innerHTML = `
    <div class="hero">${item.backdrop ? `<img src="${IMG}w780${item.backdrop}" srcset="${IMG}w300${item.backdrop} 300w, ${IMG}w780${item.backdrop} 780w, ${IMG}w1280${item.backdrop} 1280w" sizes="(min-width: 600px) 560px, 100vw" width="780" height="439" alt="" decoding="async" fetchpriority="high">` : ''}</div>
    <div class="sheet-body">
      <h3>${esc(item.title)}</h3>
      <div class="meta">
        ${item.vote ? `<b>★ ${item.vote.toFixed(1)}</b>` : ''}
        ${item.votes ? `<span>${item.votes.toLocaleString('fr-FR')} votes</span>` : ''}
        ${item.year ? `<span>${item.year}</span>` : ''}
      </div>
      <p id="sheetOverview">${item.overview ? esc(item.overview) : '<span class="muted">Chargement du résumé…</span>'}</p>
      <div id="sheetTrailer" class="trailer"><h4>Bande-annonce</h4><div class="yt skel" aria-hidden="true"></div></div>
      <div id="sheetInfo" class="info"><div class="info-skel" aria-hidden="true">${'<span class="skel"></span>'.repeat(6)}</div></div>
      <div id="sheetWatch" class="watch"><span class="muted">Recherche des plateformes…</span></div>
      <div id="sheetCast" class="cast"></div>
      <div id="sheetMine" class="mine-box">${mineHTML(item.id, type)}</div>
      <div id="sheetActions" class="sheet-actions">${sheetActions(item, type)}</div>
    </div>`;
  el.sheet.classList.add('open');
  pushLayer('sheet'); // geste « retour » : ferme la fiche
  el.sheet.setAttribute('aria-hidden', 'false');
  const vf = { d: null, trailer: null };

  // Détails : résumé, langues, durée, réalisateur, acteurs (un seul appel TMDB)
  getDetails(type, item.id)
    .then((d) => {
      if (!item.overview) item.overview = d.overview || '';
      if (el.sheet.dataset.id !== String(item.id)) return;
      $('#sheetOverview').innerHTML = item.overview ? esc(item.overview) : '<span class="muted">Pas de résumé disponible.</span>';
      $('#sheetInfo').innerHTML = infoHTML(d, type);
      let best = pickTrailer(d.videos?.results);
      $('#sheetTrailer').innerHTML = trailerHTML(best);
      vf.d = d; vf.trailer = best; showVF();
      // pas de VF trouvée pour la série : on regarde dans ses dernières saisons
      if (type === 'tv' && (!best || trailerLang(best) !== 'VF')) {
        seasonTrailers(d).then((more) => {
          const better = pickTrailer([...(best ? [best] : []), ...more]);
          if (better && better !== best && el.sheet.dataset.id === String(item.id) && !$('#sheetTrailer .yt-frame')) {
            best = better;
            $('#sheetTrailer').innerHTML = trailerHTML(better);
            vf.trailer = better; showVF();
          }
        });
      }
      $('#sheetCast').innerHTML = castHTML(d);
      setHTML($('#sheetMine'), mineHTML(item.id, type));
    })
    .catch(() => {
      if (el.sheet.dataset.id !== String(item.id)) return;
      $('#sheetTrailer').innerHTML = ''; // détails introuvables : on retire les emplacements réservés
      $('#sheetInfo').innerHTML = '';
      if (item.overview) return;
      $('#sheetOverview').innerHTML = '<span class="muted">Pas de résumé disponible.</span>';
    });

  getProviders(type, item.id)
    .then((p) => renderProviders(p))
    .catch(() => renderProviders(null))

  function renderProviders(p) {
    if (el.sheet.dataset.id !== String(item.id)) return;
    $('#sheetWatch').innerHTML = providersHTML(p);
  }

  // TMDB ne liste pas les doublages : la VF n'est affichée que si elle est certaine
  function showVF() {
    if (el.sheet.dataset.id !== String(item.id) || !vf.d) return;
    const row = $('#langInfoRow');
    if (!row || vf.d.original_language === 'fr' || !hasVF(vf.d, vf.trailer)) return;
    row.querySelector('dt').textContent = 'Langues';
    row.querySelector('dd').textContent = `${langName(vf.d.original_language)} (VO) · Français (VF)`;
  }
}

// ---------- Infos détaillées : langue, durée, réalisation, acteurs ----------
const detailsCache = new Map();
const detailsData = new Map(); // fiches déjà arrivées (lecture immédiate)
function getDetails(type, id) {
  const key = k(id, type);
  if (!detailsCache.has(key)) {
    detailsCache.set(key, tmdb(`/${type}/${id}`, {
      append_to_response: type === 'tv' ? 'credits,aggregate_credits,videos' : 'credits,videos,release_dates',
      include_video_language: 'fr,en,null', // bandes-annonces en VF, sinon VOSTFR, sinon VO
    }, { priority: true })
      .then((d) => { detailsData.set(key, d); return d; })
      .catch((e) => { detailsCache.delete(key); throw e; }));
  }
  return detailsCache.get(key);
}

const langNames = new Intl.DisplayNames(['fr'], { type: 'language' });
function langName(code) {
  if (!code || code === 'xx') return '';
  if (code === 'cn') return 'Cantonais'; // code propre à TMDB
  try {
    const n = langNames.of(code);
    return n && n !== code ? n[0].toUpperCase() + n.slice(1) : code.toUpperCase();
  } catch { return code.toUpperCase(); }
}

function duration(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function infoHTML(d, type) {
  const rows = [];
  if (d.genres?.length) rows.push(['Genre', d.genres.map((g) => g.name).join(', ')]);
  const original = langName(d.original_language);
  // « Langues » : la VF est ajoutée seulement si elle est certaine (bande-annonce VF ou sortie en salles en France)
  if (original) rows.push(['Langue originale', original, 'langInfo']);
  const spoken = [...new Set((d.spoken_languages || []).map((l) => langName(l.iso_639_1)).filter(Boolean))];
  if (spoken.length > 1 || (spoken.length === 1 && spoken[0] !== original)) rows.push(['Langues parlées', spoken.join(', ')]);
  if (type === 'movie') {
    if (d.runtime) rows.push(['Durée', duration(d.runtime)]);
    const dir = (d.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name);
    if (dir.length) rows.push([dir.length > 1 ? 'Réalisation' : 'Réalisateur', dir.join(', ')]);
  } else {
    const s = d.number_of_seasons, e = d.number_of_episodes;
    if (s) rows.push(['Saisons', `${s} saison${s > 1 ? 's' : ''}${e ? ` · ${e} épisodes` : ''}`]);
    if (d.episode_run_time?.[0]) rows.push(['Épisode', duration(d.episode_run_time[0])]);
    if (d.created_by?.length) rows.push(['Créée par', d.created_by.map((c) => c.name).join(', ')]);
    if (d.status) rows.push(['Statut', { 'Returning Series': 'En cours', Ended: 'Terminée', Canceled: 'Annulée', 'In Production': 'En production' }[d.status] || d.status]);
  }
  const country = d.origin_country?.[0] || d.production_countries?.[0]?.iso_3166_1;
  if (country) {
    try { rows.push(['Pays', new Intl.DisplayNames(['fr'], { type: 'region' }).of(country)]); } catch { /* code inconnu */ }
  }
  return rows.map(([a, b, id]) => `<div${id ? ` id="${id}Row"` : ''}><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('');
}

// VF certaine : bande-annonce doublée en français, ou sortie en salles en France
function hasVF(d, trailer) {
  if (trailer && trailerLang(trailer) === 'VF') return true;
  const fr = d.release_dates?.results?.find((r) => r.iso_3166_1 === 'FR')?.release_dates || [];
  return fr.some((r) => r.type === 2 || r.type === 3);
}

// Bande-annonce YouTube : la meilleure vidéo (bande-annonce officielle en français d'abord)
// Langue d'une bande-annonce : VF (voix françaises) > VOSTFR (sous-titres) > VO
const isVOST = (v) => /vost|sous[- ]?titr|subtitle/i.test(v.name || '');
function trailerLang(v) {
  if (v.iso_639_1 === 'fr') return isVOST(v) ? 'VOSTFR' : 'VF';
  if (/\bVF\b|version fran/i.test(v.name || '')) return 'VF';
  if (/vostfr/i.test(v.name || '')) return 'VOSTFR';
  return 'VO';
}

// Meilleure bande-annonce : la langue passe avant tout (un teaser en VF plutôt qu'une bande-annonce en anglais)
function pickTrailer(videos) {
  const vids = (videos || []).filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key)
    && (v.type === 'Trailer' || v.type === 'Teaser'));
  const score = (v) => ({ VF: 300, VOSTFR: 200, VO: 0 }[trailerLang(v)])
    + (v.iso_639_1 === 'en' ? 10 : 0)
    + (v.type === 'Trailer' ? 40 : 20)
    + (v.official ? 5 : 0)
    + (Date.parse(v.published_at) || 0) / 1e13; // à égalité : la plus récente
  return vids.sort((a, b) => score(b) - score(a))[0] || null;
}

// Façade légère : l'image + ▶, le lecteur YouTube (lourd) ne se charge qu'au clic
function trailerHTML(v) {
  if (!v) return '';
  const lang = trailerLang(v);
  return `<h4>Bande-annonce <span class="muted">${lang}</span></h4>
    <button class="yt" data-yt="${v.key}" aria-label="Lire la bande-annonce">
      <img src="https://i.ytimg.com/vi/${v.key}/hqdefault.jpg" width="480" height="360" alt="" loading="lazy" decoding="async">
      <span class="yt-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>
    </button>`;
}

// Séries : la bande-annonce VF est souvent rangée dans une saison plutôt que sur la série
async function seasonTrailers(d) {
  const seasons = (d.seasons || []).filter((s) => s.season_number > 0).slice(-2).reverse();
  const lists = await Promise.all(seasons.map((s) =>
    tmdb(`/tv/${d.id}/season/${s.season_number}/videos`, { include_video_language: 'fr,null' }, { priority: true })
      .then((r) => r.results || []).catch(() => [])));
  return lists.flat();
}

function castHTML(d) {
  // Séries : distribution de toutes les saisons (credits ne donne que la dernière)
  const cast = (d.aggregate_credits?.cast?.length ? d.aggregate_credits.cast : d.credits?.cast || [])
    .slice(0, 15)
    .map((c) => ({ ...c, character: c.character || c.roles?.[0]?.character || '' }));
  if (!cast.length) return '';
  return `<h4>Acteurs</h4>
    <div class="cast-rail">
      ${cast.map((c) => `
        <div class="actor">
          ${c.profile_path
            ? `<img src="${IMG}w185${c.profile_path}" width="64" height="64" alt="" loading="lazy" decoding="async">`
            : `<div class="ph">${esc((c.name || '?')[0])}</div>`}
          <b>${esc(c.name)}</b>
          ${c.character ? `<span>${esc(c.character)}</span>` : ''}
        </div>`).join('')}
    </div>`;
}

// ---------- Où regarder (TMDB / JustWatch, France) ----------
const WATCH_REGION = 'FR';
const WATCH_GROUPS = [
  ['flatrate', 'Abonnement'],
  ['free', 'Gratuit'],
  ['ads', 'Gratuit avec pub'],
  ['rent', 'Location'],
  ['buy', 'Achat'],
];
const providersCache = new Map();

function getProviders(type, id) {
  const key = k(id, type);
  if (!providersCache.has(key)) {
    providersCache.set(key, tmdb(`/${type}/${id}/watch/providers`, {}, { priority: true })
      .then((d) => d.results?.[WATCH_REGION] || null)
      .catch((e) => { providersCache.delete(key); throw e; }));
  }
  return providersCache.get(key);
}

function providersHTML(p) {
  const groups = p ? WATCH_GROUPS.filter(([g]) => p[g]?.length) : [];
  if (!groups.length) {
    return '<h4>Où regarder</h4><p class="muted">Disponible sur aucune plateforme en France pour le moment.</p>';
  }
  return '<h4>Où regarder</h4>'
    + groups.map(([g, label]) => `
      <div class="watch-group">
        <span class="watch-label">${label}</span>
        <div class="watch-logos">
          ${[...p[g]].sort((a, b) => a.display_priority - b.display_priority).map((s) => `
            <a href="${esc(p.link)}" target="_blank" rel="noopener" class="${g !== 'rent' && g !== 'buy' && isMinePlat(s.provider_name) ? 'mine' : ''}" title="${esc(s.provider_name)}">
              <img src="${IMG}w92${s.logo_path}" width="42" height="42" alt="${esc(s.provider_name)}" loading="lazy" decoding="async">
            </a>`).join('')}
        </div>
      </div>`).join('')
    + '<p class="watch-credit">Données JustWatch via TMDB</p>';
}

// ---------- Ma note et où j'en suis (titres de ma liste) ----------
const listItem = (id, type) => state.lists[type].find((i) => i.id === id) || null;
function touch(item) { item.u = stamp(); saveLists(); render(); }
function mineHTML(id, type) {
  const it = listItem(id, type);
  if (!it) return '';
  let html = '';
  if (it.status === 'seen') {
    // même interrupteur que « À voir | Déjà vu »
    const lk = likeOf(it);
    const b = (v, label) => `<button class="st ${lk === v ? 'on' : ''}" data-like="${v}" aria-pressed="${lk === v}">${label}</button>`;
    html += `<div class="mine-row"><span class="mine-label">Mon avis</span><div class="status-toggle big like" role="group" aria-label="Mon avis">${b(1, `${ICON.up}J’ai aimé`)}${b(-1, `${ICON.down}Pas aimé`)}</div></div>`;
  }
  if (type === 'tv') {
    // saisons et nombre d'épisodes : fiche TMDB déjà en cache (sinon, on affiche quand elle arrive)
    const d = detailsData.get(k(id, type));
    const seasons = (d?.seasons || []).filter((x) => x.season_number > 0 && x.episode_count > 0);
    const [s, e] = it.prog || [0, 0];
    const cur = seasons.find((x) => x.season_number === s);
    const opt = (v, label, on) => `<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;
    html += `<div class="mine-row"><span class="mine-label">Vu jusqu'à</span>`
      + (seasons.length
        ? `<select id="progS" aria-label="Saison">${opt(0, 'Pas commencé', !s)}${seasons.map((x) => opt(x.season_number, `Saison ${x.season_number}`, x.season_number === s)).join('')}</select>`
          + (s ? `<select id="progE" aria-label="Épisode">${Array.from({ length: Math.max(cur?.episode_count || 0, e) }, (_, i) => opt(i + 1, `Épisode ${i + 1}`, i + 1 === e)).join('')}</select>` : '')
          + `<button class="btn ghost prog-next" data-prog-next>+1 épisode</button>`
        : `<span class="muted">${s ? `S${s} · É${e}` : '…'}</span>`)
      + '</div>';
  }
  return html;
}
// épisode suivant : passe à la saison suivante après le dernier épisode
function progNext(it, d) {
  const seasons = (d?.seasons || []).filter((x) => x.season_number > 0 && x.episode_count > 0);
  let [s, e] = it.prog || [0, 0];
  if (!s) return [seasons[0]?.season_number || 1, 1];
  const cur = seasons.find((x) => x.season_number === s);
  if (cur && e >= cur.episode_count) {
    const next = seasons.find((x) => x.season_number > s);
    if (next) return [next.season_number, 1];
  }
  return [s, e + 1];
}

// Bas de la fiche : « À voir » / « Déjà vu » (ajout direct, déjà classé) et « Retirer » si le titre est dans la liste
function sheetActions(item, type) {
  const cur = state.lists[type].find((i) => i.id === item.id);
  const st = cur?.status;
  // même interrupteur que sur les affiches, en grand
  const b = (status, label) => `<button class="st ${st === status ? 'on' : ''}" data-sheet-status="${status}" data-id="${item.id}" data-type="${type}" aria-pressed="${st === status}">${label}</button>`;
  return `<div class="status-toggle big" role="group" aria-label="À voir ou déjà vu ?">${b('todo', 'À voir')}${b('seen', 'Déjà vu')}</div>`
    + (cur ? `<button class="text-btn sa-remove" data-toggle="${item.id}" data-type="${type}">Retirer de ma liste</button>` : '');
}

function closeSheet() {
  if (el.sheet.classList.contains('open')) dropLayer('sheet');
  el.sheet.classList.remove('open');
  el.sheet.setAttribute('aria-hidden', 'true');
  delete el.sheet.dataset.id;
  delete el.sheet.dataset.type;
  el.sheetBody.querySelectorAll('iframe').forEach((f) => f.remove()); // coupe la bande-annonce
}

el.sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return closeSheet();

  // Bande-annonce : on remplace l'image par le lecteur YouTube (sans cookies publicitaires)
  const yt = e.target.closest('[data-yt]');
  if (yt) {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${yt.dataset.yt}?autoplay=1&rel=0&playsinline=1&hl=fr&cc_lang_pref=fr`;
    frame.title = 'Bande-annonce';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.className = 'yt-frame';
    yt.replaceWith(frame);
    return;
  }

  // « À voir » / « Déjà vu » : ajoute le titre déjà classé, ou change son classement
  const sb = e.target.closest('[data-sheet-status]');
  if (sb) {
    const type = sb.dataset.type;
    const id = +sb.dataset.id;
    const status = sb.dataset.sheetStatus;
    const item = state.lists[type].find((i) => i.id === id) || state.index.get(k(id, type));
    if (!item) return;
    if (inList(id, type)) setStatus(id, status, type);
    else {
      add({ ...item, status }, type, { silent: true });
      toast(`« ${item.title} » ajouté : ${status === 'seen' ? 'déjà vu' : 'à voir'}`);
    }
    setHTML($('#sheetActions'), sheetActions(item, type));
    setHTML($('#sheetMine'), mineHTML(id, type));
    offerPush();
    return;
  }

  const lb = e.target.closest('[data-like]');
  if (lb) {
    const it = listItem(+el.sheet.dataset.id, el.sheet.dataset.type);
    if (!it) return;
    it.like = +lb.dataset.like;
    it.rate = 0; // l'avis remplace l'ancienne note en étoiles
    touch(it);
    setHTML($('#sheetMine'), mineHTML(it.id, el.sheet.dataset.type));
    return;
  }
  if (e.target.closest('[data-prog-next]')) {
    const type = el.sheet.dataset.type;
    const it = listItem(+el.sheet.dataset.id, type);
    if (!it) return;
    it.prog = progNext(it, detailsData.get(k(it.id, type)));
    touch(it);
    setHTML($('#sheetMine'), mineHTML(it.id, type));
    toast(`Vu jusqu'à S${it.prog[0]} · É${it.prog[1]}`);
    return;
  }

  const t = e.target.closest('[data-toggle]');
  if (t) {
    const type = t.dataset.type || state.type;
    remove(+t.dataset.toggle, type);
    closeSheet();
  }
});
el.sheet.addEventListener('change', (e) => {
  if (!['progS', 'progE'].includes(e.target.id)) return;
  const type = el.sheet.dataset.type;
  const it = listItem(+el.sheet.dataset.id, type);
  if (!it) return;
  const s = +$('#progS').value;
  it.prog = !s ? null : [s, e.target.id === 'progS' ? 1 : +$('#progE').value];
  touch(it);
  setHTML($('#sheetMine'), mineHTML(it.id, type));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

// ---------- Clics (délégation) ----------
// pouces ouverts (mobile) : toucher n'importe où ailleurs les referme
document.addEventListener('click', (e) => {
  if (quickOpen && !e.target.closest?.('.ql-open')) closeQuickLike();
}, true);
document.querySelector('main').addEventListener('click', (e) => {

  if (e.target.closest('[data-import]')) return openImport();

  // Agenda : filtre et export calendrier
  const agf = e.target.closest('[data-agf]');
  if (agf) { state.agendaFilter = agf.dataset.agf; return render(); }
  const gcal = e.target.closest('[data-gcal]');
  if (gcal) return addToGoogleCalendar(agendaByKey.get(gcal.dataset.gcal));

  if (e.target.closest('[data-more]')) {
    state.recoLimit += RECO_PAGE;
    return render();
  }

  // Ma liste : annuler les dernières suppressions
  if (e.target.closest('[data-undo]')) return undoLast();

  // Ma liste : filtre Tout / À voir / Déjà vu
  const lfBtn = e.target.closest('[data-lf]');
  if (lfBtn) { state.listFilter[state.type] = lfBtn.dataset.lf; state.listLimit = LIST_PAGE; return render(); }

  const ql = e.target.closest('[data-quick-like]');
  if (ql) return quickLike(+ql.dataset.id, +ql.dataset.quickLike, ql.dataset.type || state.type);

  // Interrupteur sur les affiches et dans la recherche : à voir / déjà vu
  const stBtn = e.target.closest('[data-status]');
  if (stBtn) {
    const sid = +stBtn.dataset.id, stype = stBtn.dataset.type || state.type;
    // mobile : 1er toucher sur « Déjà vu » = les pouces apparaissent (rien n'est encore classé :
    // la carte resterait sinon introuvable, elle quitte « Pour toi » / « À voir ») ;
    // toucher entre les deux pouces = déjà vu, sans avis
    if (stBtn.dataset.status === 'seen' && stBtn.querySelector('.st-like') && !canHover() && quickOpen !== k(sid, stype)) {
      openQuickLike(sid, stype);
      return render();
    }
    closeQuickLike();
    chooseStatus(sid, stBtn.dataset.status, stype);
    if (!el.results.hidden) renderResults(); // la recherche reste ouverte, le choix s'affiche
    return;
  }

  const rm = e.target.closest('[data-remove]');
  if (rm) return remove(+rm.dataset.remove);

  const ad = e.target.closest('[data-add]');
  if (ad) {
    const type = ad.dataset.type || state.type;
    add(state.index.get(k(+ad.dataset.add, type)), type);
    if (!el.results.hidden) {
      closeSearch();
      state.view = 'list';
      render();
      setType(type);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  const op = e.target.closest('[data-open]');
  if (op) {
    const type = op.dataset.type || state.type;
    return openSheet(state.index.get(k(+op.dataset.open, type)), type);
  }

  // Ma liste : 1er toucher = ses équivalents à droite, 2e toucher = sa fiche
  const pick = e.target.closest('[data-pick]');
  if (pick) {
    const id = +pick.dataset.pick;
    if (state.selected[state.type] === id) return openSheet(state.index.get(k(id)));
    selectItem(id);
  }
});

function selectItem(id) {
  state.selected[state.type] = id;
  state.recoLimit = RECO_PAGE;
  state.genre[state.type] = null;
  if (id) fetchReco(state.type, id); // au cas où ses recos ne sont pas encore chargées
  render();
  // après le rendu : Ma liste en haut de l'écran, le titre choisi et ses recommandations juste dessous
  requestAnimationFrame(() => requestAnimationFrame(() => {
    window.scrollTo({ top: Math.max(0, el.home.offsetTop - 84), behavior: 'smooth' });
  }));
}

$('#recoReset').addEventListener('click', () => selectItem(null));


// Mobile : fine ligne de progression sous la rangée (où on en est, et quand on arrive au bout)
// Défilement : la suite de Ma liste et des recommandations s'affiche avant d'arriver en bas
function loadMore(entries) {
  const hit = entries.find((en) => en.isIntersecting);
  if (!hit) return;
  if (hit.target.matches('[data-list-more]')) state.listLimit += LIST_PAGE;
  else state.recoLimit += RECO_PAGE;
  render();
}
const moreObserver = 'IntersectionObserver' in window ? new IntersectionObserver(loadMore, { rootMargin: '0px 0px 800px 0px' }) : null;
function watchMore() {
  syncFoot();
  if (!moreObserver) return;
  moreObserver.disconnect();
  // « Afficher plus » seulement quand des titres sont déjà prêts ; sinon il reste un bouton à toucher
  document.querySelectorAll('[data-list-more], [data-more][data-auto]').forEach((n) => moreObserver.observe(n));
}

function updateListProgress() {
  const r = el.myList;
  const bar = $('#listProgress');
  const max = r.scrollWidth - r.clientWidth;
  const show = !r.classList.contains('as-grid') && max > 4 && !el.home.hidden;
  bar.hidden = !show;
  if (!show) return;
  const size = Math.max(12, (r.clientWidth / r.scrollWidth) * 100);
  const pos = Math.min(1, Math.max(0, r.scrollLeft / max)) * (100 - size);
  const thumb = bar.firstElementChild;
  thumb.style.width = size + '%';
  thumb.style.transform = `translateX(${(pos / size) * 100}%)`;
  bar.classList.toggle('end', r.scrollLeft >= max - 4);
}
el.myList.addEventListener('scroll', () => requestAnimationFrame(updateListProgress), { passive: true });
window.addEventListener('resize', () => requestAnimationFrame(updateListProgress));

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  const view = b.dataset.view || 'list';
  const same = view === 'list' ? state.view === 'list' && state.type === b.dataset.type : state.view === view;
  if (same && el.results.hidden) {
    if (view === 'friends' && fr.open) return friendsBack(); // Amis → retour à la liste des amis
    return window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (state.view === 'friends' && fr.open) { dropLayer('friend'); fr.open = null; }
  if (view === 'friends') loadFriends(); // nombres de titres aimés à jour
  state.view = view;
  if (view === 'list') {
    state.type = b.dataset.type;
    state.recoLimit = RECO_PAGE;
    store.set('type', state.type);
  }
  closeSearch();
  render();
  window.scrollTo({ top: 0 });
}));

// ---------- Classer en glissant : titres « Déjà vu », droite = J'ai aimé, gauche = Je n'ai pas aimé ----------
// (les directions gardent leurs noms internes : seen = droite, todo = gauche)
// history : tous les choix depuis l'ouverture (films et séries), pour « Retour » autant de fois qu'on veut
const deck = { type: 'movie', queue: [], done: [], history: [], el: $('#deck'), stack: $('#deckStack') };

function openDeck(type = state.type) {
  if (state.view !== 'list' || state.type !== type) { state.view = 'list'; setType(type); }
  deck.type = type;
  deck.queue = state.lists[type].filter(needsLike).sort(byRating).map((i) => i.id);
  deck.done = [];
  if (!deck.queue.length) return;
  if (deck.el.hidden) deck.history = []; // nouvelle ouverture (pas l'enchaînement films → séries)
  closeSheet();
  window.scrollTo({ top: 0 });
  deck.el.hidden = false;
  document.body.classList.add('deck-open');
  pushLayer('deck');
  placeDeck();
  renderDeck();
}

// Le classement s'affiche sous le logo, qui reste visible (la recherche est masquée)
function placeDeck() {
  if (deck.el.hidden) return;
  const top = Math.max(0, Math.round(document.querySelector('header.top').getBoundingClientRect().bottom));
  deck.el.style.top = top + 'px';
  // hauteur réellement visible (barres du navigateur comprises) : les boutons du bas ne passent jamais dessous
  deck.el.style.bottom = 'auto';
  deck.el.style.height = `${(window.visualViewport?.height || innerHeight) - top}px`;
  // carte aux proportions d'une affiche (2:3) : rien n'est rogné sur grand écran
  deck.stack.style.maxWidth = deck.stack.style.maxHeight = '';
  const h = deck.stack.clientHeight, w = deck.stack.clientWidth;
  if (h > w * 1.5) deck.stack.style.maxHeight = Math.round(w * 1.5) + 'px';      // écran haut : on limite la hauteur
  else deck.stack.style.maxWidth = Math.round(h / 1.5) + 'px';                     // écran large : on limite la largeur
}
window.addEventListener('resize', placeDeck);
window.visualViewport?.addEventListener('resize', placeDeck);

function closeDeck() {
  if (deck.el.hidden) return;
  deck.el.hidden = true;
  document.body.classList.remove('deck-open');
  dropLayer('deck');
  const n = deck.done.filter((d) => d.status !== 'skip').length + (deck.carried || 0);
  deck.carried = 0;
  // « Retour » aussi après le dernier titre (l'écran vient de se fermer)
  if (n) toast(`${n} titre${n > 1 ? 's' : ''} classé${n > 1 ? 's' : ''}`, deck.history.length ? { label: 'Retour', run: deckReopenUndo } : null);
  render();
}

const otherType = (t) => t === 'tv' ? 'movie' : 'tv';
const waitCount = (t) => state.lists[t].filter(needsLike).length;
const nextWait = () => waitCount(otherType(deck.type));

// À l'ouverture du site (et au retour sur l'appli) : s'il reste des titres à classer, on y va directement
function autoClassify() {
  if (!deck.el.hidden || el.sheet.classList.contains('open') || document.querySelector('dialog[open]')
    || !el.auth.hidden || !el.results.hidden) return;
  const t = waitCount(state.type) ? state.type : waitCount(otherType(state.type)) ? otherType(state.type) : null;
  if (t) openDeck(t);
}

const deckItem = (id) => state.lists[deck.type].find((i) => i.id === id);

function deckCard(item, top) {
  const genres = (item.genres || []).map((g) => state.genreNames[g]).filter(Boolean).slice(0, 3).join(' · ');
  return `
    <div class="deck-card ${top ? 'front' : 'next'}" data-id="${item.id}">
      ${item.poster
        ? `<img src="${IMG}w500${item.poster}" srcset="${IMG}w342${item.poster} 342w, ${IMG}w500${item.poster} 500w, ${IMG}w780${item.poster} 780w" sizes="(min-width: 600px) 400px, 92vw" alt="" draggable="false" decoding="async">`
        : `<div class="noimg">${esc(item.title)}</div>`}
      <span class="stamp seen">J’ai aimé</span>
      <span class="stamp todo">Pas aimé</span>
      <div class="deck-info">
        <h3>${esc(item.title)}</h3>
        <p class="deck-meta">${item.vote ? `<b>★ ${item.vote.toFixed(1)}</b>` : ''}${item.year ? `<span>${item.year}</span>` : ''}${genres ? `<span>${esc(genres)}</span>` : ''}</p>
      </div>
    </div>`;
}

function renderDeck() {
  // les titres retirés ou classés ailleurs entre-temps (autre appareil) sortent de la file
  deck.queue = deck.queue.filter((id) => deckItem(id) && needsLike(deckItem(id)));
  const total = deck.queue.length + deck.done.length;
  const what = deck.type === 'tv' ? 'séries' : 'films';
  $('#deckTitle').textContent = deck.queue.length ? `Tu as des ${what} à classer !` : '';
  $('#deckUndo').hidden = !deck.history.length;
  $('#deckCount').textContent = deck.queue.length ? `Tu as aimé ? · ${deck.done.length + 1} / ${total}` : '';
  deck.el.querySelector('.deck-actions').hidden = !deck.queue.length;
  if (!deck.queue.length) {
    // tout est classé : on enchaîne sur l'autre catégorie s'il en reste, sinon retour à l'accueil
    const n = deck.done.filter((d) => d.status !== 'skip').length;
    if (nextWait()) {
      openDeck(otherType(deck.type));
      deck.carried = (deck.carried || 0) + n;
      return;
    }
    deck.done = deck.done.filter((d) => d.status !== 'skip');
    state.section = 'reco';
    closeDeck();
    window.scrollTo({ top: 0 });
    return;
  }
  const [a, b] = deck.queue.map(deckItem);
  deck.stack.innerHTML = (b ? deckCard(b, false) : '') + deckCard(a, true);
}

// Synchro arrivée pendant le classement : on ne redessine que si la file a changé
function deckSync() {
  if (deck.stack.querySelector('.gone')) return; // animation en cours : deckDecide redessinera
  const n = deck.queue.length;
  if (deck.queue.filter((id) => deckItem(id) && needsLike(deckItem(id))).length !== n) renderDeck();
}

// Classe le titre du dessus ; « skip » le laisse « À classer » (il revient la prochaine fois)
function deckDecide(status) {
  const id = deck.queue.shift();
  const item = deckItem(id);
  if (!item) return renderDeck();
  deck.done.push({ id, status });
  deck.history.push({ id, type: deck.type, status: item.status, like: item.like || 0, rate: item.rate || 0 });
  if (status !== 'skip') {
    // droite : j'ai aimé ; gauche : je n'ai pas aimé ; « pas vu » : il repart dans « À voir »
    if (status === 'notseen') item.status = 'todo';
    else item.like = status === 'seen' ? 1 : -1;
    item.u = stamp();
    saveLists();
  }
  renderDeck();
  setTimeout(() => deckFill(0, 0), 120); // carte suivante : boutons vides
}

// « Retour » : annule le dernier choix (autant de fois qu'il y a eu de choix) et remet la carte devant
function deckUndo() {
  const h = deck.history.pop();
  if (!h) return;
  const item = state.lists[h.type].find((i) => i.id === h.id);
  if (!item) return renderDeck();
  item.status = h.status;
  item.like = h.like;
  item.rate = h.rate;
  item.u = stamp();
  saveLists();
  if (h.type !== deck.type) {
    // choix fait sur l'autre catégorie (films ↔ séries) : on y revient
    deck.type = h.type;
    if (state.type !== h.type) setType(h.type);
    deck.queue = state.lists[h.type].filter((i) => needsLike(i) && i.id !== h.id).sort(byRating).map((i) => i.id);
    deck.done = [];
  } else {
    deck.done.pop();
  }
  deck.queue.unshift(h.id);
  deckFill(0, 0);
  renderDeck();
}

// rouvre l'écran de classement sur le dernier titre classé
function deckReopenUndo() {
  if (!deck.history.length || !deck.el.hidden) return;
  closeSheet();
  state.view = 'list';
  deck.el.hidden = false;
  document.body.classList.add('deck-open');
  pushLayer('deck');
  placeDeck();
  deckUndo();
}

// Remplissage des boutons pendant le glissement : droite = « J'ai aimé », gauche = « Pas aimé »
function deckFill(seen, todo) {
  deck.el.style.setProperty('--fill-seen', seen);
  deck.el.style.setProperty('--fill-todo', todo);
}

// Envoie la carte hors de l'écran (animation), puis classe
function deckFling(status, card = deck.stack.querySelector('.deck-card.front')) {
  if (!card || card.classList.contains('gone')) return;
  const dir = status === 'seen' ? 1 : status === 'todo' ? -1 : 0;
  deckFill(dir > 0 ? 1 : 0, dir < 0 ? 1 : 0); // le bouton choisi se remplit entièrement
  card.classList.add('gone', 'show-' + status);
  card.style.transition = 'transform .32s var(--ease), opacity .32s';
  card.style.transform = dir
    ? `translateX(${dir * 140}vw) rotate(${dir * 24}deg)`
    : 'translateY(-40px) scale(.92)';
  card.style.opacity = '0';
  setTimeout(() => deckDecide(status), reduceMotion() ? 0 : 260);
}
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Glisser la carte du dessus avec le doigt (ou la souris)
let drag = null;
deck.stack.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.deck-card.front');
  if (!card || card.classList.contains('gone') || e.target.closest('button') || e.button > 0) return;
  drag = { card, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, t: performance.now() };
  try { card.setPointerCapture(e.pointerId); } catch {}
  card.style.transition = 'none';
});
deck.stack.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.dx = e.clientX - drag.x;
  drag.dy = e.clientY - drag.y;
  const { card, dx, dy } = drag;
  card.style.transform = `translate(${dx}px, ${dy * .25}px) rotate(${dx / 18}deg)`;
  const p = Math.min(1, Math.abs(dx) / 110);
  card.style.setProperty('--seen', dx > 0 ? p : 0);
  card.style.setProperty('--todo', dx < 0 ? p : 0);
  deckFill(dx > 0 ? p : 0, dx < 0 ? p : 0);
});
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const { card, dx, dy } = drag;
  if (Math.abs(dx) < 8 && Math.abs(dy) < 8) { // simple appui : la fiche, comme partout ailleurs
    drag = null;
    card.style.transform = '';
    return openSheet(deckItem(+card.dataset.id), deck.type);
  }
  const speed = Math.abs(dx) / Math.max(1, performance.now() - drag.t); // px/ms
  drag = null;
  if (Math.abs(dx) > 110 || (Math.abs(dx) > 40 && speed > .6)) return deckFling(dx > 0 ? 'seen' : 'todo', card);
  card.style.transition = 'transform .3s var(--ease)';
  card.style.transform = '';
  card.style.setProperty('--seen', 0);
  card.style.setProperty('--todo', 0);
  deckFill(0, 0);
}
deck.stack.addEventListener('pointerup', endDrag);
deck.stack.addEventListener('pointercancel', endDrag);

deck.el.addEventListener('click', (e) => {
  if (e.target.closest('[data-deck-undo]')) return deckUndo();
  if (e.target.closest('[data-deck-close]')) return closeDeck();
  if (e.target.closest('[data-deck-next]')) {
    const n = deck.done.filter((d) => d.status !== 'skip').length;
    openDeck(otherType(deck.type));
    deck.carried = (deck.carried || 0) + n;
    return;
  }
  const b = e.target.closest('[data-deck]');
  if (b) return deckFling(b.dataset.deck);
  const open = e.target.closest('[data-deck-open]');
  if (open) openSheet(deckItem(+open.dataset.deckOpen), deck.type);
});
document.addEventListener('keydown', (e) => {
  // phase de capture : passe avant l'Échap de la fiche, qui se ferme seule si elle est ouverte
  if (deck.el.hidden || el.sheet.classList.contains('open')) return;
  if (e.key === 'ArrowRight') deckFling('seen');
  else if (e.key === 'ArrowLeft') deckFling('todo');
  else if (e.key === 'Enter') { const c = deck.stack.querySelector('.deck-card.front'); if (c) openSheet(deckItem(+c.dataset.id), deck.type); }
}, true);
$('#classifyBanner').addEventListener('click', () => openDeck());

// Clavier : Entrée ou Espace sur un faux bouton (<span role="button">, <div role="button">) = clic
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const t = e.target;
  if (!(t instanceof HTMLElement) || t.tagName === 'BUTTON' || t.getAttribute('role') !== 'button') return;
  e.preventDefault();
  e.stopPropagation();
  t.click();
});

// ---------- Glisser pour changer d'onglet : Films ⇄ Séries ⇄ Agenda ----------
const VIEWS = ['movie', 'tv', 'friends', 'agenda'];
const currentView = () => state.view === 'list' ? state.type : state.view;

function goView(v, dir = 0) {
  const btn = document.querySelector(v === 'movie' || v === 'tv' ? `.tab[data-type="${v}"]` : `.tab[data-view="${v}"]`);
  if (!btn) return;
  btn.click();
  if (dir && !reduceMotion()) {
    const m = document.querySelector('main');
    m.classList.remove('slide-l', 'slide-r');
    void m.offsetWidth; // relance l'animation
    m.classList.add(dir > 0 ? 'slide-l' : 'slide-r');
  }
}

// un élément qui défile lui-même à l'horizontale (rangée d'affiches, filtres) garde son geste
function scrollsX(node) {
  for (let n = node; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}

let sw = null;
document.querySelector('main').addEventListener('touchstart', (e) => {
  sw = null;
  if (e.touches.length !== 1 || !el.results.hidden) return;
  const t = e.touches[0];
  if (scrollsX(e.target) || e.target.closest('input, textarea, select')) return;
  if (t.clientX < 20 || t.clientX > innerWidth - 20) return; // bords : geste « retour » du téléphone
  sw = { x: t.clientX, y: t.clientY, t: performance.now() };
}, { passive: true });
document.querySelector('main').addEventListener('touchend', (e) => {
  if (!sw) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - sw.x, dy = t.clientY - sw.y;
  const fast = performance.now() - sw.t < 600;
  sw = null;
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8 || !fast) return;
  const i = VIEWS.indexOf(currentView()) + (dx < 0 ? 1 : -1);
  if (i >= 0 && i < VIEWS.length) goView(VIEWS[i], dx < 0 ? 1 : -1);
}, { passive: true });

// ---------- Fiche : tirer vers le bas pour fermer ----------
{
  const panel = el.sheet.querySelector('.panel');
  let pull = null;
  panel.addEventListener('touchstart', (e) => {
    pull = panel.scrollTop <= 0 && e.touches.length === 1 && !e.target.closest('iframe')
      ? { y: e.touches[0].clientY, x: e.touches[0].clientX, dy: 0, on: false, t: performance.now() } : null;
  }, { passive: true });
  panel.addEventListener('touchmove', (e) => {
    if (!pull) return;
    const dy = e.touches[0].clientY - pull.y;
    const dx = e.touches[0].clientX - pull.x;
    if (!pull.on) {
      if (dy < 8 || Math.abs(dx) > dy) { if (Math.abs(dy) > 8 || Math.abs(dx) > 8) pull = null; return; }
      pull.on = true;
      panel.style.transition = 'none';
    }
    e.preventDefault(); // la fiche suit le doigt au lieu de défiler
    pull.dy = Math.max(0, dy);
    panel.style.transform = `translateY(${pull.dy}px)`;
  }, { passive: false });
  const release = () => {
    if (!pull?.on) { pull = null; return; }
    const { dy, t } = pull;
    pull = null;
    panel.style.transition = '';
    panel.style.transform = '';
    if (dy > 110 || (dy > 50 && dy / (performance.now() - t) > .5)) closeSheet();
  };
  panel.addEventListener('touchend', release);
  panel.addEventListener('touchcancel', release);
}

// « Pour toi » / « Ma liste »
function setSection(sec) {
  if (state.section === sec) return window.scrollTo({ top: 0, behavior: 'smooth' });
  state.section = sec;
  state.listLimit = LIST_PAGE;
  if (sec !== 'list') state.selected[state.type] = null;
  render();
  window.scrollTo({ top: 0 });
}
$('#homeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sec]');
  if (b) setSection(b.dataset.sec);
});

// ---------- Geste « retour » (Android, navigateur) : on navigue dans l'appli ----------
// Chaque élément ouvert ajoute une étape à l'historique du navigateur : le retour le referme
// (fiche, recherche), puis revient à l'accueil (Films, « Pour toi ») avant de quitter le site.
const layers = [];      // étapes ajoutées, dans l'ordre (index i = profondeur i + 1)
let expectedPops = 0;   // retours déclenchés par l'appli elle-même (fermeture à la croix…)
const afterPop = [];
history.replaceState({ crDepth: 0 }, '');

function pushLayer(name) {
  if (layers.includes(name)) return;
  if (expectedPops) return void afterPop.push(() => pushLayer(name)); // après le retour en cours
  layers.push(name);
  history.pushState({ crDepth: layers.length }, '');
}
// fermé depuis l'interface : on retire aussi son étape de l'historique
function dropLayer(name) {
  const i = layers.lastIndexOf(name);
  if (i < 0) return;
  if (i === layers.length - 1) { layers.pop(); expectedPops++; history.back(); }
  else layers[i] = null; // étape déjà recouverte : elle ne fera plus rien
}
function closeLayer(name) {
  if (name === 'sheet') closeSheet();
  else if (name === 'search') { closeSearch(); el.q.blur(); }
  else if (name === 'home') goHome();
  else if (name === 'deck') pushLayer('deck'); // classement obligatoire : on reste dessus
  else if (name === 'friend') { fr.open = null; fr.error = ''; render(); }
}
addEventListener('popstate', (e) => {
  const d = e.state?.crDepth ?? 0;
  const ours = expectedPops > 0; // retour lancé par l'appli elle-même (fermeture depuis l'interface)
  if (expectedPops) expectedPops--;
  // ce qui est au-dessus de la nouvelle position se ferme (du haut vers le bas)
  for (const name of layers.splice(d).reverse()) if (name) closeLayer(name);
  // ancienne étape (avant une actualisation) : on la saute ; jamais pendant nos propres retours
  // (deux fermetures d'affilée feraient reculer d'un cran de trop, voire quitter le site)
  if (!ours && d > layers.length) history.back();
  if (!expectedPops) afterPop.splice(0).forEach((f) => f());
});

// hors de l'accueil (Séries, Agenda, Ma liste) : une étape pour que « retour » ramène à l'accueil
function syncHomeLayer() {
  const atHome = state.view === 'list' && state.type === 'movie' && state.section === 'reco';
  if (!state.user || !deck.el.hidden) return;
  if (atHome) dropLayer('home'); else pushLayer('home');
}
function goHome() {
  state.view = 'list';
  state.section = 'reco';
  state.selected.movie = null;
  state.recoLimit = RECO_PAGE;
  state.type = 'movie';
  store.set('type', 'movie');
  render();
  window.scrollTo({ top: 0 });
}

// Logo : retour à l'onglet Films (sans recharger la page)
$('#homeLink').addEventListener('click', (e) => {
  e.preventDefault();
  if (!deck.el.hidden) return; // classement obligatoire : on ne le quitte qu'une fois tout classé
  closeSheet();
  closeSearch();
  state.view = 'list';
  state.section = 'reco';
  state.selected.movie = null;
  setType('movie');
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ---------- Agenda : prochaines saisons, épisodes et sorties des titres de Ma liste ----------
// Source : TMDB (prochain épisode diffusé, saisons annoncées, dates de sortie en France).
const AGENDA_TTL = 12 * 3600 * 1000;             // séries en cours / films à venir : 12 h
const AGENDA_TTL_DONE = 7 * 24 * 3600 * 1000;    // séries terminées, films déjà sortis : 7 jours
localStorage.removeItem('cineradar.agenda'); // ancien cache (dates américaines)
const agendaCache = store.get('agenda2', {});    // "tv:123" -> { t, e: évènement | null, done }
const saveAgendaSoon = debounce(() => store.set('agenda2', agendaCache), 2000);
const agendaPending = new Set();
const agendaFailed = new Set();                 // échecs : pas de nouvel essai avant le prochain chargement de la page

const parseDay = (s) => {
  const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
};
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const isUpcoming = (s) => { const d = parseDay(s); return !!d && d >= today0(); };

// Prochain évènement d'une série : nouvelle saison, épisode de la saison en cours, ou saison annoncée sans date
// Séries américaines diffusées le soir (HBO, ABC, AMC…) : c'est la nuit en France, dispo le lendemain.
// Les plateformes mondiales (Netflix, Prime Video, Disney+…) sortent à la même date partout.
const GLOBAL_STREAMERS = /^(netflix|prime video|amazon( prime video)?|amazon studios|disney\+|apple tv\+?|hulu|paramount\+|peacock|max|crunchyroll)$/i;
const nextDay = (s) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function tvEvent(d) {
  const nw = d.networks?.[0] || {};
  const net = nw.name || '';
  const late = !GLOBAL_STREAMERS.test(net) && ['US', 'CA'].includes(nw.origin_country);
  const fr = (date) => (date && late ? nextDay(date) : date ? date.slice(0, 10) : date);
  const seasons = (d.seasons || []).filter((s) => s.season_number > 0);
  // diffusé hier soir aux États-Unis = disponible aujourd'hui en France
  const n = [late && d.last_episode_to_air, d.next_episode_to_air].find((x) => x?.air_date && isUpcoming(fr(x.air_date)));
  if (n) {
    const s = seasons.find((x) => x.season_number === n.season_number);
    const kind = n.episode_number === 1 ? (n.season_number === 1 ? 'premiere' : 'season') : 'episode';
    return { kind, date: fr(n.air_date), season: n.season_number, ep: n.episode_number, eps: s?.episode_count || 0, epName: n.name || '', net };
  }
  const last = d.last_episode_to_air?.season_number || 0;
  const next = seasons.filter((s) => s.season_number > last).sort((a, b) => a.season_number - b.season_number)[0];
  if (next) {
    if (isUpcoming(fr(next.air_date))) return { kind: 'season', date: fr(next.air_date), season: next.season_number, ep: 1, eps: next.episode_count || 0, net };
    if (!next.air_date) return { kind: 'season', date: null, season: next.season_number, eps: next.episode_count || 0, net };
  }
  if (['Returning Series', 'In Production', 'Planned'].includes(d.status)) return { kind: 'waiting', date: null, season: last + 1, net };
  return null;
}

// Prochaine sortie d'un film en France : cinéma, sinon VOD / streaming
function movieEvent(d) {
  const fr = d.release_dates?.results?.find((r) => r.iso_3166_1 === 'FR')?.release_dates || [];
  const next = fr
    .filter((r) => [2, 3, 4].includes(r.type) && isUpcoming(r.release_date))
    .map((r) => ({ date: r.release_date.slice(0, 10), kind: r.type === 4 ? 'vod' : 'cinema' }))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (next) return next;
  if (!fr.length && isUpcoming(d.release_date)) return { kind: 'cinema', date: d.release_date, intl: true };
  if (!d.release_date && !['Released', 'Canceled'].includes(d.status)) return { kind: 'film', date: null };
  return null;
}

function agendaFetch(type, item) {
  const key = k(item.id, type);
  const c = agendaCache[key];
  // relu si périmé, ou si la date connue est passée (la suite est peut-être annoncée)
  const fresh = c && Date.now() - c.t < (c.done ? AGENDA_TTL_DONE : AGENDA_TTL) && (!c.e?.date || isUpcoming(c.e.date));
  if (fresh || agendaPending.has(key) || agendaFailed.has(key)) return;
  agendaPending.add(key);
  tmdb(`/${type}/${item.id}`, type === 'movie' ? { append_to_response: 'release_dates' } : {})
    .then((d) => {
      const e = type === 'tv' ? tvEvent(d) : movieEvent(d);
      const done = type === 'tv' ? ['Ended', 'Canceled'].includes(d.status) : !e;
      agendaCache[key] = { t: Date.now(), e, done };
      saveAgendaSoon();
    })
    .catch(() => agendaFailed.add(key))
    .finally(() => { agendaPending.delete(key); if (state.view === 'agenda') render(); syncPushEvents(); });
}

function agendaEvents() {
  const out = [];
  const minYear = new Date().getFullYear() - 1; // films plus anciens : déjà sortis partout
  for (const type of ['tv', 'movie']) {
    for (const item of state.lists[type]) {
      if (type === 'movie' && item.year && +item.year < minYear) continue;
      agendaFetch(type, item);
      const e = agendaCache[k(item.id, type)]?.e;
      if (e && (!e.date || isUpcoming(e.date))) out.push({ ...e, item, type });
    }
  }
  return out;
}

function agendaLabel(e) {
  switch (e.kind) {
    // l'essentiel d'abord (saison, épisode) : lisible même sur un petit écran
    case 'premiere': return { tag: 'Nouvelle série', what: e.eps ? `S1 · ${e.eps} épisodes` : 'S1 · É1' };
    case 'season':   return { tag: `Saison ${e.season}`, what: e.eps > 1 ? `${e.eps} épisodes` : '' };
    case 'episode':  return { tag: `S${e.season} · É${e.ep}`, what: e.epName && !/^(Épisode|Episode) \d+$/i.test(e.epName) ? e.epName : '' };
    case 'cinema':   return { tag: 'Au cinéma', what: e.intl ? 'date internationale' : 'en France' };
    case 'vod':      return { tag: 'Streaming / VOD', what: 'en France' };
    case 'film':     return { tag: 'Film', what: 'sortie annoncée' };
    default:         return { tag: 'Suite', what: '' };
  }
}

function relDay(date) {
  const days = Math.round((parseDay(date) - today0()) / 86400000);
  if (days === 0) return "aujourd'hui";
  if (days === 1) return 'demain';
  return days <= 60 ? `dans ${days} jours` : '';
}

const DAY_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const MONTH_FMT = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });

const agendaByKey = new Map(); // "tv:123" -> évènement affiché (pour le bouton Google Agenda)
function agendaRow(e) {
  state.index.set(k(e.item.id, e.type), e.item);
  agendaByKey.set(k(e.item.id, e.type), e);
  const { tag, what } = agendaLabel(e);
  const d = parseDay(e.date);
  const soon = d && (d - today0()) / 86400000 <= 7;
  const p = e.item.poster;
  return `
    <div class="ag-row ${soon ? 'soon' : ''} ${!e.foryou && likeOf(e.item) === 1 ? 'liked' : ''}" data-open="${e.item.id}" data-type="${e.type}" role="button" tabindex="0">
      <div class="ag-date">${d ? `<b>${d.getDate()}</b><span>${DAY_FMT.format(d).replace('.', '')}</span>` : '<b>?</b>'}</div>
      ${p ? `<img class="ag-thumb" src="${IMG}w92${p}" srcset="${IMG}w92${p} 1x, ${IMG}w154${p} 2x" width="46" height="69" alt="" loading="lazy" decoding="async">` : '<div class="ag-thumb"></div>'}
      <div class="ag-meta">
        <div class="ag-title">${esc(e.item.title)}</div>
        <div class="ag-what"><span class="ag-tag ${e.kind}">${esc(tag)}</span>${esc(what)}</div>
        <div class="ag-sub">${[e.type === 'tv' ? 'Série' : 'Film', e.foryou && e.item.vote ? `★ ${e.item.vote.toFixed(1)}` : '', e.net, e.date ? relDay(e.date) : 'date à confirmer'].filter(Boolean).map(esc).join(' · ')}</div>
      </div>
      ${e.date ? (state.cal.has(calKey(e))
        ? `<span class="ag-cal done" data-gcal="${k(e.item.id, e.type)}" role="button" tabindex="0" aria-label="Déjà dans Google Agenda" title="Déjà dans Google Agenda">${ICON.calDone}</span>`
        : `<span class="ag-cal" data-gcal="${k(e.item.id, e.type)}" role="button" tabindex="0" aria-label="Ajouter à Google Agenda" title="Ajouter à Google Agenda">${ICON.cal}</span>`) : ''}
      ${e.foryou ? `<span class="ag-add" data-add="${e.item.id}" data-type="${e.type}" role="button" tabindex="0" aria-label="Ajouter à ma liste">${ICON.plus}</span>` : ''}
    </div>`;
}

const AG_FILTERS = [
  ['all', 'Tout', (e) => !e.foryou],
  ['season', 'Nouvelles saisons', (e) => !e.foryou && (e.kind === 'season' || e.kind === 'premiere')],
  ['episode', 'Épisodes', (e) => !e.foryou && e.kind === 'episode'],
  ['movie', 'Films', (e) => !e.foryou && e.type === 'movie'],
  ['foryou', 'À venir pour toi', (e) => e.foryou],
];

// ---------- « À venir pour toi » : sorties et nouvelles saisons hors de ma liste, dans mes genres ----------
const UPCOMING_TTL = 12 * 3600 * 1000;
let upcoming = store.get('upcoming', null); // { t, sig, movie: [items], tv: [items] }
let upcomingLoading = false;

// Genres les plus présents dans la liste (hors animation, jeunesse, téléréalité…)
function topGenres(list, n = 3) {
  return [...tasteProfile(list).counts].filter(([g]) => !FORMAT_GENRES.includes(g))
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(([g]) => g);
}

async function loadUpcoming() {
  const sig = ['movie', 'tv'].map((t) => topGenres(liked(state.lists[t])).join(',')).join('/');
  if (upcomingLoading || (upcoming && upcoming.sig === sig && Date.now() - upcoming.t < UPCOMING_TTL)) return;
  upcomingLoading = true;
  try {
    const iso = (d) => d.toISOString().slice(0, 10);
    const from = iso(new Date());
    const to = iso(new Date(Date.now() + 150 * 86400000)); // 5 prochains mois
    const res = { t: Date.now(), sig, movie: [], tv: [] };
    for (const type of ['movie', 'tv']) {
      const list = liked(state.lists[type]);
      if (!list.length) continue;
      const mine = new Set(state.lists[type].map((i) => i.id));
      const params = type === 'movie'
        // films qui sortent au cinéma en France
        ? { region: 'FR', with_release_type: '2|3', 'release_date.gte': from, 'release_date.lte': to, sort_by: 'popularity.desc', include_adult: false }
        // séries connues (déjà notées) qui reviennent à l'antenne
        : { 'air_date.gte': from, 'air_date.lte': to, sort_by: 'popularity.desc', 'vote_count.gte': 30, include_adult: false };
      const g = topGenres(list);
      if (g.length) params.with_genres = g.join('|');
      const pages = await Promise.all([1, 2].map((page) =>
        tmdb(`/discover/${type}`, { ...params, page }).catch(() => ({ results: [] }))));
      const taste = tasteProfile(list);
      const seen = new Set();
      res[type] = pages.flatMap((p) => p.results).map(norm)
        .filter((r) => r.poster && !mine.has(r.id) && !seen.has(r.id) && seen.add(r.id) && fitsTaste(r, taste))
        .slice(0, 24)
        .map(({ overview, ...r }) => ({ ...r, status: 'todo' })); // ajouté depuis l'agenda : « À voir »
    }
    upcoming = res;
    store.set('upcoming', res);
  } finally {
    upcomingLoading = false;
    if (state.view === 'agenda') render();
  }
}

function upcomingEvents() {
  loadUpcoming();
  if (!upcoming) return [];
  const out = [];
  for (const type of ['movie', 'tv']) {
    for (const item of upcoming[type] || []) {
      if (inList(item.id, type)) continue;
      agendaFetch(type, item);
      const e = agendaCache[k(item.id, type)]?.e;
      // séries : seulement les nouvelles saisons et nouvelles séries (pas chaque épisode)
      if (e?.date && isUpcoming(e.date) && (type === 'movie' || e.kind === 'season' || e.kind === 'premiere')) {
        out.push({ ...e, item, type, foryou: true });
      }
    }
  }
  return out;
}

let agendaShown = []; // évènements datés affichés (pour l'export calendrier)
function renderAgenda() {
  const events = agendaEvents();
  const loading = agendaPending.size > 0;
  const shownAll = [...events.filter((e) => e.kind !== 'waiting'), ...upcomingEvents()];
  const [, , match] = AG_FILTERS.find(([v]) => v === state.agendaFilter) || AG_FILTERS[0];
  setHTML(el.agendaFilter, shownAll.length ? AG_FILTERS.map(([v, label, fn]) => {
    const n = shownAll.filter(fn).length;
    return v !== 'all' && v !== 'foryou' && !n ? '' : `<button class="chip ${state.agendaFilter === v ? 'on' : ''}" data-agf="${v}">${label} <span>${n}</span></button>`;
  }).join('') : '');

  const byDate = (a, b) => a.date.localeCompare(b.date) || a.item.title.localeCompare(b.item.title, 'fr');
  const dated = shownAll.filter((e) => e.date && match(e)).sort(byDate);
  const forYou = state.agendaFilter === 'foryou';
  const undated = shownAll.filter((e) => !e.date && match(e)).sort((a, b) => a.item.title.localeCompare(b.item.title, 'fr'));
  const waiting = forYou ? [] : state.agendaFilter === 'all' || state.agendaFilter === 'season'
    ? events.filter((e) => e.kind === 'waiting').sort((a, b) => a.item.title.localeCompare(b.item.title, 'fr'))
    : [];
  agendaShown = dated;

  let html = '';
  let month = '';
  for (const e of dated) {
    const m = MONTH_FMT.format(parseDay(e.date));
    if (m !== month) { html += `<h3 class="ag-month">${m[0].toUpperCase() + m.slice(1)}</h3>`; month = m; }
    html += agendaRow(e);
  }
  if (undated.length) html += '<h3 class="ag-month">Date à confirmer</h3>' + undated.map(agendaRow).join('');
  if (waiting.length) {
    for (const e of waiting) state.index.set(k(e.item.id, e.type), e.item);
    html += `<details class="ag-waiting" open><summary>En attente d'annonce <span>${waiting.length}</span></summary>
      <p class="muted">Séries toujours en cours, sans nouvelle saison annoncée pour l'instant.</p>
      <div class="ag-names">${waiting.map((e) => `
        <button class="ag-mini" data-open="${e.item.id}" data-type="tv" aria-label="${esc(e.item.title)}">
          ${e.item.poster
            ? `<img src="${IMG}w154${e.item.poster}" srcset="${IMG}w92${e.item.poster} 92w, ${IMG}w154${e.item.poster} 154w" sizes="96px" width="92" height="138" alt="" loading="lazy" decoding="async">`
            : `<span class="noimg">${esc(e.item.title)}</span>`}
          <span class="ag-mini-name">${esc(e.item.title)}</span>
        </button>`).join('')}</div>
    </details>`;
  }
  if (loading) html += '<p class="checking muted">Recherche des prochaines dates…</p>';

  if (!dated.length && !undated.length) {
    const empty = !state.lists.tv.length && !state.lists.movie.length
      ? 'Ajoute des séries et des films à ta liste : leurs prochaines saisons et sorties apparaîtront ici.'
      : loading || upcomingLoading ? '' : forYou ? 'Rien à venir dans tes genres pour le moment.'
      : state.agendaFilter !== 'all' ? 'Rien de prévu dans cette catégorie.'
      : 'Aucune nouvelle saison ni sortie annoncée pour les titres de ta liste.';
    if (loading && !waiting.length) html = Array.from({ length: 5 }, () => '<div class="ag-row skel-row"><div class="ag-thumb skel"></div><div class="ag-meta"><div class="skel ag-line"></div><div class="skel ag-line short"></div></div></div>').join('') + html;
    else if (empty) html = `<div class="empty">${empty}</div>` + html;
  }
  if (forYou && dated.length) html = '<p class="pick-hint muted">Sorties et nouvelles saisons dans tes genres préférés, hors de ta liste. Touche + pour l’ajouter « À voir ».</p>' + html;
  html += '<p class="ag-credit muted">Dates fournies par TMDB, susceptibles de changer.</p>';
  setHTML(el.agendaBody, html);
}

// Export .ics : ajoute les dates à l'agenda du téléphone (Google Agenda, Apple Calendrier…)
// ---------- Évènement d'agenda complet : résumé, note, plateformes, bande-annonce, affiche ----------
const SITE = 'https://pandou.salutalex.fr/';
const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const withTimeout = (p, ms) => Promise.race([p, sleep(ms).then(() => null)]).catch(() => null);

function eventTitle(e) {
  const { tag } = agendaLabel(e);
  if (e.kind === 'episode') return `${e.item.title} · S${e.season}É${e.ep}`;
  if (e.kind === 'season' || e.kind === 'premiere') return `${e.item.title} · ${e.kind === 'premiere' ? 'Nouvelle série' : `Saison ${e.season}`}`;
  return `${e.item.title} · ${tag}`;
}

// Infos complémentaires (cache de la fiche) : résumé, bande-annonce, plateformes en France
async function eventInfo(e) {
  const [d, prov] = await Promise.all([
    withTimeout(getDetails(e.type, e.item.id), 4000),
    withTimeout(getProviders(e.type, e.item.id), 4000),
  ]);
  let trailer = d ? pickTrailer(d.videos?.results) : null;
  if (d && e.type === 'tv' && (!trailer || trailerLang(trailer) !== 'VF')) {
    const more = await withTimeout(seasonTrailers(d), 3000);
    if (more) trailer = pickTrailer([...(trailer ? [trailer] : []), ...more]);
  }
  const names = prov ? [...new Set([...(prov.flatrate || []), ...(prov.free || []), ...(prov.ads || [])].map((p) => p.provider_name))] : [];
  // « HBO Max Amazon Channel » est un doublon de « HBO Max »
  const subs = names.filter((n) => !/channel/i.test(n) || !names.some((m) => m !== n && n.startsWith(m)));
  return { d, trailer, subs };
}

// lignes de description (texte) communes à Google Agenda et au fichier .ics
function eventLines(e, info) {
  const { tag, what } = agendaLabel(e);
  const label = ['cinema', 'vod', 'film'].includes(e.kind) ? `${tag} ${what}` : [tag, what].filter(Boolean).join(' · ');
  const { d, trailer, subs } = info;
  const overview = (d?.overview || e.item.overview || '').trim();
  const vote = d?.vote_average || e.item.vote;
  const where = e.kind === 'cinema' ? 'Au cinéma' : subs.length ? subs.slice(0, 3).join(', ') : e.net;
  return {
    where,
    head: [label, e.net].filter(Boolean).join(' · '),
    vote: vote ? `★ ${(+vote).toFixed(1)}/10 sur TMDB` : '',
    genres: (d?.genres || []).map((g) => g.name).join(', '),
    overview: overview.length > 700 ? overview.slice(0, 700).replace(/\s+\S*$/, '') + '…' : overview,
    trailer: trailer ? { url: `https://www.youtube.com/watch?v=${trailer.key}`, lang: trailerLang(trailer) } : null,
    poster: e.item.poster ? `${IMG}w780${e.item.poster}` : '',
    tmdb: `https://www.themoviedb.org/${e.type}/${e.item.id}`,
  };
}

// Google Agenda : formulaire d'évènement pré-rempli (Google n'affiche pas d'image dans un évènement :
// l'affiche est donnée en lien)
const calKey = (e) => `${e.type}:${e.item.id}:${e.date}`;

async function addToGoogleCalendar(e) {
  if (!e?.date) return;
  // Google ne dit pas si l'évènement a été enregistré : on le marque dès son ouverture (synchronisé sur le compte)
  if (!state.cal.has(calKey(e))) { state.cal.add(calKey(e)); saveLists(); render(); }
  const win = window.open('', '_blank'); // ouvert tout de suite (sinon bloqué comme pop-up), rempli ensuite
  if (win) win.document.write('<p style="font:16px system-ui;padding:24px;color:#555">Préparation de l’évènement…</p>');
  const L = eventLines(e, await eventInfo(e));
  const a = (url, label) => `<a href="${url}">${esc(label)}</a>`;
  const details = [
    `<b>${esc(L.head)}</b>`,
    [L.vote, L.genres].filter(Boolean).map(esc).join(' · '),
    L.overview ? `<br>${esc(L.overview)}` : '',
    '',
    L.where ? `<b>Où regarder :</b> ${esc(L.where)}` : '',
    L.trailer ? `<b>Bande-annonce (${L.trailer.lang}) :</b> ${a(L.trailer.url, 'regarder sur YouTube')}` : '',
    L.poster ? `<b>Affiche :</b> ${a(L.poster, 'voir l’affiche')}` : '',
    `<b>Fiche :</b> ${a(L.tmdb, 'TMDB')} · ${a(SITE, 'Popcorn')}`,
  ].filter((x, i, arr) => x !== '' || (i > 0 && arr[i - 1] !== '')).join('<br>');
  const start = parseDay(e.date);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  const url = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE',
    text: eventTitle(e),
    dates: `${ymd(start)}/${ymd(end)}`,
    details,
    location: L.where || '',
    ctz: 'Europe/Paris',
  });
  if (win) win.location.replace(url);
  else location.href = url;
}

// Export .ics : toutes les dates affichées d'un coup (Google Agenda, Apple Calendrier, Outlook…)
async function exportICS() {
  if (!agendaShown.length) return;
  toast('Préparation du calendrier…');
  const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  // lignes de 75 octets max (norme iCalendar)
  const fold = (line) => {
    const out = [];
    let cur = '';
    for (const ch of line) {
      if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
      cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const infos = await Promise.all(agendaShown.map(eventInfo));
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Popcorn//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Popcorn'];
  agendaShown.forEach((e, i) => {
    const L = eventLines(e, infos[i]);
    const d = parseDay(e.date);
    const end = new Date(d); end.setDate(end.getDate() + 1);
    const desc = [L.head, [L.vote, L.genres].filter(Boolean).join(' · '), '', L.overview, '',
      L.where ? `Où regarder : ${L.where}` : '',
      L.trailer ? `Bande-annonce (${L.trailer.lang}) : ${L.trailer.url}` : '',
      L.poster ? `Affiche : ${L.poster}` : '',
      `Fiche : ${L.tmdb}`].filter((x, j, arr) => x !== '' || (j > 0 && arr[j - 1] !== '')).join('\n').trim();
    lines.push('BEGIN:VEVENT',
      `UID:${e.type}-${e.item.id}-${ymd(d)}-${e.kind}@pandou.salutalex.fr`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(d)}`,
      `DTEND;VALUE=DATE:${ymd(end)}`,
      `SUMMARY:${icsEsc(eventTitle(e))}`,
      `DESCRIPTION:${icsEsc(desc)}`,
      ...(L.where ? [`LOCATION:${icsEsc(L.where)}`] : []),
      `URL:${L.tmdb}`,
      ...(L.poster ? [`ATTACH;FMTTYPE=image/jpeg:${L.poster}`] : []), // affiche (Apple Calendrier, Outlook)
      'TRANSP:TRANSPARENT',
      'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  const url = URL.createObjectURL(new Blob([lines.map(fold).join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'popcorn-agenda.ics' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${agendaShown.length} date${agendaShown.length > 1 ? 's' : ''} exportée${agendaShown.length > 1 ? 's' : ''}`);
}

// ---------- Import Netflix ----------
// Fichiers acceptés :
//  - NetflixViewingHistory.csv (page Historique de visionnage) : Title, Date
//  - MyList.csv / Ratings.csv / ViewingActivity.csv (archive « Obtenir mes infos ») : Profile Name, Title Name | Title, …
let imported = []; // [{ title, profile }]

function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// Lit un CSV Netflix : on cherche la colonne du titre, quel que soit son nom exact
function readTitlesCSV(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  let iTitle = col('series title', 'series name', 'title name', 'title', 'titre', 'video title', 'program title', 'content title', 'name');
  if (iTitle < 0) iTitle = head.findIndex((h) => /(title|titre)/.test(h) && !/(id|asin|type|url|episode)/.test(h));
  if (iTitle < 0) return [];
  const iProfile = col('profile name');
  const iSupp = col('supplemental video type'); // bandes-annonces, bonus…
  const iThumbs = col('thumbs value');          // 1 = pouce baissé
  return rows.slice(1)
    .filter((r) => !(iSupp >= 0 && r[iSupp]?.trim()) && !(iThumbs >= 0 && r[iThumbs]?.trim() === '1'))
    .map((r) => ({ title: (r[iTitle] || '').trim(), profile: iProfile >= 0 ? (r[iProfile] || '').trim() : '' }))
    .filter((e) => e.title);
}

// "Lupin : Partie 1 : Chapitre 3" -> série "Lupin" ; "Mission: Impossible - Fallout" -> titre entier
// Pas de \b ici : en JavaScript il ne reconnaît pas les lettres accentuées ("Épisode" n'était pas détecté)
const EPISODE = /(?<!\p{L})(saisons?|seasons?|parties?|parts?|volumes?|vol\.|chapitres?|chapters?|épisodes?|episodes?|ép\.|ep\.|série limitée|mini-série|limited series|livres?|books?|collection|tome)(?!\p{L})/iu;
// Séparateurs : "Lupin : Partie 1", "Titre - Saison 1" ou "Titre, Saison 1"
function toCandidate(title) {
  const parts = title.split(/\s*:\s+|\s+[-–—]\s+|,\s+/);
  const ep = parts.findIndex((p, i) => i > 0 && EPISODE.test(p));
  if (ep > 0) return { query: parts.slice(0, ep).join(' : '), alt: parts[0], tv: true };
  const colon = title.split(/\s*:\s+/);
  if (colon.length >= 3) return { query: colon[0], tv: true };
  return { query: title, tv: false, alt: colon.length > 1 ? colon[0] : null };
}

function buildCandidates(entries) {
  const map = new Map();
  for (const e of entries) {
    const c = toCandidate(e.title);
    const key = c.query.toLowerCase();
    const prev = map.get(key);
    if (prev) { prev.count++; prev.tv ||= c.tv; }
    else map.set(key, { ...c, count: 1 });
  }
  // les plus regardés d'abord
  return [...map.values()].sort((a, b) => b.count - a.count);
}

// Compare sans casse, accents ni ponctuation : "Mission : Impossible" == "mission impossible"
const simplify = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Correspondance stricte : on n'ajoute jamais un titre "à peu près" (sinon des films inconnus arrivent dans la liste)
//  1. titre identique (français ou original), le plus populaire d'abord ("Dark" -> la série Dark, pas "Dark Shadows")
//  2. sinon un titre connu qui commence par la recherche ("Shadow and Bone" -> "Shadow and Bone : La saga Grisha")
function bestMatch(results, query) {
  const q = simplify(query);
  if (!q) return null;
  const titles = (x) => [x.title, x.name, x.original_title, x.original_name].filter(Boolean).map(simplify);
  const byVotes = (a, b) => (b.vote_count || 0) - (a.vote_count || 0);
  return results.filter((x) => titles(x).includes(q)).sort(byVotes)[0]
    || results.filter((x) => (x.vote_count || 0) >= 50 && titles(x).some((t) => t.startsWith(q + ' '))).sort(byVotes)[0]
    || null;
}

async function matchCandidate(c) {
  if (c.tv) {
    for (const query of [...new Set([c.query, c.alt].filter(Boolean))]) {
      const r = bestMatch((await tmdb('/search/tv', { query })).results, query);
      if (r) return { type: 'tv', item: norm(r) };
    }
    return null;
  }
  for (const query of [c.query, c.alt].filter(Boolean)) {
    const results = (await tmdb('/search/multi', { query, include_adult: false })).results
      .filter((x) => x.media_type === 'movie' || x.media_type === 'tv');
    const r = bestMatch(results, query);
    if (r) return { type: r.media_type, item: norm(r) };
  }
  return null;
}

function setImportStep(step) {
  el.imp.querySelectorAll('[data-step]').forEach((s) => { s.hidden = s.dataset.step !== String(step); });
}


function openImport() {
  imported = [];
  el.impFile.value = '';
  el.impInfo.hidden = true;
  el.impGo.hidden = true;
  el.impProfile.hidden = true;
  setImportStep(1);
  if (!el.imp.open) el.imp.showModal();
}

el.impFile.addEventListener('change', async () => {
  const files = [...el.impFile.files];
  if (!files.length) return;
  imported = (await Promise.all(files.map((f) => f.text()))).flatMap(readTitlesCSV);

  el.impInfo.hidden = false;
  if (!imported.length) {
    el.impInfo.textContent = "Aucun titre trouvé. Vérifie qu'il s'agit bien d'un fichier CSV exporté depuis Netflix.";
    el.impGo.hidden = true;
    el.impProfile.hidden = true;
    return;
  }

  const profiles = [...new Set(imported.map((e) => e.profile).filter(Boolean))];
  el.impProfile.hidden = profiles.length < 2;
  el.impProfile.innerHTML = '<option value="">Tous les profils</option>'
    + profiles.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
  updateImportInfo();
  el.impGo.hidden = false;
});

el.impProfile.addEventListener('change', updateImportInfo);

function selectedEntries() {
  const p = el.impProfile.value;
  return p ? imported.filter((e) => e.profile === p) : imported;
}

function updateImportInfo() {
  const n = buildCandidates(selectedEntries()).length;
  el.impInfo.textContent = `${n} titre${n > 1 ? 's' : ''} différent${n > 1 ? 's' : ''} détecté${n > 1 ? 's' : ''}`
    + (n > IMPORT_MAX ? ` — les ${IMPORT_MAX} plus regardés seront importés.` : '.');
}

el.impGo.addEventListener('click', async () => {
  const candidates = buildCandidates(selectedEntries()).slice(0, IMPORT_MAX);
  setImportStep(2);
  let done = 0;
  const added = { movie: 0, tv: 0 };
  const missing = [];
  let skipped = 0; // titres que tu avais retirés de ta liste : pas remis

  await Promise.all(candidates.map(async (c) => {
    try {
      const m = await matchCandidate(c);
      if (m && state.gone[m.type].has(m.item.id) && !inList(m.item.id, m.type)) skipped++;
      else if (m) {
        // vient de l'historique Netflix : déjà vu
        if (add({ ...m.item, src: 'netflix', status: 'seen' }, m.type, { silent: true })) added[m.type]++;
        else markNetflix(m.type, m.item.id); // déjà dans la liste : on ajoute juste l'icône et le statut
      }
      else missing.push(c.query);
    } catch {
      missing.push(c.query);
    }
    done++;
    el.impBar.style.width = `${(done / candidates.length) * 100}%`;
    el.impStatus.textContent = `${done} / ${candidates.length} titres analysés`;
  }));

  const total = added.movie + added.tv;
  el.impResult.innerHTML = `
    <p class="big">${total} titre${total > 1 ? 's' : ''} ajouté${total > 1 ? 's' : ''}</p>
    <p class="muted">${added.movie} film${added.movie > 1 ? 's' : ''} · ${added.tv} série${added.tv > 1 ? 's' : ''}
      ${total + skipped < candidates.length - missing.length ? ' · les autres étaient déjà dans ta liste' : ''}</p>
    ${skipped ? `<p class="muted">${skipped} titre${skipped > 1 ? 's' : ''} que tu avais retiré${skipped > 1 ? 's' : ''} de ta liste ${skipped > 1 ? 'n’ont pas été remis' : 'n’a pas été remis'}.</p>` : ''}
    ${missing.length ? `
      <details>
        <summary>${missing.length} non trouvé${missing.length > 1 ? 's' : ''} sur TMDB</summary>
        <ul>${missing.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </details>` : ''}`;
  setImportStep(3);
  toast('Import terminé');
});

el.imp.addEventListener('click', (e) => {
  if (e.target.closest('[data-imp-close]')) el.imp.close();
});

// Paramètres → « Importer mon historique Netflix » (aussi proposé quand Ma liste est vide)
$('#importBtn').addEventListener('click', () => { $('#settingsDialog').close(); openImport(); });

// ---------- Fenêtre de confirmation (remplace confirm() du navigateur) ----------
function askConfirm({ title, text, ok }) {
  const dlg = $('#confirmDialog');
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  $('#confirmOk').textContent = ok;
  dlg.returnValue = '';
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
    dlg.querySelector('[value="cancel"]').focus(); // par sécurité, « Annuler » est le choix par défaut
  });
}
// clic en dehors de la fenêtre = annuler
$('#confirmDialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close('cancel'); });

// ---------- Vider la liste (menu du compte) ----------
document.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', async () => {
  el.userMenu.hidden = true;
  const type = b.dataset.clear;
  const n = state.lists[type].length;
  if (!n) return toast(type === 'movie' ? 'Ta liste de films est déjà vide' : 'Ta liste de séries est déjà vide');
  const what = type === 'movie' ? `${n} film${n > 1 ? 's' : ''}` : `${n} série${n > 1 ? 's' : ''}`;
  const ok = await askConfirm({
    title: type === 'movie' ? 'Vider ta liste de films ?' : 'Vider ta liste de séries ?',
    text: `Tes ${what} seront ${type === 'movie' ? 'retirés' : 'retirées'} de ta liste.`,
    ok: 'Vider',
  });
  if (!ok || state.lists[type].length === 0) return;
  const now = stamp();
  const removed = state.lists[type];
  for (const i of removed) { state.removed[type][i.id] = now; state.gone[type].add(i.id); }
  state.lists[type] = [];
  saveLists();
  saveReco();
  // on affiche la liste vidée : le bouton « Annuler » y apparaît pendant 5 s
  state.view = 'list';
  state.section = 'list';
  setType(type);
  render();
  window.scrollTo({ top: 0 });
  offerUndo(type, removed);
  toast('Liste vidée');
}));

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
  for (const t of ['movie', 'tv']) for (const i of next[t]) fetchReco(t, i.id); // recos des titres ajoutés ailleurs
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
    await enter(await api('login', { credential }));
    if (state.user && !state.user.pseudo) setTimeout(() => openPseudo(true), 600); // nouveau : on choisit son pseudo
  } catch (e) {
    authError('Connexion refusée : ' + e.message);
  }
}

async function enter(user) {
  let lists;
  try {
    lists = await withRetry(() => api('lists'));
  } catch (e) {
    return e.status === 401 ? showLogin() : showOffline();
  }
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
  state.lists = { movie: lists.movie || [], tv: lists.tv || [] };
  state.cal = new Set(lists.cal || []);
  for (const t of ['movie', 'tv']) state.gone[t] = new Set(lists.gone?.[t] || []);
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
  if (!appStarted) startApp(); else render();
  booting = false;
  if (hasOutbox()) flushLists(); // modifiés pendant le démarrage
  restoreNav();
  autoClassify();
  if (state.user && fr.list === null) loadFriends(); // demandes d'ami : pastille sur l'onglet « Amis »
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
  // charge les recos manquantes : catégorie active d'abord
  const other = state.type === 'movie' ? 'tv' : 'movie';
  for (const t of [state.type, other]) for (const i of state.lists[t]) fetchReco(t, i.id);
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
  const lists = { movie: [...(cache.movie || [])], tv: [...(cache.tv || [])] };
  const box = store.get(outboxKey(), null);
  if (box) for (const t of ['movie', 'tv']) {
    for (const it of box.lists?.[t] || []) {
      const i = lists[t].findIndex((x) => x.id === it.id);
      if (i < 0) lists[t].push(it); else lists[t][i] = it;
    }
    const rm = box.removed?.[t] || {};
    lists[t] = lists[t].filter((x) => !(x.id in rm) || (x.u || 0) > rm[x.id]);
  }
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

// ---------- Installer l'application ----------
// Chrome, Edge, Android : le navigateur fournit sa fenêtre d'installation (beforeinstallprompt).
// iPhone / iPad : pas de bouton possible, on explique « Partager → Sur l'écran d'accueil ».
const INSTALL_LATER_MS = 14 * 24 * 3600 * 1000;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvt = null;

function canInstall() { return !isStandalone() && (!!installEvt || isIOS); }

function offerInstall({ force = false } = {}) {
  $('#installMenu').hidden = !canInstall();
  if (!canInstall() || !state.user) return;
  if (!force && store.get('installLater', 0) > Date.now()) return;
  if (isIOS && !installEvt) {
    $('#installHint').innerHTML = 'Touche <b>Partager</b> <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-label="(icône carré avec une flèche)"><path d="M12 3v12M8 7l4-4 4 4M5 12v8h14v-8"/></svg> puis <b>« Sur l’écran d’accueil »</b>.';
    $('#installGo').hidden = true;
  }
  $('#installBar').hidden = false;
}
function hideInstall(later) {
  $('#installBar').hidden = true;
  if (later) store.set('installLater', Date.now() + INSTALL_LATER_MS);
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // on affiche notre propre proposition, au bon moment
  installEvt = e;
  if (state.user) offerInstall();
});
window.addEventListener('appinstalled', () => {
  installEvt = null;
  hideInstall(false);
  $('#installMenu').hidden = true;
  toast('Popcorn est installée');
});
$('#installGo').addEventListener('click', async () => {
  if (!installEvt) return;
  const evt = installEvt;
  installEvt = null; // une fenêtre d'installation ne sert qu'une fois
  evt.prompt();
  const { outcome } = await evt.userChoice.catch(() => ({}));
  hideInstall(outcome !== 'accepted');
  $('#installMenu').hidden = true;
});
$('#installLater').addEventListener('click', () => hideInstall(true));
$('#installMenu').addEventListener('click', () => { el.userMenu.hidden = true; offerInstall({ force: true }); });

// ---------- Mes plateformes : choix, gardé sur le compte (tous les appareils) ----------
function setPlats(ids, u = stamp()) {
  state.plats = new Set(ids);
  store.set('plats', { ids: [...state.plats], u });
  render();
}
const pushPrefs = debounce(() => {
  const p = store.get('plats', { ids: [], u: 0 });
  if (state.user) api('prefs', { plats: p.ids, u: p.u }).catch(() => {});
}, 800);
async function pullPrefs() {
  try {
    const srv = await api('prefs');
    const loc = store.get('plats', { ids: [], u: 0 });
    if ((srv.u || 0) > (loc.u || 0)) setPlats(srv.plats || [], srv.u);
    else if ((loc.u || 0) > (srv.u || 0)) pushPrefs();
  } catch { /* hors ligne : choix de l'appareil */ }
}
function renderPlats() {
  setHTML($('#platsList'), PLATFORMS.map(([id, label]) =>
    `<button type="button" class="chip plat ${state.plats.has(id) ? 'on' : ''}" data-plat="${id}" aria-pressed="${state.plats.has(id)}">${state.plats.has(id) ? '✓ ' : ''}${esc(label)}</button>`).join(''));
}
$('#platsBtn').addEventListener('click', () => {
  el.userMenu.hidden = true;
  renderPlats();
  $('#platsOnly').checked = state.filters.mine;
  $('#platsDialog').showModal();
  $('#platsDialog').focus(); // pas de cercle de focus sur la première plateforme
});
$('#platsList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-plat]');
  if (!b) return;
  const ids = new Set(state.plats);
  ids.has(b.dataset.plat) ? ids.delete(b.dataset.plat) : ids.add(b.dataset.plat);
  setPlats([...ids]);
  pushPrefs();
  renderPlats();
});
// case « Afficher uniquement… » : la même que « Sur mes plateformes » au-dessus des recommandations
$('#platsOnly').addEventListener('change', (e) => setMineFilter(e.target.checked));
function setMineFilter(on) {
  state.filters.mine = on;
  store.set('mineOptIn', true);
  store.set('filters', state.filters);
  state.recoLimit = RECO_PAGE;
  render();
}

// ---------- Exporter ma liste (tableur) ----------
$('#csvBtn').addEventListener('click', () => {
  el.userMenu.hidden = true;
  const STATUS = { seen: 'Déjà vu', todo: 'À voir', wait: 'À classer' };
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Type', 'Titre', 'Année', 'Classement', 'Mon avis', 'Vu jusqu’à', 'Note TMDB', 'Lien']];
  for (const type of ['movie', 'tv']) {
    for (const i of state.lists[type]) {
      rows.push([type === 'tv' ? 'Série' : 'Film', i.title, i.year, STATUS[i.status] || '', i.status === 'seen' ? ({ 1: 'J’ai aimé', '-1': 'Pas aimé' }[likeOf(i)] || '') : '',
        i.prog?.[0] ? `S${i.prog[0]} · É${i.prog[1]}` : '', i.vote ? i.vote.toFixed(1).replace('.', ',') : '',
        `https://www.themoviedb.org/${type}/${i.id}`]);
    }
  }
  // point-virgule et BOM : s'ouvre directement dans Excel en français
  const csv = '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'popcorn-ma-liste.csv' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// ---------- Notifications le jour de la sortie (vers 9 h, même appli fermée) ----------
let vapidPub = '';
let pushSub = null; // abonnement de cet appareil
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
const b64ToBytes = (s) => {
  const raw = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function initPush() {
  if (pushSupported()) {
    try { pushSub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { pushSub = null; }
    if (pushSub && Notification.permission !== 'granted') pushSub = null;
    // déjà autorisées sur cet appareil : abonnement direct (activées par défaut)
    if (!pushSub && Notification.permission === 'granted' && vapidPub) return enablePush({ quiet: true });
    if (pushSub) {
      // au cas où le serveur l'aurait oublié (ou refusé avant une correction)
      api('push-sub', { sub: pushSub.toJSON() }).catch((e) => toast(`Notifications : ${e.message}`));
      setTimeout(() => { agendaEvents(); syncPushEvents(true); }, 4000); // charge les dates de la liste
    }
  }
  renderNotifBox();
}

$('#notifBox').addEventListener('click', (e) => { if (e.target.closest('[data-push-on]')) enablePush(); });

// Menu du compte : dernière vérification des sorties par le serveur (tâche planifiée de 9 h)
let cronAt = 0;
function renderCronInfo() {
  const p = $('#cronInfo');
  $('#cronRow').hidden = !pushSub;
  if (!pushSub) return;
  const at = new Date(cronAt * 1000);
  const days = Math.round((today0() - new Date(at.getFullYear(), at.getMonth(), at.getDate())) / 86400000);
  const hm = `${at.getHours()} h ${String(at.getMinutes()).padStart(2, '0')}`;
  p.classList.toggle('warn', !cronAt || days > 1);
  p.textContent = !cronAt ? '⚠️ La vérification quotidienne n’a encore jamais tourné'
    : days <= 0 ? `Sorties vérifiées aujourd’hui à ${hm}`
    : days === 1 ? `Sorties vérifiées hier à ${hm}`
    : `⚠️ Dernière vérification le ${at.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : la tâche quotidienne ne tourne plus`;
}

async function enablePush({ quiet = false } = {}) {
  try {
    if (await Notification.requestPermission() !== 'granted') return renderNotifBox();
    const reg = await navigator.serviceWorker.ready;
    pushSub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapidPub) });
    await api('push-sub', { sub: pushSub.toJSON() });
    agendaEvents();
    syncPushEvents(true);
    if (!quiet) toast('Notifications activées : tu seras prévenu le jour des sorties, vers 9 h');
  } catch (e) {
    // abonnement créé par le navigateur mais refusé par le serveur : on le retire pour repartir proprement
    try { await pushSub?.unsubscribe(); } catch { /* rien */ }
    pushSub = null;
    if (!quiet) toast(`Impossible d’activer les notifications : ${e.message || 'erreur inconnue'}`);
  }
  renderNotifBox();
}

// les prochaines sorties de la liste (4 mois), envoyées au serveur quand elles changent.
// Texte de la notification : saison, épisode et plateforme en clair.
function notifLabel(e) {
  switch (e.kind) {
    case 'episode':  return `Saison ${e.season} · Épisode ${e.ep}`;
    case 'season':   return `Saison ${e.season} · Épisode 1`;
    case 'premiere': return 'Nouvelle série · Saison 1 · Épisode 1';
    case 'cinema':   return 'Au cinéma';
    case 'vod':      return 'En streaming';
    default:         return 'Sortie';
  }
}
async function pushEventsList() {
  const events = agendaEvents()
    .filter((e) => e.date && e.kind !== 'waiting' && (parseDay(e.date) - today0()) / 86400000 <= 120);
  return Promise.all(events.map(async (e) => {
    let where = '';
    if (e.kind !== 'cinema') {
      // plateforme d'abonnement en France (Canal+ plutôt que HBO), sinon la chaîne d'origine
      const p = await withTimeout(getProviders(e.type, e.item.id), 4000);
      where = [...new Set((p?.flatrate || []).filter((x) => !/channel/i.test(x.provider_name)).map((x) => shortPlat(x.provider_name)))].slice(0, 2).join(', ');
    }
    where ||= e.net || '';
    return { d: e.date.slice(0, 10), t: e.item.title, l: [notifLabel(e), where].filter(Boolean).join(' · '), p: e.item.poster || '' };
  }));
}
const pushEventsNow = async (force) => {
  if (!pushSub || !state.user) return;
  const events = await pushEventsList();
  const sig = JSON.stringify(events);
  if (!force && sig === store.get('pushSig2', '')) return;
  api('push-events', { events }).then(() => store.set('pushSig2', sig)).catch(() => {});
};
const syncPushEventsSoon = debounce(() => pushEventsNow(false), 3000);
function syncPushEvents(force = false) { if (force) setTimeout(() => pushEventsNow(true), 3000); else syncPushEventsSoon(); }

// Proposé juste après l'ajout d'un titre (le navigateur exige un geste, et une demande
// à froid est souvent refusée par réflexe) ; « Plus tard » : reproposé dans 7 jours
const canAskPush = () => pushSupported() && vapidPub && state.user && Notification.permission === 'default' && !pushSub;
function offerPush() {
  if (!canAskPush() || store.get('pushLater', 0) > Date.now() || !$('#installBar').hidden) return;
  setTimeout(() => { if (canAskPush() && $('#installBar').hidden) $('#pushBar').hidden = false; }, 1200);
}
function hidePushBar(later) {
  $('#pushBar').hidden = true;
  if (later) store.set('pushLater', Date.now() + 7 * 24 * 3600 * 1000);
}
$('#pushGo').addEventListener('click', () => { hidePushBar(false); enablePush(); });
$('#pushLaterBtn').addEventListener('click', () => hidePushBar(true));

function renderNotifBox() {
  const box = $('#notifBox');
  if (!box) return;
  let html = '';
  if (!pushSupported()) {
    if (isIOS && !isStandalone()) {
      html = `<p class="notif-hint">🔔 Pour être prévenu le jour des sorties sur iPhone, installe d’abord l’appli : <b>Partager</b> puis <b>« Sur l’écran d’accueil »</b>.</p>`;
    }
  } else if (Notification.permission === 'denied') {
    html = '<p class="notif-hint">🔕 Notifications bloquées pour ce site : autorise-les dans les réglages du navigateur pour être prévenu le jour des sorties.</p>';
  } else if (!pushSub && vapidPub) {
    html = '<button class="btn ghost notif-on" data-push-on>🔔 Me prévenir le jour des sorties</button>';
  }
  renderCronInfo();
  box.hidden = !html;
  setHTML(box, html);
}


// ---------- Cache hors ligne (images et réponses TMDB) ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {}));
  // Nouvelle version du site installée. La page vient déjà du réseau, donc elle est en général
  // déjà à jour : on ne recharge que si elle est vraiment en retard, et jamais en pleine action
  // (classement, fiche ouverte, sauvegarde) : dans ce cas, au prochain passage en arrière-plan.
  if (navigator.serviceWorker.controller) {
    let reloaded = false;
    const reloadSoon = () => {
      if (reloaded) return;
      const busy = () => pushTimer || pushing || !deck.el.hidden || el.sheet.classList.contains('open');
      if (!busy() && document.visibilityState === 'hidden') { reloaded = true; return location.reload(); }
      document.addEventListener('visibilitychange', function later() {
        if (document.visibilityState !== 'hidden' || busy()) return;
        document.removeEventListener('visibilitychange', later);
        reloaded = true;
        location.reload();
      });
    };
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      try {
        const v = (await (await fetch('sw.js', { cache: 'no-store' })).text()).match(/VERSION = 'v(\d+)'/)?.[1];
        if (v && +v <= APP_VERSION) return; // cette page tourne déjà sur la dernière version
      } catch { return; }
      reloadSoon();
    });
  }
}

// ---------- Amis : pseudo, liste d'amis et leurs films et séries aimés ----------
const HEART = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.8 1.2 5.4 3.1 1.6-1.9 3.3-3.1 5.4-3.1 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';
const PSEUDO_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;
const fr = {
  el: $('#friends'), body: $('#frBody'), title: $('#frTitle'),
  list: null,          // [{ pseudo, movie, tv }] (null = pas encore chargée)
  open: null,          // pseudo de l'ami affiché (null = liste des amis)
  type: 'movie',
  loading: false,
  data: new Map(),     // pseudo -> { movie: [...], tv: [...] }
  error: '',
};

// ----- Pseudo -----
const pseudoDlg = $('#pseudoDialog');
const pseudoInput = $('#pseudoInput');
const pseudoMsg = $('#pseudoMsg');
let pseudoSeq = 0;
function openPseudo(first = false) {
  el.userMenu.hidden = true;
  $('#pseudoTitle').textContent = state.user?.pseudo ? 'Modifier mon pseudo' : 'Choisis ton pseudo';
  $('#pseudoLater').textContent = first ? 'Plus tard' : 'Annuler';
  pseudoInput.value = state.user?.pseudo || '';
  pseudoNote('');
  pseudoDlg.showModal();
  if (matchMedia('(hover: hover)').matches) pseudoInput.focus();
}
function pseudoNote(text, kind = '') {
  pseudoMsg.textContent = text;
  pseudoMsg.className = 'pseudo-msg ' + kind;
}
const checkPseudo = debounce(async () => {
  const p = pseudoInput.value.trim();
  const seq = ++pseudoSeq;
  if (!p || p === state.user?.pseudo) return pseudoNote('');
  if (!PSEUDO_RE.test(p)) return pseudoNote('3 à 20 caractères : lettres, chiffres, « _ », « . » ou « - »', 'bad');
  try {
    const r = await api('pseudo-check&p=' + encodeURIComponent(p));
    if (seq === pseudoSeq) pseudoNote(r.ok ? '✓ Disponible' : '✗ Déjà pris', r.ok ? 'good' : 'bad');
  } catch { /* hors ligne : on vérifiera à l'envoi */ }
}, 300);
pseudoInput.addEventListener('input', () => { pseudoSeq++; pseudoNote(''); checkPseudo(); });
$('#pseudoLater').addEventListener('click', () => pseudoDlg.close());
$('#pseudoForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = pseudoInput.value.trim();
  if (p === state.user?.pseudo) return pseudoDlg.close();
  if (!PSEUDO_RE.test(p)) return pseudoNote('3 à 20 caractères : lettres, chiffres, « _ », « . » ou « - »', 'bad');
  const btn = $('#pseudoSave');
  btn.disabled = true;
  try {
    const r = await api('pseudo', { pseudo: p });
    state.user = { ...state.user, pseudo: r.pseudo };
    store.set('me', state.user);
    renderUser();
    pseudoDlg.close();
    toast(`Ton pseudo : ${r.pseudo}`);
    if (!fr.el.hidden) renderFriends();
  } catch (err) {
    pseudoNote(err.status === 409 ? '✗ Déjà pris' : err.message || 'Enregistrement impossible', 'bad');
  } finally { btn.disabled = false; }
});
$('#pseudoBtn').addEventListener('click', () => openPseudo());

// ----- Onglet « Amis » (barre du bas, avant Agenda) -----
function openFriends() {
  el.userMenu.hidden = true;
  closeSheet();
  if (state.view !== 'friends') goView('friends');
}
async function loadFriends() {
  if (fr.loading) return;
  fr.loading = true;
  try {
    const r = await api('friends');
    fr.list = r.friends || [];
    fr.requests = r.requests || [];
    fr.error = '';
    syncFriendBadge();
  } catch (e) { if (!fr.list) fr.error = e.status === 0 ? 'Hors ligne : impossible de charger tes amis.' : e.message; }
  fr.loading = false;
  if (state.view === 'friends') render();
}
// pastille sur l'onglet « Amis » : demandes d'ami en attente
function syncFriendBadge() {
  const n = fr.requests?.length || 0;
  const tab = document.querySelector('.tab[data-view="friends"]');
  if (!tab) return;
  tab.classList.toggle('has-req', n > 0);
  tab.setAttribute('aria-label', n ? `Amis : ${n} demande${n > 1 ? 's' : ''}` : 'Amis');
}
async function openFriend(pseudo) {
  const f = fr.list?.find((x) => x.pseudo === pseudo);
  if (f && f.mutual === false) return toast(`En attente : ${pseudo} doit t'ajouter aussi`);
  fr.open = pseudo;
  fr.type = f && !f.movie && f.tv ? 'tv' : 'movie';
  pushLayer('friend');
  renderFriends();
  window.scrollTo(0, 0);
  fr.el.scrollTop = 0;
  try {
    fr.data.set(pseudo, await api('friend&p=' + encodeURIComponent(pseudo)));
  } catch (e) { fr.error = e.message; }
  if (fr.open === pseudo) render();
}
// bouton « Retour » : comme le geste retour (ami → liste → fermé)
function friendsBack() {
  if (fr.open) { dropLayer('friend'); fr.open = null; fr.error = ''; renderFriends(); }
}

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
function renderFriends() {
  if (fr.list === null && !fr.error) loadFriends(); // première ouverture (ou retour après actualisation)
  $('#frListHead').hidden = !!fr.open;
  $('#frTop').hidden = !fr.open;
  if (fr.open) return renderFriend();
  const me = state.user?.pseudo;
  const rows = (fr.list || []).map((f) => `
    <div class="fr-row ${f.mutual === false ? 'pending' : ''}">
      <button class="fr-open" data-friend="${esc(f.pseudo)}">
        <span class="fr-av" aria-hidden="true">${esc(f.pseudo[0].toUpperCase())}</span>
        <span class="fr-txt"><b>${esc(f.pseudo)}</b><small>${f.mutual === false
          ? `En attente : ${esc(f.pseudo)} doit t'ajouter aussi`
          : f.movie || f.tv
          ? `${plural(f.movie, 'film aimé', 'films aimés')} · ${plural(f.tv, 'série aimée', 'séries aimées')}`
          : 'Pas encore de titre aimé'}</small></span>
        <span class="fr-go" aria-hidden="true">${f.mutual === false ? ICON.clock : '›'}</span>
      </button>
      <button class="fr-del" data-fr-del="${esc(f.pseudo)}" aria-label="Retirer ${esc(f.pseudo)} de mes amis" title="Retirer">${ICON.x}</button>
    </div>`).join('');
  setHTML(fr.body, `
    ${me ? '' : `<p class="muted fr-hint">Pour que tes amis puissent t'ajouter, choisis ton pseudo dans <b>Paramètres</b> (menu du profil).</p>`}
    <form class="fr-add" id="frAdd">
      <input id="frInput" type="text" placeholder="Pseudo de ton ami" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20" aria-label="Pseudo de ton ami">
      <button class="btn" type="submit">Ajouter</button>
    </form>
    ${fr.error ? `<p class="error">${esc(fr.error)}</p>` : ''}
    ${fr.requests?.length ? `<h3 class="fr-h">Demandes</h3><div class="fr-list fr-reqs">${fr.requests.map((p) => `
      <div class="fr-row req">
        <span class="fr-open">
          <span class="fr-av" aria-hidden="true">${esc(p[0].toUpperCase())}</span>
          <span class="fr-txt"><b>${esc(p)}</b><small>t'a ajouté : ajoute-le aussi pour voir vos j'aime</small></span>
        </span>
        <button class="btn fr-accept" data-fr-accept="${esc(p)}">Ajouter</button>
        <button class="fr-del" data-fr-ignore="${esc(p)}" aria-label="Ignorer la demande de ${esc(p)}" title="Ignorer">${ICON.x}</button>
      </div>`).join('')}</div>${fr.list?.length ? '<h3 class="fr-h">Mes amis</h3>' : ''}` : ''}
    ${fr.list === null && !fr.error ? '<p class="muted fr-empty">Chargement…</p>'
      : fr.list?.length ? `<div class="fr-list">${rows}</div>`
      : fr.list ? `<p class="muted fr-empty">Ajoute un ami avec son pseudo. Quand il t'aura ajouté aussi, vous verrez les films et séries que l'autre a aimés.</p>` : ''}`);
}
function renderFriend() {
  const p = fr.open;
  const d = fr.data.get(p);
  fr.title.textContent = p;
  if (!d) return setHTML(fr.body, fr.error ? `<p class="error">${esc(fr.error)}</p>` : '<p class="muted fr-empty">Chargement…</p>');
  const mineOf = (i) => state.lists[fr.type].find((x) => x.id === i.id);
  // aimés en commun d'abord, puis les mieux notés
  const common = (i) => (likeOf(mineOf(i) || {}) === 1 ? 1 : 0);
  const all = [...(d[fr.type] || [])].sort((a, b) => common(b) - common(a) || (b.vote || 0) - (a.vote || 0));
  const both = all.filter((i) => likeOf(mineOf(i) || {}) === 1).length;
  const items = all; // tous ses titres aimés (vus + « J'ai aimé »), sans filtre
  const tiles = items.map((item) => {
    state.index.set(k(item.id, fr.type), item);
    const mine = state.lists[fr.type].find((x) => x.id === item.id);
    return `
    <div class="tile">
      <button class="card" data-open="${item.id}" data-type="${fr.type}">
        ${poster(item)}
        ${item.vote ? `<span class="badge">${item.vote.toFixed(1)}</span>` : ''}
        ${likeOf(mine || {}) === 1 ? `<span class="fr-both" title="Vous l'avez aimé tous les deux" aria-label="Aimé en commun">${HEART}</span>` : ''}
        ${statusSwitch(item, fr.type)}
      </button>
      <div class="name">${esc(item.title)}</div>
    </div>`;
  }).join('');
  const seg = (t, label) => `<button type="button" class="${fr.type === t ? 'on' : ''}" data-fr-type="${t}">${label} <span>${(d[t] || []).length || ''}</span></button>`;
  setHTML(fr.body, `
    <div class="seg fr-seg" role="tablist">${seg('movie', 'Films')}${seg('tv', 'Séries')}</div>
    <p class="muted fr-sub">${all.length
      ? `${fr.type === 'movie' ? 'Films' : 'Séries'} vu${fr.type === 'movie' ? 's' : 'es'} et aimé${fr.type === 'movie' ? 's' : 'es'} par ${esc(p)}${both ? ` · <span class="fr-both-txt">${HEART}</span> ${both} aimé${both > 1 ? 's' : ''} aussi par toi` : ''}`
      : `${esc(p)} n'a pas encore aimé de ${fr.type === 'movie' ? 'film' : 'série'}.`}</p>
    <div class="grid">${tiles}</div>`);
}

fr.el.addEventListener('click', (e) => {
  if (e.target.closest('[data-fr-back]')) return friendsBack();
  const t = e.target.closest('[data-fr-type]');
  if (t) { fr.type = t.dataset.frType; return renderFriends(); }
  const o = e.target.closest('[data-friend]');
  if (o) return openFriend(o.dataset.friend);
  const acc = e.target.closest('[data-fr-accept]');
  if (acc) return addFriend(acc.dataset.frAccept);
  const ign = e.target.closest('[data-fr-ignore]');
  if (ign) {
    const p = ign.dataset.frIgnore;
    fr.requests = fr.requests.filter((x) => x !== p);
    syncFriendBadge();
    renderFriends();
    api('friend-ignore', { pseudo: p }).catch(() => toast('Hors ligne : réessaie plus tard'));
    return toast(`Demande de ${p} ignorée`);
  }
  const del = e.target.closest('[data-fr-del]');
  if (del) {
    const p = del.dataset.frDel;
    fr.list = fr.list.filter((f) => f.pseudo !== p);
    fr.data.delete(p);
    renderFriends();
    api('friend-del', { pseudo: p }).catch(() => toast('Hors ligne : réessaie plus tard'));
    toast(`${p} retiré de tes amis`);
  }
});
fr.el.addEventListener('submit', async (e) => {
  if (e.target.id !== 'frAdd') return;
  e.preventDefault();
  const input = $('#frInput');
  const p = input.value.trim();
  if (!p) return input.focus();
  if (p.toLowerCase() === state.user?.pseudo?.toLowerCase()) return toast("C'est ton propre pseudo");
  addFriend(p);
});
// ajout (formulaire ou « Ajouter » d'une demande) : visible des deux côtés seulement si c'est réciproque
async function addFriend(p) {
  try {
    const f = await api('friend-add', { pseudo: p });
    fr.list = [...(fr.list || []).filter((x) => x.pseudo !== f.pseudo), f];
    fr.requests = (fr.requests || []).filter((x) => x.toLowerCase() !== f.pseudo.toLowerCase());
    fr.error = '';
    syncFriendBadge();
    renderFriends();
    toast(f.mutual === false ? `Demande envoyée : ${f.pseudo} doit t'ajouter aussi` : `${f.pseudo} ajouté à tes amis`);
  } catch (err) {
    toast(err.status === 0 ? 'Hors ligne : réessaie plus tard' : err.message);
  }
}

// ---------- Ordinateur : infos au survol d'une affiche (résumé, genres, où regarder) ----------
// Seulement avec une souris : sur mobile, rien ne change (le toucher ouvre la fiche).
const hoverOK = matchMedia('(hover: hover) and (pointer: fine)');
const hov = { el: null, card: null, timer: 0, key: '' };

function hoverCard() {
  if (!hov.el) {
    hov.el = document.createElement('div');
    hov.el.className = 'hover-card';
    hov.el.setAttribute('role', 'tooltip');
    hov.el.hidden = true;
    document.body.append(hov.el);
  }
  return hov.el;
}
function cardTarget(card) {
  const id = +(card.dataset.open || card.dataset.pick);
  const type = card.dataset.type || (state.view === 'friends' ? fr.type : state.type);
  return id ? { id, type, item: state.index.get(k(id, type)) } : null;
}
function hoverWatchHTML(p) {
  if (p === undefined) return '<p class="hc-watch muted">Recherche des plateformes…</p>';
  const inc = p ? [...['flatrate', 'free', 'ads'].flatMap((g) => p[g] || [])] : [];
  const seen = new Set();
  const subs = inc.filter((s) => !seen.has(s.provider_id) && seen.add(s.provider_id))
    .sort((a, b) => a.display_priority - b.display_priority).slice(0, 8);
  const paid = p && !subs.length && (p.rent?.length || p.buy?.length);
  if (!subs.length) {
    return `<p class="hc-watch muted">${paid ? 'En location ou à l’achat seulement' : 'Sur aucune plateforme en France pour le moment'}</p>`;
  }
  return `<div class="hc-watch"><span class="hc-label">Où regarder</span><div class="hc-logos">${subs.map((s) => `
    <img src="${IMG}w92${s.logo_path}" width="30" height="30" alt="${esc(shortPlat(s.provider_name))}" title="${esc(shortPlat(s.provider_name))}"
      class="${isMinePlat(s.provider_name) ? 'mine' : ''}" loading="lazy" decoding="async">`).join('')}</div></div>`;
}
function fillHover(t, providers) {
  const { item, type } = t;
  const genres = (item.genres || []).map((g) => state.genreNames[g]).filter(Boolean).slice(0, 3);
  const mine = state.lists[type].find((i) => i.id === item.id);
  const st = mine?.status === 'seen' ? (likeOf(mine) === 1 ? 'Déjà vu · aimé' : likeOf(mine) === -1 ? 'Déjà vu · pas aimé' : 'Déjà vu')
    : mine?.status === 'todo' ? 'Dans ta liste « À voir »' : '';
  hoverCard().innerHTML = `
    <b class="hc-title">${esc(item.title)}</b>
    <div class="hc-meta">${[item.year, type === 'tv' ? 'Série' : 'Film', item.vote ? `<span class="hc-vote">★ ${item.vote.toFixed(1)}</span>` : ''].filter(Boolean).join(' · ')}</div>
    ${genres.length ? `<div class="hc-genres">${genres.map((g) => `<span>${esc(g)}</span>`).join('')}</div>` : ''}
    ${st ? `<div class="hc-mine">${st}</div>` : ''}
    ${item.overview ? `<p class="hc-over">${esc(item.overview)}</p>` : ''}
    ${hoverWatchHTML(providers)}`;
}
function placeHover() {
  const box = hoverCard();
  if (!hov.card?.isConnected) return hideHover();
  const r = hov.card.getBoundingClientRect();
  const w = box.offsetWidth, h = box.offsetHeight, gap = 12;
  // à droite de l'affiche s'il y a la place, sinon à gauche ; toujours dans la fenêtre
  let x = r.right + gap;
  if (x + w > innerWidth - 8) x = r.left - gap - w;
  if (x < 8) x = Math.min(innerWidth - w - 8, Math.max(8, r.left));
  const y = Math.min(Math.max(8, r.top), innerHeight - h - 8);
  box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}
function showHover(card) {
  const t = cardTarget(card);
  if (!t?.item) return;
  hov.card = card;
  hov.key = k(t.id, t.type);
  const box = hoverCard();
  fillHover(t, undefined);
  box.hidden = false;
  placeHover();
  box.classList.add('on');
  const key = hov.key;
  getProviders(t.type, t.id)
    .then((p) => { if (hov.key === key && !box.hidden) { fillHover(t, p); placeHover(); } })
    .catch(() => { if (hov.key === key && !box.hidden) { fillHover(t, null); placeHover(); } });
}
function hideHover() {
  clearTimeout(hov.timer);
  hov.card = null;
  hov.key = '';
  if (hov.el) { hov.el.hidden = true; hov.el.classList.remove('on'); }
}

document.addEventListener('mouseover', (e) => {
  if (!hoverOK.matches) return;
  const card = e.target.closest?.('.tile .card');
  if (!card || card === hov.card) return;
  hideHover();
  hov.timer = setTimeout(() => showHover(card), 350); // pas d'apparition en passant juste dessus
});
document.addEventListener('mouseout', (e) => {
  const card = e.target.closest?.('.tile .card');
  if (card && !card.contains(e.relatedTarget)) hideHover();
});
// un clic (fiche, interrupteur), un défilement ou une touche : la carte disparaît
for (const ev of ['mousedown', 'keydown', 'wheel']) document.addEventListener(ev, hideHover, { passive: true });
addEventListener('scroll', hideHover, { passive: true });
