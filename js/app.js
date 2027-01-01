import { VERSION } from './version.js?v=1.10.0';
import {
  esc, KAT, avstand, avstandTekst, hoydeTekst, navnFor, lesTopper, naermeste, sok, levende, nyId, iDag, datoTekst, avtrykk,
  kobleTurer, gyldigData, flett, statistikk, vardeSvg, terningSvg, SYMBOL, KATFARGE, finnSymbol, symbolSvg, FIGURER, figurSvg, foreslaa, retning,
  grupper, finnHurtig, ryddKladd, lagreFelles, VIL, kobleLister, leggTil, slettIder, STJERNE, VILFARGE, stjerneSvg,
} from './logikk.js?v=1.10.0';
import * as lager from './lager.js?v=1.10.0';
import { KOMMUNETOPPER, medKommunetopper, hoyesteI } from './lister.js?v=1.10.0';
import { SKINS, finnSkin } from './skins.js?v=1.10.0';
import { lagDelebilde } from './del.js?v=1.10.0';
import { synk, sjekkNokkel } from './github.js?v=1.10.0';

const $ = (id) => document.getElementById(id);
// 1.0.0 er WMTS-versjonen hos Kartverket, ikke appens versjon
const TOPO = 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png';
let skin = finnSkin(document.documentElement.dataset.skin);
$('versionTop').textContent = 'v' + VERSION;

let data = lager.lesData();
let grunnlag = [];                 // topper fra data/topper.json
let punkter = [];                  // grunnlag + egne punkter + punkter som bare finnes i turene
let perId = new Map(), perTopp = new Map(), paaListe = new Map(), kommunerader = [];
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
    if (id === 'fellesDialog') fskjema = null;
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
L.tileLayer(TOPO, { maxZoom: 18, maxNativeZoom: 18, attribution: '© <a href="https://www.kartverket.no/">Kartverket</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(kart);
/** Rund prikk med symbol inni, tegnet på lerretet så tusenvis av punkter går fort. */
let symbolvalg = { t: '', u: '' };
try { symbolvalg = { ...symbolvalg, ...JSON.parse(localStorage.getItem('toppsanker.symbol') || '{}') }; } catch { /* standard */ }
const vilGaa = (id) => !!paaListe.get(VIL)?.has(id);
const symbol = (p) => (vilGaa(p.id) ? stjerneSvg() : symbolSvg(p, symbolvalg[p.kat]));
let tegn2d;
function lagTegn() {
  tegn2d = Object.fromEntries(['t', 'u'].map((k) => { const s = finnSymbol(k, symbolvalg[k]); return [k, { hvit: new Path2D(s.hvit), hull: new Path2D(s.hull), strek: new Path2D(s.strek) }]; }));
  tegn2d[VIL] = { hvit: new Path2D(STJERNE), hull: new Path2D(), strek: new Path2D() };
}
lagTegn();
const Symbolprikk = L.CircleMarker.extend({
  _updatePath() {
    const v = this._renderer;
    v._updateCircle(this);
    if (!v._drawing || this._empty()) return;
    const { kat, tegn, fillColor } = this.options, c = v._ctx, f = this._radius / 11;
    c.save(); c.globalAlpha = 1;
    c.translate(this._point.x, this._point.y); c.scale(f, f); c.translate(-12, -12);
    c.fillStyle = c.strokeStyle = tegn; c.fill(tegn2d[kat].hvit);
    c.lineWidth = 1.7; c.lineCap = 'round'; c.stroke(tegn2d[kat].strek);
    c.fillStyle = fillColor; c.fill(tegn2d[kat].hull);
    c.restore();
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
  const besokt = perTopp.has(p.id), d = besokt ? 54 : 38;
  L.marker([p.lat, p.lon], {
    icon: L.divIcon({ className: 'valgtboks', html: besokt ? '' : symbol(p), iconSize: [d, d], iconAnchor: [d / 2, d / 2 + (besokt ? 14 : 0)] }),
    interactive: false, keyboard: false, zIndexOffset: -1000,
  }).bindTooltip(esc(navnFor(p)), { permanent: true, direction: 'top', offset: [0, besokt ? -42 : -20], className: 'valgtnavn' }).addTo(valgtLag);
}

function tegnKart() {
  lag.clearLayers();
  const filter = $('filter').value, omraade = kart.getBounds().pad(0.1), zoom = kart.getZoom();
  let ubesokt = [], skjult = 0;
  const bare = filter === 'vil' ? new Set(paaListe.get(VIL)?.keys()) : filter === 'liste' ? new Set(finnListe(kartliste)?.ider) : null;
  for (const p of punkter) {
    const turer = perTopp.get(p.id);
    if (filter === 'u' && p.kat !== 'u') continue;
    if (bare && !bare.has(p.id)) continue;
    if (!omraade.contains([p.lat, p.lon])) continue;
    if (turer) {
      if (filter === 'ikke') continue;
      L.marker([p.lat, p.lon], {
        icon: L.divIcon({ className: 'vardeboks', html: vardeSvg(turer.length) + (vilGaa(p.id) ? stjerneSvg() : ''), iconSize: [30, 34], iconAnchor: [15, 32] }),
        title: `${navnFor(p)}, ${turer.length} ${turer.length === 1 ? 'tur' : 'turer'}`, alt: navnFor(p),
      }).on('click', () => visTopp(p.id)).addTo(lag);
    } else if (filter !== 'besokt') ubesokt.push(p);
  }
  // Utzoomet vises bare den høyeste toppen i hver rute på 44 x 44 piksler, så kartet kan leses overalt
  if (zoom < 12 && !bare) {
    const fast = (p) => p.egen || vilGaa(p.id), alle = ubesokt.length, egne = ubesokt.filter(fast);
    ubesokt = ubesokt.filter((p) => !fast(p));
    const ruter = new Map();
    for (const p of ubesokt) {
      const xy = kart.project([p.lat, p.lon], zoom), k = `${Math.floor(xy.x / 44)},${Math.floor(xy.y / 44)}`;
      if (!ruter.has(k) || (p.moh || 0) > (ruter.get(k).moh || 0)) ruter.set(k, p);
    }
    ubesokt = [...ruter.values(), ...egne]; skjult = alle - ubesokt.length;
  }
  for (const p of ubesokt.sort((a, b) => vilGaa(a.id) - vilGaa(b.id))) {
    const vil = vilGaa(p.id), f = KATFARGE[p.kat];
    if (vil) {
      new Symbolprikk([p.lat, p.lon], { renderer: lerret, kat: VIL, radius: zoom < 11 ? 10 : 12, weight: 2, color: '#fff', fillColor: VILFARGE, tegn: '#fff', fillOpacity: 1 })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); visTopp(p.id); }).addTo(lag);
      continue;
    }
    new Symbolprikk([p.lat, p.lon], { renderer: lerret, kat: p.kat, radius: zoom < 11 ? 8 : 10, weight: 2, color: p.egen ? f : '#fff', fillColor: p.egen ? '#fff' : f, tegn: p.egen ? f : '#fff', fillOpacity: 1 })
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
  const lister = kobleLister(data.merker, [...grunnlag, ...egne, ...ekstra]);
  punkter = [...grunnlag, ...egne, ...ekstra, ...lister.ekstra]; paaListe = lister.perListe;
  perId = new Map(punkter.map((p) => [p.id, p]));
  perTopp = pt;
}
function oppdater() {
  regnUt(); visListevalg(); visHurtig(); tegnKart();
  if (valgt) { if (perId.has(valgt)) tegnArk(); else lukk(); }
  if (visFane === 'Forslag') tegnForslag();
  if (visFane === 'Lister') tegnLister();
  if (visFane === 'Turer') tegnTurer();
  if (visFane === 'Tall') tegnTall();
  if (!$('listeDialog').hidden) tegnListe();
  if (!$('velgDialog').hidden) tegnVelg();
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
const kastHtml = (n) => (n ? `<span class="kast" role="img" aria-label="Terningkast ${n}">${terningSvg(n)}</span>` : '');
const stiTekst = (p) => (p.sti == null ? '' : p.sti ? 'Sti i nærheten' : 'Ingen kjent sti');
const veiHtml = (p) => `<a class="lenke" href="https://www.google.com/maps/dir/?api=1&amp;destination=${p.lat},${p.lon}" target="_blank" rel="noopener">Veibeskrivelse</a>`;
const nb = (x, d = 0) => x.toLocaleString('nb-NO', { maximumFractionDigits: d });
const maalTekst = (t) => [t.km != null ? `${nb(t.km, 1)} km` : '', t.stigning != null ? `${nb(t.stigning)} m stigning` : ''].filter(Boolean).join(', ');
/** «Del av Romjulsløp: 3 topper, 12 km». */
function fellesTekst(id) {
  const g = grupper(data.turer, data.felles).find((x) => x.id === id);
  return `Del av ${esc(g.felles.navn || 'en tur')}: ${[`${g.turer.length} ${g.turer.length === 1 ? 'topp' : 'topper'}`, maalTekst(g)].filter(Boolean).join(', ')}`;
}
let arkBilder = [];
function tegnArk() {
  merkValgt();
  const p = perId.get(valgt), turer = perTopp.get(valgt) || [], listenavn = egneLister().filter((l) => l.ider.includes(valgt)).map((l) => l.navn);
  $('ark').innerHTML = `<div class="hode"><h2>${symbol(p)}${esc(navnFor(p))}</h2><button type="button" class="kryss" data-lukk aria-label="Lukk">✕</button></div>
    <p class="under">${esc([p.navn || p.egen ? KAT[p.kat] : '', hoydeTekst(p), p.kommune, stiTekst(p)].filter(Boolean).join(', '))}</p>
    <div class="rad"><button type="button" class="knapp" data-logg>${turer.length ? 'Logg ny tur' : 'Logg tur'}</button>${veiHtml(p)}</div>
    <div class="rad listerad"><button type="button" class="knapp lett vil" data-vil aria-pressed="${vilGaa(p.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${STJERNE}"/></svg>${turer.length ? 'Vil gå igjen' : 'Vil gå'}</button><button type="button" class="knapp lett" data-tilliste>Legg i liste</button></div>
    ${listenavn.length ? `<p class="liten">På ${listenavn.length === 1 ? 'lista' : 'listene'} ${esc(listenavn.join(', '))}</p>` : ''}
    ${p.egen ? `<div class="rad egenrad"><button type="button" class="lenke" data-endrepunkt>Rediger punkt</button><button type="button" class="lenke" data-flyttpunkt>Flytt</button>${turer.length ? '' : '<button type="button" class="lenke fare" data-slettpunkt>Slett punkt</button>'}</div>` : ''}
    ${turer.length ? '<h3>' + (turer.length === 1 ? '1 tur' : turer.length + ' turer') + '</h3>' : ''}
    ${turer.map((t) => `<div class="tur"><div class="turhode"><span>${datoTekst(t.dato)}</span>${kastHtml(t.terning)}</div>
      ${t.felles ? `<p class="liten">${fellesTekst(t.felles)}</p>` : maalTekst(t) ? `<p class="liten">${maalTekst(t)}</p>` : ''}${t.notat ? `<p>${esc(t.notat)}</p>` : ''}${t.med ? `<p class="liten">Med: ${esc(t.med)}</p>` : ''}
      <div class="bilder" data-bilder="${esc(t.id)}"></div>
      <div class="rad"><button type="button" class="lenke" data-del="${esc(t.id)}">Del</button><button type="button" class="lenke" data-rediger="${esc(t.id)}">Rediger</button><button type="button" class="lenke" data-felles="${esc(t.id)}">${t.felles ? 'Hele turen' : 'Flere topper'}</button><button type="button" class="lenke fare" data-slett="${esc(t.id)}">Slett</button></div></div>`).join('')}`;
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
  if ('vil' in b.dataset) { const paa = !vilGaa(valgt); settPaaListe(VIL, valgt, paa); $('ark').querySelector('[data-vil]').focus(); }
  if ('tilliste' in b.dataset) { tegnVelg(); apne('velgDialog'); }
  if (b.dataset.del) apneDeling(perId.get(valgt), data.turer.find((t) => t.id === b.dataset.del));
  if (b.dataset.rediger) apneTur(perId.get(valgt), data.turer.find((t) => t.id === b.dataset.rediger));
  if (b.dataset.felles) apneFelles(data.turer.find((t) => t.id === b.dataset.felles));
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
    lagre({ ...data, punkter: data.punkter.map((x) => (x.id === p.id ? { id: p.id, slettet: true, endret: Date.now() } : x)), merker: slettIder(data.merker, [...paaListe.values()].flatMap((m) => m.get(p.id) || []).map((m) => m.id)) }, `Slettet punkt: ${navnFor(p)}`);
  }
});

/* ---------- Turskjema ---------- */
$('tTerning').innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<label><input type="radio" name="terning" value="${n}" aria-label="${n}"><span>${terningSvg(n)}</span></label>`).join('');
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
  // Dato, lengde og turfølge hører til hele turen når den har flere topper
  $('turSkjema').classList.toggle('del-av', !!tur?.felles);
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
const oppfylt = (id, dato) => (paaListe.get(VIL)?.get(id) || []).filter((m) => !perTopp.has(id) || dato >= iDag(new Date(m.endret)));
$('turSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!skjema || $('tLagre').disabled) return;
  $('tLagre').disabled = true;
  const s = skjema, id = s.tur?.id || 't' + nyId();
  const terning = Number(document.querySelector('[name=terning]:checked')?.value) || null;
  const tall = (el) => (el.value === '' ? null : Number(el.value));
  const { kladd, ...gammel } = s.tur || {};
  const tur = { ...gammel, id, topp: s.tur?.topp || avtrykk(s.topp), dato: $('tDato').value, terning, km: tall($('tKm')), stigning: tall($('tStigning')), notat: $('tNotat').value.trim(), med: $('tMed').value.trim(), endret: Date.now() };
  let bildeFeil = false;
  try {
    for (const b of s.nye) await lager.lagreBilde({ id: 'b' + nyId(), tur: id, blob: b.blob });
    for (const b of s.fjernet) await lager.slettBilde(b);
  } catch { bildeFeil = true; }
  // Ønsket er oppfylt når turen er gått. En eldre tur på en topp du vil tilbake til, rører ikke lista
  const onske = s.tur ? [] : oppfylt(s.topp.id, tur.dato);
  const ok = lagre({ ...data, merker: slettIder(data.merker, onske.map((m) => m.id)), turer: s.tur ? data.turer.map((t) => (t.id === id ? tur : t)) : [...data.turer, tur] }, `Tur: ${navnFor(s.topp)} ${tur.dato}`);
  if (!ok) { $('tLagre').disabled = false; return; }
  const iArk = stabel.some((x) => x.id === 'ark');
  await lukk(stabel.length - (iArk ? 1 : 0));
  if (!iArk) { byttFane('Kart'); visTopp(s.topp.id, true); }
  meld(bildeFeil ? 'Turen er lagret, men ikke alle bildene fikk plass.' : s.tur ? 'Turen er endret' : `${navnFor(s.topp)} er sanket!${onske.length ? ' Den er tatt bort fra Vil gå.' : ''}`);
  navigator.storage?.persist?.().catch(() => {});
});

/* ---------- Deling ---------- */
let deling = null; // { topp, tur, kilder: [{ blob, url }], valgt: indeks eller -1 for tegnet fjell, fil, url, nr }
function ryddDeling() { if (deling) { deling.kilder.forEach((k) => URL.revokeObjectURL(k.url)); if (deling.url) URL.revokeObjectURL(deling.url); } deling = null; $('delBilde').removeAttribute('src'); }
async function apneDeling(topp, tur, { linje = '', ider = [tur.id] } = {}) {
  const d = deling = { topp, tur, linje, kilder: [], valgt: -1, fil: null, url: '', nr: 0 };
  $('delTekst').value = (tur.notat || '').replace(/\s+/g, ' ').slice(0, 160); $('delFil').value = '';
  $('delSend').disabled = $('delLast').disabled = true;
  apne('delDialog'); $('delSkjema').scrollTop = 0;
  const l = (await Promise.all(ider.map((i) => lager.bilderFor(i).catch(() => [])))).flat();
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
      navn: d.topp.navn || naerNavn(d.topp), linje: d.linje || [hoydeTekst(d.topp), d.topp.kommune].filter(Boolean).join(', '), dato: datoTekst(d.tur.dato),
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
  $('bunnrad').hidden = $('nyBtn').hidden = $('posBtn').hidden = true;
  apne('plasser');
}
function plasserHint() {
  $('plasserOk').textContent = plasserValg.omraade ? 'Finn turer her' : 'Velg dette stedet';
  if (plasserValg.omraade) $('plasserTekst').textContent = 'Dra kartet til sirkelen dekker området du vil gå i.';
  else $('plasserTekst').textContent = kart.getZoom() < 13 ? 'Zoom inn og dra kartet til krysset står på stedet.' : `Dra kartet til krysset står der ${plasserValg.p ? navnFor(plasserValg.p) : 'punktet'} skal være.`;
}
kart.on('zoomend', plasserHint);
kart.on('move', () => sirkel?.setLatLng(kart.getCenter()));
function plasserFerdig() { sirkel?.remove(); sirkel = null; $('bunnrad').hidden = $('nyBtn').hidden = $('posBtn').hidden = false; }
$('nyBtn').addEventListener('click', () => plasser());
$('plasserOk').addEventListener('click', async () => {
  const m = kart.getCenter();
  if (plasserValg.omraade) { await lukk(stabel.length); settForslag({ pos: { lat: m.lat, lon: m.lng }, gps: false }); byttFane('Forslag'); return; }
  apnePunkt({ lat: m.lat, lon: m.lng }, { ...plasserValg, nyttSted: true });
});

async function finnHoyde({ lat, lon }) {
  const r = await fetch(`https://ws.geonorge.no/hoydedata/v1/punkt?koordsys=4258&nord=${lat}&ost=${lon}`, { signal: AbortSignal.timeout(8000) });
  return (await r.json()).punkter?.[0]?.z;
}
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
    const z = await finnHoyde(min);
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
let posMerke, posRing, posPrikk;
let figur = '';                    // tom til brukeren har valgt
try { const f = localStorage.getItem('toppsanker.figur'); if (Object.hasOwn(FIGURER, f)) figur = f; } catch { /* mann vises */ }
const figurIkon = () => L.divIcon({ className: 'figurboks', html: figurSvg(figur || 'mann'), iconSize: [48, 62], iconAnchor: [24, 60] });
let leting = null;                 // pågående søk deles, så flere trykk ikke starter flere
function finnPosisjon() {
  if (leting) return leting;
  const b = $('posBtn');
  b.classList.add('leter'); b.setAttribute('aria-busy', 'true');
  leting = hentPosisjon().finally(() => { leting = null; b.classList.remove('leter'); b.removeAttribute('aria-busy'); });
  return leting;
}
function hentPosisjon() {
  return new Promise((ok, feil) => {
    if (!navigator.geolocation) { feil(new Error('Denne enheten har ikke posisjon.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lon: p.coords.longitude, m: p.coords.accuracy }, ll = [pos.lat, pos.lon];
        if (!posMerke) {
          posRing = L.circle(ll, { radius: pos.m, weight: 1, color: '#1F66B0', fillOpacity: 0.12, interactive: false }).addTo(kart);
          posPrikk = L.circleMarker(ll, { radius: 5, weight: 2, color: '#fff', fillColor: '#1F7AE0', fillOpacity: 1, interactive: false }).addTo(kart);
          posMerke = L.marker(ll, { icon: figurIkon(), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(kart);
        }
        posRing.setLatLng(ll).setRadius(pos.m); posPrikk.setLatLng(ll); posMerke.setLatLng(ll);
        ok(pos);
      },
      (e) => feil(new Error(e.code === 1 ? 'Appen har ikke lov til å bruke posisjonen. Slå den på i nettleserens innstillinger for siden.' : 'Fikk ikke tak i posisjonen. Prøv igjen under åpen himmel.')),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 5000 },
    );
  });
}
$('posBtn').addEventListener('click', async () => {
  try { const p = await finnPosisjon(); kart.setView([p.lat, p.lon], Math.max(kart.getZoom(), 14)); if (!figur && !stabel.length) { visFigurer(); apne('skinDialog'); } } catch (e) { meld(e.message, 6000); }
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
      <div>${naer.map(({ p, m }) => `<button type="button" class="valg" data-id="${esc(p.id)}">${perTopp.has(p.id) ? vardeSvg(perTopp.get(p.id).length) : symbol(p)}<span><b>${esc(navnFor(p))}</b><small>${esc([p.navn ? KAT[p.kat] : '', hoydeTekst(p)].filter(Boolean).join(', '))}</small></span><em>${avstandTekst(m)}</em></button>`).join('')}</div>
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

/* ---------- Hurtiglogg ---------- */
// Turen som pågår huskes på enheten, så den overlever at appen lukkes. Etter seks timer uten logging er den over.
const HURTIG = 'toppsanker.hurtig';
function settHurtig(h) { try { if (h) localStorage.setItem(HURTIG, JSON.stringify(h)); else localStorage.removeItem(HURTIG); } catch { /* da blir neste logging en ny tur */ } }
function hurtigtur() {
  let h; try { h = JSON.parse(localStorage.getItem(HURTIG)); } catch { /* ingen */ }
  if (!h || Date.now() - h.sist > 6 * 3600e3) return null;
  return grupper(data.turer, data.felles).find((g) => g.id === h.id) || null;
}
let hurtigLeter = false;
function visHurtig() {
  const g = hurtigtur();
  $('hurtigBar').hidden = !g; $('toppBtn').hidden = !!g;
  $('bunnrad').classList.toggle('bred', !!g); $('faneKart').classList.toggle('paagaar', !!g);
  $('hurtigTekst').textContent = hurtigLeter ? 'Finner deg …' : g ? 'Logg neste' : 'Hurtiglogg';
  $('hurtigBtn').disabled = hurtigLeter;
  if (g) $('hurtigInfo').innerHTML = `<b>${g.turer.length} ${g.turer.length === 1 ? 'topp' : 'topper'}</b><span>Sist: ${esc(navnFor(toppFor().get(g.turer.at(-1).id)))}</span>`;
  document.querySelector('[data-fane=Turer]').classList.toggle('prikk', grupper(data.turer, data.felles).some((x) => x.kladd && x.id !== g?.id));
}
const vibrer = (m) => { try { navigator.vibrate?.(m); } catch { /* ikke støttet */ } };
async function hurtiglogg() {
  if (hurtigLeter) return;
  if (!grunnlag.length) { meld('Toppene er ikke lastet ennå. Prøv igjen om litt.'); return; }
  hurtigLeter = true; visHurtig();
  try {
    const pos = await finnPosisjon(), g = hurtigtur(), id = g?.id || 'f' + nyId(), topp = toppFor(), funn = finnHurtig(pos, punkter), naa = Date.now();
    kart.setView([pos.lat, pos.lon], Math.max(kart.getZoom(), 14));
    hurtigLeter = false;
    if (funn && g?.turer.some((t) => topp.get(t.id).id === funn.p.id)) { meld(`${navnFor(funn.p)} er alt logget på denne turen.`, 5000); vibrer([80, 80, 80]); visHurtig(); return; }
    const nr = Math.max(0, ...(g?.turer || []).map((t) => t.nr || 0)) + 1, rund = (x) => Math.round(x * 1e5) / 1e5;
    const p = funn?.p || { id: 'e' + nyId(), navn: `Ukjent punkt ${nr}`, kat: 't', lat: rund(pos.lat), lon: rund(pos.lon), moh: null, ca: false, kladd: true, endret: naa };
    const t = { id: 't' + nyId(), topp: avtrykk(p), dato: g?.dato || iDag(), terning: null, km: null, stigning: null, notat: '', med: '', felles: id, nr, kladd: true, pos: { lat: pos.lat, lon: pos.lon, m: Math.round(pos.m) }, endret: naa };
    settHurtig({ id, sist: naa });
    if (!lagre({ ...data, punkter: funn ? data.punkter : [...data.punkter, p], turer: [...data.turer, t] }, `Hurtiglogg: ${navnFor(p)}`)) { vibrer([80, 80, 80]); return; }
    vibrer(250);
    meld(funn ? `${navnFor(p)} er logget, ${avstandTekst(funn.m)} unna.` : 'Ingen kjent topp her. Stedet er logget, og du gir det navn etterpå.', 6000);
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) { meld(e.message, 7000); vibrer([80, 80, 80]); } finally { hurtigLeter = false; visHurtig(); }
}
$('hurtigBtn').addEventListener('click', hurtiglogg);
$('hurtigAngre').addEventListener('click', () => {
  const t = hurtigtur()?.turer.at(-1);
  if (t && lagre(ryddKladd({ ...data, turer: slettIder(data.turer, [t.id]) }), `Angret: ${navnFor(t.topp)}`)) meld(`${navnFor(t.topp)} er tatt bort.`);
});
$('hurtigFerdig').addEventListener('click', () => { const g = hurtigtur(); settHurtig(null); visHurtig(); if (g) apneFelles(g.turer[0]); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) visHurtig(); });

/* ---------- Tur med flere topper ---------- */
let fskjema = null; // { id, medlemmer: [{ id, p, terning, notat, pos, ny, apen }], fra: [id-ene turen hadde] }. Lagres først når skjemaet sendes.
function apneFelles(tur = null) {
  const g = tur && grupper(data.turer, data.felles).find((x) => x.turer.some((t) => t.id === tur.id)), topp = toppFor(), f = g?.felles || {};
  const mitt = fskjema = { id: g?.felles ? g.id : 'f' + nyId(), fra: (g?.turer || []).map((t) => t.id),
    medlemmer: (g?.turer || []).map((t) => { const p = topp.get(t.id); return { id: t.id, p: { ...p }, terning: t.terning, notat: t.notat, pos: t.pos, ny: !!t.kladd, apen: !!p.kladd }; }) };
  $('fellesTittel').textContent = g?.kladd ? 'Fullfør turen' : g ? 'Tur med flere topper' : 'Ny tur med flere topper';
  $('ftNavn').value = f.navn || ''; $('ftDato').max = iDag(); $('ftDato').value = g?.dato || iDag();
  $('ftKm').value = g?.km ?? ''; $('ftStigning').value = g?.stigning ?? ''; $('ftNotat').value = f.notat || ''; $('ftMed').value = (g?.felles ? f.med : tur?.med) || '';
  $('ftSok').value = ''; $('ftTreff').innerHTML = ''; $('ftSlett').hidden = !g?.felles;
  tegnMedlemmer(); apne('fellesDialog'); $('fellesSkjema').scrollTop = 0;
  for (const m of mitt.medlemmer) if (m.p.kladd && m.p.moh == null) finnHoyde(m.p).then((z) => { if (fskjema === mitt && z != null) { m.p.moh = Math.round(z); tegnMedlemmer(); } }).catch(() => {});
}
function tegnMedlemmer() {
  const { medlemmer } = fskjema, med = new Set(medlemmer.map((m) => m.p.id));
  $('ftMedlemmer').innerHTML = medlemmer.map((m, i) => {
    const andre = m.pos ? naermeste(m.pos, punkter.filter((p) => !p.kladd && !med.has(p.id)), 1500, 4) : [];
    const unna = m.pos ? avstand(m.pos, m.p) : 0;
    return `<details class="medlem" data-i="${i}"${m.apen ? ' open' : ''}><summary>${symbol(m.p)}<span><b>${esc(navnFor(m.p))}</b><small>${esc([hoydeTekst(m.p), m.p.kladd ? 'gi stedet et navn' : unna > 20 ? `${avstandTekst(unna)} fra der du sto` : ''].filter(Boolean).join(', '))}</small></span>${kastHtml(m.terning)}</summary>
      ${m.p.kladd ? `<div class="to"><label>Navn<input data-felt="navn" maxlength="80" value="${esc(m.p.navn)}"></label><label>Type<select data-felt="kat"><option value="t">Topp</option><option value="u"${m.p.kat === 'u' ? ' selected' : ''}>Utsiktspunkt</option></select></label></div>` : ''}
      <fieldset class="terning"><legend>Terningkast</legend><div>${[1, 2, 3, 4, 5, 6].map((n) => `<label><input type="radio" name="ft${i}" data-felt="terning" value="${n}" aria-label="${n}"${m.terning === n ? ' checked' : ''}><span>${terningSvg(n)}</span></label>`).join('')}</div></fieldset>
      <label>Notat om toppen<textarea data-felt="notat" rows="2" maxlength="1000">${esc(m.notat || '')}</textarea></label>
      ${andre.length ? `<div class="bytt"><span>Feil topp? Bytt til:</span>${andre.map(({ p, m: a }) => `<button type="button" class="valg" data-bytt="${esc(p.id)}">${symbol(p)}<span><b>${esc(navnFor(p))}</b></span><em>${avstandTekst(a)}</em></button>`).join('')}</div>` : ''}
      <button type="button" class="lenke fare" data-bort>Ta bort fra turen</button></details>`;
  }).join('') || '<p class="liten">Søk opp toppene du var på, i den rekkefølgen du gikk.</p>';
}
const medlemFor = (e) => fskjema?.medlemmer[e.target.closest('.medlem')?.dataset.i];
$('ftMedlemmer').addEventListener('toggle', (e) => { const m = medlemFor(e); if (m) m.apen = e.target.open; }, true);
$('ftMedlemmer').addEventListener('input', (e) => {
  const m = medlemFor(e), felt = e.target.dataset.felt, v = e.target.value;
  if (!m || !felt) return;
  if (felt === 'navn' || felt === 'kat') m.p[felt] = v; else m[felt] = felt === 'terning' ? Number(v) : v;
});
$('ftMedlemmer').addEventListener('click', (e) => {
  const b = e.target.closest('button'), m = medlemFor(e);
  if (!b || !m) return;
  if (b.dataset.bytt) { m.p = { ...perId.get(b.dataset.bytt) }; m.ny = true; }
  if ('bort' in b.dataset) fskjema.medlemmer = fskjema.medlemmer.filter((x) => x !== m);
  tegnMedlemmer();
});
$('ftSok').addEventListener('input', () => {
  const med = new Set(fskjema.medlemmer.map((m) => m.p.id));
  $('ftTreff').innerHTML = sok(punkter.filter((p) => !med.has(p.id)), $('ftSok').value, 8).map((p) => `<button type="button" class="valg" data-id="${esc(p.id)}">${symbol(p)}<span><b>${esc(navnFor(p))}</b><small>${esc([p.kommune, hoydeTekst(p)].filter(Boolean).join(', '))}</small></span></button>`).join('')
    || ($('ftSok').value.trim().length > 1 ? '<p class="liten">Ingen treff</p>' : '');
});
$('ftSok').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('ftTreff').querySelector('.valg')?.click(); } });
$('ftTreff').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  fskjema.medlemmer.push({ id: 't' + nyId(), p: { ...perId.get(b.dataset.id) }, terning: null, notat: '', ny: true });
  $('ftSok').value = ''; $('ftTreff').innerHTML = ''; tegnMedlemmer(); $('ftSok').focus();
});
async function lagreTuren(medlemmer, melding) {
  const s = fskjema, tall = (id) => ($(id).value === '' ? null : Number($(id).value)), dato = $('ftDato').value;
  const felt = { navn: $('ftNavn').value.trim(), dato, km: tall('ftKm'), stigning: tall('ftStigning'), notat: $('ftNotat').value.trim(), med: $('ftMed').value.trim() };
  const ider = new Set(medlemmer.map((m) => m.id)), borte = s.fra.filter((id) => !ider.has(id)), fraVil = medlemmer.filter((m) => m.ny).flatMap((m) => oppfylt(m.p.id, dato)).map((m) => m.id);
  // En vanlig tur som får flere topper, har ikke felles-id ennå. Da må en topp som tas bort slettes her.
  const ny = lagreFelles({ ...data, turer: slettIder(data.turer, borte), merker: slettIder(data.merker, fraVil) }, s.id, felt, medlemmer);
  if (!lagre(ny, melding)) return;
  for (const id of borte) { try { for (const b of await lager.bilderFor(id)) await lager.slettBilde(b.id); } catch { /* foreldreløse bilder skader ikke */ } }
  await lukk(stabel.length); byttFane('Turer'); $('faneTurer').scrollTop = 0;
  meld(medlemmer.length ? 'Turen er lagret' : 'Turen er slettet');
}
$('fellesSkjema').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = fskjema?.medlemmer;
  if (!m) return;
  if (!m.length) { meld('Legg til minst én topp.'); $('ftSok').focus(); return; }
  for (const x of m) if (x.p.kladd) { x.p.navn = x.p.navn.trim(); if (!x.p.navn) { meld('Gi alle stedene et navn.'); return; } }
  lagreTuren(m, `Tur: ${$('ftNavn').value.trim() || m.map((x) => navnFor(x.p)).join(', ').slice(0, 80)} ${$('ftDato').value}`);
});
$('ftSlett').addEventListener('click', () => { if (fskjema && confirm('Slette hele turen med alle toppene? Bildene slettes også.')) lagreTuren([], 'Slettet tur'); });

/* ---------- Turforslag ---------- */
const VISES = 3;
const HELE = 1e6;
let forslag = { liste: '', pos: null, gps: false, radius: 4000, kat: '', froe: iDag(), fra: 0 };
try { forslag = { ...forslag, ...JSON.parse(localStorage.getItem('toppsanker.forslag') || '{}'), froe: iDag(), fra: 0 }; } catch { /* standard */ }
function settForslag(ny) {
  forslag = { ...forslag, fra: 0, ...ny };
  const { pos, gps, radius, kat, liste } = forslag;
  try { localStorage.setItem('toppsanker.forslag', JSON.stringify({ pos, gps, radius, kat, liste })); } catch { /* */ }
}
/** Navnløse punkter får navn etter nærmeste topp. */
function naerNavn(p) {
  const n = naermeste(p, punkter, 1500, 30).find((x) => x.p.navn);
  return n ? `${KAT[p.kat]} ved ${n.p.navn}` : navnFor(p);
}
function tegnForslag() {
  const { pos, gps, radius, kat, froe } = forslag, fraListe = finnListe(forslag.liste), valg = (liste, v) => liste.map(([a, b]) => `<option value="${a}"${String(a) === String(v) ? ' selected' : ''}>${b}</option>`).join('');
  const alle = pos ? foreslaa(pos, punkter, perTopp, { radius, kat, froe, onsker: new Set(paaListe.get(VIL)?.keys()), bare: fraListe && new Set(fraListe.ider) }) : [];
  if (forslag.fra >= alle.length) forslag.fra = 0;
  const vis = alle.slice(forslag.fra, forslag.fra + VISES);
  const sted = pos && naermeste(pos, punkter, 4000, 30).find((x) => x.p.kommune)?.p.kommune;
  $('faneForslag').innerHTML = `<h2>Forslag til tur</h2><p class="under">Topper du ikke har logget ennå. De på Vil gå-lista kommer først.</p>
    <div class="omraade"><button type="button" class="knapp" data-her>Der jeg er nå</button><button type="button" class="knapp lett" data-kart>Velg på kartet</button>
      <label class="hel">Velg fra<select id="fListe">${valg([['', 'Alle topper'], ...alleLister().map((l) => [l.id, esc(l.navn)])], fraListe?.id || '')}</select></label>
      <label>Innenfor<select id="fRadius">${valg([[2000, '2 km'], [4000, '4 km'], [8000, '8 km'], [15000, '15 km'], [40000, '40 km'], [HELE, 'Hele Agder']], radius)}</select></label>
      <label>Type<select id="fKat">${valg([['', 'Alle'], ['t', 'Topper'], ['u', 'Utsiktspunkter']], kat)}</select></label></div>
    ${!pos ? '' : !punkter.length ? '<p>Laster topper …</p>' : `<p class="liten">${alle.length ? `${alle.length} ${alle.length === 1 ? 'forslag' : 'mulige turer'}` : 'Ingen turer igjen'} ${radius === HELE ? 'i hele Agder, målt' : `innen ${radius / 1000} km`} ${gps ? 'fra der du var' : 'fra stedet du valgte'}${sted ? ` i ${esc(sted)}` : ''}, i luftlinje.</p>`}
    ${vis.map(({ p, m }) => `<div class="forslag"><h3>${symbol(p)}${esc(p.navn || naerNavn(p))}</h3><p>${esc([p.navn ? KAT[p.kat] : '', hoydeTekst(p), stiTekst(p), vilGaa(p.id) ? 'på Vil gå' : ''].filter(Boolean).join(', '))}</p><p>${avstandTekst(m)} mot ${retning(pos, p)}</p>
      <div class="rad"><button type="button" class="lenke" data-id="${esc(p.id)}">Vis på kartet</button>${veiHtml(p)}</div></div>`).join('')}
    ${alle.length > VISES ? '<button type="button" class="knapp lett" data-andre>Vis andre forslag</button>' : ''}
    ${pos && punkter.length && !alle.length ? '<p>Prøv en større avstand, en annen type eller et annet område.</p>' : ''}`;
}
$('faneForslag').addEventListener('change', (e) => {
  const v = e.target.value;
  settForslag(e.target.id === 'fRadius' ? { radius: Number(v) } : e.target.id === 'fKat' ? { kat: v }
    : { liste: v, kat: v ? '' : forslag.kat, radius: v ? HELE : forslag.radius === HELE ? 4000 : forslag.radius }); // topper på en liste ligger spredt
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

/* ---------- Samlelister ---------- */
let kommune = 'Kristiansand', kartliste = '', apenListe = '';
try { kommune = KOMMUNETOPPER.find((k) => k[0] === localStorage.getItem('toppsanker.kommune'))?.[0] || kommune; } catch { /* standard */ }
const egneLister = () => levende(data.lister).sort((a, b) => a.navn.localeCompare(b.navn, 'nb')).map((l) => ({ id: l.id, navn: l.navn, egen: true, ider: [...(paaListe.get(l.id)?.keys() || [])] }));
const vilListe = () => ({ id: VIL, navn: 'Vil gå', ider: [...(paaListe.get(VIL)?.keys() || [])], txt: 'En topp tas bort herfra når du logger turen.' });
const kommuneListe = () => ({ id: 'kommuner', navn: 'Høyest i hver kommune', rader: kommunerader, ider: [...new Set(kommunerader.map((r) => r.id))],
  txt: 'Målte høyder fra Kartverkets liste. Valle og Sirdal deler Urdalsknuten. I Arendal og Gjerstad er det høyeste punktet på kommunegrensa, ikke på en egen topp.' });
let tiHurtig = { grunnlag: null };
function tiListe(k = kommune) {
  if (tiHurtig.grunnlag !== grunnlag || tiHurtig.k !== k) tiHurtig = { grunnlag, k, ider: hoyesteI(k, grunnlag, kommunerader).map((p) => p.id) };
  return { id: 'ti:' + k, navn: `${tiHurtig.ider.length || 10} høyeste i ${k}`, ider: tiHurtig.ider, txt: 'Minst 500 meter mellom toppene. Lista bygger på toppene i appen: noen kan mangle, og høyder merket «ca.» er omtrentlige.' };
}
const alleLister = () => [vilListe(), kommuneListe(), tiListe(), ...egneLister()];
const finnListe = (id) => (id?.startsWith('ti:') && KOMMUNETOPPER.some((k) => k[0] === id.slice(3)) ? tiListe(id.slice(3)) : alleLister().find((l) => l.id === id)) || null;
/** Lista med kommuner teller kommuner, så Urdalsknuten gir både Valle og Sirdal. */
function fremgang(l) { const r = l.rader?.map((x) => x.id) || l.ider; return { gaatt: r.filter((id) => perTopp.has(id)).length, alle: r.length }; }
function settPaaListe(liste, id, paa) {
  const p = perId.get(id), navn = liste === VIL ? 'Vil gå' : finnListe(liste)?.navn;
  const merker = paa ? leggTil(data.merker, liste, p) : slettIder(data.merker, (paaListe.get(liste)?.get(id) || []).map((m) => m.id));
  return lagre({ ...data, merker }, `${navn}: ${paa ? 'la til' : 'tok bort'} ${navnFor(p)}`);
}
/** Filteret på kartet får med lista som ble åpnet sist. */
function visListevalg() {
  const l = finnListe(kartliste), o = $('filter').querySelector('[value=liste]');
  if (!l && $('filter').value === 'liste') $('filter').value = 'alle';
  o.hidden = o.disabled = !l; o.textContent = l?.navn || 'Liste';
}
const strek = ({ gaatt, alle }) => `<span class="fremgang" aria-hidden="true"><i style="width:${alle ? (gaatt / alle) * 100 : 0}%"></i></span>`;
function listekort(l) {
  const f = fremgang(l);
  return `<button type="button" class="listekort" data-liste="${esc(l.id)}"><span class="listenavn"><b>${esc(l.navn)}</b><span>${l.id === VIL ? `${f.alle} ${f.alle === 1 ? 'topp' : 'topper'}` : `${f.gaatt} av ${f.alle}`}</span></span>${l.id === VIL ? '' : strek(f)}</button>`;
}
function tegnLister() {
  const egne = egneLister();
  $('faneLister').innerHTML = `<h2>Lister</h2>
    <section class="panel">${listekort(vilListe())}</section>
    ${kommunerader.length ? `<section class="panel">${listekort(kommuneListe())}</section>
    <section class="panel"><label class="kommunevalg">Kommune<select id="lKommune">${KOMMUNETOPPER.map(([k]) => `<option${k === kommune ? ' selected' : ''}>${k}</option>`).join('')}</select></label>${listekort(tiListe())}</section>` : ''}
    <section class="panel"><h3>Egne lister</h3>${egne.map(listekort).join('') || '<p class="liten">Samle topper som hører sammen. Trykk på en topp i kartet og velg «Legg i liste».</p>'}
      <button type="button" class="knapp lett" data-nyliste>Ny liste</button></section>`;
}
$('faneLister').addEventListener('change', (e) => {
  kommune = e.target.value;
  try { localStorage.setItem('toppsanker.kommune', kommune); } catch { /* gjelder til siden lukkes */ }
  tegnLister(); $('lKommune').focus();
});
$('faneLister').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.liste) { apenListe = b.dataset.liste; tegnListe(); apne('listeDialog'); $('listeInnhold').scrollTop = 0; }
  if ('nyliste' in b.dataset) apneNavn();
});
function tegnListe() {
  const l = finnListe(apenListe);
  if (!l) return;
  const f = fremgang(l), fast = l.id !== VIL && !l.egen;
  let rader = (l.rader || l.ider.map((id) => ({ id }))).map((r) => ({ ...r, p: perId.get(r.id) }));
  if (!fast) rader.sort((a, b) => navnFor(a.p).localeCompare(navnFor(b.p), 'nb'));
  $('listeInnhold').innerHTML = `<div class="hode"><h2 id="listeTittel">${esc(l.navn)}</h2><button type="button" class="kryss" data-lukk aria-label="Lukk">✕</button></div>
    ${l.id === VIL || !f.alle ? '' : `<p class="under">${f.gaatt} av ${f.alle} ${l.rader ? 'kommuner' : 'topper'}</p>${strek(f)}`}
    ${f.alle ? '<div class="rad listeknapper"><button type="button" class="knapp" data-paakart>Vis på kartet</button><button type="button" class="knapp lett" data-foreslaa>Finn forslag</button></div>'
      : `<p>${l.id === VIL ? 'Ingen topper ennå. Trykk på en topp i kartet og velg «Vil gå».' : 'Ingen topper ennå. Trykk på en topp i kartet og velg «Legg i liste».'}</p>`}
    <div>${rader.map(({ id, p, kommune: k }) => `<div class="listelinje"><button type="button" class="valg" data-id="${esc(id)}">${perTopp.has(id) ? vardeSvg(perTopp.get(id).length) : symbol(p)}<span><b>${esc(navnFor(p))}</b><small>${esc([k || p.kommune, hoydeTekst(p)].filter(Boolean).join(', '))}</small></span></button>${fast ? '' : `<button type="button" class="kryss" data-bort="${esc(id)}" aria-label="Ta bort ${esc(navnFor(p))}">✕</button>`}</div>`).join('')}</div>
    ${l.txt && f.alle ? `<p class="liten">${l.txt}</p>` : ''}
    ${l.egen ? '<div class="rad egenrad"><button type="button" class="lenke" data-nyttnavn>Gi nytt navn</button><button type="button" class="lenke fare" data-slettliste>Slett lista</button></div>' : ''}`;
}
$('listeInnhold').addEventListener('click', async (e) => {
  const b = e.target.closest('button'), l = finnListe(apenListe);
  if (!b || !l) return;
  if (b.dataset.id) { await lukk(stabel.length); byttFane('Kart'); visTopp(b.dataset.id, true); }
  if (b.dataset.bort) { settPaaListe(l.id, b.dataset.bort, false); $('listeInnhold').querySelector('.kryss').focus(); }
  if ('paakart' in b.dataset) {
    await lukk(stabel.length); byttFane('Kart');
    if (l.id === VIL) $('filter').value = VIL; else { kartliste = l.id; visListevalg(); $('filter').value = 'liste'; }
    kart.fitBounds(l.ider.map((id) => [perId.get(id).lat, perId.get(id).lon]), { paddingTopLeft: [30, 80], paddingBottomRight: [30, 100], maxZoom: 14, animate: false });
    tegnKart();
  }
  if ('foreslaa' in b.dataset) { await lukk(stabel.length); settForslag({ liste: l.id, radius: HELE, kat: '' }); byttFane('Forslag'); $('faneForslag').scrollTop = 0; }
  if ('nyttnavn' in b.dataset) apneNavn(l);
  if ('slettliste' in b.dataset && confirm(`Slette lista «${l.navn}»? Turene dine blir ikke slettet.`)) {
    const merker = slettIder(data.merker, levende(data.merker).filter((m) => m.liste === l.id).map((m) => m.id));
    if (lagre({ ...data, lister: slettIder(data.lister, [l.id]), merker }, `Slettet liste: ${l.navn}`)) lukk();
  }
});
function tegnVelg() {
  const egne = egneLister();
  $('velgInnhold').innerHTML = `<div class="hode"><h2 id="velgTittel">Legg i liste</h2><button type="button" class="kryss" data-lukk aria-label="Lukk">✕</button></div>
    <p class="under">${esc(navnFor(perId.get(valgt) || {}))}</p>
    ${egne.map((l) => `<label class="kryssrad"><input type="checkbox" value="${esc(l.id)}"${l.ider.includes(valgt) ? ' checked' : ''}><span>${esc(l.navn)}</span></label>`).join('') || '<p>Du har ingen egne lister ennå.</p>'}
    <div class="rad listeknapper"><button type="button" class="knapp${egne.length ? ' lett' : ''}" data-nyliste>Ny liste</button></div>`;
}
$('velgInnhold').addEventListener('change', (e) => { const v = e.target.value; settPaaListe(v, valgt, e.target.checked); [...$('velgInnhold').querySelectorAll('input')].find((i) => i.value === v)?.focus(); });
$('velgInnhold').addEventListener('click', (e) => { if (e.target.closest('[data-nyliste]')) apneNavn(null, valgt); });
let navner = null; // { liste, topp }: lista som får nytt navn, eller toppen som legges på den nye lista
function apneNavn(liste = null, topp = null) {
  navner = { liste, topp };
  $('navnTittel').textContent = liste ? 'Gi nytt navn' : 'Ny liste'; $('navnInput').value = liste?.navn || '';
  apne('navnDialog'); $('navnInput').focus();
}
$('navnSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  const navn = $('navnInput').value.trim(), { liste, topp } = navner || {};
  if (!navn) return;
  if (alleLister().some((l) => l.id !== liste?.id && l.navn.toLowerCase() === navn.toLowerCase())) { meld('Du har allerede en liste med det navnet.'); return; }
  const id = liste?.id || 'l' + nyId(), ny = { id, navn, endret: Date.now() };
  if (lagre({ ...data, lister: [...data.lister.filter((l) => l.id !== id), ny], merker: topp ? leggTil(data.merker, id, perId.get(topp)) : data.merker }, `Liste: ${navn}`)) { navner = null; await lukk(); }
});

/* ---------- Søk ---------- */
function visSok() {
  const q = $('sok').value.trim(), treff = sok(punkter, q);
  $('sokListe').hidden = q.length < 2;
  $('sokListe').innerHTML = treff.map((p) => `<button type="button" class="valg" data-id="${esc(p.id)}">${perTopp.has(p.id) ? vardeSvg(perTopp.get(p.id).length) : symbol(p)}<span><b>${esc(navnFor(p))}</b><small>${esc([p.kommune, hoydeTekst(p)].filter(Boolean).join(', '))}</small></span></button>`).join('')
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
  for (const f of ['Kart', 'Forslag', 'Lister', 'Turer', 'Tall']) $('fane' + f).hidden = f !== navn;
  for (const b of document.querySelectorAll('.faner button')) { if (b.dataset.fane === navn) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  if (navn === 'Kart') kart.invalidateSize();
  if (navn === 'Forslag') tegnForslag();
  if (navn === 'Lister') tegnLister();
  if (navn === 'Turer') tegnTurer();
  if (navn === 'Tall') tegnTall();
}
document.querySelector('.faner').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (b) { await lukk(stabel.length); byttFane(b.dataset.fane); }
});
const tom = () => `<div class="tom">${vardeSvg(5)}<h2>Ingen turer ennå</h2><p>Trykk på en topp i kartet for å logge en tur du har gått.</p><button type="button" class="knapp" data-kart>Åpne kartet</button></div>`;
/** Turens topp slik den heter i dag: id-en kan ha flyttet seg når kartdataene bygges på nytt. */
function toppFor() { const m = new Map(); for (const [id, l] of perTopp) for (const t of l) m.set(t.id, perId.get(id)); return m; }
const turnavn = (g) => g.felles.navn || (g.turer.length === 1 ? navnFor(g.turer[0].topp) : `Tur med ${g.turer.length} topper`);
function tegnTurer() {
  const turer = grupper(data.turer, data.felles), topp = toppFor(), paagaar = hurtigtur()?.id, kort = (s) => esc(s.length > 90 ? s.slice(0, 88) + '…' : s);
  const rad = (t, del) => { const p = topp.get(t.id); return `<button type="button" class="valg" data-id="${esc(p.id)}">${vardeSvg(perTopp.get(p.id).length)}<span><b>${esc(navnFor(p))}</b><small>${[del ? '' : datoTekst(t.dato), hoydeTekst(p)].filter(Boolean).join(', ')}</small>${t.notat ? `<br><small>${kort(t.notat)}</small>` : ''}</span>${kastHtml(t.terning)}</button>`; };
  const gruppe = (g) => `<div class="gruppe"><div class="gruppehode"><b>${esc(turnavn(g))}</b><small>${[datoTekst(g.dato), maalTekst(g)].filter(Boolean).join(', ')}</small>${g.felles.notat ? `<small>${kort(g.felles.notat)}</small>` : ''}</div>
    ${g.turer.map((t) => rad(t, true)).join('')}
    <div class="rad">${g.id === paagaar ? '<span class="liten">Turen pågår</span>' : `<button type="button" class="${g.kladd ? 'knapp' : 'lenke'}" data-apne="${esc(g.turer[0].id)}">${g.kladd ? 'Fullfør turen' : 'Rediger'}</button>`}<button type="button" class="lenke" data-deltur="${esc(g.id)}">Del</button></div></div>`;
  const aar = new Map();
  for (const g of turer) { const a = g.dato.slice(0, 4); aar.set(a, [...(aar.get(a) || []), g]); }
  $('faneTurer').innerHTML = (turer.length ? '' : tom()) + '<div class="rad nytur"><button type="button" class="knapp lett" data-nyfelles>Ny tur med flere topper</button></div>'
    + [...aar].map(([a, l]) => `<div class="aar"><h2>${a}</h2><span>${l.length} ${l.length === 1 ? 'tur' : 'turer'}</span></div><div class="liste">${l.map((g) => (g.felles ? gruppe(g) : rad(g.turer[0]))).join('')}</div>`).join('');
}
function tegnTall() {
  if (!levende(data.turer).length) { $('faneTall').innerHTML = tom(); return; }
  const s = statistikk(data.turer, punkter, data.felles), maksAar = Math.max(...s.aarliste.map((x) => x[1])), maksMnd = Math.max(...s.maaneder);
  const rad = (b, hoyre) => `<li><button type="button" data-id="${esc(b.p.id)}"><span>${esc(navnFor(b.p))}</span><span>${hoyre}</span></button></li>`;
  const tallene = [[s.topper, s.topper === 1 ? 'topp' : 'ulike topper'], [s.turer, s.turer === 1 ? 'tur' : 'turer'], [s.stigning, 'høydemeter'], [s.km, 'kilometer', 1]];
  const paneler = [
    `<div class="tall fire">${tallene.map(([n, tekst, d]) => `<div><b>${n == null ? '–' : nb(n, d)}</b><span>${tekst}</span></div>`).join('')}</div>
      ${s.utsikt ? `<p class="liten">I tillegg ${s.utsikt} ${s.utsikt === 1 ? 'utsiktspunkt' : 'utsiktspunkter'}.</p>` : ''}
      ${s.km == null || s.stigning == null ? '<p class="liten">Fyll inn lengde og stigning på turene for å få med høydemeter og kilometer.</p>' : ''}`,
    `<h3>Turer per måned i ${s.sisteAar}</h3><div class="maaneder">${s.maaneder.map((n, i) => `<span>${n ? `<b>${n}</b>` : ''}<i class="${n ? '' : 'null'}"${n ? ` style="height:${(n / maksMnd) * 100}px"` : ''}></i>${'JFMAMJJASOND'[i]}</span>`).join('')}</div>`,
    `<h3>Turer per år</h3><div class="stolper">${s.aarliste.map(([a, n]) => `<span>${a}</span><i class="${n ? '' : 'null'}" style="width:${(n / maksAar) * 100}%"></i><b>${n}</b>`).join('')}</div>`,
    s.hoyest.length && `<h3>Høyeste topper</h3><ol class="radliste">${s.hoyest.map((b) => rad(b, hoydeTekst(b.p))).join('')}</ol>`,
    s.oftest.length && `<h3>Oftest besøkt</h3><ol class="radliste">${s.oftest.map((b) => rad(b, `${b.n} turer`)).join('')}</ol>`,
    s.kommuner.length && `<h3>Topper sanket per kommune</h3><div class="stolper">${s.kommuner.map(([k, x]) => `<span>${esc(k)}</span><i style="width:${(x.besokt / s.kommuner[0][1].besokt) * 100}%"></i><b>${x.besokt} av ${x.alle}</b>`).join('')}</div>`,
  ];
  $('faneTall').innerHTML = paneler.filter(Boolean).map((p) => `<section class="panel">${p}</section>`).join('');
}
for (const f of ['faneTurer', 'faneTall']) $(f).addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.apne) { apneFelles(data.turer.find((t) => t.id === b.dataset.apne)); return; }
  if ('nyfelles' in b.dataset) { apneFelles(); return; }
  if (b.dataset.deltur) {
    const g = grupper(data.turer, data.felles).find((x) => x.id === b.dataset.deltur), topp = toppFor();
    apneDeling({ navn: turnavn(g) }, { dato: g.dato, notat: g.felles.notat }, { linje: [maalTekst(g), g.turer.map((t) => navnFor(topp.get(t.id))).join(', ')].filter(Boolean).join('. '), ider: g.turer.map((t) => t.id) });
    return;
  }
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
  if (!lagre(flett(data, { turer: d.turer, punkter: d.punkter, lister: d.lister, merker: d.merker, felles: d.felles }), 'Turer fra sikkerhetskopi')) return;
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
  $('skinListe').innerHTML = SKINS.map((s) => `<button type="button" data-skin-id="${s.id}" aria-pressed="${s === skin}"><span class="prove" style="background:${s.bak}"><i style="background:${s.sol}"></i><i style="background:${s.mane}"></i></span><span><b>${s.navn}</b><small>${s.txt}</small></span></button>`).join('');
}
function visSymboler() {
  for (const [kat, el] of [['t', 'symbolT'], ['u', 'symbolU']]) {
    const na = finnSymbol(kat, symbolvalg[kat]);
    $(el).innerHTML = SYMBOL[kat].map((s) => `<button type="button" data-kat="${kat}" data-symbol="${s.id}" aria-pressed="${s === na}" aria-label="${s.navn}" title="${s.navn}">${symbolSvg({ kat }, s.id)}</button>`).join('');
  }
}
for (const el of ['symbolT', 'symbolU']) $(el).addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  symbolvalg = { ...symbolvalg, [b.dataset.kat]: b.dataset.symbol };
  try { localStorage.setItem('toppsanker.symbol', JSON.stringify(symbolvalg)); } catch { /* gjelder til siden lukkes */ }
  lagTegn(); oppdater(); visSymboler();
  $(el).querySelector('[aria-pressed=true]').focus();
});
function visFigurer() {
  visSymboler();
  $('figurListe').innerHTML = Object.entries(FIGURER).map(([id, navn]) => `<button type="button" data-figur="${id}" aria-pressed="${id === figur}">${figurSvg(id)}<b>${navn}</b></button>`).join('');
}
$('figurListe').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  figur = b.dataset.figur;
  try { localStorage.setItem('toppsanker.figur', figur); } catch { /* gjelder til siden lukkes */ }
  posMerke?.setIcon(figurIkon());
  visFigurer(); $('figurListe').querySelector('[aria-pressed=true]').focus();
});
$('skinBtn').addEventListener('click', () => { visFigurer(); apne('skinDialog'); });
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
  ({ punkter: grunnlag, rader: kommunerader } = medKommunetopper(lesTopper(j)));
  const n = (x) => x.toLocaleString('nb-NO');
  $('dataInfo').textContent = `Oppdatert ${datoTekst(j.meta.laget)}: ${n(j.meta.topper)} topper og ${n(j.meta.utsikt)} utsiktspunkter.`;
  oppdater();
  // Snarveien «Hurtiglogg» fra appikonet. Adressen ryddes først, så en ny lasting ikke logger igjen.
  if (new URLSearchParams(location.search).has('hurtig')) { history.replaceState(history.state, '', './'); hurtiglogg(); }
}).catch(() => { oppdater(); meld('Fikk ikke hentet toppene. Prøv igjen når du har nett.', 6000); });
send();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
