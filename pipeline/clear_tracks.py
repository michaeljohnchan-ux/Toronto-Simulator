"""Safety net after smooth_roads.py (or anything else that rewrites the terrain): the drawn terrain never lies over the ballast of a heavy-rail or open subway track.
Only lowers grid nodes around track pieces of the finished structures tiles that lie on the ground; street crossings (and 10 m beside them) are left alone, bridges are not terrain. May be repeated, about 5 s.
Order: build_terrain, fix_railbeds --apply, smooth_roads, build_structures (fix_rail_grades), clear_tracks.   python3 clear_tracks.py [--dry]      (the ground tiles do not need a rebuild: they take their heights from the terrain when they are drawn)"""
import fcntl, json, sys
import numpy as np, shapely
from scipy.spatial import cKDTree
from common import *
from fix_rail_grades import read_pack
from smooth_roads import read, write, walls
from ground_breaks import at
SRC = DATA / "terrain"; TOP = .06


def main(dry=False):
    lock = open(RAW.parent / "ground.lock", "w"); dry or fcntl.flock(lock, fcntl.LOCK_EX); H = {tuple(map(int, f.stem.split("_"))): read(f) for f in SRC.glob("*_*.bin")}; B = {tuple(map(int, f.stem.split("_"))): walls(f) for f in SRC.glob("*_*.bin")}; pts, top, xs, lift, outer = [], [], [], [], []
    for f in sorted((DATA / "structures").glob("*_*.bin")):
        m, a = read_pack(f); t = np.array([int(v) for v in f.stem.split("_")]) * TILE
        if "rn" not in a: continue
        e = np.r_[0, np.cumsum(a["rn"].astype(int))]
        for i in np.flatnonzero(np.isin(a["rb"], [5, 6])):
            q = np.arange(e[i], e[i + 1]); P = np.c_[a["sx"][q], a["sz"][q]] / 50 - 128 + t; y = a["sy"][q] / 100; g = a["sa"][q] / 32767 * np.pi; N = np.c_[-np.sin(g), np.cos(g)]; se = a["se"][q]; el, sk = se >> 4 & 1, se >> 7
            for j in range(len(q) - 1):
                s = np.linspace(0, 1, max(2, int(np.hypot(*(P[j + 1] - P[j])) / 1.5) + 1))[:, None]; c = P[j] * (1 - s) + P[j + 1] * s
                if sk[j]: xs.append(c)
                if sk[j]: continue
                n = N[j] * (1 - s) + N[j + 1] * s; h = (y[j] * (1 - s) + y[j + 1] * s)[:, 0]
                for o in (-3.2, -1.6, 0, 1.6, 3.2): pts.append(c + n * o); top.append(h + TOP); lift.append(np.full(len(h), el[j] | el[j + 1])); outer.append(np.full(len(h), abs(o) > 3))
    p, top = np.concatenate(pts), np.concatenate(top)
    near = np.ones(len(p), bool)
    if xs: d, _ = cKDTree(np.concatenate(xs)).query(p, distance_upper_bound=10); near = ~np.isfinite(d); p, top = p[near], top[near]
    from build_structures_rails import drawn; lift = np.concatenate(lift)[near] == 1; outer = np.concatenate(outer)[near]; holes = shapely.union_all([shapely.make_valid(shapely.Polygon(q)) for q in json.load(open(DATA / "structures" / "trenches.json"))]); rim = holes.buffer(3); shapely.prepare(holes); shapely.prepare(rim)
    z = np.load(RAW / "smooth_roads.npz"); rt = cKDTree(z["P"]); dr, jr = rt.query(p, k=3, distance_upper_bound=16); jr = np.minimum(jr, len(z["P"]) - 1); wall = ((dr - z["HW"][jr] < 3) & np.isfinite(dr) & (z["y"][jr] > top[:, None] + .5)).any(1); keep = ~(wall & outer); p, top, lift = p[keep], top[keep], lift[keep]      # where a street runs on a wall right beside the track only the track itself is kept clear, not its shoulder
    over = drawn(p) - top; ti = np.floor(p / TILE).astype(int)
    for k, h in H.items():                         # beside a wall: the height that is really drawn
        m = (ti == k).all(1)
        if m.any() and B[k] is not None: y, up, *_ = at(h, B[k], (p[m] - np.array(k) * TILE) / 4); q = np.flatnonzero(m)[~np.isnan(up)]; over[q] = y[~np.isnan(up)] - top[q]
    k = ~shapely.contains_xy(holes, *p.T) & (~shapely.contains_xy(rim, *p.T) | (over < .6)) & (~lift | (over < 1.2)); p, top = p[k], top[k]      # no ground is drawn in a cutting, its rim holds the walls; a deck running into a hillside is a tunnel mouth
    old = {k: v.copy() for k, v in H.items()}; ti = np.floor(p / TILE).astype(int)
    for it in range(12):                           # lower the corners of a cell by what is missing, until nothing stands out
        n = 0
        for k, h in H.items():
            m = (ti == k).all(1)
            if not m.any(): continue
            r = len(h); st = TILE / (r - 1); q = np.clip((p[m] - np.array(k) * TILE) / st, 0, r - 1.0001); w_ = B[k]
            if w_ is not None:                     # only the lower level gives way there, never for the wall itself
                y, up, o, W = at(h, w_, q); wl = ~np.isnan(up); low = wl & (up <= 0) & (y - top[m] > .01); n += low.sum()
                if low.any():
                    S_, G_ = np.zeros(r * r), np.full(r * r, np.nan); S_[w_["i"]] = w_["s"]; G_[w_["i"]] = w_["g"]; dd = np.zeros(r * r); np.maximum.at(dd, o[:, low].ravel(), np.tile((y - top[m])[low], 4)); H_ = h.ravel(); H_[S_ < 0] -= dd[S_ < 0]; c = (S_ > 0) & (dd > 0); G_[c] -= dd[c]; w_["g"] = np.where(np.isnan(G_[w_["i"]]), w_["g"], G_[w_["i"]])
                if wl.all(): continue
                m = m.copy(); m[np.flatnonzero(m)[wl]] = False; q = q[~wl]
            i = q.astype(int); u, v = (q - i).T; x, z = i.T; ix = [(z, x, (1 - u) * (1 - v)), (z, x + 1, u * (1 - v)), (z + 1, x, (1 - u) * v), (z + 1, x + 1, u * v)]; d = sum(h[a, b] * w for a, b, w in ix) - top[m]; b_ = d > .01; n += b_.sum()
            if not b_.any(): continue
            s2 = sum(w * w for *_, w in ix); dn = np.zeros_like(h)
            for a, b, w in ix: np.maximum.at(dn, (a[b_], b[b_]), (d * w / s2)[b_])
            h -= dn
        for k, h in H.items():                     # one height per shared border node: the lower
            for dx, e1, e2 in (((1, 0), np.s_[:, -1], np.s_[:, 0]), ((0, 1), np.s_[-1, :], np.s_[0, :])):
                o = H.get((k[0] + dx[0], k[1] + dx[1]))
                if o is not None and o[e2].shape == h[e1].shape: v = np.minimum(h[e1], o[e2]); h[e1] = v; o[e2] = v
        if not n: break
    r = 256; st = TILE / r; j, i = np.mgrid[0:len(H[0, 0]), 0:len(H[0, 0])]; m = np.hypot(i * st - 93, j * st - 165) < 41; H[0, 0][m] = np.maximum(H[0, 0][m], 6.66)           # the yard of the roundhouse is level: the lidar saw the turntable pit
    tot = []
    for k, h in H.items():
        d = old[k] - h
        if np.abs(d).max() < .005: continue
        r, c = np.nonzero(d > .005); st = TILE / (len(h) - 1); tot += [(d[a, b], b * st + k[0] * TILE, a * st + k[1] * TILE) for a, b in zip(r, c)]
        if not dry: write(SRC / f"{k[0]}_{k[1]}.bin", h, B[k])
    tot.sort(reverse=True); print("grid nodes lowered", len(tot), "in rounds", it + 1); seen = []
    for d, x, z in tot:
        if all(np.hypot(x - a, z - b) > 150 for a, b in seen): seen.append((x, z)); print("   %.2f m at %d %d" % (d, x, z))
        if len(seen) > 11: break


if __name__ == "__main__":
    main("--dry" in sys.argv)
    if "--dry" not in sys.argv: import fix_rail_grades; fix_rail_grades.shoulders()      # the ballast reaches the final ground
