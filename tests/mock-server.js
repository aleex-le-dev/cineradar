// Faux api.php : un compte connecté, une petite liste, fusion simple des envois
window.addEventListener('error', (e) => { (window.__errors ||= []).push(`${e.message} @${e.lineno}`); });
window.addEventListener('unhandledrejection', (e) => { (window.__errors ||= []).push(String(e.reason?.stack || e.reason)); });
localStorage.clear();
window.SRV = {
  lists: {
    movie: [{ id: 27205, title: 'Inception', year: '2010', poster: null, vote: 8.4, votes: 1, genres: [28, 878], status: 'seen', like: 1, u: 5 }],
    tv: [
      { id: 1399, title: 'Game of Thrones', year: '2011', poster: null, vote: 8.4, votes: 1, genres: [18], status: 'seen', like: 1, u: 5 },
      { id: 76479, title: 'The Boys', year: '2019', poster: null, vote: 8.4, votes: 1, genres: [18], status: 'todo', u: 5 },
    ],
    cal: [], gone: { movie: [], tv: [] },
  },
  bodies: [],
  prefs: { plats: ['canal'], u: 9 },
  pseudo: '',
  friends: [],
};
(() => {
  const real = window.fetch.bind(window);
  const reply = (r) => Promise.resolve(new Response(JSON.stringify(r), { status: 200 }));
  window.fetch = (u, o) => {
    u = String(u);
    // relais TMDB du serveur : le faux serveur appelle TMDB directement avec la clé
    if (u.includes('tmdb.php?')) {
      const q = new URL(u, location.href).searchParams;
      const t = new URL('https://api.themoviedb.org/3' + q.get('p'));
      for (const [kk, v] of q) if (kk !== 'p') t.searchParams.set(kk, v);
      const key = window.__TMDB_KEY || '';
      const headers = { accept: 'application/json' };
      if (key.length > 40) headers.Authorization = 'Bearer ' + key; else t.searchParams.set('api_key', key);
      return real(t, { headers });
    }
    if (!u.startsWith('api.php')) return real(u, o);
    const a = u.split('action=')[1].split('#')[0];
    const body = o?.body ? JSON.parse(o.body) : null;
    if (a === 'config') return reply({ clientId: 'x', vapid: '', cronAt: Math.floor(Date.now() / 1000) - 3 * 86400 });
    if (a === 'me') return reply({ name: 'Test', email: 'test@example.com', pseudo: SRV.pseudo });
    // amis : un seul autre compte, « Pandou »
    const q = new URLSearchParams(u.split('?')[1]);
    const fail = (error, status) => Promise.resolve(new Response(JSON.stringify({ error }), { status }));
    if (a.startsWith('pseudo-check')) return reply({ ok: q.get('p').toLowerCase() !== 'pandou' });
    if (a === 'pseudo') { if (body.pseudo.toLowerCase() === 'pandou') return fail('Ce pseudo est déjà pris', 409); SRV.pseudo = body.pseudo; return reply({ ok: true, pseudo: body.pseudo }); }
    if (a === 'friends') return reply({ pseudo: SRV.pseudo, friends: SRV.friends.map((p) => ({ pseudo: p, mutual: p === 'Pandou', movie: 1, tv: 1 })), requests: SRV.requests || [] });
    if (a === 'friend-ignore') { SRV.requests = (SRV.requests || []).filter((p) => p !== body.pseudo); return reply({ ok: true }); }
    if (a === 'logout-all') { SRV.logoutAll = (SRV.logoutAll || 0) + 1; return reply({ ok: true }); }
    if (a === 'friend-add') {
      if (body.pseudo.toLowerCase() !== 'pandou') return fail('Aucun compte avec ce pseudo', 404);
      if (!SRV.friends.includes('Pandou')) SRV.friends.push('Pandou');
      return reply({ pseudo: 'Pandou', movie: 1, tv: 1 });
    }
    if (a === 'friend-del') { SRV.friends = SRV.friends.filter((p) => p !== body.pseudo); return reply({ ok: true }); }
    if (a.startsWith('friend&')) return reply({
      // Le Parrain : mieux noté, mais pas aimé par moi → après Inception (aimé en commun)
      movie: [{ id: 238, title: 'Le Parrain', year: '1972', poster: null, vote: 8.7, votes: 1, genres: [18] }, { id: 27205, title: 'Inception', year: '2010', poster: null, vote: 8.4, votes: 1, genres: [28] }],
      tv: [{ id: 1396, title: 'Breaking Bad', year: '2008', poster: null, vote: 8.9, votes: 1, genres: [18] }],
    });
    if (a === 'lists') return reply({ ...structuredClone(SRV.lists), now: Date.now() });
    if (a === 'prefs') { if (body && body.u > SRV.prefs.u) SRV.prefs = body; return reply(SRV.prefs); }
    if (a === 'save') {
      SRV.bodies.push(body);
      for (const t of ['movie', 'tv']) {
        for (const c of body.lists[t]) {
          const i = SRV.lists[t].findIndex((x) => x.id === c.id);
          if (i < 0) SRV.lists[t].push(c); else if (c.u > SRV.lists[t][i].u) SRV.lists[t][i] = c;
        }
        for (const id in body.removed?.[t] || {}) SRV.lists[t] = SRV.lists[t].filter((x) => !(x.id == id && x.u <= body.removed[t][id]));
      }
      return reply({ ok: true, lists: { ...structuredClone(SRV.lists) }, now: Date.now() });
    }
    return reply({ ok: true });
  };
})();
