// Tabian · guarda la app en el móvil para que abra al instante.
// Sirve lo guardado enseguida y descarga la versión nueva por detrás
// (los cambios se ven la siguiente vez que se abre la app).
const CACHE = 'tabian-v3';
const BASE = ['./', './index.html', './config.js', './manifest.json', './icono-180.png', './icono-192.png', './icono-512.png'];
const EXTERNOS = ['https://cdnjs.cloudflare.com/'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const propio = url.origin === self.location.origin;
  if (!propio && !EXTERNOS.some(x => req.url.startsWith(x))) return; // Google, Apps Script, etc.: siempre por red
  const clave = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(caches.open(CACHE).then(async c => {
    const guardado = await c.match(clave, { ignoreSearch: req.mode === 'navigate' });
    const red = fetch(req, { cache: 'no-cache' }).then(r => { if (r && r.ok) c.put(clave, r.clone()); return r; }).catch(() => guardado);
    if (guardado) { e.waitUntil(red); return guardado; }
    return red;
  }));
});
