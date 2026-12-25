/* Workloop service worker (hand-written, no dependencies).
 * - /_next/static/*: cache first (file names change with every release).
 * - Page navigations: network first; offline falls back to the cached page, then to any cached app shell.
 * - /api/*: never cached, except GET /api/v1/files/<id> (images and thumbnails, cached by id).
 * - Other origins: not touched.
 * - On localhost nothing is cached and old caches are cleared, so a dev server
 *   never serves stale code (push still works).
 */
const VERSION = "v1";
const STATIC = `wl-static-${VERSION}`;
const PAGES = `wl-pages-${VERSION}`;
const FILES = `wl-files-${VERSION}`;
const SHELL_ROUTES = ["/my-work", "/projects", "/inbox"];
const MAX_FILES = 300;
const MAX_PAGES = 60;
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(self.location.hostname);

self.addEventListener("install", (event) => {
  if (LOCAL) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => Promise.all(SHELL_ROUTES.map((r) => c.add(new Request(r, { credentials: "same-origin" })).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("wl-") && (LOCAL || ![STATIC, PAGES, FILES].includes(k))).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request, cacheName, key) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key ?? request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok || res.type === "opaque" || res.type === "opaqueredirect") {
    cache.put(key ?? request, res.clone()).then(() => cacheName === FILES && trim(FILES, MAX_FILES)).catch(() => {});
  }
  return res;
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGES);
  const url = new URL(request.url);
  const key = url.origin + url.pathname;
  try {
    const res = await fetch(request);
    if (res.ok && res.type === "basic" && (res.headers.get("content-type") || "").includes("text/html")) {
      cache.put(key, res.clone()).then(() => trim(PAGES, MAX_PAGES)).catch(() => {});
    }
    return res;
  } catch (err) {
    const hit = (await cache.match(key)) || (await cache.match(url.origin + "/my-work"));
    if (hit) return hit;
    for (const r of SHELL_ROUTES) {
      const any = await cache.match(url.origin + r);
      if (any) return any;
    }
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (LOCAL || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }
  if (url.pathname.startsWith("/api/")) {
    // Stored files are immutable by id; everything else in the API is always live.
    const m = url.pathname.match(/^\/api\/v1\/files\/([0-9a-f-]{36})$/i);
    if (m) {
      const key = `${url.origin}/api/v1/files/${m[1].toLowerCase()}${url.searchParams.get("thumb") ? "?thumb=1" : ""}`;
      event.respondWith(cacheFirst(request, FILES, key));
    }
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
  }
});

self.addEventListener("message", (event) => {
  // Sign-out clears cached pages and files so the next person on this device sees nothing.
  if (event.data && event.data.type === "workloop:clear") {
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(FILES)]));
  }
});
