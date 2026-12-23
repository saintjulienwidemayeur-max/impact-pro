/* Impact Pro Mail: only shows notifications (nothing is cached). */
const BASE = self.registration.scope.replace(/\/$/, "");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {
    /* show a generic notification */
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Nouvel e-mail", {
      body: data.body || "",
      icon: `${BASE}/brand/icon-ip-192.png`,
      badge: `${BASE}/brand/icon-ip-64.png`,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = `${BASE}/messagerie`;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(url));
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
