self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  // No offline caching per spec — always hit the network.
  event.respondWith(fetch(event.request));
});
