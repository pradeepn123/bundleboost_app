// Service worker: adds ngrok-skip-browser-warning header to every request.
// This bypasses the ngrok interstitial in all contexts — including Shopify admin iframes —
// without needing third-party cookies (which Chrome blocks).

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // Only intercept requests to our own origin
  if (!req.url.startsWith(self.location.origin)) return;

  const headers = new Headers(req.headers);
  headers.set('ngrok-skip-browser-warning', '1');

  const modified = new Request(req, { headers });
  event.respondWith(
    fetch(modified).catch(() => fetch(req))
  );
});
