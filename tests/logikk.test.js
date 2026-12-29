import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avstand, naermeste, sok, kobleTurer, flett, tilOffentlig, gyldigData, statistikk, tilBase64, fraBase64, foreslaa, retning, SYMBOL, finnSymbol } from '../js/logikk.js';
import { synk } from '../js/github.js';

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
