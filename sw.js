const CACHE_NAME = 'sinelistem-v51';
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './data.js',
  './app.js',
  './fx.js',
  './manifest.json',
  './icon-512.png',
  './icon-192.png',
  './icon-maskable.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  // Bulut eşitleme gibi başka sitelere giden istekleri karıştırma
  if (new URL(event.request.url).origin !== self.location.origin) return;
  // Sayfa (index.html) için önce ağ: güncellemeler telefona hemen ulaşsın
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then(response => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put('./index.html', clone));
        return response;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  // Dosyalar için de önce ağ: güncellemeden sonraki ilk açılışta sayfa ile kod hep aynı sürümden gelsin.
  // İnternet yoksa önbellekteki kopya kullanılır.
  event.respondWith(
    fetch(event.request).then(response => {
      if (response && response.status === 200 && response.type === 'basic') {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
      }
      return response;
    }).catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html')))
  );
});
