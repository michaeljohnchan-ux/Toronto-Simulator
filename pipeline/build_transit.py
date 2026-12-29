"""Transit network -> public/data/transit/{net.json,net.bin}.
Buses and most streetcars: the real TTC schedule (GTFS, Open Government Licence - Toronto), map-matched to the shared road / track graph of build_roads.py.
Trains, and streetcar routes that are on construction diversion or replaced by buses in this feed, are written by hand (transit_routes.py) as waypoints and routed on the
same graph with a turn-aware Dijkstra; their stops are the OSM stop_position / platform nodes the path passes.
Always run transit_timetable.mjs afterwards (headways, phases): python3 pipeline/build_transit.py && node pipeline/transit_timetable.mjs"""
import heapq, json, pickle, sys, time, collections
import numpy as np, shapely
from scipy.spatial import cKDTree
from scipy import ndimage as nd
from common import *
from transit_routes import UNION_DOORS

OUT = DATA / "transit"
RIGHT = lambda d: np.array([-d[1], d[0]])
CACHE = RAW / "transit_cache.pkl"

# ---------------------------------------------------------------- graph
class Graph:
    """directed edges 2*i (forward) / 2*i+1 (backward) over connector-to-connector pieces."""
    def __init__(s, segs, kind):
        s.kind = kind; s.E = []; s.out = collections.defaultdict(list)
        for r in segs:
            xz, L = r["xz"], None
            L = np.r_[0, np.cumsum(np.hypot(*np.diff(xz, axis=0).T))]; T = L[-1]
            c = sorted({(round(a, 7), k) for k, a in r["conn"]})
            if len(c) < 2: continue
            for (a, ka), (b, kb) in zip(c[:-1], c[1:]):
                if b - a < 1e-6: continue
                sa, sb = a * T, b * T; m = (L > sa + .05) & (L < sb - .05)
                ks = np.r_[sa, L[m], sb]; P = np.column_stack([np.interp(ks, L, xz[:, 0]), np.interp(ks, L, xz[:, 1])])
                q = lambda v: np.interp(ks, L, v.astype(float))
                e = dict(a=ka, b=kb, P=P, y=q(r["y"]), g=q(r["ground"]), fl=np.where(q(r["tunnel"]) > .5, 2, np.where((q(r["bridge"]) > .5) | (q(r["level"]) > .5), 1, 0)).astype(np.uint8),
                         len=float(sb - sa), ow=r["oneway"], cls=r["cls"], sub=r["sub"], name=r["name"], w=r["width"], lanes=r["lanes"], lv=q(r["level"]))
                i = len(s.E); s.E.append(e); s.out[ka].append(2 * i); s.out[kb].append(2 * i + 1)
        s.pts = np.concatenate([e["P"] for e in s.E]); s.eid = np.concatenate([np.full(len(e["P"]), i) for i, e in enumerate(s.E)]); s.tree = cKDTree(s.pts); s.e0 = np.r_[0, np.cumsum([len(e['P']) for e in s.E])]
        s.dir = []
        for e in s.E:
            P = e["P"]; a = P[min(len(P) - 1, 1)] - P[0]; b = P[-1] - P[-2]; s.dir += [(a / np.hypot(*a), b / np.hypot(*b)), (-b / np.hypot(*b), -a / np.hypot(*a))]
        s.wrong = np.zeros(len(s.E) * 2); s.used = set()      # used: tracks the other direction runs on; avoided where there is a second track
        if kind != "road": s._sides()
    def _sides(s):
        """fraction of an edge with a parallel track on its right-hand side: trains keep right."""
        tp = []; td = []; te = []
        for i, e in enumerate(s.E):
            P = e["P"]; n = max(1, int(e["len"] // 6)); L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; k = (np.arange(n) + .5) / n * L[-1]
            q = np.column_stack([np.interp(k, L, P[:, 0]), np.interp(k, L, P[:, 1])]); d = np.column_stack([np.interp(np.minimum(k + 1, L[-1]), L, P[:, j]) - np.interp(np.maximum(k - 1, 0), L, P[:, j]) for j in (0, 1)])
            d /= np.hypot(*d.T)[:, None] + 1e-9; tp.append(q); td.append(d); te.append(np.full(n, i))
        tp, td, te = np.concatenate(tp), np.concatenate(td), np.concatenate(te); T = cKDTree(tp); R = 14 if s.kind in ("subway", "light_rail") else 7
        right, left = np.zeros(len(s.E)), np.zeros(len(s.E))
        for i, nb in enumerate(T.query_ball_point(tp, R)):
            nb = np.array(nb); v = tp[nb] - tp[i]; d = td[i]; al = v @ d; la = v @ RIGHT(d); m = (np.abs(al) < 4) & (np.abs(la) > 2) & (np.abs(td[nb] @ d) > .97) & (te[nb] != te[i])
            if m.any(): (right if la[m][np.argmin(np.abs(la[m]))] > 0 else left)[te[i]] += 1
        n = np.bincount(te, minlength=len(s.E)); s.wrong[0::2] = right / n; s.wrong[1::2] = left / n
    def cost(s, de, soft=0):
        e = s.E[de >> 1]; L = e["len"]
        if s.kind == "road":
            if (e["ow"] == 1 and de & 1) or (e["ow"] == -1 and not de & 1): return 1e9
            return L * {"motorway": 3, "trunk": 1.5, "primary": 1, "secondary": 1, "tertiary": 1.15, "unclassified": 1.7, "residential": 2.2, "service": 4}.get(e["cls"], 50)
        k = {"tram": 25, "subway": 25, "light_rail": 25, "gauge": 0.35}[s.kind]; k = soft or k; return L * (1 + k * s.wrong[de]) * (1.6 if de >> 1 in s.used else 1) + (3 if s.kind != "gauge" else 0.5)
    def near(s, p, r):
        ids = s.tree.query_ball_point(p, r); return {int(k) for k in s.eid[ids]}
    def route(s, stages, start=None, goal=None, cap=1e18):
        """stages: list of sets of undirected edge ids to pass in order. Returns directed edges."""
        lim = .55 if s.kind != "road" else -.75; dist = {}; prev = {}; H = []; N = len(stages)
        def push(d, st, pr):
            if d < dist.get(st, 1e18): dist[st] = d; prev[st] = pr; heapq.heappush(H, (d, st))
        for de in ([start] if start is not None else [x for i in stages[0] for x in (2 * i, 2 * i + 1)]):
            c = s.cost(de)
            if c < 1e8: push(c, (de, 1), None)
        while H:
            d, st = heapq.heappop(H)
            if d > dist[st]: continue
            if d > cap: return None
            de, k = st
            if goal is not None and k == N and de not in goal: pass
            elif k < N and (de >> 1) in stages[k]: push(d, (de, k + 1), prev[st] if prev[st] is None else prev[st]); continue
            if k == N and (goal is None or de in goal):
                out = []; 
                while st is not None: out.append(st); st = prev[st]
                out = out[::-1]; s.stage = [k for _, k in out]; return [x for x, _ in out]
            e = s.E[de >> 1]; node = e["a"] if de & 1 else e["b"]; t = s.dir[de][1]
            for nx in s.out[node]:
                if nx >> 1 == de >> 1: continue
                dt = float(t @ s.dir[nx][0])
                if dt < lim: continue
                c = s.cost(nx)
                if c > 1e8: continue
                push(d + c + (0 if s.kind != "road" else (1 - dt) * 25) + (1 - dt) * 4, (nx, k), st)
        return None
    def match(s, pts, rad, step, close=4000):
        """map-match a polyline: stage-to-stage bounded Dijkstra over directed edges. Returns directed edges, or None."""
        lim = .5 if s.kind != "road" else -.75; stages = []
        for i, p in enumerate(pts):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; t = t / (np.hypot(*t) + 1e-9); c = {}
            for r in (rad, rad * 2):
                for k in s.tree.query_ball_point(p, r):
                    e = int(s.eid[k]); P = s.E[e]["P"]; a = max(0, min(len(P) - 2, k - s.e0[e])); d = P[a + 1] - P[a]; dd = np.hypot(*d) + 1e-9
                    if abs(d @ t) / dd < .55: continue
                    q = abs((p - P[a]) @ RIGHT(d / dd)); c[e] = min(c.get(e, 1e9), q)
                if c: break
            if c: stages.append((p, c, t))
        if len(stages) < 3: return None
        cur = {}
        for e, q in stages[0][1].items():
            for de in (2 * e, 2 * e + 1):
                if s.cost(de) < 1e8: cur[de] = (q * 3 + s.cost(de, 6) * .1, (de, None))
        miss = run = 0
        for (p0, _, _), (p, C, _) in zip(stages[:-1], stages[1:]):
            gap = np.hypot(*(p - p0)); lo = min(v[0] for v in cur.values()); D = {}; H = [(c, de) for de, (c, _) in cur.items()]; heapq.heapify(H); best = dict((de, v) for de, v in cur.items()); new = {}
            for limit in (gap * 6 + 400, close):
                tgt = {2 * e + b for e in C for b in (0, 1)}
                while H:
                    c, de = H[0]
                    if c > lo + limit or (new and c > min(v[0] for v in new.values()) + 160): break
                    heapq.heappop(H)
                    if D.get(de) or c > best[de][0]: continue
                    D[de] = 1
                    if de in tgt: new[de] = (c + C[de >> 1] * 3, best[de][1])
                    e = s.E[de >> 1]; node = e["a"] if de & 1 else e["b"]; t = s.dir[de][1]
                    for nx in s.out[node]:
                        if nx >> 1 == de >> 1: continue
                        dt = float(t @ s.dir[nx][0])
                        if dt < lim: continue
                        k = s.cost(nx, 6)
                        if k > 1e8: continue
                        k = c + k + (1 - dt) * (25 if s.kind == "road" else 4)
                        if k < best.get(nx, (1e18,))[0]: best[nx] = (k, (nx, best[de][1])); heapq.heappush(H, (k, nx))
                if new: break
            if new: cur = new
            else:
                miss += 1
                if '-d' in sys.argv: print('   miss', p.round(), [s.E[e]['name'] for e in C][:4], 'from', [s.E[d >> 1]['name'] for d in list(cur)[:3]])
            if new: run = 0
            else:
                run += 1
                if run >= 2:                                                 # track or road missing from the map (private bus loop): jump straight across
                    lk = min(cur.values(), key=lambda v: v[0]); cur = {2 * e + b: (lk[0] + 500 + q * 3, (2 * e + b, lk[1])) for e, q in C.items() for b in (0, 1) if s.cost(2 * e + b) < 1e8} or cur; run = 0
            if miss > 40: return None
        l = min(cur.values(), key=lambda v: v[0])[1]; out = []
        while l: out.append(l[0]); l = l[1]
        return out[::-1]
    def line(s, des):
        P, Y, G, F, W = [], [], [], [], []
        for n, de in enumerate(des):
            e = s.E[de >> 1]; q = slice(None, None, -1) if de & 1 else slice(None); a = 0
            off = np.zeros(len(e["P"])); 
            if s.kind == "road": off += 0 if e["ow"] else e["w"] / 2 - 1.95 if e["lanes"] >= 4 else min(e["w"] / 2 - 1.8, 1.9)
            if s.kind == "road" and e["ow"]: off += max(0, e["w"] / 2 - 1.95) if e["lanes"] > 1 else 0
            P.append(e["P"][q][a:]); Y.append(e["y"][q][a:]); G.append(e["g"][q][a:]); F.append(e["fl"][q][a:]); W.append(off[a:])
        return np.concatenate(P), np.concatenate(Y), np.concatenate(G), np.concatenate(F), np.concatenate(W)

def arclen(P): return np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]

def resample(P, extra, maxd=8.0):
    L = arclen(P); keep = np.r_[True, np.diff(L) > .02]; P = P[keep]; L = L[keep]; extra = [x[keep] for x in extra]
    ks = [0.0]
    for a, b in zip(L[:-1], L[1:]): n = max(1, int(np.ceil((b - a) / maxd))); ks += list(a + (b - a) * np.arange(1, n + 1) / n)
    ks = np.array(ks); return np.column_stack([np.interp(ks, L, P[:, 0]), np.interp(ks, L, P[:, 1])]), [np.interp(ks, L, x) for x in extra], ks

def smooth_corners(P, rmin=0.0, it=2):
    return P

def offset(P, w):
    d = np.gradient(P, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; w = nd.gaussian_filter1d(w, 1.2, mode="nearest"); return P + np.column_stack([-d[:, 1], d[:, 0]]) * w[:, None]

def main():
    t0 = time.time(); wait_for_memory(3); GT = pickle.load(open(RAW / "gtfs_digest.pkl", "rb")); ALL = roads(subtype="rail"); print("roads", time.time() - t0, flush=True)
    G = {k: Graph([r for r in ALL if r["subtype"] == "rail" and r["cls"] == c], k) for k, c in (("tram", "tram"), ("subway", "subway"), ("light_rail", "light_rail"), ("gauge", "standard_gauge"))}
    def shape(n): a = np.array([(q[1], q[2]) for q in GT["shapes"][n]]); return np.column_stack(ll_to_local(a[:, 0], a[:, 1]))
    pats = gtfs_patterns(GT); near = set()
    for p in pats:
        for sh in p["shapes"]: P, _, _ = resample(shape(sh), [], 12.0); near.update(map(tuple, np.unique((P // 40).astype(int), axis=0)))
    near = {(a + i, b + j) for a, b in near for i in (-1, 0, 1) for j in (-1, 0, 1)}
    RD = [r for r in roads(subtype="road") if r["cls"] in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service") and r["sub"] not in ("driveway", "parking_aisle", "alley")]
    RD = [r for r in RD if any(tuple(q) in near for q in (r["xz"][::3] // 40).astype(int))]
    SG_ROADS = [r for r in roads(subtype="road") if r["name"] and r["cls"] in ("primary", "secondary", "tertiary", "residential", "unclassified")]; G["road"] = Graph(RD, "road"); print({k: len(g.E) for k, g in G.items()}, time.time() - t0, flush=True)
    # street crossings
    byname = collections.defaultdict(list)
    for r in RD:
        if r["name"]: byname[r["name"]].append(r)
    def street(n):
        m = [k for k in byname if k == n or k.startswith(n + " ")]
        if not m: raise SystemExit("street? " + n)
        return [r for k in m for r in byname[k]]
    def cross(a, b):
        A, B = street(a), street(b); ca = {k: r for r in A for k, _ in r["conn"]}; best = []
        for r in B:
            for k, at in r["conn"]:
                if k in ca:
                    L = arclen(r["xz"]); best.append([np.interp(at * L[-1], L, r["xz"][:, j]) for j in (0, 1)])
        if best: return np.mean(best, axis=0) if np.ptp(np.array(best), axis=0).max() < 120 else np.array(best[0])
        PA = np.concatenate([r["xz"] for r in A]); PB = np.concatenate([r["xz"] for r in B]); d, i = cKDTree(PA).query(PB); return PB[np.argmin(d)]
    # stops
    keep = {"stop_position", "platform", "bus_stop", "subway_station", "railway_station", "stop"}
    K = [r for r in overture("infrastructure", ["geometry", "names", "class", "source_tags", "level"]).to_pylist() if r["class"] in keep - {"stop"}]
    KG = wkb_to_local([r["geometry"] for r in K]); S = []
    for r, g in zip(K, KG):
        t = dict(r["source_tags"] or []); c = g.centroid; S.append(dict(n=(r["names"] or {}).get("primary"), x=c.x, z=c.y, c=r["class"], t=t, lv=r["level"]))
    def station(kind, name):
        key = {"subway": "subway", "light_rail": "light_rail", "gauge": "train"}[kind]
        return [(s["x"], s["z"]) for s in S if s["n"] == name and s["c"] == "stop_position" and (s["t"].get(key) == "yes" or (kind == "light_rail" and s["t"].get("light_rail")))]
    SG = json.load(open(DATA / "furniture" / "signals.json"))["signals"]; JT = cKDTree([(q["x"], q["z"]) for q in SG]); print("junctions", len(SG), flush=True)
    from transit_routes import ROUTES, GTRAM, ARTIC
    ROUTES = ROUTES + gtfs_routes(pats, shape, GTRAM, ARTIC)
    ENDS = dict(LW=(-14590, 8095), LE=(22396, -20467), MI=(-19997, 8098), KI=(-21399, -6512), BR=(-10361, -24497), RH=(-3631, -24494), ST=(5454, -24497), NT0=(-19997, 8098), NT1=(21548, -24499))
    legs, meta, arr = [], [], collections.defaultdict(list); fails = []
    stopsAll = {k: v for k, v in dict(tram=[s for s in S if s["c"] == "stop_position" and s["t"].get("tram") == "yes"], subway=[s for s in S if s["c"] == "stop_position" and s["t"].get("subway") == "yes"],
        light_rail=[s for s in S if s["c"] == "stop_position" and s["t"].get("light_rail") == "yes"], gauge=[s for s in S if s["c"] == "stop_position" and s["t"].get("train") == "yes"], road=[s for s in S if s["c"] == "bus_stop" and "TTC" in (s["t"].get("network") or "TTC") or s["c"] == "bus_stop" and "Toronto Transit" in (s["t"].get("network") or "")]).items()}
    tramplat = [s for s in S if s["c"] in ("bus_stop", "platform") and s["t"].get("tram") == "yes"]
    PF = [r for r in overture("infrastructure", ["geometry", "class", "source_tags", "level"]).to_pylist() if r["class"] == "platform"]; PG = []
    for r, q in zip(PF, wkb_to_local([r["geometry"] for r in PF])):
        t = dict(r["source_tags"] or [])
        if t.get("bus") == "yes" or t.get("tram") == "yes" or q.geom_type == "Point": continue
        if (t.get("layer") or t.get("level") or "0").startswith("-") or t.get("tunnel") or t.get("covered") == "yes" and t.get("subway") == "yes": continue      # same rule as build_structures_emit.py: these are not drawn
        PG += [x for x in getattr(q.buffer(1.8, cap_style="flat", join_style="mitre") if "Line" in q.geom_type else q, "geoms", [q.buffer(1.8, cap_style="flat", join_style="mitre") if "Line" in q.geom_type else q]) if x.area > 30]
    PT = shapely.STRtree(PG); TRK = shapely.STRtree([shapely.LineString(r["xz"]) for r in ALL if r["cls"] == "standard_gauge"]); SPOT = {}; plats = []
    STR = {k: cKDTree([(s["x"], s["z"]) for s in v]) for k, v in stopsAll.items()}; TPT = cKDTree([(s["x"], s["z"]) for s in tramplat])
    def berth(c, P, s, TL, rid):
        """centre the train on its platform (stop nodes are usually at one end of it); lat < 0: platform on the left, > 0 right, 0 both. Where the map has no platform, one is laid beside the track."""
        U0 = c[1] == "Toronto Union Station"; w = np.arange(max(TL / 2 if U0 else 0, c[0] - 450), min(s[-1], c[0] + 450), 4.0); X = np.column_stack([np.interp(w, s, P[:, j]) for j in (0, 1)]); d = np.gradient(X, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; n = np.c_[-d[:, 1], d[:, 0]]; cov = {}
        for sd in (-1, 1):
            q = shapely.linestrings(np.stack([X + n * sd * 1.3, X + n * sd * 3.9], 1)); m = np.zeros(len(w), bool); m[np.unique(PT.query(q, predicate="intersects")[0])] = True; lb, k = nd.label(nd.binary_closing(np.pad(m, 6), iterations=5)[6:-6]); best = None
            for j in range(1, k + 1):
                i = np.flatnonzero(lb == j); a, b = w[i[0]], w[i[-1]]
                if b - a < min(110, TL * .65): continue
                e = max(0, a - c[0], c[0] - b)
                if e < 160 and (best is None or b - a - 3 * e > best[2]): best = (a, b, b - a - 3 * e)
            if best: cov[sd] = best
        if cov:
            sd = max(cov, key=lambda k: cov[k][1] - cov[k][0]); a, b = cov[sd][:2]; other = -sd in cov and cov[-sd][0] < (a + b) / 2 - 30 and cov[-sd][1] > (a + b) / 2 + 30
            if other: a, b = max(a, cov[-sd][0]), min(b, cov[-sd][1])
            m = float(np.clip((a + b) / 2, TL / 2 + 1, s[-1] - TL / 2 - 1)); lat = 0.0 if other else 3.2 * sd; L = b - a
        else:
            m = float(np.clip(c[0], TL / 2 + 1, s[-1] - TL / 2 - 1)); L = min(TL, 300); t = np.linspace(m - L / 2, m + L / 2, int(L // 12) + 2); X = np.column_stack([np.interp(t, s, P[:, j]) for j in (0, 1)]); d = np.gradient(X, axis=0); d /= np.hypot(*d.T)[:, None]; n = np.c_[-d[:, 1], d[:, 0]]
            free = {sd: len(TRK.query(shapely.Polygon(np.r_[X + n * sd * 2.4, (X + n * sd * 6.2)[::-1]]), predicate="intersects")) for sd in (1, -1)}; sd = min(free, key=lambda k: free[k]); ring = np.r_[X + n * sd * 1.62, (X + n * sd * 5.0)[::-1]]; lat = 3.2 * sd
            if not any(shapely.Polygon(ring).buffer(-.3).intersects(shapely.Polygon(q)) for q in plats): plats.append(np.round(ring, 2).tolist())
            print("  ++ platform", rid, c[1], "tracks in the way", free)
        if cov and not U0:            # the mapped platform is too far from the mapped track: a strip closes the gap to the train
            for sd in ((1, -1) if lat == 0 else (int(np.sign(lat)),)):
                t = np.arange(max(a, m - TL / 2 - 8), min(b, m + TL / 2 + 8), 6.0); X = np.column_stack([np.interp(t, s, P[:, j]) for j in (0, 1)]); d = np.gradient(X, axis=0); d /= np.hypot(*d.T)[:, None]; n = np.c_[-d[:, 1], d[:, 0]] * sd; g = np.full(len(t), np.inf)
                for i, ln in enumerate(shapely.linestrings(np.stack([X, X + n * 5.5], 1))):
                    for k in PT.query(ln, predicate="intersects"): g[i] = min(g[i], shapely.Point(X[i]).distance(shapely.intersection(ln, PG[k])))
                lb, k = nd.label(nd.binary_dilation(np.isfinite(g) & (g > 2.15), iterations=1) & np.isfinite(g))
                for j in range(1, k + 1):
                    i = np.flatnonzero(lb == j)
                    if len(i) < 5: continue
                    ring = np.r_[X[i] + n[i] * 1.62, (X[i] + n[i] * np.maximum(g[i] + .3, 1.9)[:, None])[::-1]]; q = shapely.Polygon(ring).buffer(0)
                    if q.area < 1 or any(q.intersection(shapely.Polygon(o).buffer(0)).area > .4 * q.area for o in plats): continue
                    plats.append(np.round(ring, 2).tolist()); print("  ++ gap closed", rid, c[1], "side", sd, len(i) * 6, "m, up to", round(float(g[i].max()), 1))
        if U0: m = float(s[np.argmin(np.hypot(P[:, 0] - 541, P[:, 1] + 237))])      # both directions stop at the same spot: the train turns back in place
        i = min(np.searchsorted(s, m), len(s) - 1); q = np.array([np.interp(m, s, P[:, j]) for j in (0, 1)]); v = P[i] - P[i - 1]; v = v / np.hypot(*v); q = q + np.array([-v[1], v[0]]) * (lat or 3.2); print("   ", rid, c[1], "moved", round(m - c[0]), "platform", round(L), "side", lat)
        return (m, c[1], float(q[0]), float(q[1]), lat, c[5])
    for R in ROUTES:
        g = G[R["graph"]]; rec = {k: v for k, v in R.items() if k not in ("legs", "graph")}; rec["graph"] = R["graph"]; rec["legs"] = []; last = None; ok = True
        for LG in R["legs"]:
            if "match" in LG:
                des = g.match(LG["match"], 9 if g.kind != "road" else 13, 90)
                if not des: fails.append((R["id"], "match")); ok = False; break
                st = []; LG = {**LG, "via": []}
            else: st = []; des = None
            for w in LG["via"]:
                if isinstance(w, str) and "/" in w: a, b = [q.strip() for q in w.split("/")]; p = cross(a, b); rr = 26 if g.kind != "road" else 22; ids = g.near(p, rr)
                elif isinstance(w, str) and w[0] == "@": ids = g.near(ENDS[w[1:]], 14)
                elif isinstance(w, str):
                    ids = set()
                    for p in station(R["graph"], w): ids |= g.near(p, 10) if LG.get("reverse") and g.kind == "gauge" and w != "Toronto Pearson Terminal 1" else g.near(p, 3.5) or g.near(p, 12)      # the way back may use the next track
                else: ids = g.near(w[:2], w[2] if len(w) > 2 else 15)
                if not ids: print("  !! no edges at", R["id"], w); ok = False
                st.append(ids)
            if des: pass
            elif not all(st): fails.append((R["id"], "stage")); ok = False; break
            if des: pass
            elif LG.get("reverse") and last is not None:                       # double-ended: leave along the arrival track
                start = last[-1] ^ 1; k = len(last) - 1; ln = g.E[start >> 1]["len"]; lead = [start]
                while ln < LG["reverse"] and k > 0: k -= 1; lead.append(last[k] ^ 1); ln += g.E[last[k] >> 1]["len"]
                g.used = {d >> 1 for d in last} if g.kind == "gauge" else set(); des = g.route([{lead[-1] >> 1}] + st[1:], lead[-1]); g.used = set()
                if des: des = lead[:-1] + des
            else: des = g.route(st)
            if not des: print("  !! no path", R["id"], LG["via"]); fails.append((R["id"], LG["via"])); ok = False; break
            closed = len(R["legs"]) == 1
            if closed:                                                       # make a true loop: come back onto the very first edge
                sg_ = getattr(g, "stage", None)
                if des[-1] == des[0]: des = des[:-1]
                else:
                    best = None; ln = [g.E[d >> 1]["len"] for d in des]; head = []; a = 0      # allow trimming up to 350 m at either end of the loop
                    while a < len(des) // 4 and sum(ln[:a]) < 350: head.append(des[a]); a += 1
                    b = 0
                    while b < len(des) // 4 and sum(ln[len(ln) - b:]) < 350:
                        back = g.route([{des[-1 - b] >> 1}], des[-1 - b], goal=set(head), cap=(best[0] if best else 9000))
                        if back:
                            k = head.index(back[-1]); c = sum(g.E[d >> 1]["len"] for d in back[1:-1]) + 1.5 * (sum(ln[:k]) + sum(ln[len(ln) - b:]))
                            if best is None or c < best[0]: best = (c, k, b, back)
                        b += 1
                    if best: _, k, b, back = best; sg_ = sg_ and sg_[k:]; des = des[k:len(des) - b] + back[1:-1] if len(back) > 1 else des[k:len(des) - b - 1]
                    else: print("  ?? open loop", R["id"]); closed = False
                g.stage = sg_
            last = des; P, Y, Gd, F, W = g.line(des); P0 = P
            if closed and (gap := float(np.hypot(*(P[0] - P[-1])))) > 1:        # the map gap (e.g. the Spadina Stn tram tunnel) fell on the loop seam: bridge it
                print("  seam", R["id"], round(gap)); P, Y, Gd, F, W = (np.concatenate([q, q[:1]]) for q in (P, Y, Gd, F, W)); P0 = P
            P, (Y, Gd, F, W), s = resample(P, [Y, Gd, F.astype(float), W]); F = np.round(F).astype(np.uint8)
            if g.kind == "road": P = offset(P, W); s = arclen(P)
            # -------- stops on the path
            cand = []; T = cKDTree(P)
            def project(x, z):
                d, i = T.query((x, z)); best = (1e9, 0, 0)
                for a in range(max(0, i - 2), min(len(P) - 1, i + 2)):
                    v = P[a + 1] - P[a]; L2 = v @ v; u = np.clip((np.array([x, z]) - P[a]) @ v / max(L2, 1e-9), 0, 1); q = P[a] + v * u; dd = np.hypot(x - q[0], z - q[1]); lat = float((np.array([x, z]) - q) @ RIGHT(v / np.sqrt(L2 + 1e-9)))
                    if dd < best[0]: best = (dd, s[a] + u * np.sqrt(L2), lat)
                return best
            tol = {"tram": 1.5, "subway": 2.2, "light_rail": 2.0, "gauge": 2.4, "road": 13}[g.kind]
            sel = set(i for q in STR[R["graph"]].query_ball_point(P, tol + 5) for i in q)
            only = R.get("stops")
            if "gstops" in LG:                                              # schedule stops, in order, with their times
                pos = 0.0; sel = (); ex = 0.0; pq = None
                for nm, x, z, ta, td in LG["gstops"]:
                    dd = np.hypot(P[:, 0] - x, P[:, 1] - z); ex += np.hypot(x - pq[0], z - pq[1]) if pq else 0; pq = (x, z); m = (s >= pos - 1) & (s < pos + ex * 2.2 + 450)
                    if not m.any(): continue
                    dd = np.where(m, dd, 1e9); ok_ = np.flatnonzero(dd < max(25, dd.min() + 6)); a = ok_[0]; b = next((q for q in range(a, len(dd)) if q + 1 >= len(dd) or dd[q + 1] > max(25, dd.min() + 6)), a); i = a + int(np.argmin(dd[a:b + 1]))
                    if dd[i] > 45: continue
                    a = max(0, i - 1); b = min(len(P) - 1, i + 1); v = P[b] - P[a]; L2 = v @ v; u = np.clip((np.array([x, z]) - P[a]) @ v / max(L2, 1e-9), 0, 1); q = P[a] + v * u
                    ss = s[a] + u * (s[b] - s[a]); lat = float((np.array([x, z]) - q) @ RIGHT(v / np.sqrt(L2 + 1e-9)))
                    if cand and ss - cand[-1][0] < 25: continue
                    cand.append((ss, nm, x, z, lat, "", ta, td)); pos = ss; ex = 0.0
            for i in sel:
                q = stopsAll[R["graph"]][i]; d, ss, lat = project(q["x"], q["z"])
                if d > tol or (g.kind == "road" and lat < .3) or not q["n"]: continue
                if only and q["n"] not in only: continue
                if g.kind == "road":                                        # pole must face the way we travel: right side already guarantees it on two-way roads
                    if q["t"].get("tram") == "yes" and q["t"].get("bus") != "yes": continue
                cand.append((ss, q["n"], q["x"], q["z"], lat, q["t"].get("ref", "")))
            if g.kind == "tram" and "gstops" not in LG:
                have = np.array([c[0] for c in cand] or [-1e9])
                for i in set(i for q in TPT.query_ball_point(P, 11) for i in q):
                    q = tramplat[i]; d, ss, lat = project(q["x"], q["z"])
                    if d < 9 and lat > .8 and q["n"] and np.abs(have - ss).min() > 60: cand.append((ss, q["n"], q["x"], q["z"], lat, q["t"].get("ref", "")))
            if "gstops" in LG and len(cand) < .7 * len(LG["gstops"]): print("  ?? stops", R["id"], len(cand), len(LG["gstops"]))
            cand.sort(); stops = []; gap = 20 if "gstops" in LG else {"tram": 70, "subway": 250, "light_rail": 150, "gauge": 500, "road": 150}[g.kind]
            for c in cand:
                if stops and c[0] - stops[-1][0] < gap:
                    if g.kind == "gauge" and c[0] > stops[-1][0]: stops[-1] = c
                    continue
                stops.append(c)
            if g.kind == "gauge" and only:
                for nm in only:                                             # stations whose stop node sits on the other track
                    if any(c[1] == nm for c in stops): SPOT.setdefault(nm, []).extend((c[2], c[3]) for c in stops if c[1] == nm); continue
                    cc = [project(x, z) + (x, z) for x, z in SPOT.get(nm, []) + station("gauge", nm) + ([(536, -240)] if nm == only[0] else [])]
                    cc = [q for q in cc if q[0] < 60]
                    if cc: q = min(cc); stops.append((q[1], nm, q[3], q[4], 0.0, ""))
                    else: print("  ?? no stop", R["id"], nm)
                TL = {"go12": 339.9, "go10": 286.7, "upx": 78.9, "via": 180.9}[R["veh"]]; stops = [berth(c, P, s, TL, R["id"]) for c in sorted(stops)]
            # -------- vertical profile
            tun = F == 2; br = F == 1
            if g.kind == "subway":
                des_y = Gd - 12.0
                for c in stops:                                               # level through stations
                    m = np.abs(s - c[0]) < 90
                    if tun[m].all(): des_y[m] = np.median(Gd[m]) - 12.0
                Yn = np.where(tun, des_y, Y); 
                if P[:, 0].max() > 1500 and P[:, 0].min() < 2200:
                    v = br & (P[:, 0] > 1350) & (P[:, 0] < 2250) & (P[:, 1] < -3300) & (P[:, 1] > -4000); Yn[v] = Y[v] - 6.4  # Prince Edward Viaduct lower deck
                Yn = grade(Yn, tun, s, .045); Yn = nd.gaussian_filter1d(Yn, 3, mode="nearest"); Y = Yn
                for c in stops:
                    m = np.abs(s - c[0]) < 82
                    if tun[m].all(): Y[m] = np.median(Y[m])
                Y = nd.gaussian_filter1d(Y, 1.0, mode="nearest")
            elif tun.any():
                dep = {"tram": 7.5, "light_rail": 13, "gauge": 0, "road": 0}[g.kind]; Yn = np.where(tun, np.minimum(Gd, nd.minimum_filter1d(Gd, 5)) - dep, Y); Y = nd.gaussian_filter1d(grade(Yn, tun, s, .07 if g.kind == "tram" else .05), 1.5, mode="nearest") if dep else Y
            Y = nd.gaussian_filter1d(Y, {"gauge": 4, "tram": .8, "road": .8}.get(g.kind, 1), mode="nearest")
            # -------- signal junctions crossed at grade
            sig = []
            if g.kind in ("tram", "road", "light_rail"):
                for j in sorted(set(i for q in JT.query_ball_point(P[F == 0], 16) for i in q)) if (F == 0).any() else []:
                    J = SG[j]; hits = []
                    for a in range(1, len(P)):                                  # every pass of the junction (loops pass twice)
                        if (np.hypot(P[a, 0] - J["x"], P[a, 1] - J["z"]) < 17) and not (np.hypot(P[a - 1, 0] - J["x"], P[a - 1, 1] - J["z"]) < 17) and F[a] == 0: hits.append(a)
                    for a in hits:
                        i = np.searchsorted(s, s[a] - 14); i = min(max(i, 0), len(P) - 2); v = P[i + 1] - P[i]; h = np.degrees(np.arctan2(v[0], -v[1])) % 360
                        k = min(range(len(J["arms"])), key=lambda q: abs((J["arms"][q]["h"] - h + 180) % 360 - 180)); A = J["arms"][k]
                        if abs((A["h"] - h + 180) % 360 - 180) > 45: continue
                        L = v @ v; u = ((np.array(A["stop"]) - P[i]) @ v) / max(L, 1e-9); ss = s[i] + u * np.sqrt(L); ss = float(np.clip(ss, s[a] - 22, s[a] + 6)); sig.append((max(0.0, ss - 1.0), J["id"], k))
                sig.sort(); o = []
                for q in sig:
                    if not o or q[0] - o[-1][0] > 24: o.append(q)
                sig = o
            k = thin(P, Y, F, .10 if g.kind == "road" else .015, 48 if g.kind == "road" else 16); P, Y, F, s = P[k], Y[k], F[k], s[k]; so = arclen(P); fix = lambda v: float(np.interp(v, s, so))
            stops = [(fix(c[0]),) + tuple(c[1:]) for c in stops]; sig = [(fix(q[0]),) + tuple(q[1:]) for q in sig]; s = so
            i0 = sum(len(a) for a in arr["y"]); q = np.round(P * 100).astype(np.int64); base = q[0].tolist()
            arr["d"].append(np.diff(q, axis=0, prepend=q[:1]).astype(np.int16).ravel()); arr["y"].append(np.round(Y * 100).astype(np.int16)); arr["f"].append(F)
            assert np.abs(np.diff(q, axis=0)).max() < 32000
            rec["legs"].append(dict(closed=int(closed), sign=LG.get("sign", R["name"]), o=i0, n=len(P), base=base, len=round(float(s[-1]), 2),
                stops=[[round(c[0], 1), c[1], round(c[2], 1), round(c[3], 1), round(c[4], 1), c[5]] + ([c[6], c[7]] if len(c) > 6 else []) for c in stops], sig=[[round(a, 1), b, c] for a, b, c in sig]))
            if "gturn" in LG and stops:
                k = next((c for c in stops if len(c) > 6 and c[6] >= LG["gturn"]), stops[-1]); rec["legs"][-1].update(sign2=LG["sign2"], turn=round(k[0] - 5, 1), period=LG["period"])
            elif "turn" in LG:
                k = next((i for i, q in enumerate(g.stage) if q > LG["turn"] + 1), len(g.stage) - 1); rec["legs"][-1].update(sign2=LG["sign2"], turn=round(sum(g.E[d >> 1]["len"] for d in des[:k + 1]), 1))
        if ok and rec["legs"]:
            meta.append(rec); print(R["id"], R["name"], [(round(l["len"]), len(l["stops"]), len(l["sig"])) for l in rec["legs"]], f"{time.time()-t0:.0f}s", flush=True)
            if "-v" in sys.argv: [print("    ", l["sign"], ":", " · ".join(c[1] for c in l["stops"])) for l in rec["legs"]]
    A = {k: np.concatenate(v) for k, v in arr.items()}
    write_gz(OUT / "net.bin", pack_arrays({"routes": meta, "plats": plats, "access": access(meta, stopsAll, SG_ROADS)}, A)); print("fails", fails); print((OUT / "net.bin").stat().st_size, len(A["y"]))

def access(meta, stopsAll, RD):
    """street-level entrances: [station, mode, x, z, heading of the street side] for heavy rail and subway stations. The runtime moves the player between here and the platform."""
    st = collections.defaultdict(list)
    for r in meta:
        if r["mode"] in ("go", "up", "via", "subway"):
            for l in r["legs"]: [st[("rail" if r["mode"] != "subway" else "subway", q[1])].append((q[2], q[3])) for q in l["stops"]]
    N = [r for r in RD if r["name"] and r["cls"] in ("primary", "secondary", "tertiary", "residential", "unclassified") and not r["tunnel"].any() and not r["bridge"].any()]; T = shapely.STRtree([shapely.LineString(r["xz"]) for r in N]); out = []
    for (m, nm), p in st.items():
        if nm == "Toronto Union Station": out += [[nm, m, *q] for q in UNION_DOORS]; continue
        grp = [np.mean(p, axis=0)] if m == "subway" else [np.array(q) for q in p]; c = shapely.MultiPoint(grp); i = int(T.nearest(c)); g = T.geometries[i]; d = shapely.shortest_line(g, c); a = np.array(d.coords[0]); b = np.array(d.coords[-1]); v = b - a; L = np.hypot(*v)
        if L < 1: k = g.project(shapely.Point(a)); t = np.subtract(g.interpolate(k + 2).coords[0], g.interpolate(max(0, k - 2)).coords[0]); v = np.array([-t[1], t[0]]); L = np.hypot(*v)
        v = v / max(L, 1e-6); e = a + v * (N[i]["width"] / 2 + 2.6); out.append([nm, m, round(float(e[0]), 1), round(float(e[1]), 1)]); print("  entrance", m, nm, N[i]["name"], out[-1][2:], "from platform", round(float(np.hypot(*(b - a)))))
    return out

def every(P, d):
    L = arclen(P); n = max(2, int(L[-1] / d) + 1); k = np.linspace(0, L[-1], n); return np.column_stack([np.interp(k, L, P[:, 0]), np.interp(k, L, P[:, 1])])

def thin(P, Y, F, tol, maxd):
    keep = [0]; i = 0; n = len(P)
    while i < n - 1:
        j = i + 1
        while j + 1 < n and F[j + 1] == F[i] and np.hypot(*(P[j + 1] - P[i])) < maxd:
            q = P[i + 1:j + 1]; v = P[j + 1] - P[i]; L = np.hypot(*v) + 1e-9; u = ((q - P[i]) @ v) / L**2
            if np.abs((q - P[i]) @ np.array([-v[1], v[0]]) / L).max() > tol or np.abs(Y[i + 1:j + 1] - (Y[i] + u * (Y[j + 1] - Y[i]))).max() > .12: break
            j += 1
        keep.append(j); i = j
    return np.array(keep)

AB = dict(St="Street", Ave="Avenue", Blvd="Boulevard", Rd="Road", Dr="Drive", Cres="Crescent", Pkwy="Parkway", Crt="Court", Ct="Court", Pl="Place", Sq="Square", Ln="Lane", Gdns="Gardens", Cir="Circle", Trl="Trail", Hts="Heights", Terr="Terrace", Gt="Gate", Mt="Mount")
def nice(n):
    n = n.replace("Opposite ", "").split(" - ")[0]
    if "Station" in n: return n.split(" Station")[0] + " Station"
    n = n.split(" at ")[-1] if " at " in n else n
    for t in (" North Side", " South Side", " East Side", " West Side", " (Farside)", " Far Side"): n = n.replace(t, "")
    w = n.split(" "); return " ".join(AB.get(q, q) if i or q == "Mt" else q for i, q in enumerate(w))

def gtfs_patterns(GT):
    """one pattern per route: the busiest midday weekday shape in each direction, whole schedule headway"""
    by = collections.defaultdict(lambda: ([], []))
    for (rt, d, sh, hs), p in GT["pat"].items():
        ty = GT["routes"][rt]["route_type"]
        if ty not in ("0", "3") or rt in ("5", "6") or not p["stops"] or (ty == "0" and "Replacement" in hs): continue
        by[rt][int(d)].append((sum(36000 <= q < 54000 for q in p["dep"]), sh, hs, p["stops"]))
    out = []
    for rt, (a, b) in by.items():
        if not a and not b: continue
        r = GT["routes"][rt]; pick = []
        for l in (a, b):
            if l: pick.append(max(l, key=lambda q: (q[0], len(q[3]))))
        if max(q[0] for q in pick) < 5: continue
        n = max(q[0] for q in pick); out.append(dict(rt=rt, type=r["route_type"], long=r["route_long_name"], head=int(np.clip(18000 / n, 150, 1800)), shapes=[q[1] for q in pick], heads=[q[2] for q in pick], stops=[q[3] for q in pick]))
    return out

def gtfs_routes(pats, shape, GTRAM, ARTIC):
    R = []
    for p in pats:
        tram = p["type"] == "0"
        if tram and p["rt"] not in GTRAM: continue
        pre = GTRAM.get(p["rt"], {}).pop("prefix", None) if tram else None
        if pre: q = next(q for q in pats if q["rt"] == pre); p = {**p, "shapes": [q["shapes"][0]] + p["shapes"], "heads": [p["heads"][0]] + p["heads"], "stops": [q["stops"][0]] + p["stops"]}
        pts, gs, t0, turn, sg = [], [], 0, None, []
        for k, (sh, hs, st) in enumerate(zip(p["shapes"], p["heads"], p["stops"])):
            P = every(shape(sh), 45.0 if tram else 60.0); pts.append(P[1:-1] if len(P) > 8 else P); b = st[0][4]
            if k == len(p["shapes"]) - 1 and k: turn = t0
            for i, nm, lon, lat, ta, td, _ in st: x, z = ll_to_local(lon, lat); gs.append((nice(nm), float(x), float(z), int(ta - b + t0), int(td - b + t0)))
            t0 += st[-1][4] - b + 180; to = hs.split(" towards ")[-1].replace("Station", "Stn").replace(" - ", " ")
            sg.append(f"{p['rt']} {p['long'].upper()} to {to}")
        P = np.concatenate(pts); leg = dict(sign=sg[0], match=np.r_[P, pts[0][:2]], gstops=gs, period=int(t0))
        if len(sg) > 1: leg.update(gturn=turn, sign2=sg[-1])
        R.append(dict(id=p["rt"], name=p["long"], graph="tram" if tram else "road", mode="streetcar" if tram else "bus", veh="flexity" if tram else "bus18" if p["rt"] in ARTIC else "bus12", color="#da251d" if tram else "#c8322b", legs=[leg], **{"head": p["head"], **GTRAM.get(p["rt"], {})}))
    return R

def grade(y, tun, s, g):
    """raise tunnels toward their portals so nothing exceeds grade g; open track keeps its surveyed height."""
    if not tun.any() or tun.all(): return y
    o = np.where(~tun, y, -1e9); f = o.copy(); b = o.copy()
    for i in range(1, len(y)): f[i] = max(f[i], f[i - 1] - g * (s[i] - s[i - 1]))
    for i in range(len(y) - 2, -1, -1): b[i] = max(b[i], b[i + 1] - g * (s[i + 1] - s[i]))
    return np.where(tun, np.maximum(y, np.maximum(f, b)), y)

if __name__ == "__main__": main()
