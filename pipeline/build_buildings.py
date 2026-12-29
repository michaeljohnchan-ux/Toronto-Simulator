"""Building tiles: Overture footprints + 1 m lidar + the City's 3D Massing 2026 -> public/data/buildings (docs/buildings-format.md).
   python3 build_buildings_prep.py; python3 build_buildings_massing.py models prisms; python3 build_buildings.py core|city|far|TX_TZ... [-j 2]"""
import collections, glob, os, pickle, sys, time, traceback, zlib
import numpy as np, shapely
from common import *
from build_buildings_geom import *
from build_buildings_vol import *
from build_buildings_enc import write, decode, DIR
import build_buildings_style as ST

M = 256; BLD = RAW / "bld"


class Rast: pass


def cp_models(tx, tz, r=1):
    for z in range(tz - r, tz + r + 1):
        for x in range(tx - r, tx + r + 1):
            p = BLD / "cp" / f"{x}_{z}.pkl"
            if p.exists(): yield from pickle.load(open(p, "rb"))


def ground(x0, z0, x1, z1):
    """bare earth before the underpass cuts: buildings keep the original grade."""
    o = raster("dtm", x0, z0, x1, z1)
    for tz in range(z0 // TILE, (z1 - 1) // TILE + 1):
        for tx in range(x0 // TILE, (x1 - 1) // TILE + 1):
            p = RAW / "dtm_orig" / f"{tx}_{tz}.npy"
            if not p.exists(): continue
            ax, az = tx * TILE, tz * TILE; a, b, c, d = max(x0, ax), max(z0, az), min(x1, ax + TILE), min(z1, az + TILE); q = np.load(p, mmap_mode="r")[b - az:d - az, a - ax:c - ax].astype(np.float32); q[q == -32768] = np.nan
            o[b - z0:d - z0, a - x0:c - x0] = q * 0.02 - LAKE_ELEV + 300.0
    return o


def rasters(tx, tz):
    x0, z0, S = tx * TILE - M, tz * TILE - M, TILE + 2 * M; R = Rast(); top, gnd = raster("dsm", x0, z0, x0 + S, z0 + S), ground(x0, z0, x0 + S, z0 + S)
    top = np.where(np.isnan(top), gnd, top); R.top, R.gnd, R.rough = (top, x0, z0), (gnd, x0, z0), (rough(np.nan_to_num(top, nan=0)), x0, z0); cp = np.full((S * 2, S * 2), np.nan, np.float32); any_ = False; R.models = []
    for m in cp_models(tx, tz):
        i, j = int(round((m["x0"] - x0) * 2)), int(round((m["z0"] - z0) * 2)); y = m["y"]; h, w = y.shape; a, b, c, d = max(0, i), max(0, j), min(S * 2, i + w), min(S * 2, j + h)
        if a >= c or b >= d: continue
        v = y[b - j:d - j, a - i:c - i]; cp[b:d, a:c] = np.fmax(cp[b:d, a:c], np.where(v == -32768, np.nan, v / 50.0)); any_ = True; R.models.append((m["id"], a, b, c, d, m["h"]))
    R.cp = (cp, x0, z0) if any_ else None; return R


def flatten_small(vs, tiny=0.35):
    return [v for v in vs if v["z1"] + v["rh"] - v["z0"] > tiny]


def mech(F, vs):
    """rooftop boxes the City model lacks, from the lidar standing above a flat roof."""
    out = []
    for v in vs:
        if v["kind"] != "flat" or v["poly"].area < 140: continue
        m = F.erode(F.mask(v["poly"]), 2.0)
        for o in vs:
            if o is not v and o["z1"] > v["z1"] + 0.5 and o["z0"] >= v["z0"]: m &= ~cv2.dilate(F.mask(o["poly"]).astype(np.uint8), K3, iterations=int(1.5 / F.s)).astype(bool)
        if m.sum() * F.s ** 2 < 60: continue
        d = F.L - v["z1"]; med = np.nanmedian(d[m])
        if 0.35 < abs(med) < 7 and v["z1"] - v["z0"] > 6 and np.nanmedian(np.abs(d[m] - med)) < 0.5:         # the lidar knows the roof level better
            z = v["z1"]; v["z1"] = z + float(med)
            for o in vs:
                if o is not v and abs(o["z0"] - z) < 0.05: o["z0"] = v["z1"]; o["z1"] = max(o["z1"], v["z1"] + 1)
            d = d - med; med = 0.0
        if not abs(med) < 2.6: continue
        up = (m & (d - med > 1.9)).astype(np.uint8); up = cv2.morphologyEx(up, cv2.MORPH_OPEN, np.ones((5, 5) if F.s < 0.7 else (3, 3), np.uint8)); n, lab, stt, _ = cv2.connectedComponentsWithStats(up, connectivity=4); segs = np.zeros((0, 4))
        for q in sorted(range(1, n), key=lambda q: -stt[q, 4])[:5]:
            a = stt[q, 4] * F.s ** 2
            if a < 14 or a > 0.7 * v["poly"].area: continue
            c = lab == q; z = float(np.median(d[c]) - med)
            if z > 14 or np.median(F.V[c]) > 2.2: continue
            x, y, w, h = stt[q, :4]; fill_ = stt[q, 4] / (w * h); u0, v0 = F.u0 + x * F.s, F.v0 + y * F.s
            ps = [box(u0, v0, u0 + w * F.s, v0 + h * F.s)] if fill_ > 0.66 else regular(F, c, v["poly"], segs, False)
            for p in ps:
                p = biggest(p.intersection(v["poly"]))
                if p is not None and p.area > 10: out.append(vol(p, v["z1"], v["z1"] + max(2.2, z), kind="mech"))
    return out


def shape_building(b, R, gcc, stats):
    P = b["poly"].simplify(0.15); P = P if P.is_valid and P.geom_type == "Polygon" else biggest(shapely.make_valid(b["poly"]))
    P = Polygon(P.exterior, [i for i in P.interiors if Polygon(i).area > 14]); A = P.area; F = Frame(P, R); mk = F.M
    if mk.sum() < 6: return None
    if b["inner"]:
        for q in b["inner"]: mk = mk & ~F.mask(F.to(q.buffer(0.6)))
        if mk.sum() * F.s ** 2 < 12: return None
    x0, z0 = R.gnd[1], R.gnd[2]; g = R.gnd[0]; cs = np.concatenate([np.asarray(P.exterior.coords)[:-1]]); gy = g[np.clip((cs[:, 1] - z0).astype(int), 0, g.shape[0] - 1), np.clip((cs[:, 0] - x0).astype(int), 0, g.shape[1] - 1)]; gy = gy[~np.isnan(gy)]
    G50 = float(np.nanmedian(F.G[mk])) if not np.isnan(F.G[mk]).all() else 0.0; base = float(max(gy.min(), G50 - 9)) if len(gy) else G50; F.ground = base
    er = F.erode(mk, 1.0); er = er if er.sum() > 10 else mk; hl = F.L[er] - F.G[er]; hl = np.nan_to_num(hl, nan=0.0); lp = float(np.median(hl)); seen = float((hl > 2.0).mean())
    gh, gc = 0.0, 0.0                                    # City footprint prism under this building
    for q, (gid, gp, ge, h) in gcc(P):
        i = gp.intersection(P).area
        if i > gc: gc, gh = i, h
    gh = gh if gc > 0.4 * A else 0.0; osm = b["height"] or (b["floors"] or 0) * 3.1; cov = 0.0
    if F.C is not None: cov = float((np.nan_to_num(F.C, nan=-99)[mk] > F.G[mk] + 1.8).mean())
    if cov > 0.6:
        c = np.nan_to_num(F.C, nan=-99); good = c > F.G + 1.0; F.H = np.where(good, c, np.where(F.L - F.G > 2, np.minimum(F.L, np.nanmedian(c[mk & good])), F.G)); F.crisp = True; out = []
        F.V = np.where(good, 0.1, F.V); amin = max(8.0, 0.002 * A); stack(F, mk, F.P, base, out, amin=amin, cap=16 if A < 1500 else 34); vs = out + mech(F, out); stats["cp"] += 1; src = "cp"
    else:
        top_l = float(np.percentile(hl, 92)); ref = gh if gh else osm
        if seen < 0.45 or (ref > 14 and ref > 1.45 * top_l + 5):          # not in the lidar (newer), or built taller since
            h = gh or osm
            if not h:
                if A < 60 or lp < 0.6 and b["src"] == "M": stats["phantom"] += 1; return None
                h = 3.0 if A < 70 else 6.5 if A < 400 else 5.0
            stats["newer"] += 1; house = A < 420 and h < 13; vs = [vol(F.P, base, G50 + max(2.4, h - (1.6 if house and h > 4.5 else 0)), 2.2 if house and h > 4.5 and A > 60 else 0, 3 if house and h > 4.5 and A > 60 else 0, "flat")]; src = "new"
        elif A < 650 and top_l < 19:
            hd = b["hood"] or ""; res = b["cls"] in ("detached", "house", "semidetached_house") or (b["cls"] is None and b["lu"] <= 1 and A < 380); sub = hd not in ST.VICT and hd not in ST.EDW
            prior = 0 if not res or b["ret"] or hd in ST.VICT else 1 if not sub else 2 if A < 420 and top_l < 12 and fnv1a(b["id"]) % 25 else 1; vs = small(F, mk, F.P, base, base, touch=len(b["nb"]), prior=prior) or [vol(F.P, base, G50 + max(2.4, lp), kind="flat")]; src = "small"
            t = max(v["z1"] + v["rh"] for v in vs) - G50 if vs else 0; ro = float(np.median(F.V[er])); lim = (gh * 1.35 + 1.8 if gh else 5.2 if A < 60 else 99)
            if t > lim and (ro > 0.75 or A < 60) or (A < 60 and t > 9 and not gh):                                                       # hidden under a tree crown
                h = min(gh or osm or (3.0 if A < 70 else 6.5), 4.2 if A < 60 else 30); pit = A > 60 and h > 4.5; vs = [vol(F.P, base, G50 + h * (0.78 if pit else 1), h * 0.26 if pit else 0, 3 if pit else 0, "flat")]; stats["tree"] += 1
            elif len(vs) > 1:
                m0 = max(vs, key=lambda v: v["poly"].area)                                                                                   # a small piece standing well above the main roof is a tree
                for v in vs:
                    if v is not m0 and v["poly"].area < 0.55 * m0["poly"].area and v["z1"] + 0.5 * v["rh"] > m0["z1"] + m0["rh"] + 1.2: v.update(z1=m0["z1"] - 0.3, rh=0.0, t=0, kind="flat"); stats["treepart"] += 1
            if t <= lim: vs = [v for v in vs if len(vs) == 1 or v["z1"] + v["rh"] - G50 < (gh or 40) * 1.5 + 3] or vs
        else:
            out = []; stack(F, mk, F.P, base, out, amin=max(14.0, 0.004 * A), cap=10 if A < 1500 else 22); vs = out; src = "lidar"
    vs = [v for v in vs if v["z1"] > v["z0"] + 0.3]
    if not vs: vs = [vol(F.P, base, G50 + max(2.6, lp), kind="flat")]
    if stats.get("qa") is not None and src != "new":
        d = np.abs(render(F, vs) - F.H)[er]; stats["qa"].append((float(np.minimum(np.nan_to_num(d, nan=0), 15).mean()), src, A, lp, b["id"], b["name"], len(vs)))
    return F, base, G50, vs, src


def rows(B):
    """union-find of touching footprints -> group id per building + touching count"""
    P = np.array([b["poly"] for b in B], dtype=object); t = shapely.STRtree(P); q = t.query(P, predicate="dwithin", distance=0.35); par = list(range(len(P)))
    def f(i):
        while par[i] != i: par[i] = par[par[i]]; i = par[i]
        return i
    cnt = np.zeros(len(P), int); adj = collections.defaultdict(list)
    for i, j in zip(*q):
        if i < j and shapely.intersection(P[i].buffer(0.4), P[j]).area > 1.0: par[f(i)] = f(j); cnt[i] += 1; cnt[j] += 1; adj[i].append(j); adj[j].append(i)
    return [f(i) for i in range(len(P))], cnt, adj


def harmonise(rec, adj):
    """neighbours of one row whose roofs are nearly equal get the same eaves and ridge."""
    done = set()
    for i in list(rec):
        if i in done or rec[i][3][0]["kind"] not in ("roof", "flat"): continue
        comp, st = [], [i]; done.add(i)
        def key(k):
            F, base, g, vs, _ = rec[k]; v = vs[0]; ang = (F.th + (np.pi / 2 if v["t"] == 2 else 0)) % np.pi; return v["t"] in (4, 5, 6, 7), v["rh"] > 0, ang, v["z1"], v["z1"] + v["rh"]
        while st:
            k = st.pop(); comp.append(k); a = key(k)
            for j in adj[k]:
                if j in done or j not in rec or len(comp) > 14: continue
                c = key(j)
                if a[:2] == c[:2] and abs(a[3] - c[3]) < 0.75 and abs(a[4] - c[4]) < 0.9 and (not a[1] or abs((a[2] - c[2] + np.pi / 2) % np.pi - np.pi / 2) < 0.2): done.add(j); st.append(j)
        if len(comp) > 1 and rec[comp[0]][4] == "small":
            e = np.median([rec[k][3][0]["z1"] for k in comp]); t = np.median([rec[k][3][0]["z1"] + rec[k][3][0]["rh"] for k in comp])
            for k in comp:
                if rec[k][4] == "small": rec[k][3][0].update(z1=float(e), rh=float(max(0, t - e)))


_H = None
def heritage():
    global _H
    if _H is None:
        import re; p = glob.glob(str(RAW / "opendata" / "x_heritage" / "*.shp")); pts, yr = [], []
        if p:
            import pyogrio
            m, _, g, f = pyogrio.raw.read(p[0], columns=["CONSTRUCTI", "STATUS", "YEAR_DEMOL"]); g = shapely.from_wkb(g); x, z = ll_to_local(shapely.get_x(g), shapely.get_y(g)); d = dict(zip(m["fields"], f))
            for i in range(len(x)):
                y = re.search(r"1[789]\d\d|20[0-2]\d", str(d["CONSTRUCTI"][i] or ""))
                if not d["YEAR_DEMOL"][i]: pts.append((x[i], z[i])); yr.append(int(y.group()) if y else 0)
        pts = np.array(pts).reshape(-1, 2); _H = (shapely.STRtree(shapely.points(pts)) if len(pts) else None, np.array(yr))
    return _H


_G = None
def valid(k):
    L = _G.get(k, [])
    if L and k not in _G.setdefault("ok", set()): _G["ok"].add(k); g = shapely.make_valid(np.array([q[1] for q in L], dtype=object)); _G[k] = L = [(q[0], p, q[2], q[3]) for q, p in zip(L, g)]
    return L


def gcc_index(tx, tz):
    global _G
    if _G is None: _G = pickle.load(open(BLD / "gcc.pkl", "rb"))
    L = [q for z in range(tz - 1, tz + 2) for x in range(tx - 1, tx + 2) for q in valid((x, z)) if q[1].distance(shapely.Point(tx * TILE + 512, tz * TILE + 512)) < 760] ; t = shapely.STRtree([q[1] for q in L]) if L else None
    f = lambda P: [(k, L[k]) for k in t.query(P, predicate="intersects")] if t is not None else []; f.items = L; return f


def extra(tx, tz, B, R, gcc):
    """buildings the City has but Overture lacks: City Planning models and prisms with (almost) no Overture footprint on them."""
    out = []; tile = box(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE); near = []
    for z in range(tz - 1, tz + 2):
        for x in range(tx - 1, tx + 2):
            near += [b["poly"] for b in (B if (x, z) == (tx, tz) else load(x, z))]
    t = shapely.STRtree(near) if near else None
    cover = lambda P: sum(near[k].intersection(P).area for k in t.query(P)) if t is not None else 0
    if R.cp is not None:
        cp, x0, z0 = R.cp; S = cp.shape[0]; g = np.repeat(np.repeat(R.gnd[0], 2, 0), 2, 1); occ = np.zeros(cp.shape, bool)
        for p in near:
            a, b, c, d = p.bounds
            if c < x0 or a > x0 + S / 2 or d < z0 or b > z0 + S / 2: continue
            i, j = max(0, int((a - x0) * 2) - 6), max(0, int((b - z0) * 2) - 6); w, h = min(S, int((c - x0) * 2) + 8) - i, min(S, int((d - z0) * 2) + 8) - j
            if w > 0 and h > 0: occ[j:j + h, i:i + w] |= mask(p.buffer(1.8), x0 + i / 2, z0 + j / 2, w, h, 0.5) if p.buffer(1.8).geom_type == "Polygon" else False
        up = (np.nan_to_num(cp, nan=-99) > g + 3.5) & ~occ; up = cv2.morphologyEx(up.astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9), np.uint8)); n, lab, st, cen = cv2.connectedComponentsWithStats(up, connectivity=4)
        for q in range(1, n):
            if st[q, 4] * 0.25 < 70: continue
            cx, cz = x0 + cen[q][0] / 2, z0 + cen[q][1] / 2
            if not (tx * TILE <= cx < (tx + 1) * TILE and tz * TILE <= cz < (tz + 1) * TILE): continue
            i, j, w, h = st[q, :4]; m = np.pad(lab[j:j + h, i:i + w] == q, 1); P, s = crack(m); k = np.argmax(np.diff(s)); p = shapely.make_valid(Polygon(P[s[k]:s[k + 1]] * 0.5 + (x0 + i / 2 - 0.5, z0 + j / 2 - 0.5)).simplify(0.7)); p = biggest(p)
            if p is not None and p.area > 60: out.append((f"cp:{round(cx)}:{round(cz)}", p, None))
    for gid, p, e, h in gcc.items:
        c = p.centroid
        if not tile.contains(c) or p.area < 28 or h < 2.2: continue
        p = biggest(shapely.make_valid(p))
        if p is None or cover(p) > 0.12 * p.area or any(o[1].intersects(p) for o in out if o[0][0] == "c"): continue
        out.append((f"gcc:{gid}", p, h))
    if not out: return []
    # frontage and neighbourhood borrowed from the nearest Overture building
    ref = [b for b in B] or [b for x in (-1, 0, 1) for z in (-1, 0, 1) for b in load(tx + x, tz + z)][:4000]
    if not ref: return []
    rt = shapely.STRtree([b["poly"] for b in ref]); L = []
    for i, p, h in out:
        n = ref[rt.nearest(p)]; c = p.centroid; L.append(dict(id=i, name=None, src="C", height=h, min_height=None, floors=None, min_floor=None, level=None, subtype=None, cls=None, fcol=None, fmat=None, rshape=None, rmat=None, rcol=None, rori=None, rheight=None, poly=p, cen=(c.x, c.y), hood=n["hood"], lu=n["lu"], city=True,
            front=n["front"], fdist=max(3.0, shapely.Point(n["front"]).distance(p)), road=n["road"], lane=999.0, addr=[], naddr=0, units=0, ret=0, civ=None, nb=[], inner=[], parts=[]))
    return L


def load(x, z):
    p = BLD / "prep" / f"{x}_{z}.pkl"; return pickle.load(open(p, "rb")) if p.exists() else []


def build(tx, tz, qa=None):
    t0 = time.time(); B = load(tx, tz); R = rasters(tx, tz); gcc = gcc_index(tx, tz); stats = collections.Counter(); stats["qa"] = qa if qa is not None else None; ex = extra(tx, tz, B, R, gcc); B += ex; stats["extra"] = len(ex)
    if not B: return 0, stats
    grp, cnt, adj = rows(B); rec = {}; S0 = (tx * TILE - M + 4, tz * TILE - M + 4, (tx + 1) * TILE + M - 4, (tz + 1) * TILE + M - 4)
    for i, b in enumerate(B):
        x0, z0, x1, z1 = b["poly"].bounds
        if x0 < S0[0] or z0 < S0[1] or x1 > S0[2] or z1 > S0[3]: stats["span"] += 1; continue
        try:
            r = shape_building(b, R, gcc, stats)
            if r: rec[i] = r
        except Exception: stats["fail"] += 1; print("FAIL", tx, tz, b["id"], traceback.format_exc()[-700:], flush=True)
    harmonise(rec, adj); hv, hy = heritage(); vols = []; order = sorted(rec, key=lambda i: morton(B[i]["cen"], tx, tz))
    hyr = {}
    if hv is not None:
        for q, k in zip(*hv.query(np.array([B[i]["poly"].buffer(1.0) for i in order], dtype=object), predicate="intersects")) if order else []: hyr.setdefault(order[q], int(hy[k]))
    for i in order: vols += finish(B[i], rec[i], ST.Rng(fnv1a(B[i]["id"])), ST.Rng(zlib.crc32(f"{tx},{tz},{grp[i]}".encode())), int(cnt[i]), hyr.get(i), stats)
    n = write(DIR / f"{tx}_{tz}.bin", vols, tx * TILE, tz * TILE); stats["vols"] = len(vols); stats["b"] = len(rec); stats["sec"] = time.time() - t0; return n, stats


def morton(c, tx, tz):
    x, z = int((c[0] - tx * TILE) / 16) & 63, int((c[1] - tz * TILE) / 16) & 63; return sum(((x >> k) & 1) << (2 * k) | ((z >> k) & 1) << (2 * k + 1) for k in range(6))


def finish(b, rec, r, g, party, year, stats):
    F, base, G50, vs, src = rec; P = b["poly"]; A = P.area; v0 = vs[0]; big = max(vs, key=lambda v: v["poly"].area * (v["z1"] - base)); H = big["z1"] - G50; Ht = max(v["z1"] for v in vs) - G50; u0, w0, u1, w1 = F.P.bounds; L, W = max(u1 - u0, w1 - w0), min(u1 - u0, w1 - w0)
    s = ST.classify(b, A, L, W, max(H, Ht if Ht > 28 else 0), v0["rh"] == 0, r, party, year); wall, rtag = ST.dress(b, s, A, H, r, g, party, year, None); g2 = ST.Rng(int(g() * 1e9)); d = (b["front"][0] - b["cen"][0], b["front"][1] - b["cen"][1])
    ang = np.arctan2(d[1], d[0]) if b["fdist"] < 300 else F.th + (np.pi / 2 if u1 - u0 > w1 - w0 else 0); front = F.th + round((ang - F.th) / (np.pi / 2)) * np.pi / 2; fd = fnv1a(b["id"]); fl0 = b["floors"]; flags = 0
    if year is not None: flags |= 8
    if (b["ret"] and s not in (17, 16, 9)) or s == 11: flags |= 2 if s in (1, 2, 3, 4, 5, 6, 11, 12, 13, 0) or b["ret"] >= 2 else 0
    if s in (4, 5) or (s == 6 and r() < 0.4 and A > 300): flags |= 16
    if party: flags |= 128
    suburb = (b["hood"] or "") not in ST.VICT and (b["hood"] or "") not in ST.EDW
    if s in (10, 9, 19) and suburb and b["lane"] > 20 and W > 7 and r() < (0.8 if s == 10 else 0.35): flags |= 64
    if s in (7, 8) and r() < 0.75: flags |= 32
    if s == 17 and A > 14: flags |= 64
    out = []; tot = sum(max(0.1, v["z1"] - v["z0"]) for v in vs[:1]); st0 = ST.STOREY[s]; pitch0 = ST.roof_colour(b, s, True, r, g2); flat0 = ST.roof_colour(b, s, False, r, g2)
    for k, v in enumerate(vs):
        p = F.back(v["poly"]); h, rh = v["z1"] - base, v["rh"]; mn = max(0.0, v["z0"] - base); t = v["t"] if rh > 0.45 else 0; sty, w, f = s, wall, flags; bx = v["poly"].bounds; du, dv = bx[2] - bx[0], bx[3] - bx[1]
        if k and h - mn < 0.3: continue
        if h - mn < 0.3: h, rh, t = mn + 2.4, 0.0, 0
        rt, rd = (0, F.th) if not t else (1, F.th) if t == 1 else (1, F.th + np.pi / 2) if t == 2 else ((3 if min(du, dv) / max(du, dv) > 0.87 else 2), F.th + (0 if du >= dv else np.pi / 2)) if t == 3 else (6, F.th + {4: -np.pi / 2, 5: np.pi / 2, 6: np.pi, 7: 0.0}[t])
        if rt and b["rshape"] in ("dome", "round", "mansard", "gambrel", "onion"): rt = {"dome": 5, "onion": 5, "round": 8, "mansard": 4, "gambrel": 7}[b["rshape"]]
        if k and mn > 0.5: f = (f | 1) & ~(2 | 32 | 64)
        elif k: f = (f | 1) & ~(2 if s != 11 else 0) & ~64
        pa = v["poly"].area
        if v["kind"] == "mech" or (k and mn > 6 and h - mn < 8.5 and pa < 0.42 * vs[0]["poly"].area and pa < 700 and not any(o is not v and o["z0"] >= v["z1"] - 0.1 for o in vs)): f = (f | 4 | 1) & ~16; w = tuple(int(x) for x in np.clip(np.array(w) * 0.35 + np.array((150, 150, 148)) * 0.6, 0, 255))
        if s in (7, 8, 9, 10, 11, 19) and k == 0 and len(vs) > 1: pass
        lowpart = s in (7, 8, 9, 10, 19) and mn < 0.4 and len(vs) > 1 and h - (G50 - base) < 4.4 and pa < 26 and v is not big
        if lowpart:                                             # low piece at the street side = the porch
            c = F.back(v["poly"]).centroid; c0 = F.back(big["poly"]).centroid
            if ((c.x - c0.x) * np.cos(front) + (c.y - c0.y) * np.sin(front)) > 0.7 * np.hypot(c.x - c0.x, c.y - c0.y) and min(du, dv) < 3.6: sty = 22; f = 1 | 32
        fh = st0; n = max(1, round((h - mn - (0 if mn > 0.5 else (0.8 if s in (4, 5, 1, 2, 3) else 0))) / fh))
        if fl0 and v is big and mn < 0.5: q = (h - mn) / fl0; n = fl0 if 2.4 < q < (4.8 if s not in (13, 14, 16, 15) else 9) else n
        out.append(dict(rings=rings_of(p), id=fd, base=base, min=mn, h=h, rh=rh if rt else 0.0, rt=rt, rd=rd, style=sty, wall=w, roof=rtag or (pitch0 if rt else flat0), fl=n, flags=f, front=front, name=b["name"] if k == 0 else None))
    out.sort(key=lambda o: o["min"] > 0.4); return out


def run(jobs, j):
    t0 = time.time(); tot = collections.Counter()
    if j > 1:
        from concurrent.futures import ProcessPoolExecutor, as_completed
        with ProcessPoolExecutor(j) as ex:
            fs = {ex.submit(build, *q): q for q in jobs}
            for i, f in enumerate(as_completed(fs)): n, s = f.result(); report(i, len(jobs), fs[f], n, s, tot, t0)
    else:
        for i, q in enumerate(jobs): n, s = build(*q); report(i, len(jobs), q, n, s, tot, t0)
    print("DONE", dict(tot), round(time.time() - t0), flush=True)


def report(i, N, q, n, s, tot, t0):
    s.pop("qa", None); s["bytes"] = n; tot.update({k: v for k, v in s.items() if v}); print(f"{i+1}/{N} {q} {n} {dict(s)} t={time.time()-t0:.0f}", flush=True)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("-j") and not (x.isdigit() and len(x) == 1)]; j = int(sys.argv[sys.argv.index("-j") + 1]) if "-j" in sys.argv else 1; idx = [(x, z) for x, z, _ in pickle.load(open(BLD / "index.pkl", "rb"))]; core = lambda q: CORE[0] <= q[0] <= CORE[1] and CORE[2] <= q[1] <= CORE[3]
    near = lambda q: (q[0] - 0.3) ** 2 + (q[1] + 1.2) ** 2; idx.sort(key=near)
    if "far" in a: from build_buildings_far import far; far()
    elif "core" in a: run([q for q in idx if core(q)], j)
    elif "city" in a: run([q for q in idx if not core(q)], j)
    elif "rest" in a: done = {tuple(map(int, m.groups())) for m in __import__("re").finditer(r"/\d+ \((-?\d+), (-?\d+)\)", open(a[a.index("rest") + 1]).read())}; run([q for q in idx if q not in done] + ([q for q in idx if q in done] if "again" in a else []), j)
    elif "all" in a: run(idx, j)
    else: run([tuple(map(int, q.split("_"))) for q in a], j)
