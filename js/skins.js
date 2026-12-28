// Skins: navn, kartlag, fargene på prikkene i kartet og hva statistikksiden viser først.
// Farger og skrift ellers står i css/skins.css. Rainbow følger samme oppskrift som de andre appene.
const FELLES = ['aar', 'hoyest', 'oftest', 'kommuner'];
export const SKINS = [
  { id: 'nordic', navn: 'Nordic Explorer', txt: 'Skogsgrønn, beige og hvit', tema: '#1F3D2F', prover: ['#1F3D2F', '#F1EBDD', '#7C8783'],
    kart: 'topo', topp: '#78837F', utsikt: '#5C7E99', kant: '#fff', tall: ['tall3', 'antall', ...FELLES] },
  { id: 'dark', navn: 'Summit Dark', txt: 'Koksgrå, svart og neonoransje', tema: '#0C0D0F', prover: ['#121417', '#343A41', '#FF6A13'],
    kart: 'topograatone', topp: '#23272C', utsikt: '#23272C', kant: '#FF8A3D', tall: ['tall4', 'maaned', 'posisjon', ...FELLES] },
  { id: 'atlas', navn: 'Adventure Atlas', txt: 'Sand, olivengrønn og brun', tema: '#4A3421', prover: ['#E9DBB9', '#5B6236', '#6B4423'],
    kart: 'toporaster', topp: '#6B4423', utsikt: '#5B6236', kant: '#F6ECD2', tall: ['stempler', 'dagbok', 'kommuner', 'tall3', 'antall', 'hoyest', 'aar', 'oftest'] },
  { id: 'arctic', navn: 'Arctic Peak', txt: 'Isblå, hvit og marineblå', tema: '#0F2747', prover: ['#EAF4FB', '#2F7FC4', '#0F2747'],
    kart: 'topograatone', relieff: true, topp: '#2069B4', utsikt: '#0F2747', kant: '#fff', tall: ['kort', 'tall3', 'antall', ...FELLES] },
  { id: 'rainbow', navn: 'Rainbow', txt: 'Tulleskin med enhjørninger 🦄', tema: '#FFC2E2', prover: ['#FF2D95', '#FFE600', '#00A8E0'],
    kart: 'topo', topp: ['#E00000', '#E87000', '#B89A00', '#14A81E', '#0095D0', '#0050FF', '#8B00FF'], utsikt: '#FF2D95', kant: '#fff', tall: ['tall4', 'antall', 'maaned', ...FELLES] },
];
export const finnSkin = (id) => SKINS.find((s) => s.id === id) || SKINS[0];

const FJELL = 'M1.5 27.5L11.5 9.5q1-1.6 2 0l4.2 7 2.3-3.4q1-1.4 2 0l8.5 14.4z', SNO = 'M12.5 8.6l-4.3 7.8 2.7 1.7 1.8-2 2.3 1.9 1.7-2.8z';
const REGNBUE = ['#8B00FF', '#0050FF', '#00A8E0', '#14C81E', '#FFB800', '#FF1E56'];
/**
 * Markøren for en topp. n = antall turer (0 = ikke besøkt). Punktet i terrenget er (16, 28) i en rute på 32 x 32.
 * Farger settes i css/skins.css.
 */
export function merkeSvg(skin, n) {
  let s;
  if (n && skin === 'atlas') s = '<path class="stang" d="M16 29V4"/><path class="flagg" d="M16.8 4.5c4-2 7 2 12.5 0v9.6c-5.5 2-8.5-2-12.5 0z"/><circle class="fot" cx="16" cy="28.5" r="2.3"/>';
  else if (n && skin === 'rainbow') {                 // vokser med én stein per tur til og med fjerde tur
    s = [28, 24, 20, 16, 12, 8].slice(0, Math.min(6, n + 2)).map((b, i) => `<rect x="${16 - b / 2}" y="${(25.6 - i * 4.8).toFixed(1)}" width="${b}" height="4.4" rx="2.1" fill="${REGNBUE[i]}"/>`).join('');
  } else s = `<path class="fjell" d="${FJELL}"/><path class="sno" d="${SNO}"/>`;
  const antall = n > 1 && skin !== 'rainbow' ? `<circle class="antall" cx="25.5" cy="7" r="6.5"/><text x="25.5" y="10.200">${n > 99 ? 99 : n}</text>` : '';
  return `<svg class="merke${n ? ' besokt' : ''}" viewBox="0 0 32 32" aria-hidden="true">${s}${antall}</svg>`;
}

/** Rundt stempel med navnet i bue, til Adventure Atlas. Bruker stien #stempelbue i index.html. */
export function stempelSvg(navn, midt, under, esc) {
  const kort = navn.length > 21 ? `${navn.slice(0, 20)}…` : navn;
  return `<svg class="stempel" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56"/><circle cx="60" cy="60" r="38"/>
    <text class="bue"><textPath href="#stempelbue" startOffset="50%">${esc(kort.toUpperCase())}</textPath></text>
    <path d="M38 66l13-20 6 8 5-7 20 19z"/><text x="60" y="80">${esc(midt)}</text><text class="dato" x="60" y="110">${esc(under)}</text></svg>`;
}
