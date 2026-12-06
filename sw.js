/*! 삼국지 꼬마 영지전 v2.0 — 서비스 워커 (오프라인 캐시) */
const CACHE = 'yj-v20';
const ASSETS = [
  './', './index.html', './css/style.css?v=20',
  './js/data.js?v=20', './js/sfx.js?v=20',
  './js/v20/world.js?v=20', './js/v20/engine.js?v=20', './js/v20/render.js?v=20',
  './js/v20/ui.js?v=20', './js/v20/main.js?v=20',
  './manifest.webmanifest',
  './icons/icon-192.png?v=20', './icons/icon-512.png?v=20',
  './icons/icon-maskable-512.png?v=20', './icons/apple-touch-icon.png?v=20',
  './assets/portraits/liubei.webp', './assets/portraits/guanyu.webp', './assets/portraits/lvbu.webp',
  './assets/portraits/caocao.webp', './assets/portraits/sunce.webp', './assets/portraits/zhouyu.webp',
  './assets/sprites/liubei.webp', './assets/sprites/guanyu.webp', './assets/sprites/lvbu.webp',
  './assets/sprites/caocao.webp', './assets/sprites/sunce.webp', './assets/units/shield.webp',
  './assets/units/spear.webp', './assets/units/bow.webp', './assets/units/cavalry.webp'
];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => { })));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => { });
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => { });
        }
        return res;
      }).catch(() => hit || Response.error());
    })
  );
});
