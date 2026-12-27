"""Street heights: takes the lidar noise, construction pits, tunnel mouths and building edges out of the drawn terrain (public/data/terrain/<tile>.bin) under streets, lanes and their sidewalks.
Order: build_terrain, build_structures (with fix_railbeds --apply, fix_rail_grades), smooth_roads, clear_tracks; again after any change of tracks or bridges.
 1. a network of 4 m stations along every ground-level street and lane. Stations that hang on the rest of the city only by a step (> 12.5 %) are pits or lumps: their height is unknown.
 2. a robust vertical alignment along the streets (crest and sag curves; bends shorter than about 60 m are noise) that fills the unknown stretches between the ends that are known.
 3. the 4 m terrain nodes under the pavement and sidewalks follow that alignment and keep the real cross fall; further out they return to the lidar.
The untouched tiles are kept in RAW/terrain_before_roads; a tile somebody else rewrote since our last run becomes the new starting point.
python3 smooth_roads.py [--dry DIR]"""
import gzip, sys, time
import numpy as np, shapely, scipy.sparse as sp, scipy.sparse.linalg as spl
from scipy import ndimage as nd
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from common import *
from build_ground import C
SRC, BASE, LAST = DATA / "terrain", RAW / "terrain_before_roads", RAW / "terrain_after_roads"
ST = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
S = 4; NX, NZ = (TX1 - TX0 + 1) * TILE // S + 1, (TZ1 - TZ0 + 1) * TILE // S + 1; X0, Z0 = TX0 * TILE, TZ0 * TILE
PAVED = ["ROAD", "JUNCTION", "TRACK", "CROSSWALK", "BIKE", "MEDIAN", "TRACKROW"]; WALKS = ["SIDEWALK", "CURB", "APRON", "WALK", "PAVE", "LANE"]


def read(f):
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); m = h["meta"]; _, o, c = h["arrays"]["d"]
    return np.cumsum(np.frombuffer(b, "<i2", c, 4 + n + o).reshape(m["n"], m["n"]).astype(np.int32), 1) * .02 + m["base"]
def write(f, a):
    b = float(np.floor(a.min())); q = np.round((a - b) / .02).astype(np.int32); write_gz(f, pack_arrays({"n": len(a), "base": b}, {"d": np.diff(q, axis=1, prepend=0).astype(np.int16)}))
def ours(a, b):
    """the shipped tile is still our output: the same bytes, or only lowered at a few nodes beside tracks (clear_tracks.py)"""
    if a.read_bytes() == b.read_bytes(): return True
    d = read(b) - read(a); return d.max() < .03 and (d < -.03).mean() < .03
def bil(A, P): return nd.map_coordinates(A, [(P[:, 1] - Z0) / S, (P[:, 0] - X0) / S], order=1, mode="nearest")


def pack(f):
    b = f.read_bytes(); b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b; n = struct.unpack("<I", b[:4])[0]; T = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4"); return {k: np.frombuffer(b, T[t], m, 4 + n + o) for k, (t, o, m) in json.loads(b[4:4 + n])["arrays"].items()}
def tracks():
    """x, z, bed height every metre along the railway and open subway tracks the structures module draws"""
    out = []
    for f in sorted((DATA / "structures").glob("*_*.bin")):
        a = pack(f); o = 0; ox, oz = np.array(f.stem.split("_"), int) * TILE
        for i, m in enumerate(a.get("rn", ())):
            s = np.arange(o, o + m); o += m
            if a["rb"][i] not in (5, 6): continue
            q = np.c_[a["sx"][s] / 50 - 128 + ox, a["sz"][s] / 50 - 128 + oz, a["sy"][s] / 100]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]; t = np.arange(0, L[-1] + 1, 1.); out.append(np.c_[[np.interp(t, L, q[:, v]) for v in range(3)]].T)
    return np.concatenate(out)


def decks():
    """outlines and heights of the drawn road decks (structures packs; everything the ground does not draw itself) -> polygons, (x, z, y) samples along their centre lines"""
    poly, mid, give = [], [], {}
    for f in sorted((DATA / "structures").glob("*_*.bin")):
        a = pack(f)
        if "rn" not in a: continue
        o = 0; ox, oz = (np.array(f.stem.split("_"), int) * TILE); X, Z, Yd, A = a["sx"] / 50 - 128 + ox, a["sz"] / 50 - 128 + oz, a["sy"] / 100, a["sa"] / 32767 * np.pi
        for i, m in enumerate(a["rn"]):
            s = np.arange(o, o + m); o += m
            if a["rb"][i] not in (0, 1, 2): continue
            nx, nz = -np.sin(A[s]), np.cos(A[s]); l, r = a["sl"][s] / 10, a["sr"][s] / 10; sk, e = a["se"][s] >> 7, a["se"][s] >> 4 & 1
            gr = np.abs(np.diff(Yd[s])) / np.hypot(np.diff(X[s]), np.diff(Z[s])).clip(.5); st = (gr > .115) & (a["rb"][i] == 0); run = np.zeros(m - 1, bool)      # a deck that dives at its end follows a hole in the lidar: that part becomes an embankment
            for order in (range(m - 1), range(m - 2, -1, -1)):
                w = [j for j in order if not sk[j]][:5]; hit = [i_ for i_, j in enumerate(w) if st[j]]
                if hit and min(e[j] for j in (s[0] * 0, m - 1)) == 0: run[w[:hit[-1] + 1]] = True
            for j in range(m - 1):
                if run[j] and not sk[j] and (e[j] or e[j + 1]) and Yd[s].max() < 30: give.setdefault(f.name, []).append(int(s[j])); continue
                if sk[j] or not (e[j] or e[j + 1]): continue
                q = s[j:j + 2]; poly.append(shapely.Polygon([(X[q[0]] - nx[j] * l[j], Z[q[0]] - nz[j] * l[j]), (X[q[1]] - nx[j + 1] * l[j + 1], Z[q[1]] - nz[j + 1] * l[j + 1]), (X[q[1]] + nx[j + 1] * r[j + 1], Z[q[1]] + nz[j + 1] * r[j + 1]), (X[q[0]] + nx[j] * r[j], Z[q[0]] + nz[j] * r[j])])); mid += [(X[q[0]] * (1 - t) + X[q[1]] * t, Z[q[0]] * (1 - t) + Z[q[1]] * t, Yd[q[0]] * (1 - t) + Yd[q[1]] * t) for t in np.arange(0, 1.01, .125)]
    return shapely.STRtree(shapely.make_valid(np.array(poly, object))), np.array(mid), give


def stations(H):
    """4 m stations of ground-level streets and lanes: P, way, half width, edges (i, j, metres), straight-on triples (a, b, c), deck ends (index, height)"""
    P, W, HW, E, T, node, legs, fix, NAME, WANT, out_ = [], [], [], [], [], {}, {}, {}, [], [], {}
    DT, mid, give = decks(); mt = cKDTree(mid[:, :2]); n = 0; R = [r for r in roads((X0 - 60, Z0 - 60, X0 + (NX - 1) * S + 60, Z0 + (NZ - 1) * S + 60), "road") if r["cls"] in ST or (r["cls"] == "service" and r["sub"] != "parking_aisle")]
    for w, r in enumerate(R):
        c = r["xz"]; up = r["bridge"] | r["tunnel"] | (r["level"] != 0); L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        con = [(min(max(p, 0), 1) * L[-1], k) for k, p in r["conn"]]; s = np.linspace(0, L[-1], max(2, int(round(L[-1] / S)) + 1))
        for q, _ in con: s[np.abs(s - q).argmin()] = q
        s = np.unique(s); p = np.c_[np.interp(s, L, c[:, 0]), np.interp(s, L, c[:, 1])]; u = np.interp(s, L, up.astype(float)) > 0; o = (p[:, 0] < X0) | (p[:, 0] > X0 + (NX - 1) * S) | (p[:, 1] < Z0) | (p[:, 1] > Z0 + (NZ - 1) * S); yy = np.interp(s, L, r["y"]); ids = np.full(len(s), -1); want = np.full(len(s), np.nan)
        if u.any():                                    # what the map calls a bridge but no deck covers is an approach: the ground has to carry it at the height the bridge has
            on = np.zeros(len(s), bool); on[np.unique(DT.query(shapely.points(p), predicate="intersects")[0])] = True; on &= np.abs(mid[mt.query(p)[1], 2] - yy) < 3; g_ = bil(H, p); k = u & ~on & (r["cls"] != "service") & ~np.interp(s, L, r["tunnel"].astype(float)).astype(bool) & (yy - g_ < 7) & (yy - g_ > -1.5) & (np.abs(np.gradient(yy, s) if len(s) > 1 else 0) < .5)
            if on.any(): k &= np.abs(s[:, None] - s[on]).min(1) < 60
            k |= u & ~on & nd.binary_closing(k, iterations=4); want[k] = np.where(np.abs(np.gradient(yy, s))[k] < .1, yy[k], np.inf); u = u & ~k      # inf: where the map's own height dives the line is free
        at = {int(np.abs(s - q).argmin()): k for q, k in con}
        for i in np.flatnonzero(~u & ~o):
            k = at.get(int(i))
            if k is not None and k in node: ids[i] = node[k]
            else:
                ids[i] = n; n += 1; P.append(p[i]); W.append(w); HW.append(r["width"] / 2); WANT.append(want[i])
                if k is not None: node[k] = ids[i]
        for i in range(len(s) - 1):
            if ids[i] >= 0 and ids[i + 1] >= 0 and ids[i] != ids[i + 1]: E.append((ids[i], ids[i + 1], s[i + 1] - s[i]))
            elif (ids[i] >= 0) != (ids[i + 1] >= 0) and not o[i:i + 2].any():
                a, b = (i, i + 1) if ids[i] >= 0 else (i + 1, i); d_, j = mt.query(p[a]); d2, j2 = mt.query(p[b]); fix[ids[a]] = mid[j, 2] if d_ < 5 and abs(mid[j, 2] - yy[a]) < 1 else yy[a]; out_[ids[a]] = (p[b] - p[a]) / max(np.hypot(*(p[b] - p[a])), .1)
            if i and min(ids[i - 1:i + 2]) >= 0: T.append(ids[i - 1:i + 2])
        for i, k in at.items():
            for d in (-1, 1):
                if 0 <= i + d < len(s) and ids[i] >= 0 and ids[i + d] >= 0: legs.setdefault(k, []).append((ids[i + d], w, d))
        NAME.append((r["name"], r["cls"]))
    P = np.array(P)
    for k, l in legs.items():                          # the straight continuation of a street across a node, whatever way it belongs to
        o = node[k]; done = set()
        for a in range(len(l)):
            best = min(((float(np.dot(P[l[a][0]] - P[o], P[l[b][0]] - P[o]) / (np.hypot(*(P[l[a][0]] - P[o])) * np.hypot(*(P[l[b][0]] - P[o])) + 1e-9)), b) for b in range(len(l)) if b != a), default=(1, 0))
            if best[0] < -.85 and l[a][1] != l[best[1]][1] and (best[1], a) not in done: done.add((a, best[1])); T.append((l[a][0], o, l[best[1]][0]))
    return P, np.array(W), np.array(HW), np.array([e[:2] for e in E]), np.array([e[2] for e in E]), np.array(T), fix, NAME, np.array(WANT), DT, mid, mt, give, out_


def align(P, E, D, T, raw, w0, anchor, L=11.0, it=12):
    """robust smoothing spline over the network. w0 = 0 where the raw height is not to be believed"""
    n = len(P); da, db = np.hypot(*(P[T[:, 0]] - P[T[:, 1]]).T).clip(1), np.hypot(*(P[T[:, 2]] - P[T[:, 1]]).T).clip(1); r = np.arange(len(T)); m = 2 / (da + db)
    B = sp.csr_matrix((np.r_[m / da, -m / da - m / db, m / db], (np.r_[r, r, r], np.r_[T[:, 0], T[:, 1], T[:, 2]])), (len(T), n)); K = (B.T @ sp.diags(L ** 4 * (da + db) / 2 / S) @ B).tocsc()
    G = sp.csr_matrix((np.r_[1 / D, -1 / D], (np.r_[np.arange(len(D))] * 1 if 0 else np.r_[np.arange(len(D)), np.arange(len(D))], np.r_[E[:, 0], E[:, 1]])), (len(D), n)); K = K + 2e-3 * (G.T @ G).tocsc(); y = raw.copy(); w = w0.copy()
    for _ in range(it):
        A = K + sp.diags(w + anchor[0] + 1e-9); y = spl.spsolve(A.tocsc(), w * raw + anchor[0] * anchor[1] + 1e-9 * raw); w = w0 / np.sqrt(1 + ((y - raw) / .07) ** 2) ** 1.5
    return y


def lap(out, P, y, fix, outw, dst):
    """the ground mesh bends every 8 m, so in front of an abutment with a drop behind it the street would sink: there the deck is drawn some metres further back, over the street"""
    M = out[::2, ::2]; h8 = lambda q: nd.map_coordinates(M, [(q[:, 1] - Z0) / 8, (q[:, 0] - X0) / 8], order=1, mode="nearest"); pk = {f: pack(f) for f in sorted((DATA / "structures").glob("*_*.bin"))}; ends = []
    for f, a in pk.items():
        o = 0; ox, oz = np.array(f.stem.split("_"), int) * TILE
        for i, m in enumerate(a.get("rn", ())):
            s = o; o += int(m)
            if a["rb"][i] in (0, 1, 2) and m > 1:
                for j, k, l in ((s, s + 1, s), (o - 1, o - 2, o - 2)):
                    if not a["se"][l] >> 7: ends.append((f, j, a["sx"][j] / 50 - 128 + ox, a["sz"][j] / 50 - 128 + oz, a["sy"][j] / 100, a["sx"][k] / 50 - 128 + ox, a["sz"][k] / 50 - 128 + oz))
    E_ = np.array([e[2:] for e in ends]); t_ = cKDTree(E_[:, :2]); tp = cKDTree(P); todo = {}
    for i, u in outw.items():
        q = [k for k in t_.query_ball_point(P[i], 7) if abs(E_[k, 2] - fix[i]) < .6]
        for k in q:
            e, d = E_[k], E_[k, :2] - E_[k, 3:5]; d = d / max(np.hypot(*d), .1)
            if np.dot(d, u) > -.7: continue
            t = np.arange(0, 13, 1.); L = e[:2] + d * t[:, None]; w = np.array([-d[1], d[0]]) * 4.5; dist, n = tp.query(L)
            if dist.max() > 5: continue
            un = np.unique(n); tu = (P[un] - e[:2]) @ d; so = np.argsort(tu); yy = np.interp(t, tu[so], y[un][so]); sag = np.max([yy - .03 * abs(v) * 1.5 - h8(L + w * v) for v in (-1, 0, 1)], 0); big = np.flatnonzero(sag > .25); good = np.flatnonzero((sag < .1) & (t > (big.max() if len(big) else 0)))
            if sag.max() > .25 and len(good) and abs(yy[12] - e[2]) < 1.6: T = good[0]; todo[ends[k][:2]] = (L[int(T)], yy[int(T)] + .03)
            else:                                      # otherwise the end only has to meet the drawn ground
                c = float(h8(e[None, :2])[0]) + .02; g0 = e[2] - c
                if .05 < abs(g0) < .06 * np.hypot(*(E_[k, :2] - E_[k, 3:5])): todo[ends[k][:2]] = (e[:2], c)
    for f in {k[0] for k in todo}:
        r = bytearray(gzip.decompress(f.read_bytes())); m = struct.unpack("<I", r[:4])[0]; A = json.loads(r[4:4 + m])["arrays"]; ox, oz = np.array(f.stem.split("_"), int) * TILE; T = dict(u16="<u2", i16="<i2", i32="<i4", u32="<u4", f32="<f4")
        for (g, j), (q, h) in todo.items():
            if g != f: continue
            for n_, v in (("sx", (q[0] - ox + 128) * 50), ("sz", (q[1] - oz + 128) * 50), ("sy", h * 100)): t, o, _ = A[n_]; b = np.array([round(v)], T[t]).tobytes(); r[4 + m + o + j * len(b):4 + m + o + (j + 1) * len(b)] = b
        if dst: write_gz(f, bytes(r))
    return [(k[0].stem, k[1], v[0].round().tolist()) for k, v in todo.items()]


def main(dry=None):
    t0 = time.time(); log = lambda *a: print(*a, f"[{time.time() - t0:.0f}s]", flush=True); BASE.mkdir(exist_ok=True); LAST.mkdir(exist_ok=True); H = np.zeros((NZ, NX)); fresh = []
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            f = f"{tx}_{tz}.bin"
            if not (BASE / f).exists() or not (LAST / f).exists() or not ours(LAST / f, SRC / f):
                if not dry or not (BASE / f).exists(): (BASE / f).write_bytes((SRC / f).read_bytes())
                fresh.append(f)
            H[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257] = read(BASE / f)
    log("tiles; new starting point for", len(fresh)); P, W, HW, E, D, T, fix, NAME, want, DT, mid, mt, give, outw = stations(H); raw = bil(H, P); n = len(P); log("stations", n, "deck ends", len(fix))
    gr = np.abs(raw[E[:, 0]] - raw[E[:, 1]]) / np.maximum(D, 2); g = gr < .125; lab = connected_components(sp.csr_matrix((np.ones(g.sum()), (E[g, 0], E[g, 1])), (n, n)), directed=False)[1]; all_ = connected_components(sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)), directed=False)[1]
    sz, tot = np.bincount(lab), np.bincount(all_); unk = (sz[lab] < 150) & (sz[lab] < .4 * tot[all_])
    log("steps", (~g).sum(), "stations cut off by steps", unk.sum())
    ms = np.zeros(n); np.maximum.at(ms, E.ravel(), np.repeat(gr, 2)); kn = np.flatnonzero(~unk); d_, j_ = cKDTree(P[kn]).query(P, distance_upper_bound=9); c_ = np.isfinite(d_) & unk & (ms < .125) & (sz[lab] >= 6); c_[c_] = np.abs(raw[c_] - raw[kn[j_[c_]]]) < .3; c_ = np.isin(lab, np.unique(lab[c_])) & unk; unk &= ~c_; log("of these level with a street beside them:", c_.sum())
    for _ in range(2):                                 # the shoulder of a pit is dug away too
        s = unk[E[:, 0]] != unk[E[:, 1]]; unk[E[s].ravel()] = True
    aw, ay = np.zeros(n), np.zeros(n)
    unk |= np.isinf(want); k = np.isfinite(want); aw[k], ay[k], unk[k] = .6, want[k], True
    bad = {i for i in fix for j in fix if W[i] == W[j] and i != j and np.hypot(*(P[i] - P[j])) < 16 and abs(fix[i] - fix[j]) > .125 * np.hypot(*(P[i] - P[j]))}; unk[list(bad)] = True; log('deck ends that contradict each other:', len(bad)); [(fix.pop(i), outw.pop(i, 0)) for i in bad]
    for i, v in fix.items():                           # streets meet their bridges
        if abs(v - raw[i]) < 5: aw[i], ay[i] = 6.0, v; unk[i] |= abs(v - raw[i]) > .15
    lo = np.flatnonzero(aw > 0); t_ = cKDTree(P[lo]); d_, j_ = t_.query(P, distance_upper_bound=80); c_ = np.isfinite(d_) & (aw == 0); c_[c_] = (ay[lo[j_[c_]]] - raw[lo[j_[c_]]] > .15) & (np.abs(ay[lo[j_[c_]]] - raw[c_]) < 6) & (d_[c_] < np.clip((ay[lo[j_[c_]]] - raw[lo[j_[c_]]]) / .07, 26, 80)); appr = c_ & (W == W[np.where(np.isfinite(d_), lo[np.minimum(j_, len(lo) - 1)], 0)]); unk |= appr      # the approach is re-graded over some 25 m
    m = unk[E].all(1); lb = connected_components(sp.csr_matrix((np.ones(m.sum()), (E[m, 0], E[m, 1])), (n, n)), directed=False)[1]; m = unk[E[:, 0]] != unk[E[:, 1]]; q = np.where(unk[E[m, 0]], E[m, 0], E[m, 1]); touch_ = np.bincount(lb[np.unique(q)], minlength=n) + np.bincount(lb[(aw > 0) & unk], minlength=n)
    free = unk & (touch_[lb] < 2) & (aw == 0) & np.isnan(want); unk &= ~free; log("stretches held at one end only keep the measured height:", free.sum(), "stations")      # a line drawn on from one end leads anywhere
    m = free[E[:, 0]] != free[E[:, 1]]; q = np.where(free[E[m, 0]], E[m, 0], E[m, 1]); rv = raw.copy()
    if len(q): cy = np.full(n, np.nan); cy[lb[q]] = raw[E[m].sum(1) - q]; cx = np.zeros((n, 2)); cx[lb[q]] = P[q]; f = free & np.isfinite(cy[lb]); lim_ = .05 * np.hypot(*(P - cx[lb]).T) + .3; dv = raw - cy[lb]; f &= dv < -lim_; f[f] = dv[f] > -9; rv[f] = (cy[lb] - lim_ * .3)[f]; log("  of these in a pit, drawn on level:", f.sum())
    y = align(P, E, D, T, rv, np.where(unk, 0., 1.), (aw, ay)); k = unk[E].all(1) & (np.abs(y[E[:, 0]] - y[E[:, 1]]) / np.maximum(D, 2) > .097)
    hill = np.zeros(n, bool)
    if k.any(): d_, _ = cKDTree(P[E[k].ravel()]).query(P, distance_upper_bound=45); svc = np.array([v[1] == "service" for v in NAME])[W]; hill = unk & np.isfinite(d_) & ~svc & ~appr & (aw == 0) & np.isnan(want) & (np.abs(y - raw) < 3)
    unk &= ~hill; log("steep streets left as they are:", hill.sum(), "stations,", "at", P[hill][:1].round().tolist()); y = align(P, E, D, T, rv, np.where(unk, 0., 1.), (aw, ay)); unk |= free & (np.abs(rv - raw) > .3)
    np.savez(RAW / "smooth_roads.npz", fk=np.array(list(fix)), fv=np.array(list(fix.values())), P=P, W=W, HW=HW, E=E, D=D, T=T, raw=raw, y=y, unk=unk, name=np.array([str(a) + "|" + b for a, b in NAME])); d = np.abs(y - raw); log("moved > 5 cm %.1f%%  > 20 cm %.1f%%  > 1 m %.2f%%" % tuple(100 * (d > t).mean() for t in (.05, .2, 1)))
    # --- the terrain nodes
    k = np.repeat(np.arange(len(E)), S); f = np.tile(np.arange(S) / S, len(E)); a, b = E[k, 0], E[k, 1]; A = P[a] + (P[b] - P[a]) * f[:, None]; Ay, Ar, Ah = y[a] + (y[b] - y[a]) * f, raw[a] + (raw[b] - raw[a]) * f, HW[a]; Au = unk[a] | unk[b]
    sv = np.array([v[1] == "service" for v in NAME])[W[a]]; real = cKDTree(A); TR = cKDTree(tracks()[:, :2]); VP, VY, VH = [], [], []      # the drawn ground bends only every 8 m: it has to go on level under the first 11 m of a deck, or it sinks away in front of it
    for i, o_ in outw.items():
        if abs(fix[i] - raw[i]) > 5: continue
        for t in range(2, 12, 1):
            v = P[i] + o_ * t; dv_, j = mt.query(v)
            if dv_ > 3.5: continue
            q = real.query_ball_point(v, 30); q = [k_ for k_ in q if Ay[k_] < mid[j, 2] - 1.5 and np.hypot(*(A[k_] - v)) < Ah[k_] + HW[i] + 7]
            if q or TR.query(v)[0] < 13: break          # a street or a railway passes below
            VP.append(v); VY.append(mid[j, 2] - .14); VH.append(HW[i])
    nv = len(VP); A, Ay, Ar, Ah, Au, a = np.r_[A, VP], np.r_[Ay, VY], np.r_[Ar, VY], np.r_[Ah, VH], np.r_[Au, np.ones(nv, bool)], np.r_[a, np.full(nv, a[~np.array([v[1] == "service" for v in NAME])[W[a]]][0])]; sv = np.r_[sv, np.zeros(nv, bool)]; log("points under deck ends", nv)
    cl = np.zeros((NZ - 1, NX - 1), np.uint8)
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            q = RAW / "ground" / f"c{tx}_{tz}.npz"
            if q.exists(): cl[(tz - TZ0) * 256:(tz - TZ0) * 256 + 256, (tx - TX0) * 256:(tx - TX0) * 256 + 256] = np.load(q)["c"]
    touch = lambda names: nd.binary_dilation(np.pad(np.isin(cl, [C[q] + 1 for q in names]), ((0, 1), (0, 1))), [[1, 1, 0], [1, 1, 0], [0, 0, 0]])      # nodes with such a cell at one of their corners
    pave, walk = touch(PAVED), touch(PAVED + WALKS); jj, ii = np.mgrid[0:NZ, 0:NX]; N = np.c_[ii.ravel() * S + X0, jj.ravel() * S + Z0]; two = [(lambda m_: (lambda d_, i_: (d_, m_[np.minimum(i_, len(m_) - 1)]))(*cKDTree(A[m_]).query(N, distance_upper_bound=70)))(np.flatnonzero(m)) for m in (~sv, sv)]
    st_ = np.where(np.isfinite(two[0][0]), two[0][0] - Ah[two[0][1]], 1e9); lane = (two[1][0] < two[0][0]) & (st_ > 4.5); dq, q = (np.where(lane, two[1][i], two[0][i]) for i in (0, 1)); ok = np.isfinite(dq); q = np.where(ok, q, 0);      # beside a street a lane gives way: it meets the street at the street's height
    R = H.ravel(); Y = np.where(ok, Ay[q], R); e = np.where(ok, dq - Ah[q], 1e9); U = ok & Au[q]
    G = nd.gaussian_filter(H, .8); cross = np.clip(G.ravel() - bil(G, A)[q], -(.03 * dq.clip(0, 70) + .08), .03 * dq.clip(0, 70) + .08); cross[U] = 0; tgt = Y + cross
    near = np.abs(R - Y) < 1.2; cor = ok & ((e < 3) | (U & (e < 5.6)) | (pave.ravel() & (e < 9)) | (walk.ravel() & (e < 6.5) & (near | U))) & (near | U | (e < 1.5)); log("corridor nodes", cor.sum())
    pt = shapely.points(N); ind = np.zeros(len(N), bool); ind[np.unique(DT.query(pt, predicate="intersects")[0])] = True; deep = ind & (dq > 6.5); dm, km = mt.query(N)
    ind &= np.abs(mid[km, 2] - Y) < 1.5; tgt = np.where(ind, np.minimum(tgt, mid[km, 2] - .12), tgt); deep &= mid[km, 2] - Y > -1.5; past = deep & (np.abs(R - Y) > .3); cor &= ~past; U &= ~past      # the ground ends under the first metres of a deck
    idx = np.full(N.shape[0], -1); u = np.flatnonzero(cor); idx[u] = np.arange(len(u)); idx = idx.reshape(NZ, NX); rows = []
    for a, b, c, m in ((idx[:, :-2], idx[:, 1:-1], idx[:, 2:], 1), (idx[:-2], idx[1:-1], idx[2:], 1), (idx[:-2, :-2], idx[1:-1, 1:-1], idx[2:, 2:], .5), (idx[2:, :-2], idx[1:-1, 1:-1], idx[:-2, 2:], .5)):
        k = (a >= 0) & (b >= 0) & (c >= 0); t_ = tgt[u]; k &= (np.abs(t_[a] - t_[b]) < .9) & (np.abs(t_[c] - t_[b]) < .9); rows.append((a[k], b[k], c[k], np.full(k.sum(), m)))
    a, b, c, m = (np.concatenate(v) for v in zip(*rows)); r = np.arange(len(a)); B = sp.csr_matrix((np.r_[m, -2 * m, m], (np.r_[r, r, r], np.r_[a, b, c])), (len(a), len(u))); K = (B.T @ B) * (5.0 / S) ** 4; h = tgt[u].copy(); w = np.ones(len(u))
    for _ in range(3): M = (K + sp.diags(w)).tocsr(); h, info = spl.cg(M, w * tgt[u], x0=h, rtol=1e-6, maxiter=600, M=sp.diags(1 / M.diagonal())); w = 1 / np.sqrt(1 + ((h - tgt[u]) / .06) ** 2)
    out = R.copy(); out[u] = h; log("surface solved", info); corr = h - R[u]; o = np.flatnonzero(~cor & ok & (near | U) & ~past); d2, k = cKDTree(N[u]).query(N[o], k=4, distance_upper_bound=60); fin = np.isfinite(d2); g_ = np.where(fin, 1 / d2.clip(1) ** 2, 0); cv = (np.r_[corr, 0][k] * g_).sum(1) / g_.sum(1).clip(1e-9); d1 = d2[:, 0]
    out[o] = R[o] + cv * np.clip(1 - (d1 - 2) / (4 + 3 * np.abs(cv)), 0, 1) * (d1 < 60); 
    # the mesh bends only every 8 m, so a hole or a wall right beside the pavement would tilt the street itself: a level shoulder of about one mesh cell
    ring = ~cor & ~past & ~ind & ok & (e < np.where(sv[q], 7, 11)); e_ = e.clip(0, 12); v = np.clip(out, Y - .25 - .08 * e_, Y + .5 + .3 * e_); log("shoulder nodes", (ring & (np.abs(v - out) > .05)).sum()); out = np.where(ring, v, out)
    # railways stay in their cuttings: no node beside a track may end up above its bed, except where it already was
    T_ = tracks(); dt, k = cKDTree(T_[:, :2]).query(N, k=24, distance_upper_bound=7.2); cap = np.where(np.isfinite(dt), np.r_[T_[:, 2], 1e9][np.minimum(k, len(T_))], 1e9).min(1) + .06; k = (out > cap) & (out > R); log("nodes held down beside tracks", k.sum()); out[k] = np.maximum(np.minimum(R, out), cap)[k]
    out = out.reshape(NZ, NX); np.savez(RAW / "smooth_roads_nodes.npz", cor=cor.reshape(NZ, NX), old=H, new=out); ch = np.abs(out - H); log("nodes changed > 5 cm", (ch > .05).sum(), "> 30 cm", (ch > .3).sum(), "> 1 m", (ch > 1).sum())
    if dry == "x": return
    dst = Path(dry) if dry else SRC; dst.mkdir(exist_ok=True, parents=True)
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            f = f"{tx}_{tz}.bin"; write(dst / f, out[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257])
            if not dry: (LAST / f).write_bytes((SRC / f).read_bytes())
    for f, js in give.items():                         # the packs must not draw those ends any more
        g = DATA / "structures" / f; r = bytearray(gzip.decompress(g.read_bytes())); m = struct.unpack("<I", r[:4])[0]; o = json.loads(r[4:4 + m])["arrays"]["se"][1] + 4 + m
        for j in js: r[o + j] |= 128
        if not dry: write_gz(g, bytes(r))
    log("deck ends drawn on over sinking ground:", lap(out, P, y, fix, outw, None if dry else DATA / "structures"))
    log("written to", dst, "deck ends handed to the ground", give)


if __name__ == "__main__": main(sys.argv[2] if "--dry" in sys.argv else None)
