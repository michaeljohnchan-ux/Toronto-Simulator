"""Street heights: takes the lidar noise, construction pits, tunnel mouths and building edges out of the drawn terrain (public/data/terrain/<tile>.bin) under streets, lanes and their sidewalks.
Order: build_terrain, build_structures (with fix_railbeds --apply, fix_rail_grades), smooth_roads, clear_tracks; again after any change of tracks or bridges.
 1. a network of 4 m stations along every ground-level street and lane. Stations that hang on the rest of the city only by a step (> 12.5 %) are pits or lumps: their height is unknown.
 2. a robust vertical alignment along the streets (crest and sag curves; bends shorter than about 60 m are noise) that fills the unknown stretches between the ends that are known.
 3. the 4 m terrain nodes under the pavement and sidewalks follow that alignment and keep the real cross fall; further out they return to the lidar.
The untouched tiles are kept in RAW/terrain_before_roads; a tile without our mark (build_terrain.py wrote it anew) becomes the new starting point.
python3 smooth_roads.py [--dry DIR]"""
import gzip, sys, time
import numpy as np, shapely, scipy.sparse as sp, scipy.sparse.linalg as spl
from scipy import ndimage as nd
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from common import *
from build_ground import C
from ground_breaks import breaks
SRC, BASE, LAST = DATA / "terrain", RAW / "terrain_before_roads", RAW / "terrain_after_roads"
ST = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
S = 4; NX, NZ = (TX1 - TX0 + 1) * TILE // S + 1, (TZ1 - TZ0 + 1) * TILE // S + 1; X0, Z0 = TX0 * TILE, TZ0 * TILE
PAVED = ["ROAD", "JUNCTION", "TRACK", "CROSSWALK", "BIKE", "MEDIAN", "TRACKROW"]; WALKS = ["SIDEWALK", "CURB", "APRON", "WALK", "PAVE", "LANE"]


# x, z, radius, height | (direction, metres along it, heights)
EARLIER = [(2645, -1751, 5)]      # x, z, metres: here a deck must begin so much earlier, because the bank under its first metres belongs to the road below
PINS = [(-289, -2735.5, 5, 38.55),      # a lane over the hump between two flights of steps
        (-57, -1792.5, 6, 25.15),      # a turning loop on a cross slope
        (-1020, -2227, 15, ((-.95, .3), [-12, -2, 10], [31.7, 32.1, 33.6]))]      # the alley up to the stairs east of Spadina: its last metres are steep, not noise


def read(f):
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); m = h["meta"]; _, o, c = h["arrays"]["d"]
    return np.cumsum(np.frombuffer(b, "<i2", c, 4 + n + o).reshape(m["n"], m["n"]).astype(np.int32), 1) * .02 + m["base"]
def walls(f):
    """the walls of a tile (ground_breaks.py): w cells, i nodes, s metres to the wall, g height of the other level"""
    if not f.exists(): return None
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; J = json.loads(b[4:4 + n]); a = J["arrays"]; v = lambda k, t: np.frombuffer(b, t, a[k][2], 4 + n + a[k][1]); return dict(w=np.cumsum(v("w", "<u2").astype(int)), i=np.cumsum(v("bi", "<u2").astype(int)), s=v("bs", "i1") * .05, g=v("bg", "<i2") * .02 + J["meta"]["base"]) if "bi" in a else None
def write(f, a, w=None):
    """w: walls; left out, those of the file that is replaced stay"""
    w = walls(f) if w is None else w; has = w is not None and len(w["w"]); b = float(np.floor(min(a.min(), w["g"].min() if has else 1e9))); q = np.round((a - b) / .02).astype(np.int32); o = {"d": np.diff(q, axis=1, prepend=0).astype(np.int16)}
    if has: t = np.round(w["s"] / .05); t = np.where(t == 0, np.where(w["s"] < 0, -1, 1), t); o |= {"w": np.diff(w["w"], prepend=0).astype(np.uint16), "bi": np.diff(w["i"], prepend=0).astype(np.uint16), "bs": t.astype(np.int8), "bg": np.round((w["g"] - b) / .02).astype(np.int16)}
    write_gz(f, pack_arrays({"n": len(a), "base": b, "roads": 1}, o))
def ours(f):
    """the shipped tile comes from this script (also when clear_tracks.py or smooth_tracks.py went over it since); one that build_terrain.py wrote does not"""
    b = gzip.decompress(f.read_bytes()); return "roads" in json.loads(b[4:4 + struct.unpack("<I", b[:4])[0]])["meta"]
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


def deck_pack(f):
    """a structures pack with its road decks as they were before this script (RAW/decks_before_roads); a strip that is not known there is new and is remembered"""
    a = {k: v.copy() for k, v in pack(f).items()}; g = RAW / "decks_before_roads" / f.name; g.parent.mkdir(exist_ok=True)
    if not g.exists(): g.write_bytes(f.read_bytes())
    b = pack(g)
    if "rn" not in a or "rn" not in b: return a
    ea, eb = np.r_[0, np.cumsum(a["rn"].astype(int))], np.r_[0, np.cumsum(b["rn"].astype(int))]
    for i in np.flatnonzero(a["rb"] < 3):
        s = slice(ea[i], ea[i + 1])
        for j in np.flatnonzero((b["rb"] == a["rb"][i]) & (b["rn"] == a["rn"][i])):
            t = slice(eb[j], eb[j + 1]); d = np.hypot(a["sx"][s] / 50 - b["sx"][t] / 50, a["sz"][s] / 50 - b["sz"][t] / 50)
            if (d[1:-1] < .1).all() and d.max() < 13.5 and (d < .1).sum() >= len(d) - 2 and (len(d) > 2 or (d < .1).any()):
                for v in ("sx", "sz", "sy"): a[v][s] = b[v][t]
                break
    return a
def decks():
    """outlines and heights of the drawn road decks (structures packs; everything the ground does not draw itself) -> polygons, (x, z, y) samples along their centre lines"""
    poly, mid, give, mref, seg = [], [], {}, [], []
    for f in sorted((DATA / "structures").glob("*_*.bin")):
        a = deck_pack(f)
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
                q = s[j:j + 2]; poly.append(shapely.Polygon([(X[q[0]] - nx[j] * l[j], Z[q[0]] - nz[j] * l[j]), (X[q[1]] - nx[j + 1] * l[j + 1], Z[q[1]] - nz[j + 1] * l[j + 1]), (X[q[1]] + nx[j + 1] * r[j + 1], Z[q[1]] + nz[j + 1] * r[j + 1]), (X[q[0]] + nx[j] * r[j], Z[q[0]] + nz[j] * r[j])])); mid += [(X[q[0]] * (1 - t) + X[q[1]] * t, Z[q[0]] * (1 - t) + Z[q[1]] * t, Yd[q[0]] * (1 - t) + Yd[q[1]] * t) for t in np.arange(0, 1.01, .125)]; mref += [(len(seg), t) for t in np.arange(0, 1.01, .125)]; seg.append((f.name, int(q[0]), int(q[1]), X[q[0]], Z[q[0]], Yd[q[0]], X[q[1]], Z[q[1]], Yd[q[1]]))
    return shapely.STRtree(shapely.make_valid(np.array(poly, object))), np.array(mid), give, mref, seg


def stations(H):
    """4 m stations of ground-level streets and lanes: P, way, half width, edges (i, j, metres), straight-on triples (a, b, c), deck ends (index, height)"""
    P, W, HW, E, T, node, legs, fix, NAME, WANT, out_ = [], [], [], [], [], {}, {}, {}, [], [], {}
    DT, mid, give, mref, seg = decks(); mt = cKDTree(mid[:, :2]); n = 0; R = [r for r in roads((X0 - 60, Z0 - 60, X0 + (NX - 1) * S + 60, Z0 + (NZ - 1) * S + 60), "road") if r["cls"] in ST or (r["cls"] == "service" and r["sub"] != "parking_aisle")]
    for w, r in enumerate(R):
        c = r["xz"]; up = r["bridge"] | r["tunnel"] | ((r["level"] > 0) if r["cls"] == "service" else (r["level"] != 0));      # a lane "one level down" without a tunnel lies open
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        con = [(min(max(p, 0), 1) * L[-1], k) for k, p in r["conn"]]; s = np.linspace(0, L[-1], max(2, int(round(L[-1] / S)) + 1))
        for q, _ in con: s[np.abs(s - q).argmin()] = q
        s = np.unique(s); p = np.c_[np.interp(s, L, c[:, 0]), np.interp(s, L, c[:, 1])]; u = np.interp(s, L, up.astype(float)) > 0; o = (p[:, 0] < X0) | (p[:, 0] > X0 + (NX - 1) * S) | (p[:, 1] < Z0) | (p[:, 1] > Z0 + (NZ - 1) * S); yy = np.interp(s, L, r["y"]); tun = np.interp(s, L, r["tunnel"].astype(float)) > 0; pas = tun & (yy > bil(H, p) - .8) & (r["cls"] == "service") & (L[-1] < 160) & ((yy - bil(H, p))[tun].max(initial=0) > .35); u &= ~pas; pas.any() and print("covered lane that lies over the drawn ground:", r["name"], p[pas][0].round().tolist(), int(L[-1])); ids = np.full(len(s), -1); want = np.where(pas, yy, np.nan)      # a covered lane whose own height is not below the ground: the lidar saw a pit there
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
    return P, np.array(W), np.array(HW), np.array([e[:2] for e in E]), np.array([e[2] for e in E]), np.array(T), fix, NAME, np.array(WANT), DT, mid, mt, give, out_, mref, seg


def deck_net(seg, P, E, fix, outw):
    """the drawn road decks as part of the street network: nodes (x, z, y), steep ones (a deck that dives or jumps follows the lidar, not the road), edges, straight-on triples, street end -> deck node"""
    key, Q, at = {}, [], {}
    for f, a, b, *v in seg:
        for j, (x, z, y) in ((a, v[:3]), (b, v[3:])):
            if (f, j) not in key: key[f, j] = len(Q); Q.append((x, z, y))
    Q = np.array(Q); par = np.arange(len(Q))
    def root(i):
        while par[i] != i: i = par[i]
        return i
    for i, j in cKDTree(Q[:, :2]).query_pairs(.6):
        if abs(Q[i, 2] - Q[j, 2]) < .6: par[max(root(i), root(j))] = min(root(i), root(j))
    ro = np.array([root(i) for i in range(len(Q))]); un, idx = np.unique(ro, return_inverse=True); N = np.array([Q[idx == k].mean(0) for k in range(len(un))]) if len(un) < 6000 else np.stack([np.bincount(idx, Q[:, k]) / np.bincount(idx) for k in range(3)], 1); key = {k: int(idx[v]) for k, v in key.items()}
    e = np.array(sorted({tuple(sorted((key[f, a], key[f, b]))) for f, a, b, *_ in seg if key[f, a] != key[f, b]})); d = np.hypot(*(N[e[:, 0], :2] - N[e[:, 1], :2]).T).clip(.5); gr = np.abs(N[e[:, 0], 2] - N[e[:, 1], 2]) / d; adj = {}
    for a, b in e: adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    T = []
    for o, l in adj.items():
        for i in range(len(l)):
            for j in range(i):
                u, v = N[l[i], :2] - N[o, :2], N[l[j], :2] - N[o, :2]
                if u @ v < -.9 * np.hypot(*u) * np.hypot(*v): T.append((l[i], o, l[j]))
    steep = np.zeros(len(N), bool); steep[e[(gr > .09) & (d > 1)].ravel()] = True; t = cKDTree(N[:, :2]); link = {}; leg = {}
    for a, b in E: leg.setdefault(a, []).append(b); leg.setdefault(b, []).append(a)
    for i, o in outw.items():
        c = [(float(np.hypot(*(N[k, :2] - P[i]))), k) for k in t.query_ball_point(P[i], 9) if len(adj.get(k, ())) == 1 and abs(N[k, 2] - fix[i]) < 1.2 and (N[k, :2] - P[i]) @ o > -1.5 and np.abs((N[k, :2] - P[i]) @ [-o[1], o[0]]) < 3 and (N[adj[k][0], :2] - N[k, :2]) @ o > .7 * np.hypot(*(N[adj[k][0], :2] - N[k, :2]))]
        if c: k = min(c)[1]; link[i] = (k, [q for q in leg.get(i, []) if (P[q] - P[i]) @ o < -.7 * np.hypot(*(P[q] - P[i]))], adj[k][0])
    far = {}                                           # height and distance of the first deck node that can be believed
    for i, (k, _, nx) in link.items():
        L, a, b = 0., k, nx
        while steep[a] and L < 90:
            L += np.hypot(*(N[b, :2] - N[a, :2])); nn = [q for q in adj[b] if q != a and (N[q, :2] - N[b, :2]) @ (N[b, :2] - N[a, :2]) > 0]; a = b
            if not nn: break
            b = nn[0]
        far[i] = (N[a, 2], L)
    return N, steep, e, d, np.array(T), link, far, key


def align(P, E, D, T, raw, w0, anchor, L=11.0, it=12):
    """robust smoothing spline over the network. w0 = 0 where the raw height is not to be believed"""
    n = len(P); da, db = np.hypot(*(P[T[:, 0]] - P[T[:, 1]]).T).clip(1), np.hypot(*(P[T[:, 2]] - P[T[:, 1]]).T).clip(1); r = np.arange(len(T)); m = 2 / (da + db)
    B = sp.csr_matrix((np.r_[m / da, -m / da - m / db, m / db], (np.r_[r, r, r], np.r_[T[:, 0], T[:, 1], T[:, 2]])), (len(T), n)); K = (B.T @ sp.diags(np.asarray(L, float) ** 4 * (da + db) / 2 / S) @ B).tocsc()
    G = sp.csr_matrix((np.r_[1 / D, -1 / D], (np.r_[np.arange(len(D))] * 1 if 0 else np.r_[np.arange(len(D)), np.arange(len(D))], np.r_[E[:, 0], E[:, 1]])), (len(D), n)); K = K + 2e-3 * (G.T @ G).tocsc(); y = raw.copy(); w = w0.copy()
    for _ in range(it):
        A = K + sp.diags(w + anchor[0] + 1e-9); y = spl.spsolve(A.tocsc(), w * raw + anchor[0] * anchor[1] + 1e-9 * raw); w = w0 / np.sqrt(1 + ((y - raw) / .07) ** 2) ** 1.5
    return y


def patch(f, new):
    """write some arrays of a structures pack anew, same types and lengths"""
    b = bytearray(gzip.decompress(f.read_bytes())); n = struct.unpack("<I", b[:4])[0]; A = json.loads(b[4:4 + n])["arrays"]
    for k, v in new.items(): o = 4 + n + A[k][1]; v = v.tobytes(); b[o:o + len(v)] = v
    write_gz(f, bytes(b))
def set_decks(yd, key, ends):
    """new deck heights into the packs; piers, lids, lamps and gantries on a deck go with it"""
    by, moved = {}, 0
    for (f, j), k in key.items(): by.setdefault(f, []).append((j, k))
    for f, l in by.items():
        g = DATA / "structures" / f; a = pack(g); base = deck_pack(g); j, k = np.array(l).T; o = np.array(f[:-4].split("_"), int) * TILE; sy = a["sy"].copy(); sy[j] = np.round(yd[k] * 100); new = {"sy": sy, "sx": base["sx"], "sz": base["sz"]}; road = np.repeat(np.isin(a["rb"], [0, 1, 2]), a["rn"].astype(int)); new |= {v: np.where(road, a[v].clip(-17, 17), a[v]).astype(a[v].dtype) for v in ("dl", "dr")}; R = np.repeat(np.arange(len(a["rn"])), a["rn"].astype(int)); q = np.flatnonzero((R[:-1] == R[1:]) & (np.isin(np.arange(len(R) - 1), j))); t = np.linspace(0, 1, 9)[:, None]; X, Z = base["sx"] / 50, base["sz"] / 50; mix = lambda v: (v[q] * (1 - t) + v[q + 1] * t).ravel(); C_ = cKDTree(np.c_[mix(X), mix(Z)]); y0, dy, wd = mix(a["sy"] / 100), mix((sy - a["sy"].astype(float)) / 100), mix(np.maximum(a["sl"], a["sr"]) / 10.)
        for ax, az, ay, tol in (("bx", "bz", "by", .6), ("lx", "lz", "ly", 1.), ("qx", "qz", "qy", 1.3), ("gx", "gz", "gy", 1.3)):
            if ay not in a: continue
            m, i = C_.query(np.c_[a[ax] / 50, a[az] / 50] if a[ax].dtype == np.uint16 else np.c_[a[ax], a[az]] / 50.); ok = (m < wd[i] + 2) & (np.abs(a[ay] / 100 - y0[i]) < tol); new[ay] = (a[ay] + np.where(ok, np.round(dy[i] * 100), 0)).astype(a[ay].dtype); moved += int((new[ay] != a[ay]).sum())
        for v in ("sl", "sr"):                         # a deck does not start narrower than its street
            w = a[v].copy()
            for j_, k_ in l:
                for e_, (hw, m_) in ends.items():
                    if k_ in (e_, m_): w[j_] = max(w[j_], round(10 * min(hw, 7.5)) if hw > 5 else a[v][j_])
            new[v] = w
        for x_, z_, L_ in EARLIER:
            for i_ in np.flatnonzero(np.hypot(X - 128 + o[0] - x_, Z - 128 + o[1] - z_) < 1.6):
                if i_ and R[i_] == R[i_ - 1] and road[i_]:
                    t_ = L_ / max(L_, np.hypot(X[i_] - X[i_ - 1], Z[i_] - Z[i_ - 1]))
                    for v in ("sx", "sz", "sy"): new[v] = new[v].copy(); new[v][i_] = round(float(new[v][i_] * (1 - t_) + new[v][i_ - 1] * t_)) - (8 if v == "sy" else 0)
        patch(g, new)
    return moved


def tidy_packs(out, W, A, Ay, Ah, sv, dry):
    """stairs that end in a street end at its height; the flat bed of a track on the ground is no wider than the space beside a service lane"""
    g = [cKDTree(A), cKDTree(A[sv])]; As, Hs = A[sv], Ah[sv]; ns = nb = 0
    for f in sorted((DATA / "structures").glob("[-0-9]*_*.bin")):
        a = pack(f); o = np.array(f.stem.split("_"), int) * TILE; new = {}
        if "tn" in a:
            e = np.cumsum(a["tn"].astype(int)); k = np.unique(np.r_[e - a["tn"], e - 1]); p = np.c_[a["tx"][k], a["tz"][k]] / 50. - 128 + o; d, j = g[0].query(p); k, p, d, j = (v[d < Ah[j] + .3] for v in (k, p, d, j)); y = bil(out, p) + .02; ty = a["ty"].copy(); c = (np.abs(y - ty[k] / 100) < 1.) & (np.abs(y - ty[k] / 100) > .05) & (np.abs(y - Ay[j]) < .5); ty[k[c]] = np.round(y[c] * 100); ns += int(c.sum())
            if c.any(): new["ty"] = ty
        if "rn" in a:
            R = np.repeat(np.arange(len(a["rn"])), a["rn"].astype(int)); X, Z = a["sx"] / 50. - 128 + o[0], a["sz"] / 50. - 128 + o[1]; sl, sr = a["sl"].copy(), a["sr"].copy(); q = np.flatnonzero((R[:-1] == R[1:]) & (a["rb"][R[:-1]] == 5) & (((a["se"][:-1] | a["se"][1:]) & 16) == 0)); L = 0
            for i in q:
                u = np.array([X[i + 1] - X[i], Z[i + 1] - Z[i]]); L = np.hypot(*u)
                if L < .1: continue
                u /= L; c = np.array([X[i] + X[i + 1], Z[i] + Z[i + 1]]) / 2; k = np.array(g[1].query_ball_point(c, L / 2 + 9), int)
                if not len(k): continue
                v = As[k] - [X[i], Z[i]]; al = v @ u; la = v @ [-u[1], u[0]]; m = (al > -1) & (al < L + 1)
                for w, sg in ((sl, -1), (sr, 1)):
                    n = m & (la * sg > 0)
                    if not n.any(): continue
                    room = max(1.7, float((la[n] * sg - Hs[k][n]).min()))
                    for z in (i, i + 1):
                        if w[z] / 10 > room: w[z] = int(room * 10); nb += 1
            if (sl != a["sl"]).any() or (sr != a["sr"]).any(): new |= {"sl": sl, "sr": sr}
        if new and not dry: patch(f, new)
    return ns, nb
def lap(out, P, y, fix, outw, dst):
    """the ground mesh bends every 8 m, so in front of an abutment with a drop behind it the street would sink: there the deck is drawn some metres further back, over the street"""
    M = out[::2, ::2]; ex, ez, c_ = np.abs(out[::2, 1::2] - (M[:, :-1] + M[:, 1:]) / 2), np.abs(out[1::2, ::2] - (M[:-1] + M[1:]) / 2), np.abs(out[1::2, 1::2] - (M[:-1, :-1] + M[1:, 1:]) / 2); FI = np.maximum.reduce([c_, ex[:-1], ex[1:], ez[:, :-1], ez[:, 1:]]) > .18      # cells the ground module cuts into four
    def h8(q): i, j = ((q - [X0, Z0]) / 8).astype(int).T; return np.where(FI[j.clip(0, len(FI) - 1), i.clip(0, FI.shape[1] - 1)], bil(out, q), nd.map_coordinates(M, [(q[:, 1] - Z0) / 8, (q[:, 0] - X0) / 8], order=1, mode="nearest"))
    pk = {f: pack(f) for f in sorted((DATA / "structures").glob("*_*.bin"))}; ends = []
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
            if not (BASE / f).exists() or not ours(SRC / f):
                if not dry or not (BASE / f).exists(): (BASE / f).write_bytes((SRC / f).read_bytes())
                fresh.append(f)
            H[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257] = read(BASE / f)
    log("tiles; new starting point for", len(fresh)); P, W, HW, E, D, T, fix, NAME, want, DT, mid, mt, give, outw, mref, seg = stations(H); raw = bil(H, P); n = len(P); log("stations", n, "deck ends", len(fix))
    gr = np.abs(raw[E[:, 0]] - raw[E[:, 1]]) / np.maximum(D, 2); g = gr < .125; lab = connected_components(sp.csr_matrix((np.ones(g.sum()), (E[g, 0], E[g, 1])), (n, n)), directed=False)[1]; all_ = connected_components(sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)), directed=False)[1]
    sz, tot = np.bincount(lab), np.bincount(all_); unk = (sz[lab] < 150) & (sz[lab] < .4 * tot[all_])
    log("steps", (~g).sum(), "stations cut off by steps", unk.sum())
    ms = np.zeros(n); np.maximum.at(ms, E.ravel(), np.repeat(gr, 2)); kn = np.flatnonzero(~unk); d_, j_ = cKDTree(P[kn]).query(P, distance_upper_bound=9); c_ = np.isfinite(d_) & unk & (ms < .125) & (sz[lab] >= 6); c_[c_] = np.abs(raw[c_] - raw[kn[j_[c_]]]) < .3; c_ = np.isin(lab, np.unique(lab[c_])) & unk; unk &= ~c_; log("of these level with a street beside them:", c_.sum())
    for _ in range(2):                                 # the shoulder of a pit is dug away too
        s = unk[E[:, 0]] != unk[E[:, 1]]; unk[E[s].ravel()] = True
    aw, ay = np.zeros(n), np.zeros(n)
    for x_, z_, r_, y_ in PINS:                          # heights the lidar cannot give: want them
        k = np.hypot(*(P - [x_, z_]).T) < r_; want[k] = y_ if np.isscalar(y_) else np.interp((P[k] - [x_, z_]) @ np.array(y_[0]), *y_[1:])
    unk |= np.isinf(want); k = np.isfinite(want); aw[k], ay[k], unk[k] = .6, want[k], True
    bad = {i for i in fix for j in fix if W[i] == W[j] and i != j and np.hypot(*(P[i] - P[j])) < 16 and abs(fix[i] - fix[j]) > .125 * np.hypot(*(P[i] - P[j]))}; unk[list(bad)] = True; log('deck ends that contradict each other:', len(bad)); [(fix.pop(i), outw.pop(i, 0)) for i in bad]
    for i, v in fix.items():                           # streets meet their bridges
        if abs(v - raw[i]) < 5: aw[i], ay[i] = 6.0, v; unk[i] |= abs(v - raw[i]) > .15
    DN, dsteep, De, Dd, DTr, link, far, dkey = deck_net(seg, P, E, fix, outw); log('deck nodes', len(DN), 'steep', dsteep.sum(), 'joined to streets', len(link), 'of', len(outw)); reach = ay.copy()
    for i, (yk, L_) in far.items(): reach[i] = max(ay[i], raw[i] + .07 * max(0, (yk - raw[i]) / .062 - L_)); unk[i] |= dsteep[link[i][0]]
    lo = np.flatnonzero(aw > 0); t_ = cKDTree(P[lo]); d_, j_ = t_.query(P, distance_upper_bound=80); c_ = np.isfinite(d_) & (aw == 0); c_[c_] = (reach[lo[j_[c_]]] - raw[lo[j_[c_]]] > .15) & (np.abs(ay[lo[j_[c_]]] - raw[c_]) < 6) & (d_[c_] < np.clip((reach[lo[j_[c_]]] - raw[lo[j_[c_]]]) / .07, 26, 80)); appr = c_ & (W == W[np.where(np.isfinite(d_), lo[np.minimum(j_, len(lo) - 1)], 0)]); unk |= appr      # the approach is re-graded over some 25 m
    m = unk[E].all(1); lb = connected_components(sp.csr_matrix((np.ones(m.sum()), (E[m, 0], E[m, 1])), (n, n)), directed=False)[1]; m = unk[E[:, 0]] != unk[E[:, 1]]; q = np.where(unk[E[m, 0]], E[m, 0], E[m, 1]); touch_ = np.bincount(lb[np.unique(q)], minlength=n) + np.bincount(lb[(aw > 0) & unk], minlength=n)
    free = unk & (touch_[lb] < 2) & (aw == 0) & np.isnan(want); unk &= ~free; log("stretches held at one end only keep the measured height:", free.sum(), "stations")      # a line drawn on from one end leads anywhere
    m = free[E[:, 0]] != free[E[:, 1]]; q = np.where(free[E[m, 0]], E[m, 0], E[m, 1]); rv = raw.copy()
    if len(q): cy = np.full(n, np.nan); cy[lb[q]] = raw[E[m].sum(1) - q]; cx = np.zeros((n, 2)); cx[lb[q]] = P[q]; f = free & np.isfinite(cy[lb]); lim_ = .05 * np.hypot(*(P - cx[lb]).T) + .3; dv = raw - cy[lb]; f &= dv < -lim_; f[f] = dv[f] > -9; rv[f] = (cy[lb] - lim_ * .3)[f]; log("  of these in a pit, drawn on level:", f.sum())
    nd_ = len(DN); PA = np.r_[P, DN[:, :2]]; EA = np.r_[E, De + n, [(i, k + n) for i, (k, _, _) in link.items()]].astype(int); DA = np.r_[D, Dd, [max(1., np.hypot(*(DN[k, :2] - P[i]))) for i, (k, _, _) in link.items()]]
    TA = np.r_[T, DTr + n, [(q, i, k + n) for i, (k, l, _) in link.items() for q in l[:1]], [(i, k + n, m_ + n) for i, (k, _, m_) in link.items()]].astype(int); aw_ = aw.copy(); aw_[list(link)] = 0
    hold = np.zeros(nd_, bool)
    def solve(): v = align(PA, EA, DA, TA, np.r_[rv, DN[:, 2]], np.r_[np.where(unk, 0., 1.), np.where(dsteep, 0., 1.)], (np.r_[aw_, hold * 50.], np.r_[ay, DN[:, 2]]), np.r_[np.full(len(T), 11.), np.full(len(TA) - len(T), 13.)]); return v[:n], v[n:]
    y, yd = solve(); k = unk[E].all(1) & (np.abs(y[E[:, 0]] - y[E[:, 1]]) / np.maximum(D, 2) > .097)
    hill = np.zeros(n, bool)
    if k.any(): d_, _ = cKDTree(P[E[k].ravel()]).query(P, distance_upper_bound=45); svc = np.array([v[1] == "service" for v in NAME])[W]; hill = unk & np.isfinite(d_) & ~svc & ~appr & (aw == 0) & np.isnan(want) & (np.abs(y - raw) < 3)
    unk &= ~hill; log("steep streets left as they are:", hill.sum(), "stations,", "at", P[hill][:1].round().tolist()); y, yd = solve()
    while (d := np.abs(yd - DN[:, 2])).max() > 2.6 and dsteep.any():      # the ramps of a car park are steep, that is how they are built: such a run keeps its heights
        far_ = (cKDTree(DN[[d.argmax()], :2]).query(DN[:, :2])[0] < 45) & (np.abs(DN[:, 2] - DN[d.argmax(), 2]) < 9)
        if hold[d.argmax()]: break
        hold |= far_; y, yd = solve()
    yd = np.maximum(yd, DN[:, 2] - np.where(np.hypot(*(DN[:, :2] - [2363, -2459]).T) < 60, .4, .9))      # cars look for a deck within 1.2 m of the height the road graph has
    for i, (k, _, _) in link.items(): y[i] = max(y[i], min(yd[k], y[i] + 1.5)) if yd[k] - y[i] > .1 else y[i]
    d = np.abs(yd - DN[:, 2]); log('largest deck moves', [(DN[i].round(1).tolist(), round(float(yd[i] - DN[i, 2]), 2)) for i in np.argsort(-d)[:60:3]]); log('deck nodes moved > 10 cm', (d > .1).sum(), '> 30 cm', (d > .3).sum(), 'most %.2f at' % d.max(), DN[d.argmax()].round().tolist()); fix.update({i: float(y[i]) for i in link}); mr = np.array(mref); ia, ib = np.array([(dkey[q[0], q[1]], dkey[q[0], q[2]]) for q in seg])[mr[:, 0].astype(int)].T; mid[:, 2] = yd[ia] * (1 - mr[:, 1]) + yd[ib] * mr[:, 1]; unk |= free & (np.abs(rv - raw) > .3)
    np.savez(RAW / "smooth_roads.npz", fk=np.array(list(fix)), fv=np.array(list(fix.values())), P=P, W=W, HW=HW, E=E, D=D, T=T, raw=raw, y=y, unk=unk, name=np.array([str(a) + "|" + b for a, b in NAME])); d = np.abs(y - raw); log("moved > 5 cm %.1f%%  > 20 cm %.1f%%  > 1 m %.2f%%" % tuple(100 * (d > t).mean() for t in (.05, .2, 1)))
    # --- the terrain nodes
    k = np.repeat(np.arange(len(E)), S); f = np.tile(np.arange(S) / S, len(E)); a, b = E[k, 0], E[k, 1]; A = P[a] + (P[b] - P[a]) * f[:, None]; Ay, Ar, Ah = y[a] + (y[b] - y[a]) * f, raw[a] + (raw[b] - raw[a]) * f, HW[a]; Au = unk[a] | unk[b]
    sv = np.array([v[1] == "service" for v in NAME])[W[a]]; real = cKDTree(A); TR = cKDTree(tracks()[:, :2])
    FN, FY = [], []
    for i, o_ in outw.items():                         # every node of the first 6.5 m under a deck, over its whole width: the pavement in front of the joint hangs on them
        dv_, j = mt.query(P[i] + o_ * 2)
        if abs(fix[i] - raw[i]) > 5 or dv_ > 6 or abs(mid[j, 2] - fix[i]) > 1.2: continue      # the mouth of a tunnel is no deck
        g0 = np.round((P[i] - [X0, Z0]) / S).astype(int); r_ = int(HW[i] // S + 3); a_, b_ = np.mgrid[-r_:r_ + 1, -r_:r_ + 1]; q = (g0 + np.c_[a_.ravel(), b_.ravel()]); q = q[(q >= 0).all(1) & (q[:, 0] < NX) & (q[:, 1] < NZ)]; V = q * S + [X0, Z0]; al = (V - P[i]) @ o_; lat = np.abs((V - P[i]) @ [-o_[1], o_[0]]); k = (al > -1) & (al < 6.5) & (lat < HW[i] + 4.5)
        if not k.any(): continue
        q, V = q[k], V[k]; dv_, j = mt.query(V); yv = np.where(np.abs(mid[j, 2] - fix[i]) < 1.2, mid[j, 2], fix[i]) - .13
        for q_, v, y_ in zip(q, V, yv):
            l_ = real.query_ball_point(v, 16)
            if any(Ay[k_] < y_ - 1 and np.hypot(*(A[k_] - v)) < Ah[k_] + 2.2 for k_ in l_) or TR.query(v)[0] < 5.7: continue      # a street or a railway passes below
            FN.append(q_[1] * NX + q_[0]); FY.append(y_)
    log("nodes under deck ends", len(FN)); FN, FY = np.array(FN, int), np.array(FY)
    cl = np.zeros((NZ - 1, NX - 1), np.uint8)
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            q = RAW / "ground" / f"c{tx}_{tz}.npz"
            if q.exists(): cl[(tz - TZ0) * 256:(tz - TZ0) * 256 + 256, (tx - TX0) * 256:(tx - TX0) * 256 + 256] = np.load(q)["c"]
    touch = lambda names: nd.binary_dilation(np.pad(np.isin(cl, [C[q] + 1 for q in names]), ((0, 1), (0, 1))), [[1, 1, 0], [1, 1, 0], [0, 0, 0]])      # nodes with such a cell at one of their corners
    pave, walk = touch(PAVED), touch(PAVED + WALKS); side = touch(["SIDEWALK", "CURB", "APRON"]); jj, ii = np.mgrid[0:NZ, 0:NX]; N = np.c_[ii.ravel() * S + X0, jj.ravel() * S + Z0]; two = [(lambda m_: (lambda d_, i_: (d_, m_[np.minimum(i_, len(m_) - 1)]))(*cKDTree(A[m_]).query(N, distance_upper_bound=70)))(np.flatnonzero(m)) for m in (~sv, sv)]
    far_ = two[0][0] < 14; w_ = np.flatnonzero(~sv); d3, i3 = cKDTree(A[w_]).query(N[far_], k=36, distance_upper_bound=16); e3 = d3 - np.r_[Ah[w_], 0][i3]; dy = np.abs(H.ravel()[far_][:, None] - np.r_[Ay[w_], 1e9][i3]); b3 = (e3 + .15 * d3 + 3 * ((dy > 1.2) & (e3 > .8) & ((dy < .6) & (e3 < 6.4)).any(1)[:, None])).argmin(1); k3 = np.arange(len(b3)); two[0][0][far_] = d3[k3, b3]; two[0][1][far_] = w_[i3[k3, b3]]      # between two streets a node belongs to the one whose pavement is nearer
    st_ = np.where(np.isfinite(two[0][0]), two[0][0] - Ah[two[0][1]], 1e9); ry = [np.abs(H.ravel() - np.where(np.isfinite(t_[0]), Ay[t_[1]], 1e9)) for t_ in two]; lane = (two[1][0] < two[0][0]) & (st_ > np.where((two[1][0] - Ah[np.minimum(two[1][1], len(Ah) - 1)] > .8) & (ry[0] < .6) & (ry[1] > 1.2) & side.ravel(), 6.4, 4.5)); lane |= (two[1][0] - Ah[np.minimum(two[1][1], len(Ah) - 1)] < .8) & (st_ > .8) & np.isfinite(two[0][0]) & (np.abs(Ay[np.minimum(two[1][1], len(Ay) - 1)] - Ay[np.minimum(two[0][1], len(Ay) - 1)]) > 1.2); dq, q = (np.where(lane, two[1][i], two[0][i]) for i in (0, 1)); ok = np.isfinite(dq); q = np.where(ok, q, 0);      # beside a street a lane gives way: it meets the street at the street's height
    R = H.ravel(); Y = np.where(ok, Ay[q], R); e = np.where(ok, dq - Ah[q], 1e9); U = ok & Au[q]
    G = nd.gaussian_filter(H, .8); cross = np.clip(G.ravel() - bil(G, A)[q], -(.03 * dq.clip(0, 70) + .08), .03 * dq.clip(0, 70) + .08); cross[U] = 0; tgt = Y + cross
    oth = np.where(np.isfinite(two[1][0]) & ~lane, two[1][0] - Ah[np.minimum(two[1][1], len(Ah) - 1)], 99); near = np.abs(R - Y) < 1.2; cor = ok & ((e < 3) | (U & (e < 5.6)) | (pave.ravel() & (e < 9)) | (walk.ravel() & (e < 6.5) & (near | U))) & (near | U | (e < np.where(sv[q], 2.4, 3.2)) & (np.abs(R - Y) < 7) | (e < 1.5) | (side.ravel() & (e < np.where(oth > 4, 6.4, 4.8)) & (np.abs(R - Y) < 8.5))); log("corridor nodes", cor.sum())
    pt = shapely.points(N); ind = np.zeros(len(N), bool); ind[np.unique(DT.query(pt, predicate="intersects")[0])] = True; und = ind.copy(); deep = ind & (dq > np.maximum(6.5, Ah[q] + 4.4)); dm, km = mt.query(N)
    ind &= np.abs(mid[km, 2] - Y) < 1.5; tgt = np.where(ind, np.minimum(tgt, mid[km, 2] - .12), tgt); deep &= mid[km, 2] - Y > -1.5; past = deep & (np.abs(R - Y) > .3); cor &= ~past; U &= ~past; tgt[FN] = FY; cor[FN] = True; U[FN] = True; past[FN] = False; ind[FN] = False      # the ground ends under the first metres of a deck
    idx = np.full(N.shape[0], -1); u = np.flatnonzero(cor); idx[u] = np.arange(len(u)); idx = idx.reshape(NZ, NX); rows = []
    for a, b, c, m in ((idx[:, :-2], idx[:, 1:-1], idx[:, 2:], 1), (idx[:-2], idx[1:-1], idx[2:], 1), (idx[:-2, :-2], idx[1:-1, 1:-1], idx[2:, 2:], .5), (idx[2:, :-2], idx[1:-1, 1:-1], idx[:-2, 2:], .5)):
        k = (a >= 0) & (b >= 0) & (c >= 0); t_ = tgt[u]; k &= (np.abs(t_[a] - t_[b]) < .9) & (np.abs(t_[c] - t_[b]) < .9); rows.append((a[k], b[k], c[k], np.full(k.sum(), m)))
    a, b, c, m = (np.concatenate(v) for v in zip(*rows)); r = np.arange(len(a)); B = sp.csr_matrix((np.r_[m, -2 * m, m], (np.r_[r, r, r], np.r_[a, b, c])), (len(a), len(u))); K = (B.T @ B) * (5.0 / S) ** 4; h = tgt[u].copy(); w = np.ones(len(u))
    for _ in range(3): M = (K + sp.diags(w)).tocsr(); h, info = spl.cg(M, w * tgt[u], x0=h, rtol=1e-6, maxiter=600, M=sp.diags(1 / M.diagonal())); w = 1 / np.sqrt(1 + ((h - tgt[u]) / .06) ** 2)
    out = R.copy(); out[u] = h; log("surface solved", info); corr = h - R[u]; o = np.flatnonzero(~cor & ok & (near | U) & ~past); d2, k = cKDTree(N[u]).query(N[o], k=4, distance_upper_bound=60); fin = np.isfinite(d2); g_ = np.where(fin, 1 / d2.clip(1) ** 2, 0); cv = (np.r_[corr, 0][k] * g_).sum(1) / g_.sum(1).clip(1e-9); d1 = d2[:, 0]
    out[o] = R[o] + cv * np.clip(1 - (d1 - 2) / (4 + 3 * np.abs(cv)), 0, 1) * (d1 < 60); 
    # the mesh bends only every 8 m, so a hole or a wall right beside the pavement would tilt the street itself: a level shoulder of about one mesh cell
    ring = ~cor & ~past & ~ind & ok & (e < np.where(sv[q], 7, 11)); e_ = e.clip(0, 12); v = np.clip(out, Y - .25 - .08 * e_, np.where(e < 6, Y + .3 + .12 * e_, Y + .5 + .3 * e_)); log("shoulder nodes", (ring & (np.abs(v - out) > .05)).sum()); out = np.where(ring, v, out)
    # railways stay in their cuttings: no node beside a track may end up above its bed, except where it already was
    T_ = tracks(); dt, k = cKDTree(T_[:, :2]).query(N, k=24, distance_upper_bound=7.2); dt = np.where((e < 1.5)[:, None] & (dt > 4.7), np.inf, dt); cap = np.where(np.isfinite(dt), np.r_[T_[:, 2], 1e9][np.minimum(k, len(T_))], 1e9).min(1) + .06; k = (out > cap) & (out > R); log("nodes held down beside tracks", k.sum()); out[k] = np.maximum(np.minimum(R, out), cap)[k]
    k = und & ~cor & (out > mid[km, 2] - .13) & (out < mid[km, 2] + 1.2) & (dm < 12); log('nodes under decks that stood above them', k.sum()); out[k] = mid[km, 2][k] - .13
    out = out.reshape(NZ, NX); np.savez(RAW / "smooth_roads_nodes.npz", cor=cor.reshape(NZ, NX), old=H, new=out); ch = np.abs(out - H); log("nodes changed > 5 cm", (ch > .05).sum(), "> 30 cm", (ch > .3).sum(), "> 1 m", (ch > 1).sum())
    # cells where a drop runs through or right beside a pavement: drawn as a wall
    q4 = np.stack([out[:-1, :-1], out[:-1, 1:], out[1:, :-1], out[1:, 1:]]); dr_ = q4.max(0) - q4.min(0); eg = np.where(np.isfinite(e), e, 1e9).reshape(NZ, NX); eg = np.minimum.reduce([eg[:-1, :-1], eg[:-1, 1:], eg[1:, :-1], eg[1:, 1:]]); hard = np.isin(cl, [C[q_] + 1 for q_ in PAVED + ["SIDEWALK", "CURB", "APRON", "LANE", "SERVICE", "LOT", "STALL"] if q_ in C])
    wl = (dr_ > .9) & (hard | (eg < 1.2)); wl |= nd.binary_dilation(wl, np.ones((3, 3))) & (dr_ > .8) & (eg < 4); 
    kd = np.zeros(NZ * NX, bool); kd[FN] = True; kd |= (deep | ind) & ~(e < 1.5); out, WB = breaks(out, wl, A, Ay, Ah, tracks(), kd.reshape(NZ, NX), X0, Z0, S, TX0, TX1, TZ0, TZ1, log); np.savez(RAW / "smooth_roads_nodes.npz", cor=cor.reshape(NZ, NX), old=H, new=out)
    if dry == "x": return
    dst = Path(dry) if dry else SRC; dst.mkdir(exist_ok=True, parents=True)
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            f = f"{tx}_{tz}.bin"; write(dst / f, out[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257], WB[tx, tz])
            if not dry: (LAST / f).write_bytes((SRC / f).read_bytes())
    log("ends of stairs set onto a street, beds of tracks made narrower:", tidy_packs(out, WB, A, Ay, Ah, sv, dry))
    for f, js in give.items():                         # the packs must not draw those ends any more
        g = DATA / "structures" / f; r = bytearray(gzip.decompress(g.read_bytes())); m = struct.unpack("<I", r[:4])[0]; o = json.loads(r[4:4 + m])["arrays"]["se"][1] + 4 + m
        for j in js: r[o + j] |= 128
        if not dry: write_gz(g, bytes(r))
    if not dry: log("things moved with their decks:", set_decks(yd, dkey, {k: (HW[i], m_) for i, (k, _, m_) in link.items()}))
    log("deck ends drawn on over sinking ground:", lap(out, P, y, fix, outw, None if dry else DATA / "structures"))
    log("written to", dst, "deck ends handed to the ground", give)


if __name__ == "__main__": main(sys.argv[2] if "--dry" in sys.argv else None)
