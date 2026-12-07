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

