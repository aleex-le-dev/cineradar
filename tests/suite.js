// Scénarios testés dans la vraie page (voir run.cjs)
(() => {
  const R = [];
  const check = (name, cond, info = '') => R.push(`${cond ? 'ok ' : 'ÉCHEC '}${name}${!cond && info ? ` (${info})` : ''}`);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $1 = (s) => document.querySelector(s);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const tv = (id) => state.lists.tv.find((i) => i.id === id);

  async function run() {
    // --- démarrage
    check('connecté et liste chargée', state.user?.name === 'Test' && state.lists.tv.length === 2, JSON.stringify(state.user));
    check('mes plateformes reprises du compte', state.plats.has('canal'));

    // --- classement et synchro
    setStatus(76479, 'seen', 'tv');
    await wait(2500);
    check('classement envoyé au serveur', SRV.lists.tv.find((i) => i.id === 76479)?.status === 'seen');
    check('seuls les titres modifiés sont envoyés', SRV.bodies.at(-1)?.lists.tv.length === 1, SRV.bodies.at(-1)?.lists.tv.length);
    setStatus(76479, 'todo', 'tv');

    // --- interrupteur sur une recommandation : ajout direct, sans « À classer »
    const reco = { id: 1396, title: 'Breaking Bad', year: '2008', poster: null, vote: 8.9, votes: 1, genres: [18] };
    state.index.set(k(reco.id, 'tv'), reco);
    $1('main').insertAdjacentHTML('beforeend', `<div id="tReco">${statusSwitch(reco, 'tv')}</div>`);
    $1('#tReco [data-status="seen"]').click();
    check('recommandation ajoutée en « Déjà vu »', tv(1396)?.status === 'seen', JSON.stringify(tv(1396)));
    $1('#tReco').remove();
    add({ id: 1668, title: 'Friends', poster: null, genres: [35] }, 'tv', { silent: true });
    check('ajout sans choix : « À voir », jamais « À classer »', tv(1668)?.status === 'todo');
    remove(1396, 'tv'); remove(1668, 'tv'); state.undo = null;

    // --- recherche : interrupteur dans la ligne, la recherche reste ouverte
    state.results = [{ ...reco, type: 'tv' }];
    el.results.hidden = false;
    renderResults();
    $1('#results [data-status="todo"]').click();
    check('recherche : ajout « À voir »', tv(1396)?.status === 'todo' && $1('#results .st.on')?.textContent === 'À voir');
    el.results.hidden = true;
    remove(1396, 'tv'); state.undo = null;

    // --- fiche : interrupteur
    openSheet(tv(76479), 'tv');
    $1('#sheetActions [data-sheet-status="seen"]').click();
    check('interrupteur de la fiche', tv(76479).status === 'seen' && $1('#sheetActions .st.on')?.textContent === 'Déjà vu');
    $1('#sheetActions [data-sheet-status="todo"]').click();
    closeSheet();

    // --- retirer puis annuler
    remove(27205, 'movie');
    check('titre retiré', !state.lists.movie.length);
    undoLast();
    check('annuler le remet', state.lists.movie.length === 1);

    // --- agenda : date de dispo en France
    const today = new Date(); const y = new Date(today); y.setDate(y.getDate() - 1);
    const ep = { air_date: iso(y), season_number: 2, episode_number: 3 };
    const hbo = tvEvent({ networks: [{ name: 'HBO', origin_country: 'US' }], last_episode_to_air: ep, seasons: [{ season_number: 2, episode_count: 8 }], status: 'Returning Series' });
    check('série US du soir : dispo le lendemain en France', hbo?.date === iso(today) && hbo.ep === 3, JSON.stringify(hbo));
    const nf = tvEvent({ networks: [{ name: 'Netflix', origin_country: '' }], last_episode_to_air: ep, seasons: [{ season_number: 2, episode_count: 8 }], status: 'Ended' });
    check('Netflix : même date partout', !nf, JSON.stringify(nf));

    // --- plateformes
    check('noms courts des plateformes', shortPlat('Amazon Prime Video with Ads') === 'Prime Video');
    check('offres « Channel » ignorées', platIds({ flatrate: [{ provider_name: 'Canal+' }, { provider_name: 'Max Amazon Channel' }], ads: [{ provider_name: 'Netflix Standard with Ads' }] }).join() === 'canal,netflix');

    // --- fiche : ma note et où j'en suis
    openSheet(tv(1399), 'tv');
    await wait(3500);
    check('étoiles sur un titre déjà vu', document.querySelectorAll('#sheetMine .star').length === 5);
    $1('[data-rate="4"]').click();
    check('note enregistrée', tv(1399).rate === 4);
    $1('[data-prog-next]').click();
    check('+1 épisode depuis le début', JSON.stringify(tv(1399).prog) === '[1,1]', JSON.stringify(tv(1399).prog));
    for (let i = 0; i < 10; i++) $1('[data-prog-next]').click();
    check('passe à la saison suivante', JSON.stringify(tv(1399).prog) === '[2,1]', JSON.stringify(tv(1399).prog));
    const s = $1('#progS'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true }));
    const e = $1('#progE'); e.value = '5'; e.dispatchEvent(new Event('change', { bubbles: true }));
    check('choix saison / épisode', JSON.stringify(tv(1399).prog) === '[3,5]');
    await wait(2500);
    const sent = SRV.lists.tv.find((i) => i.id === 1399);
    check('note et progression synchronisées', sent?.rate === 4 && sent?.prog?.[1] === 5, JSON.stringify(sent));
    closeSheet();
    openSheet(tv(76479), 'tv');
    await wait(2500);
    check('pas de note sur un titre « À voir »', !$1('#sheetMine .star') && !!$1('#progS'));
    closeSheet();

    // --- mes plateformes
    $1('#platsBtn').click();
    check('fenêtre des plateformes', $1('#platsDialog').open && document.querySelectorAll('#platsList .chip').length === PLATFORMS.length);
    $1('[data-plat="netflix"]').click();
    $1('#platsDialog').close();
    await wait(1500);
    check('choix envoyé au compte', SRV.prefs.plats.includes('netflix'), JSON.stringify(SRV.prefs));
    check('filtre « Sur mes plateformes » activé', state.filters.mine === true);

    // --- suivi de la tâche de 9 h
    pushSub = { endpoint: 'x' };
    renderCronInfo();
    check('alerte si la tâche ne tourne plus', $1('#cronInfo').classList.contains('warn'));
    cronAt = Math.floor(Date.now() / 1000);
    renderCronInfo();
    check('vérifié aujourd’hui', /aujourd/.test($1('#cronInfo').textContent));
    pushSub = null;
    renderNotifBox();

    // --- export tableur
    let blob;
    const real = URL.createObjectURL;
    URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
    $1('#csvBtn').click();
    URL.createObjectURL = real;
    const csv = await blob.text();
    check('export tableur', csv.includes('"Game of Thrones"') && csv.includes('★★★★') && csv.includes('S3 · É5'));

    // --- Ma liste : pastille « où j'en suis »
    setType('tv'); setSection('list'); renderNow();
    check('pastille S·É sur l’affiche', $1('.prog-badge')?.textContent === 'S3 · É5');

    check('aucune erreur JavaScript', !window.__errors?.length, (window.__errors || []).join(' | '));
  }

  setTimeout(() => run().catch((e) => R.push('ÉCHEC exception ' + e.stack)).finally(() => {
    const pre = document.createElement('pre');
    pre.id = 'RESULTS';
    pre.textContent = R.join('\n');
    document.body.append(pre);
  }), 4000);
})();
