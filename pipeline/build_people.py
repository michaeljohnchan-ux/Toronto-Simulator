"""Pedestrian graph -> public/data/people/{tx}_{tz}.bin.  Usage: build_people.py [tx0 tz0 tx1 tz1]  (default: the core).
Mapped footways (Overture) are cut at their connectors; streets without a mapped sidewalk get one generated where the City's sidewalk polygons
show one; loose ends are linked across corners.  Every edge has a width, a kind, a signal + arm for crossings and five crowd weights.
pack: meta{spots}; nid u32, nxz f32x2; ea,eb u16 (local node), ek u8 (0 sidewalk 1 crossing 2 path 3 plaza 4 steps), ew u8 (dm), ed u8x5
(shops, offices, night, leisure, base), es i32 (signal index in signals.json or -1), em i8 (arm), en u16 (points), pts i16x2 (2 cm, from tile centre), pdy i16 (cm above ground);
sp i16x2 + sk u8: standing/sitting spots on park grass."""
import sys, json, collections, math
import numpy as np, shapely, pyarrow.compute as pc, scipy.ndimage as nd
from scipy.spatial import cKDTree
from rasterio import features
from affine import Affine
import common as C
OUT = C.ROOT / "public/data/people" if hasattr(C, "ROOT") else __import__("pathlib").Path(__file__).resolve().parent.parent / "public/data/people"
T = 1024; a = [int(v) for v in sys.argv[1:5]] or [-5, -6, 5, 3]; TX0, TZ0, TX1, TZ1 = a; PAD = 64
BB = (TX0 * T - 150, TZ0 * T - 150, (TX1 + 1) * T + 150, (TZ1 + 1) * T + 150)
PED = {"footway": 2, "pedestrian": 3, "steps": 4, "path": 2, "living_street": 3}; CAR = {"primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "trunk"}
R = C.roads(BB); ped, car = [], []
for r in R:
    c = r["cls"]
    if c in PED:
        if r["tunnel"].any() or (r["level"] < 0).any(): continue
        ped.append((PED[c] if c != "footway" else {"sidewalk": 0, "crosswalk": 1}.get(r["sub"], 2), r))
    if c in CAR and not r["tunnel"].any() and not r["bridge"].all(): car.append(r)
print("ped", len(ped), "car", len(car), flush=True)
def cum(p): return np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
def at(p, s, S): return np.column_stack([np.interp(S, s, p[:, k]) for k in range(p.shape[1])])
def cut(p, s, s0, s1): m = (s > s0 + .05) & (s < s1 - .05); return np.vstack([at(p, s, [s0]), p[m], at(p, s, [s1])])
nodes, nidx, E = [], {}, []           # E: [a, b, kind, pts(n,3: x z dy)]
def node(k, xy):
    if k not in nidx: nidx[k] = len(nodes); nodes.append((float(xy[0]), float(xy[1])))
    return nidx[k]
def add(kind, P, ka, kb):
    n = max(1, math.ceil(cum(P[:, :2])[-1] / 180)); s = cum(P[:, :2]); S = np.linspace(0, s[-1], n + 1); prev = node(ka, P[0])
    for i in range(n):
        q = cut(P, s, S[i], S[i + 1]); q = q[shapely_simplify(q)]; b = node(kb, P[-1]) if i == n - 1 else node((ka, kb, i, len(nodes)), q[-1])
        if s[-1] / n > .3: E.append([prev, b, kind, q])
        prev = b
def shapely_simplify(q):
    keep = np.zeros(len(q), bool); keep[[0, -1]] = 1; st = [(0, len(q) - 1)]
    while st:
        i, j = st.pop()
        if j - i < 2: continue
        d = q[j] - q[i]; L2 = (d[:2] ** 2).sum() + 1e-9; t = ((q[i + 1:j, :2] - q[i, :2]) @ d[:2] / L2).clip(0, 1)[:, None]; e = np.abs(q[i + 1:j] - q[i] - t * d) * [1, 1, .5]; e = e.sum(1); k = int(e.argmax())
        if e[k] > .12: k += i + 1; keep[k] = 1; st += [(i, k), (k, j)]
    return keep
for kind, r in ped:
    p = r["xz"]; dy = np.where(np.abs(r["y"] - r["ground"]) > .4, r["y"] - r["ground"], 0.); P = np.column_stack([p, dy]); s = cum(p)
    if s[-1] < .3: continue
    con = sorted({round(t * s[-1], 2): c for c, t in r["conn"]}.items()); con = [(0., con[0][1] if con and con[0][0] < .3 else ("a", r["id"]))] + [c for c in con if .3 <= c[0] <= s[-1] - .3] + [(s[-1], con[-1][1] if con and con[-1][0] > s[-1] - .3 else ("b", r["id"]))]
    for (s0, c0), (s1, c1) in zip(con[:-1], con[1:]):
        if s1 - s0 > .25: add(kind, cut(P, s, s0, s1), c0, c1)
nm = len(E); print("mapped edges", nm, "nodes", len(nodes), flush=True)
# ---- rasters per tile
sw = C.overture("building", ["geometry"], BB)["geometry"]; bg = C.wkb_to_local(sw); btree = shapely.STRtree(bg)
import pyogrio, glob
f = glob.glob(str(C.RAW / "opendata/topographic-mapping-physical-area-of-sidewalks/*4326.gpkg"))[0]
lon0, lat0 = C.local_to_ll(BB[0], BB[3]); lon1, lat1 = C.local_to_ll(BB[2], BB[1]); sg = C.wkb_to_local(pyogrio.raw.read(f, bbox=(float(lon0), float(lat0), float(lon1), float(lat1)), columns=[])[2]); stree = shapely.STRtree(sg); print("sidewalk polygons", len(sg), flush=True)
def fields(tx, tz, res=.5):
    x0, z0 = tx * T - PAD, tz * T - PAD; n = int((T + 2 * PAD) / res); box = shapely.box(x0, z0, x0 + n * res, z0 + n * res); tr = Affine(res, 0, x0, 0, res, z0); out = []
    for tree, G in ((btree, bg), (stree, sg)): i = tree.query(box); out.append(features.rasterize([(G[k], 1) for k in i], (n, n), transform=tr, dtype=np.uint8) if len(i) else np.zeros((n, n), np.uint8))
    return x0, z0, res, out[0], out[1], nd.distance_transform_edt(out[1]) * res
def samp(F, k, p): x0, z0, res, *A = F; n = A[k].shape[0]; i = ((p - [x0, z0]) / res).astype(int); ok = ((i >= 0) & (i < n)).all(1); i = i.clip(0, n - 1); return np.where(ok, A[k][i[:, 1], i[:, 0]], 0)
tiles = [(x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1)]; bucket = collections.defaultdict(list); rb = collections.defaultdict(list)
tl = lambda p: (math.floor(p[0] / T), math.floor(p[1] / T))
ptree = shapely.STRtree([shapely.LineString(e[3][:, :2]) for e in E]); pk = np.array([e[2] for e in E])
for i, r in enumerate(car): p = r["xz"]; rb[tl(at(p, cum(p), [cum(p)[-1] / 2])[0])].append(i)
width, inside = {}, set(); FC = {}
def edges_in(t, lo, hi):
    return [i for i in range(lo, hi) if tl(E[i][3][len(E[i][3]) // 2, :2]) == t]
by = collections.defaultdict(list)
for i, e in enumerate(E): by[tl(e[3][len(e[3]) // 2, :2])].append(i)
def measure(F, i):
    e = E[i]; p = e[3][:, :2]; s = cum(p); q = at(p, s, np.arange(.5, max(s[-1], .6), 1.5))
    if e[2] in (0, 2) and samp(F, 0, q).mean() > .25 and np.abs(e[3][:, 2]).max() < 1: inside.add(i)
    w = np.median(samp(F, 2, q)) * 2; width[i] = float(np.clip(w if w > 1 else {0: 2., 1: 3., 2: 2.4, 3: 6., 4: 2.4}[e[2]], 1.4, 7.))
for t in tiles:
    F = fields(*t)
    for i in by[t]: measure(F, i)
    for ri in rb[t]:
        r = car[ri]; p = r["xz"]; s = cum(p)
        if s[-1] < 14: continue
        S = np.arange(2, s[-1] - 1, 4.); q = at(p, s, S); d = at(p, s, S + .5) - at(p, s, S - .5); d /= np.hypot(*d.T)[:, None] + 1e-9; N = np.column_stack([-d[:, 1], d[:, 0]]); offs = np.arange(r["width"] / 2 - .5, r["width"] / 2 + 8, .5)
        for sd in (-1, 1):
            H = np.stack([samp(F, 1, q + N * sd * o) for o in offs], 1) > 0; ok = H.any(1)
            if ok.mean() < .4: continue
            first = H.argmax(1); run = np.array([offs[a:a + max(1, int(np.argmin(np.r_[h[a:], False])))].mean() for a, h in zip(first, H)]); med = np.median(run[ok]); off = nd.median_filter(np.where(ok, run, med), 9); off = nd.uniform_filter1d(np.where(np.abs(off - med) < 2.5, off, med), 5); g = q + N * sd * off[:, None]
            near = ptree.query_nearest(shapely.points(g), max_distance=5., all_matches=False, return_distance=False); cov = np.zeros(len(g), bool); m = pk[near[1]] != 1; cov[near[0][m]] = 1; free = ~cov
            lab, n = nd.label(free)
            for k in range(1, n + 1):
                w = np.flatnonzero(lab == k)
                if len(w) >= 4: P = np.column_stack([g[w], np.zeros(len(w))]); i0 = len(E); add(0, P, ("g", ri, sd, k, 0), ("g", ri, sd, k, 1)); [measure(F, j) for j in range(i0, len(E))]
print("generated", len(E) - nm, "indoor dropped", len(inside), flush=True)
# ---- link loose ends
keep = [i for i in range(len(E)) if i not in inside]; deg = collections.Counter(); inc = collections.defaultdict(set)
for i in keep: a, b = E[i][:2]; deg[a] += 1; deg[b] += 1; inc[a].add(b); inc[b].add(a)
XY = np.array(nodes); live = np.array(sorted(deg)); kt = cKDTree(XY[live]); ctree = shapely.STRtree([shapely.LineString(r["xz"]) for r in car]); n0 = len(E)
for a in live:
    if deg[a] > 1: continue
    got = []
    for d, j in zip(*kt.query(XY[a], 10, distance_upper_bound=24)):
        if not np.isfinite(d) or live[j] == a or live[j] in inc[a]: continue
        b = live[j]; v = (XY[b] - XY[a]) / max(d, .01)
        if any(v @ u > .5 for u in got) or len(got) > 1: continue
        ln = shapely.LineString([XY[a], XY[b]]); x = len(ctree.query(ln, "intersects")) if d > 3 else 0
        if x == 0 and d > 14: continue
        got.append(v); inc[a].add(b); inc[b].add(a); E.append([a, b, 1 if x else 0, np.column_stack([np.vstack([XY[a], XY[b]]), [0, 0]])]); width[len(E) - 1] = 2.6
E_ok = keep + list(range(n0, len(E))); print("links", len(E) - n0, flush=True)
# keep only pieces of the graph that are at least 120 m long
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
A = np.array([E[i][:2] for i in E_ok]); L = np.array([cum(E[i][3][:, :2])[-1] for i in E_ok]); _, lab = connected_components(coo_matrix((np.ones(len(A)), A.T), (len(nodes),) * 2)); tot = np.bincount(lab[A[:, 0]], L); E_ok = [i for i, c in zip(E_ok, lab[A[:, 0]]) if tot[c] > 120]
# ---- signals
sig = json.load(open(C.ROOT / "public/data/furniture/signals.json" if hasattr(C, "ROOT") else OUT.parent / "furniture/signals.json"))["signals"]; st = cKDTree([(s["x"], s["z"]) for s in sig])
def signal(e):
    m = e[3][[0, -1], :2].mean(0); d, k = st.query(m)
    if d > 45: return -1, -1
    s = sig[k]; b = math.degrees(math.atan2(m[0] - s["x"], -(m[1] - s["z"]))); D = [abs((b - (q["h"] + 180) + 540) % 360 - 180) for q in s["arms"]]; j = int(np.argmin(D)); return (k, j) if D[j] < 40 and d > 3 else (-1, -1)
# ---- crowd weights from places + anchors
G = 8.; W, Hh = int((BB[2] - BB[0]) / G) + 1, int((BB[3] - BB[1]) / G) + 1; P = C.overture("place", ["geometry", "basic_category"], BB); xy = shapely.get_coordinates(C.wkb_to_local(P["geometry"])); cat = [c or "" for c in P["basic_category"].to_pylist()]
import re
RX = [r"store|shop|market|museum|theat|cinema|entertain|histor|library|hotel|restaurant|eatery|cafe|coffee|beverage|attraction|arts|stadium|college|universit", r"financ|professional|office|corporate|law|attorney|legal|b2b|bank|real_estate|technical|government|media_serv|design", r"bar|pub|music_venue|night|restaurant|theat|cinema|casino|event|lounge|brew", r"park|beach|marina|sport|gym|playground|garden"]
F4 = []
for k, (rx, sg_) in enumerate(zip(RX, (26, 34, 26, 40))):
    m = np.array([bool(re.search(rx, c)) for c in cat]); f = np.zeros((Hh, W), np.float32); i = ((xy[m] - BB[:2]) / G).astype(int).clip(0, [W - 1, Hh - 1]); np.add.at(f, (i[:, 1], i[:, 0]), 1); F4.append(nd.gaussian_filter(f, sg_ / G) * 2 * math.pi * (sg_ / G) ** 2)
ANCH = [(43.6561, -79.3802, 95, 170, 0), (43.6453, -79.3806, 95, 150, 0), (43.6453, -79.3806, 95, 200, 1), (43.6487, -79.3805, 110, 330, 1), (43.6544, -79.3807, 70, 220, 0), (43.6487, -79.3715, 60, 120, 0), (43.6547, -79.4005, 60, 160, 0), (43.6503, -79.3596, 50, 120, 0), (43.6386, -79.3835, 70, 260, 3), (43.6426, -79.3871, 60, 150, 0), (43.6414, -79.3893, 50, 160, 0), (43.6525, -79.3835, 60, 130, 0), (43.6708, -79.3868, 60, 220, 0), (43.6473, -79.4200, 70, 170, 2), (43.6480, -79.3965, 60, 260, 2), (43.6466, -79.3905, 70, 250, 2), (43.6536, -79.3975, 60, 200, 0), (43.6470, -79.4120, 60, 300, 2)]   # lat, lon, strength, radius, field
def crowd(p):
    i = ((p - BB[:2]) / G).astype(int).clip(0, [W - 1, Hh - 1]); o = [float(f[i[1], i[0]]) for f in F4]; o = [o[0] * 1.5, o[1] * 1.6, o[2] * 3.2, o[3] * 3.]
    for la, lo, s, r, k in ANCHL: o[k] += s * math.exp(-((p[0] - la) ** 2 + (p[1] - lo) ** 2) / (r * r))
    return o
ANCHL = [(*C.ll_to_local(lo, la), s, r, k) for la, lo, s, r, k in ANCH]
lu = C.overture("land_use", ["geometry", "subtype", "class"], BB); lg = C.wkb_to_local(lu["geometry"]); sub, cl = lu["subtype"].to_pylist(), lu["class"].to_pylist(); parks = [g for g, a in zip(lg, sub) if a == "park"]; pt = shapely.STRtree(parks); water = C.wkb_to_local(C.overture("water", ["geometry"], BB)["geometry"]); wt = shapely.STRtree(water)
for i in E_ok: by[("o",) + tl(E[i][3][:, :2].mean(0))].append(i)
OUT.mkdir(parents=True, exist_ok=True); size = 0; rng = np.random.default_rng(4); nt = 0
for t in tiles:
    ids = by[("o",) + t]
    if not ids: continue
    cx, cz = (t[0] + .5) * T, (t[1] + .5) * T; loc = {}; o = collections.defaultdict(list)
    for i in ids:
        a, b, k, p = E[i]; m = at(p[:, :2], cum(p[:, :2]), [cum(p[:, :2])[-1] / 2])[0]; c = crowd(m); s, j = signal(E[i]) if k == 1 else (-1, -1); inpark = len(pt.query(shapely.Point(m), "within")) > 0
        if inpark: c[3] += 22
        if k == 3: c[0] = c[0] * 1.6 + 8
        for n in (a, b): loc.setdefault(n, len(loc))
        o["ea"].append(loc[a]); o["eb"].append(loc[b]); o["ek"].append(k); o["ew"].append(round(width.get(i, 2.4) * 10)); o["ed"].append([min(255, round(v)) for v in c] + [{0: 5, 1: 4, 2: 3, 3: 8, 4: 2}[k]]); o["es"].append(s); o["em"].append(j); o["en"].append(len(p)); o["pts"].append(np.round((p[:, :2] - [cx, cz]) * 50).clip(-32767, 32767)); o["pdy"].append(np.round(p[:, 2] * 100).clip(-32767, 32767))
    F = None; sp = []; box = shapely.box(t[0] * T, t[1] * T, (t[0] + 1) * T, (t[1] + 1) * T)
    for k in pt.query(box):
        g = shapely.intersection(shapely.buffer(parks[k], -4), box); n = min(160, int(g.area / 260))
        if n < 2: continue
        x0, z0, x1, z1 = g.bounds; q = rng.uniform((x0, z0), (x1, z1), (n * 3, 2)); q = q[shapely.contains_xy(g, q)][:n]
        if len(q): F = F or fields(*t); q = q[(samp(F, 0, q) == 0) & (samp(F, 1, q) == 0)]
        if len(q): w = wt.query(shapely.points(q), "intersects")[0]; q = np.delete(q, np.unique(w), 0); sp += list(q)
    N = list(loc); ar = dict(nid=np.array(N, np.uint32), nxz=np.array([nodes[n] for n in N], np.float32), ea=np.array(o["ea"], np.uint16), eb=np.array(o["eb"], np.uint16), ek=np.array(o["ek"], np.uint8), ew=np.array(o["ew"], np.uint8), ed=np.array(o["ed"], np.uint8), es=np.array(o["es"], np.int32), em=np.array(o["em"], np.int8), en=np.array(o["en"], np.uint16), pts=np.concatenate(o["pts"]).astype(np.int16), pdy=np.concatenate(o["pdy"]).astype(np.int16), sp=np.round((np.array(sp).reshape(-1, 2) - [cx, cz]) * 50).astype(np.int16))
    b = C.pack_arrays(dict(tx=t[0], tz=t[1]), ar); C.write_gz(OUT / f"{t[0]}_{t[1]}.bin", b); size += len(b); nt += 1
print("tiles", nt, "edges", len(E_ok), "signals", sum(signal(E[i])[0] >= 0 for i in E_ok if E[i][2] == 1), "raw KB", size // 1024)
