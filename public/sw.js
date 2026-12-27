const CACHE = "fuelpulse-shell-__FUELPULSE_SW_CACHE_VERSION__";
const MAP_CACHE = "fuelpulse-map-__FUELPULSE_SW_CACHE_VERSION__";
const MAP_TILE_MAX = 420;

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/apple-touch-icon.png",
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

const OFFLINE_HTML =
  "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Fuel Pulse offline</title></head><body><p>You are offline. Reconnect to load Fuel Pulse.</p></body></html>";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((entry) => cache.add(entry))))
      .then(() => self.skipWaiting()),
  );
});

async function trimMapCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAP_TILE_MAX) return;
  const extra = keys.length - MAP_TILE_MAX;
  for (let index = 0; index < extra; index += 1) {
    await cache.delete(keys[index]);
  }
}

async function mapCacheFirst(request) {
  const cache = await caches.open(MAP_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    void cache.put(request, response.clone()).then(() => trimMapCache(cache));
  }
  return response;
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE && key !== MAP_CACHE)
            .map((key) => caches.delete(key)),
        ),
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
  if (url.hostname === "tiles.openfreemap.org") {
    event.respondWith(mapCacheFirst(request));
    return;
  }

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
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE).then((cache) => cache.put(url.pathname, copy)),
            );
          }
          return response;
        })
        .catch(async () => {
          const cachedRequest = await caches.match(request);
          if (cachedRequest) return cachedRequest;
          const cachedPath = await caches.match(url.pathname);
          if (cachedPath) return cachedPath;
          const cachedHome = await caches.match("/");
          if (cachedHome) return cachedHome;
          return new Response(OFFLINE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html" },
          });
        }),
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
      // Runtime cache covers hashed /assets chunks, including the lazy
      // postcode dataset used for offline suburb search.
      return cached || fetched;
    }),
  );
});