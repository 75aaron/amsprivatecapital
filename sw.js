/* AMS Private Capital · funcionamiento sin conexión */
const V = 'ams-v8';
const SHELL = ['./', 'index.html', 'backend.js', 'config.js', 'manifest.webmanifest', 'icon.svg', 'icon-512.png', 'icon-180.png', 'logos/advanced-micro-devices.svg', 'logos/alphabet.svg', 'logos/amazon.svg', 'logos/apple.svg', 'logos/asml.svg', 'logos/banco-bilbao-vizcaya-argentaria.svg', 'logos/blackrock.svg', 'logos/booking.svg', 'logos/broadcom.svg', 'logos/coca-cola.svg', 'logos/iberdrola.svg', 'logos/inditex.svg', 'logos/ishares.svg', 'logos/mastercard.svg', 'logos/mercadolibre.svg', 'logos/meta-platforms.svg', 'logos/microsoft.svg', 'logos/netflix.svg', 'logos/nike.svg', 'logos/nvidia.svg', 'logos/paypal.svg', 'logos/repsol.svg', 'logos/santander.svg', 'logos/taiwan-semiconductor.svg', 'logos/telefonica.svg', 'logos/tesla.svg', 'logos/vanguard.svg', 'logos/visa.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.hostname.endsWith('supabase.co')) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put('index.html', c)); return res; }).catch(() => caches.match('index.html')));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(caches.match(r).then(hit => { const net = fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => hit); return hit || net; }));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
});
