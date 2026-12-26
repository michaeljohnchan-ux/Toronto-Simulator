"""Lane graph, signal stop lines, parked cars and far-traffic polylines for src/modules/traffic.  python3 build_traffic.py [graph] [parked] (default: both)

public/data/traffic/<tx>_<tz>.bin   directed-lane graph of the edges whose midpoint is in the tile + parked cars
public/data/traffic/graph.bin       whole-city routing graph (edge order = tiles in index order, then tile-local order)
public/data/traffic/far.bin         coarse polylines of the arterial network for distant traffic
"""
import json, pickle, sys, time, math, sqlite3
import numpy as np, shapely
from scipy import ndimage as nd
from common import *
CLS = ["motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "service"]
RANK = dict(motorway=6, trunk=5, primary=4, secondary=3, tertiary=2, residential=1, unclassified=1, living_street=0, service=-1)
SPEED = dict(motorway=100, trunk=80, primary=50, secondary=50, tertiary=40, residential=30, unclassified=40, living_street=20, service=15)
LW = dict(motorway=3.7, trunk=3.6, primary=3.4, secondary=3.3, tertiary=3.3)
OUT = DATA / "traffic"; TMP = RAW / "traffic"; TMP.mkdir(exist_ok=True)
T0 = time.time(); log = lambda *a: print(f"[{time.time() - T0:6.1f}]", *a, flush=True)
seglen = lambda p: np.r_[0, np.cumsum(np.hypot(p[1:, 0] - p[:-1, 0], p[1:, 1] - p[:-1, 1]))]


def rdp(p, tol):
    """keep-mask of a polyline (x,z,y) in 3D"""
    n = len(p); keep = np.zeros(n, bool); keep[[0, -1]] = True; st = [(0, n - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = p[b] - p[a]; q = p[a + 1:b] - p[a]; L = d @ d
        t = np.clip(q @ d / L, 0, 1) if L > 1e-9 else np.zeros(len(q)); e = q - t[:, None] * d; e = np.sqrt((e * e).sum(1)); i = int(e.argmax())
        if e[i] > tol: i += a + 1; keep[i] = True; st += [(a, i), (i, b)]
    return keep


def build_edges():
    R = [r for r in roads(subtype="road") if r["cls"] in RANK and r["sub"] not in ("parking_aisle", "driveway")]; log("segments", len(R))
    cnt = {}; C = [r["conn"] for r in R]
    for c in C:
        for k in {k for k, _ in c}: cnt[k] = cnt.get(k, 0) + 1
    E = []
    for r, c in zip(R, C):
        xz = r["xz"]; p = np.column_stack([xz, r["y"]]).astype(float); L = seglen(p)
        if L[-1] < 0.6: continue
        cut = sorted({(round(t * L[-1], 3), k) for k, t in c if cnt[k] > 1 or t < 1e-6 or t > 1 - 1e-6}); q = []
        for s, k in cut:
            if not q or s - q[-1][0] > 0.4: q.append((s, k))
        if len(q) < 2: continue
        at = lambda s: np.array([np.interp(s, L, p[:, i]) for i in range(3)])
        ow = r["oneway"]; lanes = max(1, r["lanes"]); cl = r["cls"]; br, tu = r["bridge"], r["tunnel"]; link = r["sub"] == "link"; spd = r["speed"] or SPEED[cl]
        if link and cl == "motorway": spd = min(spd, 60)
        if cl == "service": spd = 15
        lf, lb = (lanes, 0) if ow else (max(1, lanes // 2), max(1, lanes // 2)) if lanes > 1 else (1, 1)
        for (s0, k0), (s1, k1) in zip(q, q[1:]):
            m = (L > s0 + .05) & (L < s1 - .05); g = np.vstack([at(s0), p[m], at(s1)]); a, b = k0, k1
            f = (1 if br[np.argmin(abs(L - (s0 + s1) / 2))] else 0) | (2 if tu[np.argmin(abs(L - (s0 + s1) / 2))] else 0) | (4 if link else 0) | (8 if r["sub"] == "alley" else 0) | (16 if lanes == 1 and not ow else 0)
            if ow == -1: g = g[::-1]; a, b = b, a
            E.append(dict(a=a, b=b, p=g, cls=cl, lf=lf, lb=lb, name=r["name"], spd=int(spd), fl=f, w=r["width"]))
    log("raw edges", len(E))
    # merge degree-2 nodes where nothing changes
    inc = {}
    for i, e in enumerate(E): inc.setdefault(e["a"], []).append(i); inc.setdefault(e["b"], []).append(i)
    sig = lambda e: (e["cls"], e["lf"], e["lb"], e["name"], e["spd"], e["fl"] & ~3, round(e["w"], 1), (e["fl"] & 3) > 0); dead = set(); merged = 0
    for n, l in inc.items():
        if len(l) != 2 or l[0] == l[1]: continue
        i, j = l; e, f = E[i], E[j]
        if i in dead or j in dead or sig(e) != sig(f) or e["a"] == e["b"] or f["a"] == f["b"]: continue
        if e["b"] == n and f["a"] == n: pass
        elif e["a"] == n and f["b"] == n: i, j, e, f = j, i, f, e
        elif e["lb"] == 0: continue
        elif e["b"] == n and f["b"] == n: f["p"] = f["p"][::-1]; f["a"], f["b"] = f["b"], f["a"]
        elif e["a"] == n and f["a"] == n: e["p"] = e["p"][::-1]; e["a"], e["b"] = e["b"], e["a"]
        else: continue
        if len(e["p"]) + len(f["p"]) > 90 or seglen(e["p"])[-1] + seglen(f["p"])[-1] > 420: continue
        e["p"] = np.vstack([e["p"], f["p"][1:]]); e["b"] = f["b"]; dead.add(j); merged += 1
        m = inc[f["b"]]; m[m.index(j)] = i
    F = []
    for i, e in enumerate(E):                                              # long edges are cut so that a tile never owns far-away road
        if i in dead: continue
        L = seglen(e["p"]); n = max(1, int(math.ceil(L[-1] / 480)))
        if L[-1] <= .5: continue
        k = [0] + [int(np.argmin(abs(L - L[-1] * j / n))) for j in range(1, n)] + [len(L) - 1]; k = sorted(set(k))
        for j in range(len(k) - 1): F.append({**e, "p": e["p"][k[j]:k[j + 1] + 1], "a": e["a"] if j == 0 else f"cut{i}_{j}", "b": e["b"] if j == len(k) - 2 else f"cut{i}_{j + 1}"})
    E = F; log("edges", len(E), "merged", merged)
    for e in E: e["p"] = e["p"][rdp(e["p"] * [1, 1, .8], 0.12)]; e["L"] = float(seglen(e["p"])[-1])
    log("points", sum(len(e["p"]) for e in E)); return E


def dirs(e, end, d=9.0):
    """unit direction leaving the node at the given end (0=a,1=b)"""
    p = e["p"] if end == 0 else e["p"][::-1]; L = seglen(p); s = min(d, L[-1]); q = np.array([np.interp(s, L, p[:, 0]), np.interp(s, L, p[:, 1])]) - p[0, :2]; return q / (np.hypot(*q) or 1)


def controls(E):
    inc = {}
    for i, e in enumerate(E):
        e["trim"] = [0.0, 0.0]; e["ctl"] = [0, 0]   # 0 free 1 stop 2 yield 3 all-way stop
        inc.setdefault(e["a"], []).append((i, 0)); inc.setdefault(e["b"], []).append((i, 1))
    for n, l in inc.items():
        D = [dirs(E[i], s) for i, s in l]; W = [E[i]["w"] / 2 for i, _ in l]; K = [RANK[E[i]["cls"]] for i, _ in l]
        for k, (i, s) in enumerate(l):
            t = 1.0 if len(l) > 1 else 0
            for m in range(len(l)):
                if m == k: continue
                c = float(D[k] @ D[m]); sn = abs(float(D[k][0] * D[m][1] - D[k][1] * D[m][0]))
                if c < -0.92 and len(l) == 2: continue                     # simple continuation
                if E[l[m][0]]["cls"] == "service" and E[i]["cls"] != "service": t = max(t, 1.5); continue
                if sn > 0.35: t = max(t, min(W[m] / sn + max(0, c) * W[k] / sn, 24) + 2.0)
                elif c > 0.8: t = max(t, min((W[m] + W[k]) * 1.6, 22))      # diverging / merging at a small angle
                elif c < -0.8 and len(l) > 2: t = max(t, 2.0)
            e = E[i]; e["trim"][s] = min(t, e["L"] * 0.42)
        v = [k for k in range(len(l)) if K[k] >= 0]; r = [K[k] for k in v]
        if len(l) < 3: continue
        if len(v) < 3:
            for k in range(len(l)):
                if K[k] < 0 and (r or k > 1): E[l[k][0]]["ctl"][l[k][1]] = 1
            continue
        top = max(r); T = [k for k in v if K[k] == top]
        if top >= 5 or all(E[l[k][0]]["fl"] & 4 for k in v if K[k] < top) and top >= 2:
            links = [k for k in v if E[l[k][0]]["fl"] & 4]
            for k in links: E[l[k][0]]["ctl"][l[k][1]] = 2
        elif len(T) >= 3 and top <= 2:
            for k in v: E[l[k][0]]["ctl"][l[k][1]] = 3
        else:
            free = T
            if len(T) >= 3: free = list(min(((a, b) for a in T for b in T if a < b), key=lambda q: float(D[q[0]] @ D[q[1]])))
            for k in v:
                if k not in free: E[l[k][0]]["ctl"][l[k][1]] = 2 if E[l[k][0]]["fl"] & 4 else 1
        for k in range(len(l)):
            if K[k] < 0: E[l[k][0]]["ctl"][l[k][1]] = 1
    return inc


def signals(E):
    S = json.load(open(DATA / "furniture" / "signals.json"))["signals"]; G = [shapely.LineString(e["p"][:, :2]) for e in E]; tr = shapely.STRtree(G); out = []; miss = 0
    for si, s in enumerate(S):
        for ai, a in enumerate(s["arms"]):
            if not a["in"]: continue
            pt = shapely.Point(*a["stop"]); h = math.radians(a["h"]); hv = np.array([math.sin(h), -math.cos(h)]); best = None
            for i in tr.query(pt.buffer(a["w"] + 6)):
                e = E[i]; g = G[i]; d = g.distance(pt); sp = g.project(pt)
                if e["cls"] == "service" and a["cls"] != "service": continue
                if e["cls"] in ("motorway", "trunk") and not e["fl"] & 4 or abs(np.interp(sp, seglen(e["p"]), e["p"][:, 2]) - s["y"]) > 4: continue      # a deck above the junction is not part of it
                q = np.array([(g.interpolate(min(g.length, sp + 1)).x - g.interpolate(max(0, sp - 1)).x), (g.interpolate(min(g.length, sp + 1)).y - g.interpolate(max(0, sp - 1)).y)]); q /= np.hypot(*q) or 1; c = float(q @ hv)
                for dr, cc in ((0, c), (1, -c)):
                    if cc < 0.75 or (dr == 1 and e["lb"] == 0): continue
                    cost = d + (1 - cc) * 20 + (0 if e["name"] == a["name"] else 4) + (0 if e["cls"] == a["cls"] else 2)
                    if best is None or cost < best[0]: best = (cost, int(i), dr, sp if dr == 0 else g.length - sp)
            if best is None: miss += 1; continue
            out.append((best[1], best[2], best[3], s["id"], ai, a["p"]))
    log("signal stops", len(out), "unmatched arms", miss)
    # a signalled approach needs no stop sign: clear controls near the junction; mark nodes
    C = np.array([[s["x"], s["z"]] for s in S]); from scipy.spatial import cKDTree; kt = cKDTree(C); sr = np.array([s["r"] for s in S])
    for e in E:
        for k in (0, 1):
            q = e["p"][0 if k == 0 else -1, :2]; d, j = kt.query(q)
            if d < sr[j] + 16 and e["cls"] not in ("service", "motorway"): e["ctl"][k] = 4
    return out


def halfwidths(E):
    """surveyed pavement half width left/right of every edge (metres; 0 = unknown)"""
    c = sqlite3.connect(f"file:{RAW}/opendata/topographic-mapping-edge-of-road/Edge_of_Roadway_-_4326.gpkg?mode=ro", uri=True); t = c.execute("select table_name from gpkg_contents").fetchone()[0]
    def wkb(b): env = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(b[3] >> 1) & 7]; return b[8 + env:]
    G = shapely.get_parts(shapely.force_2d(shapely.from_wkb([wkb(b[0]) for b in c.execute(f'select geom from "{t}" where geom is not null')]))); G = shapely.make_valid(geom_to_local(G)); tr = shapely.STRtree(G); log("pavement polygons", len(G))
    P, N, I = [], [], []
    for i, e in enumerate(E):
        e["hw"] = [0.0, 0.0]
        if e["cls"] in ("motorway", "service") or e["fl"] & 3: continue
        L = seglen(e["p"]); a, b = e["trim"][0] + 3, L[-1] - e["trim"][1] - 3
        if b - a < 4: a, b = L[-1] * .4, L[-1] * .6
        for s in np.linspace(a, b, max(2, min(14, int((b - a) / 14) + 1))):
            j = min(np.searchsorted(L, s, side="right") - 1, len(L) - 2); d = e["p"][j + 1, :2] - e["p"][j, :2]; d = d / (np.hypot(*d) or 1); P.append(e["p"][j, :2] + d * (s - L[j])); N.append([-d[1], d[0]]); I.append(i)   # N = right of travel
    P, N, I = np.array(P), np.array(N), np.array(I); log("width samples", len(P))
    for k, sg in ((1, 1), (0, -1)):
        d = np.full(len(P), np.nan)
        for o in range(0, len(P), 60000):
            p, n = P[o:o + 60000], N[o:o + 60000] * sg; ln = shapely.linestrings(np.stack([p, p + n * 14], 1)); q, g = tr.query(shapely.points(p), predicate="within")
            x = shapely.intersection(ln[q], G[g]); x = shapely.get_geometry(x, 0); dist = shapely.distance(shapely.points(p[q]), x); le = shapely.length(x); ok = (dist < .05) & (le > .5); d[o + q[ok]] = le[ok]
        order = np.argsort(I, kind="stable"); u, st = np.unique(I[order], return_index=True)
        for i, s in zip(u, np.split(d[order], st[1:])):
            v = s[~np.isnan(s)]
            if len(v) >= max(1, len(s) * .4): E[i]["hw"][k] = float(np.percentile(v, 35))
        log("side", k, "known", np.mean([e["hw"][k] > 0 for e in E if e["cls"] not in ("motorway", "service")]))


def divided(E):
    """one-way carriageways of a divided road: fit the lanes into the measured gap to the opposing carriageway (fewer lanes, then a shift away from it)"""
    I = [i for i, e in enumerate(E) if e["lb"] == 0 and e["lf"] > 1 and e["cls"] != "service"]; G = [shapely.LineString(E[i]["p"][:, :2]) for i in I]; tr = shapely.STRtree(G); cut = sh = 0
    for k, i in enumerate(I):
        e = E[i]; g = G[k]; D = []; e["xs"] = 0.0
        for f in (.2, .5, .8):
            s = f * g.length; a, b = g.interpolate(max(0, s - 1)), g.interpolate(min(g.length, s + 1)); d = np.array([b.x - a.x, b.y - a.y]); d /= np.hypot(*d) or 1; m = g.interpolate(s); y = np.interp(s, seglen(e["p"]), e["p"][:, 2])
            for j in tr.query(m.buffer(13)):
                if j == k: continue
                h = G[j]; t = h.project(m); q = h.interpolate(t); u, v = h.interpolate(max(0, t - 1)), h.interpolate(min(h.length, t + 1)); w = np.array([v.x - u.x, v.y - u.y]); w /= np.hypot(*w) or 1; r = np.array([q.x - m.x, q.y - m.y]); lat = float(r @ [-d[1], d[0]])
                if d @ w > -.9 or abs(r @ d) > 2 or abs(lat) < 1.5 or abs(lat) > 13: continue
                o = E[I[j]]
                if abs(np.interp(t, seglen(o["p"]), o["p"][:, 2]) - y) < 3: D.append(lat)
        if not D: continue
        lat = min(D, key=abs); lw = LW.get(e["cls"], 3.3); need = lambda: e["lf"] * lw / 2 + .3 - abs(lat) / 2
        while e["cls"] != "motorway" and e["lf"] > 1 and need() > 1.2: e["lf"] -= 1; cut += 1
        if need() > 0: e["xs"] = float(np.clip(need(), 0, 3)) * (1 if lat < 0 else -1); sh += 1
    log("divided roads: lanes cut", cut, "shifted", sh)


def order_edges(E, stops):
    for e in E:
        m = e["L"] / 2; L = seglen(e["p"]); q = [np.interp(m, L, e["p"][:, 0]), np.interp(m, L, e["p"][:, 1])]; e["t"] = (int(q[0] // TILE), int(q[1] // TILE))
    order = sorted(range(len(E)), key=lambda i: (E[i]["t"][1], E[i]["t"][0], -RANK[E[i]["cls"]], i)); new = {o: k for k, o in enumerate(order)}
    return [E[i] for i in order], [(new[a], *r) for a, *r in stops]


def frame(e):
    """(half width, lateral shift) of the travelled way: lanes are centred on the surveyed pavement, which is up to 2 m off the mapped centreline"""
    l, r = e["hw"]; w = e["w"] / 2
    if e.get("xs"): return max(w, e["lf"] * LW.get(e["cls"], 3.3) / 2 + .3), e["xs"]
    if l and r and (l + r) / 2 < w * 1.9 and (l + r) / 2 > 2.2: return (l + r) / 2, float(np.clip((r - l) / 2, -2.2, 2.2))
    return w, 0.0


def write_tiles(E, stops):
    ids = {}
    for e in E:
        for k in "ab": ids.setdefault(e[k], len(ids))
    pos = np.zeros((len(ids), 2)); byt = {}; sb = {}
    for i, e in enumerate(E): pos[ids[e["a"]]] = e["p"][0, :2]; pos[ids[e["b"]]] = e["p"][-1, :2]; byt.setdefault(e["t"], []).append(i)
    for s in stops: sb.setdefault(s[0], []).append(s)
    tot = 0; q8 = lambda v: np.clip(np.round(v), 0, 255).astype(np.uint8)
    for t, l in byt.items():
        assert l == list(range(l[0], l[0] + len(l))); T = [E[i] for i in l]; loc, names = {}, {}
        for e in T:
            for k in "ab": loc.setdefault(ids[e[k]], len(loc))
        P = np.concatenate([e["p"] for e in T]); fr = [frame(e) for e in T]; ss = [(i - l[0], *s[1:]) for i in l for s in sorted(sb.get(i, []), key=lambda s: (s[1], s[2]))]; q = lambda v, k: np.clip(np.round(v / k), -32768, 32767).astype(np.int16)
        dl = lambda v: np.diff(v, prepend=0).astype(np.int16)              # wrapping deltas compress better
        A = dict(nid=np.array(list(loc), np.uint32), ea=np.array([loc[ids[e["a"]]] for e in T], np.uint16), eb=np.array([loc[ids[e["b"]]] for e in T], np.uint16), en=np.array([names.setdefault(e["name"] or "", len(names)) for e in T], np.uint16), ep=q8([len(e["p"]) for e in T]),
            px=dl(q(P[:, 0] - t[0] * TILE, .05)), pz=dl(q(P[:, 1] - t[1] * TILE, .05)), py=dl(q(P[:, 2], .02)), ec=q8([CLS.index(e["cls"]) for e in T]), el=q8([e["lf"] << 4 | e["lb"] for e in T]), ef=q8([e["fl"] for e in T]), es=q8([e["spd"] for e in T]),
            ew=q8([f[0] * 20 for f in fr]), eh=np.array([round(f[1] * 20) for f in fr], np.int8), et=q8([x * 5 for e in T for x in e["trim"]]), ek=q8([e["ctl"][0] | e["ctl"][1] << 4 for e in T]),
            si=np.array([s[3] for s in ss], np.uint32), se=np.array([s[0] for s in ss], np.uint16), sd=q8([s[1] for s in ss]), sp=np.array([round(s[2] * 10) for s in ss], np.uint16), sa=q8([s[4] | s[5] << 4 for s in ss]))
        assert max(e["L"] for e in T) < 6500 and max(len(e["p"]) for e in T) < 256
        write_gz(OUT / f"{t[0]}_{t[1]}.bin", pack_arrays({"e0": l[0], "names": list(names)}, A)); tot += (OUT / f"{t[0]}_{t[1]}.bin").stat().st_size
    log("tiles", len(byt), "MB", tot / 1e6)
    a = np.array([ids[e["a"]] for e in E]); b = np.array([ids[e["b"]] for e in E]); tl = sorted(byt, key=lambda t: byt[t][0])
    write_gz(OUT / "graph.bin", pack_arrays({"tiles": [[*t, byt[t][0], len(byt[t])] for t in tl]}, dict(nx=np.round(pos[:, 0]).astype(np.int16), nz=np.round(pos[:, 1]).astype(np.int16), a=np.diff(a, prepend=0).astype(np.int32), ba=(b - a).astype(np.int32),
        len=np.array([min(65535, round(e["L"] * 10)) for e in E], np.uint16), cls=q8([CLS.index(e["cls"]) | (128 if e["lb"] == 0 else 0) for e in E]), spd=q8([e["spd"] for e in E]))))
    F = [e for e in E if RANK[e["cls"]] >= 2 and not e["fl"] & 2]; K = [e["p"][rdp(e["p"] * [1, 1, 1], 1.2)] for e in F]; P = np.concatenate(K)
    write_gz(OUT / "far.bin", pack_arrays({"cls": CLS}, dict(n=q8([len(k) for k in K]), cls=q8([CLS.index(e["cls"]) for e in F]), lanes=q8([e["lf"] << 4 | e["lb"] for e in F]), spd=q8([e["spd"] for e in F]), x=np.round(P[:, 0]).astype(np.int16), z=np.round(P[:, 1]).astype(np.int16), y=np.round(P[:, 2] * 10).astype(np.int16))))
    log("graph", (OUT / "graph.bin").stat().st_size, "far", (OUT / "far.bin").stat().st_size, len(P))


def parked(E, stops, core_first=True):
    """Parked cars seen by the lidar (0.75-2.5 m high, car-sized) in surveyed parking lots, along curbs and on driveways -> p<tx>_<tz>.bin:
    x,z u16 (tile/65536), h u8 (heading, 256 = full turn), k u8 (height above ground, 1/80 m; 0 = unknown), pk u8 per edge: 1 cars parked on the right of a->b, 2 on the left"""
    c = sqlite3.connect(f"file:{RAW}/opendata/topographic-mapping-physical-area-of-parking-lots/Parking_Lot_-_4326.gpkg?mode=ro", uri=True); t = c.execute("select table_name from gpkg_contents").fetchone()[0]
    env = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}; LOT = shapely.get_parts(shapely.force_2d(shapely.from_wkb([b[0][8 + env[(b[0][3] >> 1) & 7]:] for b in c.execute(f'select geom from "{t}" where geom is not null')]))); LOT = shapely.make_valid(geom_to_local(LOT)); LOT = LOT[(shapely.area(LOT) > 60) & np.isin(shapely.get_type_id(LOT), (3, 6))]; lt = shapely.STRtree(LOT); log("lots", len(LOT))
    byt = {}; [byt.setdefault(e["t"], []).append(i) for i, e in enumerate(E)]; sb = {}; [sb.setdefault(s[0], []).append(s) for s in stops]; M = 24; rng = np.random.default_rng(7); size = n = 0
    if "core" in sys.argv: byt = {t: l for t, l in byt.items() if -5 <= t[0] <= 5 and -6 <= t[1] <= 3}
    for t, l in sorted(byt.items(), key=lambda q: math.hypot(q[0][0] + .5, q[0][1] + 1.5)):
        x0, z0 = t[0] * TILE - M, t[1] * TILE - M; S = TILE + 2 * M; H = np.nan_to_num(raster("dsm", x0, z0, x0 + S, z0 + S) - raster("dtm", x0, z0, x0 + S, z0 + S), nan=9.); car = (H > .75) & (H < 2.5); used = np.zeros_like(car); out = []
        def look(A, x, z): i = np.clip((z - z0).astype(int), 0, S - 1), np.clip((x - x0).astype(int), 0, S - 1); return A[i]
        def add(x, z, h, k=None):
            j = np.arange(-2, 2.1, .5); lx = np.concatenate([x + math.sin(h) * j, x + math.sin(h) * j + math.cos(h) * .7, x + math.sin(h) * j - math.cos(h) * .7]); lz = np.concatenate([z - math.cos(h) * j, z - math.cos(h) * j + math.sin(h) * .7, z - math.cos(h) * j - math.sin(h) * .7]); v = look(H, lx, lz); v = v[(v > .75) & (v < 2.5)]
            used[np.clip((lz - z0).astype(int), 0, S - 1), np.clip((lx - x0).astype(int), 0, S - 1)] = True
            if 0 <= x - t[0] * TILE < TILE and 0 <= z - t[1] * TILE < TILE: out.append((x, z, h, float(np.percentile(v, 80)) if k is None and len(v) > 4 else 0))
        for g in LOT[lt.query(shapely.box(x0, z0, x0 + S, z0 + S))]:
            r = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g)); d = np.diff(r[:3], axis=0); d = d[np.argmax(np.hypot(*d.T))]; th = math.atan2(d[1], d[0])
            for rot in (0, math.pi / 2):
                a = th + rot; ux, uz = math.cos(a), math.sin(a); b = shapely.get_coordinates(g); u, v = b @ [ux, uz], b @ [-uz, ux]; nu, nv = int((u.max() - u.min()) * 2) + 1, int((v.max() - v.min()) * 2) + 1
                if nu * nv > 1.2e6 or min(nu, nv) < 4: continue
                U, V = np.meshgrid(u.min() + np.arange(nu) / 2, v.min() + np.arange(nv) / 2); X, Z = U * ux - V * uz, U * uz + V * ux; ins = shapely.contains_xy(g, X, Z); inb = (X > x0) & (X < x0 + S - 1) & (Z > z0) & (Z < z0 + S - 1); m = ins & inb & look(car & ~used, X, Z)
                if m.sum() < 20: continue
                sc = nd.uniform_filter(m.astype(np.float32), (9, 4), mode="constant"); ok = sc > .8          # u = across the cars, v = along them
                for _ in range(80):
                    row = ok.sum(1); j = int(row.argmax())
                    if row[j] < 3: break
                    i = 0; R = ok[max(0, j - 1):j + 2].any(0)
                    while i < nu:
                        if R[i]:
                            q = min(nu - 1, i + 1); q = q if R[q] else i; x, z = X[j, q], Z[j, q]; h = math.atan2(-uz, -ux) + (math.pi if rng.random() < .4 else 0); add(x + rng.normal(0, .06), z + rng.normal(0, .06), h + rng.normal(0, .015)); i = q + 5
                        else: i += 1
                    ok[max(0, j - 9):j + 10] = False
        pk = np.zeros(len(l), np.uint8)
        for li, i in enumerate(l):
            e = E[i]; rk = RANK[e["cls"]]
            if e["cls"] in ("motorway", "trunk", "service") or e["fl"] & 7 or e["L"] < 22: continue
            hw, sh = frame(e); hw = min(hw, 9); L = seglen(e["p"]); a, b = e["trim"][0] + 7, L[-1] - e["trim"][1] - 7
            if b - a < 6: continue
            s = np.arange(a, b, 1.0); j = np.clip(np.searchsorted(L, s, side="right") - 1, 0, len(L) - 2); d = (e["p"][j + 1, :2] - e["p"][j, :2]); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; p = e["p"][j, :2] + d * (s - L[j])[:, None]; nr = np.column_stack([-d[:, 1], d[:, 0]]); rate = [0, 0]; cl = []
            for k, sd in enumerate((1, -1)):
                o = sh * sd + hw - 1.05; q = p + nr * sd * o; v = look(H, *q.T); w = look(H, *(q - nr * sd * .5).T); isc = ((v > .75) & (v < 2.4)) | ((w > .75) & (w < 2.4)); emp = (v < .5) & (w < .5); kn = isc | emp; r = isc.sum() / max(1, kn.sum()); f = kn.mean(); cl.append((q, isc, emp)); rate[k] = r if f > .25 else (.42 if (hash(e["name"]) + k) % 2 else .08) if rk <= 1 else 0
            if rk >= 2 and not (rk >= 3 and e["lf"] < 2 and e["lb"]): rate = [r if r > .33 and (e["lf"] if k == 0 else (e["lb"] or e["lf"])) >= (2 if rk >= 3 else 1) else 0 for k, r in enumerate(rate)]
            if hw < 3.3: rate[int(np.argmin(rate))] = 0
            if hw < 2.6: rate = [0, 0]
            for k, sd in enumerate((1, -1)):
                if rate[k] < .06: continue
                q, isc, emp = cl[k]; ii = 0; cnt = 0; blk = [x[2] if x[1] == 0 else L[-1] - x[2] for x in sb.get(i, []) if (x[1] == 0) == (sd == 1)]
                while ii < len(s) - 5:
                    c5 = isc[ii:ii + 5]; un = ~(isc | emp)[ii:ii + 5]; go = c5.mean() > .55 or (un.mean() > .5 and rng.random() < rate[k] * .75)
                    if go and not any(abs(s[ii] - y) < (28 if rk >= 2 else 12) for y in blk):
                        m = ii + 2; h = math.atan2(d[m, 0], -d[m, 1]); rev = sd < 0 and (e["lb"] > 0) or (rng.random() < .1 and rk <= 1); add(*(q[m] + nr[m] * sd * rng.normal(0, .08)), h + (math.pi if rev else 0) + rng.normal(0, .012), None if c5.mean() > .55 else 0); cnt += 1; ii += 6 + int(rng.random() < .45)
                    else: ii += 1
                if cnt * 6 > (b - a) * .12: pk[li] |= 1 << k
            if rk <= 2:                                                       # driveways: car-sized blobs square to the street
                for sd in (1, -1):
                    skip = -9
                    for m in range(0, len(s), 1):
                        if s[m] - skip < 2.8: continue
                        for off in (3.4, 5.2, 7.2, 9.4):
                            o = sh * sd + hw + off; q = p[m] + nr[m] * sd * o; u = np.array([-1.9, -.9, 0, .9, 1.9]); P = q + nr[m] * u[:, None]; A = np.concatenate([P, P + d[m] * .6, P - d[m] * .6]); B = np.concatenate([P + d[m] * 2.3, P - d[m] * 2.3])
                            if look(car, *A.T).mean() > .93 and look(car, *B.T).mean() < .45 and look(H, *B.T).max() < 6 and not look(used, *q[:, None]).any() and np.ptp(look(H, *P.T)) > .25: add(q[0], q[1], math.atan2(nr[m, 0] * sd, -nr[m, 1] * sd) + (math.pi if rng.random() < .3 else 0)); skip = s[m]; break
        o = np.array(out) if out else np.zeros((0, 4)); o = o[np.lexsort((np.floor(o[:, 0] / 64), np.floor(o[:, 1] / 64)))] if len(o) else o
        write_gz(OUT / f"p{t[0]}_{t[1]}.bin", pack_arrays({}, dict(x=np.clip((o[:, 0] - t[0] * TILE) * 64, 0, 65535).astype(np.uint16), z=np.clip((o[:, 1] - t[1] * TILE) * 64, 0, 65535).astype(np.uint16), h=(np.round(o[:, 2] / (2 * math.pi) * 256) % 256).astype(np.uint8), k=np.clip(o[:, 3] * 80, 0, 255).astype(np.uint8), pk=pk))); n += len(o); size += (OUT / f"p{t[0]}_{t[1]}.bin").stat().st_size
        if n and t in ((0, -2), (0, -1), (-3, -3)) or len(o) == 0 and False: log(t, len(o))
    log("parked", n, "MB", size / 1e6)


if __name__ == "__main__":
    a = sys.argv[1:] or ["graph", "parked"]
    if "graph" in a:
        E = build_edges(); controls(E); st = signals(E); halfwidths(E); divided(E); E, st = order_edges(E, st); pickle.dump((E, st), open(TMP / "graph.pkl", "wb")); log("saved"); write_tiles(E, st)
    if "tiles" in a: write_tiles(*pickle.load(open(TMP / "graph.pkl", "rb")))
    if "parked" in a: parked(*pickle.load(open(TMP / "graph.pkl", "rb")))
