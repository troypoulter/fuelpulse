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
  "/offline.html",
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
  "/brands/otr.svg",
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
  '<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fafafa"><title>Fuel Pulse — offline</title><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#fafafa;color:#0a0a0a;display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:1.5rem;text-align:center}main{max-width:20rem}.brand{font-weight:600;font-size:1.1rem;margin-bottom:.5rem}p{color:#525252;font-size:.9rem;line-height:1.45;margin:0}</style></head><body><main><p class="brand">Fuel Pulse</p><p>You are offline. Open the app again when you are back online — your last saved prices will be there.</p></main></body></html>';

const OFFLINE_UNAVAILABLE_HTML =
  '<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#fafafa"><title>Not available offline</title><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#fafafa;color:#0a0a0a;display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:1.5rem;text-align:center}main{max-width:22rem}.brand{font-weight:600;font-size:1.1rem;margin-bottom:.5rem}p{color:#525252;font-size:.9rem;line-height:1.45;margin:0 0 1rem}a{color:#0a0a0a;font-weight:500}</style></head><body><main><p class="brand">Fuel Pulse</p><p>This page is not available offline. Reconnect or open the map from your home screen.</p><p><a href="/">Back to map</a></p></main></body></html>';

function isAppShellPath(pathname) {
  return (
    pathname === "/" ||
    pathname === "/search" ||
    pathname.startsWith("/stations/")
  );
}

function shellDocumentRequest(origin) {
  return new Request(`${origin}/`);
}

async function putDocument(cache, url, response) {
  if (!response.ok) return;
  try {
    await cache.put(new Request(url.href), response.clone());
  } catch {
    // Ignore cache write failures (opaque/stream quirks).
  }
}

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

async function cachedShellDocument(origin) {
  const cache = await caches.open(CACHE);
  return (
    (await cache.match(shellDocumentRequest(origin))) ??
    (await cache.match("/"))
  );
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
          event.waitUntil(
            caches.open(CACHE).then((cache) => putDocument(cache, url, response)),
          );
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          const cached =
            (await cache.match(request)) ??
            (await cache.match(new Request(url.href)));
          if (cached) return cached;
          if (isAppShellPath(url.pathname)) {
            const shell = await cachedShellDocument(url.origin);
            if (shell) return shell;
            return new Response(OFFLINE_HTML, {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
          const offlinePage = await cache.match("/offline.html");
          if (offlinePage) {
            const body = await offlinePage.text();
            return new Response(body, {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
          return new Response(OFFLINE_UNAVAILABLE_HTML, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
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