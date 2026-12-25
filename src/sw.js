/* Keeps the whole app on the device. The build fills in the version and the list of files. */
const VERSION = '__VERSION__', CACHE = `studio-${VERSION}`, FILES = __FILES__;
const KEEP = 'kept-models', ONCE = /(\/models\/[\w-]+\.(json|bin)|\.wasm)$/;
const SERVER = /^\/(mcp|studio|bridge|gateway|llm|mcp-out|dav|dav-out)(\/|$)/;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('studio-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'take-over') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || SERVER.test(url.pathname) || !url.href.startsWith(self.registration.scope)) return;
  // Large files that not everyone needs come once, when they are first used, and then stay.
  if (ONCE.test(url.pathname)) { e.respondWith(caches.open(KEEP).then(async (cache) => { const had = await cache.match(e.request); if (had) return had; const r = await fetch(e.request); if (r.ok) await cache.put(e.request, r.clone()).catch(() => {}); return r; })); return; }
  const page = e.request.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(page ? './index.html' : e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
