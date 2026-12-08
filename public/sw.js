// CineMate 3.5 Service Worker: Native Web Share Target + Real Web Push Notifications
const SHARE_CACHE = 'cinemate-share-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// 1. Intercept Android / Desktop Native Share Sheet POST -> /share-target
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = String(formData.get('title') || '').trim();
          const text = String(formData.get('text') || '').trim();
          const sharedUrl = String(formData.get('url') || '').trim();
          const rawFiles = formData.getAll('media').filter((f) => f && typeof f !== 'string');

          const cache = await caches.open(SHARE_CACHE);
          // Clear previous share payload
          const prevKeys = await cache.keys();
          await Promise.all(prevKeys.map((k) => cache.delete(k)));

          const fileMeta = [];
          const capped = rawFiles.slice(0, 5);
          for (let i = 0; i < capped.length; i++) {
            const file = capped[i];
            const key = `/__shared_file_${i}`;
            await cache.put(
              key,
              new Response(file, {
                headers: { 'Content-Type': file.type || 'image/jpeg' }
              })
            );
            fileMeta.push({
              key,
              name: file.name || `shared-${i + 1}.jpg`,
              type: file.type || 'image/jpeg'
            });
          }

          await cache.put(
            '/__shared_meta',
            new Response(
              JSON.stringify({
                title,
                text,
                url: sharedUrl,
                files: fileMeta,
                ts: Date.now()
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
          );
        } catch (err) {
          // Fall through cleanly to Chat even if share parsing fails
        }
        return Response.redirect('/?tab=chat&shared=1', 303);
      })()
    );
  }
});

// 2. Receive Real Web Push Notifications (Recommended Picks, Live OTT Drops, Returning Seasons)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'CineMate Alert',
    body: 'New update waiting in your OTT watchlist.',
    url: '/?tab=cinebell',
    tag: 'cinemate-alert'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  const notifOpts = {
    body: payload.body,
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/badge-monochrome.png',
    tag: payload.tag || 'cinemate-alert',
    renotify: true,
    vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [70, 45, 110],
    timestamp: payload.timestamp || Date.now(),
    data: {
      url: payload.url || '/?tab=cinebell',
      actionUrl: payload.actionUrl || ''
    }
  };
  if (payload.image) notifOpts.image = payload.image;
  if (Array.isArray(payload.actions) && payload.actions.length) {
    notifOpts.actions = payload.actions.slice(0, 2);
  }
  event.waitUntil(self.registration.showNotification(payload.title, notifOpts));
});

// 3. Open or Focus CineMate on Notification Tap
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = (event.action === 'watch' && data.actionUrl) ? data.actionUrl : (data.url || '/?tab=cinebell');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
