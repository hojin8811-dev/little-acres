/*! 삼국지 꼬마 영지전 v11 — 서비스 워커 (오프라인 캐시) */
const CACHE = 'yj-v11';
const ASSETS = [
  './', './index.html', './css/style.css?v=11',
  './js/data.js?v=11', './js/meta.js?v=11', './js/engine.js?v=11',
  './js/sfx.js?v=11', './js/battlefx.js?v=11', './js/ui.js?v=11', './js/main.js?v=11',
  './manifest.webmanifest',
  './icons/icon-192.png?v=11', './icons/icon-512.png?v=11',
  './icons/icon-maskable-512.png?v=11', './icons/apple-touch-icon.png?v=11',
  './assets/portraits/liubei.webp', './assets/portraits/guanyu.webp', './assets/portraits/lvbu.webp',
  './assets/sprites/liubei.webp', './assets/sprites/guanyu.webp', './assets/sprites/lvbu.webp',
  './assets/officers/zhangliao.webp', './assets/officers/xuhuang.webp', './assets/officers/zhanghe.webp',
  './assets/officers/ganning.webp', './assets/officers/taishici.webp', './assets/officers/yanliang.webp',
  './assets/officers/wenchou.webp', './assets/officers/huaxiong.webp',
  './assets/units/shield.webp', './assets/units/shield_atk.webp',
  './assets/units/spear.webp', './assets/units/spear_atk.webp',
  './assets/units/bow.webp', './assets/units/bow_atk.webp',
  './assets/units/cavalry.webp', './assets/units/cavalry_atk.webp'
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
  // 내비게이션(index.html)은 네트워크 우선 — 새 버전이 바로 보이게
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
