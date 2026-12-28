const CACHE = 'samlamp-night-game-dec60189';
const CORE = [
  "./assets/game/actor.js",
  "./assets/game/dial.webp",
  "./assets/game/distant.webp",
  "./assets/game/filigree.webp",
  "./assets/game/firefly-dream.jpg",
  "./assets/game/frames/alert.webp",
  "./assets/game/frames/faces.webp",
  "./assets/game/frames/focus.webp",
  "./assets/game/frames/happy.webp",
  "./assets/game/frames/idle.webp",
  "./assets/game/frames/shy.webp",
  "./assets/game/frames/toast.webp",
  "./assets/game/frames/turns.webp",
  "./assets/game/frames/wink.webp",
  "./assets/game/glow.webp",
  "./assets/game/host.js",
  "./assets/game/label.webp",
  "./assets/game/lantern.webp",
  "./assets/game/lounge.js",
  "./assets/game/mosaic.webp",
  "./assets/game/night.webp",
  "./assets/game/nightfall.glb",
  "./assets/game/panel.webp",
  "./assets/game/spark.webp",
  "./assets/game/stone.webp",
  "./assets/game/tasting.js",
  "./assets/game/walnut.webp",
  "./assets/vendor/BufferGeometryUtils.js",
  "./assets/vendor/GLTFLoader.js",
  "./assets/vendor/SkeletonUtils.js",
  "./assets/vendor/three.core.js",
  "./assets/vendor/three.module.js",
  "./game-sw.js",
  "./game.63862d08.js",
  "./game.e47acd80.css",
  "./game.html"
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.method !== 'GET') return;

  const gameAsset = url.pathname.includes('/game') || url.pathname.includes('/assets/game/') || url.pathname.includes('/assets/vendor/');
  if (!gameAsset) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy));
        }
        return response;
      });
    })
  );
});
