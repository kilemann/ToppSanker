// ToppSanker service worker: appen, toppene og kart du har sett, virker uten dekning.
const V = '1.4.1';
const SKALL = `toppsanker-skall-${V}`, DATA = 'toppsanker-data', FLISER = 'toppsanker-fliser';
const MAKS_FLISER = 2500;
const FILER = ['./', `css/app.css?v=${V}`, `css/skins.css?v=${V}`, ...['app', 'logikk', 'lager', 'github', 'del', 'skins', 'version'].map((f) => `js/${f}.js?v=${V}`),
  'vendor/leaflet.js', 'vendor/leaflet.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon.svg',
  ...['overpass-latin-400', 'overpass-latin-600', 'overpass-latin-800', 'chakra-petch-latin-400', 'chakra-petch-latin-600', 'chakra-petch-latin-700', 'alegreya-latin-400', 'alegreya-latin-800',
    'jost-latin-400', 'jost-latin-600', 'comic-neue-latin-400', 'comic-neue-latin-700'].map((f) => `fonts/${f}-normal.woff2`)];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(SKALL)).addAll(FILER.map((f) => new Request(f, { cache: 'reload' })));
  await (await caches.open(DATA)).add(new Request('data/topper.json', { cache: 'reload' }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('toppsanker-') && ![SKALL, DATA, FLISER].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

async function side(req) {
  const lagret = await (await caches.open(SKALL)).match('./');
  if (!lagret) return fetch(req);
  // Svak dekning på toppen: ikke vent mer enn 3 sekunder på nettet
  const nett = fetch(req).then((r) => (r.ok ? r : lagret)).catch(() => lagret);
  return Promise.race([nett, new Promise((ok) => setTimeout(() => ok(lagret), 3000))]);
}
async function topper(e) {
  const c = await caches.open(DATA), lagret = await c.match('data/topper.json');
  const nett = fetch(e.request, { cache: 'no-cache' }).then(async (r) => { if (r.ok) await c.put('data/topper.json', r.clone()); return r; });
  if (!lagret) return nett;
  e.waitUntil(nett.catch(() => {}));
  return lagret;
}
let nyeFliser = 0;
async function flis(e) {
  const c = await caches.open(FLISER), lagret = await c.match(e.request.url);
  if (lagret) return lagret;
  let r;
  try { r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' }); } catch { return fetch(e.request); }
  if (r.ok) {
    e.waitUntil((async () => {
      await c.put(e.request.url, r.clone());
      if (++nyeFliser % 100 === 0) { const k = await c.keys(); for (const x of k.slice(0, Math.max(0, k.length - MAKS_FLISER))) await c.delete(x); }
    })().catch(() => {}));
    return r.clone();
  }
  return fetch(e.request);
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.hostname === 'cache.kartverket.no') { e.respondWith(flis(e)); return; }
  if (u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') { e.respondWith(side(e.request)); return; }
  if (u.pathname.endsWith('/data/topper.json')) { e.respondWith(topper(e)); return; }
  e.respondWith(caches.open(SKALL).then((c) => c.match(e.request)).then((r) => r || fetch(e.request)));
});
