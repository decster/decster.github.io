// One service worker for the whole site, so every game works offline.
// Network first (updates show up right away), cache as the offline fallback.
// Bump VERSION when adding files to FILES.
const VERSION = 'v2';
const CACHE = 'games-' + VERSION;
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'common/game.css', 'common/game.js',
  'games/blockpuzzle/', 'games/blockpuzzle/blocks.png',
  'games/2048/', 'games/memory/', 'games/slide/', 'games/pipes/', 'games/sudoku/', 'games/sokoban/',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then(r => r || caches.match(new URL('index.html', e.request.url))))
  );
});
