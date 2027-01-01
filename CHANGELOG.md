# Endringslogg – ToppSanker

## [1.10.0] - 2027-01-01
- «Hurtiglogg»: ett trykk logger nærmeste topp innen 150 m. Flere trykk samles i én tur, som fullføres etterpå.
- Er ingen kjent topp nær, lagres stedet som et punkt du gir navn når turen er over. Feil topp kan byttes.
- Snarvei til hurtiglogging når du holder fingeren på appikonet.
- Tur med flere topper: felles navn, dato, lengde, stigning, notat og turfølge, med eget terningkast og notat på hver topp. Kan også lages i ettertid.
- En tur med flere topper teller som én tur i statistikken, og kan deles samlet.

## [1.9.0] - 2026-12-30
- Ny fane «Lister» med fremgang: høyeste topp i hver kommune (Kartverkets liste), ti høyeste i valgt kommune og egne lister.
- «Vil gå»: lilla stjerne på kartet, først i Forslag, og tas bort når turen logges.
- Forslag kan hente topper fra en liste, og avstanden kan være 40 km eller hele Agder.
- Kartet kan vise bare Vil gå eller én liste.
- Fem kommunetopper som manglet er lagt til, og kommunetoppene har målt høyde fra Kartverket.
- Lister og Vil gå lagres i `data/turer.json` sammen med turene.

## [1.8.0] – 2026-12-29
- Velg mellom fem symboler for topper og fem for utsiktspunkter, under paletten. Valget huskes på enheten.
- GPS-krysset dreier og sender ut en ring mens appen leter etter posisjonen.

## [1.7.1] – 2026-12-29
- Nytt symbol for utsiktspunkt: to store øyne som ser opp.

## [1.7.0] – 2026-12-28
- Min posisjon vises som en turgåer. Velg mann eller dame under paletten. Appen spør første gang du trykker på posisjonsknappen.
- Små symboler i prikkene: fjelltopp for topper og to øyne for utsiktspunkter. De vises også i søk, forslag og på valgt punkt.

## [1.6.2] – 2026-12-28
- Terningen er tegnet om: sett rett ovenfra, med myke kanter, blanke svarte øyne og skygge.

## [1.6.1] – 2026-12-28
- Terningen er tegnet i 3D, med topp- og sideflate, lys og skygge.

## [1.6.0] – 2026-12-28
- Terningkast vises som en terning med øyne i turskjemaet, på turene, i turlista og på delebildet.

## [1.5.0] – 2026-12-28
- Nye skins, de samme som i Himmelur: Mørk, Himmel, Lys, Solnedgang og Rainbow. De erstatter skinnene fra 1.4.
- Kart og markører er tilbake til slik de var i 1.3.0, og er like i alle skins.
- Én felles statistikkside. Lengde og stigning beholdes.

## [1.4.1] – 2026-12-28
- Kartfarger justert: isblått i Arctic Peak, tydeligere høydekurver i Summit Dark og varmere papir i Adventure Atlas.
- Navnelappen på valgt topp følger skinnets farger.

## [1.4.0] – 2026-12-28
- Fem skins: Nordic Explorer, Summit Dark, Adventure Atlas, Arctic Peak og Rainbow. Hvert skin har egne farger, skrift, kart, markører og statistikkside. Valget huskes på enheten.
- Fjellikoner og flagg med antall turer erstatter varden. I Rainbow er varden med, i regnbuefarger.
- Valgfrie felt for lengde (km) og stigning (m) når du logger, med summer i statistikken.
- Ny statistikk: turer per måned, ytterpunkter på kartet, stempler, turdagbok og bildekort.

## [1.3.0] – 2026-12-28
- Del en tur til Snapchat, Facebook og andre apper via mobilens delemeny. Appen lager et bilde med toppnavn, høyde, dato, terningkast og valgfri tekst.
- Velg eget bilde eller tegnet fjellbakgrunn, og høyt (story) eller vanlig (innlegg) format. Bildet kan også lastes ned.

## [1.2.1] – 2026-12-28
- Valgt topp markeres med gul ring og navn på kartet, både når du trykker på den og når du åpner den fra forslag, søk eller lister.
- Kartet flytter seg hvis den valgte toppen havner bak informasjonen nederst.

## [1.2.0] – 2026-12-27
- Ny fane «Forslag»: velg område med GPS eller på kartet, og få forslag til topper og utsiktspunkter du ikke har logget. Radius 4 km som standard (2, 4, 8 eller 15 km).
- Topper med sti i nærheten foreslås først. Stiene hentes fra OpenStreetMap når toppdataene bygges.
- Valgt topp viser om det går sti, og har lenke til veibeskrivelse i Google Maps.

## [1.1.0] – 2026-12-27
- Ny knapp (+) på kartet for å legge inn egne topper og utsiktspunkter: dra kartet til krysset står riktig, og gi punktet navn, type og høyde.
- Søk uten treff har knapp for å legge inn toppen, med navnet ferdig utfylt.
- Egne punkter kan redigeres og flyttes. De er hvite med grønn kant og vises alltid, også når kartet er zoomet ut.

## [1.0.2] – 2026-12-27
- Rettet: kartbildene ble ikke vist. Versjonsbyttet i 1.0.1 hadde også endret WMTS-versjonen i Kartverkets adresse.
- Ny test som låser kartadressen.

## [1.0.1] – 2026-12-27
- Utzoomet viser kartet den høyeste toppen i hvert område, ikke bare de høyeste i nord.
- Kartet starter rundt Kristiansand og husker siden der du var sist.

## [1.0.0] – 2026-12-27
- Kart (Kartverket topo) med topper og utsiktspunkter i Agder fra OpenStreetMap og Kartverkets stedsnavn.
- «Jeg er på toppen»: finner nærmeste topper med GPS.
- Logging i ettertid fra kartet eller søket. Dato, terningkast, notat, turfølge og bilder.
- Egne punkter: hold fingeren på kartet. Høyden hentes fra Kartverket.
- Varde på besøkte topper. Den vokser med én stein per tur til og med fjerde tur.
- Turliste per år og statistikk: turer per år, høyeste topper, oftest besøkt og topper per kommune.
- Virker uten dekning (service worker). Kartfliser du har sett, lagres på enheten.
- Lagring i `data/turer.json` med GitHub-nøkkel, flettet mellom enheter. Turfølge og bilder blir på enheten.
- Full kopi til fil og henting tilbake, med bilder.

## [0.1.0] – 2026-12-27
- Skript og Action som bygger `data/topper.json`.
