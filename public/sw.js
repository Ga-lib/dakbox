// Shows notifications. It does not cache anything, so the app is always the newest version.
self.addEventListener("push", (event) => {
  const note = event.data.json();
  event.waitUntil(self.registration.showNotification(note.title, {
    body: note.body, icon: "/icon-192.png", badge: "/badge-96.png", data: { url: note.url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    for (const client of windows) {
      if ("navigate" in client) {
        await client.navigate(url).catch(() => {});
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
