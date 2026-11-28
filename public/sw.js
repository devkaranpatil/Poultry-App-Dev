// Kukkut's service worker: makes the app installable and lets it open without a connection.
// - Pages: network first, falling back to the saved app shell, so the workspace and the farm draft (kept in the
//   browser's own storage) open offline.
// - Hashed build files (/assets/*): cache first; their names change with every build, so they never go stale.
// - Images, icons, fonts and 3D models: cache first once seen.
// It handles same-origin GET requests only: API calls (another origin, and signed in) are never cached here.
const VERSION = 'kukkut-v1';
const SHELL = `${VERSION}-shell`;
const STATIC = `${VERSION}-static`;
const STATIC_LIMIT = 150;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png']))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, limit) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}

async function networkFirstPage(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(SHELL);
      await cache.put('/', response.clone());
    }
    return response;
  } catch {
    return (await caches.match('/')) || Response.error();
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(STATIC);
    await cache.put(request, response.clone());
    void trim(STATIC, STATIC_LIMIT);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (/^\/(assets|icons|images|models|fonts)\//.test(url.pathname) || url.pathname === '/favicon.svg') {
    event.respondWith(cacheFirst(request));
  }
});
