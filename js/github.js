// Leser og skriver data/turer.json i repoet via GitHub-API-et, med egen nøkkel på enheten.
import { tilBase64, fraBase64, tilOffentlig, flett, gyldigData } from './logikk.js?v=1.10.0';

export const REPO = 'kilemann/ToppSanker';
const STI = 'data/turer.json';
const API = `https://api.github.com/repos/${REPO}`;
const hode = (token) => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });

async function feil(r) {
  const e = new Error({
    401: 'Nøkkelen er ugyldig eller utløpt.',
    403: 'Nøkkelen har ikke skrivetilgang til ToppSanker.',
    404: 'Nøkkelen har ikke tilgang til ToppSanker.',
  }[r.status] || `GitHub svarte ${r.status}.`);
  e.nokkel = [401, 403, 404].includes(r.status);
  return e;
}

export async function sjekkNokkel(token, f = fetch) {
  const r = await f(API, { headers: hode(token), cache: 'no-store' });
  if (!r.ok) throw await feil(r);
  if (!(await r.json()).permissions?.push) throw new Error('Nøkkelen har bare lesetilgang. Gi den «Contents: Read and write».');
}

/** Henter fila, fletter med lokale data og skriver bare hvis noe er nytt. Gir de flettede dataene. */
export async function synk(token, lokal, melding, f = fetch) {
  for (let forsok = 0; forsok < 4; forsok++) {
    const r = await f(`${API}/contents/${STI}?ref=main&t=${Date.now()}`, { headers: hode(token), cache: 'no-store' });
    let fjern = { versjon: 1, turer: [], punkter: [] }, sha;
    if (r.ok) {
      const j = await r.json();
      sha = j.sha;
      try { fjern = JSON.parse(fraBase64(j.content)); } catch { fjern = null; }
      if (!gyldigData(fjern)) throw new Error('Turfila på GitHub kan ikke leses. Den er ikke overskrevet.');
    } else if (r.status !== 404) throw await feil(r);
    const ny = flett(lokal, fjern);
    const tekst = JSON.stringify(tilOffentlig(ny), null, 1) + '\n';
    if (sha && tekst === JSON.stringify(tilOffentlig(fjern), null, 1) + '\n') return ny;
    const s = await f(`${API}/contents/${STI}`, {
      method: 'PUT',
      headers: { ...hode(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: melding, content: tilBase64(tekst), branch: 'main', ...(sha ? { sha } : {}) }),
    });
    if (s.ok) return ny;
    if (s.status !== 409 && s.status !== 422) throw await feil(s);
  }
  throw new Error('Turfila ble endret samtidig et annet sted. Prøv igjen.');
}
