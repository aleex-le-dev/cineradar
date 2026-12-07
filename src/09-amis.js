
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
