// Cache only bundled resources. Neither media nor API responses enter Cache Storage.
const prefix = 'manpu-' + self.registration.scope + '-'
const key = prefix + version
const root = self.registration.scope
self.addEventListener('install', event => event.waitUntil(
  caches.open(key).then(cache => cache.addAll(assets.map(name => new Request(root + name, { cache: 'reload' }))))
))
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith(prefix) && k !== key).map(k => caches.delete(k))))
))
self.addEventListener('fetch', event => {
  const url = event.request.url
  if (event.request.method !== 'GET' || !url.startsWith(root)) return
  const name = url.slice(root.length) || 'index.html'
  if (assets.includes(name)) event.respondWith(caches.open(key).then(async cache => (await cache.match(root + name)) || fetch(event.request)))
})
