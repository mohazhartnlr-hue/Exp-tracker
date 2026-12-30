/* My Expenses — Offline-first Service Worker (Network-First for instant GitHub Pages updates) */
const CACHE_NAME = "my-expenses-v5";
const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./app.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/theme.js",
  "./js/icons.js",
  "./js/store.js",
  "./js/charts.js",
  "./js/home.js",
  "./js/app.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first: always gets latest GitHub Pages deploy when online,
  // seamlessly falls back to cache when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then(
          (cached) => cached || (req.mode === "navigate" ? caches.match("./app.html") : undefined)
        )
      )
  );
});
