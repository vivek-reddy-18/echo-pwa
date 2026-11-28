const CACHE = 'lyra-shell-v11';
const ASSETS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];

function isStaticShellAsset(url) {
  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scopePath) ? './' + url.pathname.slice(scopePath.length) : url.pathname;
  return ASSETS.includes(rel);
}

async function safeCachePut(request, response) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response);
  } catch (e) {}
}

function fetchWithTimeout(request, ms) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  return fetch(request, { signal: ctrl.signal }).finally(() => clearTimeout(id));
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => (key.startsWith('echo-shell-') || key.startsWith('lyra-shell-')) && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const shellUrl = new URL('./index.html', self.registration.scope).href;
    event.respondWith(
      fetchWithTimeout(request, 4000)
        .then(response => {
          if (response.ok) event.waitUntil(safeCachePut(shellUrl, response.clone()));
          return response;
        })
        .catch(async () => {
          const cachedPage = (await caches.match(request, { ignoreSearch: true })) || (await caches.match(shellUrl));
          return cachedPage || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        })
    );
    return;
  }

  if (!isStaticShellAsset(url)) return;

  event.respondWith(
    caches.match(request).then(cached => {
      const fresh = fetch(request).then(response => {
        if (response.ok) event.waitUntil(safeCachePut(request, response.clone()));
        return response;
      }).catch(() => cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }));
      if (cached) {
        event.waitUntil(fresh);
        return cached;
      }
      return fresh;
    })
  );
});