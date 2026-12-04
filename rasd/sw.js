// إنجاز رَصْد: يحفظ واجهة التطبيق ليفتح بسرعة، ويستقبل الإشعارات اللحظية. البيانات تُطلب دائماً من السحابة.
const CACHE = 'rasd-v3';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'rasd-vendor-1').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // مكتبات المسح بالكاميرا كبيرة وثابتة: من الذاكرة أولاً حتى لا تُنزَّل في كل مرة
  if (url.pathname.includes('/vendor/')) {
    e.respondWith(caches.open('rasd-vendor-1').then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // الشبكة أولاً حتى تصل التحديثات فوراً، والنسخة المحفوظة عند انقطاع الإنترنت
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

// إشعار لحظي من دالة rasd-push (يصل حتى والتطبيق مغلق والهاتف مقفل)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'رَصْد', body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'رَصْد', {
      body: d.body || '',
      tag: 'rasd-' + (d.id || Date.now()),
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      lang: 'ar',
      dir: 'rtl',
      data: { id: d.id, kind: d.kind }
    });
    const wins = await self.clients.matchAll({ type: 'window' });
    wins.forEach(w => w.postMessage({ type: 'rasd-push', id: d.id }));
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) { await wins[0].focus(); return; }
    await self.clients.openWindow('./');
  })());
});
