// ---------- Fiche détail ----------
function openSheet(item, type = state.type) {
  if (!item) return;
  const on = inList(item.id, type);
  el.sheet.dataset.id = item.id;
  el.sheet.dataset.type = type;
  el.sheetBody.innerHTML = `
    <div class="hero">${item.backdrop ? `<img src="${IMG}w780${item.backdrop}" srcset="${IMG}w300${item.backdrop} 300w, ${IMG}w780${item.backdrop} 780w, ${IMG}w1280${item.backdrop} 1280w" sizes="(min-width: 600px) 560px, 100vw" width="780" height="439" alt="" decoding="async" fetchpriority="high">` : ''}</div>
    <div class="sheet-body">
      <h3>${esc(item.title)}</h3>
      <div class="meta">
        ${item.vote ? `<b>★ ${item.vote.toFixed(1)}</b>` : ''}
        ${item.votes ? `<span>${item.votes.toLocaleString('fr-FR')} votes</span>` : ''}
        ${item.year ? `<span>${item.year}</span>` : ''}
      </div>
      <p id="sheetOverview">${item.overview ? esc(item.overview) : '<span class="muted">Chargement du résumé…</span>'}</p>
      <div id="sheetTrailer" class="trailer"><h4>Bande-annonce</h4><div class="yt skel" aria-hidden="true"></div></div>
      <div id="sheetInfo" class="info"><div class="info-skel" aria-hidden="true">${'<span class="skel"></span>'.repeat(6)}</div></div>
      <div id="sheetWatch" class="watch"><span class="muted">Recherche des plateformes…</span></div>
      <div id="sheetCast" class="cast"></div>
      <div id="sheetMine" class="mine-box">${mineHTML(item.id, type)}</div>
      <div id="sheetActions" class="sheet-actions">${sheetActions(item, type)}</div>
    </div>`;
  el.sheet.classList.add('open');
  pushLayer('sheet'); // geste « retour » : ferme la fiche
  el.sheet.setAttribute('aria-hidden', 'false');
  const vf = { d: null, trailer: null };

  // Détails : résumé, langues, durée, réalisateur, acteurs (un seul appel TMDB)
  getDetails(type, item.id)
    .then((d) => {
      if (!item.overview) item.overview = d.overview || '';
      if (el.sheet.dataset.id !== String(item.id)) return;
      $('#sheetOverview').innerHTML = item.overview ? esc(item.overview) : '<span class="muted">Pas de résumé disponible.</span>';
      $('#sheetInfo').innerHTML = infoHTML(d, type);
      let best = pickTrailer(d.videos?.results);
      $('#sheetTrailer').innerHTML = trailerHTML(best);
      vf.d = d; vf.trailer = best; showVF();
      // pas de VF trouvée pour la série : on regarde dans ses dernières saisons
      if (type === 'tv' && (!best || trailerLang(best) !== 'VF')) {
        seasonTrailers(d).then((more) => {
          const better = pickTrailer([...(best ? [best] : []), ...more]);
          if (better && better !== best && el.sheet.dataset.id === String(item.id) && !$('#sheetTrailer .yt-frame')) {
            best = better;
            $('#sheetTrailer').innerHTML = trailerHTML(better);
            vf.trailer = better; showVF();
          }
        });
      }
      $('#sheetCast').innerHTML = castHTML(d);
      setHTML($('#sheetMine'), mineHTML(item.id, type));
    })
    .catch(() => {
      if (el.sheet.dataset.id !== String(item.id)) return;
      $('#sheetTrailer').innerHTML = ''; // détails introuvables : on retire les emplacements réservés
      $('#sheetInfo').innerHTML = '';
      if (item.overview) return;
      $('#sheetOverview').innerHTML = '<span class="muted">Pas de résumé disponible.</span>';
    });

  getProviders(type, item.id)
    .then((p) => renderProviders(p))
    .catch(() => renderProviders(null))

  function renderProviders(p) {
    if (el.sheet.dataset.id !== String(item.id)) return;
    $('#sheetWatch').innerHTML = providersHTML(p);
  }

  // TMDB ne liste pas les doublages : la VF n'est affichée que si elle est certaine
  function showVF() {
    if (el.sheet.dataset.id !== String(item.id) || !vf.d) return;
    const row = $('#langInfoRow');
    if (!row || vf.d.original_language === 'fr' || !hasVF(vf.d, vf.trailer)) return;
    row.querySelector('dt').textContent = 'Langues';
    row.querySelector('dd').textContent = `${langName(vf.d.original_language)} (VO) · Français (VF)`;
  }
}

// ---------- Infos détaillées : langue, durée, réalisation, acteurs ----------
const detailsCache = new Map();
const detailsData = new Map(); // fiches déjà arrivées (lecture immédiate)
function getDetails(type, id) {
  const key = k(id, type);
  if (!detailsCache.has(key)) {
    detailsCache.set(key, tmdb(`/${type}/${id}`, {
      append_to_response: type === 'tv' ? 'credits,aggregate_credits,videos' : 'credits,videos,release_dates',
      include_video_language: 'fr,en,null', // bandes-annonces en VF, sinon VOSTFR, sinon VO
    }, { priority: true })
      .then((d) => { detailsData.set(key, d); return d; })
      .catch((e) => { detailsCache.delete(key); throw e; }));
  }
  return detailsCache.get(key);
}

const langNames = new Intl.DisplayNames(['fr'], { type: 'language' });
function langName(code) {
  if (!code || code === 'xx') return '';
  if (code === 'cn') return 'Cantonais'; // code propre à TMDB
  try {
    const n = langNames.of(code);
    return n && n !== code ? n[0].toUpperCase() + n.slice(1) : code.toUpperCase();
  } catch { return code.toUpperCase(); }
}

function duration(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function infoHTML(d, type) {
  const rows = [];
  if (d.genres?.length) rows.push(['Genre', d.genres.map((g) => g.name).join(', ')]);
  const original = langName(d.original_language);
  // « Langues » : la VF est ajoutée seulement si elle est certaine (bande-annonce VF ou sortie en salles en France)
  if (original) rows.push(['Langue originale', original, 'langInfo']);
  const spoken = [...new Set((d.spoken_languages || []).map((l) => langName(l.iso_639_1)).filter(Boolean))];
  if (spoken.length > 1 || (spoken.length === 1 && spoken[0] !== original)) rows.push(['Langues parlées', spoken.join(', ')]);
  if (type === 'movie') {
    if (d.runtime) rows.push(['Durée', duration(d.runtime)]);
    const dir = (d.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name);
    if (dir.length) rows.push([dir.length > 1 ? 'Réalisation' : 'Réalisateur', dir.join(', ')]);
  } else {
    const s = d.number_of_seasons, e = d.number_of_episodes;
    if (s) rows.push(['Saisons', `${s} saison${s > 1 ? 's' : ''}${e ? ` · ${e} épisodes` : ''}`]);
    if (d.episode_run_time?.[0]) rows.push(['Épisode', duration(d.episode_run_time[0])]);
    if (d.created_by?.length) rows.push(['Créée par', d.created_by.map((c) => c.name).join(', ')]);
    if (d.status) rows.push(['Statut', { 'Returning Series': 'En cours', Ended: 'Terminée', Canceled: 'Annulée', 'In Production': 'En production' }[d.status] || d.status]);
  }
  const country = d.origin_country?.[0] || d.production_countries?.[0]?.iso_3166_1;
  if (country) {
    try { rows.push(['Pays', new Intl.DisplayNames(['fr'], { type: 'region' }).of(country)]); } catch { /* code inconnu */ }
  }
  return rows.map(([a, b, id]) => `<div${id ? ` id="${id}Row"` : ''}><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('');
}

// VF certaine : bande-annonce doublée en français, ou sortie en salles en France
function hasVF(d, trailer) {
  if (trailer && trailerLang(trailer) === 'VF') return true;
  const fr = d.release_dates?.results?.find((r) => r.iso_3166_1 === 'FR')?.release_dates || [];
  return fr.some((r) => r.type === 2 || r.type === 3);
}

// Bande-annonce YouTube : la meilleure vidéo (bande-annonce officielle en français d'abord)
// Langue d'une bande-annonce : VF (voix françaises) > VOSTFR (sous-titres) > VO
const isVOST = (v) => /vost|sous[- ]?titr|subtitle/i.test(v.name || '');
function trailerLang(v) {
  if (v.iso_639_1 === 'fr') return isVOST(v) ? 'VOSTFR' : 'VF';
  if (/\bVF\b|version fran/i.test(v.name || '')) return 'VF';
  if (/vostfr/i.test(v.name || '')) return 'VOSTFR';
  return 'VO';
}

// Meilleure bande-annonce : la langue passe avant tout (un teaser en VF plutôt qu'une bande-annonce en anglais)
function pickTrailer(videos) {
  const vids = (videos || []).filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key)
    && (v.type === 'Trailer' || v.type === 'Teaser'));
  const score = (v) => ({ VF: 300, VOSTFR: 200, VO: 0 }[trailerLang(v)])
    + (v.iso_639_1 === 'en' ? 10 : 0)
    + (v.type === 'Trailer' ? 40 : 20)
    + (v.official ? 5 : 0)
    + (Date.parse(v.published_at) || 0) / 1e13; // à égalité : la plus récente
  return vids.sort((a, b) => score(b) - score(a))[0] || null;
}

// Façade légère : l'image + ▶, le lecteur YouTube (lourd) ne se charge qu'au clic
function trailerHTML(v) {
  if (!v) return '';
  const lang = trailerLang(v);
  return `<h4>Bande-annonce <span class="muted">${lang}</span></h4>
    <button class="yt" data-yt="${v.key}" aria-label="Lire la bande-annonce">
      <img src="https://i.ytimg.com/vi/${v.key}/hqdefault.jpg" width="480" height="360" alt="" loading="lazy" decoding="async">
      <span class="yt-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>
    </button>`;
}

// Séries : la bande-annonce VF est souvent rangée dans une saison plutôt que sur la série
async function seasonTrailers(d) {
  const seasons = (d.seasons || []).filter((s) => s.season_number > 0).slice(-2).reverse();
  const lists = await Promise.all(seasons.map((s) =>
    tmdb(`/tv/${d.id}/season/${s.season_number}/videos`, { include_video_language: 'fr,null' }, { priority: true })
      .then((r) => r.results || []).catch(() => [])));
  return lists.flat();
}

function castHTML(d) {
  // Séries : distribution de toutes les saisons (credits ne donne que la dernière)
  const cast = (d.aggregate_credits?.cast?.length ? d.aggregate_credits.cast : d.credits?.cast || [])
    .slice(0, 15)
    .map((c) => ({ ...c, character: c.character || c.roles?.[0]?.character || '' }));
  if (!cast.length) return '';
  return `<h4>Acteurs</h4>
    <div class="cast-rail">
      ${cast.map((c) => `
        <div class="actor">
          ${c.profile_path
            ? `<img src="${IMG}w185${c.profile_path}" width="64" height="64" alt="" loading="lazy" decoding="async">`
            : `<div class="ph">${esc((c.name || '?')[0])}</div>`}
          <b>${esc(c.name)}</b>
          ${c.character ? `<span>${esc(c.character)}</span>` : ''}
        </div>`).join('')}
    </div>`;
}

// ---------- Où regarder (TMDB / JustWatch, France) ----------
const WATCH_REGION = 'FR';
const WATCH_GROUPS = [
  ['flatrate', 'Abonnement'],
  ['free', 'Gratuit'],
  ['ads', 'Gratuit avec pub'],
  ['rent', 'Location'],
  ['buy', 'Achat'],
];
const providersCache = new Map();

function getProviders(type, id) {
  const key = k(id, type);
  if (!providersCache.has(key)) {
    providersCache.set(key, tmdb(`/${type}/${id}/watch/providers`, {}, { priority: true })
      .then((d) => d.results?.[WATCH_REGION] || null)
      .catch((e) => { providersCache.delete(key); throw e; }));
  }
  return providersCache.get(key);
}

function providersHTML(p) {
  const groups = p ? WATCH_GROUPS.filter(([g]) => p[g]?.length) : [];
  if (!groups.length) {
    return '<h4>Où regarder</h4><p class="muted">Disponible sur aucune plateforme en France pour le moment.</p>';
  }
  return '<h4>Où regarder</h4>'
    + groups.map(([g, label]) => `
      <div class="watch-group">
        <span class="watch-label">${label}</span>
        <div class="watch-logos">
          ${[...p[g]].sort((a, b) => a.display_priority - b.display_priority).map((s) => `
            <a href="${esc(p.link)}" target="_blank" rel="noopener" class="${g !== 'rent' && g !== 'buy' && isMinePlat(s.provider_name) ? 'mine' : ''}" title="${esc(s.provider_name)}">
              <img src="${IMG}w92${s.logo_path}" width="42" height="42" alt="${esc(s.provider_name)}" loading="lazy" decoding="async">
            </a>`).join('')}
        </div>
      </div>`).join('')
    + '<p class="watch-credit">Données JustWatch via TMDB</p>';
}

// ---------- Ma note et où j'en suis (titres de ma liste) ----------
const listItem = (id, type) => state.lists[type].find((i) => i.id === id) || null;
function touch(item) { item.u = stamp(); saveLists(); render(); }
function mineHTML(id, type) {
  const it = listItem(id, type);
  if (!it) return '';
  let html = '';
  if (it.status === 'seen') {
    // même interrupteur que « À voir | Déjà vu »
    const lk = likeOf(it);
    const b = (v, label) => `<button class="st ${lk === v ? 'on' : ''}" data-like="${v}" aria-pressed="${lk === v}">${label}</button>`;
    html += `<div class="mine-row"><span class="mine-label">Mon avis</span><div class="status-toggle big like" role="group" aria-label="Mon avis">${b(1, `${ICON.up}J’ai aimé`)}${b(-1, `${ICON.down}Pas aimé`)}</div></div>`;
  }
  if (type === 'tv') {
    // saisons et nombre d'épisodes : fiche TMDB déjà en cache (sinon, on affiche quand elle arrive)
    const d = detailsData.get(k(id, type));
    const seasons = (d?.seasons || []).filter((x) => x.season_number > 0 && x.episode_count > 0);
    const [s, e] = it.prog || [0, 0];
    const cur = seasons.find((x) => x.season_number === s);
    const opt = (v, label, on) => `<option value="${v}" ${on ? 'selected' : ''}>${label}</option>`;
    html += `<div class="mine-row"><span class="mine-label">Vu jusqu'à</span>`
      + (seasons.length
        ? `<select id="progS" aria-label="Saison">${opt(0, 'Pas commencé', !s)}${seasons.map((x) => opt(x.season_number, `Saison ${x.season_number}`, x.season_number === s)).join('')}</select>`
          + (s ? `<select id="progE" aria-label="Épisode">${Array.from({ length: Math.max(cur?.episode_count || 0, e) }, (_, i) => opt(i + 1, `Épisode ${i + 1}`, i + 1 === e)).join('')}</select>` : '')
          + `<button class="btn ghost prog-next" data-prog-next>+1 épisode</button>`
        : `<span class="muted">${s ? `S${s} · É${e}` : '…'}</span>`)
      + '</div>';
  }
  return html;
}
// épisode suivant : passe à la saison suivante après le dernier épisode
function progNext(it, d) {
  const seasons = (d?.seasons || []).filter((x) => x.season_number > 0 && x.episode_count > 0);
  let [s, e] = it.prog || [0, 0];
  if (!s) return [seasons[0]?.season_number || 1, 1];
  const cur = seasons.find((x) => x.season_number === s);
  if (cur && e >= cur.episode_count) {
    const next = seasons.find((x) => x.season_number > s);
    if (next) return [next.season_number, 1];
  }
  return [s, e + 1];
}

// Bas de la fiche : « À voir » / « Déjà vu » (ajout direct, déjà classé) et « Retirer » si le titre est dans la liste
function sheetActions(item, type) {
  const cur = state.lists[type].find((i) => i.id === item.id);
  const st = cur?.status;
  // même interrupteur que sur les affiches, en grand
  const b = (status, label) => `<button class="st ${st === status ? 'on' : ''}" data-sheet-status="${status}" data-id="${item.id}" data-type="${type}" aria-pressed="${st === status}">${label}</button>`;
  return `<div class="status-toggle big" role="group" aria-label="À voir ou déjà vu ?">${b('todo', 'À voir')}${b('seen', 'Déjà vu')}</div>`
    + (cur ? `<button class="text-btn sa-remove" data-toggle="${item.id}" data-type="${type}">Retirer de ma liste</button>` : '');
}

function closeSheet() {
  if (el.sheet.classList.contains('open')) dropLayer('sheet');
  el.sheet.classList.remove('open');
  el.sheet.setAttribute('aria-hidden', 'true');
  delete el.sheet.dataset.id;
  delete el.sheet.dataset.type;
  el.sheetBody.querySelectorAll('iframe').forEach((f) => f.remove()); // coupe la bande-annonce
}

el.sheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) return closeSheet();

  // Bande-annonce : on remplace l'image par le lecteur YouTube (sans cookies publicitaires)
  const yt = e.target.closest('[data-yt]');
  if (yt) {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${yt.dataset.yt}?autoplay=1&rel=0&playsinline=1&hl=fr&cc_lang_pref=fr`;
    frame.title = 'Bande-annonce';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.className = 'yt-frame';
    yt.replaceWith(frame);
    return;
  }

  // « À voir » / « Déjà vu » : ajoute le titre déjà classé, ou change son classement
  const sb = e.target.closest('[data-sheet-status]');
  if (sb) {
    const type = sb.dataset.type;
    const id = +sb.dataset.id;
    const status = sb.dataset.sheetStatus;
    const item = state.lists[type].find((i) => i.id === id) || state.index.get(k(id, type));
    if (!item) return;
    if (inList(id, type)) setStatus(id, status, type);
    else {
      if (!add({ ...item, status }, type, { silent: true })) return;
      toast(`« ${item.title} » ajouté : ${status === 'seen' ? 'déjà vu' : 'à voir'}`);
    }
    setHTML($('#sheetActions'), sheetActions(item, type));
    setHTML($('#sheetMine'), mineHTML(id, type));
    offerPush();
    return;
  }

  const lb = e.target.closest('[data-like]');
  if (lb) {
    const it = listItem(+el.sheet.dataset.id, el.sheet.dataset.type);
    if (!it) return;
    it.like = +lb.dataset.like;
    it.rate = 0; // l'avis remplace l'ancienne note en étoiles
    touch(it);
    setHTML($('#sheetMine'), mineHTML(it.id, el.sheet.dataset.type));
    return;
  }
  if (e.target.closest('[data-prog-next]')) {
    const type = el.sheet.dataset.type;
    const it = listItem(+el.sheet.dataset.id, type);
    if (!it) return;
    it.prog = progNext(it, detailsData.get(k(it.id, type)));
    touch(it);
    setHTML($('#sheetMine'), mineHTML(it.id, type));
    toast(`Vu jusqu'à S${it.prog[0]} · É${it.prog[1]}`);
    return;
  }

  const t = e.target.closest('[data-toggle]');
  if (t) {
    const type = t.dataset.type || state.type;
    remove(+t.dataset.toggle, type);
    closeSheet();
  }
});
el.sheet.addEventListener('change', (e) => {
  if (!['progS', 'progE'].includes(e.target.id)) return;
  const type = el.sheet.dataset.type;
  const it = listItem(+el.sheet.dataset.id, type);
  if (!it) return;
  const s = +$('#progS').value;
  it.prog = !s ? null : [s, e.target.id === 'progS' ? 1 : +$('#progE').value];
  touch(it);
  setHTML($('#sheetMine'), mineHTML(it.id, type));
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

