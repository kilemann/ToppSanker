# ToppSanker
Logg over turer til topper og utsiktspunkter i Agder. PWA uten byggesteg.
Filer: `index.html`, `css/app.css`, `js/logikk.js` (ren logikk, testes i Node), `js/lager.js` (localStorage/IndexedDB), `js/github.js` (synk), `js/del.js` (delebildet), `js/skins.js` + `css/skins.css` (fem skins), `js/lister.js` (kommunetopper fra Kartverket og ti høyeste), `js/app.js` (skjerm), `sw.js`, `data/topper.json` (bygges av Action), `data/turer.json` (skrives fra appen), `tools/build_topper.py`.
Nettside: https://kilemann.github.io/ToppSanker/

## Regler for alt arbeid i dette repoet
- Svar brukeren på norsk. Commit-meldinger på norsk, med versjon først (f.eks. «ToppSanker 1.1.0: kort beskrivelse»).
- Hver endring får nytt versjonsnummer (MAJOR.MINOR.PATCH) og en linje i endringsloggen. Versjonen skal være lik på alle stedene under.
- Lever rett på `main` når resultatet er godt nok og testene er grønne. Kjør `git fetch origin main` og rebase før push (Action og appen committer data).
- Testdrevet utvikling (TDD) bare når brukeren ber om det. Eksisterende tester kjøres alltid før push.
- Tekniske påstander skal sjekkes mot dokumentasjon eller kilde, ikke gjettes.
- Appen står på samlesida (kilemann.github.io). Den skal vise navn, versjon og en (i)-knapp øverst til venstre.
- GitHub Actions skal ikke lagre artefakter.

## Valg brukeren har tatt
- Bare selve toppen logges, ikke ruta. Én bruker. Agder først.
- Fem skins, de samme som i Himmelur: Mørk, Himmel, Lys, Solnedgang, Rainbow. Endres de i Himmelur, bør de endres her.
- Kartet skal se ut som i v1.3.0 i alle skins: Kartverkets vanlige topo uten filter, runde prikker (fra 1.7.0 med symbol, fra 1.8.0 valgfritt blant fem per type) og rød varde. Brukeren likte ikke egne kart per skin (1.4.x).
- Lister (fra 1.9.0): egne lister i `lister`, toppene på dem i `merker` (`liste|toppId`, «Vil gå» er lista `vil`), i samme fil som turene. Kommunetoppene følger Kartverkets liste, ikke egne beregninger.
- Tur med flere topper (fra 1.10.0): hver topp har egen post i `turer` med samme `felles`-id og `nr`. Det som gjelder hele turen ligger i `felles`. Hurtiglogg setter `kladd` på poster og ukjente punkter til turen er fullført. GPS-posisjonen (`pos`) er privat.
- Turene lagres i dette repoet. Rør aldri `data/turer.json` for hånd uten at brukeren ber om det.
- Repoet er åpent: turfølge og bilder skal ikke sendes dit (`tilOffentlig` i `js/logikk.js`).

## Versjon står her
- `?v=X.Y.Z` i `index.html` og i alle `import` i `js/*.js`
- `js/version.js`, `sw.js` (`V`), `package.json`, `CHANGELOG.md` (øverst), versjonslista i `index.html`, `README.md` (tittel)

Ikke bytt versjon med søk og erstatt på hele filer: `wmts/1.0.0` i `js/app.js` er Kartverkets versjon.

## Tester
`npm test`. Kan ikke testes her: GPS ute, og skriving til GitHub med ekte nøkkel.
