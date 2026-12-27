"""Per-tile planar partition of the ground (called through build_ground.py tiles|far)."""
import pickle, sys, time, math
from collections import defaultdict
import numpy as np, shapely
from scipy import ndimage as nd
from shapely import STRtree
from shapely.geometry import LineString, Polygon, Point, box
from rasterio import features
from rasterio.transform import from_origin, Affine
from common import *
from build_ground import C, OUT, TMP, Q, ribbon, extend, cumlen, sub, simp, smooth
import build_ground_tracks as TRK
R = {v: k for k, v in C.items()}
_S2 = None
def s2grid(key, X, Z):
    """bilinear Sentinel composite at local coords"""
    global _S2
    if _S2 is None: d = np.load(TMP / "s2.npz"); _S2 = dict(nd=d["nd"].astype(np.float32), rgb=d["rgb"].astype(np.float32), x0=float(d["x0"]), z0=float(d["z0"]))
    c = np.array([(Z - _S2["z0"]) / 10 - .5, (X - _S2["x0"]) / 10 - .5]); a = _S2[key]
    return nd.map_coordinates(a, c, order=1, mode="nearest") if a.ndim == 2 else np.stack([nd.map_coordinates(a[..., i], c, order=1, mode="nearest") for i in range(3)], -1)
def polys(g):
    g = np.atleast_1d(np.asarray(g, object)); g = g[~shapely.is_empty(g)]
    if not len(g): return g
    p = shapely.get_parts(g); t = shapely.get_type_id(p)
    if (t == 7).any(): p = shapely.get_parts(p); t = shapely.get_type_id(p)
    return p[t == 3]
def rnd(line_smooth): return line_smooth

class Stack:
    def __init__(s, bp): s.bp = bp; s.g, s.c, s.r, s.v = [], [], [], []; s.refs = []; s.key = {}
    def ref(s, line, p, kind=0, key=None):
        if key is not None and key in s.key: return s.key[key]
        s.refs.append((np.asarray(line, float), list(p) + [0] * (16 - len(p)), kind)); i = len(s.refs) - 1
        if key is not None: s.key[key] = i
        return i
    def add(s, g, cls, ref=-1, var=0):
        """geoms -> layer entries on top of everything added so far (scalar or per-geom ref / var)"""
        g = np.atleast_1d(np.asarray(g, object))
        if not len(g): return
        ref, var = np.broadcast_to(ref, len(g)), np.broadcast_to(var, len(g)); bad = ~shapely.is_valid(g)
        if bad.any(): g = g.copy(); g[bad] = shapely.make_valid(g[bad])
        g = shapely.intersection(g, s.bp); p, i = shapely.get_parts(g, return_index=True); t = shapely.get_type_id(p)
        if (t == 7).any(): p, j = shapely.get_parts(p, return_index=True); i = i[j]; t = shapely.get_type_id(p)
        k = (t == 3) & (shapely.area(p) > .02); s.g += list(p[k]); s.c += [C[cls]] * int(k.sum()); s.r += list(ref[i[k]]); s.v += list(var[i[k]])

def raster_polys(mask, x0, z0, st, tol=5, minpx=6):
    lab, n = nd.label(mask)
    if n: sz = np.bincount(lab.ravel()); mask = mask & (sz[lab] >= minpx)
    out = [shapely.geometry.shape(g) for g, v in features.shapes(mask.astype(np.uint8), mask=mask, transform=Affine(st, 0, x0, 0, st, z0)) if v]
    if not out: return []
    g = shapely.simplify(np.array(out, object), tol); g = shapely.buffer(shapely.buffer(g, 4, quad_segs=3), -4, quad_segs=3); return list(polys(shapely.simplify(g, 1.0)))

def base_layers(st, P, tx, tz, core):
    """what the unmapped land is: house lots, paved commercial land, grass, woods (Sentinel NDVI + building fabric + lidar canopy)"""
    x0, z0, s, pad = tx * TILE, tz * TILE, 8, 64; n = (TILE + 2 * pad) // s; tr = Affine(s, 0, x0 - pad, 0, s, z0 - pad); c = (np.arange(n) + .5) * s - pad; X, Z = np.meshgrid(c + x0, c + z0)
    ndv = nd.gaussian_filter(s2grid("nd", X, Z), .6); B = np.array(P.get("B", []), object); hs = bg = np.zeros((n, n), np.float32); allb = hs
    if len(B):
        a = shapely.area(B); sm = (a < 330) & (a > 35)
        def ras(g): return features.rasterize(((q, 1) for q in g), (n * 2, n * 2), transform=Affine(s / 2, 0, x0 - pad, 0, s / 2, z0 - pad)).reshape(n, 2, n, 2).mean((1, 3)).astype(np.float32) if len(g) else np.zeros((n, n), np.float32)
        h0, b0 = ras(B[sm]), ras(B[a >= 330]); hs, bg = nd.gaussian_filter(h0, 3.5), nd.gaussian_filter(b0, 3.5); allb = h0 + b0
    w = pad; d = np.nan_to_num(raster("dsm", x0 - w, z0 - w, x0 + TILE + w, z0 + TILE + w), nan=0) - np.nan_to_num(raster("dtm", x0 - w, z0 - w, x0 + TILE + w, z0 + TILE + w), nan=0)
    can = ((d > 4).reshape(n, s, n, s).mean((1, 3)) - allb).clip(0, 1); can = nd.gaussian_filter(can, 1.2)
    res = (hs > .045) & (hs > bg * .7) & (ndv > (.3 if core else .2)); woods = (can > .72) & (allb < .05) & (ndv > .55) & (hs < .05); green = ~res & (ndv > (.36 if core else .42)); paved = ~res & ~green
    return res, green, paved, nd.binary_opening(woods, iterations=1)

def tile(tx, tz, stats=None):
    global TOL, QT
    f = TMP / f"t{tx}_{tz}.pkl"; P = pickle.load(open(f, "rb")) if f.exists() else {}
    x0, z0 = tx * TILE, tz * TILE; bb = box(x0, z0, x0 + TILE, z0 + TILE); bp = box(x0 - 26, z0 - 26, x0 + TILE + 26, z0 + TILE + 26); core = CORE[0] <= tx <= CORE[1] and CORE[2] <= tz <= CORE[3]; surveyed = any(c == "Road Edge" for c, _ in P.get("E", [])); TOL, QT = ((.035, 32) if -2 <= tx <= 2 and -4 <= tz <= 1 else (.06, 16)) if core else ((.24, 8) if surveyed else (.3, 4))
    st = Stack(bp); add = st.add; lit = lambda g: np.array(g, object); near = lambda g: shapely.intersects(g, bp)
    water = lit([g for s, c, t, g in P.get("A", []) if c not in ("wastewater",)]); wet = shapely.union_all(shapely.intersection(shapely.make_valid(water), bp)) if len(water) else Polygon()
    if shapely.area(shapely.difference(bb, wet)) < 30: return None
    res, green, paved, woods = base_layers(st, P, tx, tz, core); rp = lambda m, **k: raster_polys(m, x0 - 64, z0 - 64, 8, **k)
    add(bp, "LAWN"); add(rp(green), "GRASS"); add(rp(paved), "PAVE" if core else "LOT", var=0 if core else 1)
    S = [s for s in P.get("S", []) if near(LineString(s["line"]).buffer(s["wide"] + 10))]; S = TRK.crescent_sections(S) if (tx, tz) == (-2, -2) else S; E = P.get("E", []); ec = np.array([c for c, _ in E], str); eg = lit([g for _, g in E]) if E else lit([])
    k = shapely.intersects(eg, bp) if len(eg) else np.zeros(0, bool); ec, eg = ec[k], eg[k]; bridge = np.isin(ec, ["Road Bridge", "Highway Bridge"]); lane = ec == "Lane Edge"; hwy = np.char.startswith(ec, "Highway"); J = lit(P.get("J", [])); fb = [s for s in S if s["clip"] is None]
    fbg = lit([ribbon(s["line"], s["p"][0], .3) for s in fb]); fbh = np.array([s["ty"] == 4 for s in fb], bool); u = lambda *a: shapely.union_all(shapely.intersection(np.concatenate([lit(x) for x in a]), bp), grid_size=.01) if sum(map(len, a)) else Polygon()
    Ug = u(eg[~bridge & ~lane], J, fbg); Ucurb = u(eg[~bridge & ~lane & ~hwy], J, fbg[~fbh] if len(fb) else []); Uall = shapely.union_all([Ug, u(eg[bridge])])
    refS = {id(s): st.ref(s["line"], s["p"], 0) for s in S}; O = P.get("O", []); L = [LineString(o[0]) for o in O]; oi = [i for i in range(len(O)) if near(L[i])]; oi = TRK.smooth_lines(O, L, oi) if core else oi
    # medians, concrete boulevards downtown
    H = P.get("H", []); BA = np.array(P.get("B", []), object)
    if H and len(BA): BT = STRtree(BA); H = [(g, w) for g, w in H if w < 3 or (w < 16 and len(BT.query(g, predicate="intersects")) == 0)]
    else: H = [(g, w) for g, w in H if w < 16]
    add([g for g, w in H if w < 1.3 or core], "MEDIAN"); add([g for g, w in H if not (w < 1.3 or core)], "GRASS", var=1)
    if core: add([ribbon(s["line"], s["p"][0] + 3.4) for s in S if s["ty"] >= 2 and s["ty"] < 4], "PAVE")
    # mapped land use, big areas first
    U = sorted([a for a in P.get("U", []) if near(a[3]) and a[2].get("level", "0") in ("0", "")], key=lambda a: -a[3].area); N = [a for a in P.get("N", []) if near(a[3])]; parks = [g for s, c, t, g in U if s in ("park",) or c in ("cemetery", "golf_course", "recreation_ground", "grave_yard", "nature_reserve")]
    PK = STRtree(lit(parks)) if parks else None; inpark = lambda p: PK is not None and len(PK.query(p, predicate="within")) > 0
    LU = {"park": ("GRASS", 0), "village_green": ("GRASS", 0), "recreation_ground": ("GRASS", 0), "golf_course": ("GRASS", 0), "cemetery": ("GRASS", 0), "grave_yard": ("GRASS", 0), "farmland": ("GRASS", 2), "meadow": ("GRASS", 2), "orchard": ("GRASS", 0), "construction": ("DIRT", 0), "brownfield": ("DIRT", 1), "greenfield": ("DIRT", 1), "landfill": ("DIRT", 0), "railway": ("GRAVEL", 0), "schoolyard": ("LOT", 0)}
    LU2 = {"rough": ("GRASS", 2), "fairway": ("GRASS", 3), "green": ("GRASS", 4), "tee": ("GRASS", 4), "bunker": ("SAND", 1), "driving_range": ("GRASS", 0), "grass": ("GRASS", 0), "garden": ("GARDEN", 0), "flowerbed": ("GARDEN", 0), "allotments": ("GARDEN", 1), "dog_park": ("PATHG", 0), "track": ("RUNTRACK", 0), "ice_skate": ("PLAZA", 1), "traffic_island": ("MEDIAN", 0), "marina": ("PAVE", 0)}
    for s, c, t, g in U:
        if c in LU: add(g, LU[c][0], var=LU[c][1])
    add(rp(woods, tol=6, minpx=8), "WOODS")
    NM = {"wood": ("WOODS", 0), "forest": ("WOODS", 0), "scrub": ("WOODS", 1), "shrub": ("GARDEN", 0), "shrubbery": ("GARDEN", 0), "heath": ("GRASS", 2), "wetland": ("GRASS", 2), "grassland": ("GRASS", 2), "grass": ("GRASS", 0), "beach": ("SAND", 0), "sand": ("SAND", 0), "rock": ("ROCK", 0), "bare_rock": ("ROCK", 0), "shingle": ("ROCK", 1), "scree": ("ROCK", 1), "stone": ("ROCK", 0)}
    for s, c, t, g in sorted(N, key=lambda a: -a[3].area):
        if c in NM: add(g, NM[c][0], var=NM[c][1])
    PV = {"paving_stones": ("PLAZA", 0), "concrete": ("PLAZA", 1), "concrete:plates": ("PLAZA", 1), "brick": ("PLAZA", 2), "bricks": ("PLAZA", 2), "sett": ("PLAZA", 3), "cobblestone": ("PLAZA", 3), "granite": ("PLAZA", 3), "wood": ("WOOD", 0), "asphalt": ("PATH", 0), "gravel": ("PATHG", 0), "fine_gravel": ("PATHG", 0)}
    plaza = []
    for s, c, t, g in U:
        if c in LU2: add(g, LU2[c][0], var=6 if t.get("surface") == "artificial_turf" and LU2[c][0] == "GRASS" else LU2[c][1])
        elif c in ("pedestrian", "plaza"): plaza.append((g, PV.get(t.get("surface"), ("PLAZA", 1))))
        elif c == "playground": s_ = t.get("surface"); add(g, *{"sand": ("SAND",), "rubber": ("RUBBER",), "tartan": ("RUBBER",), "grass": ("GRASS",)}.get(s_, ("RUBBER",) if int(g.area * 7) % 3 else ("SAND",)), var=int(g.area) % 4)
        elif c == "pitch":
            sp = (t.get("sport") or "").split(";")[0]; sf = t.get("surface") or ""; o = shapely.oriented_envelope(g)
            if o.geom_type != "Polygon": continue
            q = shapely.get_coordinates(o)[:4]; a, b = np.hypot(*(q[1] - q[0])), np.hypot(*(q[2] - q[1])); ln = np.array([(q[0] + q[3]) / 2, (q[1] + q[2]) / 2]) if a >= b else np.array([(q[0] + q[1]) / 2, (q[3] + q[2]) / 2]); hard = sp in ("tennis", "basketball", "pickleball", "skateboard", "four_square", "street_hockey", "ball_hockey", "netball", "volleyball", "roller_hockey", "badminton", "multi") or sf in ("asphalt", "concrete", "acrylic", "tartan")
            v = {"tennis": 1, "pickleball": 2, "basketball": 3, "skateboard": 4}.get(sp, 0) if hard else {"soccer": 1, "american_football": 2, "canadian_football": 2, "rugby": 2, "rugby_union": 2, "baseball": 3, "softball": 3, "cricket": 4, "field_hockey": 1, "beachvolleyball": 5}.get(sp, 0)
            if sp in ("beachvolleyball", "beach_volleyball"): add(g, "SAND"); continue
            add(g, "COURT" if hard else "PITCH", st.ref(ln, [min(a, b) / 2, max(a, b), v, 1 if sf == "artificial_turf" else 0, int(g.area) % 97]), var=v + (8 if sf == "artificial_turf" else 0))
    for s, c, t, g in P.get("I", []):
        if g.geom_type == "LineString":
            if c in ("runway", "taxiway", "taxilane", "stopway"): w = {"runway": 30, "taxiway": 13}.get(c, 11); g_ = np.asarray(g.coords); g_ = smooth(g_, 25, 3); add(ribbon(g_, w / 2 + 3), "RUNWAY", st.ref(g_, [w / 2, cumlen(g_)[-1], 1 if c == "runway" else 0]), var=1 if c == "runway" else 0)
        elif c in ("runway", "taxiway", "apron", "helipad"): add(g, "RUNWAY", var=2)
    # paths, lanes, lots, stalls
    road_near = lambda g, d: shapely.distance(g, Ug) < d
    shapely.prepare(Ug)
    B = lit(P.get("B", [])); SW = lit(P.get("W", [])); swT = STRtree(SW) if len(SW) else None; svc, tram, gauge, lrt, aisle = [], [], [], [], []
    lotR = [] if core else [g for g in list(rp(paved)) + P.get("L", []) if near(g)]; LR = shapely.union_all(shapely.make_valid(lit(lotR)), grid_size=.1) if lotR else None
    for i in oi:
        c, sty, cl, sb, w, nm, sf, ow = O[i]; g = L[i]
        if sty == "rail": {"tram": tram, "standard_gauge": gauge, "light_rail": lrt}.get(cl, []).append(i); continue
        if cl in ("service", "unknown") and sb == "parking_aisle": aisle.append(i); continue
        if cl == "service": svc.append(i); continue
        m = g.interpolate(.5, normalized=True)
        if cl in ("footway", "path", "steps", "pedestrian", "track", "bridleway"):
            if sb == "sidewalk":
                if swT is None or sum(len(swT.query(g.interpolate(q, normalized=True), predicate="dwithin", distance=4)) > 0 for q in (.15, .5, .85)) < (2 if core else 1): add(ribbon(c, .95, .3), "WALK")
                continue
            un = sf in ("unpaved", "dirt", "gravel") or (cl in ("path", "track", "bridleway") and sf != "paved")
            if nm and nm.startswith(("Waterfront Recreational Trail", "Martin Goodman")): add(ribbon(c, 1.75, .4), "BIKE", st.ref(c, [1.75, cumlen(c)[-1], 0])); continue          # the two-way asphalt trail with its yellow centre line
            if cl == "pedestrian": add(ribbon(c, min(w / 2, 4)), "PLAZA")
            elif un: add(ribbon(c, 1.4 if cl == "track" else .8, .2), "PATHG")
            elif sf == "paving_stones": add(ribbon(c, 1.1, .3), "PLAZA")
            elif inpark(m) or cl == "path": add(ribbon(c, 1.3, .4), "PATH", st.ref(c, [1.3, cumlen(c)[-1]]))
            elif core or not lotR or shapely.intersection(g, LR).length < g.length * .4: add(ribbon(c, .9, .3), "WALK" if core else "SIDEWALK")
    for g, (k, v) in plaza: add(g, k, var=v)
    if core or surveyed: houses(st, P, S, B, Ug, core, svc, L, SW, bb)
    for i in svc:
        c, _, cl, sb, w, *_ = O[i]; hw = 2.2 if sb == "alley" else 1.7 if sb == "driveway" else 2.7
        add(ribbon(c, hw, .3), "LANE" if sb == "alley" else "SERVICE" if core else "LOT", st.ref(c, [hw, cumlen(c)[-1]]) if sb == "alley" else -1, var=0 if core or sb == "alley" else 1)
    lots = [g for g in P.get("L", []) if near(g)] + [g for s, c, t, g in P.get("I", []) if c == "parking" and g.geom_type != "LineString" and t.get("parking", "surface") in ("surface", "street_side", "lane") and near(g)]; add(lots, "LOT", var=np.array([int(g.area * 13) % 5 == 0 for g in lots], int) * 2 if lots and core else 0 if core else 1)
    LT = shapely.union_all(shapely.intersection(shapely.make_valid(lit(lots)), bp), grid_size=.05) if lots else Polygon(); shapely.prepare(LT)
    a = [(i, st.ref(O[i][0], [3.0, cumlen(O[i][0])[-1], 5.3, int(abs(O[i][0][0][0])) % 97])) for i in aisle if L[i].length > 7]; rf = [r for _, r in a]
    if a:
        G1, G2 = lit([ribbon(O[i][0], 8.4) for i, _ in a]), lit([ribbon(O[i][0], 3.0) for i, _ in a]); add(shapely.intersection(G1, LT), "STALL", rf); add(G2, "STALL", rf); cl = [ribbon(O[i][0], 2.9) for i in svc if O[i][3] != "alley"]; add(shapely.intersection(lit(cl), LT) if cl else [], "LOT", var=0 if core else 1)
    add(eg[lane], "LANE")
    for i in svc:
        if O[i][3] == "alley" and lane.any(): add(shapely.intersection(ribbon(O[i][0], 3.6), eg[lane]), "LANE", st.key.get(("al", i), st.ref(O[i][0], [2.4, cumlen(O[i][0])[-1]], key=("al", i))))
    if gauge: add(shapely.buffer(shapely.buffer(shapely.union_all([L[i].buffer(2.5, cap_style="flat") for i in gauge]), 1.6), -1.6), "BALLAST")
    if gauge:                                           # railway over a road underpass: the deck above carries the ballast, down here it is concrete walk
        h = [g for g in carved() if near(g)]; bl = shapely.union_all([L[i].buffer(4, cap_style="flat") for i in gauge])
        if h: add(shapely.intersection(shapely.make_valid(lit(h)), bl), "SIDEWALK")
    if len(water): add(water, "BED", var=np.array([c == "swimming_pool" for s, c, t, g in P["A"] if c != "wastewater"], int))
    upT, dnT = TRK.split_beds(L, tram, Ug, bp) if core else (Polygon(), Polygon()); bed = lambda i: L[i].buffer(1.9, cap_style="flat")
    if tram or lrt: add([shapely.intersection(bed(i), upT) if core and i in tram else bed(i) for i in tram + lrt], "TRACKROW", [st.ref(O[i][0], [1.3, cumlen(O[i][0])[-1]], key=("tr", i)) for i in tram + lrt])
    if core and tram: add(dnT, "TRACK", var=1)
    add([g for s, c, t, g in P.get("I", []) if c == "platform" and g.geom_type != "LineString" and not str(t.get("level", "0")).startswith("-") and t.get("location") != "underground"], "PLATFORM")
    for i in oi:
        if O[i][2] == "cycleway": g = ribbon(O[i][0], 1.7 if not O[i][7] else 1.2, .3); add(g, "BIKE", st.ref(O[i][0], [1.7 if not O[i][7] else 1.2, cumlen(O[i][0])[-1], O[i][7]], key=("bk", i)))
    if len(SW): add(SW[near(SW)], "SIDEWALK")
    # curbs and curb cuts
    band = lambda d: shapely.difference(shapely.buffer(Ucurb, d, quad_segs=3), Uall)
    if not Ucurb.is_empty:
        cut = [] if not core else [ribbon(O[i][0], {"alley": 2.6, "driveway": 2.0}.get(O[i][3], 3.4), 1.2) for i in svc if road_near(L[i], 2.5)] + list(eg[lane]) + st.key.get("drv", [])
        b1 = band(1.05); add(shapely.intersection(shapely.union_all(lit(cut)), b1) if cut else [], "APRON"); X = [(c, v) for c, v in P.get("X", []) if near(LineString(c))]
        if X:                                           # curb ramp of plain concrete with a 0.6 m deep cast-iron tactile plate just behind the curb
            q = lit([ribbon(c, 1.35, 2.5) for c, _ in X]); add(shapely.intersection(shapely.union_all(q), band(1.45)), "APRON"); bp_ = shapely.difference(band(.8), shapely.buffer(Ucurb, .2, quad_segs=3))
            pl_ = shapely.intersection(lit([ribbon(c, .75, 2.5) for c, _ in X]), bp_); k = shapely.area(pl_) > .25; add(pl_[k], "APRON", [st.ref(c, [.75, cumlen(c)[-1]]) for (c, _), j in zip(X, k) if j], var=1)
    add(polys(Ug), "JUNCTION"); add(eg[hwy & ~bridge], "JUNCTION", var=1); add([ribbon(s["line"], s["wide"], .4) if s["clip"] is None else shapely.intersection(ribbon(s["line"], s["wide"], 1.5), s["clip"]) for s in S], "ROAD", [refS[id(s)] for s in S], var=[int(s["ty"] == 4) for s in S])
    if tram: add([shapely.intersection(L[i].buffer(1.68, cap_style="flat"), Ug) for i in tram], "TRACK", [st.ref(O[i][0], [1.3, cumlen(O[i][0])[-1]], key=("tr", i)) for i in tram])
    if tram: add(specialwork([L[i] for i in tram], Ug), "TRACK", var=1)
    if (tx, tz) == (-2, -2): upT = shapely.union(shapely.difference(upT, shapely.box(*TRK.CRES)), TRK.crescent(st, Ug, P.get("X", [])))
    if core and tram: TRK.finish(st, upT, Ug, (tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE), [L[i] for i in tram])
    for i in oi:
        if O[i][2] == "cycleway" and shapely.intersects(Ug, L[i]): add(shapely.intersection(ribbon(O[i][0], 1.0 if O[i][7] else 1.5), Ug), "BIKE", st.key[("bk", i)], var=1)
    X = [(c, v) for c, v in P.get("X", []) if v and near(LineString(c))]; XT = STRtree([LineString(c) for c, _ in X]) if X else None
    for s in S:                                         # signalled approaches without a mapped crossing get Toronto's ladder crosswalk
        for e in (0, 1):
            if s["ty"] < 1 or s["ty"] > 3 or not (s["p"][10 + e] == 2 or (s["p"][11 - e] == 2 and not s["two"] and e == 0 and s["p"][1] < 60)): continue
            q = s["line"] if e else s["line"][::-1]; d = q[-1] - q[-2]; d /= np.hypot(*d) + 1e-9; n = np.array([-d[1], d[0]]); a = q[-1] - d * 3; b = q[-1] + d * 16
            if XT is not None and len(XT.query(LineString([a, b]), predicate="intersects")): continue
            m = q[-1] + d * 2.4; h = s["p"][0] + 1.2; X.append((np.array([m - n * h, m + n * h]), 2))
    if X: add([shapely.intersection(ribbon(c, 1.6 if v == 2 else 1.45, 1.5), Ug) for c, v in X], "CROSSWALK", [st.ref(c, [1.6 if v == 2 else 1.45, cumlen(c)[-1], v, i % 89]) for i, (c, v) in enumerate(X)], var=[v for _, v in X])
    rib = [(ribbon(s["line"], s["p"][0] + 10, 13), refS[id(s)]) for s in S if s["ty"] < 4]
    rails = [(shapely.get_coordinates(shapely.simplify(L[i], .012)), 0) for i in tram]                # street tram rails only: structures draws railway and LRT track
    return partition(st, rib, bb, x0, z0, rails, stats)

def specialwork(L, Ug):
    """where tracks cross or branch the City pours one slab: the pieces of track bed around every crossing, with the asphalt wedges between the rails' beds closed"""
    rb = lit_([l.buffer(1.68, cap_style="flat") for l in L]); T = STRtree(rb); a, b = T.query(rb, predicate="intersects"); hit = []
    def head(l, p): t = l.project(p); u = np.array(l.interpolate(min(t + .7, l.length)).coords[0]) - np.array(l.interpolate(max(t - .7, 0)).coords[0]); return u / (np.hypot(*u) + 1e-9)
    for i, j in zip(a.tolist(), b.tolist()):
        if i >= j: continue
        for g in shapely.get_parts(shapely.intersection(rb[i], rb[j])):
            if g.geom_type != "Polygon" or g.area < 1.2: continue
            c = g.centroid; u, v = head(L[i], c), head(L[j], c)
            if abs(u[0] * v[1] - u[1] * v[0]) > .16: hit.append(g)
    if not hit: return lit_([])
    z = shapely.union_all(shapely.buffer(lit_(hit), 3.2, quad_segs=2)); bed = shapely.buffer(shapely.buffer(shapely.intersection(shapely.union_all(rb), shapely.buffer(z, 4)), 1.3, quad_segs=2, join_style="mitre", mitre_limit=2), -1.3, quad_segs=2, join_style="mitre", mitre_limit=2)
    return polys(shapely.intersection(shapely.intersection(bed, z), Ug))
def lit_(g): return np.array(g, object)

def treepits(F, key, P, x0, z0):
    """street trees standing in pavement get a pit: x, z (1/32 m), quarter-turn angle (1/64), kind 0 soil 1 cast-iron grate"""
    from build_buildings_enc import unpack
    f = DATA / "vegetation" / f"{x0 // TILE}_{z0 // TILE}.bin"
    if not f.exists(): return {}
    m, a = unpack(f)
    if m["n"] == 0 or m["s"] == 1: return {}
    c = np.repeat(np.arange(1024), a["cnt"]); q = np.c_[c % 32 * 32 + (a["x"][:len(c)] + .5) / m["s"], (c >> 5) * 32 + (a["z"][:len(c)] + .5) / m["s"]]; q = q[(a["h"][:len(c)] > 4) & (q > 1).all(1) & (q < TILE - 1).all(1)]
    if not len(q): return {}
    S = [s for s in P.get("S", []) if s["ty"] < 4]; SL = lit_([LineString(s["line"]) for s in S]); 
    if not len(S): return {}
    si, d = STRtree(SL).query_nearest(shapely.points(q + [x0, z0]), max_distance=24, return_distance=True, all_matches=False); q = q[si[0]]; cls = (key >> 40).astype(int); out = []; T = STRtree(F)
    ok = np.isin(cls, [C[k] for k in ("SIDEWALK", "PAVE", "MEDIAN", "PLAZA", "TRACKROW")]); th = np.empty(len(q)); kd = np.zeros(len(q), int)
    for i, (p, j) in enumerate(zip(q, si[1])):
        l = SL[j]; t = l.project(Point(p + [x0, z0])); u = np.array(l.interpolate(min(t + 1, l.length)).coords[0]) - np.array(l.interpolate(max(t - 1, 0)).coords[0]); th[i] = math.atan2(u[1], u[0]) % (math.pi / 2); kd[i] = int(S[j]["ty"] >= 2 and int(S[j]["p"][14]) % 5 < 2)
    e = np.stack([q + np.c_[np.cos(th + r), np.sin(th + r)] * .92 for r in np.arange(4) * math.pi / 2 + math.pi / 4] + [q], 1); a_, b_ = T.query(shapely.points(e.reshape(-1, 2)), predicate="intersects"); good = np.zeros(len(e) * 5, bool); good[a_[ok[b_]]] = True; good = good.reshape(-1, 5).all(1)
    q, th, kd = q[good], th[good], kd[good]; o = np.lexsort((q[:, 0], q[:, 1] // 32)); q, th, kd = q[o], th[o], kd[o]; r = np.round(q * 32).astype(np.uint16)
    return dict(px=r[:, 0], pz=r[:, 1], pa=np.clip(np.round(th / (math.pi / 2) * 64), 0, 63).astype(np.uint8) | (kd << 7).astype(np.uint8))

_carved = None
def carved():
    """outlines of the underpass cuts (made by the structures pipeline)"""
    global _carved
    if _carved is None:
        f = RAW / "structures_carve.pkl"; _carved = [Polygon(np.asarray(p)[:, :2]) for p in pickle.load(open(f, "rb"))["polys"] if len(p) > 2] if f.exists() else []
    return _carved

def houses(st, P, S, B, Ug, core, svc, L, SW, bb):
    """front walks for every house on a street, and front-yard driveways where there is no rear lane"""
    st.key["drv"] = []; sec = [s for s in S if s["ty"] < 3]
    if not len(B) or not sec: return
    a = shapely.area(B); k = (a > 42) & (a < 420); H = B[k]; a = a[k]
    if not len(H): return
    ls = np.array([LineString(s["line"]) for s in sec], object); T = STRtree(ls); cen = shapely.centroid(H); q, d = T.query_nearest(cen, max_distance=48, return_distance=True, all_matches=False); BT = STRtree(B); al = [L[i] for i in svc if L[i].length > 20]; AT = STRtree(al) if al else None; HT = STRtree(cen); W, WR, D, DV = [], [], [], []; ST = STRtree(SW) if len(SW) else None; st.dq = []
    for h, si in zip(*q):
        l = ls[si]; s = sec[si]; p = cen[h]; t = l.project(p); hw = s["p"][0]
        if t < 1 or t > l.length - 1: continue
        o = np.array(l.interpolate(t).coords[0]); u = np.array(l.interpolate(min(t + 1, l.length)).coords[0]) - np.array(l.interpolate(max(t - 1, 0)).coords[0]); u /= np.hypot(*u) + 1e-9; pc = np.array(p.coords[0]) - o; v = np.array([-u[1], u[0]]); v = v if pc @ v > 0 else -v
        c = shapely.get_coordinates(H[h]) - o; A, Bv = c @ u, c @ v; a0, a1, b0 = A.min(), A.max(), Bv.min(); wd = a1 - a0
        if b0 < hw + 2.2 or b0 > 34 or wd > 26: continue
        hsh = (int(abs(o[0]) * 3) * 7 + int(abs(o[1]) * 5) * 13) % 100; side = 1 if int(s["p"][14]) % 2 else -1; quad = lambda x0, x1, y0, y1: Polygon([o + u * x0 + v * y0, o + u * x1 + v * y0, o + u * x1 + v * y1, o + u * x0 + v * y1])
        lane = AT is not None and len(AT.query(p, predicate="dwithin", distance=30)) > 0; drv = False
        if not lane or hsh < 12:
            if wd > 10.8: w, x = 5.2, side * (wd / 2 - 3.0); y1 = b0 + .4
            elif wd > 7.4: w, x = 2.9, side * (wd / 2 - 1.8); y1 = b0 + .4
            else: w, x = 2.5, side * (wd / 2 + 1.35); y1 = b0 + 9
            m = (a0 + a1) / 2; g = quad(m + x - w / 2, m + x + w / 2, hw - .3, y1); o2 = BT.query(g, predicate="intersects"); ov = sum(shapely.area(shapely.intersection(B[j], g)) for j in o2)
            if ov < 2.5 and not core:                    # outside the core a drive is a light strip record (start, end, kind), not partition geometry
                ax = LineString([o + u * (m + x), o + u * (m + x) + v * y1]); r = shapely.intersection(shapely.difference(ax, Ug), bb)
                if ST is not None: j = ST.query(ax, predicate="intersects"); r = shapely.difference(r, shapely.union_all(SW[j])) if len(j) else r
                for e in shapely.get_parts(r):
                    if e.geom_type != "LineString" or e.length < .5: continue
                    c = shapely.get_coordinates(e); c = c if (c[1] - c[0]) @ v > 0 else c[::-1]; st.dq.append((c[0], c[1], (0 if hsh % 20 < 13 else 1 if hsh % 20 < 16 else 2) | {2.5: 0, 2.9: 1, 5.2: 2}[w] << 2 | (shapely.distance(shapely.points(c[0]), Ug) < .06) << 4))
                drv = True
            elif ov < 2.5: D.append(g); DV.append(0 if hsh % 20 < 13 else 1 if hsh % 20 < 16 else 2); st.key["drv"].append(quad(m + x - w / 2 - .25, m + x + w / 2 + .25, hw - .3, hw + 1.6)); drv = True
        if not drv or hsh < 40: m = (a0 + a1) / 2 - side * wd * .18; W.append(quad(m - .55, m + .55, hw + .2, b0 + .4))
    if core: st.add(W, "WALK", var=1)
    if core: st.add(D, "DRIVEWAY", var=DV)

def partition(st, rib, bb, x0, z0, rails, stats):
    G = shapely.intersection(np.array(st.g, object), bb); k = shapely.area(G) > .02; G = G[k]; cl, rf, va = np.array(st.c)[k], np.array(st.r)[k], np.array(st.v)[k]; RG = shapely.intersection(np.array([g for g, _ in rib], object), bb) if rib else np.zeros(0, object); rr = np.array([r for _, r in rib], int)
    ln = shapely.boundary(np.concatenate([G, RG, [bb]])); ln = shapely.transform(ln, lambda c: c - [x0, z0]); net = shapely.union_all(ln, grid_size=1 / QT); F = np.array(shapely.get_parts(shapely.polygonize(shapely.get_parts(net))), object); F = F[shapely.area(F) > 0]
    rep = shapely.point_on_surface(F); PT = STRtree(shapely.transform(rep, lambda c: c + [x0, z0])); a, b = PT.query(G, predicate="contains"); top = np.full(len(F), -1); np.maximum.at(top, b, a)
    fc, fr, fv = cl[top], rf[top].copy(), va[top]; fr[top < 0] = -1; sw = np.isin(fc, [C["SIDEWALK"], C["CURB"], C["PAVE"], C["MEDIAN"]]) & (fr < 0)
    if len(RG): a, b = PT.query(RG, predicate="contains"); tr = np.full(len(F), -1); np.maximum.at(tr, b, a); m = sw & (tr >= 0); fr[m] = rr[tr[m]]
    # directed edges with the face on the left
    F = shapely.orient_polygons(F); rings, fi = shapely.get_rings(F, return_index=True); co, ri = shapely.get_coordinates(rings, return_index=True); I = np.round(co * QT).astype(np.int64); same = ri[1:] == ri[:-1]; A, Bb = I[:-1][same], I[1:][same]; fe = fi[ri[:-1][same]]; ka, kb = A[:, 0] * 100000 + A[:, 1], Bb[:, 0] * 100000 + Bb[:, 1]; k = ka != kb; ka, kb, fe = ka[k], kb[k], fe[k]
    fwd = ka < kb; lo, hi = np.where(fwd, ka, kb), np.where(fwd, kb, ka); o = np.lexsort((~fwd, hi, lo)); lo, hi, fe, fwd = lo[o], hi[o], fe[o], fwd[o]; new = np.r_[True, (lo[1:] != lo[:-1]) | (hi[1:] != hi[:-1])]; e = np.cumsum(new) - 1; n = e[-1] + 1; eL, eR = np.full(n, -1), np.full(n, -1); eL[e[fwd]] = fe[fwd]; eR[e[~fwd]] = fe[~fwd]; elo, ehi = lo[new], hi[new]
    p = lambda k: np.c_[k // 100000, k % 100000]; elen = np.hypot(*(p(elo) - p(ehi)).T) / QT; ar, pe = shapely.area(F), shapely.length(F); key = fc.astype(np.int64) << 40 | (fr.astype(np.int64) + 1) << 8 | fv
    out = {}
    for lod in (0, 1):
        K = key.copy()
        if lod: m1 = L1MAP[fc]; m1 = m1 if QT > 8 else np.where(np.isin(fc, [C["DRIVEWAY"], C["APRON"], C["WALK"]]), C["LAWN"], m1); K = m1.astype(np.int64) << 40 | np.where(m1 == C["GRASS"], fv, 0)
        for it in range(4 if lod else 3):
            # dissolve, then absorb slivers into the neighbour with the longest shared border
            comp = components(len(F), eL, eR, K); ca = np.bincount(comp, ar); m = (eL >= 0) & (eR >= 0); m &= comp[np.maximum(eL, 0)] != comp[np.maximum(eR, 0)]; cp = np.bincount(comp[eL[m]], elen[m], len(ca)) + np.bincount(comp[eR[m]], elen[m], len(ca)) + 1e-6; hw = 2 * ca / cp
            sl = (ca < ((12 if QT > 8 else 90) if lod else .12 if QT > 8 else 3)) | (hw < ((.9 if QT > 8 else 2.2) if lod else .045 if QT > 8 else .22)); 
            if not lod: ck = np.zeros(len(ca), int); ck[comp] = fc; sl &= ~((ck == C["CURB"]) & (ca > .1))
            if not sl.any(): break
            a, b = np.r_[comp[eL[m]], comp[eR[m]]], np.r_[comp[eR[m]], comp[eL[m]]]; w = np.r_[elen[m], elen[m]]; j = sl[a] & ~sl[b]; a, b, w = a[j], b[j], w[j]
            if not len(a): break
            pk, inv = np.unique(a.astype(np.int64) * len(ca) + b, return_inverse=True); ws = np.bincount(inv, w); a, b = pk // len(ca), pk % len(ca); o = np.lexsort((-ws, a)); a, b = a[o], b[o]; f = np.r_[True, a[1:] != a[:-1]]; to = np.arange(len(ca)); to[a[f]] = b[f]; crep = np.zeros(len(ca), np.int64); crep[comp] = K; K = crep[to[comp]]
        out[lod] = arcs(K, eL, eR, elo, ehi, lod)
    return out, st.refs, rails, x0, z0, (F, key), getattr(st, "dq", [])

L1 = {"ROAD": "ROAD", "JUNCTION": "ROAD", "TRACK": "TRACK", "CROSSWALK": "ROAD", "BIKE": "ROAD", "CURB": "PAVE", "APRON": "PAVE", "SIDEWALK": "PAVE", "MEDIAN": "PAVE", "PLATFORM": "PAVE", "WALK": "PAVE", "LANE": "LOT", "SERVICE": "LOT", "STALL": "LOT", "DRIVEWAY": "LOT", "PATH": "LOT", "PATHG": "GRAVEL"}
TOL, QT = .035, 32
L1MAP = np.array([C[L1.get(R[i], R[i])] for i in range(len(C))])
def components(n, eL, eR, K):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    m = (eL >= 0) & (eR >= 0); a, b = eL[m], eR[m]; m = K[a] == K[b]; return connected_components(coo_matrix((np.ones(m.sum(), np.int8), (a[m], b[m])), (n, n)), directed=False)[1]
def arcs(K, eL, eR, elo, ehi, lod):
    kl, kr = np.where(eL >= 0, K[np.maximum(eL, 0)], -1), np.where(eR >= 0, K[np.maximum(eR, 0)], -1); m = kl != kr; kl, kr, a, b = kl[m], kr[m], elo[m], ehi[m]; P = np.unique(np.r_[a, b]); ia, ib = np.searchsorted(P, a), np.searchsorted(P, b); deg = np.bincount(np.r_[ia, ib], minlength=len(P)); adj = [[] for _ in range(len(P))]
    for i, (x, y) in enumerate(zip(ia.tolist(), ib.tolist())): adj[x].append(i); adj[y].append(i)
    ial, ibl, used, out = ia.tolist(), ib.tolist(), np.zeros(len(ia), bool), []; X, Z = (P // 100000).tolist(), (P % 100000).tolist(); lim = TILE * QT; tol = ((.55 if QT > 8 else 1.6) if lod else TOL) * QT
    def border(v): return X[v] in (0, lim) or Z[v] in (0, lim)
    node = [(d != 2) for d in deg.tolist()]
    if lod:
        for v in range(len(P)):
            if not node[v] and border(v):
                w = [ial[e] if ibl[e] == v else ibl[e] for e in adj[v]]
                if not all(border(q) for q in w): node[v] = True
    for i0 in list(np.flatnonzero(np.array(node)[ia] | np.array(node)[ib])) + list(range(len(ia))):
        if used[i0]: continue
        used[i0] = True; s, t = (ial[i0], ibl[i0]) if node[ial[i0]] or not node[ibl[i0]] else (ibl[i0], ial[i0]); lab = (kl[i0], kr[i0]) if s == ial[i0] else (kr[i0], kl[i0]); ch = [s, t]
        while not node[t] and t != s:
            e = adj[t][0] if not used[adj[t][0]] else adj[t][1]
            if used[e]: break
            used[e] = True; t = ibl[e] if ial[e] == t else ial[e]; ch.append(t)
        c = np.array([[X[v], Z[v]] for v in ch], float)
        if len(c) > 2:
            if ch[0] == ch[-1]:
                h = len(c) // 2; c = np.vstack([shapely.get_coordinates(shapely.simplify(LineString(c[:h + 1]), tol))[:-1], shapely.get_coordinates(shapely.simplify(LineString(c[h:]), tol))])
                if len(c) < 4: continue
            else: c = shapely.get_coordinates(shapely.simplify(LineString(c), tol))
        out.append((lab, c.astype(np.int64)))
    return out

def pl(v): b = v.astype(np.int16).view(np.uint8).reshape(-1, 2); return np.r_[b[:, 0], b[:, 1]]      # low bytes, then high bytes
def thin(c): return c[np.r_[True, (np.diff(c, axis=0) != 0).any(1)]]

def trails(A):
    """order (and flip) arcs into continuous walks so most start where the previous one ended"""
    ends = defaultdict(list); E = []
    for i, (l, c) in enumerate(A): a, b = (int(c[0][0]) << 20 | int(c[0][1])), (int(c[-1][0]) << 20 | int(c[-1][1])); E.append((a, b)); ends[a].append(i); ends[b].append(i)
    used = [False] * len(A); out = []; order = sorted(range(len(A)), key=lambda i: (len(ends[E[i][0]]) % 2 == 0 and len(ends[E[i][1]]) % 2 == 0, E[i][1] % (1 << 20) // 1024, E[i][0]))
    for i in order:
        if used[i]: continue
        cur = E[i][0] if len(ends[E[i][0]]) % 2 or len(ends[E[i][1]]) % 2 == 0 else E[i][1]; j = i; last = None
        while j is not None:
            used[j] = True; l, c = A[j]
            if E[j][0] != cur: l, c = (l[1], l[0]), c[::-1]; cur = E[j][0]
            else: cur = E[j][1]
            out.append((l, c)); nx = [k for k in ends[cur] if not used[k]]; j = max(nx, key=lambda k: len(set(A[k][0]) & set(l))) if nx else None
    return out

def res_faces(r): return r[5]

def encode(res, trees=None):
    """-> bytes for lod0 and lod1.
    meta {q:32}; labels: lc class, lv variant, lr ref index (i16, -1 none); arcs: an point count, al/ar left/right label (65535 = outside), xl xh zl zh = low/high bytes of zigzag deltas (first point relative to the previous arc's end);
    refs: rn point count, rx rz (int16 delta coded, 1/16 m, relative to the tile corner), rs start arc length (1/16 m, i32), rp 16 params each * 32 (i16); rails: tn, tk kind (0 tram 1 railway 2 lrt), tx tz (like refs, 1/32 m); tree pits: px pz (1/32 m), pa angle 0..63 of a quarter turn | 128 = iron grate."""
    out, refs, rails, x0, z0, _, dq = res; blobs = []
    for lod in (0, 1):
        A = out[lod]; keys = np.unique([k for lab, _ in A for k in lab if k >= 0]); kid = {int(k): i for i, k in enumerate(keys)}; kid[-1] = 65535; lr = ((keys >> 8) & 0xffffffff) - 1; used = np.unique(lr[lr >= 0]) if not lod else np.zeros(0, int); lr = np.where(lr >= 0, np.searchsorted(used, np.maximum(lr, 0)), -1) if not lod else np.full(len(keys), -1)
        q_ = QT if not lod else max(1, QT // (4 if QT > 4 else 2)); A = [(l, c) if not lod else (l, thin(np.floor(c / (QT // q_) + .5).astype(np.int64))) for l, c in A]; A = [(l, c) for l, c in A if len(c) > 1 and not (len(c) < 4 and (c[0] == c[-1]).all())]; A = trails(A); pts = np.vstack([c for _, c in A]); d = np.diff(np.vstack([[0, 0], pts]), axis=0).astype(np.int64)
        # deltas turned into the tile's dominant street direction by an integer (lossless) three-shear rotation: most components become tiny
        L_ = np.hypot(d[:, 0], d[:, 1]); th = np.angle((np.exp(4j * np.arctan2(d[:, 1], d[:, 0])) * np.minimum(L_, 60 * q_)).sum()) / 4; sa, sb = round(np.tan(th / 2), 5), round(-np.sin(th), 5); rd = lambda v: np.floor(v + .5).astype(np.int64)
        d[:, 0] += rd(d[:, 1] * sa); d[:, 1] += rd(d[:, 0] * sb); d[:, 0] += rd(d[:, 1] * sa)
        d = np.where(d < 0, -2 * d - 1, 2 * d); hb = d >> 8; hb = hb.astype(np.uint16 if hb.max(initial=0) > 255 else np.uint8)      # jumps over 16 bits (1/32 m tiles) widen the high plane
        arr = dict(lc=(keys >> 40).astype(np.uint8), lv=(keys & 255).astype(np.uint8), lr=lr.astype(np.int16), an=np.array([len(c) for _, c in A], np.uint16), al=np.array([kid[int(l[0])] for l, _ in A], np.uint16), ar=np.array([kid[int(l[1])] for l, _ in A], np.uint16), xl=(d[:, 0] & 255).astype(np.uint8), xh=hb[:, 0], zl=(d[:, 1] & 255).astype(np.uint8), zh=hb[:, 1])
        if not lod:
            rn, rp, rs, rc = [], [], [], []
            for i in used:
                c, p, _ = refs[i]; L = cumlen(c); lo, hi = 0.0, L[-1]; ins = (c[:, 0] > x0 - 90) & (c[:, 0] < x0 + TILE + 90) & (c[:, 1] > z0 - 90) & (c[:, 1] < z0 + TILE + 90)
                if not ins.all():
                    g = shapely.intersection(LineString(c), box(x0 - 80, z0 - 80, x0 + TILE + 80, z0 + TILE + 80)); q = shapely.get_coordinates(g)
                    if len(q): s = [LineString(c).project(Point(v)) for v in q]; lo, hi = max(0, min(s)), max(s); c = sub(c, lo, hi) if hi - lo > .1 else c
                c = simp(c, .02 if QT > 8 else .08) if len(c) > 2 else c; rn.append(len(c)); rs.append(round(lo * 16)); rp.append(np.clip(np.round(np.array(p, float) * 32), -32768, 32767)); rc.append(np.round((c - [x0, z0]) * 16).astype(np.int64))
            tn, tk, tc = [], [], []
            for c, k in rails:
                g = shapely.intersection(LineString(c), box(x0, z0, x0 + TILE, z0 + TILE))
                for h in shapely.get_parts(shapely.line_merge(g) if g.geom_type == "MultiLineString" else g):
                    if h.geom_type == "LineString" and h.length > .2: q = np.round((shapely.get_coordinates(h) - [x0, z0]) * 32).astype(np.int64); tn.append(len(q)); tk.append(k); tc.append(q)
            dl = lambda P: (((np.diff(np.vstack([[[0, 0]]] + P) if P else np.zeros((1, 2), int), axis=0) + 32768) & 65535) - 32768).astype(np.int16); a, b = dl(rc), dl(tc); arr.update(rn=np.array(rn, np.uint8 if max(rn, default=0) < 256 else np.uint16), rx=pl(a[:, 0]), rz=pl(a[:, 1]), rs=np.array(rs, np.int32), rp=np.array(rp, np.int16).reshape(-1, 16).T.ravel(), tn=np.array(tn, np.uint16), tk=np.array(tk, np.uint8), tx=b[:, 0], tz=b[:, 1])
        if not lod and dq:
            q0, q1 = np.array([d[0] for d in dq]), np.array([d[1] for d in dq]); a = np.clip(np.round((q0 - [x0, z0]) * 8), 0, 8191).astype(np.int64); left = np.ones(len(a), bool); o = [0]; left[0] = False
            for _ in range(len(a) - 1): r = np.abs(a - a[o[-1]]).max(1) + 1e9 * ~left; o.append(int(r.argmin())); left[o[-1]] = False      # nearest-neighbour walk keeps the deltas in one byte
            o = np.array(o); a = np.diff(np.vstack([[0, 0], a[o]]), axis=0); a = np.where(a < 0, -2 * a - 1, 2 * a); e = np.clip(np.round((q1 - q0)[o] * 4), -127, 127).astype(np.int8); arr.update(dx=(a[:, 0] & 255).astype(np.uint8), dxh=(a[:, 0] >> 8).astype(np.uint8), dz=(a[:, 1] & 255).astype(np.uint8), dzh=(a[:, 1] >> 8).astype(np.uint8), dex=e[:, 0], dez=e[:, 1], dk=np.array([d[2] for d in dq], np.uint8)[o])
        if not lod and trees: arr.update(trees)
        blobs.append(pack_arrays({"q": q_, "sa": sa, "sb": sb, "arcs": len(A)}, {k: np.ascontiguousarray(v) for k, v in arr.items()}))
    return blobs

def classgrid(res, st=4):
    """class raster (st metres) of a finished tile for the horizon splat"""
    F, key = res[5]; c = (key >> 40).astype(np.uint8); n = TILE // st; return features.rasterize(((g, int(v) + 1) for g, v in zip(F, c)), (n, n), transform=Affine(st, 0, 0, 0, st, 0), all_touched=False)

def run(t):
    tx, tz = t; t0 = time.time()
    try: r = tile(tx, tz)
    except Exception as e:
        import traceback; traceback.print_exc(); print("FAIL", t, e, flush=True); return t, 0, 0, 0
    if r is None:
        for q in (OUT, OUT / "l1"): (q / f"{tx}_{tz}.bin").unlink(missing_ok=True)
        return t, 0, 0, round(time.time() - t0, 1)
    PK_ = TMP / f"t{tx}_{tz}.pkl"; a, b = encode(r, treepits(*res_faces(r), pickle.load(open(PK_, "rb")) if PK_.exists() else {}, tx * TILE, tz * TILE)); p, p1 = OUT / f"{tx}_{tz}.bin", OUT / "l1" / f"{tx}_{tz}.bin"; write_gz(p, a); write_gz(p1, b); np.savez_compressed(TMP / f"c{tx}_{tz}.npz", c=classgrid(r)); return t, p.stat().st_size, p1.stat().st_size, round(time.time() - t0, 1)

def main(cmd, args):
    if cmd == "far": import build_ground_far as f; return f.main()
    a = args[0] if args else "core"
    T = [(x, z) for x in range(CORE[0], CORE[1] + 1) for z in range(CORE[2], CORE[3] + 1)] if a == "core" else [(x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1)] if a in ("all", "rest") else [tuple(map(int, s.split(","))) for s in args]
    if a == "rest": T = [t for t in T if not (OUT / f"{t[0]}_{t[1]}.bin").exists()]
    T.sort(key=lambda t: abs(t[0]) + abs(t[1] + 1)); from concurrent.futures import ProcessPoolExecutor; s0 = s1 = 0; t0 = time.time(); miss = []
    if len(T) == 1: print(run(T[0])); return
    with ProcessPoolExecutor(2, max_tasks_per_child=60) as ex:
        for i, (t, a, b, s) in enumerate(ex.map(run, T)):
            s0 += a; s1 += b
            if a == 0: miss.append(t)
            if i % 20 == 0: json.dump(sorted(p.stem for p in OUT.glob("*_*.bin")), open(OUT / "index.json", "w"), separators=(",", ":"))
            if i < 6 or i % 20 == 0: print(i + 1, "/", len(T), t, a, b, s, "s | total MB", round(s0 / 1e6, 2), round(s1 / 1e6, 2), round(time.time() - t0), flush=True)
    have = sorted([p.stem for p in OUT.glob("*_*.bin")]); json.dump(have, open(OUT / "index.json", "w"), separators=(",", ":")); print("done", len(have), "tiles, empty", len(miss), round(s0 / 1e6, 2), round(s1 / 1e6, 2), "MB", round(time.time() - t0))
