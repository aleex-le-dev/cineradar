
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
