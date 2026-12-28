import { VERSION } from './version.js?v=1.4.0';
import {
  esc, KAT, avstandTekst, hoydeTekst, navnFor, lesTopper, naermeste, sok, levende, nyId, iDag, datoTekst, avtrykk,
  kobleTurer, gyldigData, flett, statistikk, foreslaa, retning,
} from './logikk.js?v=1.4.0';
import * as lager from './lager.js?v=1.4.0';
import { SKINS, finnSkin, merkeSvg, stempelSvg } from './skins.js?v=1.4.0';
import { lagDelebilde } from './del.js?v=1.4.0';
import { synk, sjekkNokkel } from './github.js?v=1.4.0';

const $ = (id) => document.getElementById(id);
// 1.0.0 er WMTS-versjonen hos Kartverket, ikke appens versjon
const TOPO = 'https://cache.kartverket.no/v1/wmts/1.0.0/{lag}/default/webmercator/{z}/{y}/{x}.png';
let skin = finnSkin(document.documentElement.dataset.skin);
const merke = (n) => merkeSvg(skin.id, n);
$('versionTop').textContent = 'v' + VERSION;

let data = lager.lesData();
let grunnlag = [];                 // topper fra data/topper.json
let punkter = [];                  // grunnlag + egne punkter + punkter som bare finnes i turene
let perId = new Map(), perTopp = new Map();
let valgt = null, visFane = 'Kart';

/* ---------- Meldinger og vinduer (tilbakeknappen lukker det øverste) ---------- */
let meldTimer;
function meld(tekst, ms = 3500) {
  $('melding').textContent = tekst; $('melding').hidden = false;
  clearTimeout(meldTimer); meldTimer = setTimeout(() => { $('melding').hidden = true; }, ms);
}
const stabel = [];
let lukket = [];
function apne(id) {
  if (stabel.some((s) => s.id === id)) return;
  stabel.push({ id, fokus: document.activeElement });
  $(id).hidden = false;
  history.pushState({ dybde: stabel.length }, '');
  if (id !== 'ark') $(id).querySelector('.kryss, #plasserOk')?.focus();
}
function lukk(antall = 1) {
  const n = Math.min(antall, stabel.length);
  if (!n) return Promise.resolve();
  return new Promise((ok) => { lukket.push(ok); history.go(-n); });
}
addEventListener('popstate', (e) => {
  const dybde = e.state?.dybde || 0;
  while (stabel.length > dybde) {
    const { id, fokus } = stabel.pop();
    $(id).hidden = true;
    if (id === 'ark') { valgt = null; merkValgt(); }
    if (id === 'turDialog') ryddBilder();
    if (id === 'delDialog') ryddDeling();
    if (id === 'plasser') plasserFerdig();
    fokus?.focus?.({ preventScroll: true });
  }
  lukket.forEach((f) => f()); lukket = [];
});
history.replaceState({ dybde: 0 }, '');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stabel.length) lukk(); });
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-lukk]') || e.target.classList.contains('dialog')) lukk();
});

/* ---------- Kart ---------- */
const kart = L.map('kart', { zoomControl: false, minZoom: 7, maxZoom: 18 }).setView([58.25, 7.95], 10);
try { const u = JSON.parse(localStorage.getItem('toppsanker.utsnitt')); if (u) kart.setView(u.slice(0, 2), u[2]); } catch { /* starter rundt Kristiansand */ }
const grunnkart = L.tileLayer(TOPO, { lag: skin.kart, maxZoom: 18, maxNativeZoom: 18, attribution: '© <a href="https://www.kartverket.no/">Kartverket</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(kart);
// Terrengskygge fra Kartverket, lagt over kartet i skins som har relieff
kart.createPane('relieff').style.zIndex = 210;
kart.getPane('relieff').style.pointerEvents = 'none';
const relieff = L.tileLayer.wms('https://wms.geonorge.no/skwms1/wms.hoyde-dtm-nhm-25833', { layers: 'NHM_DTM_25833:skyggerelieff', format: 'image/jpeg', version: '1.3.0', pane: 'relieff', maxZoom: 18 });
/** Lite fjell tegnet på lerretet: samme fart som sirkler, selv med tusenvis. */
const Fjellprikk = L.CircleMarker.extend({
  _updatePath() {
    const v = this._renderer;
    if (!v._drawing || this._empty()) return;
    const { x, y } = this._point, r = this._radius, c = v._ctx;
    c.beginPath(); c.moveTo(x - r * 1.25, y + r * 0.85); c.lineTo(x, y - r * 1.15); c.lineTo(x + r * 1.25, y + r * 0.85); c.closePath();
    v._fillStroke(c, this);
  },
});
const lerret = L.canvas({ tolerance: 10, padding: 0.2 });
const lag = L.layerGroup().addTo(kart);
const valgtLag = L.layerGroup().addTo(kart);
/** Gul ring og navn på den valgte toppen. Eget lag, så den vises også når filter eller utzooming skjuler punktet. */
function merkValgt() {
  valgtLag.clearLayers();
  const p = valgt && perId.get(valgt);
  if (!p) return;
  const besokt = perTopp.has(p.id), d = besokt ? 56 : 44, opp = besokt ? 14 : 0;
  L.marker([p.lat, p.lon], {
    icon: L.divIcon({ className: 'valgtboks', html: besokt ? '' : merke(0), iconSize: [d, d], iconAnchor: [d / 2, d / 2 + opp] }),
    interactive: false, keyboard: false, zIndexOffset: -1000,
  }).bindTooltip(esc(navnFor(p)), { permanent: true, direction: 'top', offset: [0, -d / 2 - opp - 2], className: 'valgtnavn' }).addTo(valgtLag);
}

function tegnKart() {
  lag.clearLayers();
  const filter = $('filter').value, omraade = kart.getBounds().pad(0.1), zoom = kart.getZoom();
  let ubesokt = [], skjult = 0;
  for (const p of punkter) {
    const turer = perTopp.get(p.id);
    if (filter === 'u' && p.kat !== 'u') continue;
    if (!omraade.contains([p.lat, p.lon])) continue;
    if (turer) {
      if (filter === 'ikke') continue;
      L.marker([p.lat, p.lon], {
        icon: L.divIcon({ className: 'merkeboks', html: merke(turer.length), iconSize: [36, 36], iconAnchor: [18, 31.5] }),
        title: `${navnFor(p)}, ${turer.length} ${turer.length === 1 ? 'tur' : 'turer'}`, alt: navnFor(p),
      }).on('click', () => visTopp(p.id)).addTo(lag);
    } else if (filter !== 'besokt') ubesokt.push(p);
  }
  // Utzoomet vises bare den høyeste toppen i hver rute på 44 x 44 piksler, så kartet kan leses overalt
  if (zoom < 12) {
    const alle = ubesokt.length, egne = ubesokt.filter((p) => p.egen);
    ubesokt = ubesokt.filter((p) => !p.egen);
    const ruter = new Map();
    for (const p of ubesokt) {
      const xy = kart.project([p.lat, p.lon], zoom), k = `${Math.floor(xy.x / 44)},${Math.floor(xy.y / 44)}`;
      if (!ruter.has(k) || (p.moh || 0) > (ruter.get(k).moh || 0)) ruter.set(k, p);
    }
    ubesokt = [...ruter.values(), ...egne]; skjult = alle - ubesokt.length;
  }
  for (const p of ubesokt) {
    let farge = p.kat === 'u' ? skin.utsikt : skin.topp;
    if (Array.isArray(farge)) farge = farge[Math.round(p.lat * 1e5) % farge.length];
    new (p.kat === 'u' ? L.CircleMarker : Fjellprikk)([p.lat, p.lon], { renderer: lerret, radius: p.egen || zoom >= 11 ? 7 : 5, weight: p.egen ? 3.5 : 2, color: p.egen ? farge : skin.kant, fillColor: p.egen ? '#fff' : farge, fillOpacity: 1 })
      .on('click', (e) => { L.DomEvent.stopPropagation(e); visTopp(p.id); }).addTo(lag);
  }
  $('hint').textContent = skjult ? 'Zoom inn for å se flere topper' : '';
}
let tegnTimer;
kart.on('moveend', () => {
  const m = kart.getCenter();
  try { localStorage.setItem('toppsanker.utsnitt', JSON.stringify([m.lat, m.lng, kart.getZoom()])); } catch { /* */ }
  clearTimeout(tegnTimer); tegnTimer = setTimeout(tegnKart, 60); });
$('filter').addEventListener('change', tegnKart);
const plasserer = () => !$('plasser').hidden;
kart.on('contextmenu', (e) => { if (!plasserer()) apnePunkt({ lat: e.latlng.lat, lon: e.latlng.lng }); });

/* ---------- Oppdater alt etter en endring ---------- */
function regnUt() {
  const egne = levende(data.punkter).map((p) => ({ ...p, egen: true }));
  const { perTopp: pt, ekstra } = kobleTurer(data.turer, [...grunnlag, ...egne]);
  punkter = [...grunnlag, ...egne, ...ekstra];
  perId = new Map(punkter.map((p) => [p.id, p]));
  perTopp = pt;
}
function oppdater() {
  regnUt(); tegnKart();
  if (valgt) { if (perId.has(valgt)) tegnArk(); else lukk(); }
  if (visFane === 'Forslag') tegnForslag();
  if (visFane === 'Turer') tegnTurer();
  if (visFane === 'Tall') tegnTall();
}
/** Lagrer på mobilen først, sender til GitHub etterpå. Gir false hvis mobilen ikke kunne lagre. */
function lagre(ny, melding) {
  try { lager.skrivData(ny); } catch { meld('Fikk ikke lagret. Lageret på mobilen er fullt eller sperret.', 7000); return false; }
  data = ny;
  lager.settUsendt(true);
  oppdater();
  send(melding);
  return true;
}

/* ---------- GitHub ---------- */
let sender = false, igjen = false, synkFeil = '';
function visSynk() {
  const harNokkel = !!lager.lesNokkel(), usendt = lager.erUsendt();
  const [kort, lang, varsel] = !harNokkel ? ['Kun på enheten', 'Turene ligger bare på denne enheten. Legg inn en GitHub-nøkkel for å lagre dem i repoet ToppSanker.', levende(data.turer).length > 0]
    : sender ? ['Lagrer …', 'Lagrer på GitHub …', false]
    : synkFeil ? ['Feil ved lagring', synkFeil, true]
    : usendt ? ['Venter på nett', 'Nye turer sendes til GitHub når du får nett.', true]
    : ['Lagret', 'Alt er lagret på GitHub.', false];
  $('synkBtn').textContent = kort; $('synkBtn').classList.toggle('varsel', varsel);
  $('synkStatus').textContent = lang;
  $('synkNaa').hidden = !harNokkel; $('synkNaa').disabled = sender;
  $('nokkelFjern').hidden = !harNokkel;
  $('nokkelInput').placeholder = harNokkel ? 'Nøkkel er lagret' : 'github_pat_…';
}
async function send(melding = 'Turer oppdatert') {
  const token = lager.lesNokkel();
  if (!token) { visSynk(); return; }
  if (sender) { igjen = true; return; }
  sender = true; synkFeil = ''; visSynk();
  try {
    const for_ = data;
    const ny = await synk(token, for_, melding);
    if (data === for_) lager.settUsendt(false); else igjen = true;
    const samlet = flett(data, ny);
    lager.skrivData(samlet); data = samlet; oppdater();
  } catch (e) {
    // «Failed to fetch» betyr manglende nett: da venter vi bare
    if (!(e instanceof TypeError)) synkFeil = e.message; else lager.settUsendt(true);
  }
  sender = false; visSynk();
  if (igjen) { igjen = false; if (!synkFeil && navigator.onLine) send(); }
}
addEventListener('online', () => send());
document.addEventListener('visibilitychange', () => { if (!document.hidden && lager.erUsendt()) send(); });
$('synkBtn').addEventListener('click', () => { visSynk(); apne('lagringDialog'); });
$('synkNaa').addEventListener('click', () => send());
$('nokkelSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('nokkelInput').value.trim();
  if (!v) return;
  $('synkStatus').textContent = 'Sjekker nøkkelen …';
  try { await sjekkNokkel(v); lager.settNokkel(v); } catch (err) {
    $('synkStatus').textContent = err instanceof TypeError ? 'Fikk ikke kontakt med GitHub. Prøv igjen når du har nett.' : err.message;
    return;
  }
  $('nokkelInput').value = '';
  await send('Turer fra ny enhet');
});
$('nokkelFjern').addEventListener('click', () => { lager.settNokkel(''); synkFeil = ''; visSynk(); });

/* ---------- Valgt topp ---------- */
function visTopp(id, flytt = false) {
  const p = perId.get(id);
  if (!p || plasserer()) return;
  valgt = id;
  apne('ark'); tegnArk(); $('ark').scrollTop = 0;
  if (flytt) {
    // Midtstill toppen i den delen av kartet arket ikke dekker
    const z = Math.max(kart.getZoom(), 14), bredt = matchMedia('(min-width: 760px)').matches;
    const punkt = kart.project([p.lat, p.lon], z).add(bredt ? [0, 0] : [0, $('ark').offsetHeight / 2]);
    kart.setView(kart.unproject(punkt, z), z);
  } else if (!matchMedia('(min-width: 760px)').matches) {
    // Flytt kartet hvis arket eller søkefeltet dekker toppen
    const y = kart.latLngToContainerPoint([p.lat, p.lon]).y, bunn = kart.getSize().y - $('ark').offsetHeight - 40;
    if (y > bunn) kart.panBy([0, y - bunn]); else if (y < 130) kart.panBy([0, y - 130]);
  }
}
const kastHtml = (n) => (n ? `<span class="kast" role="img" aria-label="Terningkast ${n}">${n}</span>` : '');
const stiTekst = (p) => (p.sti == null ? '' : p.sti ? 'Sti i nærheten' : 'Ingen kjent sti');
const veiHtml = (p) => `<a class="lenke" href="https://www.google.com/maps/dir/?api=1&amp;destination=${p.lat},${p.lon}" target="_blank" rel="noopener">Veibeskrivelse</a>`;
const nb = (x, d = 0) => x.toLocaleString('nb-NO', { maximumFractionDigits: d });
const maalTekst = (t) => [t.km != null ? `${nb(t.km, 1)} km` : '', t.stigning != null ? `${nb(t.stigning)} m stigning` : ''].filter(Boolean).join(', ');
let arkBilder = [];
function tegnArk() {
  merkValgt();
  const p = perId.get(valgt), turer = perTopp.get(valgt) || [];
  $('ark').innerHTML = `<div class="hode"><h2>${esc(navnFor(p))}</h2><button type="button" class="kryss" data-lukk aria-label="Lukk">✕</button></div>
    <p class="under">${esc([p.navn || p.egen ? KAT[p.kat] : '', hoydeTekst(p), p.kommune, stiTekst(p)].filter(Boolean).join(', '))}</p>
    <div class="rad"><button type="button" class="knapp" data-logg>${turer.length ? 'Logg ny tur' : 'Logg tur'}</button>${veiHtml(p)}</div>
    ${p.egen ? `<div class="rad egenrad"><button type="button" class="lenke" data-endrepunkt>Rediger punkt</button><button type="button" class="lenke" data-flyttpunkt>Flytt</button>${turer.length ? '' : '<button type="button" class="lenke fare" data-slettpunkt>Slett punkt</button>'}</div>` : ''}
    ${turer.length ? '<h3>' + (turer.length === 1 ? '1 tur' : turer.length + ' turer') + '</h3>' : ''}
    ${turer.map((t) => `<div class="tur"><div class="turhode"><span>${datoTekst(t.dato)}</span>${kastHtml(t.terning)}</div>
      ${maalTekst(t) ? `<p class="liten">${maalTekst(t)}</p>` : ''}${t.notat ? `<p>${esc(t.notat)}</p>` : ''}${t.med ? `<p class="liten">Med: ${esc(t.med)}</p>` : ''}
      <div class="bilder" data-bilder="${esc(t.id)}"></div>
      <div class="rad"><button type="button" class="lenke" data-del="${esc(t.id)}">Del</button><button type="button" class="lenke" data-rediger="${esc(t.id)}">Rediger</button><button type="button" class="lenke fare" data-slett="${esc(t.id)}">Slett</button></div></div>`).join('')}`;
  arkBilder.forEach((u) => URL.revokeObjectURL(u)); arkBilder = [];
  for (const el of $('ark').querySelectorAll('[data-bilder]')) {
    lager.bilderFor(el.dataset.bilder).then((l) => {
      for (const b of l) {
        const u = URL.createObjectURL(b.blob); arkBilder.push(u);
        el.insertAdjacentHTML('beforeend', `<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Bilde fra turen"></a>`);
      }
    }).catch(() => {});
  }
}
$('ark').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('logg' in b.dataset) apneTur(perId.get(valgt));
  if (b.dataset.del) apneDeling(perId.get(valgt), data.turer.find((t) => t.id === b.dataset.del));
  if (b.dataset.rediger) apneTur(perId.get(valgt), data.turer.find((t) => t.id === b.dataset.rediger));
  if (b.dataset.slett && confirm('Slette denne turen? Bildene fra turen slettes også.')) {
    const id = b.dataset.slett;
    if (lagre({ ...data, turer: data.turer.map((t) => (t.id === id ? { id, slettet: true, endret: Date.now() } : t)) }, `Slettet tur: ${navnFor(perId.get(valgt))}`)) {
      try { for (const x of await lager.bilderFor(id)) await lager.slettBilde(x.id); } catch { /* bildene er foreldreløse, men skader ikke */ }
    }
  }
  if ('endrepunkt' in b.dataset) { const p = perId.get(valgt); apnePunkt(p, { p }); }
  if ('flyttpunkt' in b.dataset) { const p = perId.get(valgt); await lukk(stabel.length); plasser({ p }); }
  if ('slettpunkt' in b.dataset && confirm('Slette punktet?')) {
    const p = perId.get(valgt);
    lagre({ ...data, punkter: data.punkter.map((x) => (x.id === p.id ? { id: p.id, slettet: true, endret: Date.now() } : x)) }, `Slettet punkt: ${navnFor(p)}`);
  }
});

/* ---------- Turskjema ---------- */
$('tTerning').innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<label><input type="radio" name="terning" value="${n}" aria-label="${n}"><span>${n}</span></label>`).join('');
let skjema = null; // { topp, tur, nye: [{ blob, url }], gamle: [{ id, blob, url }], fjernet: [id] }
function ryddBilder() { if (skjema) for (const b of [...skjema.nye, ...skjema.gamle]) URL.revokeObjectURL(b.url); skjema = null; }
// Trykk på det valgte terningkastet en gang til for å fjerne det
let varValgt = null;
$('tTerning').addEventListener('pointerdown', (e) => { const i = e.target.closest('label')?.querySelector('input'); varValgt = i?.checked ? i : null; });
$('tTerning').addEventListener('click', (e) => { if (e.target === varValgt) { e.target.checked = false; varValgt = null; } });

function apneTur(topp, tur = null) {
  const mitt = skjema = { topp, tur, nye: [], gamle: [], fjernet: [] };
  $('turTittel').textContent = tur ? 'Rediger tur' : 'Logg tur';
  $('turTopp').textContent = [navnFor(topp), hoydeTekst(topp)].filter(Boolean).join(', ');
  $('tDato').max = iDag(); $('tDato').value = tur?.dato || iDag();
  $('tKm').value = tur?.km ?? ''; $('tStigning').value = tur?.stigning ?? '';
  $('tNotat').value = tur?.notat || ''; $('tMed').value = tur?.med || '';
  for (const r of document.getElementsByName('terning')) r.checked = Number(r.value) === tur?.terning;
  $('tFil').value = ''; $('tLagre').disabled = false; tegnSkjemaBilder();
  apne('turDialog'); $('turSkjema').scrollTop = 0;
  if (tur) lager.bilderFor(tur.id).then((l) => { if (skjema === mitt) { mitt.gamle = l.map((b) => ({ ...b, url: URL.createObjectURL(b.blob) })); tegnSkjemaBilder(); } }).catch(() => {});
}
function tegnSkjemaBilder() {
  $('tBilder').innerHTML = [...skjema.gamle, ...skjema.nye].map((b, i) => `<button type="button" data-i="${i}" aria-label="Fjern bildet"><img src="${b.url}" alt=""></button>`).join('');
}
$('tBilder').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = Number(b.dataset.i), g = skjema.gamle.length;
  if (i < g) skjema.fjernet.push(skjema.gamle.splice(i, 1)[0].id); else skjema.nye.splice(i - g, 1);
  tegnSkjemaBilder();
});
async function krymp(fil) {
  const bm = await createImageBitmap(fil, { imageOrientation: 'from-image' });
  const s = Math.min(1, 1600 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
  c.width = Math.round(bm.width * s); c.height = Math.round(bm.height * s);
  c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); bm.close();
  return new Promise((ok, feil) => c.toBlob((b) => (b ? ok(b) : feil(new Error('bilde'))), 'image/jpeg', 0.84));
}
$('tFil').addEventListener('change', async (e) => {
  const mitt = skjema, filer = [...e.target.files];
  $('tLagre').disabled = true;
  for (const f of filer) {
    try { const blob = await krymp(f); if (skjema !== mitt) return; mitt.nye.push({ blob, url: URL.createObjectURL(blob) }); tegnSkjemaBilder(); } catch { meld('Kunne ikke lese bildet ' + f.name); }
  }
  $('tLagre').disabled = false; e.target.value = '';
});
$('turSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!skjema || $('tLagre').disabled) return;
  $('tLagre').disabled = true;
  const s = skjema, id = s.tur?.id || 't' + nyId();
  const terning = Number(document.querySelector('[name=terning]:checked')?.value) || null;
  const tall = (el) => (el.value === '' ? null : Number(el.value));
  const tur = { id, topp: s.tur?.topp || avtrykk(s.topp), dato: $('tDato').value, terning, km: tall($('tKm')), stigning: tall($('tStigning')), notat: $('tNotat').value.trim(), med: $('tMed').value.trim(), endret: Date.now() };
  let bildeFeil = false;
  try {
    for (const b of s.nye) await lager.lagreBilde({ id: 'b' + nyId(), tur: id, blob: b.blob });
    for (const b of s.fjernet) await lager.slettBilde(b);
  } catch { bildeFeil = true; }
  const ok = lagre({ ...data, turer: s.tur ? data.turer.map((t) => (t.id === id ? tur : t)) : [...data.turer, tur] }, `Tur: ${navnFor(s.topp)} ${tur.dato}`);
  if (!ok) { $('tLagre').disabled = false; return; }
  const iArk = stabel.some((x) => x.id === 'ark');
  await lukk(stabel.length - (iArk ? 1 : 0));
  if (!iArk) { byttFane('Kart'); visTopp(s.topp.id, true); }
  meld(bildeFeil ? 'Turen er lagret, men ikke alle bildene fikk plass.' : s.tur ? 'Turen er endret' : `${navnFor(s.topp)} er sanket!`);
  navigator.storage?.persist?.().catch(() => {});
});

/* ---------- Deling ---------- */
let deling = null; // { topp, tur, kilder: [{ blob, url }], valgt: indeks eller -1 for tegnet fjell, fil, url, nr }
function ryddDeling() { if (deling) { deling.kilder.forEach((k) => URL.revokeObjectURL(k.url)); if (deling.url) URL.revokeObjectURL(deling.url); } deling = null; $('delBilde').removeAttribute('src'); }
async function apneDeling(topp, tur) {
  const d = deling = { topp, tur, kilder: [], valgt: -1, fil: null, url: '', nr: 0 };
  $('delTekst').value = (tur.notat || '').replace(/\s+/g, ' ').slice(0, 160); $('delFil').value = '';
  $('delSend').disabled = $('delLast').disabled = true;
  apne('delDialog'); $('delSkjema').scrollTop = 0;
  const l = await lager.bilderFor(tur.id).catch(() => []);
  if (deling !== d) return;
  d.kilder = l.map((b) => ({ blob: b.blob, url: URL.createObjectURL(b.blob) }));
  if (d.kilder.length) d.valgt = 0;
  tegnDeling();
}
/** Lager bildet ferdig med en gang, fordi nettleseren krever at delemenyen åpnes rett etter trykket. */
async function tegnDeling() {
  const d = deling, nr = ++d.nr;
  $('delSend').disabled = $('delLast').disabled = true;
  $('delValg').innerHTML = [...d.kilder.map((k, i) => [i, `<img src="${k.url}" alt="">`]), [-1, '<span>Tegnet fjell</span>']]
    .map(([i, h]) => `<button type="button" data-i="${i}" aria-pressed="${i === d.valgt}" aria-label="${i < 0 ? 'Tegnet fjell' : `Bilde ${i + 1}`}">${h}</button>`).join('');
  try {
    const blob = await lagDelebilde({
      navn: d.topp.navn || naerNavn(d.topp), linje: [hoydeTekst(d.topp), d.topp.kommune].filter(Boolean).join(', '), dato: datoTekst(d.tur.dato),
      terning: d.tur.terning, tekst: $('delTekst').value.trim(), bilde: d.kilder[d.valgt]?.blob, format: $('delFormat').value,
    });
    if (deling !== d || nr !== d.nr) return;
    if (d.url) URL.revokeObjectURL(d.url);
    d.fil = new File([blob], `toppsanker-${d.tur.dato}.jpg`, { type: 'image/jpeg' });
    d.url = $('delBilde').src = URL.createObjectURL(blob);
    $('delSend').hidden = !navigator.canShare?.({ files: [d.fil] });
    $('delSend').disabled = $('delLast').disabled = false;
  } catch { if (deling === d && nr === d.nr) meld('Kunne ikke lage bildet. Prøv en annen bakgrunn.', 6000); }
}
$('delValg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { deling.valgt = Number(b.dataset.i); tegnDeling(); } });
$('delFormat').addEventListener('change', () => tegnDeling());
let delTimer;
$('delTekst').addEventListener('input', () => { $('delSend').disabled = $('delLast').disabled = true; clearTimeout(delTimer); delTimer = setTimeout(() => { if (deling) tegnDeling(); }, 350); });
$('delFil').addEventListener('change', async (e) => {
  const d = deling, f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const blob = await krymp(f);
    if (deling !== d) return;
    d.kilder.push({ blob, url: URL.createObjectURL(blob) }); d.valgt = d.kilder.length - 1; tegnDeling();
  } catch { meld('Kunne ikke lese bildet ' + f.name); }
});
$('delSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!deling?.fil || $('delSend').disabled || $('delSend').hidden) return;
  try { await navigator.share({ files: [deling.fil] }); } catch (err) {
    if (err.name !== 'AbortError') meld('Fikk ikke åpnet delemenyen. Last ned bildet og del det derfra.', 6000);
  }
});
$('delLast').addEventListener('click', () => { if (deling?.fil) Object.assign(document.createElement('a'), { href: deling.url, download: deling.fil.name }).click(); });

/* ---------- Egne punkter ---------- */
let nyPos = null;     // stedet skjemaet gjelder
let punktValg = {};   // { p: punktet som endres, navn: forslag til navn }
let plasserValg = {}, sirkel = null;
function plasser(valg = {}) {
  plasserValg = valg;
  byttFane('Kart');
  if (valg.omraade) {
    sirkel = L.circle(kart.getCenter(), { radius: forslag.radius, weight: 2, color: '#C9301C', fillOpacity: 0.06, interactive: false }).addTo(kart);
    kart.fitBounds(sirkel.getBounds(), { animate: false });
  }
  if (valg.p) kart.setView([valg.p.lat, valg.p.lon], Math.max(kart.getZoom(), 15), { animate: false });
  plasserHint();
  $('toppBtn').hidden = $('nyBtn').hidden = $('posBtn').hidden = true;
  apne('plasser');
}
function plasserHint() {
  $('plasserOk').textContent = plasserValg.omraade ? 'Finn turer her' : 'Velg dette stedet';
  if (plasserValg.omraade) $('plasserTekst').textContent = 'Dra kartet til sirkelen dekker området du vil gå i.';
  else $('plasserTekst').textContent = kart.getZoom() < 13 ? 'Zoom inn og dra kartet til krysset står på stedet.' : `Dra kartet til krysset står der ${plasserValg.p ? navnFor(plasserValg.p) : 'punktet'} skal være.`;
}
kart.on('zoomend', plasserHint);
kart.on('move', () => sirkel?.setLatLng(kart.getCenter()));
function plasserFerdig() { sirkel?.remove(); sirkel = null; $('toppBtn').hidden = $('nyBtn').hidden = $('posBtn').hidden = false; }
$('nyBtn').addEventListener('click', () => plasser());
$('plasserOk').addEventListener('click', async () => {
  const m = kart.getCenter();
  if (plasserValg.omraade) { await lukk(stabel.length); settForslag({ pos: { lat: m.lat, lon: m.lng }, gps: false }); byttFane('Forslag'); return; }
  apnePunkt({ lat: m.lat, lon: m.lng }, { ...plasserValg, nyttSted: true });
});

async function apnePunkt(pos, valg = {}) {
  if (stabel.at(-1)?.id === 'punktDialog') return;
  const { p } = valg;
  punktValg = valg;
  const min = nyPos = { lat: Math.round(pos.lat * 1e5) / 1e5, lon: Math.round(pos.lon * 1e5) / 1e5 };
  $('punktTittel').textContent = p ? 'Rediger punkt' : 'Nytt punkt';
  $('pNavn').value = p?.navn || valg.navn || ''; $('pKat').value = p?.kat || 't';
  const hentHoyde = !p || valg.nyttSted;
  $('pMoh').value = hentHoyde ? '' : p.moh ?? '';
  $('pStatus').textContent = hentHoyde ? 'Henter høyde …' : '';
  apne('punktDialog'); if (!p) $('pNavn').focus();
  if (!hentHoyde) return;
  try {
    const r = await fetch(`https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=4258&nord=${min.lat}&ost=${min.lon}`, { signal: AbortSignal.timeout(8000) });
    const z = (await r.json()).punkter?.[0]?.z;
    if (nyPos !== min) return;
    if (z == null) throw new Error();
    if (!$('pMoh').value) $('pMoh').value = Math.round(z);
    $('pStatus').textContent = 'Høyden er hentet fra Kartverket.';
  } catch { if (nyPos === min) $('pStatus').textContent = 'Fant ikke høyden. Du kan skrive den selv.'; }
}
$('punktSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  const navn = $('pNavn').value.trim(), gammel = punktValg.p;
  if (!navn || !nyPos) return;
  const moh = $('pMoh').value === '' ? null : Math.round(Number($('pMoh').value));
  const p = { id: gammel?.id || 'e' + nyId(), navn, kat: $('pKat').value, ...nyPos, moh, ca: false, endret: Date.now() };
  if (!lagre({ ...data, punkter: gammel ? data.punkter.map((x) => (x.id === p.id ? p : x)) : [...data.punkter, p] }, `${gammel ? 'Endret' : 'Nytt'} punkt: ${navn}`)) return;
  nyPos = null;
  await lukk(stabel.length);
  byttFane('Kart'); visTopp(p.id, true);
  meld(gammel ? 'Punktet er endret' : 'Punktet er lagt inn');
});

/* ---------- GPS ---------- */
let posMerke, posRing;
function finnPosisjon() {
  return new Promise((ok, feil) => {
    if (!navigator.geolocation) { feil(new Error('Denne enheten har ikke posisjon.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lon: p.coords.longitude, m: p.coords.accuracy }, ll = [pos.lat, pos.lon];
        if (!posMerke) {
          posRing = L.circle(ll, { radius: pos.m, weight: 1, color: '#1F66B0', fillOpacity: 0.12, interactive: false }).addTo(kart);
          posMerke = L.circleMarker(ll, { radius: 8, weight: 3, color: '#fff', fillColor: '#1F7AE0', fillOpacity: 1, interactive: false }).addTo(kart);
        }
        posRing.setLatLng(ll).setRadius(pos.m); posMerke.setLatLng(ll);
        ok(pos);
      },
      (e) => feil(new Error(e.code === 1 ? 'Appen har ikke lov til å bruke posisjonen. Slå den på i nettleserens innstillinger for siden.' : 'Fikk ikke tak i posisjonen. Prøv igjen under åpen himmel.')),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 5000 },
    );
  });
}
$('posBtn').addEventListener('click', async () => {
  try { const p = await finnPosisjon(); kart.setView([p.lat, p.lon], Math.max(kart.getZoom(), 14)); } catch (e) { meld(e.message, 6000); }
});
let sistePos = null;
$('toppBtn').addEventListener('click', async () => {
  const b = $('toppBtn');
  b.disabled = true; b.textContent = 'Finner posisjonen …';
  try {
    const pos = sistePos = await finnPosisjon();
    const naer = naermeste(pos, punkter);
    kart.setView([pos.lat, pos.lon], Math.max(kart.getZoom(), 14));
    $('gpsInnhold').innerHTML = `<div class="hode"><h2>${naer.length ? 'Hvilken topp er du på?' : 'Ingen kjente topper i nærheten'}</h2><button type="button" class="kryss" data-lukk aria-label="Lukk">✕</button></div>
      <p class="under">Posisjonen er nøyaktig på ${avstandTekst(Math.max(5, pos.m))}.</p>
      <div>${naer.map(({ p, m }) => `<button type="button" class="valg" data-id="${esc(p.id)}">${perTopp.has(p.id) ? merke(perTopp.get(p.id).length) : ''}<span><b>${esc(navnFor(p))}</b><small>${esc([p.navn ? KAT[p.kat] : '', hoydeTekst(p)].filter(Boolean).join(', '))}</small></span><em>${avstandTekst(m)}</em></button>`).join('')}</div>
      <p><button type="button" class="knapp lett" data-ny>Lag nytt punkt her</button></p>`;
    apne('gpsDialog');
  } catch (e) { meld(e.message, 6000); }
  b.disabled = false; b.textContent = 'Jeg er på toppen';
});
$('gpsInnhold').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b?.dataset.id) apneTur(perId.get(b.dataset.id));
  if (b && 'ny' in b.dataset) apnePunkt(sistePos);
});

/* ---------- Turforslag ---------- */
const VISES = 3;
let forslag = { pos: null, gps: false, radius: 4000, kat: '', froe: iDag(), fra: 0 };
try { forslag = { ...forslag, ...JSON.parse(localStorage.getItem('toppsanker.forslag') || '{}'), froe: iDag(), fra: 0 }; } catch { /* standard */ }
function settForslag(ny) {
  forslag = { ...forslag, fra: 0, ...ny };
  const { pos, gps, radius, kat } = forslag;
  try { localStorage.setItem('toppsanker.forslag', JSON.stringify({ pos, gps, radius, kat })); } catch { /* */ }
}
/** Navnløse punkter får navn etter nærmeste topp. */
function naerNavn(p) {
  const n = naermeste(p, punkter, 1500, 30).find((x) => x.p.navn);
  return n ? `${KAT[p.kat]} ved ${n.p.navn}` : navnFor(p);
}
function tegnForslag() {
  const { pos, gps, radius, kat, froe } = forslag, valg = (liste, v) => liste.map(([a, b]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${b}</option>`).join('');
  const alle = pos ? foreslaa(pos, punkter, perTopp, { radius, kat, froe }) : [];
  if (forslag.fra >= alle.length) forslag.fra = 0;
  const vis = alle.slice(forslag.fra, forslag.fra + VISES);
  const sted = pos && naermeste(pos, punkter, 4000, 30).find((x) => x.p.kommune)?.p.kommune;
  $('faneForslag').innerHTML = `<h2>Forslag til tur</h2><p class="under">Topper du ikke har logget ennå.</p>
    <div class="omraade"><button type="button" class="knapp" data-her>Der jeg er nå</button><button type="button" class="knapp lett" data-kart>Velg på kartet</button>
      <label>Innenfor<select id="fRadius">${valg([[2000, '2 km'], [4000, '4 km'], [8000, '8 km'], [15000, '15 km']], radius)}</select></label>
      <label>Type<select id="fKat">${valg([['', 'Alle'], ['t', 'Topper'], ['u', 'Utsiktspunkter']], kat)}</select></label></div>
    ${!pos ? '' : !punkter.length ? '<p>Laster topper …</p>' : `<p class="liten">${alle.length ? `${alle.length} ${alle.length === 1 ? 'forslag' : 'mulige turer'}` : 'Ingen turer igjen'} innen ${radius / 1000} km ${gps ? 'fra der du var' : 'fra stedet du valgte'}${sted ? ` i ${esc(sted)}` : ''}, i luftlinje.</p>`}
    ${vis.map(({ p, m }) => `<div class="forslag"><h3>${esc(p.navn || naerNavn(p))}</h3><p>${esc([p.navn ? KAT[p.kat] : '', hoydeTekst(p), stiTekst(p)].filter(Boolean).join(', '))}</p><p>${avstandTekst(m)} mot ${retning(pos, p)}</p>
      <div class="rad"><button type="button" class="lenke" data-id="${esc(p.id)}">Vis på kartet</button>${veiHtml(p)}</div></div>`).join('')}
    ${alle.length > VISES ? '<button type="button" class="knapp lett" data-andre>Vis andre forslag</button>' : ''}
    ${pos && punkter.length && !alle.length ? '<p>Prøv en større avstand, en annen type eller et annet område.</p>' : ''}`;
}
$('faneForslag').addEventListener('change', (e) => {
  settForslag(e.target.id === 'fRadius' ? { radius: Number(e.target.value) } : { kat: e.target.value });
  const id = e.target.id; tegnForslag(); $(id).focus();
});
$('faneForslag').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.id) { byttFane('Kart'); visTopp(b.dataset.id, true); }
  if ('andre' in b.dataset) { forslag.fra += VISES; tegnForslag(); $('faneForslag').scrollTop = 0; }
  if ('kart' in b.dataset) {
    if (forslag.pos) { byttFane('Kart'); kart.setView([forslag.pos.lat, forslag.pos.lon], kart.getZoom(), { animate: false }); }
    plasser({ omraade: true });
  }
  if ('her' in b.dataset) {
    b.disabled = true; b.textContent = 'Finner posisjonen …';
    try { const p = await finnPosisjon(); settForslag({ pos: { lat: p.lat, lon: p.lon }, gps: true }); } catch (err) { meld(err.message, 6000); }
    if (visFane === 'Forslag') tegnForslag();
  }
});

/* ---------- Søk ---------- */
function visSok() {
  const q = $('sok').value.trim(), treff = sok(punkter, q);
  $('sokListe').hidden = q.length < 2;
  $('sokListe').innerHTML = treff.map((p) => `<button type="button" class="valg" data-id="${esc(p.id)}">${perTopp.has(p.id) ? merke(perTopp.get(p.id).length) : ''}<span><b>${esc(navnFor(p))}</b><small>${esc([p.kommune, hoydeTekst(p)].filter(Boolean).join(', '))}</small></span></button>`).join('')
    || `<p class="liten">Ingen treff.</p><button type="button" class="valg" data-nytt><span><b>Legg inn «${esc(q)}» på kartet</b></span></button>`;
}
$('sok').addEventListener('input', visSok);
$('sok').addEventListener('focus', visSok);
$('sok').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('sokListe').querySelector('.valg')?.click(); });
$('sokListe').addEventListener('click', (e) => {
  const b = e.target.closest('.valg');
  if (!b) return;
  const q = $('sok').value.trim();
  $('sokListe').hidden = true; $('sok').value = ''; $('sok').blur();
  if ('nytt' in b.dataset) lukk(stabel.length).then(() => plasser({ navn: q.slice(0, 80) }));
  else visTopp(b.dataset.id, true);
});
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.sokrad, .sokliste')) $('sokListe').hidden = true; });

/* ---------- Faner ---------- */
function byttFane(navn) {
  visFane = navn;
  for (const f of ['Kart', 'Forslag', 'Turer', 'Tall']) $('fane' + f).hidden = f !== navn;
  for (const b of document.querySelectorAll('.faner button')) { if (b.dataset.fane === navn) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  if (navn === 'Kart') kart.invalidateSize();
  if (navn === 'Forslag') tegnForslag();
  if (navn === 'Turer') tegnTurer();
  if (navn === 'Tall') tegnTall();
}
document.querySelector('.faner').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b) { await lukk(stabel.length); byttFane(b.dataset.fane); }
});
const tom = () => `<div class="tom">${merke(1)}<h2>Ingen turer ennå</h2><p>Trykk på en topp i kartet for å logge en tur du har gått.</p><button type="button" class="knapp" data-kart>Åpne kartet</button></div>`;
/** Turens topp slik den heter i dag: id-en kan ha flyttet seg når kartdataene bygges på nytt. */
function toppFor() { const m = new Map(); for (const [id, l] of perTopp) for (const t of l) m.set(t.id, perId.get(id)); return m; }
function tegnTurer() {
  const turer = levende(data.turer).sort((a, b) => b.dato.localeCompare(a.dato) || b.endret - a.endret), topp = toppFor();
  const aar = Map.groupBy ? Map.groupBy(turer, (t) => t.dato.slice(0, 4)) : turer.reduce((m, t) => m.set(t.dato.slice(0, 4), [...(m.get(t.dato.slice(0, 4)) || []), t]), new Map());
  $('faneTurer').innerHTML = turer.length ? [...aar].map(([a, l]) => `<div class="aar"><h2>${a}</h2><span>${l.length} ${l.length === 1 ? 'tur' : 'turer'}</span></div>
    <div class="liste">${l.map((t) => { const p = topp.get(t.id); return `<button type="button" class="valg" data-id="${esc(p.id)}">${merke(perTopp.get(p.id).length)}<span><b>${esc(navnFor(p))}</b><small>${datoTekst(t.dato)}${p.moh != null ? ', ' + hoydeTekst(p) : ''}</small>${t.notat ? `<br><small>${esc(t.notat.length > 90 ? t.notat.slice(0, 88) + '…' : t.notat)}</small>` : ''}</span>${kastHtml(t.terning)}</button>`; }).join('')}</div>`).join('') : tom();
}
let kortBilder = [];
/** Statistikksiden settes sammen av bolker i rekkefølgen skinnet bestemmer (js/skins.js). */
const BOLKER = {
  tall3: (s) => tallBoks([[s.topper, s.topper === 1 ? 'topp' : 'ulike topper'], [s.stigning, 'høydemeter'], [s.km, 'kilometer', 1]]) + maalHint(s),
  tall4: (s) => tallBoks([[s.topper, s.topper === 1 ? 'topp' : 'ulike topper'], [s.turer, s.turer === 1 ? 'tur' : 'turer'], [s.stigning, 'høydemeter'], [s.km, 'kilometer', 1]], 'fire') + maalHint(s),
  antall: (s) => `<p class="liten">${s.turer} ${s.turer === 1 ? 'tur' : 'turer'} og ${s.utsikt} ${s.utsikt === 1 ? 'utsiktspunkt' : 'utsiktspunkter'} i loggen.</p>`,
  aar: (s) => { const m = Math.max(...s.aarliste.map((x) => x[1])); return `<h3>Turer per år</h3><div class="stolper">${s.aarliste.map(([a, n]) => `<span>${a}</span><i class="${n ? '' : 'null'}" style="width:${(n / m) * 100}%"></i><b>${n}</b>`).join('')}</div>`; },
  maaned: (s) => { const m = Math.max(...s.maaneder); return `<h3>Turer per måned i ${s.sisteAar}</h3><div class="maaneder">${s.maaneder.map((n, i) => `<span>${n ? `<b>${n}</b>` : ''}<i class="${n ? '' : 'null'}"${n ? ` style="height:${(n / m) * 100}px"` : ''}></i>${'JFMAMJJASOND'[i]}</span>`).join('')}</div>`; },
  posisjon: (s) => `<h3>Ytterpunkter</h3><ol class="radliste">${s.ytterpunkter.map(([n, b]) => tallRad(b, `${b.p.lat.toFixed(4)}° N ${b.p.lon.toFixed(4)}° Ø`, `${n}: `)).join('')}</ol>`,
  hoyest: (s) => (s.hoyest.length ? `<h3>Høyeste topper</h3><ol class="radliste">${s.hoyest.map((b) => tallRad(b, hoydeTekst(b.p))).join('')}</ol>` : ''),
  oftest: (s) => (s.oftest.length ? `<h3>Oftest besøkt</h3><ol class="radliste">${s.oftest.map((b) => tallRad(b, `${b.n} turer`)).join('')}</ol>` : ''),
  kommuner: (s) => (s.kommuner.length ? `<h3>Topper sanket per kommune</h3><div class="stolper">${s.kommuner.map(([k, x]) => `<span>${esc(k)}</span><i style="width:${(x.besokt / s.kommuner[0][1].besokt) * 100}%"></i><b>${x.besokt} av ${x.alle}</b>`).join('')}</div>` : ''),
  stempler: () => `<h3>Stempler</h3><div class="stempler">${[...perTopp].sort((a, b) => b[1][0].dato.localeCompare(a[1][0].dato)).slice(0, 60).map(([id, l]) => { const p = perId.get(id); return `<button type="button" data-id="${esc(id)}" aria-label="${esc(navnFor(p))}">${stempelSvg(navnFor(p), p.moh != null ? `${p.moh} M` : '', l[0].dato.split('-').reverse().join('.'), esc)}</button>`; }).join('')}</div>`,
  dagbok: () => { const topp = toppFor(); return `<h3>Turdagbok</h3><div class="dagbok">${sisteTurer(5).map((t) => { const p = topp.get(t.id); return `<button type="button" data-id="${esc(p.id)}"><small>${datoTekst(t.dato)}</small><b>${esc(navnFor(p))}</b>${t.notat ? `<p>${esc(t.notat.length > 180 ? `${t.notat.slice(0, 178)}…` : t.notat)}</p>` : ''}</button>`; }).join('')}</div>`; },
  kort: () => { const topp = toppFor(); return `<div class="kortrad">${sisteTurer(6).map((t) => { const p = topp.get(t.id); return `<button type="button" class="kort" data-id="${esc(p.id)}" data-tur="${esc(t.id)}"><svg class="bak" viewBox="0 0 400 180" preserveAspectRatio="none" aria-hidden="true"><path fill="#fff" opacity=".75" d="M0 180V90l70-40 60 45 90-85 80 75 50-30 50 40v85z"/><path fill="#14407A" opacity=".55" d="M0 180v-50l90-35 80 40 100-55 130 60v40z"/></svg><span><b>${esc(navnFor(p))}</b>${[datoTekst(t.dato), hoydeTekst(p), maalTekst(t)].filter(Boolean).join(', ')}</span></button>`; }).join('')}</div>`; },
};
const tallBoks = (l, klasse = '') => `<div class="tall ${klasse}">${l.map(([n, tekst, d]) => `<div><b>${n == null ? '–' : nb(n, d)}</b><span>${tekst}</span></div>`).join('')}</div>`;
const maalHint = (s) => (s.km == null || s.stigning == null ? '<p class="liten">Fyll inn lengde og stigning på turene for å få med høydemeter og kilometer.</p>' : '');
const tallRad = (b, hoyre, foran = '') => `<li><button type="button" data-id="${esc(b.p.id)}"><span>${foran}${esc(navnFor(b.p))}</span><span>${hoyre}</span></button></li>`;
const sisteTurer = (n) => levende(data.turer).sort((a, b) => b.dato.localeCompare(a.dato) || b.endret - a.endret).slice(0, n);
function tegnTall() {
  kortBilder.forEach((u) => URL.revokeObjectURL(u)); kortBilder = [];
  if (!levende(data.turer).length) { $('faneTall').innerHTML = tom(); return; }
  const s = statistikk(data.turer, punkter);
  $('faneTall').innerHTML = skin.tall.map((b) => BOLKER[b](s)).join('');
  for (const el of $('faneTall').querySelectorAll('[data-tur]')) {
    lager.bilderFor(el.dataset.tur).then(([b]) => {
      if (!b || !el.isConnected) return;
      const u = URL.createObjectURL(b.blob); kortBilder.push(u);
      el.querySelector('svg').outerHTML = `<img src="${u}" alt="">`;
    }).catch(() => {});
  }
}
for (const f of ['faneTurer', 'faneTall']) $(f).addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  byttFane('Kart');
  if (b.dataset.id) visTopp(b.dataset.id, true);
});

/* ---------- Kopi ---------- */
const lesUrl = (blob) => new Promise((ok, feil) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = feil; r.readAsDataURL(blob); });
$('eksport').addEventListener('click', async () => {
  let bilder = [];
  try { bilder = await Promise.all((await lager.alleBilder()).map(async (b) => ({ id: b.id, tur: b.tur, data: await lesUrl(b.blob) }))); } catch { meld('Bildene kunne ikke leses. Kopien inneholder bare turene.', 6000); }
  const u = URL.createObjectURL(new Blob([JSON.stringify({ ...data, app: 'ToppSanker', bilder })], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: u, download: `toppsanker-${iDag()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
});
$('import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); } catch { /* under */ }
  if (!gyldigData(d)) { meld('Fila er ikke en ToppSanker-kopi.', 6000); return; }
  const for_ = levende(data.turer).length;
  if (!lagre(flett(data, { turer: d.turer, punkter: d.punkter }), 'Turer fra sikkerhetskopi')) return;
  let feil = false;
  for (const b of d.bilder || []) {
    if (!/^data:image\//.test(b.data) || !levende(data.turer).some((t) => t.id === b.tur)) continue;
    try { await lager.lagreBilde({ id: String(b.id), tur: String(b.tur), blob: await (await fetch(b.data)).blob() }); } catch { feil = true; }
  }
  oppdater();
  meld(feil ? 'Turene er hentet inn, men ikke alle bildene.' : `Kopien er hentet inn, ${levende(data.turer).length - for_} nye turer`, 5000);
});

/* ---------- Skins ---------- */
function visSkin() {
  document.documentElement.dataset.skin = skin.id;
  document.querySelector('meta[name=theme-color]').content = skin.tema;
  if (grunnkart.options.lag !== skin.kart) { grunnkart.options.lag = skin.kart; grunnkart.redraw(); }
  if (skin.relieff) relieff.addTo(kart); else relieff.remove();
  $('skinListe').innerHTML = SKINS.map((s) => `<button type="button" data-skin-id="${s.id}" aria-pressed="${s === skin}"><span class="prove">${s.prover.map((f) => `<i style="background:${f}"></i>`).join('')}</span><span><b>${s.navn}</b><small>${s.txt}</small></span></button>`).join('');
}
$('skinBtn').addEventListener('click', () => apne('skinDialog'));
$('skinListe').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  skin = finnSkin(b.dataset.skinId);
  try { localStorage.setItem('toppsanker.skin', skin.id); } catch { /* gjelder til siden lukkes */ }
  visSkin(); oppdater();
  $('skinListe').querySelector('[aria-pressed=true]').focus();
});
visSkin();

/* ---------- Oppstart ---------- */
$('aiBtn').addEventListener('click', () => apne('aiInfo'));
visSynk();
fetch('data/topper.json').then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((j) => {
  grunnlag = lesTopper(j);
  const n = (x) => x.toLocaleString('nb-NO');
  $('dataInfo').textContent = `Oppdatert ${datoTekst(j.meta.laget)}: ${n(j.meta.topper)} topper og ${n(j.meta.utsikt)} utsiktspunkter.`;
  oppdater();
}).catch(() => { oppdater(); meld('Fikk ikke hentet toppene. Prøv igjen når du har nett.', 6000); });
send();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
