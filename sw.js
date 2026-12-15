/* Offline support: after the first visit, everything is played from this cache.
   Bump VERSION whenever any file changes, so phones pick up the new one. */
var VERSION = 'party-v36';
var FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'hatt.js',
  'qr.js',
  'wolf.js',
  'manifest.webmanifest',
  'copy/en.json',
  'copy/sv.json',
  'packs/en.json',
  'packs/sv.json',
  'fonts/fraunces-latin-500-normal.woff2',
  'fonts/fraunces-latin-400-italic.woff2',
  'fonts/dm-sans-latin-400-normal.woff2',
  'fonts/dm-sans-latin-500-normal.woff2',
  'fonts/dm-sans-latin-600-normal.woff2',
  'fonts/dm-sans-latin-700-normal.woff2',
  'ellenial-theme.js',
  'ellenial-help.js',
  'ellenial-help.css',
  'ellenial-settings.js',
  'ellenial-settings.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'art/wolf.webp',
  'art/sheep.webp',
  'art/shepherd.webp',
  'art/dog.webp',
  'art/flock.webp',
  'art/sheep-win.webp',
  'art/wolves-win.webp',
  'art/fleece.webp',
  'art/game-pannben.webp',
  'art/game-imposter.webp',
  'art/game-charades.webp',
  'art/game-samething.webp',
  'art/game-hatt.webp',
  'art/game-wolf.webp',
  'art/game-packs.webp'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Cache first, then network; new copies are stored for next time.
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () { return caches.match('index.html'); });
  }));
});
