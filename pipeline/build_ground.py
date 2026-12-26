"""Ground surfaces.   python3 build_ground.py s2 | pre | tiles core|all|tx,tz ... | far
s2    : Sentinel-2 median composite -> RAW/ground/s2.npz (albedo + NDVI)
pre   : street chains -> sections (centreline + lane parameters fitted inside the City's surveyed road polygons; buffered centrelines where no survey exists), everything bucketed per tile
tiles : per 1024 m tile a painter's stack of surface polygons -> one snap-rounded planar partition -> arcs with left/right labels (public/data/ground/<tx>_<tz>.bin and l1/ simplified)
far   : horizon splat = Sentinel-2 sharpened with the class raster
Vertical data is not stored: the runtime drapes everything on ctx.heightAt. File layout: see build_ground_tiles.encode()."""
import pickle, sys, time, math, os, warnings
from collections import defaultdict, Counter
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import LineString, Polygon, Point, box
from common import *
warnings.simplefilter("ignore")
OUT = DATA / "ground"; TMP = RAW / "ground"; Q = 32
C = dict(BED=0, ROAD=1, JUNCTION=2, LANE=3, SERVICE=4, DRIVEWAY=5, LOT=6, STALL=7, SIDEWALK=8, PAVE=9, CURB=10, MEDIAN=11, PLAZA=12, GRASS=13, LAWN=14, PITCH=15, COURT=16, SAND=17, DIRT=18, GRAVEL=19,
         BALLAST=20, WOODS=21, PATH=22, PATHG=23, TRACK=24, CROSSWALK=25, BIKE=26, APRON=27, GARDEN=28, PLATFORM=29, WOOD=30, RAIL=31, TIES=32, RUBBER=33, ROCK=34, RUNWAY=35, TRACKROW=36, RUNTRACK=37, WALK=38, FACE=39)
STREET = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
TYPE = {"living_street": 0, "residential": 0, "unclassified": 0, "tertiary": 1, "secondary": 2, "primary": 3, "trunk": 4, "motorway": 4}
# lane layout by street name (widths come from the survey): (lanes per direction, parkR, parkL, bikeR, bikeL)
OVR = [("University Avenue", dict(ow=(3, 0, 0, 2.5, 0), tw=(2, 0, 0, 1.9, 1.9))), ("Queen's Park", dict(ow=(3, 0, 0, 2.4, 0), tw=(2, 0, 0, 1.9, 1.9))), ("Spadina Avenue", dict(ow=(2, 2.5, 0, 0, 0))),
 ("College Street", dict(tw=(1, 2.2, 2.2, 1.6, 1.6))), ("Carlton Street", dict(tw=(1, 2.1, 2.1, 1.5, 1.5))), ("Gerrard Street East", dict(tw=(1, 2.1, 2.1, 1.5, 1.5))), ("Bloor Street", dict(tw=(1, 2.2, 2.2, 1.8, 1.8))), ("Danforth Avenue", dict(tw=(1, 2.4, 2.4, 1.9, 1.9))),
 ("Richmond Street", dict(ow=(3, 0, 0, 2.3, 0))), ("Adelaide Street", dict(ow=(3, 0, 0, 2.3, 0))), ("Wellesley Street", dict(tw=(1, 0, 0, 1.7, 1.7))), ("Hoskin Avenue", dict(tw=(1, 0, 0, 1.8, 1.8))), ("Harbord Street", dict(tw=(1, 2.0, 2.0, 1.5, 1.5))),
 ("Sherbourne Street", dict(tw=(1, 0, 0, 1.8, 1.8))), ("Shuter Street", dict(tw=(1, 0, 0, 1.8, 1.8))), ("Simcoe Street", dict(ow=(1, 2.2, 0, 1.6, 0), tw=(1, 0, 0, 1.7, 1.7))), ("Peter Street", dict(tw=(1, 0, 0, 1.7, 1.7))), ("Davenport Road", dict(tw=(1, 0, 0, 1.7, 1.7))),
 ("St. George Street", dict(tw=(1, 0, 0, 1.7, 1.7))), ("Beverley Street", dict(tw=(1, 0, 0, 1.6, 1.6))), ("The Esplanade", dict(tw=(1, 0, 0, 1.7, 1.7))), ("Yonge Street", dict(tw=(2, 0, 0, 0, 0))), ("King Street", dict(tw=(2, 0, 0, 0, 0))), ("Queen Street", dict(tw=(2, 0, 0, 0, 0))),
 ("Dundas Street", dict(tw=(2, 0, 0, 0, 0))), ("Bay Street", dict(tw=(2, 0, 0, 0, 0))), ("Church Street", dict(tw=(2, 0, 0, 0, 0))), ("Bathurst Street", dict(tw=(2, 0, 0, 0, 0))), ("Queens Quay West", dict(tw=(1, 0, 0, 0, 0), ow=(1, 0, 0, 0, 0)))]
DOWNTOWN = (-4200, -4200, 3600, 1300)      # overrides apply here only


def cumlen(c): return np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
def at(c, L, s): return np.c_[np.interp(s, L, c[:, 0]), np.interp(s, L, c[:, 1])]
def sub(c, a, b):
    L = cumlen(c); a, b = max(a, 0), min(b, L[-1])
    if b - a < .05: return None
    k = (L > a + 1e-3) & (L < b - 1e-3); return np.vstack([at(c, L, [a]), c[k], at(c, L, [b])])
def simp(c, t): return shapely.get_coordinates(shapely.simplify(LineString(c), t))
def runs(mask):
    """[a,b] index ranges of ground-level vertices, extended to the first flagged neighbour so decks and ground share that vertex"""
    out, i, n = [], 0, len(mask)
    while i < n:
        if mask[i]: i += 1; continue
        j = i
        while j + 1 < n and not mask[j + 1]: j += 1
        a, b = max(i - 1, 0), min(j + 1, n - 1)
        if b > a: out.append((a, b))
        i = j + 1
    return out
def smooth(c, cut=6.0, it=2, lo=4, hi=65):
    """round the bends of an OSM polyline (Chaikin, corner cut limited to `cut` metres); endpoints fixed"""
    c = np.asarray(c, float)
    for k in range(it):
        if len(c) < 3: return c
        d = np.diff(c, axis=0); L = np.hypot(*d.T); L[L == 0] = 1e-6; u = d / L[:, None]; ang = np.degrees(np.arccos(np.clip((u[1:] * u[:-1]).sum(1), -1, 1))); out = [c[0]]
        for i in range(1, len(c) - 1):
            if lo / (k + 1) < ang[i - 1] < hi: q = min(L[i - 1] * .3, L[i] * .3, cut / (k + 1)); out += [c[i] - u[i - 1] * q, c[i] + u[i] * q]
            else: out.append(c[i])
        out.append(c[-1]); c = np.array(out)
    return c
def extend(c, e):
    a, b = c[0] - c[1], c[-1] - c[-2]; return np.vstack([c[0] + a / (np.hypot(*a) + 1e-9) * e, c, c[-1] + b / (np.hypot(*b) + 1e-9) * e])
def ribbon(c, hw, ext=0): return shapely.buffer(LineString(extend(c, ext) if ext else c), hw, cap_style="flat", join_style="mitre", mitre_limit=2)
def shift(c, off):
    """offset a polyline to the right of travel (x east, z south)"""
    if abs(off) < .02: return c
    d = np.diff(c, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; v = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]]); v /= np.hypot(*v.T)[:, None] + 1e-9
    k = 1 / np.clip((v * np.vstack([d[:1], d])).sum(1), .7, 1); return c + np.c_[-v[:, 1], v[:, 0]] * (off * k)[:, None]


def s2():
    d = np.load(RAW / "s2_stack.npz"); a = d["a"].astype(np.float32); m = np.median(a, 0) / 1e4; del a
    r, g, b, n = m; nd = (n - r) / (n + r + 1e-4); TMP.mkdir(exist_ok=True)
    np.savez_compressed(TMP / "s2.npz", rgb=np.stack([r, g, b], -1).astype(np.float16), nd=nd.astype(np.float16), x0=d["x0"], z0=d["z0"]); print(m.shape, nd.mean(), np.percentile(m, [5, 50, 95], axis=(1, 2)))


def survey():
    p = TMP / "survey.pkl"
    if not p.exists():
        import sqlite3; D = RAW / "opendata"; out = {}
        for k, f in dict(edge="topographic-mapping-edge-of-road/Edge_of_Roadway_-_4326.gpkg", walk="topographic-mapping-physical-area-of-sidewalks/Sidewalks_-_4326.gpkg", lot="topographic-mapping-physical-area-of-parking-lots/Parking_Lot_-_4326.gpkg").items():
            db = sqlite3.connect(f"file:{D / f}?mode=ro", uri=True); t = db.execute("select table_name from gpkg_contents").fetchone()[0]; c, g = [], []
            for q, s in db.execute(f'select geom,SUBTYPE_DESC from "{t}"'):
                if q is not None: g.append(q[8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(q[3] >> 1) & 7]:]); c.append(s)
            out[k] = (np.array(c, object), shapely.to_wkb(shapely.force_2d(wkb_to_local(g))))
        TMP.mkdir(exist_ok=True); pickle.dump(out, open(p, "wb"))
    S = {}
    for k, (c, g) in pickle.load(open(p, "rb")).items():
        g = shapely.simplify(shapely.from_wkb(g), .03); bad = ~shapely.is_valid(g); g[bad] = shapely.make_valid(g[bad])
        a, i = shapely.get_parts(g, return_index=True); ok = shapely.get_type_id(a) == 3; S[k] = (c[i[ok]].astype(str), a[ok])
    return S


def chains(R):
    """street segments -> pieces between connectors -> chains through plain 2-leg nodes"""
    seg, legs = [], defaultdict(list)
    for r in R:
        if r["subtype"] != "road" or r["cls"] not in STREET: continue
        c = r["xz"]; L = cumlen(c); up = r["bridge"] | r["tunnel"] | (r["level"] != 0); at_ = sorted((min(max(p, 0), 1) * L[-1], k) for k, p in r["conn"])
        meta = dict(cls=r["cls"], sub=r["sub"], name=r["name"] or "", ow=r["oneway"], w=r["width"], lanes=r["lanes"]); rid = r["id"]
        for a, b in runs(up) if up.any() else [(0, len(c) - 1)]:
            la, lb = L[a], L[b]; cc = simp(c[a:b + 1], .02); con = [(s, k) for s, k in at_ if la - .3 <= s <= lb + .3]
            if not con or con[0][0] > la + 1: con.insert(0, (la, (rid, a)))
            if con[-1][0] < lb - 1: con.append((lb, (rid, b)))
            for (s0, k0), (s1, k1) in zip(con[:-1], con[1:]):
                p = sub(cc, s0 - la, s1 - la)
                if p is None: continue
                i = len(seg); seg.append(dict(c=p, L=cumlen(p)[-1], n=(k0, k1), **meta)); legs[k0].append((i, 0)); legs[k1].append((i, 1))
    ch, done = [], np.zeros(len(seg), bool)
    def compat(a, b, ea, eb):
        A, B = seg[a], seg[b]
        if A["cls"] != B["cls"] or A["name"] != B["name"] or abs(A["w"] - B["w"]) > .3 or A["sub"] != B["sub"]: return False
        return A["ow"] * (1 if ea == 1 else -1) == B["ow"] * (1 if eb == 0 else -1)
    def step(i, end):
        l = legs[seg[i]["n"][end]]
        if len(l) != 2: return None
        o = l[0] if l[1] == (i, end) else l[1]; return o if o[0] != i and not done[o[0]] and compat(i, o[0], end, o[1]) else None
    for i in range(len(seg)):
        if done[i]: continue
        done[i] = True; chain = [(i, 0)]; tot = seg[i]["L"]
        for side in (1, 0):
            cur = (i, 0)
            while tot < 700:
                o = step(cur[0], side ^ cur[1])
                if o is None: break
                cur = (o[0], int(o[1] == side)); done[o[0]] = True; tot += seg[o[0]]["L"]
                chain.append(cur) if side == 1 else chain.insert(0, cur)
        P = [seg[k]["c"][::-1] if rv else seg[k]["c"] for k, rv in chain]; c = np.vstack([P[0]] + [p[1:] for p in P[1:]]); s, e = seg[chain[0][0]], seg[chain[-1][0]]
        q = dict(c=c, n0=s["n"][chain[0][1]], n1=e["n"][1 - chain[-1][1]], **{k: seg[i][k] for k in ("cls", "sub", "name", "ow", "w", "lanes")})
        if q["ow"] < 0: q["c"] = q["c"][::-1]; q["n0"], q["n1"] = q["n1"], q["n0"]; q["ow"] = 1
        q["c"] = smooth(simp(q["c"], .05)); q["L"] = cumlen(q["c"])[-1]; q["ty"] = TYPE[q["cls"]]; m = q["c"][len(q["c"]) // 2]
        q["core"] = bool(CORE[0] <= m[0] / TILE < CORE[1] + 1 and CORE[2] <= m[1] / TILE < CORE[3] + 1); q["dt"] = bool(DOWNTOWN[0] < m[0] < DOWNTOWN[2] and DOWNTOWN[1] < m[1] < DOWNTOWN[3]); ch.append(q)
    return ch


def lanes(q, w, two):
    """lane layout from the measured width -> nF,nB,parkR,parkL,bikeR,bikeL,centre style (0 none 1 single 2 double yellow),turn lane"""
    ty = q["ty"]; ctl = 0
    if ty == 0 or q["sub"] == "link": return (1 if two or w < 7.6 or ty == 0 else round(w / 3.7)), int(two), 0, 0, 0, 0, 0, 0
    o = next((t.get("tw" if two else "ow") for nm, t in OVR if q["name"].startswith(nm)), None) if q["dt"] else None
    if o:
        n, pr, pl, br, bl = o; k = 2 if two else 1; tr = w - pr - pl - br - bl
        if tr / (n * k) < 2.6 and pr + pl: pr = pl = 0; tr = w - br - bl
        if tr / (n * k) < 2.6: n, pr, pl, br, bl = max(1, int(w / 3 / k)), 0, 0, 0, 0
        return n, n if two else 0, pr, pl, br, bl, (1 if n == 1 else 2) if two else 0, 0
    if ty == 4: return max(1, round((w - 3.0) / 3.7)), 0, 0, 0, 0, 0, 0, 0
    n = max(1, round(w / 3.45))
    if not two: return min(n, 5), 0, 0, 0, 0, 0, 0, 0
    if n < 4: return 1, 1, 0, 0, 0, 0, 1, 0
    if n % 2: ctl = 1; n -= 1
    return n // 2, n // 2, 0, 0, 0, 0, 2, ctl


def pre():
    import pyarrow as pa, pyarrow.compute as pc
    from scipy.spatial import cKDTree
    t0 = time.time(); log = lambda *a: print(*a, "|", round(time.time() - t0, 1), flush=True); TMP.mkdir(exist_ok=True)
    SV = survey(); code, E = SV["edge"]; log("survey", len(E)); R = roads(); ch = chains(R); log("chains", len(ch))
    CL = np.array([LineString(q["c"]) for q in ch], object); clT = STRtree(CL); mid = np.isin(code, ["Road Edge", "Highway Edge", "Highway Ramp"]); M = E[mid]; Mc = code[mid]
    a, b = clT.query(M, predicate="intersects"); parts, k = shapely.get_parts(shapely.intersection(CL[b], M[a]), return_index=True); ok = (shapely.get_type_id(parts) == 1) & (shapely.length(parts) > 3.5); parts, k = parts[ok], k[ok]
    pi, ci = a[k], b[k]; ln = shapely.length(parts); by = defaultdict(list); sec = []
    for j in np.argsort(-ln): by[pi[j]].append(j)
    for p, js in by.items():
        hwy = Mc[p] != "Road Edge"; keep = []
        for j in js:
            q = ch[ci[j]]; c = shapely.get_coordinates(parts[j])
            if hwy: keep.append([j, c, q, q["ow"] == 0]); continue
            m = LineString(c).interpolate(.5, normalized=True); par = next((x for x in keep if shapely.distance(LineString(x[1]), m) < 14), None)
            if par:                                     # a parallel line in the same polygon: opposite one-ways share the pavement
                d0, d1 = par[1][-1] - par[1][0], c[-1] - c[0]
                if q["ow"] and par[2]["ow"] and d0 @ d1 < 0 and ln[j] > .5 * ln[par[0]]: par[3] = True
                continue
            if ln[j] < 6 and ln[js[0]] > 25: continue
            keep.append([j, c, q, q["ow"] == 0])
        for j, c, q, two in keep: sec.append(dict(c=simp(c, .04), q=q, two=two, P=p, hwy=hwy))
    log("sections in survey", len(sec))
    # measure the pavement across each section with perpendicular rays
    pp, nn, ii = [], [], []
    for i, s in enumerate(sec):
        L = cumlen(s["c"]); n = int(np.clip(L[-1] / 6, 3, 30)); x = (np.arange(n) + .5) / n * L[-1]; k = np.clip(np.searchsorted(L, x) - 1, 0, len(L) - 2)
        d = s["c"][k + 1] - s["c"][k]; d /= np.hypot(*d.T)[:, None] + 1e-9; pp.append(at(s["c"], L, x)); nn.append(np.c_[-d[:, 1], d[:, 0]]); ii.append(np.full(n, i))
    pp, nn, ii = np.vstack(pp), np.vstack(nn), np.concatenate(ii); Mb = shapely.boundary(M)[np.array([s["P"] for s in sec])[ii]]; D = []
    for sg in (1, -1): D.append(np.nan_to_num(shapely.distance(shapely.points(pp), shapely.intersection(shapely.linestrings(np.stack([pp, pp + sg * nn * 45], 1)), Mb)), nan=45))
    del Mb; o = np.r_[np.flatnonzero(np.r_[True, np.diff(ii) > 0]), len(ii)]; log("rays")
    xc = [r for r in R if r["sub"] == "crosswalk"]; cw = np.array([LineString(r["xz"]) for r in xc], object); cwT = STRtree(cw)
    INF = overture("infrastructure", ["geometry", "class", "subtype", "source_tags"]); PT = INF.filter(pc.is_in(INF["class"], value_set=pa.array(["stop", "traffic_signals", "crossing"]))).to_pylist()
    pg = shapely.get_coordinates(shapely.centroid(wkb_to_local([r["geometry"] for r in PT]))); pk = np.array([r["class"] for r in PT]); ptg = [dict(r["source_tags"] or []) for r in PT]
    isg = (pk == "traffic_signals") | np.array([t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes" for t in ptg]); sig = cKDTree(pg[isg]); stI = np.flatnonzero(pk == "stop"); stop = cKDTree(pg[stI]); xI = np.flatnonzero(pk == "crossing"); xT = cKDTree(pg[xI])
    J = E[code == "Intersection"]; JT = STRtree(J); rg = np.random.default_rng(5); S = []

    def finish(c, q, two, hw, junc=None):
        """section record with marking limits and stop control; c is already centred on the pavement"""
        S_ = cumlen(c)[-1]; full = LineString(extend(c, 14)); s0, s1, st, hits = .25, S_ - .25, [0, 0], []
        for k in cwT.query(full, predicate="intersects"):
            for g in shapely.get_parts(shapely.intersection(full, cw[k])):
                if g.geom_type == "Point": hits.append(full.project(g) - 14)
        for h in hits:
            if -3.2 < h < min(16, S_ * .45): s0 = max(s0, h + 2.6)
            elif S_ - min(16, S_ * .45) < h < S_ + 3.2: s1 = min(s1, h - 2.6)
        for e in (0, 1):
            if e == 0 and not two: continue
            p = c[0 if e == 0 else -1]; jn = junc[e] if junc is not None else len(JT.query(Point(p), predicate="dwithin", distance=1.5)) > 0
            if not jn or q["ty"] == 4: continue
            if sig.query(p)[0] < (30 if q["ty"] else 20): st[e] = 2
            elif any(full.distance(Point(pg[stI[k]])) < 3 or ptg[stI[k]].get("stop") == "all" for k in stop.query_ball_point(p, 13)): st[e] = 1
        nF, nB, pr, pl, br, bl, cs, ctl = lanes(q, 2 * hw, two); fl = (1 if q["sub"] == "link" else 0) | (2 if ctl else 0)
        return dict(line=c, p=[hw, S_, s0, s1, nF, nB, pr, pl, br, bl, st[0], st[1], cs, q["ty"], float(rg.integers(1, 1000)), fl], ty=q["ty"], name=q["name"], two=two, core=q["core"])
    for i, s in enumerate(sec):
        dr, dl = D[0][o[i]:o[i + 1]], D[1][o[i]:o[i + 1]]; w = float(np.median(dr + dl)); of = float(np.median(dr - dl)) / 2; q = s["q"]
        if s["hwy"] or w > 40: hw = min(q["w"] / 2, w / 2); of = 0
        else: hw = w / 2
        r = finish(shift(s["c"], np.clip(of, -9, 9)), q, s["two"], max(hw, 1.6)); r["clip"] = s["P"]; r["wide"] = hw if s["hwy"] else float(np.max(dr + dl)) / 2 + .6; S.append(r)
    log("sections", len(S), Counter(tuple(map(int, r["p"][10:12])) for r in S).most_common(5))
    # --- streets the survey does not cover: buffered centrelines + filleted junctions
    ET = STRtree(E); P, K = [], []
    for i, q in enumerate(ch): L = cumlen(q["c"]); n = max(2, int(L[-1] / 8) + 1); P.append(at(q["c"], L, np.linspace(.3, L[-1] - .3, n))); K.append(np.full(n, i))
    P, K = np.vstack(P), np.concatenate(K); cov = np.zeros(len(P), bool); cov[np.unique(ET.query(shapely.points(P), predicate="dwithin", distance=1.0)[0])] = True; cf = np.bincount(K, cov) / np.bincount(K)
    free = [i for i in range(len(ch)) if cf[i] < .5]; log("uncovered chains", len(free)); sw = np.array([LineString(r["xz"]) for r in R if r["sub"] == "sidewalk"], object); swT = STRtree(sw); lg = defaultdict(list)
    for i in free:
        q = ch[i]; w = q["w"]; m = LineString(q["c"]).interpolate(.5, normalized=True)
        if q["ty"] in (2, 3) and q["sub"] != "link" and not q["dt"]: w = max(w, 14.4 if q["ow"] == 0 else 10.6)
        k = swT.query(m, predicate="dwithin", distance=w / 2 + 1.2); q["hw"] = max(2.4, w * .36, min(w / 2, shapely.distance(m, sw[k]).min() - 1.2)) if len(k) and q["ty"] < 4 else w / 2
        lg[q["n0"]].append((i, 0)); lg[q["n1"]].append((i, 1))
    cut, Jp, F = {}, [], []
    for nd, l in lg.items():
        if len(l) == 1: continue
        p0 = ch[l[0][0]]["c"][0 if l[0][1] == 0 else -1]; H = [ch[i]["hw"] for i, _ in l]; tm = max(ch[i]["ty"] for i, _ in l)
        if len(l) == 2: Jp.append(shapely.buffer(Point(p0), min(H) * .98, quad_segs=6)); continue
        V, pl = [], []
        for i, e in l: c = ch[i]["c"][::1 if e == 0 else -1]; L = cumlen(c); v = at(c, L, [min(9, L[-1])])[0] - c[0]; V.append(v / (np.hypot(*v) + 1e-9))
        r = 12 if tm == 4 else 6.0 if tm < 2 else 9.0
        for a in range(len(l)):
            d = 1.0
            for b in range(len(l)):
                th = math.acos(float(np.clip(V[a] @ V[b], -1, 1)))
                if a == b or th > 2.55 or th < .12: continue
                d = max(d, (H[b] + H[a] * math.cos(th)) / math.sin(th) + r / math.tan(th / 2) * 1.02)
            i, e = l[a]; cut[i, e] = d = min(d, 60 if tm == 4 else 30); s = sub(ch[i]["c"][::1 if e == 0 else -1], 0, d + 4)
            if s is not None: pl.append(ribbon(s, H[a]))
        u = shapely.union_all(pl + [shapely.buffer(Point(p0), min(H) * .9)]); Jp.append(shapely.simplify(shapely.buffer(shapely.buffer(u, r, quad_segs=6), -r, quad_segs=6), .04))
    for i in free:
        q = ch[i]; d0, d1 = cut.get((i, 0), 0), cut.get((i, 1), 0); c = sub(q["c"], d0, q["L"] - d1) if d0 + d1 < q["L"] - 2 else None
        if c is None: F.append(ribbon(q["c"], q["hw"])); continue
        r = finish(c, q, q["ow"] == 0, q["hw"], junc=((i, 0) in cut, (i, 1) in cut)); r["clip"] = -1; r["wide"] = q["hw"]; S.append(r)
    log("fallback junctions", len(Jp), "sections", len(S))
    X = []                                              # crosswalk paint style from OSM crossing nodes: 0 none 1 two lines 2 ladder 3 textured
    for r, g in zip(xc, cw):
        m = shapely.get_coordinates(g.interpolate(.5, normalized=True))[0]; d, k = xT.query(m); t = ptg[xI[k]] if d < max(5, g.length * .5) else {}; mk = t.get("crossing:markings"); c = t.get("crossing"); sg = sig.query(m)[0] < 26
        v = {"ladder": 2, "zebra": 2, "ladder:skewed": 2, "lines": 1, "no": 0, "surface": 3, "yes": 2, "dashes": 1, "dots": 1}.get(mk)
        if v is None: v = 0 if c == "unmarked" else 2 if (c in ("traffic_signals", "marked", "zebra") or sg) else 1 if c == "uncontrolled" else 0
        X.append((np.asarray(r["xz"]), v))
    log("crosswalks", Counter(v for _, v in X)); O = []
    for r in R:
        if (r["subtype"] == "road" and r["cls"] in STREET) or r["subtype"] == "water" or r["cls"] in ("subway", "monorail", "funicular") or r["sub"] == "crosswalk": continue
        up = r["bridge"] | r["tunnel"] | (r["level"] != 0); c = r["xz"]
        for a, b in runs(up) if up.any() else [(0, len(c) - 1)]:
            cc = c[a:b + 1]
            if cumlen(cc)[-1] < .5: continue
            O.append((smooth(simp(cc, .05), 4, 2, 3, 80) if r["subtype"] == "road" else simp(cc, .015), r["subtype"], r["cls"], r["sub"], r["width"], r["name"], r["surface"], r["oneway"]))
    log("other lines", len(O))
    # medians and islands = holes of the pavement without a block's worth of sidewalk in them
    H = np.array([Polygon(r) for g in shapely.get_parts(shapely.union_all(E, grid_size=.05)) for r in g.interiors], object); ar = shapely.area(H); k = (ar > .5) & (ar < 9000); H, ar = H[k], ar[k]
    a, b = STRtree(SV["walk"][1]).query(H, predicate="intersects"); sx = np.zeros(len(H)); np.add.at(sx, a, shapely.area(shapely.intersection(H[a], SV["walk"][1][b]))); k = ~((sx > .25 * ar) & (ar > 60)); H, ar = H[k], ar[k]; hw = 2 * ar / shapely.length(H); log("medians", len(H))
    B = defaultdict(lambda: defaultdict(list)); pad = 40
    def put(kind, items, geoms):
        for it, b in zip(items, shapely.bounds(geoms)):
            for tx in range(max(TX0, math.floor((b[0] - pad) / TILE)), min(TX1, math.floor((b[2] + pad) / TILE)) + 1):
                for tz in range(max(TZ0, math.floor((b[1] - pad) / TILE)), min(TZ1, math.floor((b[3] + pad) / TILE)) + 1): B[tx, tz][kind].append(it)
    ls = lambda a: np.array([LineString(x) for x in a], object)
    put("S", [{**r, "clip": M[r["clip"]] if r["clip"] >= 0 else None} for r in S], ls([r["line"] for r in S])); put("E", list(zip(code, E)), E); put("W", list(SV["walk"][1]), SV["walk"][1]); put("L", list(SV["lot"][1]), SV["lot"][1])
    put("J", Jp + F, np.array(Jp + F, object)); put("X", X, ls([x[0] for x in X])); put("O", O, ls([x[0] for x in O])); put("H", list(zip(H, hw)), H); log("bucketed streets")
    del R, xc, S, O, X
    for t, cols in (("land_use", ["geometry", "subtype", "class", "source_tags"]), ("land", ["geometry", "subtype", "class"]), ("water", ["geometry", "subtype", "class"]), ("building", ["geometry", "class", "is_underground"])):
        T = overture(t, cols); g = wkb_to_local(T["geometry"].to_pylist()); T = T.drop(["geometry"]).to_pylist(); n = np.flatnonzero(np.isin(shapely.get_type_id(g), (3, 6)))
        if t == "building": n = [i for i in n if not T[i]["is_underground"]]; put("B", g[n], g[n])
        else: put({"land_use": "U", "land": "N", "water": "A"}[t], [(T[i]["subtype"], T[i]["class"], {k: v for k, v in (T[i].get("source_tags") or []) if k in ("surface", "sport", "level", "name")}, g[i]) for i in n], g[n])
        log(t, len(n))
    T = INF.filter(pc.is_in(INF["class"], value_set=pa.array(["parking", "parking_space", "platform", "pier", "runway", "taxiway", "taxilane", "apron", "helipad", "stopway", "boardwalk", "breakwater", "toll_booth"]))).to_pylist(); g = wkb_to_local([r["geometry"] for r in T]); n = np.flatnonzero(np.isin(shapely.get_type_id(g), (1, 3, 6)))
    put("I", [(T[i]["subtype"], T[i]["class"], {k: v for k, v in (T[i]["source_tags"] or []) if k in ("surface", "parking", "level", "location", "width", "layer")}, g[i]) for i in n], g[n])
    for (tx, tz), b in B.items(): pickle.dump(dict(b), open(TMP / f"t{tx}_{tz}.pkl", "wb"), protocol=5)
    log("pre done", len(B))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "tiles"
    if cmd == "s2": s2()
    elif cmd == "pre": pre()
    else:
        import build_ground_tiles as T; T.main(cmd, sys.argv[2:])
