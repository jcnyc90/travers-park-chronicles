const CACHE_PREFIX = "tpc-pwa-";
let ACTIVE_CACHE = `${CACHE_PREFIX}1a-v1`;

async function loadManifest() {
  const res = await fetch("./asset-manifest.json", { cache: "no-store" });
  return res.json();
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    loadManifest()
      .then(async (manifest) => {
        ACTIVE_CACHE = `${CACHE_PREFIX}${manifest.buildVersion || "1a-v1"}`;
        const cache = await caches.open(ACTIVE_CACHE);
        await cache.addAll(manifest.core || ["./", "./index.html"]);
      })
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== ACTIVE_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const isNetworkFirst =
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".json") ||
    url.pathname.endsWith(".js");

  if (isNetworkFirst) {
    event.respondWith(
      fetch(event.request)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(ACTIVE_CACHE).then((c) => c.put(event.request, copy));
          }
          return resp;
        })
        .catch(() => caches.match(event.request))
    );
  } else {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((resp) => {
          if (resp && resp.status === 200) {
            const copy = resp.clone();
            caches.open(ACTIVE_CACHE).then((c) => c.put(event.request, copy));
          }
          return resp;
        });
      })
    );
  }
});
