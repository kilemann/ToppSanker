// Lager bildet som deles fra en tur. Alt tegnes på mobilen, ingenting sendes noe sted herfra.
import { OYNE, TERNING } from './logikk.js?v=1.10.0';

export const FORMAT = { story: [1080, 1920], innlegg: [1080, 1350] };

function linjer(c, tekst, bredde, maks) {
  const ut = [];
  let l = '';
  for (let ord of tekst.split(/\s+/).filter(Boolean)) {
    while (c.measureText(ord).width > bredde) {      // del ord som er bredere enn bildet
      let n = ord.length;
      while (n > 1 && c.measureText(ord.slice(0, n)).width > bredde) n--;
      if (l) { ut.push(l); l = ''; }
      ut.push(ord.slice(0, n)); ord = ord.slice(n);
    }
    const ny = l ? `${l} ${ord}` : ord;
    if (c.measureText(ny).width > bredde) { ut.push(l); l = ord; } else l = ny;
  }
  if (l) ut.push(l);
  if (ut.length > maks) {
    ut.length = maks;
    let s = ut[maks - 1];
    while (s && c.measureText(`${s}…`).width > bredde) s = s.slice(0, -1);
    ut[maks - 1] = `${s.trimEnd()}…`;
  }
  return ut;
}

function fjell(c, b, h) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#8FBFD0'); g.addColorStop(0.6, '#E6EFE9');
  c.fillStyle = g; c.fillRect(0, 0, b, h);
  const lag = (farge, punkter) => {
    c.fillStyle = farge; c.beginPath(); c.moveTo(0, h);
    for (const [x, y] of punkter) c.lineTo(x * b, y * h);
    c.lineTo(b, h); c.fill();
  };
  lag('#A9C6C0', [[0, 0.42], [0.18, 0.34], [0.34, 0.41], [0.62, 0.27], [0.82, 0.38], [1, 0.32]]);
  lag('#5E8D80', [[0, 0.5], [0.22, 0.44], [0.48, 0.3], [0.6, 0.39], [0.76, 0.35], [1, 0.52]]);
  lag('#17433A', [[0, 0.62], [0.3, 0.52], [0.55, 0.58], [0.8, 0.5], [1, 0.58]]);
  c.fillStyle = '#E5402A';                            // varden på toppen
  [[120, 0], [96, 1], [72, 2], [46, 3]].forEach(([w, i]) => { c.beginPath(); c.roundRect(b * 0.48 - w / 2, h * 0.3 - 22 - i * 27, w, 23, 11); c.fill(); });
}

/** Gir en JPEG-blob. bilde er en Blob eller null. Bildet tegnes på nytt, så posisjon i bildefila følger ikke med. */
export async function lagDelebilde({ navn, linje, dato, terning, tekst, bilde, format }) {
  const [b, h] = FORMAT[format];
  await Promise.all([400, 600, 800].map((v) => document.fonts.load(`${v} 40px Overpass`, 'Aæøå'))).catch(() => {});
  const lerret = document.createElement('canvas');
  lerret.width = b; lerret.height = h;
  const c = lerret.getContext('2d');
  if (bilde) {
    const bm = await createImageBitmap(bilde), s = Math.max(b / bm.width, h / bm.height);
    c.drawImage(bm, (b - bm.width * s) / 2, (h - bm.height * s) / 2, bm.width * s, bm.height * s);
    bm.close();
  } else fjell(c, b, h);

  // Teksten bygges nedenfra. I story-format holdes bunnen fri for knappene i appene.
  const kant = 72, bredde = b - 2 * kant, font = (v, px) => { c.font = `${v} ${px}px Overpass, system-ui, sans-serif`; };
  const rader = [];
  font(800, 96); linjer(c, navn, bredde, 3).forEach((t) => rader.push([800, 96, 104, t]));
  font(600, 46); if (linje) linjer(c, linje, bredde, 2).forEach((t) => rader.push([600, 46, 62, t]));
  rader.push([400, 42, 60, dato]);
  font(400, 44); if (tekst) linjer(c, tekst, bredde, 4).forEach((t, i) => rader.push([400, 44, i ? 58 : 82, t]));
  const hoyde = rader.reduce((n, r) => n + r[2], 0), start = h - (format === 'story' ? 300 : 120) - hoyde;
  const g = c.createLinearGradient(0, start - 260, 0, start + 120);
  g.addColorStop(0, 'rgba(10,26,21,0)'); g.addColorStop(1, 'rgba(10,26,21,.8)');
  c.fillStyle = g; c.fillRect(0, start - 260, b, h - start + 260);
  c.fillStyle = '#fff'; c.textBaseline = 'alphabetic';
  let y = start;
  for (const [v, px, lh, t] of rader) { y += lh; font(v, px); c.fillText(t, kant, y); }
  if (terning) {
    const d = 128, f = d / 36, { kropp, flate, radius } = TERNING;
    const rute = ([p, br, r], y2, stopp) => {
      const farge = c.createLinearGradient(y2 ? p : 6, p, y2 ? p : 30, p + br);
      stopp.forEach(([o, v]) => farge.addColorStop(o, v));
      c.fillStyle = farge; c.beginPath(); c.roundRect(p, p, br, br, r); c.fill();
    };
    c.save(); c.translate(b - kant - d, start - d - 20); c.scale(f, f);
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetX = 3; c.shadowOffsetY = 7;
    rute(kropp, false, [[0, '#F3F3F4'], [0.5, '#E8E8EA'], [1, '#C8C9CC']]);
    c.shadowColor = 'transparent';
    rute(flate, true, [[0, '#FFFFFF'], [1, '#F6F6F6']]);
    for (const [x, y] of OYNE[terning].map(TERNING.oye)) {
      const glans = c.createRadialGradient(x + 1, y + 1.3, 0, x + 1, y + 1.3, radius * 1.4);
      glans.addColorStop(0, '#6E6E70'); glans.addColorStop(0.6, '#0B0B0D');
      for (const [farge, dx, dy, r] of [['#FFFFFF', 0.25, 0.35, radius + 0.35], ['#0B0B0D', 0, 0, radius], [glans, 0, 0, radius - 0.35]]) { c.fillStyle = farge; c.beginPath(); c.arc(x + dx, y + dy, r, 0, 2 * Math.PI); c.fill(); }
    }
    c.restore();
  }
  c.fillStyle = '#fff'; font(600, 32); c.fillText('ToppSanker', kant, h - (format === 'story' ? 220 : 54));
  return new Promise((ok, feil) => lerret.toBlob((x) => (x ? ok(x) : feil(new Error('bilde'))), 'image/jpeg', 0.9));
}
