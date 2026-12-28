// Ren logikk uten nettleser-avhengigheter, så den kan testes i Node.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const KAT = { t: 'Topp', u: 'Utsiktspunkt' };
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-zæøå0-9]/g, '');

/** Avstand i meter mellom to { lat, lon }. */
export function avstand(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}
export const avstandTekst = (m) => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} km`);
export const hoydeTekst = (p) => (p.moh == null ? '' : `${p.ca ? 'ca. ' : ''}${p.moh} moh.`);
export const navnFor = (p) => p.navn || KAT[p.kat] || 'Topp';

/** Radene i data/topper.json -> objekter. */
export function lesTopper(j) {
  return j.punkter.map(([id, navn, kat, lat, lon, moh, ca, k, sti]) => ({ id, navn, kat, lat, lon, moh, ca: !!ca, sti: sti === undefined ? null : !!sti, kommune: j.kommuner[k] || '' }));
}

/** Nærmeste punkter innen maks meter, nærmest først. */
export function naermeste(pos, punkter, maks = 1500, antall = 6) {
  const dLat = maks / 111000, dLon = dLat / Math.cos((pos.lat * Math.PI) / 180);
  return punkter
    .filter((p) => Math.abs(p.lat - pos.lat) <= dLat && Math.abs(p.lon - pos.lon) <= dLon)
    .map((p) => ({ p, m: avstand(pos, p) }))
    .filter((x) => x.m <= maks)
    .sort((a, b) => a.m - b.m)
    .slice(0, antall);
}

export function sok(punkter, q, maks = 25) {
  const n = norm(q);
  if (n.length < 2) return [];
  return punkter
    .filter((p) => norm(p.navn).includes(n))
    .sort((a, b) => (norm(b.navn).startsWith(n) - norm(a.navn).startsWith(n)) || (b.moh || 0) - (a.moh || 0))
    .slice(0, maks);
}

/** Himmelretning fra a til b: «nordøst» osv. */
export function retning(a, b) {
  const x = (b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), y = b.lat - a.lat;
  return ['nord', 'nordøst', 'øst', 'sørøst', 'sør', 'sørvest', 'vest', 'nordvest'][Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) / 45) % 8];
}

/**
 * Turforslag innen radius (meter i luftlinje) fra pos: punkter uten tur, og ikke tett inntil et logget punkt.
 * Egne punkter og punkter med sti kommer først. Rekkefølgen ellers er tilfeldig, men fast for samme frø.
 */
export function foreslaa(pos, punkter, perTopp, { radius = 4000, kat = '', froe = '' } = {}) {
  const naer = naermeste(pos, punkter, radius + 150, Infinity), logget = naer.filter((x) => perTopp.has(x.p.id));
  const tall = (id) => { let h = 2166136261; for (const c of froe + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
  return naer
    .filter(({ p, m }) => m <= radius && !perTopp.has(p.id) && (!kat || p.kat === kat) && !logget.some((l) => avstand(l.p, p) < 150))
    .map((x) => ({ ...x, god: !!(x.p.egen || x.p.sti), nr: tall(x.p.id) }))
    .sort((a, b) => b.god - a.god || a.nr - b.nr);
}

/* ---------- Turer ---------- */
export const levende = (liste) => liste.filter((x) => !x.slettet);
export const nyId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export function iDag(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function datoTekst(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
}
/** Kopi av toppen som lagres i turen, så turen overlever at kartdataene endres. */
export const avtrykk = (p) => ({ id: p.id, navn: navnFor(p), kat: p.kat, lat: p.lat, lon: p.lon, moh: p.moh ?? null, ca: !!p.ca, kommune: p.kommune || '' });

/**
 * Kobler turer til punkter. Finnes ikke punktet lenger, brukes et punkt med samme navn innen 400 m,
 * ellers lages punktet fra kopien i turen. Gir { perTopp: Map(id -> turer, nyeste først), ekstra: [punkter] }.
 */
export function kobleTurer(turer, punkter) {
  const finnes = new Map(punkter.map((p) => [p.id, p]));
  const flyttet = new Map(), perTopp = new Map(), ekstra = [];
  for (const t of levende(turer)) {
    let id = t.topp.id;
    if (!finnes.has(id)) {
      if (!flyttet.has(id)) {
        const lik = naermeste(t.topp, punkter, 400, 50).find((x) => norm(x.p.navn) === norm(t.topp.navn));
        if (!lik) { ekstra.push({ ...t.topp }); }
        flyttet.set(id, lik ? lik.p.id : id);
      }
      id = flyttet.get(id);
    }
    if (!perTopp.has(id)) perTopp.set(id, []);
    perTopp.get(id).push(t);
  }
  for (const l of perTopp.values()) l.sort((a, b) => b.dato.localeCompare(a.dato) || b.endret - a.endret);
  return { perTopp, ekstra };
}

/* ---------- Lagring og fletting ---------- */
export const tomData = () => ({ versjon: 1, turer: [], punkter: [] });
export function gyldigData(d) {
  return !!d && Array.isArray(d.turer) && Array.isArray(d.punkter)
    && d.turer.every((t) => t && typeof t.id === 'string' && (t.slettet || (/^\d{4}-\d\d-\d\d$/.test(t.dato) && t.topp && typeof t.topp.id === 'string' && Number.isFinite(t.topp.lat) && Number.isFinite(t.topp.lon))))
    && d.punkter.every((p) => p && typeof p.id === 'string' && (p.slettet || (Number.isFinite(p.lat) && Number.isFinite(p.lon))));
}

const PRIVAT = ['med', 'bilder'];
/** Det som skrives til GitHub: uten turfølge og bilder, og bare id for slettede. */
export function tilOffentlig(d) {
  const rens = (x) => {
    if (x.slettet) return { id: x.id, slettet: true, endret: x.endret };
    const y = { ...x };
    for (const k of PRIVAT) delete y[k];
    return y;
  };
  const sorter = (l) => l.map(rens).sort((a, b) => (a.id < b.id ? -1 : 1));
  return { versjon: 1, turer: sorter(d.turer), punkter: sorter(d.punkter) };
}

/** Fletter to datasett per id. Sist endret vinner. Private felt beholdes hvis den andre siden mangler dem. */
export function flett(lokal, annen) {
  const en = (a, b) => {
    const m = new Map(a.map((x) => [x.id, x]));
    for (const y of b) {
      const x = m.get(y.id);
      if (!x) { m.set(y.id, y); continue; }
      const [ny, gammel] = (y.endret || 0) > (x.endret || 0) ? [y, x] : [x, y];
      const ut = { ...ny };
      if (!ut.slettet) for (const k of PRIVAT) if (ut[k] === undefined && gammel[k] !== undefined) ut[k] = gammel[k];
      m.set(y.id, ut);
    }
    return [...m.values()];
  };
  return { versjon: 1, turer: en(lokal.turer, annen.turer), punkter: en(lokal.punkter, annen.punkter) };
}

/* ---------- Statistikk ---------- */
export function statistikk(turer, punkter) {
  const { perTopp, ekstra } = kobleTurer(turer, punkter);
  const alle = new Map([...punkter, ...ekstra].map((p) => [p.id, p]));
  const besokt = [...perTopp].map(([id, l]) => ({ p: alle.get(id), n: l.length, siste: l[0].dato }));
  const lev = levende(turer);
  const perAar = new Map();
  for (const t of lev) perAar.set(t.dato.slice(0, 4), (perAar.get(t.dato.slice(0, 4)) || 0) + 1);
  const aar = [...perAar.keys()].map(Number);
  const aarliste = aar.length ? Array.from({ length: Math.max(...aar) - Math.min(...aar) + 1 }, (_, i) => Math.min(...aar) + i).map((a) => [a, perAar.get(String(a)) || 0]) : [];
  const kommuner = new Map();
  for (const p of punkter) {
    if (p.kat !== 't' || !p.kommune) continue;
    const k = kommuner.get(p.kommune) || { alle: 0, besokt: 0 };
    k.alle++; if (perTopp.has(p.id)) k.besokt++;
    kommuner.set(p.kommune, k);
  }
  const topper = besokt.filter((b) => b.p.kat === 't');
  const sum = (felt) => (lev.some((t) => t[felt] != null) ? lev.reduce((n, t) => n + (t[felt] || 0), 0) : null);
  const sisteAar = aar.length ? String(Math.max(...aar)) : '';
  return {
    km: sum('km'), stigning: sum('stigning'), sisteAar,
    maaneder: Array.from({ length: 12 }, (_, m) => lev.filter((t) => t.dato.startsWith(`${sisteAar}-${String(m + 1).padStart(2, '0')}`)).length),
    turer: lev.length,
    topper: topper.length,
    utsikt: besokt.length - topper.length,
    hoyest: besokt.filter((b) => b.p.moh != null).sort((a, b) => b.p.moh - a.p.moh).slice(0, 10),
    oftest: besokt.filter((b) => b.n > 1).sort((a, b) => b.n - a.n).slice(0, 5),
    aarliste,
    kommuner: [...kommuner].filter(([, k]) => k.besokt).sort((a, b) => b[1].besokt - a[1].besokt),
  };
}

/** Varde som vokser: tre steiner etter første tur, én til per ny tur, høyst seks. */
export function vardeSvg(n) {
  const bredder = [26, 22, 18, 14, 11, 7].slice(0, Math.max(3, Math.min(6, n + 2)));
  const s = bredder.map((b, i) => `<rect x="${15 - b / 2}" y="${(28 - i * 5.1).toFixed(1)}" width="${b}" height="4.7" rx="2.2"/>`).join('');
  return `<svg class="varde" viewBox="0 0 30 34" aria-hidden="true">${s}</svg>`;
}

/** Øynene på terningen som [kolonne, rad] i et rutenett fra 0 til 2. */
export const OYNE = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
/** Terningen i 3D, i en rute på 36 x 36: hele kroppen (siden), toppflata, og fronten som [x, y, bredde, hjørne]. */
export const TERNING = {
  kropp: 'M2 14V29A5 5 0 0 0 7 34H22A5 5 0 0 0 25.54 32.54L32.54 25.54A5 5 0 0 0 34 22V7A5 5 0 0 0 29 2H14A5 5 0 0 0 10.46 3.46L3.46 10.46A5 5 0 0 0 2 14Z',
  topp: 'M3.46 10.46L10.46 3.46A5 5 0 0 1 14 2H29A5 5 0 0 1 32.54 3.46L25.54 10.46A5 5 0 0 0 22 9H7A5 5 0 0 0 3.46 10.46Z',
  front: [2, 9, 25, 5],
  oye: ([kol, rad]) => [7.7 + kol * 6.8, 14.7 + rad * 6.8],
};
/** Bare fronten har øyne, så kastet ikke kan leses feil. */
export function terningSvg(n) {
  const [x, y, b, r] = TERNING.front, rute = `x="${x}" y="${y}" width="${b}" height="${b}" rx="${r}"`;
  const oyne = OYNE[n].map(TERNING.oye);
  return `<svg class="die" viewBox="0 0 36 36" aria-hidden="true"><path class="side" d="${TERNING.kropp}"/><path class="oppe" d="${TERNING.topp}"/><rect class="front" ${rute}/><rect fill="url(#dieglans)" ${rute}/>${oyne.map(([a, c]) => `<circle class="kantlys" cx="${a + 0.5}" cy="${c + 0.6}" r="2.7"/><circle class="oye" cx="${a}" cy="${c}" r="2.7"/>`).join('')}</svg>`;
}

export function tilBase64(tekst) {
  let s = '';
  for (const b of new TextEncoder().encode(tekst)) s += String.fromCharCode(b);
  return btoa(s);
}
export function fraBase64(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s/g, '')), (c) => c.charCodeAt(0)));
}
