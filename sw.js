/* AMS Private Capital · funcionamiento sin conexión
   Página y código: primero la red (máx. 3,5 s) y, si no llega, la copia guardada.
   Logos, fuentes e iconos: la copia guardada (no cambian). */
const V = 'ams-v15';
const CORE = ['./', 'index.html', 'backend.js', 'config.js', 'manifest.webmanifest'];
const STATIC = ['icon.svg', 'icon-512.png', 'icon-180.png',
  'fonts/inter-latin.woff2', 'fonts/inter-latin-ext.woff2', 'fonts/intertight-latin.woff2', 'fonts/intertight-latin-ext.woff2', 'fonts/mono-latin.woff2',
  'logos/advanced-micro-devices.svg', 'logos/alphabet.svg', 'logos/amazon.svg', 'logos/apple.svg', 'logos/asml.svg', 'logos/banco-bilbao-vizcaya-argentaria.svg', 'logos/blackrock.svg', 'logos/booking.svg', 'logos/broadcom.svg', 'logos/coca-cola.svg', 'logos/iberdrola.svg', 'logos/inditex.svg', 'logos/ishares.svg', 'logos/mastercard.svg', 'logos/mercadolibre.svg', 'logos/meta-platforms.svg', 'logos/microsoft.svg', 'logos/netflix.svg', 'logos/nike.svg', 'logos/nvidia.svg', 'logos/paypal.svg', 'logos/repsol.svg', 'logos/santander.svg', 'logos/taiwan-semiconductor.svg', 'logos/telefonica.svg', 'logos/tesla.svg', 'logos/vanguard.svg', 'logos/visa.svg'];

/* Safari no muestra una página servida con redirecciones desde el service worker */
const clean = res => (res && res.redirected) ? res.blob().then(b => new Response(b, { status: res.status, statusText: res.statusText, headers: res.headers })) : Promise.resolve(res);
const put = (key, res) => { if (res && res.ok && res.type === 'basic') { const c = res.clone(); caches.open(V).then(x => x.put(key, c)).catch(() => {}); } };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all([...CORE, ...STATIC].map(u => fetch(u, { cache: 'reload' }).then(r => r.ok ? clean(r).then(x => c.put(u, x)) : null).catch(() => null))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});

/* Red con límite de tiempo; si falla o tarda, la copia guardada (y la red sigue actualizándola) */
function netFirst(req, key, ms, page) {
  return new Promise(resolve => {
    let done = false;
    const fromCache = () => caches.match(key, { ignoreSearch: true }).then(hit => hit || (page ? caches.match('./') : undefined));
    const net = fetch(req).then(clean).then(res => { put(key, res); return res; });
    const t = setTimeout(() => fromCache().then(hit => { if (!done && hit) { done = true; resolve(hit); } }), ms);
    net.then(res => { if (!done) { done = true; clearTimeout(t); resolve(res); } })
      .catch(() => fromCache().then(hit => { if (!done) { done = true; clearTimeout(t); resolve(hit || new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); } }));
  });
}

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.hostname.endsWith('supabase.co')) return;
  if (r.mode === 'navigate') { e.respondWith(netFirst(r, 'index.html', 3500, true)); return; }
  if (u.origin === location.origin) {
    if (/\/(logos|fonts)\/|icon[-\w]*\.(svg|png)$/.test(u.pathname)) {
      e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => hit || fetch(r).then(res => { put(r, res); return res; })));
    } else {
      e.respondWith(netFirst(r, r, 3500));
    }
    return;
  }
  /* librería de la nube (solo modo nube). Las cotizaciones y todo lo demás van siempre a la red, sin caché */
  if (u.hostname !== 'cdn.jsdelivr.net') return;
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
});
