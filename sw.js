/* Peter's London Food Map: offline support.
   Page, data, map program and font are kept so the list works with no signal.
   Map tiles you have viewed are kept too (up to MAX_TILES, oldest dropped first). */
const VERSION = 'b60b8930da';
const CORE = 'lfm-core-' + VERSION;
const TILES = 'lfm-tiles-v1';
const MAX_TILES = 400;
const CORE_FILES = ['./', 'index.html', 'lib/leaflet.css', 'lib/MarkerCluster.css', 'lib/leaflet.js',
  'lib/leaflet.markercluster.js', 'fonts/inter-latin-wght-normal.woff2', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(CORE_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CORE && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function trimTiles() {
  const c = await caches.open(TILES); const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}
function timeout(ms) { return new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms)); }

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Map tiles: saved copy first, network if missing
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { c.put(req, res.clone()); trimTiles(); }
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // The page itself: try the network (so updates arrive), fall back to the saved copy if slow or offline
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html')) {
    e.respondWith((async () => {
      const c = await caches.open(CORE);
      try {
        const res = await Promise.race([fetch(req), timeout(4000)]);
        if (res.ok) c.put('index.html', res.clone());
        return res;
      } catch (err) {
        return (await c.match('index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }
  // Everything else on the site: saved copy straight away, refreshed in the background
  e.respondWith(caches.open(CORE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
