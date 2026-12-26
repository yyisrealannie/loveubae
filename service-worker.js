const CACHE_NAME = 'loveubae-v53';
const FONT_CACHE_NAME = 'loveubae-fonts-v1';
const LOCAL_ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css?v=51', './css/envelope.css?v=51', './css/questionnaire.css?v=46',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './js/config.js', './js/utils.js?v=53', './js/backup-engine.js?v=53', './js/state.js',
  './js/core.js?v=53', './js/features/mood.js', './js/features/envelope.js?v=51',
  './js/features/reply-library.js?v=39', './js/features/theme-editor.js?v=49',
  './js/features/group-chat.js', './js/features/call.js', './js/games.js?v=50',
  './js/features.js', './js/data.js', './js/cloud-sync.js?v=40', './js/safe-sync.js?v=53', './js/questionnaire.js?v=48', './js/moments.js?v=51', './js/wallet.js?v=50', './js/sleep-push.js?v=53', './js/onboarding.js',
  './js/listeners.js?v=49', './js/app.js'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(LOCAL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('loveubae-') && key !== CACHE_NAME && key !== FONT_CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Google serves the stylesheet and glyph files on separate origins. Keep both
  // after a successful load so reopening the app need not redownload the font.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE_NAME);
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok || response.type === 'opaque') {
        await cache.put(event.request, response.clone());
      }
      return response;
    })());
    return;
  }
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
        return response;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }
  if (url.origin === self.location.origin) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) {}
  const title = payload.title || 'loveubae';
  const options = {
    body: payload.body || '您收到了一条新消息',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: payload.tag || 'loveubae-sleep-message',
    renotify: true,
    data: { url: payload.url || './' }
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    // 若聊天页正开着，立即通知它拉取这条云端消息，减少系统通知与聊天卡片的时间差。
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
      windows.forEach(client => client.postMessage({ type: 'milk-push-arrived' }));
    })
  ]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = new URL((event.notification.data && event.notification.data.url) || './', self.location.href).href;
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    for (const client of windows) {
      if (client.url.startsWith(new URL('./', self.location.href).href) && 'focus' in client) {
        // 已打开的主屏幕网页只需要回到前台。navigate() 会强制整页重载，
        // 中断网页内通话，并让同步流程重新启动而放大消息重复竞态。
        client.postMessage({ type: 'milk-push-arrived', source: 'notificationclick' });
        return client.focus();
      }
    }
    return clients.openWindow ? clients.openWindow(targetUrl) : undefined;
  }));
});
