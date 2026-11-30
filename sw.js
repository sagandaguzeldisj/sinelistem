const CACHE_NAME = 'sinelistem-v9';
const ASSETS = [
  './', './index.html', './manifest.json', './tailwind.js', './fx.js?v=3', './fx.css?v=3',
  './icon-512.png', './icon-192.png', './icon-maskable.png', './icon.svg'
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  // cache: 'reload' → tarayıcının eski kopyasını değil, sunucudaki güncel dosyayı al
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('sinelistem-') && k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isFont = FONT_HOSTS.includes(url.hostname);
  // Bulut eşitleme gibi başka sitelere giden istekleri karıştırma
  if (url.origin !== self.location.origin && !isFont) return;

  const store = (key, response) => {
    if (response.ok || response.type === 'opaque') {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(key, copy)));
    }
    return response;
  };

  if (isFont) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(r => store(request, r))));
    return;
  }
  // Önce ağ (güncellemeler hemen ulaşsın), ağ yoksa önbellek
  const key = request.mode === 'navigate' ? './index.html' : request;
  // 'no-cache': tarayıcının eski kopyasını sunucuya sormadan kullanma
  event.respondWith(
    fetch(request.url, { cache: 'no-cache' })
      .then(r => store(key, r))
      .catch(() => caches.match(key).then(hit => hit || Response.error()))
  );
});
