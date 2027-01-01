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
export function foreslaa(pos, punkter, perTopp, { radius = 4000, kat = '', froe = '', onsker = new Set(), bare = null } = {}) {
  const naer = naermeste(pos, punkter, radius + 150, Infinity), logget = naer.filter((x) => perTopp.has(x.p.id));
  const tall = (id) => { let h = 2166136261; for (const c of froe + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0; };
  return naer
    .filter(({ p, m }) => m <= radius && (!kat || p.kat === kat) && (!bare || bare.has(p.id))
      && (onsker.has(p.id) || (!perTopp.has(p.id) && (bare || !logget.some((l) => avstand(l.p, p) < 150)))))
    .map((x) => ({ ...x, onsket: onsker.has(x.p.id), god: !!(x.p.egen || x.p.sti), nr: tall(x.p.id) }))
    .sort((a, b) => b.onsket - a.onsket || (bare ? a.m - b.m : b.god - a.god || a.nr - b.nr));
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

/* ---------- Tur med flere topper ---------- */
// Hver topp har sin egen post i data.turer. Poster med samme felles-id er én tur, i rekkefølgen nr.
// data.felles har det som gjelder hele turen: { id, navn, km, stigning, notat, med }.
// Hurtiglogging lager poster med kladd: true, og punkter med kladd: true der ingen kjent topp er nær.

/** Turene, nyeste først: { id, felles (null for vanlige turer), turer, dato, km, stigning, kladd }. */
export function grupper(turer, felles = []) {
  const perId = new Map(levende(felles).map((f) => [f.id, f])), m = new Map();
  for (const t of levende(turer)) { const id = t.felles || t.id; if (!m.has(id)) m.set(id, []); m.get(id).push(t); }
  return [...m].map(([id, l]) => {
    l.sort((a, b) => (a.nr || 0) - (b.nr || 0));
    const f = l[0].felles ? perId.get(id) || { id } : null;
    const sum = (felt) => { const v = [...l, f || {}].map((x) => x[felt]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
    return { id, felles: f, turer: l, dato: l[0].dato, endret: Math.max(...l.map((t) => t.endret || 0)), km: sum('km'), stigning: sum('stigning'), kladd: l.some((t) => t.kladd) };
  }).sort((a, b) => b.dato.localeCompare(a.dato) || b.endret - a.endret);
}

/** Toppen du står på ved hurtiglogging: nærmeste innen 150 m, eller litt lenger når posisjonen er unøyaktig. */
export const finnHurtig = (pos, punkter) => naermeste(pos, punkter, Math.max(150, Math.min(300, pos.m || 0)), 1)[0] || null;

/** Fjerner punkter fra hurtiglogging som ingen tur bruker lenger. */
export function ryddKladd(d, naa = Date.now()) {
  const brukt = new Set(levende(d.turer).map((t) => t.topp.id));
  return { ...d, punkter: slettIder(d.punkter, levende(d.punkter).filter((p) => p.kladd && !brukt.has(p.id)).map((p) => p.id), naa) };
}

/**
 * Lagrer en tur med flere topper. medlemmer: [{ id, p, terning, notat, pos }] i rekkefølge.
 * Topper som var på turen og ikke er med lenger, slettes. Med bare én topp blir det en vanlig tur.
 */
export function lagreFelles(d, id, felt, medlemmer, naa = Date.now()) {
  const gamle = new Map(levende(d.turer).map((t) => [t.id, t])), { navn, dato, km, stigning, notat, med } = felt, en = medlemmer.length === 1;
  const nye = medlemmer.map((m, i) => {
    const { kladd, felles, nr, ...g } = gamle.get(m.id) || {};
    const t = { ...g, id: m.id, topp: g.topp?.id === m.p.id && !m.p.kladd ? g.topp : avtrykk(m.p), dato, terning: m.terning || null, notat: m.notat || '', endret: naa };
    if (m.pos) t.pos = m.pos;
    return en ? { ...t, km, stigning, med, notat: [navn, notat, m.notat].filter(Boolean).join('\n') } : { ...t, km: null, stigning: null, med: '', felles: id, nr: i + 1 };
  });
  const ider = new Set(nye.map((t) => t.id)), borte = [...gamle.values()].filter((t) => t.felles === id && !ider.has(t.id)).map((t) => t.id);
  const endret = new Map(medlemmer.filter((m) => m.p.kladd).map((m) => [m.p.id, m.p]));
  const gruppe = (d.felles || []).filter((f) => f.id !== id), fantes = gruppe.length !== (d.felles || []).length;
  return ryddKladd({
    ...d,
    turer: [...slettIder(d.turer.filter((t) => !ider.has(t.id)), borte, naa), ...nye],
    punkter: d.punkter.map((p) => { const n = endret.get(p.id); if (!n || p.slettet) return p; const { kladd, ...r } = p; return { ...r, navn: n.navn, kat: n.kat, moh: n.moh ?? null, endret: naa }; }),
    felles: nye.length > 1 ? [...gruppe, { id, navn, km, stigning, notat, med, endret: naa }] : fantes ? [...gruppe, { id, slettet: true, endret: naa }] : gruppe,
  }, naa);
}

/* ---------- Lister ---------- */
// data.lister: egne lister { id, navn }. data.merker: en topp på en liste { id, liste, topp }. Lista VIL er «Vil gå».
export const VIL = 'vil';
/** Merkene per liste: liste -> (punkt-id -> [merke]). Finner igjen topper som har fått ny id. */
export function kobleLister(merker, punkter) {
  const perListe = new Map(), ekstra = [], pakket = levende(merker).map((m) => ({ topp: m.topp, m, dato: '', endret: 0 }));
  const { perTopp, ekstra: ukjente } = kobleTurer(pakket, punkter);
  for (const [id, l] of perTopp) for (const { m } of l) {
    if (!perListe.has(m.liste)) perListe.set(m.liste, new Map());
    const pl = perListe.get(m.liste); pl.set(id, [...(pl.get(id) || []), m]);
  }
  for (const p of ukjente) if (!ekstra.some((x) => x.id === p.id)) ekstra.push(p);
  return { perListe, ekstra };
}
export const leggTil = (merker, liste, p, naa = Date.now()) => {
  const ny = { id: `${liste}|${p.id}`, liste, topp: avtrykk(p), endret: naa };
  return [...merker.filter((m) => m.id !== ny.id), ny];
};
/** Sletter poster per id, men lar id-en stå igjen så slettingen når andre enheter. */
export const slettIder = (liste, ider, naa = Date.now()) => liste.map((x) => (ider.includes(x.id) ? { id: x.id, slettet: true, endret: naa } : x));

/* ---------- Lagring og fletting ---------- */
export const tomData = () => ({ versjon: 1, turer: [], punkter: [], lister: [], merker: [], felles: [] });
export function gyldigData(d) {
  return !!d && Array.isArray(d.turer) && Array.isArray(d.punkter)
    && d.turer.every((t) => t && typeof t.id === 'string' && (t.slettet || (/^\d{4}-\d\d-\d\d$/.test(t.dato) && t.topp && typeof t.topp.id === 'string' && Number.isFinite(t.topp.lat) && Number.isFinite(t.topp.lon))))
    && d.punkter.every((p) => p && typeof p.id === 'string' && (p.slettet || (Number.isFinite(p.lat) && Number.isFinite(p.lon))))
    // Data fra før 1.9.0 har ikke lister, og før 1.10.0 ikke felles
    && (d.felles === undefined || (Array.isArray(d.felles) && d.felles.every((f) => f && typeof f.id === 'string')))
    && (d.lister === undefined || (Array.isArray(d.lister) && d.lister.every((l) => l && typeof l.id === 'string' && (l.slettet || typeof l.navn === 'string'))))
    && (d.merker === undefined || (Array.isArray(d.merker) && d.merker.every((m) => m && typeof m.id === 'string' && (m.slettet || (typeof m.liste === 'string' && m.topp && typeof m.topp.id === 'string' && Number.isFinite(m.topp.lat) && Number.isFinite(m.topp.lon))))));
}

const PRIVAT = ['med', 'bilder', 'pos'];
/** Det som skrives til GitHub: uten turfølge, bilder og nøyaktig posisjon, og bare id for slettede. */
export function tilOffentlig(d) {
  const rens = (x) => {
    if (x.slettet) return { id: x.id, slettet: true, endret: x.endret };
    const y = { ...x };
    for (const k of PRIVAT) delete y[k];
    return y;
  };
  const sorter = (l = []) => l.map(rens).sort((a, b) => (a.id < b.id ? -1 : 1));
  return { versjon: 1, turer: sorter(d.turer), punkter: sorter(d.punkter), lister: sorter(d.lister), merker: sorter(d.merker), felles: sorter(d.felles) };
}

/** Fletter to datasett per id. Sist endret vinner. Private felt beholdes hvis den andre siden mangler dem. */
export function flett(lokal, annen) {
  const en = (a = [], b = []) => {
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
  return { versjon: 1, turer: en(lokal.turer, annen.turer), punkter: en(lokal.punkter, annen.punkter), lister: en(lokal.lister, annen.lister), merker: en(lokal.merker, annen.merker), felles: en(lokal.felles, annen.felles) };
}

/* ---------- Statistikk ---------- */
export function statistikk(turer, punkter, felles = []) {
  const { perTopp, ekstra } = kobleTurer(turer, punkter);
  const alle = new Map([...punkter, ...ekstra].map((p) => [p.id, p]));
  const besokt = [...perTopp].map(([id, l]) => ({ p: alle.get(id), n: l.length, siste: l[0].dato }));
  const lev = grupper(turer, felles); // en tur med flere topper teller som én tur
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

/** Symbolene i prikkene, i en rute på 24 x 24. hvit: lys flate, hull: prikkens farge oppå, strek: lyse streker. Den første er standard. */
export const SYMBOL = {
  t: [
    { id: 'fjell', navn: 'To fjell', hvit: 'M4 17.2L9.9 7.2q.6-.9 1.2 0l2.7 4.5 1.3-1.9q.6-.8 1.2 0L20 17.2z', hull: '', strek: '' },
    { id: 'sno', navn: 'Snøtopp', hvit: 'M3.8 17.6L11.2 5.6q.8-1.1 1.6 0L20.2 17.6z', hull: 'M8.7 11.4L6 15.8h12l-2.7-4.4-1.7 1.6L12 11.3l-1.6 1.7z', strek: '' },
    { id: 'flagg', navn: 'Flagg på toppen', hvit: 'M3.6 18.2L10.7 10.9q.5-.5 1 0L18.8 18.2zM11.2 3.8l7 2.7-7 2.7z', hull: '', strek: 'M11.2 4.2V11.5' },
    { id: 'sol', navn: 'Fjell og sol', hvit: 'M3.6 17.8L9.2 9.3q.6-.8 1.2 0l3.3 5 1.5-2q.6-.7 1.2 0l4 5.5zM13.8 7.6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z', hull: '', strek: '' },
    { id: 'trekant', navn: 'Trekant', hvit: 'M12 4.6L20 17.8H4z', hull: 'M10.1 13.6a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0 -3.8 0z', strek: '' },
  ],
  u: [
    { id: 'opp', navn: 'Store øyne som ser opp', hvit: 'M3.4 12a4.3 5.6 0 1 0 8.6 0a4.3 5.6 0 1 0 -8.6 0zM12 12a4.3 5.6 0 1 0 8.6 0a4.3 5.6 0 1 0 -8.6 0z', hull: 'M6.3 9.8a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0zM14.9 9.8a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0z', strek: '' },
    { id: 'ett', navn: 'Ett øye', hvit: 'M2.8 12Q12 2.8 21.2 12Q12 21.2 2.8 12z', hull: 'M8.1 12a3.9 3.9 0 1 0 7.8 0a3.9 3.9 0 1 0 -7.8 0z', strek: '' },
    { id: 'rolig', navn: 'To rolige øyne', hvit: 'M2.4 12Q6.8 4.4 11.2 12Q6.8 19 2.4 12zM12.8 12Q17.2 4.4 21.6 12Q17.2 19 12.8 12z', hull: 'M4.6 11.9a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0zM15 11.9a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0z', strek: '' },
    { id: 'vipper', navn: 'Øye med vipper', hvit: 'M3.2 13.8Q12 5.6 20.8 13.8Q12 21.4 3.2 13.8z', hull: 'M8.8 13.6a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0z', strek: 'M6 8.9L4.7 6.9M12 7.2V4.3M18 8.9l1.3-2' },
    { id: 'kikkert', navn: 'Kikkert', hvit: 'M6.96 7.04q0-1.09 1.09-1.09h1.6q1.09 0 1.09 1.09V9.14h2.52V7.04q0-1.09 1.09-1.09h1.6q1.09 0 1.09 1.09l1.93 6.05a3.36 3.36 0 1 1-6.13 1.93h-1.68a3.36 3.36 0 1 1-6.13-1.93z', hull: 'M6.12 14.69a1.76 1.76 0 1 0 3.52 0a1.76 1.76 0 1 0 -3.52 0zM14.36 14.69a1.76 1.76 0 1 0 3.52 0a1.76 1.76 0 1 0 -3.52 0z', strek: '' },
  ],
};
export const finnSymbol = (kat, id) => SYMBOL[kat].find((s) => s.id === id) || SYMBOL[kat][0];
export const KATFARGE = { t: '#2C5148', u: '#1F66B0' };
/** Prikken med symbol, til lister og valgt punkt. Egne punkter er hvite med farget kant, som på kartet. */
export function symbolSvg(p, id) {
  const f = KATFARGE[p.kat], [bunn, tegn] = p.egen ? ['#fff', f] : [f, '#fff'], { hvit, hull, strek } = finnSymbol(p.kat, id);
  return `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="${bunn}" stroke="${p.egen ? f : '#fff'}" stroke-width="1.6"/><path fill="${tegn}" d="${hvit}"/><path fill="${bunn}" d="${hull}"/><path fill="none" stroke="${tegn}" stroke-width="1.7" stroke-linecap="round" d="${strek}"/></svg>`;
}

/** Turgåeren som viser egen posisjon. Føttene står i (24, 60) i en rute på 48 x 62. */
// Stjerna for «Vil gå», i samme rute som symbolene
export const STJERNE = 'M12 4.6l2.25 4.75 5.2.68-3.82 3.6.96 5.16L12 16.25l-4.59 2.54.96-5.16-3.82-3.6 5.2-.68z', VILFARGE = '#7A2E9E';
export const stjerneSvg = () => `<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="${VILFARGE}"/><path d="${STJERNE}" fill="#fff"/></svg>`;

export const FIGURER = { mann: 'Mann', dame: 'Dame' };
export function figurSvg(hvem) {
  const dame = hvem === 'dame', jakke = dame ? '#E8730C' : '#1F7AE0', skygge = dame ? '#B95505' : '#155BAA', har = dame ? '#6B3A1C' : '#3B2A1E', lue = dame ? '#0F7C78' : '#C9301C';
  const kropp = `<path d="M37.5 27L42 59" fill="none" stroke="#5B4630" stroke-width="2" stroke-linecap="round"/>
    <rect x="9.5" y="21" width="11" height="17" rx="4.5" fill="#4B5A2A"/><rect x="8.5" y="29" width="5" height="7" rx="2" fill="#38451D"/>
    ${dame ? `<path d="M17 9C11 11 9.5 18 12.5 24C15 23 17 20 18 16z" fill="${har}"/>` : ''}
    <path d="M18 38h12l1 19h-5.5L24 44l-2.5 13H16z" fill="#3A4256"/>
    <path d="M14 55.5h8V60h-9.5q-.5-3 1.5-4.5zM25.5 55.5h6q3.5 1 3.5 4.5h-9.5z" fill="#4A2E1A"/>
    <path d="M${dame ? '17.5 21.5h13l2 18.5h-17' : '16.5 21.5h15l.5 18.5h-16'}z" fill="${jakke}"/><path d="M24 22v18" stroke="${skygge}" stroke-width="1.4"/>
    <path d="M29.5 23.5L33 31l5-1.5" fill="none" stroke="${jakke}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="38.5" cy="29.3" r="2.5" fill="#F2C39B"/>
    <path d="M18.5 22v9" stroke="#4B5A2A" stroke-width="2.6"/>
    <circle cx="24.5" cy="13" r="7.5" fill="#F2C39B"/>
    ${dame ? `<path d="M17.2 12h3.3q-.3 4-2 7-2-3-1.3-7z" fill="${har}"/>` : `<path d="M17.5 14q1 7 7 7.2 6-.2 7-7.2-2.5 2.5-3.5 2.3h-7q-1 .2-3.5-2.3z" fill="${har}"/>`}
    <path d="M16.5 11.5Q16.5 3 24.5 3t8 8.5z" fill="${lue}"/><rect x="15.8" y="9.5" width="17.4" height="3.4" rx="1.7" fill="#fff"/><circle cx="24.5" cy="3" r="2.2" fill="#fff"/>
    <circle cx="25" cy="14.8" r=".95" fill="#1C2230"/><circle cx="29" cy="14.8" r=".95" fill="#1C2230"/>`;
  return `<svg class="figur" viewBox="0 0 48 62" aria-hidden="true">${kropp}</svg>`;
}

/** Øynene på terningen som [kolonne, rad] i et rutenett fra 0 til 2. */
export const OYNE = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
};
/** Terningen sett rett ovenfra, i en rute på 36 x 36: kropp og flate som [x og y, bredde, hjørne]. */
export const TERNING = { kropp: [2, 32, 7.5], flate: [4, 28, 11.5], oye: ([kol, rad]) => [10.8 + kol * 7.2, 10.8 + rad * 7.2], radius: 2.95 };
export function terningSvg(n) {
  const rute = ([p, b, r], fyll) => `<rect ${fyll} x="${p}" y="${p}" width="${b}" height="${b}" rx="${r}"/>`, { kropp, flate, radius: r } = TERNING;
  return `<svg class="die" viewBox="0 0 36 36" aria-hidden="true">${rute(kropp, 'class="kropp"')}${rute(kropp, 'fill="url(#diekant)"')}${rute(flate, 'class="flate"')}${rute(flate, 'fill="url(#dieflate)"')}${OYNE[n].map(TERNING.oye).map(([x, y]) => `<circle class="kantlys" cx="${x + 0.25}" cy="${y + 0.35}" r="${r + 0.35}"/><circle class="oye" cx="${x}" cy="${y}" r="${r}"/><circle fill="url(#dieoye)" cx="${x}" cy="${y}" r="${r - 0.35}"/>`).join('')}</svg>`;
}

export function tilBase64(tekst) {
  let s = '';
  for (const b of new TextEncoder().encode(tekst)) s += String.fromCharCode(b);
  return btoa(s);
}
export function fraBase64(b64) {
  return new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s/g, '')), (c) => c.charCodeAt(0)));
}
