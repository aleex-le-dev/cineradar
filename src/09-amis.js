
// ---------- Amis : pseudo, liste d'amis et leurs films et séries aimés ----------
const PSEUDO_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;
const fr = {
  el: $('#friends'), body: $('#frBody'), title: $('#frTitle'),
  list: null,          // [{ pseudo, movie, tv }] (null = pas encore chargée)
  open: null,          // pseudo de l'ami affiché (null = liste des amis)
  type: 'movie',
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

// ----- Page « Mes amis » -----
$('#friendsBtn').addEventListener('click', openFriends);
function openFriends() {
  el.userMenu.hidden = true;
  closeSheet();
  fr.open = null;
  fr.error = '';
  fr.el.hidden = false;
  document.body.classList.add('friends-open');
  pushLayer('friends');
  renderFriends();
  loadFriends();
}
function hideFriends() {
  fr.el.hidden = true;
  fr.open = null;
  document.body.classList.remove('friends-open');
}
async function loadFriends() {
  try {
    const r = await api('friends');
    fr.list = r.friends || [];
    fr.error = '';
  } catch (e) { if (!fr.list) fr.error = e.status === 0 ? 'Hors ligne : impossible de charger tes amis.' : e.message; }
  renderFriends();
}
async function openFriend(pseudo) {
  fr.open = pseudo;
  const f = fr.list?.find((x) => x.pseudo === pseudo);
  fr.type = f && !f.movie && f.tv ? 'tv' : 'movie';
  pushLayer('friend');
  renderFriends();
  window.scrollTo(0, 0);
  fr.el.scrollTop = 0;
  try {
    fr.data.set(pseudo, await api('friend&p=' + encodeURIComponent(pseudo)));
  } catch (e) { fr.error = e.message; }
  if (fr.open === pseudo) renderFriends();
}
// bouton « Retour » : comme le geste retour (ami → liste → fermé)
function friendsBack() {
  if (fr.open) { dropLayer('friend'); fr.open = null; fr.error = ''; renderFriends(); }
  else { dropLayer('friends'); hideFriends(); }
}

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
function renderFriends() {
  if (fr.el.hidden) return;
  if (fr.open) return renderFriend();
  fr.title.textContent = 'Mes amis';
  const me = state.user?.pseudo;
  const rows = (fr.list || []).map((f) => `
    <div class="fr-row">
      <button class="fr-open" data-friend="${esc(f.pseudo)}">
        <span class="fr-av" aria-hidden="true">${esc(f.pseudo[0].toUpperCase())}</span>
        <span class="fr-txt"><b>${esc(f.pseudo)}</b><small>${f.movie || f.tv
          ? `${plural(f.movie, 'film aimé', 'films aimés')} · ${plural(f.tv, 'série aimée', 'séries aimées')}`
          : 'Pas encore de titre aimé'}</small></span>
        <span class="fr-go" aria-hidden="true">›</span>
      </button>
      <button class="fr-del" data-fr-del="${esc(f.pseudo)}" aria-label="Retirer ${esc(f.pseudo)} de mes amis" title="Retirer">${ICON.x}</button>
    </div>`).join('');
  setHTML(fr.body, `
    <div class="fr-me">
      ${me ? `<span>Ton pseudo : <b>${esc(me)}</b></span><button class="text-btn" data-fr-pseudo>Modifier</button>`
        : `<span>Choisis un pseudo pour que tes amis puissent t'ajouter.</span><button class="btn" data-fr-pseudo>Choisir mon pseudo</button>`}
    </div>
    <form class="fr-add" id="frAdd">
      <input id="frInput" type="text" placeholder="Pseudo de ton ami" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="20" aria-label="Pseudo de ton ami">
      <button class="btn" type="submit">Ajouter</button>
    </form>
    ${fr.error ? `<p class="error">${esc(fr.error)}</p>` : ''}
    ${fr.list === null && !fr.error ? '<p class="muted fr-empty">Chargement…</p>'
      : fr.list?.length ? `<div class="fr-list">${rows}</div>`
      : fr.list ? `<p class="muted fr-empty">Ajoute un ami avec son pseudo pour voir les films et séries qu'il a aimés.</p>` : ''}`);
}
function renderFriend() {
  const p = fr.open;
  const d = fr.data.get(p);
  fr.title.textContent = p;
  if (!d) return setHTML(fr.body, fr.error ? `<p class="error">${esc(fr.error)}</p>` : '<p class="muted fr-empty">Chargement…</p>');
  const items = [...(d[fr.type] || [])].sort((a, b) => (b.vote || 0) - (a.vote || 0));
  const both = items.filter((i) => likeOf(state.lists[fr.type].find((x) => x.id === i.id) || {}) === 1).length;
  const tiles = items.map((item) => {
    state.index.set(k(item.id, fr.type), item);
    const mine = state.lists[fr.type].find((x) => x.id === item.id);
    return `
    <div class="tile">
      <button class="card" data-open="${item.id}" data-type="${fr.type}">
        ${poster(item)}
        ${item.vote ? `<span class="badge">${item.vote.toFixed(1)}</span>` : ''}
        ${likeOf(mine || {}) === 1 ? '<span class="fr-both" title="Toi aussi tu as aimé">♥</span>' : ''}
        ${statusSwitch(item, fr.type)}
      </button>
      <div class="name">${esc(item.title)}</div>
    </div>`;
  }).join('');
  const seg = (t, label) => `<button type="button" class="${fr.type === t ? 'on' : ''}" data-fr-type="${t}">${label} <span>${(d[t] || []).length || ''}</span></button>`;
  setHTML(fr.body, `
    <div class="seg fr-seg" role="tablist">${seg('movie', 'Films')}${seg('tv', 'Séries')}</div>
    <p class="muted fr-sub">${items.length
      ? `${fr.type === 'movie' ? 'Films' : 'Séries'} que ${esc(p)} a aimé${fr.type === 'movie' ? 's' : 'es'}${both ? ` · ${both} en commun avec toi` : ''}`
      : `${esc(p)} n'a pas encore aimé de ${fr.type === 'movie' ? 'film' : 'série'}.`}</p>
    <div class="grid">${tiles}</div>`);
}

fr.el.addEventListener('click', (e) => {
  if (e.target.closest('[data-fr-back]')) return friendsBack();
  if (e.target.closest('[data-fr-pseudo]')) return openPseudo();
  const t = e.target.closest('[data-fr-type]');
  if (t) { fr.type = t.dataset.frType; return renderFriends(); }
  const o = e.target.closest('[data-friend]');
  if (o) return openFriend(o.dataset.friend);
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
  try {
    const f = await api('friend-add', { pseudo: p });
    fr.list = [...(fr.list || []).filter((x) => x.pseudo !== f.pseudo), f];
    fr.error = '';
    renderFriends();
    toast(`${f.pseudo} ajouté à tes amis`);
  } catch (err) {
    toast(err.status === 0 ? 'Hors ligne : réessaie plus tard' : err.message);
  }
});
