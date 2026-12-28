// build.mjs fills this manifest with the current, versioned game assets.
const CACHE = 'samlamp-night-game-source';
const CORE = [];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys
      .filter(key => key.startsWith('samlamp-night-game-') && key !== CACHE)
      .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

const manifest = new Set(CORE.map(path => new URL(path, self.location.href).href));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Never cache the access page, validation endpoints or unrelated site requests.
  const music = url.pathname.startsWith('/assets/game/music/');
  if (!manifest.has(url.href) && !music) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    // A media seek usually returns 206, which Cache.put must not receive.
    if (music && response.status === 200 && !request.headers.has('range')) {
      const copy = response.clone();
      cache.put(request, copy).catch(() => {});
    }
    return response;
  })());
});
