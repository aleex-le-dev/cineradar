// ---------- Config ----------
const APP_VERSION = 108;                   // affichée dans le menu du compte
// TMDB passe par le relais du serveur (tmdb.php) : la clé n'est jamais envoyée au navigateur
const API = 'tmdb.php';
const IMG = 'https://image.tmdb.org/t/p/';
const LANG = 'fr-FR';
const YEAR_FROM_DEFAULT = 2000;           // curseur « Années » : début par défaut
const MIN_VOTES = 80;                      // ignore les notes peu fiables
const CACHE_TTL = 3 * 24 * 3600 * 1000;    // 3 jours
const RECO_PAGE = 24;                      // recos affichées d'un coup, la suite arrive en défilant
const LIST_PAGE = 24;                      // titres de Ma liste affichés d'un coup, idem
const LIST_MAX = 2000;                     // titres max par liste (même limite que MAX_ITEMS dans api.php)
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

// Recommandations des titres aimés (les seuls utilisés par « Pour toi »), onglet affiché d'abord.
// Les autres titres : chargées quand on les sélectionne dans Ma liste.
function fetchLiked() {
  for (const t of [state.type, otherType(state.type)]) for (const i of liked(state.lists[t])) fetchReco(t, i.id);
}

function saveReco() {
  if (!state.user) return; // déconnecté : la liste est vide, tout serait effacé
  // On ne garde sur l'appareil que les titres aimés
  const keep = new Set([
    ...liked(state.lists.movie).map((i) => k(i.id, 'movie')),
    ...liked(state.lists.tv).map((i) => k(i.id, 'tv')),
  ]);
  store.set('reco', Object.fromEntries(Object.entries(state.reco).filter(([key]) => keep.has(key))));
}
const saveRecoSoon = debounce(saveReco, 2000); // écriture localStorage groupée (bloque le fil principal)

// ---------- Liste ----------
function add(item, type = state.type, { silent = false } = {}) {
  if (!item || inList(item.id, type)) return false;
  if (state.lists[type].length >= LIST_MAX) { toast(`Liste pleine : ${LIST_MAX} titres au maximum`); return false; }
  // classé dès l'ajout (« À voir » ou « Déjà vu » choisi sur l'affiche) ; sans choix : « À voir »
  state.lists[type].push({ ...item, status: item.status || 'todo', u: stamp() });
  delete state.removed[type][item.id];
  state.gone[type].delete(item.id);
  saveLists();
  if (!silent) { toast(`« ${item.title} » ajouté`); offerPush(); }
  render();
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
    if (!add({ ...found, status: 'seen' }, type, { silent: true })) return;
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
  if (!add({ ...item, status }, type, { silent: true })) return;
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

