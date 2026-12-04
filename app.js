// ---------- Config ----------
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const LANG = 'fr-FR';
const MIN_VOTES = 80;                      // ignore les notes peu fiables
const CACHE_TTL = 3 * 24 * 3600 * 1000;    // 3 jours
const LABEL = {
  movie: { search: 'Ajouter un film à ma liste…', empty: 'Cherche un film que tu aimes pour commencer.' },
  tv:    { search: 'Ajouter une série à ma liste…', empty: 'Cherche une série que tu aimes pour commencer.' },
};

const ICON = {
  plus:  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
  x:     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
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

const state = {
  type: store.get('type', 'movie'),
  key: store.get('key', '') || (window.CINERADAR_CONFIG?.tmdbKey ?? ''),
  lists: store.get('lists', { movie: [], tv: [] }),
  reco: store.get('reco', {}),   // "movie:123" -> { t, items }
  pending: new Set(),
  results: [],
  index: new Map(),               // "movie:123" -> item (pour retrouver un item au clic)
};

// ---------- DOM ----------
const $ = (s) => document.querySelector(s);
const el = {
  q: $('#q'), clearQ: $('#clearQ'), results: $('#results'), home: $('#home'),
  myList: $('#myList'), listCount: $('#listCount'), reco: $('#reco'),
  sheet: $('#sheet'), sheetBody: $('#sheetBody'), toast: $('#toast'),
  keyDialog: $('#keyDialog'), keyForm: $('#keyForm'), keyInput: $('#keyInput'), keyError: $('#keyError'),
};

// ---------- Utils ----------
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const k = (id, type = state.type) => `${type}:${id}`;
const byRating = (a, b) => b.vote - a.vote || b.votes - a.votes;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const inList = (id, type = state.type) => state.lists[type].some((i) => i.id === id);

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
  };
}

let toastTimer;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 1800);
}

// ---------- API ----------
async function tmdb(path, params = {}, key = state.key) {
  const url = new URL(API + path);
  url.searchParams.set('language', LANG);
  for (const [p, v] of Object.entries(params)) url.searchParams.set(p, v);
  const headers = { accept: 'application/json' };
  // Jeton v4 (long JWT) => header Bearer ; clé v3 => paramètre d'URL
  if (key.length > 40) headers.Authorization = 'Bearer ' + key;
  else url.searchParams.set('api_key', key);
  const res = await fetch(url, { headers });
  if (res.status === 401) { askKey('Clé refusée par TMDB.'); throw new Error('401'); }
  if (!res.ok) throw new Error('TMDB ' + res.status);
  return res.json();
}

async function fetchReco(type, id) {
  const key = k(id, type);
  const cached = state.reco[key];
  if ((cached && Date.now() - cached.t < CACHE_TTL) || state.pending.has(key)) return;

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
    const items = raw.map(norm).filter((r) => r.poster && !seen.has(r.id) && seen.add(r.id));
    state.reco[key] = { t: Date.now(), items };
    saveReco();
  } catch (e) {
    if (e.message !== '401') toast('Impossible de charger les recommandations');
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

// ---------- Liste ----------
function add(item) {
  if (inList(item.id)) return;
  state.lists[state.type].push(item);
  store.set('lists', state.lists);
  toast(`« ${item.title} » ajouté`);
  render();
  fetchReco(state.type, item.id);
}

function remove(id) {
  const item = state.lists[state.type].find((i) => i.id === id);
  state.lists[state.type] = state.lists[state.type].filter((i) => i.id !== id);
  store.set('lists', state.lists);
  saveReco();
  if (item) toast(`« ${item.title} » retiré`);
  render();
}

function toggle(item) {
  inList(item.id) ? remove(item.id) : add(item);
}

function computeReco() {
  const list = state.lists[state.type];
  const mine = new Set(list.map((i) => i.id));
  const map = new Map();
  for (const it of list) {
    const c = state.reco[k(it.id)];
    if (!c) continue;
    for (const r of c.items) {
      if (mine.has(r.id)) continue;
      const e = map.get(r.id);
      if (e) e.hits++;
      else map.set(r.id, { ...r, hits: 1 });
    }
  }
  return [...map.values()].filter((r) => r.votes >= MIN_VOTES).sort(byRating);
}

// ---------- Rendu ----------
function poster(item, size = 'w342') {
  return item.poster
    ? `<img src="${IMG}${size}${item.poster}" alt="${esc(item.title)}" loading="lazy">`
    : `<div class="noimg">${esc(item.title)}</div>`;
}

function tile(item, mode) {
  state.index.set(k(item.id), item);
  const act = mode === 'list'
    ? `<span class="act" data-remove="${item.id}" aria-label="Retirer">${ICON.x}</span>`
    : `<span class="act" data-add="${item.id}" aria-label="Ajouter">${ICON.plus}</span>`;
  const hits = item.hits > 1 ? `<span class="hits" title="Recommandé par ${item.hits} titres de ta liste">×${item.hits}</span>` : '';
  return `
    <div class="tile">
      <button class="card" data-open="${item.id}">
        ${poster(item)}
        ${item.vote ? `<span class="badge">${item.vote.toFixed(1)}</span>` : ''}
        ${hits}
        ${act}
      </button>
      <div class="name">${esc(item.title)}</div>
    </div>`;
}

function render() {
  const { type } = state;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.type === type));
  el.q.placeholder = LABEL[type].search;

  // Ma liste
  const list = [...state.lists[type]].sort(byRating);
  el.listCount.textContent = list.length ? `${list.length} titre${list.length > 1 ? 's' : ''}` : '';
  el.myList.innerHTML = list.length
    ? list.map((i) => tile(i, 'list')).join('')
    : `<div class="empty">${LABEL[type].empty}</div>`;

  // Recommandations
  const reco = computeReco();
  const loading = [...state.pending].some((p) => p.startsWith(type + ':'));
  if (reco.length) {
    el.reco.innerHTML = reco.map((i) => tile(i, 'reco')).join('');
  } else if (loading) {
    el.reco.innerHTML = Array.from({ length: 9 }, () => '<div class="tile"><div class="card skel"></div></div>').join('');
  } else {
    el.reco.innerHTML = `<div class="empty">${list.length
      ? 'Pas encore de recommandations pour ces titres.'
      : 'Tes recommandations apparaîtront ici, triées par note.'}</div>`;
  }
}

function renderResults() {
  const items = state.results;
  if (!items.length) {
    el.results.innerHTML = '<div class="empty-search">Aucun résultat</div>';
    return;
  }
  el.results.innerHTML = items.map((i) => {
    state.index.set(k(i.id), i);
    const on = inList(i.id);
    return `
      <div class="res" data-open="${i.id}" role="button" tabindex="0">
        ${i.poster ? `<img class="thumb" src="${IMG}w92${i.poster}" alt="" loading="lazy">` : '<div class="thumb"></div>'}
        <div class="meta">
          <div class="t">${esc(i.title)}</div>
          <div class="s">${i.year || '—'}${i.vote ? ` · <b>★ ${i.vote.toFixed(1)}</b>` : ''}</div>
        </div>
        <button class="add ${on ? 'on' : ''}" data-add="${i.id}" aria-label="${on ? 'Dans ma liste' : 'Ajouter'}">${on ? ICON.check : ICON.plus}</button>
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
    const data = await tmdb(`/search/${state.type}`, { query, include_adult: false });
    if (seq !== searchSeq) return; // une recherche plus récente a été lancée
    state.results = data.results.map(norm).slice(0, 12);
    renderResults();
  } catch (e) {
    if (e.message !== '401') toast('Recherche impossible');
  }
}, 250);

function showSearch(on) {
  el.results.hidden = !on;
  el.home.hidden = on;
  el.clearQ.hidden = !el.q.value;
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

// ---------- Fiche détail ----------
function openSheet(item) {
  const on = inList(item.id);
  el.sheetBody.innerHTML = `
    <div class="hero">${item.backdrop ? `<img src="${IMG}w780${item.backdrop}" alt="">` : ''}</div>
    <div class="sheet-body">
      <h3>${esc(item.title)}</h3>
      <div class="meta">
        ${item.vote ? `<b>★ ${item.vote.toFixed(1)}</b>` : ''}
        ${item.votes ? `<span>${item.votes.toLocaleString('fr-FR')} votes</span>` : ''}
        ${item.year ? `<span>${item.year}</span>` : ''}
      </div>
      <p>${esc(item.overview) || '<span class="muted">Pas de résumé disponible.</span>'}</p>
      <button class="btn ${on ? 'ghost' : ''}" data-toggle="${item.id}">
        ${on ? ICON.check + ' Dans ma liste' : ICON.plus + ' Ajouter à ma liste'}
      </button>
    </div>`;
  el.sheet.classList.add('open');
  el.sheet.setAttribute('aria-hidden', 'false');
}

function closeSheet() {
  el.sheet.classList.remove('open');
  el.sheet.setAttribute('aria-hidden', 'true');
}

el.sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return closeSheet();
  const t = e.target.closest('[data-toggle]');
  if (t) {
    toggle(state.index.get(k(+t.dataset.toggle)));
    closeSheet();
    if (!el.results.hidden) closeSearch();
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

// ---------- Clics (délégation) ----------
document.querySelector('main').addEventListener('click', (e) => {
  const rm = e.target.closest('[data-remove]');
  if (rm) return remove(+rm.dataset.remove);

  const ad = e.target.closest('[data-add]');
  if (ad) {
    const item = state.index.get(k(+ad.dataset.add));
    if (!el.results.hidden) {
      add(item);
      closeSearch();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else add(item);
    return;
  }

  const op = e.target.closest('[data-open]');
  if (op) openSheet(state.index.get(k(+op.dataset.open)));
});

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  if (state.type === b.dataset.type) return window.scrollTo({ top: 0, behavior: 'smooth' });
  state.type = b.dataset.type;
  store.set('type', state.type);
  closeSearch();
  render();
  window.scrollTo({ top: 0 });
}));

// ---------- Clé API ----------
function askKey(error = '') {
  el.keyInput.value = state.key;
  el.keyError.textContent = error;
  el.keyError.hidden = !error;
  if (!el.keyDialog.open) el.keyDialog.showModal();
}

el.keyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = el.keyInput.value.trim();
  try {
    const url = new URL(API + '/authentication');
    const headers = {};
    if (key.length > 40) headers.Authorization = 'Bearer ' + key;
    else url.searchParams.set('api_key', key);
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error();
  } catch {
    el.keyError.textContent = 'Clé invalide, vérifie-la.';
    el.keyError.hidden = false;
    return;
  }
  state.key = key;
  store.set('key', key);
  el.keyDialog.close();
  toast('Clé enregistrée');
  boot();
});

$('#settingsBtn').addEventListener('click', () => askKey());

// ---------- Démarrage ----------
function boot() {
  render();
  if (!state.key) return askKey();
  // charge les recos manquantes : catégorie active d'abord
  const other = state.type === 'movie' ? 'tv' : 'movie';
  for (const t of [state.type, other]) for (const i of state.lists[t]) fetchReco(t, i.id);
}

boot();
