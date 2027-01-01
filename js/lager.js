// Lagring på enheten: turer i localStorage, bilder i IndexedDB.
import { tomData, gyldigData } from './logikk.js?v=1.10.0';

const DATA = 'toppsanker.data', NOKKEL = 'toppsanker.nokkel', USENDT = 'toppsanker.usendt';

export function lesData() {
  let rad;
  try { rad = localStorage.getItem(DATA); } catch { return tomData(); }
  if (!rad) return tomData();
  try { const d = JSON.parse(rad); if (gyldigData(d)) return { ...tomData(), ...d }; } catch { /* under */ }
  try { localStorage.setItem(DATA + '.skadet', rad); } catch { /* */ }
  return tomData();
}
/** Kaster feil hvis lageret er fullt eller sperret, så brukeren får beskjed. */
export function skrivData(d) { localStorage.setItem(DATA, JSON.stringify(d)); }

export const lesNokkel = () => { try { return localStorage.getItem(NOKKEL) || ''; } catch { return ''; } };
export function settNokkel(v) { if (v) localStorage.setItem(NOKKEL, v); else localStorage.removeItem(NOKKEL); }
export const erUsendt = () => { try { return !!localStorage.getItem(USENDT); } catch { return false; } };
export function settUsendt(v) { try { if (v) localStorage.setItem(USENDT, '1'); else localStorage.removeItem(USENDT); } catch { /* */ } }

let db;
function apneDb() {
  db ||= new Promise((ok, feil) => {
    const r = indexedDB.open('toppsanker', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('bilder', { keyPath: 'id' }).createIndex('tur', 'tur');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { db = undefined; feil(r.error); };
  });
  return db;
}
async function bilder(modus, fn) {
  const d = await apneDb();
  return new Promise((ok, feil) => {
    const tx = d.transaction('bilder', modus), r = fn(tx.objectStore('bilder'));
    tx.oncomplete = () => ok(r?.result);
    tx.onerror = tx.onabort = () => feil(tx.error);
  });
}
export const lagreBilde = (b) => bilder('readwrite', (s) => s.put(b));
export const slettBilde = (id) => bilder('readwrite', (s) => s.delete(id));
export const bilderFor = (tur) => bilder('readonly', (s) => s.index('tur').getAll(tur));
export const alleBilder = () => bilder('readonly', (s) => s.getAll());
