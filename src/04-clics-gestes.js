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

  const chip = e.target.closest('[data-genre]');
  if (chip) {
    const v = chip.dataset.genre;
    state.genre[state.type] = v === TRUE_STORY ? v : v ? +v : null;
    state.recoLimit = RECO_PAGE;
    return render();
  }

  const sortBtn = e.target.closest('[data-sort]');
  if (sortBtn) {
    state.filters.sort = sortBtn.dataset.sort;
    store.set('filters', state.filters);
    state.recoLimit = RECO_PAGE;
    return render();
  }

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

