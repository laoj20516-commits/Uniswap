/* eslint-disable no-restricted-globals */
/**
 * Mode A injectManifest SW — Workbox precache + classic /pwa/ runtime cache.
 * PWA-V06: never cache pairing-image, Authorization, or no-store/private responses.
 */
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

const RUNTIME = 'syncnode-pwa-vite-runtime-v1';

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function isSensitivePwaPath(pathname) {
  if (pathname === '/pwa/pairing-image' || pathname === '/pwa/pairing-image/session') {
    return true;
  }
  return /\/(session|auth|token|keystore|secret|credential)/i.test(pathname);
}

function shouldBypassNetworkOnly(request, url) {
  if (isSensitivePwaPath(url.pathname)) return true;
  if (request.headers.get('authorization')) return true;
  return false;
}

function shouldNotCacheResponse(response) {
  const cc = response.headers.get('cache-control') || '';
  if (/no-store|private/i.test(cc)) return true;
  if (response.headers.get('www-authenticate')) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.pathname.startsWith('/pwa/')) return;
  if (shouldBypassNetworkOnly(event.request, url)) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (!shouldNotCacheResponse(response)) {
          const copy = response.clone();
          caches.open(RUNTIME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});
