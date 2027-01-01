import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grupper, finnHurtig, ryddKladd, lagreFelles, lesTopper, tomData, VIL, kobleLister, leggTil, slettIder, avstand, naermeste, sok, kobleTurer, flett, tilOffentlig, gyldigData, statistikk, tilBase64, fraBase64, foreslaa, retning, SYMBOL, finnSymbol } from '../js/logikk.js';
import { synk } from '../js/github.js';
import { KOMMUNETOPPER, medKommunetopper, hoyesteI } from '../js/lister.js';

const P = [
  { id: 'a', navn: 'Storefjell', kat: 't', lat: 58.2, lon: 8, moh: 300, kommune: 'Vennesla' },
  { id: 'b', navn: 'Åsnuten', kat: 't', lat: 58.21, lon: 8, moh: 500, kommune: 'Vennesla' },
  { id: 'c', navn: null, kat: 'u', lat: 58.2005, lon: 8, moh: 290, kommune: 'Vennesla' },
];
const tur = (id, topp, dato, mer = {}) => ({ id, topp: { ...topp }, dato, terning: null, notat: '', med: '', endret: 1, ...mer });

test('avstand og nærmeste topp', () => {
  assert.ok(Math.abs(avstand(P[0], P[1]) - 1112) < 3);
  assert.deepEqual(naermeste({ lat: 58.2001, lon: 8 }, P).map((x) => x.p.id), ['a', 'c', 'b']);
  assert.deepEqual(naermeste({ lat: 59, lon: 8 }, P), []);
});
test('søk tåler store bokstaver og punkter uten navn', () => {
  assert.deepEqual(sok(P, 'åsnut').map((p) => p.id), ['b']);
  assert.deepEqual(sok(P, 'x'), []);
});
test('turer overlever at toppen får ny id eller forsvinner', () => {
  const r = kobleTurer([tur('1', { ...P[0], id: 'gammel' }, '2026-01-01'), tur('2', { ...P[1], id: 'borte', navn: 'Ukjent' }, '2026-01-02')], P);
  assert.equal(r.perTopp.get('a').length, 1);
  assert.deepEqual(r.ekstra.map((p) => p.id), ['borte']);
});
test('fletting: sist endret vinner, sletting følger med, turfølge beholdes lokalt', () => {
  const l = { turer: [tur('1', P[0], '2026-01-01', { med: 'Ola', notat: 'gammel' }), tur('2', P[1], '2026-01-01')], punkter: [] };
  const f = { turer: [tur('1', P[0], '2026-01-01', { med: undefined, notat: 'ny', endret: 5 }), { id: '2', slettet: true, endret: 9 }], punkter: [] };
  const r = flett(l, f);
  assert.equal(r.turer[0].notat, 'ny'); assert.equal(r.turer[0].med, 'Ola');
  assert.deepEqual(r.turer[1], { id: '2', slettet: true, endret: 9 });
});
test('turfølge sendes aldri til GitHub', () => {
  assert.ok(!JSON.stringify(tilOffentlig({ turer: [tur('1', P[0], '2026-01-01', { med: 'Ola' })], punkter: [] })).includes('Ola'));
});
test('ugyldige data avvises', () => {
  assert.equal(gyldigData({ turer: [{ id: 'x' }], punkter: [] }), false);
  assert.equal(gyldigData(null), false);
  assert.equal(gyldigData({ turer: [tur('1', P[0], '2026-01-01')], punkter: [] }), true);
});
test('statistikk teller hver topp én gang og tar med år uten turer', () => {
  const s = statistikk([tur('1', P[0], '2024-01-01'), tur('2', P[0], '2026-01-01'), tur('3', P[2], '2026-02-01')], P);
  assert.deepEqual([s.turer, s.topper, s.utsikt], [3, 1, 1]);
  assert.deepEqual(s.aarliste, [[2024, 1], [2025, 0], [2026, 2]]);
  assert.deepEqual(s.kommuner, [['Vennesla', { alle: 2, besokt: 1 }]]);
});

function falskGitHub(start) {
  const g = { fil: start, sha: 1, skrevet: 0, kollisjon: 0 };
  g.fetch = async (u, o = {}) => {
    const svar = (status, j) => ({ ok: status < 300, status, json: async () => j });
    if (o.method !== 'PUT') return svar(200, { sha: String(g.sha), content: tilBase64(JSON.stringify(g.fil)) });
    const b = JSON.parse(o.body);
    if (g.kollisjon-- > 0) { g.sha++; return svar(409, {}); }
    if (b.sha !== String(g.sha)) return svar(409, {});
    g.fil = JSON.parse(fraBase64(b.content)); g.sha++; g.skrevet++;
    return svar(200, {});
  };
  return g;
}
test('synk: fletter begge veier, prøver igjen ved kollisjon og skriver ikke uten grunn', async () => {
  const g = falskGitHub({ versjon: 1, turer: [tur('f', P[1], '2026-01-01')], punkter: [] });
  g.kollisjon = 1;
  const r = await synk('n', { turer: [tur('l', P[0], '2026-02-02', { notat: 'æøå' })], punkter: [] }, 'm', g.fetch);
  assert.equal(r.turer.length, 2); assert.equal(g.fil.turer.length, 2); assert.equal(g.skrevet, 1);
  await synk('n', r, 'm', g.fetch);
  assert.equal(g.skrevet, 1);
});
test('synk: ødelagt fil på GitHub overskrives ikke', async () => {
  const g = falskGitHub({ rart: true });
  await assert.rejects(synk('n', { turer: [], punkter: [] }, 'm', g.fetch), /ikke overskrevet/);
  assert.equal(g.skrevet, 0);
});

test('turforslag: bare uloggede innen radius, sti først, ikke tett inntil en logget topp', () => {
  const Q = [...P, { id: 'd', navn: 'Stihei', kat: 't', lat: 58.215, lon: 8.03, moh: 200, sti: true }, { id: 'e', navn: 'Langt borte', kat: 't', lat: 58.3, lon: 8, moh: 900, sti: true }];
  const pos = { lat: 58.2, lon: 8 }, id = (o, t = new Map()) => foreslaa(pos, Q, t, o).map((x) => x.p.id);
  assert.equal(id({})[0], 'd'); assert.deepEqual(id({}).sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(id({}, new Map([['a', [1]]])).sort(), ['b', 'd']);
  assert.deepEqual(id({ kat: 'u' }), ['c']);
  assert.deepEqual(id({ froe: 'x' }), id({ froe: 'x' }));
  assert.equal(retning(pos, Q[3]), 'nordøst'); assert.equal(retning(Q[1], pos), 'sør');
});

test('lengde og stigning summeres, og er tomme når ingenting er fylt inn', () => {
  const a = statistikk([tur('1', P[0], '2026-01-01', { km: 4.5, stigning: 200 }), tur('2', P[1], '2026-03-01')], P);
  assert.deepEqual([a.km, a.stigning, a.maaneder[0], a.maaneder[2]], [4.5, 200, 1, 1]);
  assert.equal(statistikk([tur('1', P[0], '2026-01-01')], P).km, null);
});

test('fem symboler per type, og ukjent valg gir standard', () => {
  for (const k of ['t', 'u']) { assert.equal(new Set(SYMBOL[k].map((s) => s.id)).size, 5); assert.equal(finnSymbol(k, 'finnes ikke'), SYMBOL[k][0]); }
});

/* ---------- Lister ---------- */
const alleTopper = () => lesTopper(JSON.parse(readFileSync(new URL('../data/topper.json', import.meta.url), 'utf8')));
test('kommunetoppene: 25 kommuner, Valle og Sirdal deler topp, ingen dubletter', () => {
  const g = alleTopper(), { punkter, rader } = medKommunetopper(g), per = new Map(punkter.map((p) => [p.id, p]));
  assert.equal(rader.length, 25);
  assert.equal(new Set(rader.map((r) => r.id)).size, 24);
  assert.equal(rader.find((r) => r.kommune === 'Valle').id, rader.find((r) => r.kommune === 'Sirdal').id);
  assert.deepEqual(new Set(rader.map((r) => r.kommune)), new Set(g.map((p) => p.kommune).filter(Boolean)));
  assert.equal(per.size, punkter.length);
  for (const [i, r] of rader.entries()) { const p = per.get(r.id); assert.equal(p.navn, KOMMUNETOPPER[i][1]); assert.ok(!p.ca); assert.ok(avstand(p, { lat: KOMMUNETOPPER[i][3], lon: KOMMUNETOPPER[i][4] }) < 100); }
});
test('høyeste i kommunen: opptil ti topper, synkende, minst 500 m mellom', () => {
  const { punkter, rader } = medKommunetopper(alleTopper());
  for (const { kommune, id } of rader) {
    const l = hoyesteI(kommune, punkter, rader);
    assert.ok(l.length >= 9 && l.length <= 10, kommune); assert.equal(l[0].id, id);
    l.forEach((p, i) => { if (i) assert.ok(p.moh <= l[i - 1].moh); for (const q of l.slice(0, i)) assert.ok(avstand(p, q) >= 500); });
  }
});
const LP = [{ id: 'a', navn: 'Alfa', kat: 't', lat: 58.1, lon: 8, moh: 100 }, { id: 'b', navn: 'Beta', kat: 't', lat: 58.11, lon: 8, moh: 200 }, { id: 'c', navn: 'Gamma', kat: 't', lat: 58.12, lon: 8, moh: 300, sti: true }];
test('lister: legg til, ta bort, fletting og ny id på toppen', () => {
  let m = leggTil(leggTil([], VIL, LP[0], 1), 'l1', LP[1], 1);
  m = leggTil(m, VIL, LP[0], 2); assert.equal(m.length, 2);
  const flyttet = [{ ...LP[0], id: 'ny' }, LP[1]], { perListe, ekstra } = kobleLister(m, flyttet);
  assert.ok(perListe.get(VIL).has('ny')); assert.equal(ekstra.length, 0);
  assert.equal(kobleLister(m, [LP[1]]).ekstra[0].navn, 'Alfa');
  const uten = slettIder(m, [`${VIL}|a`], 3), a = { ...tomData(), merker: uten }, b = { ...tomData(), merker: m };
  for (const f of [flett(a, b), flett(b, a)]) assert.equal(kobleLister(f.merker, LP).perListe.has(VIL), false);
  assert.ok(gyldigData(a)); assert.ok(gyldigData(tilOffentlig(b)));
  assert.ok(!gyldigData({ ...tomData(), merker: [{ id: 'x' }] }));
});
test('data fra før listene kan leses og flettes uten å miste noe', () => {
  const gammel = { versjon: 1, turer: [], punkter: [] }, ny = { ...tomData(), merker: leggTil([], VIL, LP[0], 1) };
  assert.ok(gyldigData(gammel));
  assert.equal(flett(gammel, ny).merker.length, 1); assert.equal(flett(ny, gammel).merker.length, 1);
  assert.deepEqual(tilOffentlig(gammel), tilOffentlig(tomData()));
});
test('forslag: vil gå først, og bare fra lista når den er valgt', () => {
  const pos = { lat: 58.1, lon: 8 }, r = (o, t = new Map()) => foreslaa(pos, LP, t, { radius: 9000, ...o }).map((x) => x.p.id);
  assert.equal(r({ onsker: new Set(['b']) })[0], 'b');
  assert.deepEqual(r({ bare: new Set(['c', 'a']) }), ['a', 'c']);
  assert.deepEqual(r({ bare: new Set(['c', 'a']) }, new Map([['a', [1]]])), ['c']);
  assert.ok(r({ onsker: new Set(['a']) }, new Map([['a', [1]]])).includes('a'), 'vil gå igjen');
});

/* ---------- Tur med flere topper ---------- */
const felt = (mer) => ({ navn: '', dato: '2027-01-01', km: 8, stigning: 300, notat: '', med: 'Ola', ...mer });
test('tur med flere topper teller som én tur, og lengden telles én gang', () => {
  const d = lagreFelles({ ...tomData(), turer: [tur('x', P[0], '2026-05-01', { km: 2 })] }, 'f1', felt(), [{ id: 't1', p: P[0], terning: 5 }, { id: 't2', p: P[1] }], 5);
  const g = grupper(d.turer, d.felles), s = statistikk(d.turer, P, d.felles);
  assert.deepEqual(g.map((x) => [x.id, x.turer.length, x.km]), [['f1', 2, 8], ['x', 1, 2]]);
  assert.equal(s.turer, 2); assert.equal(s.topper, 2); assert.equal(s.km, 10); assert.equal(s.maaneder[0], 1); assert.deepEqual(s.aarliste, [[2026, 1], [2027, 1]]);
  assert.ok(gyldigData(d)); assert.ok(gyldigData(tilOffentlig(d))); assert.ok(!JSON.stringify(tilOffentlig(d)).includes('Ola'));
});
test('fullføring av hurtigtur: bytt topp, gi navn, slett topp og rydd kladd', () => {
  const k = (id) => ({ id, navn: 'Ukjent punkt', kat: 't', lat: 58.3, lon: 8, moh: null, kladd: true, endret: 1 });
  const h = (id, p, nr) => tur(id, p, '2027-01-01', { felles: 'f1', nr, kladd: true, pos: { lat: 58.20001, lon: 8, m: 9 } });
  const d = { ...tomData(), punkter: [k('e1'), k('e2')], turer: [h('t1', P[0], 1), h('t2', k('e1'), 2), h('t3', k('e2'), 3), h('t4', P[2], 4)] };
  assert.ok(grupper(d.turer)[0].kladd);
  assert.ok(!JSON.stringify(tilOffentlig(d)).includes('58.20001'), 'nøyaktig posisjon er privat');
  const n = lagreFelles(d, 'f1', felt(), [{ id: 't1', p: P[0] }, { id: 't2', p: P[1] }, { id: 't3', p: { ...k('e2'), navn: 'Nyheia', moh: 210 } }], 9);
  const lev = n.turer.filter((t) => !t.slettet);
  assert.deepEqual(lev.map((t) => t.topp.navn), ['Storefjell', 'Åsnuten', 'Nyheia']); assert.ok(lev.every((t) => !t.kladd && t.pos));
  assert.ok(n.turer.find((t) => t.id === 't4').slettet); assert.ok(n.punkter.find((p) => p.id === 'e1').slettet);
  const e2 = n.punkter.find((p) => p.id === 'e2'); assert.equal(e2.navn, 'Nyheia'); assert.equal(e2.kladd, undefined);
  assert.equal(flett(n, d).turer.filter((t) => !t.slettet).length, 3, 'gammel utgave fra GitHub vinner ikke');
  // én topp igjen blir en vanlig tur, ingen igjen sletter alt
  const en = lagreFelles(n, 'f1', felt({ notat: 'Løp' }), [{ id: 't1', p: P[0], notat: 'Tåke' }], 10), t1 = en.turer.find((t) => t.id === 't1');
  assert.equal(t1.felles, undefined); assert.equal(t1.km, 8); assert.equal(t1.notat, 'Løp\nTåke'); assert.ok(en.felles[0].slettet);
  assert.equal(grupper(lagreFelles(n, 'f1', felt(), [], 11).turer).length, 0);
});
test('hurtiglogg velger nærmeste topp innen 150 m, mer ved dårlig posisjon', () => {
  assert.equal(finnHurtig({ lat: 58.2002, lon: 8, m: 8 }, P).p.id, 'a');
  assert.equal(finnHurtig({ lat: 58.198, lon: 8, m: 8 }, P), null);
  assert.equal(finnHurtig({ lat: 58.198, lon: 8, m: 900 }, P).p.id, 'a');
  assert.equal(finnHurtig({ lat: 58.196, lon: 8, m: 900 }, P), null);
});
