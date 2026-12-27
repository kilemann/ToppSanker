#!/usr/bin/env python3
"""ToppSanker: bygger data/topper.json (topper og utsiktspunkter i Agder).

Kilder:
- Kartverket kommuneinfo: kommunegrensene (gir riktig kommune og avgrenser fylket)
- OpenStreetMap via Overpass: natural=peak med navn, tourism=viewpoint
- Kartverket stedsnavn (/punkt, rutenett over fylket): Fjell, Topp, Varde, Utsiktspunkt, Høyde
- Kartverket høydedata: høyde der kilden ikke har den. Den er omtrentlig (ca), fordi
  stedsnavnpunktet ikke alltid ligger på selve toppen.
- OpenStreetMap: stier og traktorveier. Punktet får sti = 1 når en slik går innen 100 m.

Kjør: python3 tools/build_topper.py [utfil]
"""
import http.client
import json
import math
import re
import sys
import threading
import time
import urllib.parse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

UA = "ToppSanker/1.0 (+https://github.com/kilemann/ToppSanker)"
FYLKE = "42"
KOMMUNEINFO = "https://api.kartverket.no/kommuneinfo/v1"
STEDSNAVN = "https://api.kartverket.no/stedsnavn/v1/punkt"
HOYDE = "https://ws.geonorge.no/hoydedata/v1/punkt"
OVERPASS = "https://overpass-api.de/api/interpreter"
TYPER = {"Fjell": "t", "Topp": "t", "Varde": "t", "Høyde": "t", "Utsiktspunkt": "u"}
RADIUS_M = 5000
STEG_M = 7000          # diagonalen i ei rute er 4950 m fra midten, så sirklene dekker alt
SAMME_NAVN_M = 400     # samme navn innen dette = samme topp
STI_M = 100
SAMME_STED_M = 60      # samme type innen dette = samme punkt, uansett navn


def meter_per_grad(lat):
    return 111320 * math.cos(math.radians(lat)), 111200


def avstand(a, b):
    mx, my = meter_per_grad((a["lat"] + b["lat"]) / 2)
    return math.hypot((a["lon"] - b["lon"]) * mx, (a["lat"] - b["lat"]) * my)


_traad = threading.local()


def _kall(url, data, timeout):
    """Ett kall på en åpen forbindelse per tråd. Kartverket slutter å svare hvis vi åpner hundrevis av nye."""
    u = urllib.parse.urlsplit(url)
    if not hasattr(_traad, "til"):
        _traad.til = {}
    c = _traad.til.get(u.netloc)
    if c is None:
        c = _traad.til[u.netloc] = http.client.HTTPSConnection(u.netloc, timeout=timeout)
    try:
        hode = {"User-Agent": UA, "Accept": "application/json"}
        if data:
            hode["Content-Type"] = "application/x-www-form-urlencoded"
        c.request("POST" if data else "GET", f"{u.path}?{u.query}" if u.query else u.path, body=data, headers=hode)
        r = c.getresponse()
        return r.status, r.read()
    except Exception:
        _traad.til.pop(u.netloc, None)
        c.close()
        raise


def hent(url, data=None, timeout=30, forsok=7):
    for i in range(forsok):
        try:
            status, svar = _kall(url, data, timeout)
            if status == 200:
                return json.loads(svar)
            feil = f"HTTP {status} {svar[:200]!r}"
            if status in (400, 404, 422):
                raise SystemExit(f"{feil} {url[:200]}")
        except (OSError, http.client.HTTPException, ValueError) as e:
            feil = repr(e)
        print(f"  Forsøk {i + 1}: {feil[:160]} ({urllib.parse.urlsplit(url).netloc})", flush=True)
        time.sleep(min(60, 5 * 2 ** i))
    raise RuntimeError(f"Ga opp: {feil} {url[:200]}")


# ---------------------------------------------------------------- kommuner
BAND = 0.002  # breddegrader per bånd i kantindeksen


def kantindeks(poly):
    """Kantene sortert i breddebånd. Grensene har titusenvis av punkter, så uten dette tar oppslagene evigheter."""
    nett = {}
    for ring in (r for p in poly for r in p):
        for a, b in zip(ring, ring[1:]):
            if a[1] == b[1]:
                continue
            for k in range(int(min(a[1], b[1]) / BAND), int(max(a[1], b[1]) / BAND) + 1):
                nett.setdefault(k, []).append((a[0], a[1], b[0], b[1]))
    return nett


def inni(x, y, nett):
    """Stråletest over alle ringer samlet: hull slår automatisk ut som utenfor."""
    inne = False
    for xi, yi, xj, yj in nett.get(int(y / BAND), ()):
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inne = not inne
    return inne


def polygoner(g):
    return [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]


def hent_kommuner():
    liste = hent(f"{KOMMUNEINFO}/fylker/{FYLKE}")["kommuner"]
    ut = []
    for k in liste:
        nr = k["kommunenummer"]
        g = hent(f"{KOMMUNEINFO}/kommuner/{nr}/omrade?utkoordsys=4258")["omrade"]
        poly = polygoner(g)
        xs = [p[0] for pol in poly for p in pol[0]]
        ys = [p[1] for pol in poly for p in pol[0]]
        ut.append({"navn": k.get("kommunenavnNorsk") or k["kommunenavn"], "nett": kantindeks(poly), "bbox": (min(xs), min(ys), max(xs), max(ys))})
    print(f"Kommuner: {len(ut)}", flush=True)
    return ut


def kommune_for(lon, lat, kommuner):
    for k in kommuner:
        x0, y0, x1, y1 = k["bbox"]
        if x0 <= lon <= x1 and y0 <= lat <= y1:
            if inni(lon, lat, k["nett"]):
                return k["navn"]
    return None


# ---------------------------------------------------------------- OpenStreetMap
def tolk_hoyde(s):
    m = re.match(r"^\s*(\d+(?:[.,]\d+)?)\s*(m|moh\.?)?\s*$", str(s or ""))
    return round(float(m.group(1).replace(",", "."))) if m else None


def hent_osm(bbox):
    x0, y0, x1, y1 = bbox
    b = f"({y0},{x0},{y1},{x1})"
    q = f'[out:json][timeout:180];(node["natural"="peak"]["name"]{b};nwr["tourism"="viewpoint"]{b};);out center tags;'
    d = hent(OVERPASS, urllib.parse.urlencode({"data": q}).encode(), timeout=240)
    ut = []
    for e in d["elements"]:
        t = e.get("tags", {})
        c = e if "lat" in e else e.get("center", {})
        if "lat" not in c:
            continue
        ut.append({"id": f"o{e['type'][0]}{e['id']}", "navn": t.get("name"), "kat": "t" if t.get("natural") == "peak" else "u",
                   "lat": c["lat"], "lon": c["lon"], "moh": tolk_hoyde(t.get("ele")), "ca": 0})
    print(f"OpenStreetMap: {len(ut)} ({sum(1 for p in ut if p['moh'] is not None)} med høyde)")
    return ut


# ---------------------------------------------------------------- stedsnavn
def rutenett(bbox, kommuner):
    x0, y0, x1, y1 = bbox
    lat = y0 + STEG_M / 2 / 111200
    ut = []
    while lat < y1 + STEG_M / 111200:
        mx, my = meter_per_grad(lat)
        lon = x0 + STEG_M / 2 / mx
        while lon < x1 + STEG_M / mx:
            # Ta med ruta hvis noe av den ligger i fylket (prøver 7x7 punkter)
            if any(kommune_for(lon + i * STEG_M / 6 / mx, lat + j * STEG_M / 6 / my, kommuner) for i in range(-3, 4) for j in range(-3, 4)):
                ut.append((lon, lat))
            lon += STEG_M / mx
        lat += STEG_M / my
    return ut


def tolk_sted(n):
    if n.get("stedstatus") not in (None, "aktiv"):
        return None
    p = n.get("representasjonspunkt") or {}
    navn = next((s.get("skrivemåte") for s in n.get("stedsnavn") or [] if s.get("skrivemåte")), None)
    kat = TYPER.get(n.get("navneobjekttype"))
    if not kat or not navn or p.get("nord") is None:
        return None
    return {"id": f"k{n['stedsnummer']}", "navn": navn, "kat": kat, "lat": p["nord"], "lon": p["øst"], "moh": None, "ca": 1}


def hent_rute(r):
    lon, lat = r
    ut, side = [], 1
    while True:
        q = urllib.parse.urlencode({"nord": round(lat, 5), "ost": round(lon, 5), "koordsys": 4258, "utkoordsys": 4258,
                                    "radius": RADIUS_M, "treffPerSide": 500, "side": side})
        time.sleep(0.1)
        d = hent(f"{STEDSNAVN}?{q}")
        ut += d.get("navn") or []
        if side * 500 >= d["metadata"]["totaltAntallTreff"]:
            return ut
        side += 1


def hent_stedsnavn(ruter):
    teller, sett, ut = Counter(), set(), []
    with ThreadPoolExecutor(2) as ex:
        for i, navn in enumerate(ex.map(hent_rute, ruter)):
            for n in navn:
                if n.get("stedsnummer") in sett:
                    continue
                sett.add(n.get("stedsnummer"))
                teller[n.get("navneobjekttype")] += 1
                p = tolk_sted(n)
                if p:
                    ut.append(p)
            if i % 50 == 0:
                print(f"  rute {i + 1}/{len(ruter)}: {len(ut)}", flush=True)
    print("Stedsnavn etter type:", dict(teller.most_common(45)))
    print(f"Kartverket: {len(ut)} aktuelle")
    return ut


# ---------------------------------------------------------------- sammenstilling
def norm(navn):
    return re.sub(r"[^a-zæøå]", "", (navn or "").lower())


def sla_sammen(osm, sted):
    """OpenStreetMap først (ligger som regel på selve toppen), så stedsnavn som mangler."""
    nett, ut = {}, []

    def rute(p):
        return int(p["lat"] / 0.005), int(p["lon"] / 0.01)

    # Navngitte før navnløse, topper før utsiktspunkter
    for p in sorted(osm, key=lambda p: (p["navn"] is None, p["kat"] != "t", p["moh"] is None)) + sted:
        a, b = rute(p)
        dublett = False
        for q in (q for i in range(-1, 2) for j in range(-1, 2) for q in nett.get((a + i, b + j), [])):
            d = avstand(p, q)
            if d < SAMME_STED_M and (p["kat"] == q["kat"] or not p["navn"]) or (p["navn"] and d < SAMME_NAVN_M and norm(p["navn"]) == norm(q["navn"])):
                dublett = True
                break
        if not dublett:
            nett.setdefault((a, b), []).append(p)
            ut.append(p)
    return ut


def fyll_hoyder(punkter):
    """Høyeste av punktet og åtte punkter 60 m rundt. Merkes som omtrentlig."""
    mangler = [p for p in punkter if p["moh"] is None]
    prover = []
    for p in mangler:
        mx, my = meter_per_grad(p["lat"])
        for v in range(9):
            r = 60 if v else 0
            a = math.radians(45 * v)
            prover.append((p, [round(p["lon"] + r * math.cos(a) / mx, 6), round(p["lat"] + r * math.sin(a) / my, 6)]))
    bunker = [prover[i:i + 45] for i in range(0, len(prover), 45)]

    def bunke(b):
        q = urllib.parse.urlencode({"koordsys": 4258, "punkter": json.dumps([x[1] for x in b], separators=(",", ":"))})
        d = hent(f"{HOYDE}?{q}")
        return list(zip((x[0] for x in b), (x.get("z") for x in d["punkter"])))

    with ThreadPoolExecutor(2) as ex:
        for svar in ex.map(bunke, bunker):
            for p, z in svar:
                if z is not None:
                    p["moh"] = max(p["moh"] or 0, round(z))
                    p["ca"] = 1
    print(f"Høyder hentet: {len(mangler)}, fortsatt uten: {sum(1 for p in punkter if p['moh'] is None)}")


def avstand_segment(p, a, b):
    """Meter fra punktet til linjestykket a-b, der a og b er { lat, lon }."""
    mx, my = meter_per_grad(p["lat"])
    ax, ay = (a["lon"] - p["lon"]) * mx, (a["lat"] - p["lat"]) * my
    dx, dy = (b["lon"] - a["lon"]) * mx, (b["lat"] - a["lat"]) * my
    ll = dx * dx + dy * dy
    s = max(0, min(1, -(ax * dx + ay * dy) / ll)) if ll else 0
    return math.hypot(ax + s * dx, ay + s * dy)


def merk_sti(punkter, stier):
    """Setter sti = 1 på punkter med en sti innen STI_M. stier er lister av { lat, lon }."""
    dla, dlo = 0.005, 0.01
    nett = {}
    for p in punkter:
        p.setdefault("sti", 0)
        nett.setdefault((int(p["lat"] / dla), int(p["lon"] / dlo)), []).append(p)
    pa, po = STI_M / 111200, STI_M / 56000  # litt romslig i lengde
    for sti in stier:
        for a, b in zip(sti, sti[1:]):
            if not a or not b:
                continue
            for i in range(int((min(a["lat"], b["lat"]) - pa) / dla), int((max(a["lat"], b["lat"]) + pa) / dla) + 1):
                for j in range(int((min(a["lon"], b["lon"]) - po) / dlo), int((max(a["lon"], b["lon"]) + po) / dlo) + 1):
                    for p in nett.get((i, j), ()):
                        if not p["sti"] and avstand_segment(p, a, b) <= STI_M:
                            p["sti"] = 1


def hent_stier(bbox, punkter, n=4):
    x0, y0, x1, y1 = bbox
    dx, dy, antall = (x1 - x0) / n, (y1 - y0) / n, 0
    for i in range(n):
        for j in range(n):
            b = (x0 + i * dx, y0 + j * dy, x0 + (i + 1) * dx, y0 + (j + 1) * dy)
            if not any(b[0] <= p["lon"] <= b[2] and b[1] <= p["lat"] <= b[3] for p in punkter):
                continue
            q = f'[out:json][timeout:180];way["highway"~"^(path|footway|steps|bridleway|track)$"]({b[1]:.5f},{b[0]:.5f},{b[3]:.5f},{b[2]:.5f});out ids geom;'
            d = hent(OVERPASS, urllib.parse.urlencode({"data": q}).encode(), timeout=240)
            if d.get("remark"):
                raise RuntimeError(f"Overpass: {d['remark']}")
            antall += len(d["elements"])
            merk_sti(punkter, (e.get("geometry") or [] for e in d["elements"]))
            print(f"  stier rute {i * n + j + 1}/{n * n}: {antall}", flush=True)
            time.sleep(2)
    med = sum(p["sti"] for p in punkter)
    print(f"Stier: {antall}, punkter med sti: {med} av {len(punkter)}")
    if med < 300:
        raise SystemExit("Mistenkelig få punkter med sti. Beholder gamle data.")


def main():
    utfil = sys.argv[1] if len(sys.argv) > 1 else "data/topper.json"
    kommuner = hent_kommuner()
    bbox = (min(k["bbox"][0] for k in kommuner), min(k["bbox"][1] for k in kommuner),
            max(k["bbox"][2] for k in kommuner), max(k["bbox"][3] for k in kommuner))
    osm = hent_osm(bbox)
    ruter = rutenett(bbox, kommuner)
    print(f"Rutenett: {len(ruter)} ruter")
    alle = osm + hent_stedsnavn(ruter)
    for p in alle:
        p["kommune"] = kommune_for(p["lon"], p["lat"], kommuner)
    inne = [p for p in alle if p["kommune"]]
    punkter = sla_sammen([p for p in inne if p["id"][0] == "o"], [p for p in inne if p["id"][0] == "k"])
    hent_stier(bbox, punkter)
    fyll_hoyder(punkter)
    if sum(1 for p in punkter if p["kat"] == "t") < 500:
        raise SystemExit(f"Mistenkelig få topper ({len(punkter)}). Beholder gamle data.")
    punkter.sort(key=lambda p: p["id"])
    navn = sorted({p["kommune"] for p in punkter})
    meta = {"laget": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "omrade": "Agder",
            "topper": sum(1 for p in punkter if p["kat"] == "t"), "utsikt": sum(1 for p in punkter if p["kat"] == "u"),
            "felt": ["id", "navn", "kat", "lat", "lon", "moh", "ca", "kommune", "sti"]}
    rader = [[p["id"], p["navn"], p["kat"], round(p["lat"], 5), round(p["lon"], 5), p["moh"], p["ca"], navn.index(p["kommune"]), p["sti"]] for p in punkter]
    with open(utfil, "w", encoding="utf-8") as f:
        f.write('{"meta":' + json.dumps(meta, ensure_ascii=False) + ',\n"kommuner":' + json.dumps(navn, ensure_ascii=False) + ',\n"punkter":[\n')
        f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rader) + "\n]}\n")
    print("Ferdig:", meta)


if __name__ == "__main__":
    main()
