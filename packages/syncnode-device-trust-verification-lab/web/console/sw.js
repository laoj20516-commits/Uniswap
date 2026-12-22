/**
 * Lab experimental service worker — cache isolation only.
 * Cache name is namespaced; never stores formal trust flags as authorization.
 * PWA_INTEGRATED remains false until independent FIELD acceptance.
 */
const CACHE = 'dt-lab-l08-v1';
const PRECACHE = ['./', './index.html', './app.mjs', './l08-evidence.mjs', './manifest.webmanifest', './icon-lab.svg', './vendor/vue.esm-browser.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  // Network-first for app shell evidence freshness; fall back to isolated cache
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'LAB_CACHE_INFO') {
    event.source?.postMessage({
      type: 'LAB_CACHE_INFO',
      cacheName: CACHE,
      formalVerified: false,
      authorizationGranted: false,
      PWA_INTEGRATED: false,
      environment: 'LAB_ONLY',
    });
  }
});
