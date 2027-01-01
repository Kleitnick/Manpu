const version = "70b489d8f85c2400", assets = ["app.js","forum-cyrillic-400-normal-YDQU7AAZ.woff2","forum-latin-400-normal-WSL4DR4A.woff2","poiret-one-cyrillic-400-normal-RUJDVFQ7.woff2","poiret-one-latin-400-normal-ELHZEE37.woff2","old-standard-tt-cyrillic-400-italic-35656PMN.woff2","old-standard-tt-latin-400-italic-R44KN4IK.woff2","cormorant-cyrillic-500-normal-6DF34OXL.woff2","cormorant-latin-500-normal-5KRPWGGU.woff2","philosopher-cyrillic-700-normal-JPCEEWIW.woff2","philosopher-latin-700-normal-37DF6A2H.woff2","oswald-cyrillic-500-normal-5PSZKCWN.woff2","oswald-latin-500-normal-7P2PFJSR.woff2","comfortaa-cyrillic-500-normal-P5HSLLCC.woff2","comfortaa-latin-500-normal-44PHLOQC.woff2","yeseva-one-cyrillic-400-normal-75NV4T3G.woff2","yeseva-one-latin-400-normal-J5RRMLDG.woff2","playfair-display-cyrillic-500-italic-QNRZVWTT.woff2","playfair-display-latin-500-italic-72CGLMVW.woff2","press-start-2p-cyrillic-400-normal-ME3D2YDR.woff2","press-start-2p-latin-400-normal-7CZDZFPI.woff2","marck-script-cyrillic-400-normal-6GDKWVGP.woff2","marck-script-latin-400-normal-XEQYS4G4.woff2","unbounded-cyrillic-wght-normal-TPAYEENN.woff2","unbounded-cyrillic-ext-wght-normal-UYPTQIBR.woff2","unbounded-latin-ext-wght-normal-QDKB6GXK.woff2","unbounded-vietnamese-wght-normal-ACSQ7J3I.woff2","unbounded-latin-wght-normal-AJT26JR2.woff2","unbounded-extra-wght-normal-JY3PKG6N.woff2","onest-latin-wght-normal-AHFA22FB.woff2","onest-cyrillic-wght-normal-J3KHMDPV.woff2","app.css","start.js","start.css","icon-180.png","icon-192.png","icon-512.png","index.html","shot.jpg","manifest.webmanifest","LICENSE.txt"]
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
