// Popcorn : cache hors ligne pour aller plus vite sur mobile
//  - images TMDB : cache d'abord (elles ne changent jamais), 800 max
//  - réponses TMDB (relais tmdb.php) : affichage immédiat du cache puis mise à jour en arrière-plan, 600 max
//  - fichiers du site : réseau d'abord (les mises à jour s'affichent tout de suite), cache si hors ligne
//  - api.php (compte, listes) et connexion Google : jamais mis en cache
const VERSION = 'v106';
// affiches et réponses TMDB : caches gardés d'une version à l'autre (rien à recharger après une mise à jour)
const IMG_CACHE = 'cr-img';
const API_CACHE = 'cr-api';
const APP_CACHE = 'cr-app-' + VERSION;
const LIMITS = { [IMG_CACHE]: 800, [API_CACHE]: 600 };
const APP_FILES = ['./', 'index.html', 'style.css', 'app.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(APP_FILES)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = new Set([IMG_CACHE, API_CACHE, APP_CACHE]);
    for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

// Supprime les entrées les plus anciennes au-delà de la limite
const trimming = {};
function trim(name) {
  if (trimming[name]) return;
  trimming[name] = setTimeout(async () => {
    delete trimming[name];
    const cache = await caches.open(name);
    const keys = await cache.keys();
    const extra = keys.length - LIMITS[name];
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
  }, 5000);
}

async function cacheFirst(req) {
  const cache = await caches.open(IMG_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  // requête CORS (TMDB l'autorise) : réponse lisible, donc pas de quota gonflé comme les réponses opaques
  const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) { cache.put(req.url, res.clone()); trim(IMG_CACHE); }
  return res;
}

async function staleWhileRevalidate(e) {
  const cache = await caches.open(API_CACHE);
  const hit = await cache.match(e.request);
  const update = fetch(e.request).then((res) => {
    if (res.ok) { cache.put(e.request, res.clone()); trim(API_CACHE); }
    return res;
  });
  if (hit) { e.waitUntil(update.catch(() => {})); return hit; }
  return update;
}

async function networkFirst(req) {
  const cache = await caches.open(APP_CACHE);
  try {
    // no-cache : toujours revalider auprès du serveur (304 si inchangé), jamais une vieille copie du navigateur
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'image.tmdb.org') return e.respondWith(cacheFirst(req).catch(() => fetch(req)));
  // relais TMDB du serveur (tmdb.php) : réponse en cache tout de suite, mise à jour en arrière-plan
  if (url.origin === self.location.origin && url.pathname.endsWith('/tmdb.php')) return e.respondWith(staleWhileRevalidate(e));
  if (url.origin === self.location.origin && !url.pathname.endsWith('.php')) return e.respondWith(networkFirst(req));
  // tout le reste (Google, api.php…) passe normalement par le réseau
});

// ---------- Notifications (jour de sortie) ----------
// Le serveur envoie un signal sans contenu ; on lit le texte du jour sur le serveur, puis on l'affiche.
// Marche aussi quand l'appli est fermée.
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let n = { title: 'Popcorn', body: 'Une sortie de ta liste est disponible aujourd’hui.', url: './?view=agenda' };
    try {
      const r = await fetch('api.php?action=push-today', { credentials: 'include', cache: 'no-store', headers: { 'X-CineRadar': '1' } });
      if (r.ok) { const j = await r.json(); if (j.title) n = j; }
    } catch { /* hors connexion : message générique */ }
    await self.registration.showNotification(n.title, {
      body: n.body,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      image: n.image || undefined,
      tag: 'cr-today',
      renotify: true,
      data: { url: n.url || './' },
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); return open.navigate(url).catch(() => {}); }
    return self.clients.openWindow(url);
  })());
});
