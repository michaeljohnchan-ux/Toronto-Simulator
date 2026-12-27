"""Heights of the road graph on bridges = heights of the decks that are drawn.  python3 fit_road_graph.py [--dry]
The graph (public/data/traffic, build_traffic.py) carries the measured heights; smooth_roads.py and smooth_tracks.py have moved the decks since. Cars only take a deck within 1.2 m of the graph's height, so a hump of the lidar let them fall through.
Run it last, after smooth_roads.py, clear_tracks.py, smooth_tracks.py; running it again changes nothing. Prints bridges on which graph and deck still differ by more than 0.5 m."""
import sys, numpy as np
from scipy.spatial import cKDTree
from common import *
from smooth_roads import pack, patch
ST, OUT, TI = DATA / "structures", DATA / "traffic", 1024
YS = .02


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


D = decks(); KD = cKDTree(D[:, :2])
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
