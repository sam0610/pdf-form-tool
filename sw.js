/* PDF編輯器 service worker:同源檔案「先用快取、背景更新」,離線都開到 */
const CACHE = 'pdfform-v3.79.0';
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/file-48.png', 'icons/file-64.png', 'icons/file-128.png', 'icons/file-256.png', 'icons/file-512.png',
  'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/pdf-lib.min.js', 'lib/jszip.min.js', 'lib/xlsx.full.min.js', 'lib/qpdf.js', 'lib/qpdf.wasm'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pdfform-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/lite/')) return;   // NXPDF-Lite 有自己嘅 service worker 同快取
  if (u.pathname.endsWith('/beta.html')) {   // beta:網絡優先,改咗即刻見到;離線先用快取
    e.respondWith(caches.open(CACHE).then((c) => fetch(r).then((res) => { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(() => c.match(r, { ignoreSearch: true }))));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then((res) => { if (res && res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
