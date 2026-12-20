// GigTax Pro service worker: network first, cache as the offline fallback,
// so users get rate and bug fixes as soon as they are online.
const CACHE_NAME = 'gigtax-pro-v3';
const FILES = ['./', 'index.html', 'style.css', 'tax-data.js', 'tax-engine.js', 'gps.js', 'store.js', 'monthly-import.js', 'app.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  // Only remove our own old caches: other apps can share this origin.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gigtax-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(e.request, copy)));
        }
        return response;
      })
      .catch(() => caches.match(e.request).then((cached) =>
        cached || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())))
  );
});
