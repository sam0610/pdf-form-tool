/* NXPDF-Lite 離線快取:改版時要改 CACHE */
const CACHE = 'nxpdf-lite-v0.4.0';
const ASSETS = ['./', './index.html', './app.js', './pdfw.js', './detect.js', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  '../lib/pdf.min.js', '../lib/pdf.worker.min.js', '../lib/qpdf.js', '../lib/qpdf.wasm', '../lib/jszip.min.js', '../lib/xlsx.full.min.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nxpdf-lite-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // 範本庫等外部網址照常上網
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
