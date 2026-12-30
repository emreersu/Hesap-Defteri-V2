/*
 * Hesap Defteri v2 service worker.
 *
 * Aynı alan adındaki (emreersu.github.io) eski Hesap Defteri uygulamasıyla
 * çakışmaması için:
 *  - önbellek adları "hesap-defteri-v2-" ile başlar,
 *  - temizlik yalnızca bu önekteki önbellekleri siler (v1'in önbelleğine dokunmaz),
 *  - kapsam bu klasörle sınırlıdır (/Hesap-Defteri-v2/).
 *
 * Kurlar, altın ve hisse fiyatları gibi dış adreslere giden istekler hiç
 * önbelleğe alınmaz; her seferinde ağdan gelir.
 */
const VERSION = '2.3.5';
const PREFIX = 'hesap-defteri-v2-';
const CACHE_NAME = PREFIX + 'shell-' + VERSION;
const V = '?v=' + VERSION;
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css' + V,
  './js/core.js' + V,
  './js/storage.js' + V,
  './js/ui.js' + V,
  './js/app.js' + V,
  './js/invest.js' + V,
  './js/main.js' + V,
  './fonts/fraunces-latin.woff2',
  './fonts/fraunces-latin-ext.woff2',
  './fonts/inter-latin.woff2',
  './fonts/inter-latin-ext.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map(u => new Request(u, { cache: 'reload' }))))
  );
  // Sayfa her açılışta önce ağdan geldiği için yeni sürüm beklemeden devreye girer;
  // uygulama bunu "Uygulama güncellendi" bildirimiyle gösterir.
  self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((n) => n.startsWith(PREFIX) && n !== CACHE_NAME)
      .map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function inScope(url) {
  return url.origin === self.location.origin && url.pathname.startsWith(new URL(self.registration.scope).pathname);
}

async function putIfOk(request, response) {
  if (response && response.ok && response.type === 'basic') {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Dış API'ler (kur, altın, hisse) ve kapsam dışı adresler: service worker karışmaz.
  if (!inScope(url)) return;

  // Sayfanın kendisi: önce ağ (yeni sürüm hemen gelsin), ağ yoksa ya da 4 sn'de
  // yanıt gelmezse önbellek.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const fallback = async () => (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      try {
        const res = await Promise.race([
          fetch(req, { cache: 'no-cache' }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
        ]);
        if (!res.ok) return (await cache.match('./index.html')) || res;
        await putIfOk(new Request('./index.html'), res);
        return res;
      } catch (e) {
        return fallback();
      }
    })());
    return;
  }

  // Uygulama dosyaları (adreste ?v=sürüm var): önce önbellek, yoksa ağ.
  // Sürüm değişince adres de değiştiği için eski dosya sunulmaz.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    if (cached) return cached;
    try {
      return await putIfOk(req, await fetch(req));
    } catch (e) {
      return (await cache.match(req, { ignoreSearch: true })) || Response.error();
    }
  })());
});
