"""Overture water + lidar -> public/data/water/
  mask.bin        far 256 m lake SDF, mid 16 m SDF + shore softness, 64 m directional fetch + turbidity
  t_<tx>_<tz>.bin per tile: 2 m lake SDF (coastal tiles), elevated water mesh (rivers, ponds, pools), creek centrelines
  far.bin         one simplified city-wide mesh of elevated water for the view from the air
  index.json      which tiles exist, fountains
Usage: python3 build_water.py [mask|tiles|boats|all]"""
import json, sys, pickle, warnings
from concurrent.futures import ProcessPoolExecutor
import cv2, shapely
from scipy import ndimage as nd
from common import *
warnings.filterwarnings("ignore")
OUT = DATA / "water"; CACHE = RAW / "water_cache.pkl"
RIV = {"river", "stream", "canal", "drain", "ditch", "fish_pass"}
KIND = {"river": 0, "pond": 1, "pool": 2, "basin": 3, "waste": 4}

def polys(g):
    g = shapely.make_valid(g) if not shapely.is_valid(g) else g
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > .5]

def fill(img, ps, x0, z0, s, val=1):
    """rasterise polygons (even-odd holes) with 1/16 px sub-pixel edges; pixel (i,j) centre = x0+(i+.5)s"""
    for p in ps:
        rings = [np.round((np.asarray(r.coords)[:, :2] - [x0, z0]) / s * 16 - 8).astype(np.int32) for r in [p.exterior, *p.interiors]]
        cv2.fillPoly(img, rings, val, lineType=cv2.LINE_8, shift=4)
    return img

def poly_dtm(p, pad=0):
    x0, z0, x1, z1 = [int(np.floor(v)) - 1 for v in p.bounds[:2]] + [int(np.ceil(v)) + 1 for v in p.bounds[2:]]
    a = raster("dtm", x0, z0, x1, z1); m = np.zeros(a.shape, np.uint8); fill(m, [p], x0, z0, 1.0); v = a[(m > 0) & ~np.isnan(a)]
    return v

def prep():
    if CACHE.exists() and "--fresh" not in sys.argv: return pickle.load(open(CACHE, "rb"))
    B = (TX0 * TILE - 300, TZ0 * TILE - 300, (TX1 + 1) * TILE + 300, (TZ1 + 1) * TILE + 300); box = shapely.box(*B)
    t = overture("water"); g = wkb_to_local(t["geometry"].to_pylist()); cls = t["class"].to_pylist(); nm = t["names"].to_pylist(); tags = t["source_tags"].to_pylist(); lvl = t["level"].to_pylist()
    lake = None; P = []; L = []
    for i, geom in enumerate(g):
        if geom.is_empty: continue
        n = (nm[i] or {}).get("primary"); tg = dict(tags[i] or [])
        if n == "Lake Ontario" and geom.area > 1e9: lake = shapely.make_valid(geom); continue
        if n == "Lake Huron" or not shapely.intersects(box, geom): continue
        if geom.geom_type in ("Polygon", "MultiPolygon"):
            for p in polys(shapely.intersection(shapely.make_valid(geom), box)):
                if p.area < 4 or tg.get("covered") == "yes" or tg.get("tunnel") or tg.get("location") == "underground": continue
                P.append(dict(p=p, cls=cls[i], name=n, tags=tg))
        elif geom.geom_type == "LineString" and cls[i] in RIV | {"canal"}:
            L.append(dict(l=shapely.force_2d(shapely.intersection(geom, box)), cls=cls[i], name=n, tun=bool(tg.get("tunnel") and tg.get("tunnel") != "no") or (lvl[i] or 0) < 0 or tg.get("covered") == "yes", inter=tg.get("intermittent") == "yes"))
    print(len(P), "polys", len(L), "lines")
    near = shapely.box(TX0 * TILE - 3000, TZ0 * TILE - 3000, (TX1 + 1) * TILE + 3000, (TZ1 + 1) * TILE + 40000)
    lakeN = shapely.intersection(lake, near)
    # polygons joined to the lake at lake level
    tree = shapely.STRtree([q["p"] for q in P]); inl = set(); front = [lakeN]
    med = {}
    while front:
        nxt = []
        for f in front:
            for j in tree.query(shapely.buffer(f, 1.0), predicate="intersects"):
                j = int(j)
                if j in inl or P[j]["cls"] in ("swimming_pool", "wastewater"): continue
                if j not in med: v = poly_dtm(P[j]["p"]); med[j] = np.percentile(v, 60) if len(v) else 0
                lim = 1.9 if P[j]["p"].bounds[0] > -1500 and P[j]["p"].bounds[2] < 5200 and P[j]["cls"] != "river" else 0.9
                if med[j] < lim: inl.add(j); nxt.append(P[j]["p"])
        front = nxt
    print("lake level:", [(P[j]["name"], P[j]["cls"], round(P[j]["p"].area), round(float(med[j]), 2)) for j in sorted(inl, key=lambda j: -P[j]["p"].area)[:40]])
    LK = [q for g0 in [lakeN] for q in polys(g0)] + [P[j]["p"] for j in inl]; E = [q for j, q in enumerate(P) if j not in inl]
    bt = overture("building", columns=["geometry"]); bg = wkb_to_local(bt["geometry"].to_pylist()); btree = shapely.STRtree(bg); keep = []
    for q in E:
        p = q["p"]; c = q["cls"]; v = poly_dtm(p)
        if not len(v): continue
        k = "river" if c in RIV or c == "oxbow" else "pool" if c in ("swimming_pool", "reflecting_pool") else "waste" if c == "wastewater" else "basin" if c in ("basin", "reservoir") and p.area < 4000 else "pond"
        if k == "pond" and p.area > 3000 and np.percentile(v, 85) - np.percentile(v, 15) > 2.0 and p.area / max(1, p.length) ** 2 < 0.02: k = "river"
        if k == "pool" and len(btree.query(p.centroid, predicate="within")): continue
        q["kind"] = k; q["y"] = float(np.percentile(v, 50 if k in ("pool", "waste") else 22)); keep.append(q)
    o = dict(lake=lake, LK=LK, E=keep, L=L); pickle.dump(o, open(CACHE, "wb")); print("elevated", len(keep)); return o

def dl(a): a = a.astype(np.uint8); return np.diff(a, axis=1, prepend=np.zeros_like(a[:, :1]))
def enc_sdf(d, r): return np.clip(np.round(128 + d / r * 127), 0, 255).astype(np.uint8)

def mask(o):
    # far: 256 m, 1024^2, centred on origin
    s = 32; N = 8192; X0 = -N * s // 2; m = fill(np.zeros((N, N), np.uint8), polys(o["lake"]), X0, X0, s)
    sd = cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5); far = cv2.resize(sd * s, (1024, 1024), interpolation=cv2.INTER_AREA)
    farm = cv2.resize(m.astype(np.float32), (2048, 2048), interpolation=cv2.INTER_AREA)        # 128 m
    # mid: 4 m raster -> 16 m
    mx0, mz0, W, H = -22016, -18432, 2816, 1664; s = 4
    M = fill(np.zeros((H * 4, W * 4), np.uint8), o["LK"], mx0, mz0, s)
    sd = (cv2.distanceTransform(M, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - M, cv2.DIST_L2, 5)) * s
    mid = cv2.resize(sd, (W, H), interpolation=cv2.INTER_AREA); e = np.sign(mid) * np.sqrt(np.abs(np.clip(mid, -400, 400)) / 400)
    # shore softness: how gently the land rises within 12 m of the shore (beach 1, dock wall 0)
    soft = np.zeros((H, W), np.float32); wt = np.zeros((H, W), np.float32)
    for tz in range(-18, 5):
        for tx in range(-22, 22):
            j0, i0 = (tz * TILE - mz0) // 4, (tx * TILE - mx0) // 4; S = sd[max(0, j0):j0 + 256, i0:i0 + 256]
            if S.shape != (256, 256) or not ((S > -14) & (S < 0)).any(): continue
            a = raster("dtm", tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE); a = np.nan_to_num(a, nan=0.4); a = a.reshape(256, 4, 256, 4).mean((1, 3))
            b = (S > -9) & (S < -3); h = np.clip(1.0 - (a - 0.45) / 0.9, 0, 1) * b
            soft[j0 // 4:j0 // 4 + 64, i0 // 4:i0 // 4 + 64] += h.reshape(64, 4, 64, 4).sum((1, 3)); wt[j0 // 4:j0 // 4 + 64, i0 // 4:i0 // 4 + 64] += b.reshape(64, 4, 64, 4).sum((1, 3))
    sg = 1.6; S = nd.gaussian_filter(soft, sg) + 1e-6 * 0.3; WW = nd.gaussian_filter(wt, sg) + 1e-6; near = nd.distance_transform_edt(wt == 0, return_distances=False, return_indices=True); soft = (S / WW)[tuple(near)]; soft = nd.gaussian_filter(soft, 1.5)
    # real beaches from land polygons
    t = overture("land", columns=["class", "geometry"]); bc = [i for i, c in enumerate(t["class"].to_pylist()) if c in ("beach", "sand", "shingle")]; bg = wkb_to_local(t["geometry"].take(bc).to_pylist())
    bm = np.zeros((H, W), np.uint8)
    for x in bg:
        if x.geom_type in ("Polygon", "MultiPolygon"): fill(bm, polys(x), mx0, mz0, 16, 255)
    bm = nd.gaussian_filter(nd.maximum_filter(bm.astype(np.float32) / 255, 5), 1.5); soft = np.maximum(soft * 0.75, bm)
    # 64 m: fetch for wind from N,E,S,W (metres, log coded) + turbidity
    fw, fh = 704, 416; cx = mx0 + (np.arange(fw) + .5) * 64; cz = mz0 + (np.arange(fh) + .5) * 64; CX, CZ = np.meshgrid(cx, cz)
    def water(x, z):
        i = (x - mx0) / 16; j = (z - mz0) / 16; ins = (i >= 0) & (i < W - 1) & (j >= 0) & (j < H - 1)
        a = mid[np.clip(j, 0, H - 1).astype(int), np.clip(i, 0, W - 1).astype(int)] > -4
        f = farm[np.clip((z + 131072) / 128, 0, 2047).astype(int), np.clip((x + 131072) / 128, 0, 2047).astype(int)] > .5
        return np.where(ins, a, f)
    F = np.zeros((16, fh, fw), np.float32)
    for k in range(16):
        th = k / 16 * 2 * np.pi; dx, dz = np.sin(th), -np.cos(th); r = 12.0; al = np.ones((fh, fw), bool)
        while r < 40000:
            al &= water(CX + dx * r, CZ + dz * r); F[k][al] = r; r *= 1.16 if r > 80 else 1.35
    Q = np.zeros((fh, fw, 4), np.float32)
    for q in range(4):
        w = np.array([max(0, np.cos((k / 16 - q / 4) * 2 * np.pi)) ** 2 for k in range(16)]); Q[..., q] = np.tensordot(w / w.sum(), F, 1)
    Q = np.stack([nd.gaussian_filter(Q[..., q], 0.7) for q in range(4)], -1); fetch = np.clip(np.log2(np.maximum(Q, 8) / 8) / 12.5 * 255, 0, 255).round().astype(np.uint8)
    tur = np.zeros((fh, fw), np.float32)
    for x, z, r, a in [(2150, 10, 700, .8), (2420, -360, 500, .9), (2700, -500, 900, .8), (-7300, 1700, 1100, .85), (20741, -17914 + 600, 700, .7), (19276, -14184 + 500, 500, .6), (-13000, 6600, 600, .6), (4000, -400, 900, .5)]: tur = np.maximum(tur, a * np.exp(-((CX - x) ** 2 + (CZ - z) ** 2) / (2 * r * r)))
    mf = Q.mean(-1); tur = np.maximum(tur, np.clip(1 - mf / 260, 0, 1) * .75); tur = nd.gaussian_filter(tur, 1)
    write_gz(OUT / "mask.bin", pack_arrays(dict(far=dict(n=1024, x0=-131072, step=256, r=4000), mid=dict(w=W, h=H, x0=mx0, z0=mz0, step=16, r=400), low=dict(w=fw, h=fh, x0=mx0, z0=mz0, step=64)),
        dict(far=dl(enc_sdf(far, 4000)), sdf=dl(np.clip(np.round(128 + e * 127), 0, 255).astype(np.uint8)), soft=dl((np.clip(soft, 0, 1) * 15).round().astype(np.uint8)), fetch=dl(fetch), turb=dl((tur * 63).round().astype(np.uint8)))))
    print("mask", (OUT / "mask.bin").stat().st_size)

_o = None
def _init():
    global _o, _tL, _tE, _tC
    _o = pickle.load(open(CACHE, "rb")); _tL = shapely.STRtree(_o["LK"]); _tE = shapely.STRtree([q["p"] for q in _o["E"]]); _tC = shapely.STRtree([q["l"] for q in _o["L"]])

def river_level(x0, z0, x1, z1, ps, M=56):
    """continuous water level over river polygons (1 m raster): local minimum of the DTM, smoothed along the channel"""
    X0, Z0 = int(x0) - M, int(z0) - M; a = raster("dtm", X0, Z0, int(x1) + M, int(z1) + M); m = fill(np.zeros(a.shape, np.uint8), ps, X0, Z0, 1.0) > 0; ok = m & ~np.isnan(a)
    if not ok.any(): return None
    b = np.where(ok, a, 1e3).astype(np.float32); b = cv2.erode(b, np.ones((9, 9), np.uint8)); b = np.where(ok & (b < 900), b, np.nan); ok = ~np.isnan(b); v = np.where(ok, b, 0).astype(np.float32)
    W = cv2.GaussianBlur(ok.astype(np.float32), (0, 0), 14) + 1e-7; L = cv2.GaussianBlur(v, (0, 0), 14) / W
    miss = W < 1e-4
    if miss.any(): i = nd.distance_transform_edt(miss, return_distances=False, return_indices=True); L = L[tuple(i)]
    gz, gx = np.gradient(L); sl = np.hypot(gx, gz) * m
    # local (unsmoothed) drop picks out weirs and riffles
    s2 = cv2.GaussianBlur(np.where(ok, v, L).astype(np.float32), (0, 0), 3); g2 = np.hypot(*np.gradient(s2)) * m
    L = np.where(L < 0.6, 0, np.where(L < 1.2, (L - .6) * 2, L)); return X0, Z0, L, sl, g2

def smp(R, k, x, z): return nd.map_coordinates(R[k], [z - R[1] - .5, x - R[0] - .5], order=1, mode="nearest")

def tri_cells(p, x0, z0, x1, z1, s, seg=12):
    """triangulate polygon p clipped to a tile on an s-metre grid -> (V xy, I)"""
    p = shapely.intersection(p, shapely.box(x0, z0, x1, z1)); V, I, key = [], [], {}
    def vid(x, z):
        k = (round(x * 50), round(z * 50))
        if k not in key: key[k] = len(V); V.append((k[0] / 50, k[1] / 50))
        return key[k]
    for q in polys(p) if not p.is_empty else []:
        if q.area < 1: continue
        q = shapely.segmentize(q, seg); shapely.prepare(q); a, b, c, d = q.bounds; I0, I1, J0, J1 = int(np.floor(a / s)), int(np.ceil(c / s)), int(np.floor(b / s)), int(np.ceil(d / s))
        ii, jj = np.meshgrid(np.arange(I0, I1), np.arange(J0, J1)); ii, jj = ii.ravel(), jj.ravel(); bx = shapely.box(ii * s, jj * s, (ii + 1) * s, (jj + 1) * s); hit = shapely.intersects(q, bx); ii, jj, bx = ii[hit], jj[hit], bx[hit]; full = shapely.contains(q, bx)
        for i, j in zip(ii[full], jj[full]):
            A, B, C, D = vid(i * s, j * s), vid(i * s + s, j * s), vid(i * s + s, j * s + s), vid(i * s, j * s + s); I.extend((A, C, B, A, D, C))
        for r in shapely.intersection(q, bx[~full]):
            for w in polys(r):
                for t in shapely.get_parts(shapely.constrained_delaunay_triangles(w)):
                    c = shapely.get_coordinates(t)[:3]
                    if (c[1, 0] - c[0, 0]) * (c[2, 1] - c[0, 1]) - (c[1, 1] - c[0, 1]) * (c[2, 0] - c[0, 0]) > 0: c = c[::-1]
                    u = [vid(*x) for x in c]
                    if len(set(u)) == 3: I.extend(u)
    return np.array(V, np.float64).reshape(-1, 2), np.array(I, np.int64)

def mesh_for(q, x0, z0, x1, z1, s, R, far=False):
    p = q["p"]; k = q["kind"]
    if far: p = shapely.simplify(p, 1.5)
    ps = shapely.buffer(p, 0 if k in ("pool", "waste") or far else 0.5, join_style="mitre", quad_segs=2)
    V, I = tri_cells(ps, x0, z0, x1, z1, s, 40 if far else 12)
    if not len(I): return None
    pt = shapely.points(V); sd = shapely.distance(shapely.boundary(p), pt); sd = np.where(shapely.contains(p, pt), sd, 0)
    fx = np.zeros(len(V)); fz = np.zeros(len(V)); foam = np.zeros(len(V))
    if k == "river" and R is not None:
        y = smp(R, 2, V[:, 0], V[:, 1]); sl = smp(R, 3, V[:, 0], V[:, 1]); g2 = smp(R, 4, V[:, 0], V[:, 1]); near = [i for i in _tC.query(shapely.box(x0 - 80, z0 - 80, x1 + 80, z1 + 80)) if not _o["L"][i]["tun"]]
        if near:
            ls = [_o["L"][i]["l"] for i in near]; T = shapely.STRtree(ls); j = T.nearest(pt); ln = np.array(ls, object)[j]; d = shapely.line_locate_point(ln, pt); a = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.maximum(d - 5, 0))); b = shapely.get_coordinates(shapely.line_interpolate_point(ln, d + 5)); t = b - a; n = np.hypot(*t.T) + 1e-6
            sp = np.clip(.12 + 9 * np.sqrt(np.clip(sl, 0, .05)), .05, 1.9) * np.clip(.35 + sd / 5, .35, 1); fx, fz = t[:, 0] / n * sp, t[:, 1] / n * sp
        foam = np.clip((g2 - .045) / .16, 0, 1)
        # cells wholly at lake level belong to the lake surface
        lk = (y <= 0.001); f = I.reshape(-1, 3); f = f[~lk[f].all(1)]; I = f.ravel()
        if not len(I): return None
    else: y = np.full(len(V), max(0.02, q["y"] - (0.12 if k in ("pool",) else 0)))
    u, I = np.unique(I, return_inverse=True)
    return V[u], y[u], sd[u], fx[u], fz[u], foam[u], np.full(len(u), KIND[k]), I

def cat(ms):
    ms = [m for m in ms if m]
    if not ms: return None
    off = np.cumsum([0] + [len(m[0]) for m in ms]); return [np.concatenate([m[i] for m in ms]) for i in range(7)] + [np.concatenate([m[7] + o for m, o in zip(ms, off)])]

def pack_mesh(m, x0, z0):
    V, y, sd, fx, fz, foam, kd, I = m; base = float(np.floor(y.min())); T = I.astype(np.int32)
    return dict(ybase=base), dict(x=np.round((V[:, 0] - x0) * 50).astype(np.uint16), z=np.round((V[:, 1] - z0) * 50).astype(np.uint16), y=np.round((y - base) * 200).astype(np.uint16), sd=np.clip(np.round(sd * 8), 0, 255).astype(np.uint8), fx=np.round(np.clip(fx / 2, -1, 1) * 127).astype(np.int8), fz=np.round(np.clip(fz / 2, -1, 1) * 127).astype(np.int8), foam=np.round(foam * 255).astype(np.uint8), kind=kd.astype(np.uint8), idx=(T.astype(np.uint16) if len(V) < 65536 else T.astype(np.uint32)))

def tile(t):
    tx, tz = t; x0, z0 = tx * TILE, tz * TILE; x1, z1 = x0 + TILE, z0 + TILE; bx = shapely.box(x0, z0, x1, z1); meta, arr = {}, {}
    E = [_o["E"][i] for i in _tE.query(bx, predicate="intersects")]; Em = [_o["E"][i] for i in _tE.query(shapely.buffer(bx, 60))]; riv = [q["p"] for q in Em if q["kind"] == "river"]; R = None
    if any(q["kind"] == "river" for q in E): R = river_level(x0, z0, x1, z1, riv)
    LKi = _tL.query(shapely.buffer(bx, 40), predicate="intersects")
    if len(LKi):
        PAD = 48; s = .5; n = int((TILE + 2 * PAD) / s); m = np.zeros((n, n), np.uint8); clip = shapely.box(x0 - PAD - 8, z0 - PAD - 8, x1 + PAD + 8, z1 + PAD + 8)
        geo = [p for i in LKi for p in polys(shapely.intersection(_o["LK"][i], clip))]; fill(m, geo, x0 - PAD, z0 - PAD, s)
        if R is not None:   # low river reaches continue the lake
            r = np.zeros((n, n), np.uint8); fill(r, [p for q in riv for p in polys(shapely.intersection(q, clip))], x0 - PAD, z0 - PAD, s); L = cv2.resize(R[2].astype(np.float32), None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR); o = int((56 - PAD) / s); m |= r & (L[o:o + n, o:o + n] < .8)
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))          # hairline gaps between adjoining polygons
        if m.any() and not m.all():
            sd = (cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)); sd -= np.sign(sd) * .5; sd *= s
            c = (np.arange(514) - .5) * 2 + PAD; ii = np.round(c / s).astype(int); S = (sd[np.ix_(ii, ii)] + sd[np.ix_(ii - 1, ii)] + sd[np.ix_(ii, ii - 1)] + sd[np.ix_(ii - 1, ii - 1)]) / 4
            if (S[1:-1, 1:-1] > -14).any() and (S < 14).any(): meta["sdf"] = 1; arr["sdf"] = dl(enc_sdf(S, 16))
    m = cat([mesh_for(q, x0, z0, x1, z1, 8 if q["p"].area < 40000 or q["kind"] == "river" else 16, R) for q in E])
    if m: a, b = pack_mesh(m, x0, z0); meta.update(a); arr.update(b)
    # creeks: centreline snapped to the thalweg
    cr = []; tun = [_o["E"][i]["p"] for i in _tE.query(bx)] + [_o["LK"][i] for i in LKi]; U = shapely.union_all([shapely.intersection(shapely.make_valid(p), shapely.buffer(bx, 20)) for p in tun]) if tun else None; D = None
    for i in _tC.query(bx, predicate="intersects"):
        q = _o["L"][i]
        if q["tun"] or q["inter"]: continue
        g = shapely.intersection(q["l"], bx)
        if U is not None: g = shapely.difference(g, U)
        for l in shapely.get_parts(shapely.line_merge(g) if g.geom_type == "MultiLineString" else g):
            if l.geom_type != "LineString" or l.length < 10: continue
            if D is None: D = nd.gaussian_filter(np.nan_to_num(raster("dtm", x0 - 16, z0 - 16, x1 + 16, z1 + 16), nan=0), 1.2)
            n = max(3, int(l.length / 4) + 1); P = shapely.get_coordinates(shapely.line_interpolate_point(l, np.linspace(0, l.length, n))); T = np.gradient(P, axis=0); T /= np.hypot(*T.T)[:, None] + 1e-9; N = np.column_stack([-T[:, 1], T[:, 0]]); o = np.arange(-5, 5.1, .5)
            Q = P[:, None] + N[:, None] * o[None, :, None]; h = nd.map_coordinates(D, [Q[..., 1] - z0 + 15.5, Q[..., 0] - x0 + 15.5], order=1, mode="nearest") + .012 * o ** 2; k = nd.gaussian_filter1d(o[h.argmin(1)], 1.5, mode="nearest"); k[0] = k[-1] = 0; P = P + N * k[:, None]
            w = {"river": 5., "stream": 2.2, "canal": 3., "ditch": 1.1, "drain": 1.3}.get(q["cls"], 1.6); hh = nd.map_coordinates(D, [P[:, 1] - z0 + 15.5, P[:, 0] - x0 + 15.5], order=1, mode="nearest"); drop = max(0, (hh[0] - hh[-1]) / l.length)
            cr.append((np.round((P - [x0, z0]) * 50).clip(0, 51200).astype(np.uint16), w, min(1.6, .25 + 8 * np.sqrt(min(.05, drop)))))
    if cr: meta["creeks"] = [[len(p), w, round(float(v), 2)] for p, w, v in cr]; arr["cx"] = np.concatenate([p[:, 0] for p, _, _ in cr]); arr["cz"] = np.concatenate([p[:, 1] for p, _, _ in cr])
    if not arr: return None
    write_gz(OUT / f"t_{tx}_{tz}.bin", pack_arrays(meta, arr))
    far = cat([mesh_for(q, x0, z0, x1, z1, 32, R, True) for q in E if q["p"].area > (900 if q["kind"] != "pool" else 150)])
    return tx, tz, (1 if "sdf" in arr else 0) | (2 if "idx" in arr else 0) | (4 if cr else 0), far

def tiles(o):
    T = [(x, z) for z in range(TZ0, TZ1 + 1) for x in range(TX0, TX1 + 1)]; idx = {}; far = []
    if len(sys.argv) > 2 and "," in sys.argv[2]: a, b, c, d = map(int, sys.argv[2].split(",")); T = [t for t in T if a <= t[0] <= b and c <= t[1] <= d]
    with ProcessPoolExecutor(2, initializer=_init) as ex:
        for i, r in enumerate(ex.map(tile, T, chunksize=4)):
            if i % 100 == 0: print(i, len(T), flush=True)
            if r: idx[f"{r[0]}_{r[1]}"] = r[2]; far.append(r[3])
    if len(T) < 1000: return
    V, y, sd, fx, fz, foam, kd, I = cat(far)
    write_gz(OUT / "far.bin", pack_arrays({}, dict(x=np.round(V[:, 0] * 4).astype(np.int32), z=np.round(V[:, 1] * 4).astype(np.int32), y=np.round(y * 50).astype(np.int16), sd=np.clip(np.round(sd * 8), 0, 255).astype(np.uint8), fx=np.round(np.clip(fx / 2, -1, 1) * 127).astype(np.int8), fz=np.round(np.clip(fz / 2, -1, 1) * 127).astype(np.int8), foam=np.round(foam * 255).astype(np.uint8), kind=kd.astype(np.uint8), idx=I.astype(np.uint32))))
    t = overture("infrastructure", columns=["class", "geometry", "names"]); fo = []
    for c, g, n in zip(t["class"].to_pylist(), t["geometry"].to_pylist(), t["names"].to_pylist()):
        if c == "fountain": g = wkb_to_local([g])[0]; p = g.centroid; fo.append([round(p.x, 1), round(p.y, 1), round(float(np.sqrt(max(g.area, 1) / np.pi)), 1), (n or {}).get("primary")])
    json.dump(dict(tiles=idx, fountains=fo), open(OUT / "index.json", "w"), separators=(",", ":")); print("tiles", len(idx), "far verts", len(V), "tris", len(I) // 3)

def boats(o):
    """moored boats where the lidar saw them: compact blobs standing on lake water that are not piers"""
    t = overture("land_use", columns=["class", "geometry"]); m = [i for i, c in enumerate(t["class"].to_pylist()) if c == "marina"]; box = [shapely.box(*wkb_to_local([t["geometry"][i].as_py()])[0].bounds).buffer(140) for i in m]
    box += [shapely.box(-1500, 850, -1000, 1330), shapely.box(-700, 560, 1100, 900 - 200), shapely.box(2150, 1150, 2700, 1650)]
    t = overture("infrastructure", columns=["class", "geometry"]); pr = [wkb_to_local([g])[0] for c, g in zip(t["class"].to_pylist(), t["geometry"].to_pylist()) if c in ("pier", "quay", "breakwater")]; pr = [p if p.area > 0 else p.buffer(1.0) for p in pr]; lk = shapely.STRtree(o["LK"]); out = []; seen = set()
    for a in shapely.get_parts(shapely.union_all(box)):
        x0, z0, x1, z1 = [int(v) for v in a.bounds]; x0, z0, x1, z1 = max(x0, TX0 * TILE), max(z0, TZ0 * TILE), min(x1, (TX1 + 1) * TILE), min(z1, (TZ1 + 1) * TILE); D = raster("dsm", x0, z0, x1, z1); w = np.zeros(D.shape, np.uint8); clip = shapely.box(x0, z0, x1, z1)
        for i in lk.query(clip): fill(w, polys(shapely.intersection(o["LK"][i], clip)), x0, z0, 1.0)
        w = cv2.erode(w, np.ones((3, 3), np.uint8)); p = np.zeros(D.shape, np.uint8)
        for q in pr:
            if q.intersects(clip): fill(p, polys(shapely.intersection(shapely.make_valid(q), clip)), x0, z0, 1.0)
        D = np.nan_to_num(D, nan=0); base = nd.percentile_filter(np.where(w > 0, D, 0), 20, 15); H = D - base; b = (w > 0) & (p == 0) & (H > .75) & (H < 22); lab, n = nd.label(b); obj = nd.find_objects(lab)
        for k, s in enumerate(obj):
            j, i = np.nonzero(lab[s] == k + 1); c = len(j)
            if c < 9 or c > 260: continue
            (cx, cy), (rw, rh), ang = cv2.minAreaRect(np.column_stack([i, j]).astype(np.float32)); L, W = max(rw, rh) + 1, min(rw, rh) + 1; th = np.radians(ang if rw >= rh else ang + 90); h = H[s][j, i]
            if L < 4.5 or W < 1.6: continue
            nb = max(1, int(round(W / 3.6))) if W > 6 else 1; na = max(1, int(round(L / 12))) if L > 19 else 1      # rafts of boats lying side by side
            if nb > 1 and L / nb < 1.2: continue
            for r in range(nb):
                for q in range(na):
                    oa, ob = ((q + .5) / na - .5) * L, ((r + .5) / nb - .5) * W; x, z = x0 + s[1].start + cx + .5 + np.cos(th) * oa - np.sin(th) * ob, z0 + s[0].start + cy + .5 + np.sin(th) * oa + np.cos(th) * ob; l = min(L / na * .95, 17)
                    out.append((x, z, th + (np.pi if (int(x * 7) & 1) else 0), l, 1 if np.percentile(h, 97) > 5 or (int(x * 13 + z * 5) % 10 < 6 and l > 6.5) else 0))
    A = np.array(out); write_gz(OUT / "boats.bin", pack_arrays({}, dict(x=A[:, 0].astype(np.float32), z=A[:, 1].astype(np.float32), yaw=A[:, 2].astype(np.float32), len=A[:, 3].astype(np.float32), sail=A[:, 4].astype(np.uint8)))); print("boats", len(A), "sail", int(A[:, 4].sum()), np.percentile(A[:, 3], [10, 50, 90]))
    for n, b in dict(rcyc=(1265, 1843, 1733, 2350), island=(-73, 1831, 181, 2359), nat=(-1405, 951, -1048, 1279), outer=(4533, -462, 5280, 521), qw=(-649, 633, -356, 793)).items(): print(n, ((A[:, 0] > b[0]) & (A[:, 0] < b[2]) & (A[:, 1] > b[1]) & (A[:, 1] < b[3])).sum())

if __name__ == "__main__":
    w = sys.argv[1] if len(sys.argv) > 1 else "all"; OUT.mkdir(parents=True, exist_ok=True); o = prep()
    if w in ("mask", "all"): mask(o)
    if w in ("tiles", "all"): tiles(o)
    if w in ("boats", "all"): boats(o)
