const CACHE_NAME = 'darts-release-cache-2026-12-15-v106';
const urlsToCache = [
  '/', '/manifest.json', '/favicon.ico',
  '/app/static/game.js', '/app/static/match-extras.js', '/app/static/match-card.js', '/app/static/score-icons.js',
  '/app/static/script.js', '/app/static/style.css',
  '/app/static/img/icon-192x192.png', '/app/static/img/icon-512x512.png',
  '/app/static/img/apple-touch-icon.png', '/app/static/img/ishak2.png', '/app/static/img/knockout-pins.png?v=2', '/app/static/img/sector-stack.png?v=1', '/app/static/img/x01-logo.png?v=3',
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
    .filter(key => (key.startsWith('darts-cache-') || key.startsWith('darts-release-cache-') || key.startsWith('darts-beta-cache-')) && key !== CACHE_NAME)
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
