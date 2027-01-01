// Ferdige samlelister. Kommunetoppene er fra Kartverkets liste «Høyeste fjelltopp i kommunen» (utgave 1601-2024),
// regnet om fra UTM 32 til WGS84. Valle og Sirdal deler Urdalsknuten. Høgsteinsheia og Solhomfjell øst er punkter på kommunegrensa.
import { avstand, naermeste } from './logikk.js?v=1.10.0';

// [kommune, navn, moh, lat, lon]
export const KOMMUNETOPPER = [
  ['Arendal', 'Høgsteinsheia', 270.5, 58.49075, 8.50063],
  ['Birkenes', 'Storemyrknuten', 530.8, 58.54889, 8.03595],
  ['Bygland', 'Reinshornheii', 1161.5, 58.97008, 7.29702],
  ['Bykle', 'Sæbyggjenuten', 1507.0, 59.46178, 7.62563],
  ['Evje og Hornnes', 'Midtstrandnuten', 790.0, 58.72261, 7.64928],
  ['Farsund', 'Lyfjellet', 486.6, 58.18849, 6.92682],
  ['Flekkefjord', 'Tomlongsheia', 683.0, 58.53332, 6.62788],
  ['Froland', 'Befjell', 658.2, 58.69148, 8.09369],
  ['Gjerstad', 'Solhomfjell øst', 588.1, 58.95817, 8.78953],
  ['Grimstad', 'Dobbedalshei', 360.7, 58.47239, 8.41459],
  ['Hægebostad', 'Oddevassheia', 966.4, 58.66013, 7.15585],
  ['Iveland', 'Rubbeheia', 558.5, 58.53785, 7.87512],
  ['Kristiansand', 'Havsåsen', 414.2, 58.32201, 7.62539],
  ['Kvinesdal', 'Venehei', 992.6, 58.71559, 7.13667],
  ['Lillesand', 'Hisåsen', 234.7, 58.31903, 8.40731],
  ['Lindesnes', 'Ørteknappknuten', 511.7, 58.41303, 7.62724],
  ['Lyngdal', 'Ørnemyrfjellet', 578.1, 58.49351, 7.37554],
  ['Risør', 'Espehaugen', 243.5, 58.75146, 9.01936],
  ['Sirdal', 'Urdalsknuten', 1433.5, 59.16378, 7.15758],
  ['Tvedestrand', 'Ansmyrheia', 262.0, 58.61364, 8.77493],
  ['Valle', 'Urdalsknuten', 1433.5, 59.16378, 7.15758],
  ['Vegårshei', 'Hovdefjell', 525.1, 58.70354, 8.65808],
  ['Vennesla', 'Oksla', 500.4, 58.42850, 7.67494],
  ['Åmli', 'Trongedalsnuten', 929.1, 58.91428, 8.13442],
  ['Åseral', 'Skoræ', 1041.4, 58.77386, 7.25597],
];

/** Bruker Kartverkets navn og målte høyde på kommunetoppene, og legger til dem som mangler. */
export function medKommunetopper(grunnlag) {
  const punkter = [...grunnlag], rader = [];
  for (const [kommune, navn, h, lat, lon] of KOMMUNETOPPER) {
    const funn = naermeste({ lat, lon }, punkter, 100, 5).find((x) => x.p.kat === 't');
    const fasit = { navn, moh: Math.round(h), ca: false };
    if (funn) {
      punkter[punkter.indexOf(funn.p)] = { ...funn.p, ...fasit };
      rader.push({ kommune, id: funn.p.id });
    } else {
      const id = 'kv-' + kommune.toLowerCase().replace(/[^a-zæøå]/g, '');
      punkter.push({ id, kat: 't', lat, lon, sti: null, kommune, ...fasit });
      rader.push({ kommune, id });
    }
  }
  return { punkter, rader };
}

/** De høyeste toppene i en kommune, minst 500 m fra hverandre så to knauser på samme fjell ikke teller dobbelt. */
export function hoyesteI(kommune, punkter, rader, antall = 10) {
  const id = rader.find((r) => r.kommune === kommune)?.id, forst = punkter.find((p) => p.id === id);
  if (!forst) return [];
  const ut = [forst];
  const andre = punkter.filter((p) => p !== forst && p.kat === 't' && !p.egen && p.navn && p.kommune === kommune && p.moh != null && p.moh <= forst.moh);
  for (const p of andre.sort((a, b) => b.moh - a.moh)) {
    if (ut.length >= antall) break;
    if (ut.every((u) => avstand(u, p) >= 500)) ut.push(p);
  }
  return ut;
}
