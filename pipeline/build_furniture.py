"""Street furniture placement -> public/data/furniture/{tx}_{tz}.bin, citylights.bin, types.json.  Run build_furniture_signals.py first.

Sources: City of Toronto Open Data (every surveyed pole, shelter, litter bin, bench, post-and-ring, hydrant, wayfinding pillar, CafeTO patio...; RAW/furn_od, OGL-Toronto),
OSM via Overture infrastructure, and spacing-generated poles/lamps outside the city limits.  Tile pack arrays:
  t u8 type (types.json) | v u8 variant bits | x,z u16 1/64 m in tile | r u8 yaw/256 turn, atan2(fx,fz) of the way the front (+z) faces | s u8 size param | d u8 deck height above terrain x0.1 m
  g i16 (n,5) ghosts: x,z (1/16 m rel tile), yaw, s, d*10   poles in the next tile that a wire here ends on; index = len(t)+i
  wa,wb u16  wire spans between pole items (hydro, tower) | pi u16, pd i8 (n,3) dx,dz x0.25 m, h x0.1 m  service drops
  lk u8 kind, lh u8 height x0.1, ln u8 points, lp i16 (n,2) 1/16 m rel tile          fences, hedges, walls, hoarding
  w i16 (n,6) x0,y0,z0,x1,y1,z1 1/16 m (y local metres), wk u8 kind, ws u8 sag x0.02 m     streetcar overhead
  si u32 signal id, sn u8 heads; hp u16 pole item, hk u8 kind (0 primary, 1 secondary, 2 pedestrian), ha u8 arm index, hy u8 face yaw, hr u8 mast-arm yaw, hl u8 mast-arm length x0.1"""
import collections, csv, json, math, pickle, re, sys, time
import numpy as np, shapely
from shapely import STRtree
from scipy.spatial import cKDTree
from common import *
from build_furniture_signals import is_veh, RANK, head

TYPES = """lamp_cobra lamp_cobra2 lamp_acorn lamp_twin lamp_led lamp_quay lamp_highmast lamp_lot lamp_path lamp_field
hydro_pole sig_pole tram_pole plain_pole tower crane mast pxo
stop_pole shelter bin_astral bin_park ring_post rack bikeshare mailbox community_mail dropbox hydrant bench bench_park news_box news_corral poster_col info_totem planter bollard paystation cabinet
patio hotdog foodtruck cone barrel road_sign flagpole picnic playground swings goal_soccer hoop net_tennis net_volley fountain charger vending liftgate tt_table bbq""".split()
TI = {n: i for i, n in enumerate(TYPES)}
LK = {n: i for i, n in enumerate("chain board iron picket hedge stone brick noise hoarding guard jersey glass backstop silt".split())}
t0 = time.time(); rg = np.random.default_rng(416); OD = RAW / "furn_od"
log = lambda *a: print(f"{time.time()-t0:6.1f}s", *a, flush=True)
E_, N_ = np.array([.951, -.309]), np.array([-.309, -.951])      # street grid axes
IT = collections.defaultdict(list); LINES = []; WIRES = []; NIT = 0


def add(t, P, yaw=0., v=0, sz=0, dy=0.):
    """append items, returns their global indices"""
    global NIT
    P = np.asarray(P, float).reshape(-1, 2); n = len(P); f = lambda a, d=np.float64: np.broadcast_to(np.asarray(a, d), (n,)).copy()
    if isinstance(t, str): t = TI[t]
    for k, a in dict(t=f(t, int), x=P[:, 0], z=P[:, 1], r=f(yaw), v=f(v, int), s=f(sz), d=f(dy)).items(): IT[k].append(a)
    NIT += n; return np.arange(NIT - n, NIT)


hsh = lambda s: fnv1a(str(s)) / 2**32
def H(P, k=0, c=.5):         # per-point deterministic random
    a = np.floor(np.asarray(P) / c).astype(np.int64); h = (a[:, 0] * 374761393 ^ a[:, 1] * 668265263 ^ (k + 1) * 2147483647) & 0xFFFFFFFF; h = ((h ^ h >> 13) * 1274126177) & 0xFFFFFFFF; return ((h ^ h >> 16) & 0xFFFFFFFF) / 2**32
yaw_of = lambda f: np.arctan2(f[..., 0], f[..., 1])
def uv(P): return P @ E_, P @ N_
def in_old(P): u, v = uv(P); return (u > -8500) & (u < 7200) & (v > -1200) & (v < 8200)
def in_core(P): u, v = uv(P); return (u > -480) & (u < 1500) & (v > -700) & (v < 3000)
def in_inner(P): u, v = uv(P); return (u > -4200) & (u < 4200) & (v > -900) & (v < 5200)
pts = lambda P: shapely.points(np.asarray(P, float).reshape(-1, 2))


def rd(n):
    out, X = [], []; csv.field_size_limit(10**9)
    for r in csv.DictReader(open(OD / (n + ".csv"), encoding="utf-8-sig")):
        m = re.findall(r"-?\d+\.\d+", r["geometry"])
        if len(m) > 1 and r.get("STATUS") != "Temporarily Removed": X.append((float(m[0]), float(m[1]))); out.append(r)
    X = np.array(X); return np.column_stack(ll_to_local(X[:, 0], X[:, 1])), out


log("roads"); ROADS = roads(subtype="road"); RAIL = roads(subtype="rail")
VR = [r for r in ROADS if (is_veh(r) or r["cls"] == "service") and not r["tunnel"].all()]
VL = np.array([shapely.LineString(r["xz"]) for r in VR], object); VT = STRtree(VL); VW = np.array([r["width"] / 2 for r in VR]); CLS = np.array([r["cls"] for r in VR]); NAME = np.array([r["name"] or "" for r in VR]); VB = np.array([r["bridge"].any() for r in VR])
MI = np.flatnonzero(CLS != "service"); MT = STRtree(VL[MI]); ALY = np.flatnonzero([r["sub"] == "alley" for r in VR]); AT = STRtree(VL[ALY])
EG = shapely.from_wkb(pickle.load(open(OD / "edges.pkl", "rb"))); ET = STRtree(EG); EB = shapely.boundary(EG); EBT = STRtree(EB)
log("buildings"); _b = overture("building", ["geometry", "height"]); BG = wkb_to_local(_b["geometry"].to_pylist()); BT = STRtree(BG); BH = np.array([h or 0 for h in _b["height"].to_pylist()]); BA = shapely.area(BG)
POLE, PS, _ = pickle.load(open(OD / "poles.pkl", "rb")); _cov = set(map(tuple, np.unique(np.floor(POLE / 200).astype(int), axis=0)))
_cov = {(a + i, b + j) for a, b in _cov for i in (-1, 0, 1) for j in (-1, 0, 1)}


def city(P): return np.array([(int(a), int(b)) in _cov for a, b in np.floor(np.asarray(P).reshape(-1, 2) / 200)], bool)      # surveyed by the City of Toronto?


def nearest(P, tree=None, sel=None):
    """-> index into VR, distance, foot point, unit road direction, side (+1 right of direction)"""
    tree, sel = tree or MT, MI if sel is None else sel
    q = pts(P); k = sel[tree.nearest(q)]; L = VL[k]; s = shapely.line_locate_point(L, q); ln = shapely.length(L); co = lambda t: shapely.get_coordinates(shapely.line_interpolate_point(L, t))
    foot, a, b = co(s), co(np.maximum(0, s - 3)), co(np.minimum(ln, s + 3)); d = b - a; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; w = np.asarray(P) - foot
    return k, np.hypot(*w.T), foot, d, np.where(w[:, 0] * -d[:, 1] + w[:, 1] * d[:, 0] >= 0, 1, -1)


def face(P):
    """yaw towards the nearest street (perpendicular to it) + road index, distance"""
    k, dist, foot, d, s = nearest(P); n = np.stack([-d[:, 1], d[:, 0]], 1) * -s[:, None]; return yaw_of(n), k, dist, n, d


def in_road(P, margin=.25, service=True):
    P = np.asarray(P, float).reshape(-1, 2); m = np.zeros(len(P), bool)
    if not len(P): return m
    q = pts(P); c = city(P); i, k = VT.query(q, predicate="dwithin", distance=13); ok = shapely.distance(q[i], VL[k]) < VW[k] + np.where(CLS[k] == "service", min(margin, .1) - .6, margin)
    ok &= np.where(CLS[k] == "service", service, ~c[i]); m[i[ok]] = True
    if c.any(): j = np.flatnonzero(c); i, _ = ET.query(q[j], predicate="intersects"); m[j[i]] = True
    return m


def kerb_fix(P, out=.5, lim=5.):
    """push points that fall on the surveyed carriageway back over the nearest kerb; returns (P, ok)"""
    P = np.asarray(P, float).copy(); q = pts(P); i, _ = ET.query(q, predicate="intersects"); i = np.unique(i); ok = np.ones(len(P), bool)
    if len(i):
        b = EBT.nearest(q[i]); s = shapely.get_coordinates(shapely.shortest_line(q[i], EB[b])).reshape(-1, 2, 2); v = s[:, 1] - s[:, 0]; l = np.hypot(*v.T); P[i] = s[:, 1] + v / np.maximum(l, .05)[:, None] * out; ok[i] = l < lim
    return P, ok


def in_bld(P, buf=0.0):
    P = np.asarray(P, float).reshape(-1, 2); m = np.zeros(len(P), bool)
    if len(P): i, _ = BT.query(pts(P), predicate="dwithin", distance=buf) if buf else BT.query(pts(P), predicate="intersects"); m[i] = True
    return m


def deck(k, P):
    d = np.zeros(len(P))
    for n in np.flatnonzero(VB[k]):
        r = VR[k[n]]; j = int(np.argmin(np.hypot(*(r["xz"] - P[n]).T)))
        if r["bridge"][j] and np.hypot(*(r["xz"][j] - P[n])) < VW[k[n]] + 5: d[n] = np.clip(r["y"][j] - r["ground"][j], 0, 25)
    return d


INF = overture("infrastructure", ["id", "class", "geometry", "source_tags"]); _c = np.array(INF["class"].to_pylist())


def osm(*cls):
    j = np.flatnonzero(np.isin(_c, cls)); return wkb_to_local(INF["geometry"].take(j).to_pylist()), [dict(a or []) for a in INF["source_tags"].take(j).to_pylist()]
def osmpts(*cls):
    G, T = osm(*cls); return shapely.get_coordinates(shapely.centroid(G)).reshape(-1, 2), T


def free(P, others, r):
    P = np.asarray(P, float).reshape(-1, 2)
    return np.ones(len(P), bool) if not len(P) or not len(others) else cKDTree(others).query(P, distance_upper_bound=r)[0] > r


def thin(P, r):
    """greedy minimum spacing, first come first kept"""
    k = np.ones(len(P), bool)
    if len(P):
        for a, b in sorted(cKDTree(P).query_pairs(r)): k[b] &= not k[a]
    return k


def merged(sel):
    g = collections.defaultdict(list)
    for i in sel: g[(VR[i]["name"] or "", VR[i]["oneway"] != 0)].append(VL[i])
    for (nm, _), L in g.items():
        m = shapely.line_merge(shapely.MultiLineString(L)); yield from ((nm, x) for x in (getattr(m, "geoms", None) or [m]) if x.length > 25)


def walk(line, step, start=6., jit=0.):
    n = int((line.length - 2 * start) // step) + 1
    if n < 1: return np.zeros((0, 2)), np.zeros((0, 2))
    s = np.clip(start + (line.length - 2 * start - (n - 1) * step) / 2 + np.arange(n) * step + rg.uniform(-jit, jit, n), .5, line.length - .5); co = lambda t: shapely.get_coordinates(shapely.line_interpolate_point(line, t))
    d = co(np.minimum(line.length, s + 2)) - co(np.maximum(0, s - 2)); return co(s), d / np.maximum(np.hypot(*d.T), 1e-6)[:, None]


def ground(P):
    P = np.asarray(P, float); out = np.zeros(len(P)); t = np.floor(P / TILE).astype(int)
    for tx, tz in np.unique(t, axis=0):
        m = (t[:, 0] == tx) & (t[:, 1] == tz); f = RAW / "dtm" / f"{tx}_{tz}.npy"
        if not f.exists(): continue
        a = np.load(f, mmap_mode="r"); q = np.clip((P[m] - [tx * TILE, tz * TILE]).astype(int), 0, 1023); v = a[q[:, 1], q[:, 0]].astype(float); v[v == -32768] = (LAKE_ELEV - 300) / .02; out[m] = v * .02 - LAKE_ELEV + 300
    return out


TWIN = ("Front Street East", "Church Street", "Wellington Street East", "The Esplanade", "King Street East", "Market Street", "Lower Jarvis Street")
def street_lamp(nm, c, p, i=0):
    u, v = p @ E_, p @ N_
    if nm.startswith("Queens Quay"): return "lamp_quay"
    if nm in ("University Avenue", "Queen's Park", "Queen's Park Crescent East", "Queen's Park Crescent West", "Avenue Road") and v < 3400: return "lamp_led"
    if nm in TWIN and 900 < u < 2300 and v < 1100: return "lamp_twin"
    if nm in ("Bloor Street West", "Bloor Street East", "Cumberland Street", "Yorkville Avenue") and abs(u) < 1500: return "lamp_led"
    if c in ("residential", "living_street", "unclassified") and hsh(nm + "ac") < (.6 if in_old(p) else .15): return "lamp_acorn"
    return "lamp_cobra"
def is_led(nm): return hsh(nm + "led") < .45


exec(compile(open(ROOT / "pipeline/build_furniture_stages.py").read(), "build_furniture_stages.py", "exec"))
if __name__ == "__main__": run()
