// Portfolio service worker. This file lives in /portfolio/ on purpose:
// its maximum scope is /school-hub/portfolio/, so it cannot control SchoolHub.
const CACHE = "tik-avodot-v1";
const SCOPE_PATH = "/school-hub/portfolio/";
const ASSETS = [
  SCOPE_PATH,
  SCOPE_PATH + "index.html",
  SCOPE_PATH + "styles.css",
  SCOPE_PATH + "app.js",
  SCOPE_PATH + "db.js",
  SCOPE_PATH + "manifest.json",
  SCOPE_PATH + "favicon-32.png",
  SCOPE_PATH + "icon-192.png",
  SCOPE_PATH + "icon-512.png",
  SCOPE_PATH + "icon-maskable-512.png",
  SCOPE_PATH + "apple-touch-icon.png",
  SCOPE_PATH + "assets/schoolhub-cover.jpg",
  SCOPE_PATH + "fonts/Assistant-VariableFont_wght.ttf",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("tik-avodot-") && key !== CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE_PATH)) return;
  if (url.pathname.endsWith("/sw.js")) return;

  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok && fresh.type === "basic") {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      return (
        (await caches.match(SCOPE_PATH + "index.html")) ||
        (await caches.match(SCOPE_PATH)) ||
        Promise.reject(err)
      );
    }
    throw err;
  }
}
