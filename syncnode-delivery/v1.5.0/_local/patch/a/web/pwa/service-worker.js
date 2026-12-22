const CACHE = 'syncnode-device-pwa-v58-vue-shell-a2';
const FILES = [
  '/pwa/v3-file.js',
  '/pwa/phone-launch.js?rev=r550-phone-oneclick-v6',
  '/pwa/',
  '/pwa/index.html',
  '/pwa/manifest.json',
  '/pwa/apple-touch-icon.png',
  '/pwa/vendor/vue.esm-browser.prod.js',
  '/pwa/vue-shell-app.js?rev=vue-shell-a2',
  '/pwa/onboarding-app.js?rev=r550-phone-oneclick-v6',
  '/pwa/r547-migration-client.js',
  '/pwa/tronlink-open.js?rev=r550-phone-oneclick-v6',
  '/pwa/r548-task-runner.js?rev=r550-phone-oneclick-v6',
  '/pwa/r548-diagnostics.js?rev=r550-phone-oneclick-v6',
  '/pwa/r548-executor-boot.js?rev=r550-phone-oneclick-v6',
  '/pwa/r548-executor-page.js?rev=r550-phone-oneclick-v6',
  '/pwa/ictrl-announce.js',
  '/pwa/ictrl-setup.html',
  '/pwa/tronlink-migration-ready.html',
  '/pwa/deposit-client.js',
  '/pwa/password-deposit.js',
  '/pwa/device-p256.js',
  '/pwa/canonical.js',
  '/pwa/keystore-v3.js',
  '/pwa/pairing.js',
  '/pwa/pairing-modes.js',
  '/pwa/pairing-image.js',
  '/pwa/pairing-airdrop.js',
  '/pwa/qr-decoder.js',
  '/pwa/qr-scanner.js',
  '/pwa/jsQR.js',
  '/pwa/wc-pairing-image.js',
  '/pwa/wc-nile.html?rev=wc-nile-v13',
  '/pwa/wc-nile-app.js?rev=wc-nile-v13',
  '/pwa/wc-uri-handoff.js?rev=wc-nile-v13',
  '/pwa/webauthn.js',
  '/pwa/device-registration.js',
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.pathname === '/pwa/pairing-image' || url.pathname === '/pwa/pairing-image/session') return;
  if (event.request.method !== 'GET' || !url.pathname.startsWith('/pwa/')) return;
  event.respondWith(fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match(event.request)));
});
