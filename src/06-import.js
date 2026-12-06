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
  startApp();
});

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

