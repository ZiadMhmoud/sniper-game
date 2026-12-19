// Offline-ish cache for the game's files (models, animations, sounds, the built JS/CSS).
// Stale-while-revalidate: the cached copy is served at once and refreshed in the background, so a changed file shows up one visit later.
// shortcut: no size limit or cleanup besides bumping VERSION; add eviction if the cache grows past what browsers allow.
const VERSION = 'sniper-v2';
addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
  await clients.claim();
})()));
addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('range')) return;
  if (request.mode === 'navigate' || url.pathname.endsWith('.html')) return;       // pages always come from the network
  e.respondWith((async () => {
    const cache = await caches.open(VERSION), hit = await cache.match(request);
    const net = fetch(request).then((res) => { if (res.ok && res.status === 200) cache.put(request, res.clone()); return res; });
    if (hit) { net.catch(() => {}); return hit; }
    return net;
  })());
});
