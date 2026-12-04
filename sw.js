const CACHE_NAME = 'darts-release-cache-2026-12-04-v13';
const urlsToCache = [
  '/', '/manifest.json', '/favicon.ico',
  '/beta/static/game.js', '/beta/static/match-extras.js', '/beta/static/match-card.js',
  '/beta/static/script.js', '/beta/static/style.css',
  '/beta/static/img/icon-192x192.png', '/beta/static/img/icon-512x512.png',
  '/beta/static/img/apple-touch-icon.png', '/beta/static/img/ishak2.png',
  '/legacy/', '/static/script.js', '/static/style.css', '/static/jquery-3.7.0.min.js',
  '/static/fontawesome/all.min.js', '/static/bootstrap/bootstrap.bundle.min.js',
  '/static/bootstrap/scss/bootstrap.css', '/static/manifest.json',
  '/static/img/apple-touch-icon.png', '/static/img/write.png', '/static/img/donate.png',
  '/static/img/light.svg', '/static/img/dark.svg', '/static/img/auto.svg',
  '/static/img/status.svg', '/static/img/icon-192x192.png', '/static/img/icon-512x512.png',
  '/static/img/ishak2.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.keys().then(keys =>
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache.map(url => new Request(url, {cache:'reload'}))))
      .then(() => {
        if (keys.some(key => key.startsWith('darts-cache-'))) return self.skipWaiting();
      })
  ));
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'skipWaiting') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith('darts-cache-') || key.startsWith('darts-release-cache-')) && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  const url = new URL(event.request.url);
  const path = event.request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html') ? '/' :
    event.request.mode === 'navigate' && (url.pathname === '/legacy/' || url.pathname === '/legacy/index.html') ? '/legacy/' : event.request;
  event.respondWith(caches.open(CACHE_NAME).then(cache =>
    cache.match(path).then(cached => cached || fetch(event.request))
  ));
});
