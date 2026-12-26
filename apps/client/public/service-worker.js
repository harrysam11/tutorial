const CACHE_NAME = "samfxbook-shell-v3";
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
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("samfxbook-") && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isPrivateOrDynamicRequest(request, url) {
  if (request.headers.has("authorization") || request.cache === "no-store") return true;
  return /\/(auth|rest|functions|storage|realtime)\/v1\//.test(url.pathname)
    || url.pathname.startsWith("/api/");
}

function isStaticAsset(request) {
  return ["script", "style", "image", "font", "worker"].includes(request.destination);
}

function cacheSuccessfulResponse(request, response) {
  if (!response.ok || response.type !== "basic") return Promise.resolve(response);
  return caches.open(CACHE_NAME)
    .then(cache => cache.put(request, response.clone()))
    .then(() => response);
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || isPrivateOrDynamicRequest(request, url)) return;

  if (request.mode === "navigate") {
    const network = fetch(request).then(response => cacheSuccessfulResponse(APP_SHELL, response));
    event.waitUntil(network.then(() => undefined, () => undefined));
    event.respondWith(network.catch(async () => (await caches.match(request)) || (await caches.match(APP_SHELL))));
    return;
  }

  if (!isStaticAsset(request)) return;

  // Network-first keeps deployed bundles current; cached assets are the offline fallback.
  const network = fetch(request).then(response => cacheSuccessfulResponse(request, response));
  event.waitUntil(network.then(() => undefined, () => undefined));
  event.respondWith(network.catch(async () => {
    const cached = await caches.match(request);
    return cached || Response.error();
  }));
});
