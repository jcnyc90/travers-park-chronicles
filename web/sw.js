importScripts("./release-version.js");

const SCOPE = self.registration.scope;
const CACHE_PREFIX = "tpc-pwa-";
const ACTIVE_CACHE = `${CACHE_PREFIX}${self.TPC_RELEASE}`;
const MANIFEST = new URL("asset-manifest.json", SCOPE).href;
const INDEX = new URL("index.html", SCOPE).href;

async function matchesRelease(response, expected) {
  if (!response.ok || !expected) return false;
  const bytes = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return actual === expected;
}

async function installRelease() {
  const response = await fetch(MANIFEST, { cache: "no-store" });
  if (!response.ok) throw new Error("Release manifest unavailable");
  const manifest = await response.clone().json();
  if (manifest.buildVersion !== self.TPC_RELEASE) throw new Error("Release is still publishing");

  const cache = await caches.open(ACTIVE_CACHE);
  try {
    for (const [path, expected] of Object.entries(manifest.checksums)) {
      const url = new URL(path, SCOPE);
      const asset = await fetch(url, { cache: "reload" });
      if (!(await matchesRelease(asset, expected))) throw new Error(`Release asset unavailable: ${path}`);
      await cache.put(url, asset);
    }
    await cache.put(MANIFEST, response);
  } catch (error) {
    await caches.delete(ACTIVE_CACHE);
    throw error;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(installRelease());
});

self.addEventListener("message", (event) => {
  if (event.data === "ACTIVATE_RELEASE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(ACTIVE_CACHE);
    if (!(await cache.match(MANIFEST))) throw new Error("Release is incomplete");
    // Activation occurs after a completed install. Keep this revision independent of the previous one.
    for (const key of await caches.keys()) {
      if (key.startsWith(CACHE_PREFIX) && key !== ACTIVE_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

let release;
async function getRelease(cache) {
  release ??= (await cache.match(MANIFEST))?.json();
  return release;
}

async function serveReleaseAsset(request) {
  const url = new URL(request.url);
  const key = url.href === SCOPE || (request.mode === "navigate" && url.pathname === new URL(SCOPE).pathname)
    ? INDEX : url.origin + url.pathname;
  const cache = await caches.open(ACTIVE_CACHE);
  const manifest = await getRelease(cache);
  const relative = `./${key.slice(SCOPE.length)}`;
  const expected = manifest?.checksums[relative];
  if (!expected && key !== MANIFEST) return fetch(request);

  const cached = await cache.match(key);
  const networkFirst = key === INDEX || key === MANIFEST || relative.startsWith("./data/");
  if (cached && !networkFirst) return cached;
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (key === MANIFEST) {
      if (response.ok && (await response.clone().json()).buildVersion === self.TPC_RELEASE) return response;
    } else if (await matchesRelease(response, expected)) {
      return response;
    }
  } catch {
    // The installed revision is available during network failures and partial deploys.
  }
  return cached || new Response("This release asset is unavailable.", { status: 503 });
}

self.addEventListener("fetch", (event) => {
  if (event.request.method === "GET" && event.request.url.startsWith(SCOPE)) {
    event.respondWith(serveReleaseAsset(event.request));
  }
});
