// Offline app-shell service worker:
// - Scoped cache prefix ('taxi-prijs-shell-') so other GitHub Pages apps on the same
//   origin are never deleted during activation.
// - Build-time injected precache manifest (__PRECACHE_ASSETS__) ensures compiled JS,
//   CSS, local fonts and icons are available offline right after installation.
// - Does NOT call skipWaiting() automatically during background updates, preventing
//   lazy-loaded chunk mismatches (e.g. RouteMap) mid-session. A waiting worker
//   promotes cleanly on explicit SKIP_WAITING message (pull-to-refresh) or next launch.
// - Never caches cross-origin API/tile traffic (PDOK, BRouter, OpenStreetMap tiles).
// - Network-first (no-cache) for HTML navigations; cache-first for same-origin static
//   assets without returning HTML for failed JS/CSS requests.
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
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(PRECACHE_URLS);
      // On fresh install (no active controller yet), activate immediately for instant offline readiness.
      const existingKeys = await caches.keys();
      const priorAppCaches = existingKeys.filter(
        (k) => k.startsWith(CACHE_PREFIX) && k !== CACHE,
      );
      if (priorAppCaches.length === 0) {
        await self.skipWaiting();
      }
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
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
          const response = await fetch(new Request(event.request, { cache: 'no-cache' }));
          if (response.ok && response.url === self.registration.scope) {
            const cache = await caches.open(CACHE);
            await cache.put('./', response.clone());
          }
          return response;
        } catch {
          const appCache = await caches.open(CACHE);
          const shell = (await appCache.match('./')) || (await caches.match('./'));
          return shell || Response.error();
        }
      })(),
    );
    return;
  }

  // Only serve known shell files; never persist arbitrary URLs or query strings.
  if (!PRECACHE_URLS.some(path => new URL(path, self.registration.scope).href === reqUrl.href)) return;
  event.respondWith(
    (async () => {
      const appCache = await caches.open(CACHE);
      const hit = (await appCache.match(event.request)) || (await caches.match(event.request));
      if (hit) return hit;
      try {
        const response = await fetch(event.request);
        if (response.ok) {
          await appCache.put(event.request, response.clone());
        }
        return response;
      } catch {
        const fallback = await caches.match(event.request);
        return fallback || Response.error();
      }
    })(),
  );
});
