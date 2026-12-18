/**
 * CivicaX service worker: keeps the app usable when the signal drops in the valley.
 *
 * - App pages: saved on the first visit, so every screen opens offline afterwards.
 * - Flood risk and alerts: always fetched fresh when online; the last copy is shown when offline.
 *   It never invents data: with nothing saved yet, the app gets a clear "offline" error.
 * - Map tiles: saved as they are viewed (up to MAX_TILES), with a plain placeholder offline.
 *
 * Paths come from the registration scope, so the same file works at / and at /CivicaX/.
 * At build time vite.config.js fills in BUILD_ID and PRECACHE (see civicaxServiceWorker there).
 */

const BUILD_ID = 'dev';
const PRECACHE = [];

const BASE = new URL(self.registration.scope).pathname; // e.g. "/CivicaX/"
const SHELL_CACHE = `civicax-shell-${BUILD_ID}`;
const DATA_CACHE = 'civicax-data-v2';
const TILE_CACHE = 'civicax-tiles-v2';
const MAX_TILES = 1500;

const SHELL_FILES = [
  BASE,
  `${BASE}index.html`,
  `${BASE}manifest.json`,
  `${BASE}favicon.svg`,
  `${BASE}pwa-192x192.svg`,
  `${BASE}pwa-512x512.svg`,
  ...PRECACHE.map((file) => BASE + file),
];

const OFFLINE_TILE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#0f172a"/>' +
  '<text x="128" y="132" fill="#64748b" font-family="sans-serif" font-size="11" text-anchor="middle">Map offline</text></svg>';

// ─── Install: save the app so it opens without a connection ──────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // One missing file must not stop the rest from being saved
      Promise.all(SHELL_FILES.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

// ─── Activate: drop caches from older builds ──────────────────────────────────
self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, DATA_CACHE, TILE_CACHE];
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('civicax-') && !keep.includes(n)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// The app clears saved API data on sign-out, so the next person on a shared phone does not see it
self.addEventListener('message', (event) => {
  if (event.data?.type === 'CLEAR_DATA') event.waitUntil(caches.delete(DATA_CACHE));
});

// Reads worth having offline: flood risk, alerts, zones, safe zones, road closures, own SOS and notices
const LIVE_DATA = ['/emergency/', '/roads', '/stats/public', '/sos/mine', '/notifications'];
const isMapTile = (url) =>
  url.hostname.includes('tile.openstreetmap.org') ||
  url.hostname.includes('basemaps.cartocdn.com') ||
  url.hostname.includes('arcgisonline.com') ||
  url.hostname.includes('opentopomap.org');

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!url.protocol.startsWith('http')) return;

  // 1. Flood risk, alerts and road closures: network first, last saved copy when offline
  if (url.pathname.includes('/api/v1/') && LIVE_DATA.some((p) => url.pathname.includes(p))) {
    event.respondWith(networkFirst(request));
    return;
  }

  // 2. Map tiles: saved copy first (tiles rarely change), placeholder when offline
  if (isMapTile(url)) {
    event.respondWith(tileFirst(request));
    return;
  }

  // 3. Page loads: fresh page when online, saved app when offline (routing happens in the app)
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(`${BASE}index.html`)) || (await caches.match(BASE)) || Response.error())
    );
    return;
  }

  // 4. The app's own files and fonts: saved copy first. Built files have a hash in their
  //    name, so a saved copy is never out of date.
  const ownFile = url.origin === self.location.origin && url.pathname.startsWith(BASE);
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (ownFile || font) {
    event.respondWith(cacheFirst(request));
  }
  // Anything else (other API calls, sockets, uploads) goes straight to the network.
});

async function networkFirst(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const saved = await cache.match(request);
    if (saved) {
      const headers = new Headers(saved.headers);
      headers.set('X-CivicaX-Offline', 'cached');
      return new Response(saved.body, { status: saved.status, headers });
    }
    return new Response(JSON.stringify({ success: false, offline: true, error: 'You are offline and no saved copy is available yet.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'X-CivicaX-Offline': 'none' },
    });
  }
}

async function tileFirst(request) {
  const cache = await caches.open(TILE_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  try {
    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
      await cache.put(request, response.clone());
      trimTiles(cache);
    }
    return response;
  } catch {
    return new Response(OFFLINE_TILE_SVG, { headers: { 'Content-Type': 'image/svg+xml' } });
  }
}

async function trimTiles(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}
