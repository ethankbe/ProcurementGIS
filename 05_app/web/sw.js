/**
 * Map Tile Cache Service Worker
 * Caches external basemap tiles (OpenStreetMap & Esri ArcGIS) locally using
 * Cache Storage so revisited locations and zoom levels render instantaneously
 * without flashing white. Never intercepts /api/* or app shell assets.
 */
const TILE_CACHE = "wbw-map-tiles-v1";
const MAX_CACHED_TILES = 1500;
const TILE_HOSTS = new Set([
  "tile.openstreetmap.org",
  "a.tile.openstreetmap.org",
  "b.tile.openstreetmap.org",
  "c.tile.openstreetmap.org",
  "server.arcgisonline.com"
]);

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith("wbw-map-tiles-") && k !== TILE_CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function trimTileCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_CACHED_TILES) return;
    const excess = keys.length - MAX_CACHED_TILES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore storage quota / trim errors
  }
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (!TILE_HOSTS.has(url.hostname)) return;

  event.respondWith((async () => {
    const cache = await caches.open(TILE_CACHE);
    const cached = await cache.match(req);
    if (cached) return cached;

    try {
      const response = await fetch(req);
      if (response && (response.ok || response.type === "opaque")) {
        cache.put(req, response.clone()).then(() => {
          if (Math.random() < 0.05) trimTileCache(cache);
        }).catch(() => {});
      }
      return response;
    } catch (err) {
      throw err;
    }
  })());
});
