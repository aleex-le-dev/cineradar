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
