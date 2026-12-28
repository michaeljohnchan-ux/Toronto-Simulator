"""Heights of the road graph on bridges = heights of the decks that are drawn.  python3 fit_road_graph.py [--dry]
The graph (public/data/traffic, build_traffic.py) carries the measured heights; smooth_roads.py and smooth_tracks.py have moved the decks since. Cars only take a deck within 1.2 m of the graph's height, so a hump of the lidar let them fall through.
Run it last, after smooth_roads.py, clear_tracks.py, smooth_tracks.py; running it again changes nothing. Prints bridges on which graph and deck still differ by more than 0.5 m."""
import sys, numpy as np
from scipy.spatial import cKDTree
from common import *
from smooth_roads import pack, patch
ST, OUT, TI = DATA / "structures", DATA / "traffic", 1024
YS = .02


OFF = [(-908.6, -3943.3), (-1224.2, -3766.7), (-1681, -3619), (-2088.3, -3492.5),      # service ways cars must not take: the railway's own track on the embankment of the North Toronto Subdivision, which no street reaches,
       (-558.6, 56.4), (-989.7, 205)]      # and two in the yard west of Spadina that run over the main line; the one beside them goes the same way
LEVEL = [(385, 184, 60)]      # x, z, metres: a ramp that lies beside the main deck here, on the same slab: one height

STATION = [(542.2, -3333.5, 35.39), (537.7, -3332.3, 35.39), (2643.3, -1754.2, 4.34)]      # deck points beside which the ground is still pavement: want the height of that pavement

def joints(dry=False):
    """a deck begins at the height of the ground in front of it (up to 45 cm); LEVEL: two decks side by side at one height"""
    from smooth_roads import read, walls, SRC as TER; from ground_breaks import at
    G = {tuple(map(int, f.stem.split("_"))): (read(f), walls(f)) for f in TER.glob("*_*.bin")}; o = []
    for f in sorted(ST.glob("[-0-9]*_*.bin")):
        a = pack(f)
        if "rn" not in a: continue
        t = np.array(f.stem.split("_"), int) * TI; e = np.cumsum(a["rn"].astype(int)); sy, X, Z = a["sy"].copy(), a["sx"] / 50. - 128 + t[0], a["sz"] / 50. - 128 + t[1]; road = np.isin(a["rb"], [0, 1, 2]) & (a["rk"] != 9)
        for x_, z_, r_ in LEVEL:
            R = [i for i in np.flatnonzero(road) if a["rn"][i] > 1 and np.hypot(X[e[i] - a["rn"][i]:e[i]] - x_, Z[e[i] - a["rn"][i]:e[i]] - z_).min() < 12]
            if len(R) < 2: continue
            w = [np.maximum(a["sl"], a["sr"])[e[i] - a["rn"][i]:e[i]].max() for i in R]; m = R[int(np.argmax(w))]; M = np.s_[e[m] - a["rn"][m]:e[m]]; u = np.array([X[M][-1] - X[M][0], Z[M][-1] - Z[M][0]]); u = u / np.hypot(*u); s0 = np.c_[X[M], Z[M]] @ u
            for i in R:
                if i == m: continue
                N = np.s_[e[i] - a["rn"][i]:e[i]]; d = np.hypot(X[N] - x_, Z[N] - z_); y = np.interp(np.c_[X[N], Z[N]] @ u, s0, sy[M] * 1.); f_ = np.clip((r_ + 30 - d) / 30, 0, 1); sy[N] = np.round(sy[N] + (y - sy[N]) * f_ * (np.abs(y - sy[N]) < 60))
        seg = [(j_, np.s_[e[j_] - a["rn"][j_]:e[j_]], np.maximum(a["sl"], a["sr"])[e[j_] - a["rn"][j_]:e[j_]].max() / 10) for j_ in np.flatnonzero(road & (a["rn"] > 1))]
        for x_, z_, y_ in STATION: k = np.flatnonzero(np.repeat(road, a["rn"]) & (np.hypot(X - x_, Z - z_) < .3)); sy[k] = round(y_ * 100)
        for i in np.flatnonzero((road | (a["rb"] == 4) & (a["rk"] == 4)) & (a["rn"] > 1)):      # streets and footways
            b, c = int(e[i] - a["rn"][i]), int(e[i]); vis = np.r_[False, a["se"][b:c - 1] >> 7 == 0, False]; on = np.flatnonzero(vis[1:] != vis[:-1])
            for k, n in [(b + v, 1) for v in on[::2]] + [(b + v, -1) for v in on[1::2]]:
                u = np.array([X[k + n] - X[k], Z[k + n] - Z[k]]); L = np.hypot(*u)
                if L < 3: continue
                p = np.array([X[k], Z[k]]) - u / L * .4; q = tuple(np.floor(p / TI).astype(int))
                if q not in G: continue
                y = at(*G[q], (p[None] - np.array(q) * TI) / 4)[0][0] + (.03 if road[i] else .17); d = y - sy[k] / 100
                if not .08 < abs(d) < .5: continue
                if not road[i] and d > 0: continue
                if road[i] and any(np.hypot((X[M] - X[k]), (Z[M] - Z[k])).min() < w_ + 4 and np.abs(sy[M] - sy[k])[np.hypot(X[M] - X[k], Z[M] - Z[k]).argmin()] < 80 for j_, M, w_ in seg if j_ != i): continue      # goes on in the next deck
                o.append((p.round().tolist(), round(float(d), 2))); h = k; y0 = sy.copy(); q_ = c - 1 if n > 0 else b; R_ = max(1., min(24., np.hypot(X[q_] - X[k], Z[q_] - Z[k])))
                while b <= h < c and (r := np.hypot(X[h] - X[k], Z[h] - Z[k])) < R_: sy[h] = round(y0[h] + d * 100 * (1 - r / R_)); h += n      # running out over 24 m, without a kink
        if (sy != a["sy"]).any() and not dry: patch(f, {"sy": sy})
    print("deck ends set onto the ground in front of them:", o)


def closed(dry=False):
    """OFF: these ways get no lanes, and the router goes round them"""
    G = pack(OUT / "graph.bin"); ln = G["len"].copy(); m = json.loads((b := gzip.decompress((OUT / "graph.bin").read_bytes()))[4:4 + struct.unpack("<I", b[:4])[0]])["meta"]["tiles"]; o = []
    for tx, tz, e0, _ in m:
        f = OUT / f"{tx}_{tz}.bin"; t = np.array([tx, tz]) * TI; q = [p for p in OFF if (np.abs(np.array(p) - t - TI / 2) < TI / 2 + 400).all()]
        if not q or not f.exists(): continue
        a = pack(f); el = a["el"].copy(); e = np.cumsum(a["ep"].astype(int)); P = np.c_[np.cumsum(a["px"].astype(int)), np.cumsum(a["pz"].astype(int))] * .05 + t
        for i in np.flatnonzero(a["ec"] == 8):
            p = P[e[i] - a["ep"][i]:e[i]]; d = np.diff(p, axis=0); l2 = np.maximum((d ** 2).sum(1), 1e-9)
            for c in q:
                u = np.clip(((c - p[:-1]) * d).sum(1) / l2, 0, 1)
                if np.hypot(*(p[:-1] + d * u[:, None] - c).T).min() < 3: el[i] = 0; ln[e0 + i] = 65535; o.append(e0 + int(i))
        if (el != a["el"]).any() and not dry: patch(f, {"el": el})
    if (ln != G["len"]).any() and not dry: patch(OUT / "graph.bin", {"len": ln})
    print("ways closed to cars:", o)


def decks():
    """points every .5 m along the drawn road decks: x, z, y, direction, half width"""
    o = []
    for f in sorted(ST.glob("*_*.bin")):
        a = pack(f); ox, oz = np.array(f.stem.split("_"), int) * TI; b = 0
        for i, n in enumerate(a.get("rn", ())):
            s = slice(b, b + int(n)); b += int(n)
            if a["rb"][i] > 2 or a["rk"][i] == 9 or n < 2: continue
            x, z, y, w, e = a["sx"][s] / 50 - 128 + ox, a["sz"][s] / 50 - 128 + oz, a["sy"][s] / 100, np.maximum(a["sl"][s], a["sr"][s]) / 10, a["se"][s]
            for j in range(int(n) - 1):
                if e[j] >> 7 or not ((e[j] | e[j + 1]) & 16): continue
                L = np.hypot(x[j + 1] - x[j], z[j + 1] - z[j]); t = np.linspace(0, 1, max(2, int(L / .5) + 1)); m = lambda v: v[j] + (v[j + 1] - v[j]) * t
                if L > .05: o.append(np.c_[m(x), m(z), m(y), np.full((len(t), 2), ((x[j + 1] - x[j]) / L, (z[j + 1] - z[j]) / L)), m(w)])
    return np.concatenate(o)


joints("--dry" in sys.argv); closed("--dry" in sys.argv); D = decks(); KD = cKDTree(D[:, :2])
def deck_at(p, u, y, reach=2.6):
    """height of the deck this road runs on, or nan"""
    k = np.array(KD.query_ball_point(p, 9), int)
    if not len(k): return np.nan
    v = p - D[k, :2]; lat, al = np.abs(v[:, 0] * D[k, 4] - v[:, 1] * D[k, 3]), np.abs(v[:, 0] * D[k, 3] + v[:, 1] * D[k, 4]); ok = (al < .6) & (lat < D[k, 5] + .5) & (np.abs(D[k, 3:5] @ u) > .8) & (np.abs(D[k, 2] - y) < reach)
    if not ok.any(): return np.nan
    k, lat = k[ok], lat[ok]; return D[k[np.argmin(lat + 2 * np.abs(D[k, 2] - y))], 2]


def main(dry=False):
    T, moved, gaps = {}, {}, {}
    for f in sorted(OUT.glob("[-0-9]*_*.bin")):
        a = pack(f); ox, oz = np.array(f.stem.split("_"), int) * TI; T[f] = (a, np.cumsum(a["px"].astype(int)) * .05 + ox, np.cumsum(a["pz"].astype(int)) * .05 + oz, np.cumsum(a["py"].astype(int)) * YS)
    for f, (a, X, Z, Y) in T.items():
        b = 0
        for i, n in enumerate(a["ep"].astype(int)):
            s = slice(b, b + n); b += n
            if not a["ef"][i] & 1: continue
            p = np.c_[X[s], Z[s]]; g = np.gradient(p, axis=0); u = g / np.maximum(np.hypot(*g.T), .01)[:, None]
            for k in range(n):
                d = deck_at(p[k], u[k], Y[s][k])
                if d == d and abs(d - Y[s][k]) > .03: moved[round(p[k][0], 1), round(p[k][1], 1), round(Y[s][k], 1)] = d
    N = np.array([(x, z, y, v) for (x, z, y), v in moved.items()]).reshape(-1, 4); t = cKDTree(N[:, :2]) if len(N) else None; c = big = 0
    for f, (a, X, Z, Y) in T.items():                   # a street that starts where a bridge ends shares that point
        new = Y.copy()
        if t is not None:
            for i, l in enumerate(t.query_ball_point(np.c_[X, Z], .12)):
                l = [k for k in l if abs(N[k, 2] - Y[i]) < .15]
                if l: new[i] = N[l[0], 3]
        k = np.abs(new - Y); c += (k > .03).sum(); big = max(big, k.max(initial=0)); q = np.round(new / YS).astype(int); T[f] = (a, X, Z, q * YS)
        if (k > .03).any() and not dry: patch(f, {"py": np.diff(q, prepend=0).astype(a["py"].dtype)})
    F = pack(OUT / "far.bin"); y = F["y"].astype(float) / 10; new = F["y"].copy()      # the simplified lines of the distant traffic
    if t is not None:
        for i, l in enumerate(t.query_ball_point(np.c_[F["x"], F["z"]], .8)):
            l = [k for k in l if abs(N[k, 2] - y[i]) < .3]
            if l: new[i] = round(N[l[0], 3] * 10)
    if (new != F["y"]).any() and not dry: patch(OUT / "far.bin", {"y": new})
    print(f"graph points moved {c}, most {big:.2f} m")
    names = lambda f: json.loads((b := gzip.decompress(f.read_bytes()))[4:4 + struct.unpack('<I', b[:4])[0]])["meta"]["names"]
    for f, (a, X, Z, Y) in T.items():
        b = 0; nm = names(f)
        for i, n in enumerate(a["ep"].astype(int)):
            s = slice(b, b + n); b += n
            if not a["ef"][i] & 1: continue
            p = np.c_[X[s], Z[s], Y[s]]; worst = (0,)
            for j in range(n - 1):
                L = np.hypot(*(p[j + 1] - p[j])[:2])
                if L < .1: continue
                for v in np.arange(0, L, 2) / L:
                    q = p[j] + (p[j + 1] - p[j]) * v; d = deck_at(q[:2], (p[j + 1] - p[j])[:2] / L, q[2], 6)
                    if d == d and abs(d - q[2]) > worst[0]: worst = (abs(d - q[2]), q.round(1).tolist(), round(float(d), 2))
            if worst[0] > .5: gaps[nm[a["en"][i]] or "?", *worst[1][:2]] = worst
    print("bridges with graph and deck more than 0.5 m apart:", len(gaps)); [print("  %.2f" % w[0], k[0], w[1], "deck", w[2]) for k, w in sorted(gaps.items(), key=lambda g: -g[1][0])]


if __name__ == "__main__": main("--dry" in sys.argv)
