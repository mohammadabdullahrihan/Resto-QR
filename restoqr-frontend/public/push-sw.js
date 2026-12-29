// Alerts for staff phones (D96). The app's service worker loads this file (workbox importScripts in vite.config.js). It only
// shows what the server sent: a short title and line, no guest data. If the app is open in front, it makes its own sound and
// shows the news itself, so no second notice is raised on top of it.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const title = text(data.title, 80) || 'RestoQR';
  const options = {
    body: text(data.body, 160),
    tag: text(data.tag, 64) || undefined, // the same order or call never stacks twice
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: text(data.url, 100) },
  };
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some((w) => w.visibilityState === 'visible')) return;
      await self.registration.showNotification(title, options);
    })(),
  );
});

// Only a path of this site is ever opened, whatever the message said.
const SAFE = /^\/(staff|admin)(\/[A-Za-z0-9/_-]*)?$/;

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const wanted = event.notification.data?.url;
  const path = SAFE.test(wanted ?? '') ? wanted : '/staff/waiter';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(path).catch(() => {});
        return;
      }
      await self.clients.openWindow(path);
    })(),
  );
});
