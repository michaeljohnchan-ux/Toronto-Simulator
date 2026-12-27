"""Small things beside the railway, placed by what is really there: arrays qk qx qz qy qa qw in public/data/structures/<tile>.bin (drawn by src/modules/structures/railside.js).
 kinds: 0 signal bridge (qw half span) 1 dwarf signal 2 switch machine 3 buffer stop 4 fence panel (qw length) 5 milepost 6 relay cabinet 7 frog 8 signal head on a bridge
fix_rail_grades.py runs it; it may be repeated: the arrays are replaced."""
import json
import numpy as np, shapely
from shapely.strtree import STRtree
from common import *

X0, X1, Z0, Z1 = TX0 * TILE, (TX1 + 1) * TILE, TZ0 * TILE, (TZ1 + 1) * TILE
Q = ("qk", "qx", "qz", "qy", "qa", "qw")


def edge_dist(x, z, r=450):                        # src/core/edge.js edgeDist
    a, b = abs(x - (X0 + X1) / 2) - (X1 - X0) / 2 + r, abs(z - (Z0 + Z1) / 2) - (Z1 - Z0) / 2 + r; return r - (np.hypot(a, b) if a > 0 and b > 0 else max(a, b))


def main():
    from fix_rail_grades import DIR, tile_strips
    from build_structures_rails import drawn
    from fix_railbeds import walls
    files = sorted(DIR.glob("*_*.bin")); packs = {}; T, D, PLAT, WALL = [], [], [], []                      # T: tracks {p, y, t (tangent), el, free (left, right)}
    for f in files:
        m, a, S, P = tile_strips(f); c = np.array([int(v) for v in f.stem.split("_")]); packs[f] = (m, a); ang = a["sa"] / 32767 * np.pi if "sa" in a else None
        for i, b, k, q in S:
            if b == 5: T.append(dict(p=P[q], y=a["sy"][q] / 100, t=np.c_[np.cos(ang[q]), np.sin(ang[q])], el=a["se"][q] >> 4 & 1, free=np.c_[a["se"][q] & 3, a["se"][q] >> 2 & 3] == 1, xing=a["se"][q] >> 7))
            elif k != 9 and len(q) > 1: D.append(shapely.LineString(P[q]).buffer(max(np.r_[a["sl"][q], a["sr"][q]].max() / 10, 1.5)))
        o = 0
        for n in a.get("pn", []): q = slice(o, o + n); o += n; PLAT.append(shapely.make_valid(shapely.Polygon(np.c_[a["px"][q], a["pz"][q]] / 50 - 128 + c * TILE)))
        if "wk" in a: WALL += list(shapely.linestrings((np.c_[a["wx"], a["wz"]] / 50 - 128 + c * TILE).reshape(-1, 2, 2)))
    L = np.array([shapely.LineString(t["p"]) for t in T], object); ST = [shapely.line_locate_point(L[i], shapely.points(t["p"])) for i, t in enumerate(T)]; LT = STRtree(L); lm = RAW / "landmark_footprints.json"
    B = [shapely.make_valid(shapely.Polygon(w[0])) for f in files for w in walls(tuple(int(v) for v in f.stem.split("_"))) if len(w[0]) > 2] + [shapely.make_valid(shapely.Polygon(e["p"])) for e in (json.load(open(lm)) if lm.exists() else [])]; BT = STRtree(B); DT = STRtree(D); PT = STRtree(PLAT); WT = STRtree(WALL)
    RD = STRtree([shapely.LineString(r["xz"]).buffer(r["width"] / 2 + 1.5) for r in roads() if r["subtype"] == "road" and len(r["xz"]) > 1 and not np.all(r["tunnel"])]); HO = STRtree([shapely.make_valid(shapely.Polygon(h)) for h in json.load(open(DIR / "trenches.json"))])
    near = lambda tree, x, z, d: len(tree.query(shapely.Point(x, z), predicate="dwithin", distance=d)) > 0
    def dist(x, z): pt = shapely.Point(x, z); return min((L[j].distance(pt) for j in LT.query(pt.buffer(8))), default=99.)
    free = lambda x, z, d=.8: not (near(BT, x, z, d) or near(PT, x, z, .5) or near(WT, x, z, d) or edge_dist(x, z) < 45); museum = lambda x, z: np.hypot(x - 94, z - 163) < 115; hy = lambda j, g: float(np.interp(L[j].project(g), ST[j], T[j]["y"]))
    out = []; put = lambda k, x, z, y, t, w=0.: out.append((k, x, z, y, float(np.arctan2(t[1], t[0])), w))
    # --- switches: three arms meet, two of them leave in nearly the same direction
    seen = []
    for i, e in [(i, e) for i, t in enumerate(T) for e in (0, len(t["p"]) - 1)]:
        x, z = T[i]["p"][e]
        if museum(x, z) or edge_dist(x, z) < 45 or any(abs(x - a) < 1 and abs(z - b) < 1 for a, b in seen): continue
        seen.append((x, z)); arms = []; pt = shapely.Point(x, z); alone = True
        for j in LT.query(pt, predicate="dwithin", distance=1.0):
            s = L[j].project(pt); alone &= j == i
            if L[j].distance(pt) > .3: continue
            for d in (1, -1):
                r = L[j].length - s if d > 0 else s
                if r > 2: q = L[j].interpolate(s + d * min(r, 12)); v = np.array([q.x - x, q.y - z]); arms.append((v / np.hypot(*v), j, s, d, r))
        if alone and len(arms) == 1:
            dv = -arms[0][0]
            if not near(HO, x, z, 3) and not near(HO, x + dv[0] * 4, z + dv[1] * 4, 2) and free(x, z, 1.0) and drawn(np.array([[x, z]]) + dv * 6)[0] < T[i]["y"][e] + 1.5: put(3, x, z, T[i]["y"][e], dv)
            continue
        best = None
        for u in range(len(arms)):
            for v in range(u):
                c = arms[u][0] @ arms[v][0]
                if c > .95 and any(w[0] @ arms[u][0] < -.9 for w in arms) and (best is None or c < best[0]): best = (c, u, v)
        if best is None: continue
        A, C = arms[best[1]], arms[best[2]]; y = T[i]["y"][e]; h = A[0] + C[0]; h /= np.hypot(*h); n = np.array([-h[1], h[0]]); el = near(DT, x, z, 1) or bool(T[i]["el"][e])
        for s in np.arange(6, min(A[4], C[4], 70), 1.0):
            a_, b_ = L[A[1]].interpolate(A[2] + A[3] * s), L[C[1]].interpolate(C[2] + C[3] * s)
            if a_.distance(b_) >= 1.47: put(7, (a_.x + b_.x) / 2, (a_.y + b_.y) / 2, hy(A[1], a_), h); break
        for g in (1, -1):
            q = np.array([x, z]) + n * g * 1.95 + h * .6
            if dist(*q) > 1.88 and free(*q): put(2, *q, y, h * g); break
        for g in (1, -1):
            q = np.array([x, z]) + n * g * 2.05 - h * 7
            if dist(*q) > 1.95 and free(*q) and not el: put(1, *q, y, -h); break
    # --- signal bridges over the tracks of the corridor
    cand = sorted((p.x, p.y, i, s) for i in range(len(T)) for s in np.arange(10, L[i].length, 25) for p in [L[i].interpolate(s)]); done = []
    for x, z, i, s in cand:
        if edge_dist(x, z) < 120 or museum(x, z) or any(np.hypot(x - a, z - b) < 270 for a, b in done): continue
        k = min(int(np.searchsorted(ST[i], s)), len(ST[i]) - 1); t = T[i]["t"][k]; n = np.array([-t[1], t[0]]); o = np.array([x, z]); cut = shapely.LineString([o - n * 45, o + n * 45]); hit = []
        for j in LT.query(cut, predicate="intersects"):
            for g in shapely.get_parts(shapely.intersection(L[j], cut)):
                if g.geom_type == "Point": m = int(np.hypot(*(T[j]["p"] - (g.x, g.y)).T).argmin()); hit.append(((g.x - x) * n[0] + (g.y - z) * n[1], hy(j, g), bool(T[j]["el"][m])))
        hit.sort(); c = next((r for r, v in enumerate(hit) if abs(v[0]) < .1), None)
        if c is None: continue
        a = b = c
        while a > 0 and hit[a][0] - hit[a - 1][0] < 8.5: a -= 1
        while b < len(hit) - 1 and hit[b + 1][0] - hit[b][0] < 8.5: b += 1
        H = hit[a:b + 1]; o0, o1 = H[0][0] - 3.1, H[-1][0] + 3.1; ys = [v[1] for v in H]
        if len(H) < 2 or o1 - o0 > 52 or max(ys) - min(ys) > .9 or any(v[2] for v in H): continue
        posts = [o + n * o0, o + n * o1]; span = shapely.LineString(posts); gy = drawn(np.array(posts))
        if any(dist(*p) < 2.6 or not free(*p, 1.2) or near(RD, *p, .5) or near(HO, *p, 1) for p in posts) or np.abs(gy - np.mean(ys)).max() > 1.6 or len(DT.query(span, predicate="dwithin", distance=16)) or len(BT.query(span, predicate="dwithin", distance=1.5)) or len(PT.query(span, predicate="dwithin", distance=2)): continue
        y = float(np.mean(ys)); done.append((x, z)); put(0, *(o + n * (o0 + o1) / 2), y, t, (o1 - o0) / 2); put(6, *(posts[1] + t * 2.2 + n * .2), float(gy[1]), t)
        for v in H: put(8, *(o + n * v[0]), y, t if v[0] > (o0 + o1) / 2 else -t)
    # --- fences on the outside, only on open ground with nothing else there
    fp, run = [], 0
    for i, t in enumerate(T):
        s = np.arange(0, L[i].length, 4.0); p = shapely.get_coordinates(shapely.line_interpolate_point(L[i], s)); k = np.clip(np.searchsorted(ST[i], s), 1, len(ST[i]) - 1); w = (s - ST[i][k - 1]) / np.maximum(ST[i][k] - ST[i][k - 1], .1); tn = t["t"][k - 1] * (1 - w)[:, None] + t["t"][k] * w[:, None]; tn /= np.hypot(*tn.T)[:, None]; y = np.interp(s, ST[i], t["y"]); new = []
        for sd, g in ((0, 1), (1, -1)):
            q = p + np.c_[tn[:, 1], -tn[:, 0]] * g * 4.6; gy = drawn(q); F = np.array(fp).reshape(-1, 2); ok = []
            for j, (x, z) in enumerate(q):
                a, b = k[j] - 1, k[j]; ok.append(bool(t["free"][a, sd] and t["free"][b, sd] and not (t["el"][a] or t["el"][b] or t["xing"][a]) and abs(gy[j] - y[j]) < 1.4 and not museum(x, z) and dist(x, z) > 4.3 and free(x, z, 1.7) and not near(RD, x, z, 1) and not near(DT, x, z, 2) and not near(HO, x, z, 1) and not (np.abs(F - (x, z)) < 3).all(1).any()))
            j = 0
            while j < len(ok):
                e = j
                while e < len(ok) and ok[e]: e += 1
                if e - j > 4:
                    run += 1
                    for u in range(j, e - 1): v = q[u + 1] - q[u]; d = float(np.hypot(*v)); put(4, *(q[u] if sd else q[u + 1]), float(min(gy[u], gy[u + 1])), v / d * (1 if sd else -1), d); new.append(q[u])
                j = max(e, j + 1)
        fp += new
        for u in range(6, len(s), 90) if L[i].length > 60 else ():             # white posts every now and then
            q = p[u] + np.array([tn[u, 1], -tn[u, 0]]) * 2.7
            if t["free"][k[u], 0] and not t["el"][k[u]] and dist(*q) > 2.5 and free(*q) and not museum(*q): put(5, *q, y[u], tn[u])
    n = [sum(o[0] == k for o in out) for k in range(9)]; print("railside: signal bridges %d dwarf signals %d switch machines %d buffer stops %d fence %.1f km in %d runs posts %d cabinets %d frogs %d heads %d" % (*n[:4], sum(o[5] for o in out if o[0] == 4) / 1e3, run, *n[5:]))
    O = np.array(out); tl = np.floor(O[:, 1:3] / TILE).astype(int)
    for f, (m, a) in packs.items():
        c = np.array([int(v) for v in f.stem.split("_")]); q = O[(tl == c).all(1)]; new = {} if not len(q) else dict(qk=q[:, 0].astype(np.uint8), qx=np.round((q[:, 1] - c[0] * TILE + 128) * 50).astype(np.uint16), qz=np.round((q[:, 2] - c[1] * TILE + 128) * 50).astype(np.uint16), qy=np.round(q[:, 3] * 100).astype(np.int16), qa=np.round(q[:, 4] / np.pi * 32767).astype(np.int16), qw=np.clip(np.round(q[:, 5] * 10), 0, 65535).astype(np.uint16))
        if all(np.array_equal(a.get(x, []), new.get(x, [])) for x in Q): continue
        for x in Q: a.pop(x, None)
        a.update(new); write_gz(f, pack_arrays(m, a))


if __name__ == "__main__": main()
