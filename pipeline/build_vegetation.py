"""Every tree in the city.  -> public/data/vegetation/<tx>_<tz>.bin + far.bin
  1. CHM (1 m lidar DSM-DTM) minus buildings, bridges, rail, poles, wires, vehicles -> variable-window maxima -> steepest-ascent crowns.
  2. City of Toronto street-tree inventory (663k stems: species + trunk diameter, OGL-Toronto) snapped to those crowns; young stems the lidar misses are
     added with DBH allometry; stacked (address-centred) coordinates are dropped.  3. OSM trees fill what is left.  Closed forest -> 8 m grid, one stem per cell.
  python3 build_vegetation.py prep, then  build_vegetation.py [tx tz ... | core | all].  Memory: prep < 1.5 GB (layer by layer), workers about 0.4 GB (they read only their tile).
Arrays: cnt u8[32*32] trees per 32 m cell; x,z u8 offset in cell (1/s m); h u8 (/2 m); r u8 crown radius (/2 m); sp u8 taxon (255 = unknown, pick from mix/context);
  mix u8[32] inventory taxon histogram of the neighbourhood; fh i8[128*128] row-delta forest height m (0 none), fp u8 stem position 3+3 bits; cx u8[32*32] context.
"""
import sys, time, os, pickle, re
import numpy as np, shapely
from concurrent.futures import ProcessPoolExecutor
from scipy import ndimage as nd
from rasterio import features
from rasterio.transform import Affine
from common import *
DEBUG = bool(os.environ.get('VDEBUG'))
OUT, TMP = DATA / "vegetation", RAW / "veg"
PAD = 40; N = TILE + 2 * PAD
# taxa (order shared with src/modules/vegetation/species.js)
TAXA = ["norway", "crimson", "sugar", "redmaple", "silver", "manitoba", "locust", "coffee", "redoak", "whiteoak", "linden", "elm", "ginkgo", "columnar", "pear", "chestnut", "plane", "willow", "poplar", "birch", "bluespruce", "spruce",
    "cedar", "pine", "whitepine", "cherry", "crab", "ornamental", "sumac", "shrub", "beech", "larch"]
ID = {k: i for i, k in enumerate(TAXA)}; UNK = 255
RULES = [("columnar|fastigiat|armstrong|hornbeam|crimson spire|regal prince", "columnar"), ("crimson king|schwedler|royal red|purple", "crimson"), ("norway spruce|picea abies", "spruce"), ("freeman|autumn blaze|maple, red|red maple|rubrum", "redmaple"),
    ("saccharinum|silver maple|maple, silver", "silver"), ("saccharum|sugar|maple, black", "sugar"), ("amur|japanese maple|maple, japanese|maple, hedge|paperbark|tatarian|lilac|syringa|redbud|cercis|dogwood|magnolia|hawthorn|crataegus|serviceberry|amelanchier|russian olive|smoke", "ornamental"),
    ("manitoba|negundo", "manitoba"), ("maple|acer|sycamore maple", "norway"), ("honey ?locust|gleditsia", "locust"), ("coffee|gymnocladus|locust|robinia|yellowwood|ailanthus|heaven|walnut|juglans|butternut|hickory|carya|pagoda", "coffee"),
    ("oak, (red|pin|black|scarlet|shingle)|red oak|rubra|palustris|pin oak", "redoak"), ("oak|quercus", "whiteoak"), ("linden|basswood|tilia", "linden"), ("elm|ulmus|zelkova|hackberry|celtis|mulberry|morus", "elm"), ("ginkgo", "ginkgo"),
    ("pear|pyrus|ash|fraxinus|katsura|cercidiphyllum|sweetgum|black gum|tupelo|cork", "pear"), ("chestnut|buckeye|aesculus|catalpa|tulip|liriodendron", "chestnut"), ("plane|platanus|sycamore", "plane"), ("willow|salix", "willow"), ("poplar|cottonwood|aspen|populus", "poplar"),
    ("birch|betula|alder", "birch"), ("blue spruce|spruce, colorado|pungens", "bluespruce"), ("spruce|picea|\\bfir\\b|abies|hemlock|tsuga", "spruce"), ("cedar|thuja|juniper|cypress|yew|taxus", "cedar"), ("larch|larix|metasequoia|redwood|taxodium", "larch"),
    ("eastern white|pine, white|white pine|strobus", "whitepine"), ("pine|pinus", "pine"), ("cherry|prunus|cerasus|plum|almond|peach", "cherry"), ("apple|malus|crab", "crab"), ("sumac|rhus", "sumac"), ("beech|fagus|ironwood|ostrya", "beech")]
RULES = [(re.compile(a), ID[b]) for a, b in RULES]
C_RES, C_STREET, C_PARK, C_OAK, C_WET, C_IND, C_CEM = range(7)
def taxon(s):
    s = s.lower()
    for r, i in RULES:
        if r.search(s): return i
    return UNK
def species_of(t):
    i = taxon(" ".join(str(t.get(k, "")) for k in ("species", "genus", "taxon", "species:en", "genus:en")))
    return ID["spruce"] if i == UNK and t.get("leaf_type") == "needleleaved" else i

def street_trees():
    """-> x, z, dbh cm, taxon.  Current Street Tree Data (City of Toronto Open Data), read column by column in 100k chunks."""
    import sqlite3
    c = sqlite3.connect("file:" + str(RAW / "opendata/street-tree-data/Current_Street_Tree_Data_-_4326.gpkg") + "?mode=ro", uri=True); T = '"Current Street Tree Data - 4326"'
    m = {n: taxon(n or "") for (n,) in c.execute(f"select distinct SPECIES_COMMON_NAME from {T}")}; X, Z, D, S = [], [], [], []
    cur = c.execute(f"select substr(geom,-16), SPECIES_COMMON_NAME, TREE_SIZE_DBH from {T} where geom is not null")
    while q := cur.fetchmany(100000):
        p = np.frombuffer(b"".join(r[0] for r in q), "<f8").reshape(-1, 2); x, z = ll_to_local(p[:, 0], p[:, 1]); X.append(x); Z.append(z); D.append(np.array([r[2] or 0 for r in q], np.float32)); S.append(np.array([m[r[1]] for r in q], np.uint8))
    x, z, d, t = map(np.concatenate, (X, Z, D, S)); print("inventory", len(x), "unmapped", (t == UNK).sum(), dict(zip(TAXA, np.bincount(t, minlength=32)[:32].tolist())))
    _, first, ct = np.unique(np.round(np.c_[x, z], 1), axis=0, return_index=True, return_counts=True); first = first[ct <= 3]      # big stacks are address-centred, not positions
    return x[first], z[first], np.where(d[first] > 0, np.minimum(d[first], 160), 12), t[first]
def allometry(d): return 1.6 + 21 * (1 - np.exp(-.021 * d)), np.minimum(.75 + .105 * d, 9.5)      # height, crown radius (m) from DBH (cm)

def prep():
    """Split vector inputs into RAW/veg/<layer>/<tx>_<tz>.pkl, one layer at a time, so neither prep nor the workers ever hold the city."""
    import gc; t0 = time.time()
    def put(kind, g, val=None):
        (TMP / kind).mkdir(parents=True, exist_ok=True); g = np.asarray(g, dtype=object); b = shapely.bounds(g); ok = ~np.isnan(b[:, 0])
        a = [np.clip(np.floor((b[:, i] + s * PAD) / TILE), lo, hi) for i, s, lo, hi in ((0, -1, TX0, TX1 + 1), (1, -1, TZ0, TZ1 + 1), (2, 1, TX0 - 1, TX1), (3, 1, TZ0 - 1, TZ1))]; I, K = [], []
        nx, nz = a[2] - a[0] + 1, a[3] - a[1] + 1
        for i in np.flatnonzero(ok & (nx > 0) & (nz > 0)):
            for tx in range(int(a[0][i]), int(a[2][i]) + 1):
                for tz in range(int(a[1][i]), int(a[3][i]) + 1): I.append(i); K.append((tx - TX0) * 100 + tz - TZ0)
        I, K = np.array(I, int), np.array(K, int); o = np.argsort(K, kind="stable"); I, K = I[o], K[o]; ks, st = np.unique(K, return_index=True)
        for k, s, e in zip(ks, st, np.r_[st[1:], len(K)]):
            ii = I[s:e]; pickle.dump((shapely.to_wkb(g[ii]).tolist(), None if val is None else [val[i] for i in ii]), open(TMP / kind / f"{k // 100 + TX0}_{k % 100 + TZ0}.pkl", "wb"), 5)
        print(kind, len(g), round(time.time() - t0), flush=True); gc.collect()
    wait_for_memory(2.0)
    put("bld", wkb_to_local(overture("building", ["geometry"])["geometry"].to_pylist())); L = overture("land", ["geometry", "class", "source_tags"]); cl = np.array([c or "" for c in L["class"].to_pylist()])
    def pick(T, cl, names, cols=()): i = np.flatnonzero(np.isin(cl, names)); t = T.take(i); return wkb_to_local(t["geometry"].to_pylist()), [t[c].to_pylist() for c in cols]
    g, (tg,) = pick(L, cl, ["tree"], ["source_tags"]); put("tree", shapely.centroid(g), [species_of(dict(t or [])) for t in tg]); put("wood", pick(L, cl, ["wood", "forest"])[0]); g, (c,) = pick(L, cl, ["scrub", "shrubbery", "wetland", "beach"], ["class"]); put("scrub", g, c); del L, tg
    U = overture("land_use", ["geometry", "class", "names"]); put("use", wkb_to_local(U["geometry"].to_pylist()), [(c, (n or {}).get("primary")) for c, n in zip(U["class"].to_pylist(), U["names"].to_pylist())])
    U = overture("water", ["geometry", "class"]); put("water", wkb_to_local(U["geometry"].to_pylist()), U["class"].to_pylist())
    U = overture("infrastructure", ["geometry", "class"]); g, (c,) = pick(U, np.array([c or "" for c in U["class"].to_pylist()]), ["hedge", "power_line", "power_tower", "bridge", "pier", "storage_tank", "silo"], ["class"]); put("infra", g, c); del U; gc.collect()
    x, z, d, t = street_trees(); (TMP / "inv").mkdir(exist_ok=True); (TMP / "road").mkdir(exist_ok=True); kx, kz = np.floor(x / TILE), np.floor(z / TILE)
    for tx in range(TX0, TX1 + 1):
        for tz in range(TZ0, TZ1 + 1):
            k = np.flatnonzero((abs(x - (tx + .5) * TILE) < TILE / 2 + PAD) & (abs(z - (tz + .5) * TILE) < TILE / 2 + PAD)); mix = np.bincount(t[(abs(kx - tx) <= 1) & (abs(kz - tz) <= 1) & (t < 32)], minlength=32)
            pickle.dump((np.column_stack([x[k], z[k], d[k], t[k]]).astype(np.float64), mix), open(TMP / "inv" / f"{tx}_{tz}.pkl", "wb"), 5)
            B = (tx * TILE - PAD - 20, tz * TILE - PAD - 20, (tx + 1) * TILE + PAD + 20, (tz + 1) * TILE + PAD + 20); g, v = [], []
            for r in roads(B):
                xz, br, tu = r["xz"], r["bridge"], r["tunnel"]
                if tu.all(): continue
                e = (r["subtype"], r["cls"], r["sub"], r["width"]); allb = bool(br.all()); g.append(shapely.linestrings(xz)); v.append(e + (allb,))
                if br.any() and not allb: m = np.flatnonzero(br); g.append(shapely.linestrings(xz[max(0, m[0] - 1):m[-1] + 2])); v.append(e + (True,))
            pickle.dump((shapely.to_wkb(np.array(g, dtype=object)).tolist() if g else [], v), open(TMP / "road" / f"{tx}_{tz}.pkl", "wb"), 5)
    print("prep done", round(time.time() - t0), flush=True)
def vec(kind, tx, tz):
    p = TMP / kind / f"{tx}_{tz}.pkl"; return pickle.load(open(p, "rb")) if p.exists() else ([], None)

def disc(r):
    y, x = np.mgrid[-r:r + 1, -r:r + 1]; return x * x + y * y <= r * r + r * .6
class Rz:
    def __init__(s, tx, tz, n=N, pad=PAD, res=1.0): s.x0, s.z0, s.n = tx * TILE - pad, tz * TILE - pad, n; s.t = Affine(res, 0, s.x0, 0, res, s.z0)
    def __call__(s, geoms, all_touched=False):
        geoms = [g for g in geoms if g is not None and not g.is_empty]
        if not geoms: return np.zeros((s.n, s.n), bool)
        return features.rasterize(geoms, (s.n, s.n), transform=s.t, all_touched=all_touched, dtype=np.uint8).astype(bool)

def crowns(hs, m, lab):
    """steepest-ascent segmentation: every pixel climbs to a peak; minor peaks jump to the best pixel within reach"""
    H, W = hs.shape; best = hs.copy(); par = np.arange(H * W, dtype=np.int32).reshape(H, W); ids = par.copy()
    for dz in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dz or dx:
                a = np.s_[max(0, -dz):H - max(0, dz), max(0, -dx):W - max(0, dx)]; b = np.s_[max(0, dz):H - max(0, -dz), max(0, dx):W - max(0, -dx)]
                k = hs[b] > best[a]; best[a] = np.where(k, hs[b], best[a]); par[a] = np.where(k, ids[b], par[a])
    p = par.ravel(); f = hs.ravel(); mm = m.ravel(); r = np.flatnonzero((p == np.arange(H * W)) & (f > 2.2) & ~mm)
    z, x = r // W, r % W; bv = f[r].copy(); bi = r.copy()
    for dz in range(-4, 5):
        for dx in range(-4, 5):
            if dz * dz + dx * dx > 18: continue
            q = np.clip(z + dz, 0, H - 1) * W + np.clip(x + dx, 0, W - 1); k = f[q] > bv; bv[k] = f[q][k]; bi[k] = q[k]
    p[r] = bi
    for _ in range(14): p = p[p]
    ws = lab.ravel()[p].reshape(H, W); ws[hs < 2.2] = 0; return ws

def one(a):
    tx, tz = a
    try: return _one(tx, tz)
    except Exception as e:
        import traceback; traceback.print_exc(); return tx, tz, 0, 0, 0, None
def _one(tx, tz):
    core = CORE[0] <= tx <= CORE[1] and CORE[2] <= tz <= CORE[3]
    x0, z0 = tx * TILE - PAD, tz * TILE - PAD
    dsm, dtm = raster("dsm", x0, z0, x0 + N, z0 + N), raster("dtm", x0, z0, x0 + N, z0 + N)
    if np.isnan(dsm).all(): return tx, tz, 0, 0, 0, None
    def G(k): w, v = vec(k, tx, tz); return list(zip(shapely.from_wkb(np.array(w, dtype=object)), v or [None] * len(w))) if w else []
    R = Rz(tx, tz); road = G("road"); infra = G("infra"); use = G("use"); wood = G("wood"); water = G("water"); scrub = G("scrub")
    h = np.nan_to_num(dsm - np.where(np.isnan(dtm), dsm, dtm), nan=0.0); del dsm, dtm
    bg = [g for g, _ in G("bld")]; bld = R(bg, True); bld1 = nd.binary_dilation(bld, disc(1)); bld2 = nd.binary_dilation(bld, disc(2))
    deck = R([g.buffer(v[3] / 2 + 3) for g, v in road if v[4]] + [g.buffer(3) for g, v in infra if v in ("bridge", "pier", "storage_tank", "silo") and g.area > 0], True)
    rail = R([g.buffer(2.6) for g, v in road if v[0] == "rail" and v[1] not in ("tram", "subway", "light_rail")])
    fast = R([g.buffer(v[3] / 2 + 1) for g, v in road if v[1] in ("motorway", "trunk")])
    carr = R([g.buffer(v[3] / 2 + .4) for g, v in road if v[0] == "road" and v[1] not in ("footway", "path", "cycleway", "steps", "track", "bridleway", "pedestrian")])
    path = R([g.buffer(max(1.0, v[3] / 2)) for g, v in road if v[1] in ("footway", "path", "cycleway", "steps", "track", "bridleway", "pedestrian")], True)
    wat = R([g for g, v in water if g.area > 0 and v not in ("swimming_pool",)])
    pw = R([g.buffer(9) for g, v in infra if v == "power_line"] + [g.buffer(9) for g, v in infra if v == "power_tower"])
    # wires and poles are thin: opening removes them, trees survive
    op = nd.grey_opening(h, footprint=disc(2)); veg = np.where(bld1 | deck | rail | fast, 0, op); veg[(veg < 3) | (veg > 42)] = 0
    veg[pw & (nd.grey_opening(h, footprint=disc(4)) < 3)] = 0; veg[wat & ~nd.binary_dilation(~wat, disc(5))] = 0
    rough = nd.uniform_filter(np.abs(h - nd.median_filter(h, 3)), 5)
    s1, s2 = nd.gaussian_filter(veg, .9), nd.gaussian_filter(veg, 1.6); hs = np.where(s1 > 13, s2, s1); hs[veg == 0] = 0
    m = np.zeros(h.shape, bool)
    for lo, hi, w in ((3, 7, 2), (7, 13, 3), (13, 99, 4)): m |= (hs == nd.maximum_filter(hs, footprint=disc(w))) & (hs >= lo) & (hs < hi)
    lab, n = nd.label(m, np.ones((3, 3)))
    if n:
        pk = np.array(nd.center_of_mass(m, lab, np.arange(1, n + 1))).round().astype(int); ws = crowns(hs, m, lab)
        ph = nd.maximum(op, ws, np.arange(1, n + 1)); ph = np.where(np.isfinite(ph), ph, 0); ws[hs < .42 * np.r_[0, ph][ws]] = 0
        A = np.bincount(ws.ravel(), minlength=n + 1)[1:]; ro = nd.mean(rough, ws, np.arange(1, n + 1)); mean = nd.mean(veg, ws, np.arange(1, n + 1))
        rad = 1.12 * np.sqrt(np.maximum(A, 1) / np.pi); cut = nd.mean(nd.binary_dilation(bld2, disc(2)), ws, np.arange(1, n + 1)); rad = rad * (1 + .35 * np.nan_to_num(cut))
        flat = (mean / np.maximum(ph, .1) > .93) & (ro < .05) & (A > 14); bh = nd.maximum_filter(h * bld, 7)[pk[:, 0], pk[:, 1]]; edge = (cut > .7) & (ph > .75 * bh) & (bh > 9) & (A < 45)
        near = nd.binary_dilation(carr | fast, disc(5)) | nd.binary_dilation(rail, disc(12)); o3 = nd.grey_opening(h, footprint=disc(3)); wire = near[pk[:, 0], pk[:, 1]] & (o3[pk[:, 0], pk[:, 1]] < .55 * ph) & (A < 42)
        ok = (A >= 7) & ~wire & ~flat & ~edge & ~((ro < .03) & (A > 10)) & (ph >= 3.2); rad = np.clip(rad, .10 * ph + .5, .55 * ph + 1.2)
        T = np.column_stack([pk[:, 1] + .5, pk[:, 0] + .5, ph, rad])[ok]
        if DEBUG: print("maxima", n, "small", (A < 7).sum(), "flat", (flat & (A >= 7)).sum(), "smooth", ((ro < .03) & (A > 10)).sum(), "wire", wire.sum(), "low", (ph < 3.2).sum(), "kept", len(T)); globals()["DBG"] = dict(pk=pk, A=A, flat=flat, ro=ro, ph=ph, mean=mean, rad=rad, ok=ok, veg=veg, h=h, ws=ws, cut=cut)
    else: T = np.zeros((0, 4)); ws = np.zeros(h.shape, np.int32)
    # keep trunks out of carriageways, buildings, rails, water
    forb = carr | bld1 | rail | fast | (wat & (h < 3)) | deck; forb_p = forb | path
    def push(P, mask, lim):
        i = np.clip(P[:, 1].astype(int), 0, N - 1), np.clip(P[:, 0].astype(int), 0, N - 1); inside = mask[i]; d, ix = nd.distance_transform_edt(nd.binary_dilation(mask, disc(1)), return_indices=True)
        q = np.column_stack([ix[1][i] + .5, ix[0][i] + .5]); dd = d[i]; P = P.copy(); P[inside, :2] = q[inside]; return P, ~inside | (dd <= lim)
    if len(T): T, k = push(T, forb, np.maximum(3.0, 1.1 * T[:, 3])); T = T[k]
    if DEBUG: print('after push', len(T))
    from scipy.spatial import cKDTree
    tag = np.full(len(T), UNK); inv, mix = vec("inv", tx, tz); nm = na = 0
    if len(inv):
        inv = inv[np.argsort(-inv[:, 2])]; ah, ar = allometry(inv[:, 2]); used = np.zeros(len(T), bool); tr = cKDTree(T[:, :2]) if len(T) else None; add = []
        for (px, pz, d, t), eh, er in zip(inv - [x0, z0, 0, 0], ah, ar):
            i, j = int(np.floor(pz)), int(np.floor(px))
            if not (0 <= i < N and 0 <= j < N) or bld[i, j]: continue
            if tr is not None:
                c = [q for q in tr.query_ball_point((px, pz), max(3.0, er)) if not used[q] and np.hypot(T[q, 0] - px, T[q, 1] - pz) < max(2.8, .8 * T[q, 3]) and T[q, 2] < 2.1 * eh + 1]
                if c:
                    q = min(c, key=lambda q: np.hypot(T[q, 0] - px, T[q, 1] - pz) / T[q, 3]); used[q] = True; tag[q] = t; T[q, :2] = px, pz; T[q, 3] = .65 * T[q, 3] + .35 * er; nm += 1; continue
            top = veg[max(0, i - 2):i + 3, max(0, j - 2):j + 3].max()
            if d >= 22 and top < 3: continue              # gone since, or misplaced
            add.append((px, pz, min(eh, max(top, 5.5)) if top > 3 else eh, er if d < 22 else .8 * er, t))
        if add: add = np.array(add); na = len(add); T = np.vstack([T, add[:, :4]]); tag = np.r_[tag, add[:, 4]].astype(int); T, k = push(T, forb, np.full(len(T), 3.5)); T, tag = T[k], tag[k]
    O = G("tree")
    if O:
        tr = cKDTree(T[:, :2]) if len(T) else None; add = []
        for g, sp in O:
            px, pz = g.x - x0, g.y - z0
            if not (0 <= px < N and 0 <= pz < N): continue
            if tr is not None:
                d, j = tr.query((px, pz))
                if d < max(2.4, .6 * T[j, 3]): tag[j] = sp if tag[j] == UNK else tag[j]; continue
            if bld[int(pz), int(px)]: continue
            hh = veg[max(0, int(pz) - 1):int(pz) + 2, max(0, int(px) - 1):int(px) + 2].max(); hh = hh if 3 < hh < 30 else 4.5 + 2.2 * ((px * 7.13 + pz * 3.7) % 1); add.append((px, pz, hh, .26 * hh + .5, sp))
        if add: add = np.array(add); T = np.vstack([T, add[:, :4]]); tag = np.r_[tag, add[:, 4]].astype(int); T, k = push(T, forb, np.full(len(T), 3.0)); T, tag = T[k], tag[k]
    if DEBUG: print("inventory in tile", len(inv), "matched", nm, "added", na, "total", len(T), "tagged", (tag != UNK).sum())
    # closed forest -> 8 m grid
    cov = nd.uniform_filter((veg > 4).astype(np.float32), 25); wd = R([g for g, _ in wood]); fo = (cov > .84) | ((cov > .62) & wd); fo = nd.binary_opening(fo, disc(4)); l, k = nd.label(fo)
    if k: sz = np.bincount(l.ravel()); sz[0] = 0; fo = (sz > 2500)[l]
    I = slice(PAD, PAD + TILE); C = lambda a, s: a[I, I].reshape(TILE // s, s, TILE // s, s).swapaxes(1, 2)
    fc = C(fo, 8).mean((2, 3)) > .5; e8 = 1 - .035 * np.abs(np.arange(TILE + 2 * PAD) % 8 - 3.5); v8 = C(np.where(forb_p, 0, hs) * e8[None] * e8[:, None], 8).reshape(128, 128, 64); q = C(hs, 8).reshape(128, 128, 64).max(2); ij = v8.argmax(2); has = v8.max(2) > 2.5
    fh = np.where(fc & has & (q > 3.5), np.clip(q.round(), 4, 40), 0).astype(np.uint8); fp = np.where(fh > 0, ij, 0).astype(np.uint8)
    # context, 32 m
    cx = np.zeros((N, N), np.uint8); name = lambda v: (v[1] or "").lower()
    big = R([g.buffer(16) for g, v in road if v[1] in ("primary", "secondary", "tertiary")])
    down = nd.uniform_filter((h > 25).astype(np.float32) * bld, 201); cx[big] = C_STREET; cx[down > .035] = C_STREET
    for cl, code in ((("industrial", "commercial", "retail", "railway", "brownfield", "construction", "works"), C_IND), (("park", "recreation_ground", "golf_course", "fairway", "rough", "dog_park", "university", "college", "school", "hospital"), C_PARK), (("cemetery", "grave_yard"), C_CEM)):
        cx[R([g for g, v in use if v[0] in cl and g.area > 0])] = code
    cx[nd.binary_dilation(R([g.buffer(14) for g, v in water if v in ("stream", "river", "pond", "lake", "canal", "wetland")] + [g for g, v in scrub if v in ("wetland", "beach")]), disc(8)) & (cx != C_STREET)] = C_WET
    isl = R([shapely.box(-2600, 1150, 3600, 3700)]); cx[isl & (cx != C_STREET)] = C_WET
    cx[R([g for g, v in use if "high park" in name(v)] + ([shapely.box(-6050, -1200, -4900, 1100)] if tx in (-6, -5) and tz in (-2, -1, 0, 1) else []))] = C_OAK
    cg = np.array([[np.bincount(b.ravel(), minlength=9).argmax() for b in row] for row in C(cx, 32)], np.uint8)
    # drop points in forest cells, crop, thin
    if len(T):
        T[:, 0] -= PAD; T[:, 1] -= PAD; k = (T[:, 0] >= 0) & (T[:, 0] < TILE) & (T[:, 1] >= 0) & (T[:, 1] < TILE); T, tag = T[k], tag[k]
        k = (fh[(T[:, 1] // 8).astype(int), (T[:, 0] // 8).astype(int)] == 0) | (tag != UNK); T, tag = T[k], tag[k]; fh[(T[:, 1] // 8).astype(int), (T[:, 0] // 8).astype(int)] = 0; fp[fh == 0] = 0
        if not core and len(T):       # suburbs: drop saplings swallowed by a bigger neighbour, then cap
            o = np.argsort(-T[:, 2] * T[:, 3] - 60 * (tag != UNK)); T, tag = T[o], tag[o]; tr = cKDTree(T[:, :2]); keep = np.ones(len(T), bool)
            for i, j in tr.query_pairs(5.0, output_type="ndarray"):
                a, b = min(i, j), max(i, j)
                if keep[a] and keep[b] and T[b, 3] < 3.2 and tag[b] == UNK and np.hypot(*(T[a, :2] - T[b, :2])) < .75 * T[a, 3] + .5: keep[b] = False
            T, tag = T[keep], tag[keep]; cap = 4600; T, tag = T[:cap], tag[:cap]
    s = 4 if core else 1 if len(T) > 1500 else 2
    qx = np.clip((T[:, 0] * s).astype(int), 0, TILE * s - 1); qz = np.clip((T[:, 1] * s).astype(int), 0, TILE * s - 1); cw = 32 * s; cell = qz // cw * 32 + qx // cw
    # inside a cell sort by height: cheap and gives gzip small deltas
    hq = np.clip((T[:, 2] * 2).round(), 5, 90).astype(int); o = np.lexsort((qx % cw, -hq, cell)); cell, qx, qz, hq, tag = cell[o], qx[o], qz[o], hq[o], tag[o]; rq = np.clip((T[o, 3] * 2).round(), 2, 30).astype(np.uint8)
    cnt = np.bincount(cell, minlength=1024); assert cnt.max(initial=0) < 256; mix = np.ceil(mix / max(1, mix.max()) * 255).astype(np.uint8)
    write_gz(OUT / f"{tx}_{tz}.bin", pack_arrays({"s": s, "n": int(len(T))}, {"cnt": cnt.astype(np.uint8), "x": (qx % cw).astype(np.uint8), "z": (qz % cw).astype(np.uint8), "h": hq.astype(np.uint8), "r": rq,
        "sp": tag.astype(np.uint8), "mix": mix, "fh": np.diff(fh.astype(np.int16), axis=1, prepend=0).astype(np.int8) if (fh > 0).any() else np.zeros(0, np.int8), "fp": fp[fh > 0], "cx": cg}))
    # 64 m far cells: canopy cover fraction + mean height
    vv = C(veg, 64); c64 = (vv > 0).mean((2, 3)); h64 = np.where(c64 > .01, (vv.sum((2, 3)) / np.maximum((vv > 0).sum((2, 3)), 1)), 0)
    return tx, tz, len(T), int((fh > 0).sum()), os.path.getsize(OUT / f"{tx}_{tz}.bin"), (np.clip(c64 * 255, 0, 255).astype(np.uint8), np.clip(h64 * 6, 0, 255).astype(np.uint8))

def read_tile(tx, tz):
    p = OUT / f"{tx}_{tz}.bin"
    if not p.exists(): return None
    b = gzip.decompress(p.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); D = {"u8": np.uint8, "i8": np.int8, "u16": np.uint16}
    return {"meta": h["meta"], **{k: np.frombuffer(b, D[t], c, 4 + n + o) for k, (t, o, c) in h["arrays"].items()}}
def far():
    """64 m canopy cover + mean height for the whole city, derived from the finished tiles."""
    W, H = (TX1 - TX0 + 1) * 16, (TZ1 - TZ0 + 1) * 16; fc, fh = np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8); tot = np.zeros(3, int)
    for tx in range(TX0, TX1 + 1):
        for tz in range(TZ0, TZ1 + 1):
            a = read_tile(tx, tz)
            if a is None: continue
            cell = np.repeat(np.arange(1024), a["cnt"]); k = (cell // 32 // 2) * 16 + cell % 32 // 2; r, h = a["r"] / 2, a["h"] / 2; A = np.bincount(k, np.pi * r * r, 256); V = np.bincount(k, np.pi * r * r * h, 256)
            if a["fh"].size: f = np.cumsum(a["fh"].reshape(128, 128).astype(int), 1).reshape(16, 8, 16, 8); A += 64. * (f > 0).sum((1, 3)).ravel(); V += 64. * f.sum((1, 3)).ravel()
            s = np.s_[(tz - TZ0) * 16:(tz - TZ0) * 16 + 16, (tx - TX0) * 16:(tx - TX0) * 16 + 16]; fc[s] = np.clip(A / 4096 * 255, 0, 255).reshape(16, 16); fh[s] = np.clip(V / np.maximum(A, 1) * 6, 0, 255).reshape(16, 16); tot += (a["meta"]["n"], a["fp"].size, os.path.getsize(OUT / f"{tx}_{tz}.bin"))
    write_gz(OUT / "far.bin", pack_arrays({"w": W, "hgt": H, "x0": TX0 * TILE, "z0": TZ0 * TILE, "step": 64}, {"c": fc >> 3, "h": fh >> 2})); print("far", tot, os.path.getsize(OUT / "far.bin"))

if __name__ == "__main__":
    os.nice(5); OUT.mkdir(parents=True, exist_ok=True); a = sys.argv[1:]
    if a == ["prep"]: prep(); sys.exit()
    if a == ["far"]: far(); sys.exit()
    if a and a[0] not in ("core", "all", "resume"): T = [(int(a[i]), int(a[i + 1])) for i in range(0, len(a), 2)]
    else:
        T = [(x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1)]; T.sort(key=lambda t: max(abs(t[0]), abs(t[1] + 2)))
        if a and a[0] == "core": T = [t for t in T if CORE[0] <= t[0] <= CORE[1] and CORE[2] <= t[1] <= CORE[3]]
        if a and a[0] == "resume": T = [t for t in T if not (OUT / f"{t[0]}_{t[1]}.bin").exists()]
    t0 = time.time(); tot = np.zeros(3); wait_for_memory(2.0)
    with ProcessPoolExecutor(2 if len(T) > 1 else 1) as ex:
        for i, r in enumerate(ex.map(one, T)):
            tot += r[2:5]
            if len(T) < 12 or i % 40 == 0: print(i, "/", len(T), r[:5], "tot", tot, round(time.time() - t0), flush=True)
    print("done", tot, round(time.time() - t0)); far()
    import subprocess; from pathlib import Path; subprocess.run(["node", str(Path(__file__).with_name("clear_track_objects.mjs"))], check=True)      # nothing in the way of streetcars, trains and cars
