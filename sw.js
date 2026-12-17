// French Coach service worker: everything (lessons + both Bibles) is stored so the app works with no internet.
const CACHE = 'french-coach-v9';
const CORE = ['./', 'index.html', 'styles.css', 'app.js', 'content.js', 'bible.js', 'locate.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
const BIBLE = ['bible/kjv.json', 'bible/martin.json'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    await Promise.allSettled(BIBLE.map(u => c.add(u))); // a failed Bible download must not block the install
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'cache-bible') e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(BIBLE.map(u => c.add(u))))); });

// Cache first (instant and offline), refreshing the copy in the background when online.
self.addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(r, {ignoreSearch: true});
    const net = fetch(r).then(res => { if (res && res.ok) cache.put(r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    return res || (r.mode === 'navigate' ? cache.match('index.html') : new Response('', {status: 504}));
  })());
});
