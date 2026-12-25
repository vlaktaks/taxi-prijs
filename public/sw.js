// Offline app-shell service worker:
// - Scoped cache prefix ('taxi-prijs-shell-') so other GitHub Pages apps on the same
//   origin are never deleted during activation.
// - Build-time injected precache manifest (__PRECACHE_ASSETS__) ensures compiled JS,
//   CSS, local fonts and icons are available offline right after installation.
// - Never caches cross-origin API/tile traffic (PDOK, BRouter, OpenStreetMap tiles).
// - Network-first for HTML navigations; cache-first for same-origin static assets
//   without returning HTML for failed JS/CSS requests.
const CACHE_PREFIX = 'taxi-prijs-shell-';
const CACHE = 'taxi-prijs-shell-v1';

const PRECACHE_URLS = /* __PRECACHE_ASSETS__ */ [
  './',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put('./', response.clone());
          }
          return response;
        } catch {
          const cached = await caches.match('./');
          return cached || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const hit = await caches.match(event.request);
      if (hit) return hit;
      try {
        const response = await fetch(event.request);
        if (response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(event.request, response.clone());
        }
        return response;
      } catch {
        const fallback = await caches.match(event.request);
        return fallback || Response.error();
      }
    })(),
  );
});
