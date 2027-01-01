// Answers for the page from a copy kept on the device. pages.mjs writes two lines above this: VERSION, and FILES with
// the checksum of every file, so that a copy is never put together from two versions.

const OURS = 'cubing-trainer '; // other pages of the same address have caches of their own
const CACHE = OURS + VERSION;

async function keep() {
  const cache = await caches.open(CACHE);
  const one = async ([file, integrity]) => {
    const response = await fetch(`${file}?${VERSION}`, { integrity, cache: 'no-store' });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    await cache.put(file, response);
  };
  await Promise.all(Object.entries(FILES).map(one));
}

async function clean() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(OURS) && name !== CACHE).map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function answer(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request, { ignoreSearch: true });
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(keep()));
self.addEventListener('activate', (event) => event.waitUntil(clean()));
// The page says when a new version disturbs nobody.
self.addEventListener('message', ({ data }) => data === 'take over' && self.skipWaiting());
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) event.respondWith(answer(request));
});
