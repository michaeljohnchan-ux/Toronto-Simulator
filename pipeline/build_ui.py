"""Interface data: compact vector map, street/intersection/neighbourhood index, map labels, merged credits.

  python3 build_ui.py            everything
  python3 build_ui.py index      names, intersections, stations, neighbourhoods, labels
  python3 build_ui.py map        vector map tiles
  python3 build_ui.py credits    merge docs/credits/*.json -> public/data/ui/credits.json

Outputs in public/data/ui:
  index.bin        meta {names, places, hoods}; arrays street_*, ix_* (intersections), hood_* polygons
  labels.bin       pre-placed, collision-free map labels (level = first zoom at which they fit)
  map/0.bin        overview (1 file), map/1/<bx>_<bz>.bin (4096 m), map/2/<bx>_<bz>.bin (2048 m, with buildings)
  Neighbourhoods and public art: City of Toronto open data (RAW/opendata) where present.
  Map geometry: zigzag varint deltas, see src/modules/ui/mapdata.js.
"""
import collections, math, re, sys, time
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import LineString, MultiLineString, Polygon, box
from shapely.ops import linemerge, unary_union
from common import *

OUT = DATA / "ui"
X0, Z0, X1, Z1 = TX0 * TILE, TZ0 * TILE, (TX1 + 1) * TILE, (TZ1 + 1) * TILE
T0 = time.time()
log = lambda *a: print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)

# --- names ---------------------------------------------------------------------------------------------------------
TYPES = {"Street": "St", "Avenue": "Ave", "Road": "Rd", "Boulevard": "Blvd", "Drive": "Dr", "Crescent": "Cres", "Court": "Ct", "Place": "Pl", "Parkway": "Pkwy",
         "Lane": "Lane", "Square": "Sq", "Terrace": "Terr", "Trail": "Trail", "Gardens": "Gdns", "Circle": "Circ", "Expressway": "Expy", "Heights": "Hts"}
DIRS = {"West": "W", "East": "E", "North": "N", "South": "S"}


def abbr(n):
    """Queen Street West -> Queen St W, the way Toronto's street signs set it."""
    if n.startswith("Highway 401"): return "Highway 401"
    n = n.replace("Street. ", "St. ").replace("St. ", "St ").replace("’", "'").strip()
    n = n.replace(" Collector", "").replace(" Express", "") if n.startswith("Highway") else n
    p = n.split(" "); i = len(p) - 1
    if i > 1 and p[i] in DIRS: p[i] = DIRS[p[i]]; i -= 1
    if i > 0 and p[i] in TYPES: p[i] = TYPES[p[i]]
    return " ".join(p)


# line kinds on the map
MOTORWAY, RAMP, PRIMARY, SECONDARY, TERTIARY, LOCAL, SERVICE, PED, PATH, CYCLE, STEPS, RAIL, TRAM, L1, L2, L4, L5, L6, STREAM, PIER, RUNWAY = range(21)
# area kinds
WATER, PARK, WOOD, CEMETERY, SAND, CAMPUS, PLAZA, RAILYARD, GOLF, AIRFIELD, PITCH = range(11)


def road_kind(r):
    c, s = r["cls"], r["sub"]
    if c == "motorway": return RAMP if s == "link" else MOTORWAY
    if s == "link": return RAMP if c == "trunk" else SECONDARY if c in ("primary", "secondary") else TERTIARY
    k = {"trunk": MOTORWAY, "primary": PRIMARY, "secondary": SECONDARY, "tertiary": TERTIARY, "residential": LOCAL, "unclassified": LOCAL, "living_street": LOCAL,
         "service": SERVICE, "pedestrian": PED, "path": PATH, "footway": PATH, "track": PATH, "bridleway": PATH, "cycleway": CYCLE, "steps": STEPS}.get(c)
    if s in ("parking_aisle", "driveway", "sidewalk", "crosswalk", "cycle_crossing"): return None
    return k


LINES = {  # ordered stations; used to tell which line a piece of subway track belongs to
    L1: "Vaughan Metropolitan Centre|Highway 407|Pioneer Village|York University|Finch West|Downsview Park|Sheppard West|Wilson|Yorkdale|Lawrence West|Glencairn|Cedarvale|St. Clair West|Dupont|Spadina|St. George|Museum|Queen's Park|St. Patrick|Osgoode|St. Andrew|Union|King|Queen|TMU|College|Wellesley|Bloor-Yonge|Rosedale|Summerhill|St. Clair|Davisville|Eglinton|Lawrence|York Mills|Sheppard-Yonge|North York Centre|Finch",
    L2: "Kipling|Islington|Royal York|Old Mill|Jane|Runnymede|High Park|Keele|Dundas West|Lansdowne|Dufferin|Ossington|Christie|Bathurst|Spadina|St. George|Bay|Bloor-Yonge|Sherbourne|Castle Frank|Broadview|Chester|Pape|Donlands|Greenwood|Coxwell|Woodbine|Main Street|Victoria Park|Warden|Kennedy",
    L4: "Sheppard-Yonge|Bayview|Bessarion|Leslie|Don Mills",
    L5: "Mount Dennis|Keelesdale|Caledonia|Fairbank|Oakwood|Cedarvale|Forest Hill|Chaplin|Avenue|Eglinton|Mount Pleasant|Leaside|Laird|Sunnybrook Park|Don Valley|Aga Khan Park & Museum|Wynford|Sloane|O'Connor|Pharmacy|Hakimi Lebovic|Golden Mile|Birchmount|Ionview|Kennedy",
    L6: "Finch West|Sentinel|Tobermory|Driftwood|Jane and Finch|Norfinch Oakdale|Signet Arrow|Emery|Milvan Rumike|Duncanwoods|Pearldale|Rowntree Mills|Mount Olive|Stevenson|Albion|Martin Grove|Westmore|Humber College",
}
LINE_NO = {L1: 1, L2: 2, L4: 4, L5: 5, L6: 6}


def name_of(r): return (r["names"] or {}).get("primary")


def stations():
    T = [r for r in overture("infrastructure", ["class", "names", "geometry"]).to_pylist() if r["class"] in ("subway_station", "railway_station") and name_of(r)]
    G = wkb_to_local([r["geometry"] for r in T]); P = collections.defaultdict(list)
    for r, g in zip(T, G): c = g.centroid; P[name_of(r)].append((c.x, c.y, r["class"]))
    S = {}; line_pts = {}
    for k, lst in LINES.items():
        pts = []; prev = None
        for n in lst.split("|"):
            c = P.get(n)
            if not c: print("station missing", n); continue
            want = "subway_station" if k in (L1, L2, L4) else None
            c = [p for p in c if p[2] == want] or c
            p = c[0] if len(c) == 1 or prev is None else min(c, key=lambda q: math.hypot(q[0] - prev[0], q[1] - prev[1]))
            if n == "Eglinton": p = min(c, key=lambda q: abs(q[0] - 0))       # not the GO station in Scarborough
            pts.append(p[:2]); prev = p; S.setdefault(n, [n, p[0], p[1], []])[3].append(LINE_NO[k])
        line_pts[k] = LineString(pts)
    go = []
    used = {(round(s[1] / 60), round(s[2] / 60)) for s in S.values()}
    for n, L in P.items():
        for x, z, c in L:
            if c == "railway_station" and not any(math.hypot(s[1] - x, s[2] - z) < 160 and s[0] == n for s in S.values()):
                if "Terminal" in n or n == "Viscount": continue
                go.append(["Union" if "Union Station" in n else n, x, z, ["GO"]])
    return list(S.values()), go, line_pts


def rail_kind(r, g, line_pts):
    c, n = r["cls"], r["name"] or ""
    if c in ("subway", "light_rail"):
        m = g.interpolate(0.5, normalized=True); d = {k: l.distance(m) for k, l in line_pts.items() if (k in (L5, L6)) == (c == "light_rail")}
        k = min(d, key=d.get); return k if d[k] < 450 else None
    if c == "tram": return TRAM
    if c == "standard_gauge": return RAIL
    return None


# --- neighbourhoods: small, familiar ones first, drawn from their boundary streets --------------------------------------
HOODS = {  # corners: "street a/street b"
    "Yorkville": "Bloor St W/Avenue Rd|Bloor St E/Yonge St|Yonge St/Davenport Rd|Avenue Rd/Davenport Rd",
    "Chinatown": "College St/Spadina Ave|College St/Beverley St|Queen St W/Beverley St|Queen St W/Spadina Ave",
    "Grange Park": "Dundas St W/Beverley St|Dundas St W/McCaul St|Queen St W/McCaul St|Queen St W/Beverley St",
    "Fashion District": "Queen St W/Bathurst St|Queen St W/Spadina Ave|Front St W/Spadina Ave|Front St W/Bathurst St",
    "Entertainment District": "Queen St W/Spadina Ave|Queen St W/University Ave|Front St W/University Ave|Front St W/Spadina Ave",
    "Alexandra Park": "Dundas St W/Bathurst St|Dundas St W/Spadina Ave|Queen St W/Spadina Ave|Queen St W/Bathurst St",
    "Discovery District": "College St/McCaul St|College St/Bay St|Dundas St W/Bay St|Dundas St W/McCaul St",
    "Downtown Yonge": "College St/Bay St|Carlton St/Church St|Queen St E/Church St|Queen St W/Bay St",
    "Garden District": "Carlton St/Church St|Carlton St/Sherbourne St|Queen St E/Sherbourne St|Queen St E/Church St",
    "St. Lawrence": "King St E/Yonge St|King St E/Parliament St|Front St E/Parliament St|Lake Shore Blvd E/Parliament St|Lake Shore Blvd E/Lower Jarvis St|Front St E/Yonge St",
    "Corktown": "Queen St E/Parliament St|Queen St E/River St|Front St E/Cherry St|Front St E/Parliament St",
    "Cabbagetown": "Wellesley St E/Sherbourne St|Wellesley St E/Sumach St|Gerrard St E/River St|Gerrard St E/Sherbourne St",
    "St. James Town": "Bloor St E/Sherbourne St|Bloor St E/Parliament St|Wellesley St E/Parliament St|Wellesley St E/Sherbourne St",
    "Little Italy": "Harbord St/Bathurst St|Harbord St/Shaw St|Dundas St W/Shaw St|Dundas St W/Bathurst St",
    "Leslieville": "Queen St E/Logan Ave|Gerrard St E/Logan Ave|Gerrard St E/Leslie St|Eastern Ave/Leslie St|Eastern Ave/Logan Ave",
    "University of Toronto": "Bloor St W/Spadina Ave|Bloor St W/Avenue Rd|College St/University Ave|College St/Spadina Ave",
}
STRIPS = {  # name: (street, from, to, half width m)
    "Koreatown": ("Bloor St W", "Bathurst St", "Christie St", 130), "Greektown": ("Danforth Ave", "Chester Ave", "Jones Ave", 140),
    "Little India": ("Gerrard St E", "Greenwood Ave", "Coxwell Ave", 130), "Riverside": ("Queen St E", "Davies Ave", "Logan Ave", 200),
    "The Junction": ("Dundas St W", "Keele St", "Runnymede Rd", 330),
}
LL = {  # lon/lat rings where streets do not bound them
    "Billy Bishop Airport": [(-79.409, 43.6345), (-79.394, 43.6345), (-79.386, 43.6262), (-79.401, 43.6225)],
    "Toronto Islands": [(-79.409, 43.6345), (-79.394, 43.6335), (-79.386, 43.6335), (-79.372, 43.6325), (-79.351, 43.6345), (-79.348, 43.625), (-79.372, 43.610), (-79.402, 43.616)],
    "Harbourfront": [(-79.3985, 43.6352), (-79.3745, 43.6420), (-79.3735, 43.6385), (-79.3985, 43.6320)],
    "South Core": [(-79.3868, 43.6405), (-79.3795, 43.6452), (-79.3760, 43.6440), (-79.3748, 43.6416), (-79.3862, 43.6388)],
    "CityPlace": [(-79.4022, 43.6392), (-79.3945, 43.6424), (-79.3893, 43.6412), (-79.3890, 43.6385), (-79.4005, 43.6362)],
    "Port Lands": [(-79.3560, 43.6500), (-79.3300, 43.6560), (-79.3180, 43.6560), (-79.3300, 43.6330), (-79.3560, 43.6330)],
    "Canary District": [(-79.3585, 43.6525), (-79.3530, 43.6555), (-79.3505, 43.6535), (-79.3570, 43.6500)],
}
RENAME = {"University": "University of Toronto", "Annex": "The Annex", "Junction Area": "The Junction", "Dovercourt Village": "Dovercourt", "Wallace Emerson": "Wallace Emerson"}


def title_case(s):
    small = {"of", "the", "and", "for", "to", "in", "a", "at", "on", "de", "by", "from", "with"}
    w = [q for q in re.split(r"\s+", (s or "").strip()) if q]
    return " ".join(q.lower() if i and q.lower() in small else q[:1].upper() + q[1:].lower() if not re.match(r"^[IVX]+$", q) else q for i, q in enumerate(w))


def public_art():
    """City of Toronto public art and monuments (Open Government Licence - Toronto): [title, x, z, artist, year]"""
    import pyogrio
    p = RAW / "opendata" / "public-art-and-monuments" / "public-art-and-monuments-wgs84.zip"
    if not p.exists(): return []
    m, _, g, f = pyogrio.raw.read(f"/vsizip/{p}/EDC_PUBLIC_ART_MONUMENT_WGS84.shp"); c = {k: v for k, v in zip(m["fields"], f)}; out = []
    X, Z = ll_to_local(c["LONGITUDE"].astype(float), c["LATITUDE"].astype(float))
    for i in range(len(g)):
        if not c["ARTWORKNAM"][i] or not (X0 < X[i] < X1 and Z0 < Z[i] < Z1): continue
        a = [title_case(q) for q in (c["ARTIST"][i] or "").split(",")]; a = f"{a[1]} {a[0]}" if len(a) == 2 else ", ".join(a); y = str(c["CREATEYEAR"][i] or "")
        out.append([title_case(c["ARTWORKNAM"][i]), round(float(X[i])), round(float(Z[i])), a.strip(), y if y.isdigit() else ""])
    return out


def official_hoods():
    """The City's 158 neighbourhoods (Open Government Licence - Toronto)."""
    import pyogrio
    p = RAW / "opendata" / "neighbourhoods" / "Neighbourhoods_-_4326.gpkg"
    if not p.exists(): return []
    m, _, g, f = pyogrio.raw.read(p); return list(zip(f[list(m["fields"]).index("AREA_NAME")], wkb_to_local(g)))


def index():
    log("roads"); R = [q for q in roads(None, "road") if q["xz"][:, 0].max() > X0 and q["xz"][:, 0].min() < X1 and q["xz"][:, 1].max() > Z0 and q["xz"][:, 1].min() < Z1]
    names = {}; use = collections.defaultdict(list); cn = collections.defaultdict(set)
    kinds = [road_kind(r) for r in R]
    for r, k in zip(R, kinds):
        if not r["name"] or k is None or k > PATH or k == RAMP: continue
        if k in (SERVICE, PATH) and len(r["name"]) < 4 or re.match(r"^\(|^\d+(-\d+)? ", r["name"]): continue
        r["ab"] = abbr(r["name"]); use[r["ab"]].append((k, r))
        if k in (PRIMARY, SECONDARY, TERTIARY, LOCAL, PED):
            for c, _ in r["conn"]: cn[c].add((r["ab"], k))
    # connector positions: a connector sits at fraction `at` of the segment
    log(len(use), "street names"); pos = {}
    for r, k in zip(R, kinds):
        if not r.get("ab"): continue
        L = None
        for c, at in r["conn"]:
            if c in pos or len(cn.get(c, ())) < 2: continue
            if L is None: L = LineString(r["xz"])
            p = L.interpolate(at, normalized=True); pos[c] = (p.x, p.y)
    pairs = collections.defaultdict(list)
    for c, s in cn.items():
        if len(s) < 2 or c not in pos: continue
        best = {}
        for n, k in s: best[n] = min(k, best.get(n, 99))
        L = sorted(best)
        for i in range(len(L)):
            for j in range(i + 1, len(L)): pairs[(L[i], L[j])].append((*pos[c], best[L[i]] + best[L[j]]))
    ix = []
    for (a, b), P in pairs.items():
        groups = []
        for x, z, k in P:
            for g in groups:
                if math.hypot(g[0] / g[3] - x, g[1] / g[3] - z) < 90: g[0] += x; g[1] += z; g[2] = min(g[2], k); g[3] += 1; break
            else: groups.append([x, z, k, 1])
        ix += [(a, b, g[0] / g[3], g[1] / g[3], g[2]) for g in groups]
    log(len(ix), "intersections")
    N = sorted(use); names = {n: i for i, n in enumerate(N)}
    sx, sz, sk, sl = [], [], [], []
    toronto = None
    D = overture("division_area", ["names", "subtype", "geometry", "is_land"]).to_pylist(); DG = wkb_to_local([r["geometry"] for r in D])
    for r, g in zip(D, DG):
        if name_of(r) == "Toronto" and r["subtype"] == "county": toronto = shapely.make_valid(g).intersection(box(X0, Z0, X1, Z1))
    shapely.prepare(toronto)
    for n in N:
        S = use[n]; k = min(q[0] for q in S); M = linemerge(MultiLineString([q[1]["xz"] for q in S])) if len(S) > 1 else LineString(S[0][1]["xz"])
        parts = list(getattr(M, "geoms", [M])); inside = [p for p in parts if toronto.intersects(p)] or parts
        c = MultiLineString(inside).centroid; g = max(inside, key=lambda q: q.length - q.distance(c) * 0.5); p = g.interpolate(0.5, normalized=True)
        sx.append(p.x); sz.append(p.y); sk.append(k + (0 if toronto.intersects(g) else 32)); sl.append(min(65535, M.length))
    # neighbourhoods
    ixmap = {}
    for a, b, x, z, k in ix: ixmap.setdefault((a, b), (x, z)); ixmap.setdefault((b, a), (x, z))
    hoods = []
    def corner(s):
        p = ixmap.get(tuple(s.split("/")))
        if not p: print("no corner", s)
        return p
    order = ["Billy Bishop Airport", "Toronto Islands", "Harbourfront", "South Core", "CityPlace", "Canary District"]
    for n in order: hoods.append((n, Polygon(np.column_stack(ll_to_local(*np.array(LL[n]).T))), 0))
    for n, (st, a, b, w) in STRIPS.items():
        p, q = corner(f"{st}/{a}"), corner(f"{st}/{b}")
        if p and q: hoods.append((n, LineString([p, q]).buffer(w, cap_style="flat"), 0))
    for n, s in HOODS.items():
        c = [corner(q) for q in s.split("|")]; c = [q for q in c if q]
        if len(c) < 3: continue
        P = Polygon(c); P = P if P.is_valid else P.convex_hull
        hoods.append((n, P.buffer({"Chinatown": 55, "Yorkville": 30}.get(n, 8), join_style="mitre"), 0))
    hoods.append(("Port Lands", Polygon(np.column_stack(ll_to_local(*np.array(LL["Port Lands"]).T))), 0))
    seen = {h[0] for h in hoods}; off = []; city = []
    for r, g in zip(D, DG):
        n = name_of(r)
        if not n or "—" in n: continue
        n = RENAME.get(n, n).replace("St.James", "St. James").replace("St.Andrew", "St. Andrew").replace("St.Clair", "St. Clair")
        if r["subtype"] == "microhood": continue
        if r["subtype"] == "locality": city.append((n, g, 2)); continue
        if r["subtype"] == "neighborhood" and g.area < 6e7 and n not in seen: off.append((n, g, 1))
    city158 = [(RENAME.get(n, n).replace("St.James", "St. James").replace("St.Andrew", "St. Andrew").replace("St.Clair", "St. Clair"), g) for n, g in official_hoods()]; have = {n for n, _ in city158}
    off = [h for h in off if h[0] not in have] + [(n, g, 1) for n, g in city158 if n not in seen]
    # colloquial (small, unhyphenated) names win over the city's statistical areas
    off.sort(key=lambda h: (("-" in h[0]) and h[1].area > 4e5, h[1].area)); hoods += off + sorted(city, key=lambda h: h[1].area)
    hn, hp, hr, hv, hc = [], [], [], [], []
    hoods = [(n, q, lev) for n, g, lev in hoods if lev < 2 and (q := shapely.make_valid(g).intersection(box(X0, Z0, X1, Z1))).area > 6e4]     # the map is the city centre: no other municipalities
    for n, g, lev in hoods:
        g = shapely.make_valid(shapely.simplify(g, 9)); rings = [p.exterior for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 3e4 or lev == 0 and p.geom_type == "Polygon"]
        c = max((Polygon(q) for q in rings), key=lambda q: q.area).representative_point() if rings else None
        if lev: c = g.centroid if g.contains(g.centroid) else c
        else: c = g.centroid
        if c is None: continue
        hn.append(n); hc += [c.x, c.y]; hr.append(len(rings))
        for q in rings: a = np.asarray(q.coords)[:-1]; hv.append(len(a)); hp.append(a)
    log(len(hn), "neighbourhoods")
    st, go, line_pts = stations(); st, go = ([q for q in L if X0 < q[1] < X1 and Z0 < q[2] < Z1] for L in (st, go)); log(len(st), "rapid transit stations", len(go), "GO")
    # parks and squares worth finding
    pk = []
    for t in ("land_use", "land", "water"):
        T = [r for r in overture(t, ["names", "class", "geometry"]).to_pylist() if name_of(r) and r["class"] in ("park", "cemetery", "golf_course", "beach", "marina", "plaza", "zoo", "university", "college", "lake", "bay", "pond", "island", "islet", "nature_reserve", "reservoir", "stadium", "protected_landscape_seascape", "river", "strait")]
        for r, g in zip(T, wkb_to_local([r["geometry"] for r in T])):
            if g.geom_type not in ("Polygon", "MultiPolygon"): continue
            g = shapely.make_valid(g).intersection(box(X0, Z0, X1, Z1))
            if g.area < 1500: continue
            c = g.representative_point(); cc = g.centroid; c = cc if g.contains(cc) else c
            pk.append((name_of(r), c.x, c.y, g.area, r["class"]))
    best = {}
    for p in pk:
        k = (p[0], round(p[1] / 800), round(p[2] / 800))
        if k not in best or best[k][3] < p[3]: best[k] = p
    pk = sorted(best.values(), key=lambda p: -p[3]); log(len(pk), "parks and waters")
    W = {"lake", "bay", "pond", "reservoir", "river", "strait"}
    q = lambda a: np.clip(np.round(a), -32767, 32767).astype(np.int16)
    P = np.concatenate(hp)
    meta = dict(names=N, hoods=hn, stations=[[s[0], round(s[1]), round(s[2]), s[3]] for s in st + go], parks=[[p[0], round(p[1]), round(p[2]), int(p[3]), int(p[4] in W)] for p in pk if p[3] > 4000], art=public_art())
    write_gz(OUT / "index.bin", pack_arrays(meta, dict(street_x=q(sx), street_z=q(sz), street_k=np.array(sk, np.uint8), street_len=np.array(sl).astype(np.uint16),
        ix_a=np.array([names[i[0]] for i in ix], np.uint16), ix_b=np.array([names[i[1]] for i in ix], np.uint16), ix_x=q([i[2] for i in ix]), ix_z=q([i[3] for i in ix]), ix_k=np.array([i[4] for i in ix], np.uint8),
        hood_rings=np.array(hr, np.uint8), hood_n=np.array(hv, np.uint16), hood_xz=q(P.ravel()), hood_c=q(hc))))
    log("index.bin", (OUT / "index.bin").stat().st_size)
    labels(R, kinds, use, names, hoods, meta, toronto, pk, W)


# --- labels: greedy placement from far to near, so labels never collide or pop -----------------------------------------
LV = list(range(-6, 3))      # px per metre = 2**level


def labels(R, kinds, use, names, hoods, meta, toronto, pk, W):
    placed = []        # (level, kind, x, z, angle, text index / string)
    strs, sidx = [], {}
    def sid(s):
        if s not in sidx: sidx[s] = len(strs); strs.append(s)
        return sidx[s]
    merged = {}
    for n, S in use.items():
        k = min(q[0] for q in S)
        if k > PED: continue
        M = linemerge(MultiLineString([q[1]["xz"] for q in S if q[0] <= PED])) if len(S) > 1 else LineString(S[0][1]["xz"])
        parts = [shapely.simplify(p, 1.5) for p in getattr(M, "geoms", [M])]
        # dual carriageways: keep the longer of near-parallel parts
        parts.sort(key=lambda p: -p.length); merged[n] = (k, parts)
    cell = 13.0
    first = {MOTORWAY: -4, PRIMARY: -3, SECONDARY: -3, TERTIARY: -2, LOCAL: -1, SERVICE: 1, PED: 0}
    pts = []           # (first level, kind, name, x, z, px size)
    big = {"Etobicoke", "North York", "Scarborough", "York", "East York", "Mississauga", "Vaughan", "Markham", "Richmond Hill", "Brampton", "Pickering"}
    pts += [(-6, 0, "Toronto", 0, -1700, 17), (-6, 3, "Lake Ontario", 1200, 3650, 13)]
    ctr = {n: (hx, hz) for n, hx, hz in zip(meta["hoods"], np.array(0) if False else [0] * len(meta["hoods"]), [0] * len(meta["hoods"]))}
    for n, g, lev in hoods:
        c = g.centroid if g.contains(g.centroid) else g.representative_point()
        if lev == 2 and n in big:
            g2 = g.intersection(box(X0 + 1500, Z0 + 1500, X1 - 1500, Z1 - 1500)); c = g2.representative_point() if not g2.contains(g2.centroid) else g2.centroid
            pts.append((-6, 0, n, c.x, c.y, 14))
        elif lev == 1 and toronto.contains(c): pts.append((-3, 1, n, c.x, c.y, 12))
        elif lev == 0: pts.append((-2, 1, n, c.x, c.y, 12))
    for s in meta["stations"]: pts.append((-3 if s[3] != ["GO"] else -2, 2, s[0], s[1], s[2], 11))
    for p in pk:
        lv = max(-4, min(1, int(math.ceil(math.log2(90 / max(20, math.sqrt(p[3])))))))
        if p[0] in ("Lake Ontario",): continue
        pts.append((lv, 3 if p[4] in W else 4, p[0], p[1], p[2], 11))
    rows = []
    for lv in LV:
        s = 2.0 ** lv; occ = set(); near = collections.defaultdict(list)
        def cells(x, z, ang, w, h=13):
            out = set(); c, sn = math.cos(ang), math.sin(ang); m = max(2, int(w / cell) + 1); rowsn = max(1, int(h // cell))
            for i in range(m + 1):
                t = -w / 2 + w * i / m
                for j in (range(rowsn + 1) if rowsn > 1 else (0,)):
                    v = (j / rowsn - .5) * h if rowsn > 1 else 0
                    px, pz = x * s + c * t - sn * v, z * s + sn * t + c * v; out.add((int(px // cell), int(pz // cell)))
            return out
        def free(cs): return not any((a + i, b + j) in occ for a, b in cs for i in (-1, 0, 1) for j in (-1, 0, 1))
        for q in placed:
            cs = cells(q[2], q[3], q[4], q[6]); occ |= cs; near[q[5]].append((q[2], q[3]))
        def add(kind, n, x, z, ang, w, sep):
            if any(math.hypot(a - x, b - z) * s < sep for a, b in near.get(n, ())): return False
            cs = cells(x, z, ang, w, 26 if kind == 2 else 13)
            if not free(cs): return False
            occ.update(cs); near[n].append((x, z)); placed.append((lv, kind, x, z, ang, n, w)); return True
        for f, kind, n, x, z, size in sorted(pts, key=lambda p: (p[1] not in (0,), p[0])):
            if f <= lv: add(kind, n, x, z, 0, len(n) * size * 0.56 + (14 if kind == 2 else 0), 260 if kind < 2 or kind > 2 else 60)
        for n, (k, parts) in sorted(merged.items(), key=lambda q: (q[1][0], -q[1][1][0].length)):
            if first.get(k, 9) > lv: continue
            w = len(n) * (6.6 if k <= SECONDARY else 6.0) + 8; wm = w / s; tries = 0
            for g in parts:
                L = g.length
                if L < wm * 0.85: break
                step = max(wm, 420 / s); cnt = max(1, int(L / step)); tries += 1
                if tries > 40: break
                for i in range(cnt):
                    d = L * (i + .5) / cnt
                    a, b = g.interpolate(max(0, d - wm / 2)), g.interpolate(min(L, d + wm / 2)); ch = math.hypot(b.x - a.x, b.y - a.y)
                    if ch < min(wm, L) * 0.975: continue
                    m = g.interpolate(d); off = LineString([a, b]).distance(m) * s
                    if off > 5: continue
                    ang = math.atan2(b.y - a.y, b.x - a.x)
                    if ang > math.pi / 2 + .02: ang -= math.pi
                    elif ang <= -math.pi / 2 + .02: ang += math.pi
                    add(5 + k, n, (a.x + b.x + 2 * m.x) / 4, (a.y + b.y + 2 * m.y) / 4, ang, w, 430)
        log("labels at", s, "px/m:", len(placed))
    # one text label can only appear once: store the first level; bucket by 1024 m tile for culling
    placed.sort(key=lambda p: (math.floor(p[3] / TILE), math.floor(p[2] / TILE), p[0])); T = [sid(p[5]) for p in placed]
    key = np.array([(math.floor(p[3] / TILE) - TZ0) * (TX1 - TX0 + 1) + math.floor(p[2] / TILE) - TX0 for p in placed]); n = (TX1 - TX0 + 1) * (TZ1 - TZ0 + 1)
    start = np.searchsorted(key, np.arange(n + 1)).astype(np.uint32)
    q = lambda a: np.clip(np.round(a), -32767, 32767).astype(np.int16)
    write_gz(OUT / "labels.bin", pack_arrays(dict(strs=strs, tx0=TX0, tz0=TZ0, w=TX1 - TX0 + 1), dict(start=start, lv=np.array([p[0] for p in placed], np.int8), kind=np.array([p[1] for p in placed], np.uint8),
        x=q([p[2] for p in placed]), z=q([p[3] for p in placed]), a=np.array([round(p[4] / math.pi * 250) for p in placed]).astype(np.int8), t=np.array(T, np.uint16))))
    log("labels.bin", (OUT / "labels.bin").stat().st_size, len(strs), "strings")


# --- vector map ----------------------------------------------------------------------------------------------------
def varint(a):
    a = np.asarray(a, np.int64); u = np.where(a < 0, -a * 2 - 1, a * 2); out = bytearray()
    for v in u.tolist():
        while v > 127: out.append(v & 127 | 128); v >>= 7
        out.append(v)
    return out


class Enc:
    """rings/lines -> kinds, point counts, names, delta stream (unit metres relative to an origin)"""
    def __init__(s, unit, ox, oz): s.u, s.o, s.k, s.n, s.nm, s.d, s.last = unit, np.array([ox, oz]), [], [], [], bytearray(), np.zeros(2, np.int64)
    def add(s, kind, xy, name=0, minpts=2):
        p = np.round((np.asarray(xy)[:, :2] - s.o) / s.u).astype(np.int64)
        keep = np.r_[True, np.any(np.diff(p, axis=0) != 0, axis=1)]; p = p[keep]
        if len(p) < minpts or len(p) > 65535: return False
        s.d += varint(np.diff(np.vstack([s.last, p]), axis=0).ravel()); s.last = p[-1]
        s.k.append(kind); s.n.append(len(p)); s.nm.append(name); return True
    def poly(s, kind, g):
        for q in getattr(g, "geoms", [g]):
            if q.geom_type != "Polygon" or q.is_empty: continue
            if s.add(kind, np.asarray(q.exterior.coords)[:-1], 0, 3):
                for h in q.interiors: s.add(kind | 128, np.asarray(h.coords)[:-1], 0, 3)
    def arrays(s, p, names=True):
        r = {p + "k": np.array(s.k, np.uint8), p + "n": np.array(s.n, np.uint16), p + "d": np.frombuffer(bytes(s.d), np.uint8)}
        if names: r[p + "m"] = np.array(s.nm, np.uint16)
        return r


AREA = {"park": PARK, "dog_park": PARK, "village_green": PARK, "recreation_ground": PARK, "garden": PARK, "nature_reserve": PARK, "wood": WOOD, "forest": WOOD, "scrub": WOOD, "cemetery": CEMETERY,
        "beach": SAND, "sand": SAND, "university": CAMPUS, "college": CAMPUS, "hospital": CAMPUS, "school": CAMPUS, "zoo": PARK, "plaza": PLAZA, "pedestrian": PLAZA, "railway": RAILYARD, "golf_course": GOLF, "pitch": PITCH, "track": PITCH,
        "grassland": PARK, "allotments": PARK, "theme_park": CAMPUS, "island": None}


def vmap():
    wait_for_memory(3)
    import json as _json
    names = {n: i + 1 for i, n in enumerate(unpack_meta(OUT / "index.bin")["names"])}
    log("areas"); A = []
    for t in ("land_use", "land", "water"):
        T = [r for r in overture(t, ["class", "subtype", "geometry"]).to_pylist()]
        G = wkb_to_local([r["geometry"] for r in T])
        for r, g in zip(T, G):
            if g.geom_type not in ("Polygon", "MultiPolygon"): continue
            k = WATER if t == "water" else AREA.get(r["class"])
            if k is None or (t == "water" and r["class"] in ("swimming_pool", "bay", "strait", "cape")) or g.area < 120: continue
            A.append((k, shapely.make_valid(g).intersection(box(X0 - 64, Z0 - 64, X1 + 64, Z1 + 64))))
    for r in overture("infrastructure", ["class", "subtype", "geometry"]).to_pylist():
        if r["class"] in ("pier", "breakwater", "runway", "taxiway", "apron"):
            g = wkb_to_local([r["geometry"]])[0]
            if r["class"] == "runway" and g.geom_type == "LineString": g = g.buffer(22, cap_style="flat")
            if r["class"] == "taxiway" and g.geom_type == "LineString": g = g.buffer(9)
            if g.geom_type == "LineString": g = g.buffer(1.6, cap_style="flat")
            if g.geom_type in ("Polygon", "MultiPolygon"): A.append((AIRFIELD if r["class"] in ("runway", "taxiway", "apron") else PLAZA + 32, shapely.make_valid(g)))
    order = [CAMPUS, GOLF, PARK, CEMETERY, WOOD, SAND, PITCH, RAILYARD, AIRFIELD, WATER, PLAZA, PLAZA + 32]
    A.sort(key=lambda q: order.index(q[0])); AK = [q[0] & 31 for q in A]; AG = np.array([q[1] for q in A], dtype=object); log(len(A), "areas")
    log("lines"); _, _, line_pts = stations(); L = []
    for r in roads():
        if r["subtype"] == "road":
            k = road_kind(r); g = None
            if k is None: continue
            if r["tunnel"].mean() > .6 and k > SERVICE: continue
        elif r["subtype"] == "rail": k = rail_kind(r, LineString(r["xz"]), line_pts)
        else: continue
        if k is None: continue
        L.append((k, names.get(abbr(r["name"]), 0) if r["name"] and k <= PED else 0, LineString(r["xz"])))
    for r in overture("water", ["class", "geometry", "names"]).to_pylist():
        if r["class"] in ("stream", "river", "canal", "drain") :
            g = wkb_to_local([r["geometry"]])[0]
            if g.geom_type == "LineString": L.append((STREAM, 0, g))
    LK = np.array([q[0] for q in L]); LN = np.array([q[1] for q in L]); LG = np.array([q[2] for q in L], dtype=object); log(len(L), "lines")
    B = overture("building", ["geometry"]).column("geometry").to_pylist(); BG = []
    D = overture("division_area", ["names", "subtype", "geometry"]).to_pylist()
    tor = [shapely.make_valid(wkb_to_local([r["geometry"]])[0]) for r in D if name_of(r) == "Toronto" and r["subtype"] == "county"][0]; shapely.prepare(tor)
    for i in range(0, len(B), 60000):
        g = wkb_to_local(B[i:i + 60000]); a = shapely.area(g); c = shapely.centroid(g); ok = (a > 38) & (shapely.contains(tor, c) | (a > 500)); q = g[ok]; BG.append(shapely.simplify(q, np.where(a[ok] < 900, 1.9, 1.3)))
    del B; BG = np.concatenate(BG); BC = shapely.get_coordinates(shapely.centroid(BG)); log(len(BG), "buildings")
    # most footprints are rectangles: store those as centre, size and angle
    RC = np.zeros((len(BG), 5)); isr = np.zeros(len(BG), bool)
    for i in range(0, len(BG), 50000):
        e = shapely.oriented_envelope(BG[i:i + 50000]); ok = shapely.get_type_id(e) == 3; ok &= shapely.area(BG[i:i + 50000]) > np.where(shapely.area(e) < 320, .74, .84) * shapely.area(e); ok &= shapely.area(e) < 3000
        c = shapely.get_coordinates(shapely.get_exterior_ring(e[ok])).reshape(-1, 5, 2); u, v = c[:, 1] - c[:, 0], c[:, 2] - c[:, 1]; lu, lv = np.hypot(*u.T), np.hypot(*v.T); m = c[:, :4].mean(1)
        k = np.sqrt(shapely.area(BG[i:i + 50000][ok]) / (lu * lv)); a = np.arctan2(u[:, 1], u[:, 0]) % np.pi; sw = a >= np.pi / 2; a = np.where(sw, a - np.pi / 2, a); w, h = np.where(sw, lv, lu) * k, np.where(sw, lu, lv) * k
        j = np.arange(i, i + len(e))[ok]; fit = (w < 127) & (h < 127); RC[j[fit]] = np.column_stack([m, w, h, a])[fit]; isr[j[fit]] = True
    log("rectangles", isr.mean())
    BT = np.floor(BC / 2048).astype(int); bkey = (BT[:, 0] + 50) * 100 + BT[:, 1] + 50; bo = np.argsort(bkey, kind="stable"); bks = bkey[bo]
    ta, tl = STRtree(AG), STRtree(LG); total = 0
    def tile(path, x0, z0, size, unit, tol, minarea, kmax, buildings, pad):
        e, ln = Enc(unit, x0, z0), Enc(unit, x0, z0); bx = box(x0 - pad, z0 - pad, x0 + size + pad, z0 + size + pad)
        for i in np.sort(ta.query(bx)):
            g = AG[i]
            if g.area < minarea and AK[i] != WATER or g.area < minarea / 3: continue
            g = shapely.simplify(shapely.clip_by_rect(g, *bx.bounds), tol * 1.5)
            if not g.is_empty: e.poly(AK[i], g)
        grp = collections.defaultdict(list)
        for i in tl.query(bx):
            k = int(LK[i])
            if k <= kmax or k in (RAIL, L1, L2, L4, L5, L6) or (k == TRAM and tol < 5) or (k == STREAM and tol < 9): grp[(k, int(LN[i]))].append(LG[i])
        for (k, n), G in sorted(grp.items(), key=lambda q: -q[0][0]):
            M = linemerge(MultiLineString([np.asarray(g.coords) for g in G])) if len(G) > 1 else G[0]
            M = shapely.simplify(shapely.clip_by_rect(M, *bx.bounds), tol * (1.8 if k in (SERVICE, PATH, STEPS, STREAM, CYCLE) else 1.15))
            for g in getattr(M, "geoms", [M]):
                if g.geom_type == "LineString" and not g.is_empty and (g.length > tol * 3): ln.add(k, g.coords, n)
        arr = {**e.arrays("a", False), **ln.arrays("l")}
        if buildings:
            be = Enc(.5, x0, z0); k = (x0 // 2048 + 50) * 100 + z0 // 2048 + 50; a, b = np.searchsorted(bks, [k, k + 1])
            sel = bo[a:b]; cx, cz = (BC[sel, 0] // 64).astype(int), (BC[sel, 1] // 64).astype(int); sel = sel[np.lexsort((BC[sel, 0], np.where(cz % 2, -cx, cx), cz))]
            for j in sel[~isr[sel]]: be.poly(0, BG[j])
            r = RC[sel[isr[sel]]]; o = np.round((r[:, :2] - [x0, z0]) / .5).astype(np.int64); d = np.diff(np.vstack([[0, 0], o]), axis=0)
            arr.update(rx=np.frombuffer(bytes(varint(d[:, 0])), np.uint8), rz=np.frombuffer(bytes(varint(d[:, 1])), np.uint8), rw=np.round(r[:, 2] / .5).astype(np.uint8), rh=np.round(r[:, 3] / .5).astype(np.uint8), ra=np.round(r[:, 4] / (np.pi / 2) * 90).astype(np.uint8))
            q = be.arrays("b", False); q["bn"] = np.minimum(q["bn"], 65535); arr.update(q); arr["bk"] = (q["bk"] >> 7).astype(np.uint8)
            if not arr["bk"].any(): del arr["bk"]
        write_gz(path, pack_arrays(dict(unit=unit, x=x0, z=z0, size=size), arr)); return path.stat().st_size
    s = 0
    for bz in range(TZ0 // 4, TZ1 // 4 + 1):
        for bx in range(TX0 // 4, TX1 // 4 + 1): s += tile(OUT / "map" / "1" / f"{bx}_{bz}.bin", bx * 4096, bz * 4096, 4096, 1.0, 3.0, 2500, LOCAL, False, 40)
    log("mid tiles", s); total += s
    e = tile(OUT / "map" / "0.bin", X0, Z0, max(X1 - X0, Z1 - Z0), 2.0, 9, 30000, SECONDARY, False, 0); log("overview", e); s = 0
    import shutil; shutil.rmtree(OUT / "map" / "2", ignore_errors=True)
    for tz in range(TZ0 // 2, TZ1 // 2 + 1):
        for tx in range(TX0 // 2, TX1 // 2 + 1): s += tile(OUT / "map" / "2" / f"{tx}_{tz}.bin", tx * 2048, tz * 2048, 2048, .5, .9, 90, 99, True, 12)
        log("row", tz, s)
    log("total MB", (total + s + e) / 1e6)


def unpack_meta(p):
    b = gzip.decompress(open(p, "rb").read()); n = struct.unpack("<I", b[:4])[0]; return json.loads(b[4:4 + n])["meta"]


def credits():
    out = []
    for f in sorted((ROOT / "docs" / "credits").glob("*.json")):
        try: L = json.load(open(f))
        except Exception as e: print("bad credits file", f, e); continue
        for c in L if isinstance(L, list) else L.get("credits", []): out.append({"module": f.stem, **{k: c.get(k, "") for k in ("what", "source", "url", "licence", "author")}})
    OUT.mkdir(parents=True, exist_ok=True); json.dump(out, open(OUT / "credits.json", "w"), ensure_ascii=False, separators=(",", ":")); print(len(out), "credits")


if __name__ == "__main__":
    a = sys.argv[1:] or ["index", "map", "credits"]
    if "index" in a: index()
    if "map" in a: vmap()
    if "credits" in a: credits()
