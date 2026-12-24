/* Service worker: laat de app offline werken. Netwerk eerst (altijd de nieuwste versie), cache als terugval. */
const CACHE = 'gratis-pos-v9';
const FILES = ['./', 'index.html', 'display.html', 'css/app.css', 'css/display.css', 'icon-192.png', 'icon-512.png', 'img/logo.png', 'img/watermark.png', 'fonts/material-icons.woff2', 'manifest.webmanifest',
  'js/core.js', 'js/platform.js', 'js/store.js', 'js/ui.js', 'js/speech.js', 'js/print.js', 'js/board.js', 'js/backoffice.js', 'js/app.js', 'js/display.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((m) => m || caches.match('index.html'))));
});
