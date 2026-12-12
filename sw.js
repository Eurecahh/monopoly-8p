const version = 'a1ac550aa119143e'
const files = ["assets/index-DBREX4ur.css","assets/index-caoLThaZ.js","assets/mqtt.esm-BbOCjl7P.js","dice-180.png","dice-192.png","dice-512.png","index.html","manifest.webmanifest"]
const prefix = 'monopoly-8p:' + self.registration.scope
const cacheName = prefix + version

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(files.map(path => new Request(path, { cache: 'reload' })))
  ))
})

// Keep the current version until all games using it have closed.
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const path = request.url.slice(self.registration.scope.length).split('?')[0] || 'index.html'
  if (!files.includes(path)) return
  event.respondWith(caches.open(cacheName).then(cache => cache.match(path)).then(hit => hit || fetch(request)))
})
