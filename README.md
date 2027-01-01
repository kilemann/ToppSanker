# ToppSanker v1.10.0

Loggfør turer til topper og utsiktspunkter i Agder.

**App:** https://kilemann.github.io/ToppSanker/

## Data
| Hva | Kilde | Hvordan |
|---|---|---|
| Topper og utsiktspunkter | OpenStreetMap (ODbL), Kartverket stedsnavn og høydedata | `tools/build_topper.py` via GitHub Action → `data/topper.json` |
| Turer, egne punkter og lister | `data/turer.json` | skrives fra appen med eierens GitHub-nøkkel |
| Høyeste topp per kommune | [Kartverkets liste](https://www.kartverket.no/til-lands/fakta-om-norge/hoyeste-fjelltopp-i-kommunen) | `js/lister.js` |
| Kart | Kartverket topo | direkte i appen |

Repoet er åpent, så alle kan lese `data/turer.json`. Turfølge og bilder ligger bare på enheten.

Workflowen **Bygg toppdata** kjører annenhver måned, når skriptet endres, eller manuelt fra Actions-fanen.

## Oppsett (én gang per enhet)
Lag en fine-grained token med tilgang bare til dette repoet og **Contents: Read and write**. Lim den inn i appen under knappen øverst til høyre.

## Utvikling
`npm test` (Node 22, ingen avhengigheter). Endringer står i `CHANGELOG.md`.

Tredjepart: Leaflet 1.9.4 (`vendor/`, BSD-2) og fontene Bricolage Grotesque, Figtree, JetBrains Mono, Overpass og Comic Neue (`fonts/`, OFL).
