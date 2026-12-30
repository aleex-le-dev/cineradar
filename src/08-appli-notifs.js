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

// Coupe les notifications de cet appareil (déconnexion, changement de compte)
async function dropPush() {
  if (!pushSupported()) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await api('push-unsub', { endpoint: sub.endpoint }).catch(() => {}); // hors ligne : l'adresse coupée ci-dessous suffit
    await sub.unsubscribe();
  } catch { /* pas d'abonnement */ } finally { pushSub = null; }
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
