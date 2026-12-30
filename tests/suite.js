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
    check('Ma liste en grille', el.myList.matches('.rail.as-grid'));
    check('mes plateformes reprises du compte', state.plats.has('canal'));
    const covered = [...document.querySelectorAll('.tab')].filter((b) => {
      const r = b.getBoundingClientRect();
      return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    check('ordinateur, haut de page : rien ne recouvre les onglets', matchMedia('(min-width: 1000px) and (hover: hover)').matches && !covered.length, `${innerWidth}px, ${covered.length} recouverts`);
    check('plateformes choisies : pas de filtre sans la case', state.filters.mine === false && !$1('#fMine').checked);
    $1('#platsBtn').click();
    check('case « uniquement mes plateformes » décochée', $1('#platsDialog').open && !$1('#platsOnly').checked);
    $1('#platsOnly').click();
    check('case cochée : filtre actif', state.filters.mine === true);
    $1('#platsOnly').click();
    $1('#platsDialog').close();
    check('case décochée : filtre coupé, même après fermeture', state.filters.mine === false);

    // --- chargement : l'onglet affiché d'abord, l'autre ensuite
    const order = [], was = state.type;
    const job = (name, prio, type) => enqueue(async () => { order.push(name); }, prio, type);
    active += 8; // file bloquée le temps de la remplir
    const jobs = [job('film', false, 'movie'), job('série', false, 'tv'), job('fiche film', true, 'movie')];
    state.type = 'tv';
    active -= 8;
    pump();
    await Promise.all(jobs);
    state.type = was;
    check('chargement : fiche ouverte, puis onglet affiché, puis le reste', order.join() === 'fiche film,série,film', order.join());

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
    check('avis sur un titre déjà vu', document.querySelectorAll('#sheetMine [data-like]').length === 2);
    $1('[data-like="1"]').click();
    check('« J’ai aimé » enregistré', tv(1399).like === 1 && $1('#sheetMine .st.on')?.dataset.like === '1');
    $1('[data-prog-next]').click();
    check('+1 épisode depuis le début', JSON.stringify(tv(1399).prog) === '[1,1]', JSON.stringify(tv(1399).prog));
    for (let i = 0; i < 10; i++) $1('[data-prog-next]').click();
    check('passe à la saison suivante', JSON.stringify(tv(1399).prog) === '[2,1]', JSON.stringify(tv(1399).prog));
    const s = $1('#progS'); s.value = '3'; s.dispatchEvent(new Event('change', { bubbles: true }));
    const e = $1('#progE'); e.value = '5'; e.dispatchEvent(new Event('change', { bubbles: true }));
    check('choix saison / épisode', JSON.stringify(tv(1399).prog) === '[3,5]');
    await wait(2500);
    const sent = SRV.lists.tv.find((i) => i.id === 1399);
    check('avis et progression synchronisés', sent?.like === 1 && sent?.prog?.[1] === 5, JSON.stringify(sent));
    closeSheet();
    openSheet(tv(76479), 'tv');
    await wait(2500);
    check('pas d’avis sur un titre « À voir »', !$1('#sheetMine [data-like]') && !!$1('#progS'));
    closeSheet();

    // --- mes plateformes
    $1('#platsBtn').click();
    check('fenêtre des plateformes', $1('#platsDialog').open && document.querySelectorAll('#platsList .chip').length === PLATFORMS.length);
    $1('[data-plat="netflix"]').click();
    $1('#platsDialog').close();
    await wait(1500);
    check('choix envoyé au compte', SRV.prefs.plats.includes('netflix'), JSON.stringify(SRV.prefs));
    check('choisir une plateforme n’active pas le filtre tout seul', state.filters.mine === false);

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
    check('export tableur', csv.includes('"Game of Thrones"') && csv.includes('J’ai aimé') && csv.includes('S3 · É5'));

    // --- Ma liste : pastille « où j'en suis »
    setType('tv'); setSection('list'); state.listFilter.tv = 'seen'; renderNow();
    check('filtres : « À voir » et « Déjà vu » seulement', document.querySelectorAll('#listFilter [data-lf]').length === 2 && !$1('[data-lf="all"]'));
    check('pastille S·É sur l’affiche', $1('.prog-badge')?.textContent === 'S3 · É5');

    // --- écran de classement : les titres vus sans avis (Inception, Game of Thrones au départ)
    check('titre remis toujours là après la synchro', state.lists.movie.length === 1 && SRV.lists.movie.length === 1);
    state.lists.movie[0].like = 0; // Inception : vu, sans avis
    const before = waitCount('movie');
    check('titres vus sans avis à classer', before === 1, before);
    openDeck('movie');
    check('écran de classement ouvert', !deck.el.hidden && /à classer/.test($1('#deckTitle').textContent));
    deckDecide('todo');
    check('glisser à gauche : pas aimé', state.lists.movie[0].like === -1 && state.lists.movie[0].status === 'seen');
    check('recommandations : seulement les titres aimés', !liked(state.lists.movie).length && liked(state.lists.tv).length === 1);
    setType('movie'); renderNow();
    check('rien d’aimé : aucune recommandation', !computeReco().length && /aimés/.test($1('#reco')?.textContent || el.reco.textContent));
    setType('tv');
    check('tout classé : retour à l’accueil', deck.el.hidden && state.section === 'reco');
    // « Retour » : plusieurs choix annulés, les cartes reviennent
    state.lists.movie[0].like = 0; tv(1399).like = 0;
    await wait(400);
    openDeck('movie');
    deckDecide('seen');                 // Inception : aimé, puis enchaîne sur les séries
    deckDecide('todo');                 // Game of Thrones : pas aimé (fin : écran fermé)
    check('après 2 choix', state.lists.movie[0].like === 1 && tv(1399).like === -1);
    check('écran fermé à la fin', deck.el.hidden);
    deckReopenUndo();                   // « Retour » du message de fin
    check('« Retour » du message de fin rouvre l’écran', !deck.el.hidden);
    check('1er retour : Game of Thrones revient sans avis', tv(1399).like === 0 && deck.queue[0] === 1399);
    deckUndo();
    check('2e retour : Inception revient (films)', state.lists.movie[0].like === 0 && deck.type === 'movie' && deck.queue[0] === 27205);
    deckDecide('seen'); deckDecide('seen');
    await wait(400);
    // « Finalement, je ne l'ai pas vu » : le titre repart dans « À voir »
    state.lists.tv.find((i) => i.id === 1399).like = 0;
    await wait(400);
    openDeck('tv');
    $1('[data-deck="notseen"]').click();
    await wait(600);
    check('« Retour » disponible après un choix', !$1('#deckUndo').hidden || deck.el.hidden);
    check('« pas vu » : le titre passe en « À voir »', tv(1399).status === 'todo' && deck.el.hidden);
    tv(1399).status = 'seen'; tv(1399).like = 1;
    await wait(400);
    check('plus de filtre « À classer »', !$1('[data-lf="wait"]'));

    // --- « Pour toi » : tri par année et curseur « Années »
    {
      const mk = (id, year, vote) => ({ id, title: 'T' + id, poster: '/p.jpg', year: String(year), vote, votes: 500 });
      const ids = () => [...document.querySelectorAll('#reco [data-open]')].map((n) => +n.dataset.open);
      const keepReco = state.reco[k(1399, 'tv')], keepF = { ...state.filters };
      state.reco[k(1399, 'tv')] = { v: 3, t: Date.now(), items: [mk(901, 1995, 9), mk(902, 2024, 7), mk(903, 2010, 8)] };
      state.reco[k(1399, 'tv')].items.push(mk(904, new Date().getFullYear() + 1, 8));
      Object.assign(state.filters, { frOnly: false, mine: false, noAnime: false, yFrom: YEAR_FROM_DEFAULT, yTo: null });
      setType('tv'); setSection('reco');
      $1('[data-sort="year"]').click(); renderNow();
      check('par défaut : de 2000 à aujourd’hui', ids().join() === '902,903' && $1('#yrFrom').value === '2000' && $1('#yrTo').value === String(new Date().getFullYear()), ids().join() + ' ' + $1('#yrText').textContent);
      $1('#yrFrom').value = $1('#yrFrom').min; $1('#yrFrom').dispatchEvent(new Event('input')); renderNow();
      $1('#reco [data-quick-like="1"][data-id="903"]').click(); renderNow();
      check('survol « Déjà vu » : j’ai aimé en un clic', state.lists.tv.find((i) => i.id === 903)?.status === 'seen' && state.lists.tv.find((i) => i.id === 903)?.like === 1);
      state.lists.tv = state.lists.tv.filter((i) => i.id !== 903); renderNow();
      {
        const realMM = window.matchMedia;  // simule un écran tactile (pas de survol)
        window.matchMedia = (q) => (/hover/.test(q) ? { matches: false } : realMM.call(window, q));
        $1('#reco [data-status="seen"][data-id="902"]').click(); renderNow();
        check('mobile : toucher « Déjà vu » affiche les pouces', !tv(902) && $1('#reco [data-status="seen"][data-id="902"]').classList.contains('ql-open'));
        $1('#reco .ql-open [data-quick-like="-1"]').click(); renderNow();
        check('mobile : pouce bas = déjà vu, pas aimé', tv(902)?.status === 'seen' && tv(902)?.like === -1 && !$1('#reco .ql-open'));
        $1('#toast button')?.click(); renderNow();
        check('« Annuler » : le titre ajouté par un pouce est retiré', !tv(902) && /annulé/.test(el.toast.textContent));
        { const t = tv(1399), was = [t.status, t.like].join();
          quickLike(1399, -t.like || -1, 'tv'); $1('#toast button').click();
          check('« Annuler » : l’avis d’avant revient', [t.status, t.like].join() === was, [t.status, t.like].join() + ' ≠ ' + was); }
        $1('#reco [data-status="seen"][data-id="902"]').click(); renderNow();
        $1('#reco .ql-open [data-quick-like="-1"]').click(); renderNow();
        state.lists.tv = state.lists.tv.filter((i) => i.id !== 902); renderNow();
        $1('#reco [data-status="seen"][data-id="902"]').click(); renderNow();
        check('mobile : « Déjà vu » prend toute la largeur, avec « Vu »', getComputedStyle($1('#reco [data-status="todo"][data-id="902"]')).display === 'none' && $1('#reco .ql-open [data-quick-like="0"]')?.offsetWidth > 0);
        $1('#reco .ql-open [data-quick-like="0"]').click(); renderNow();
        check('mobile : « Vu » = déjà vu sans avis, en un toucher', tv(902)?.status === 'seen' && !likeOf(tv(902)));
        state.lists.tv = state.lists.tv.filter((i) => i.id !== 902); renderNow();
        $1('#reco [data-status="seen"][data-id="902"]').click(); renderNow();
        document.body.click(); renderNow();
        check('mobile : toucher ailleurs referme les pouces', !$1('#reco .ql-open'));
        window.matchMedia = realMM;
        const todoBtn = $1('#reco [data-status="todo"][data-id="902"]');
        todoBtn.focus();
        todoBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        check('clavier : Entrée sur « À voir »', todoBtn.tabIndex === 0 && tv(902)?.status === 'todo');
        state.lists.tv = state.lists.tv.filter((i) => i.id !== 902); renderNow();
      }
      check('tri par année : plus récents d’abord', ids().join() === '902,903,901', ids().join());
      check('curseur Années : bornes des recommandations', $1('#yrFrom').min === '1995' && $1('#yrTo').max === String(new Date().getFullYear()) && $1('#yrText').textContent === 'Toutes' && state.filters.yFrom === 0);
      $1('#yrFrom').value = 2000; $1('#yrFrom').dispatchEvent(new Event('input')); renderNow();
      check('curseur Années : les titres trop anciens disparaissent', ids().join() === '902,903' && /2000 –/.test($1('#yrText').textContent), ids().join());
      $1('#yrTo').value = 1990; $1('#yrTo').dispatchEvent(new Event('input')); renderNow();
      check('curseur Années : les poignées ne se croisent pas', +$1('#yrTo').value >= +$1('#yrFrom').value);
      $1('[data-sort="vote"]').click(); renderNow();
      const fp = (p) => $1(`#filters [data-fp="${p}"]`), dlg = $1('#filterDialog');
      check('phrase des filtres : reprend les réglages', !el.filters.hidden && fp('genre').textContent === 'toutes les séries' && fp('opts').textContent === 'toutes langues' && /notées/.test(fp('sort').textContent), el.filters.textContent);
      fp('sort').click();
      check('phrase : un seul réglage ouvert', dlg.open && [...dlg.querySelectorAll('[data-part]')].filter((n) => n.offsetParent).map((n) => n.dataset.part).join() === 'sort');
      dlg.querySelector('[data-sort="year"]').click(); renderNow();
      check('phrase : choix appliqué, panneau refermé', !dlg.open && /récentes/.test(fp('sort').textContent) && state.filters.sort === 'year');
      fp('opts').click();
      const items = state.reco[k(1399, 'tv')].items, chips = () => [...document.querySelectorAll('#langs [data-lang]')].map((n) => n.dataset.lang).join();
      state.filters.yTo = null; items.find((r) => r.id === 902).lang = 'ko'; items.find((r) => r.id === 903).lang = 'es'; renderNow();
      check('langues : seulement celles des recommandations', chips() === ',*,ko,es' || chips() === ',*,es,ko', chips());
      $1('#langs [data-lang="ko"]').click(); renderNow();
      check('langue choisie : seuls ses titres restent', ids().join() === '902' && dlg.open && fp('opts').textContent === 'VO coréen', ids().join() + ' ' + fp('opts').textContent);
      $1('#langs [data-lang=""]').click(); renderNow();
      check('en français par défaut : rien d’affiché dans la phrase', state.filters.frOnly && !state.filters.lang && fp('opts').textContent === 'plus de filtres', fp('opts').textContent);
      $1('#langs [data-lang="*"]').click(); renderNow();
      $1('#fAnime').click(); renderNow();
      check('phrase : cases à cocher, panneau encore ouvert', dlg.open && /sans animés/.test(fp('opts').textContent));
      dlg.close();
      if (keepReco) state.reco[k(1399, 'tv')] = keepReco; else delete state.reco[k(1399, 'tv')];
      Object.assign(state.filters, keepF, { sort: 'vote' }); store.set('filters', state.filters); renderNow();
    }

    // --- geste « retour » : ferme la fiche sans quitter la page
    await wait(400);
    openSheet(tv(1399), 'tv');
    await wait(400);
    history.back();
    await wait(600);
    check('retour : la fiche se ferme', !el.sheet.classList.contains('open') && !!document.querySelector('main'));

    // --- grande liste : affichage par paquets en défilant
    for (let n = 0; n < 60; n++) state.lists.movie.push({ id: 900000 + n, title: 'Film ' + n, year: '2020', poster: null, vote: 7, votes: 1, genres: [18], status: 'todo', u: 1 });
    setType('movie'); setSection('list'); renderNow();
    const first = document.querySelectorAll('#myList .tile').length;
    check('grande liste : premier paquet seulement', first === LIST_PAGE, first);
    await wait(50);
    check('bas du site caché tant que la liste se charge', getComputedStyle($1('.site-foot')).display === 'none');
    // arrivée en bas : ce que l'observateur transmet quand le repère devient visible
    // (appelé directement : Chrome sans fenêtre ne redessine presque jamais, le défilement n'y est pas « vu »)
    loadMore([{ isIntersecting: true, target: $1('[data-list-more]') }]);
    renderNow();
    const after = document.querySelectorAll('#myList .tile').length;
    check('la suite arrive en défilant', after > first, after);
    state.lists.movie = state.lists.movie.filter((i) => i.id < 900000);
    renderNow();
    await wait(50);
    check('bas du site visible une fois tout affiché', getComputedStyle($1('.site-foot')).display !== 'none');

    // --- amis : pseudo puis liste d'amis et leurs titres aimés
    check('paramètres : « Choisir » sans pseudo', $1('#pseudoBtn').textContent === 'Choisir');
    $1('#settingsBtn').click();
    check('paramètres ouverts, menu fermé', $1('#settingsDialog').open && el.userMenu.hidden && /version \d+/.test($1('#appVersion').textContent) && !$1('#syncInfo'), $1('#appVersion').textContent);
    $1('[data-set-close]').click();
    check('paramètres fermés', !$1('#settingsDialog').open);
    openPseudo(true);
    $1('#pseudoInput').value = 'pandou';
    $1('#pseudoInput').dispatchEvent(new Event('input'));
    await wait(700);
    check('pseudo pris signalé pendant la saisie', $1('#pseudoMsg').textContent.includes('Déjà pris'), $1('#pseudoMsg').textContent);
    $1('#pseudoInput').value = 'Te';
    $1('#pseudoForm').requestSubmit();
    await wait(100);
    check('pseudo trop court refusé', $1('#pseudoDialog').open && $1('#pseudoMsg').classList.contains('bad'));
    $1('#pseudoInput').value = 'Testeur';
    $1('#pseudoForm').requestSubmit();
    await wait(300);
    check('pseudo enregistré', SRV.pseudo === 'Testeur' && state.user.pseudo === 'Testeur' && !$1('#pseudoDialog').open);
    check('pseudo dans le menu et les paramètres', $1('#userMenu .who').textContent.includes('@Testeur') && $1('#setPseudo').textContent === 'Testeur' && $1('#pseudoBtn').textContent === 'Modifier');
    goView('friends');
    await wait(300);
    $1('.tab[data-view="friends"]').click();
    await wait(300);
    renderNow(); // (Chrome sans fenêtre ne redessine presque jamais : rendu forcé)
    check('onglet Amis (avant Agenda) ouvert, vide', !$1('#friends').hidden && el.home.hidden && $1('.tab[data-view="friends"]').classList.contains('active')
      && $1('.tab[data-view="friends"]').nextElementSibling?.dataset.view === 'agenda' && $1('#frBody').textContent.includes('Ajoute un ami'));
    $1('#frInput').value = 'personne';
    $1('#frAdd').requestSubmit();
    await wait(300);
    check('pseudo inconnu : rien ajouté', !$1('.fr-row') && el.toast.textContent.includes('Aucun compte'), el.toast.textContent);
    $1('#frInput').value = 'pandou';
    $1('#frAdd').requestSubmit();
    await wait(300);
    check('ami ajouté', SRV.friends[0] === 'Pandou' && $1('[data-friend="Pandou"]'));
    $1('[data-friend="Pandou"]').click();
    await wait(400);
    renderNow();
    check("films aimés de l'ami : en commun d'abord, et signalé", $1('#frTitle').textContent === 'Pandou' && $1('#frBody .tile .name')?.textContent === 'Inception' && $1('#frBody .fr-both'));
    $1('[data-fr-type="tv"]').click();
    $1('#frBody [data-status="todo"]').click();
    await wait(100);
    renderNow();
    check("série de l'ami ajoutée à ma liste « À voir »", tv(1396)?.status === 'todo' && $1('#frBody .st.on')?.textContent === 'À voir', [tv(1396)?.status, $1('#frBody .st.on')?.textContent, $1('#frBody .status-toggle')?.outerHTML.slice(0,300)].join(' / '));
    check('liste de l’ami : tous ses titres aimés, sans filtre', !$1('[data-fr-unseen]') && $1('#frBody .tile .name')?.textContent === 'Breaking Bad');
    remove(1396, 'tv'); state.undo = null;
    history.back();
    await wait(400);
    renderNow();
    check('retour : liste des amis', !$1('#friends').hidden && $1('[data-friend="Pandou"]'));
    $1('[data-fr-del="Pandou"]').click();
    await wait(200);
    check('ami retiré', !SRV.friends.length && !$1('.fr-row'));
    // amis réciproques : demande reçue (Zoé m'a ajouté), ami en attente (Max ne m'a pas ajouté)
    SRV.requests = ['Zoe']; SRV.friends = ['Max'];
    fr.list = null; await loadFriends(); renderNow();
    check('demande d’ami affichée, pastille sur l’onglet', $1('[data-fr-accept="Zoe"]') && $1('.tab[data-view="friends"]').classList.contains('has-req'));
    check('ami pas encore réciproque : en attente, liste fermée', $1('.fr-row.pending [data-friend="Max"]') && /doit t'ajouter/.test($1('.fr-row.pending').textContent));
    $1('[data-friend="Max"]').click(); renderNow();
    check('ami en attente : sa liste ne s’ouvre pas', !fr.open && /En attente/.test(el.toast.textContent));
    $1('[data-fr-ignore="Zoe"]').click(); await wait(100); renderNow();
    check('demande ignorée', !$1('[data-fr-accept]') && !SRV.requests.length && !$1('.tab[data-view="friends"]').classList.contains('has-req'));
    SRV.friends = []; fr.list = null; await loadFriends(); renderNow();
    $1('.tab[data-type="movie"]').click();
    await wait(300);
    renderNow();
    check('onglet Films : page Amis masquée', $1('#friends').hidden && !el.home.hidden);

    // --- Paramètres : déconnecter les autres appareils (confirmation simulée : la fenêtre
    // de confirmation ne se ferme pas toujours dans Chrome sans fenêtre)
    { const realAsk = askConfirm; let asked = '';
      askConfirm = async (o) => { asked = o.title; return true; };
      $1('#logoutAllBtn').click();
      await wait(300);
      askConfirm = realAsk;
      check('« Déconnecter mes autres appareils »', /autres appareils/.test(asked) && SRV.logoutAll === 1 && /Autres appareils/.test(el.toast.textContent), [asked, SRV.logoutAll, el.toast.textContent].join(' / ')); }

    // --- ordinateur : infos au survol d'une affiche
    state.index.set(k(27205, 'movie'), { id: 27205, title: 'Inception', year: '2010', poster: null, vote: 8.4, genres: [28], overview: 'Un voleur…' });
    $1('main').insertAdjacentHTML('beforeend', '<div class="tile" id="tHov"><button class="card" data-open="27205" data-type="movie"></button></div>');
    showHover($1('#tHov .card'));
    await wait(2500);
    const hc = $1('.hover-card');
    check('survol : titre, statut et plateformes', !hc.hidden && hc.textContent.includes('Inception') && hc.textContent.includes('aimé')
      && /Où regarder|plateforme|location/i.test(hc.textContent), hc.textContent.replace(/\s+/g, ' ').slice(0, 200));
    hideHover();
    $1('#tHov').remove();
    check('survol : la carte disparaît', hc.hidden);

    // --- import Netflix : plus dans l'en-tête ; dans Paramètres et dans Ma liste vide
    check('pas de bouton d’import dans l’en-tête', !$1('.top #importBtn'));
    $1('#settingsBtn').click();
    $1('#importBtn').click();
    check('Paramètres → import Netflix', el.imp.open && !$1('#settingsDialog').open);
    el.imp.close();
    const keep = state.lists.movie; state.lists.movie = [];
    setType('movie'); setSection('list'); renderNow();
    check('Ma liste vide : bouton d’import', !!$1('#myList [data-import]'));
    $1('#myList [data-import]').click();
    check('le bouton ouvre l’import', el.imp.open);
    el.imp.close();
    state.lists.movie = keep; renderNow();

    // --- thème : sombre par défaut, clair au choix (mémorisé)
    check('choix du thème dans le menu du profil', !!$1('#userMenu [data-theme-set="light"]') && !$1('#settingsDialog [data-theme-set]'));
    check('thème sombre par défaut', !document.documentElement.dataset.theme && $1('[data-theme-set="dark"]').classList.contains('on'));
    $1('[data-theme-set="light"]').click();
    check('thème clair appliqué et mémorisé', document.documentElement.dataset.theme === 'light' && store.get('theme') === 'light'
      && getComputedStyle(document.body).backgroundColor === 'rgb(244, 244, 247)', getComputedStyle(document.body).backgroundColor);
    $1('[data-theme-set="dark"]').click();
    check('retour au sombre', !document.documentElement.dataset.theme && getComputedStyle(document.body).backgroundColor === 'rgb(10, 10, 12)');

    // --- envoi raté au démarrage : les changements en attente ne sont pas perdus
    {
      await flushLists();
      const me = state.user, real = window.fetch;
      const down = (what) => { window.fetch = (u, o) => (String(u).includes(what) ? Promise.resolve(new Response('{"error":"panne"}', { status: 500 })) : real(u, o)); };
      state.lists.movie.push({ id: 990001, title: 'Hors ligne', year: '2020', poster: null, vote: 5, votes: 1, genres: [28], status: 'todo', u: stamp() });
      const gone = state.lists.movie.find((i) => i.id !== 990001);
      if (gone) { state.lists.movie = state.lists.movie.filter((i) => i !== gone); state.removed.movie[gone.id] = stamp(); }
      writeOutbox();
      down('action=save');
      await enter(me);
      await wait(50);
      check('envoi raté : le changement reste affiché et en attente', inList(990001, 'movie') && !(gone && inList(gone.id, 'movie')) && store.get(outboxKey(), null)?.lists.movie.some((i) => i.id === 990001));
      window.fetch = real;
      await flushLists();
      check('puis il arrive au serveur', SRV.lists.movie.some((i) => i.id === 990001) && !hasOutbox());

      // --- recommandations : gardées à la déconnexion, titres aimés seulement
      const keep = state.reco, lists = state.lists;
      state.lists = { movie: [{ id: 1, status: 'seen', like: 1 }, { id: 2, status: 'todo' }], tv: [] };
      state.reco = { 'movie:1': { v: 3, t: Date.now(), items: [] }, 'movie:2': { v: 3, t: Date.now(), items: [] } };
      saveReco();
      check('recommandations gardées : titres aimés seulement', Object.keys(store.get('reco', {})).join() === 'movie:1' && !!state.reco['movie:2']);
      state.user = null; state.lists = { movie: [], tv: [] };
      saveReco();
      check('déconnexion : recommandations gardées', Object.keys(store.get('reco', {})).join() === 'movie:1');
      state.user = me; state.reco = keep;

      // --- « À venir pour toi » : une panne n'est pas enregistrée
      const up = upcoming;
      state.lists = { movie: [{ id: 1, status: 'seen', like: 1, genres: [28] }], tv: [] };
      upcoming = null; localStorage.removeItem('cineradar.upcoming');
      down('tmdb.php');
      await loadUpcoming();
      check('panne TMDB : « À venir » vide non enregistré, nouvel essai bientôt', !store.get('upcoming', null) && Date.now() - upcoming.t > UPCOMING_TTL - 11 * 60000);
      window.fetch = real; upcoming = up;

      // --- liste pleine : refus clair
      state.lists = { movie: Array.from({ length: LIST_MAX }, (_, i) => ({ id: i + 1, status: 'todo' })), tv: [] };
      check('liste pleine : ajout refusé avec un message', add({ id: 990002, title: 'Trop' }, 'movie') === false && /pleine/.test(el.toast.textContent));
      state.lists = lists;

      // --- autre compte sur le même appareil : ses plateformes, pas celles du précédent
      setPlats(['netflix'], stamp());
      SRV.prefs = { plats: [], u: 0 };
      await enter({ ...me, email: 'autre@example.com' });
      await wait(1200);
      check('changement de compte : plateformes non recopiées', !state.plats.size && !SRV.prefs.plats.length, JSON.stringify(SRV.prefs));
    }

    check('aucune erreur JavaScript', !window.__errors?.length, (window.__errors || []).join(' | '));
  }

  const dump = () => {
    if ($1('#RESULTS')) return;
    const pre = document.createElement('pre');
    pre.id = 'RESULTS';
    pre.textContent = R.join('\n');
    document.body.append(pre);
  };
  // filet de sécurité : un scénario bloqué n'empêche pas de voir les autres résultats
  setTimeout(() => { R.push('ÉCHEC délai dépassé'); dump(); }, 75000);
  setTimeout(() => run().catch((e) => R.push('ÉCHEC exception ' + e.stack)).finally(dump), 4000);
})();
