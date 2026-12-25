const CACHE_NAME = "samfxbook-shell-v2";
const APP_SHELL = "/";

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.add(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isPrivateOrDynamicRequest(request, url) {
  if (request.headers.has("authorization") || request.cache === "no-store") return true;
  return /\\/(auth|rest|functions|storage|realtime)\\/v1\\//.test(url.pathname)
    || url.pathname.startsWith("/api/");
}

function isStaticAsset(request) {
  return ["script", "style", "image", "font", "worker"].includes(request.destination);
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isPrivateOrDynamicRequest(request, url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(APP_SHELL, copy)));
        }
        return response;
      }).catch(async () => (await caches.match(request)) || (await caches.match(APP_SHELL)))
    );
    return;
  }

  if (!isStaticAsset(request)) return;

  // Stale-while-revalidate: serve cached assets immediately while refreshing them
  // in the background, so offline use works without pinning users to stale bundles.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    const network = fetch(request).then(response => {
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        event.waitUntil(cache.put(request, copy));
      }
      return response;
    });
    if (cached) {
      event.waitUntil(network.catch(() => undefined));
      return cached;
    }
    return network;
  })());
});
