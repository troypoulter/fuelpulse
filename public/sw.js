const CACHE = "fuelpulse-shell-v2";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/brands/ampol.svg",
  "/brands/eg-ampol.svg",
  "/brands/bp.svg",
  "/brands/shell.svg",
  "/brands/coles.svg",
  "/brands/reddy.png",
  "/brands/seven-eleven.svg",
  "/brands/united.png",
  "/brands/metro.png",
  "/brands/liberty.png",
  "/brands/budget.png",
  "/brands/speedway.png",
  "/brands/costco.png",
  "/brands/mobil.svg",
  "/brands/puma.svg",
  "/brands/pearl.png",
  "/brands/vibe.svg",
  "/brands/caltex.svg",
  "/brands/enhance.png",
  "/brands/westside.png",
  "/brands/woolworths.svg",
  "/brands/everyday.svg",
  "/brands/independent.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => "focus" in client);
      if (existing) return existing.focus();
      return self.clients.openWindow("/");
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Keep snapshot freshness on the existing ETag/304 path.
  if (url.pathname.startsWith("/api/snapshot")) {
    event.respondWith(fetch(request));
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          void caches.open(CACHE).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/") || caches.match(request)),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetched;
    }),
  );
});
