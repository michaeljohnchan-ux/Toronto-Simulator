"""Railway profile of the finished structures tiles: gentle grades without humps. build_structures.py runs it last; it may be re-run at any time (a profile that is good stays as it is).
Reads and writes public/data/structures/<tile>.bin, mostly track heights (sy of base 5, 6) and platform heights, and trenches.json.   python3 fix_rail_grades.py [--dry]
 * a robust spline through the survey's heights; grades over LIM are flattened over the shortest length that does it; neighbouring tracks move together
 * the roundhouse tracks lie level with its yard (the lidar saw the turntable pit)
 * lower deck of the Bloor viaduct, a footbridge that hung into the trains, the walls of the dive under the Bathurst yard
 * platforms: 0.32 m over the rail head of the highest track beside them (tools/fix-platform-heights.mjs), never under it"""
import fcntl, gzip, json, struct, subprocess, sys
import numpy as np, shapely, scipy.sparse as sp, scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from common import *
DIR = DATA / "structures"; LIM, DIVE = .0145, (.0188, -1130, -250)      # the ramps of the dive under the Bathurst yard really are 2 %
ROUND = (94, 163, 105, 6.78)      # x, z, radius, ballast base of the museum yard
TY = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4")


def read_pack(f):
    b = f.read_bytes(); b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b; n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); return h["meta"], {k: np.frombuffer(b, TY[t], c, 4 + n + o).copy() for k, (t, o, c) in h["arrays"].items()}


def tile_strips(f):
    """(meta, arrays, [(strip index, base, kind, station indices)], station positions in world metres)"""
    m, a = read_pack(f); t = np.array([int(v) for v in f.stem.split("_")]) * TILE; e = np.r_[0, np.cumsum(a["rn"].astype(int))] if "rn" in a else [0]
    return m, a, [(i, int(a["rb"][i]), int(a["rk"][i]), np.arange(e[i], e[i + 1])) for i in range(len(e) - 1)], (np.c_[a["sx"], a["sz"]] / 50 - 128 + t if "rn" in a else np.zeros((0, 2)))


def lower_deck():
    """Prince Edward Viaduct: Line 2 runs on the lower deck (special.js draws its floor 5.7 m under the road), the survey only saw the road above it"""
    for f in DIR.glob("*_*.bin"):
        m, a, S, P = tile_strips(f); D = [q for i, b, k, q in S if k == 10]
        if not D: continue
        D = np.concatenate(D); T = cKDTree(P[D]); n = 0; se = a["se"].copy(); a["se"][D] &= 127             # the road deck is always drawn, whatever runs under it
        for i, b, k, q in S:
            if b != 6: continue
            d, j = T.query(P[q], k=2)
            if np.median(d[:, 0]) > 14: continue
            w = 1 / d.clip(.5); y = ((a["sy"][D[j]] / 100 * w).sum(1) / w.sum(1)); L = np.r_[0, np.cumsum(np.hypot(*np.diff(P[q], axis=0).T))]; y = np.polyval(np.polyfit(L, y, 1), L) if len(q) > 2 else y; y = np.round((y - 5.55) * 100); n += (np.abs(y - a["sy"][q]) > 3).sum(); keep = np.abs(y - a["sy"][q]) <= 3
            a["sy"][q] = np.where(keep, a["sy"][q], y); a["sg"][q] = np.minimum(a["sg"][q], a["sy"][q] - 80); a["se"][q] = np.where(a["se"][q] >> 5 & 3, a["se"][q], a["se"][q] | 1 << 5)
        # one height where two pieces meet
        E = {}
        for i, b, k, q in S:
            if b == 6 and np.median(T.query(P[q])[0]) < 14:
                for v in (q[0], q[-1]): E.setdefault(tuple(np.round(P[v]).astype(int)), []).append(v)
        for v in E.values():
            if len(v) > 1: a["sy"][v] = int(np.mean(a["sy"][v]))
        if n or (se != a["se"]).any(): write_gz(f, pack_arrays(m, a)); print("lower deck of the viaduct:", f.name, n, "stations")


def footbridge():
    """footbridges over the railway whose survey heights sag into the train's way: level between their two ends. (tile, box, height at each end)"""
    for name, (x0, z0, x1, z1), (ax, ay), (bx, by) in (("2_-3", (2268, -2860, 2422, -2815), (2271, 8.2), (2420, 12.45)),):
        f = DIR / f"{name}.bin"; m, a, S, P = tile_strips(f); old = a["sy"].copy(), a["se"].copy(); at = lambda x: ay + (by - ay) * np.clip((x - ax) / (bx - ax), 0, 1)
        for i, b, k, q in S:
            c = (P[q] > (x0, z0)).all(1) & (P[q] < (x1, z1)).all(1)
            if b != 4 or c.mean() < .8: continue
            q = q[c]; a["sy"][q] = np.round(at(P[q, 0]) * 100); a["se"][q] &= 127; e = a["se"][q] >> 4 & 1; mo = a["se"][q] >> 5 & 3; a["se"][q] = np.where((e == 1) & (mo == 0) & (P[q, 0] > 2275) & (P[q, 0] < 2410), a["se"][q] | 1 << 5, a["se"][q])
        o = 0; t = np.array([int(v) for v in name.split("_")]) * TILE
        for n in a.get("tn", []):                  # stairs up to it
            q = np.arange(o, o + n); o += n; p = np.c_[a["tx"][q], a["tz"][q]] / 50 - 128 + t; e = p[-1]
            if not (x0 < e[0] < x1 and z0 < e[1] < z1): continue
            L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; a["ty"][q] = np.round((a["ty"][q[0]] / 100 + (at(e[0]) - a["ty"][q[0]] / 100) * L / L[-1]) * 100)
        if (old[0] != a["sy"]).any() or (old[1] != a["se"]).any(): write_gz(f, pack_arrays(m, a)); print("footbridge levelled:", name)


def dive():
    """the dive under the Bathurst yard (three tracks, open cuttings at x -1010..-786 and -678..-500, tunnel between): one clean retaining wall on each side with an even coping, a portal at each mouth, the hole in the ground exactly between the walls"""
    f = DIR / "-1_0.bin"; m, a, S, P = tile_strips(f); y = a["sy"] / 100; org = np.array([-1, 0]) * TILE; W = {k: a[k].copy() for k in ("wx", "wz", "wy", "wk")}; tr = [(P[q], y[q], q) for i, b, k, q in S if b == 5]; add, holes = [], []
    low = [t for t in tr if ((t[0][:, 0] > -1010) & (t[0][:, 0] < -500) & (t[1] < 1.4)).any() and t[1].min() < 1.0]; up = [t for t in tr if not any(t is l for l in low)]; wp = (np.c_[W["wx"], W["wz"]] / 50 - 128 + org).reshape(-1, 2, 2).mean(1); gone = np.zeros(len(wp), bool)
    def at(ts, x):                                 # (z, y, slope) of every track at x
        o = []
        for p, h, _ in ts:
            k = np.argsort(p[:, 0]); p, h = p[k], h[k]
            if p[0, 0] - 6 <= x <= p[-1, 0] + 6 and len(p) > 1: j = min(max(np.searchsorted(p[:, 0], x), 1), len(p) - 1); s = (p[j, 1] - p[j - 1, 1]) / max(p[j, 0] - p[j - 1, 0], .1); o.append((p[j, 1] + s * (x - p[j, 0]), float(np.interp(x, p[:, 0], h)), s))
        return sorted(o)
    for x0, x1, mouth in ((-988, -788.2, 1), (-677.5, -500, 0)):
        N_, S_ = [], []; xs = np.linspace(x0, x1, int((x1 - x0) / 5) + 1)
        for x in xs:
            l, u = at(low, x), at(up, x)
            if not l: continue
            for z, h, s, sg, L in ((*l[0], -1, N_), (*l[-1], 1, S_)):
                n = np.hypot(1, s); L.append([x - s / n * 3.05 * sg, z + 3.05 * sg / n, h, max([v[1] for v in u if 0 < (v[0] - z) * sg < 14] or [np.nan])])
        N_, S_ = np.array(N_), np.array(S_)
        for L in (N_, S_): i = np.arange(len(L)); ok = np.isfinite(L[:, 3]); L[:, 3] = np.interp(i, i[ok], L[ok, 3]) if ok.any() else L[:, 2] + 6; L[:, 3] = np.convolve(np.pad(L[:, 3], 3, mode="edge"), np.ones(7) / 7, "valid") + .5
        ring = np.r_[N_[:, :2], S_[::-1, :2]]; reg = shapely.Polygon(ring); holes.append(ring); big = reg.buffer(3.2, cap_style="flat").union(reg.buffer(2.0)).union(shapely.box(-786, 160, -776, 182) if mouth else shapely.box(-688, 110, -678, 136)); gone |= shapely.contains_xy(big, *wp.T) & (W["wk"] < 7)
        for L, flip in ((N_, True), (S_, False)):
            for p, q in zip(L[:-1], L[1:]):
                top, bot = (p[3] + q[3]) / 2, min(p[2], q[2]) - .7; b = (p, q) if not flip else (q, p); add.append((b[0][:2], b[1][:2], bot, top, 1))
        n, s = (N_[-1], S_[-1]) if mouth else (N_[0], S_[0]); p, q = (n, s) if mouth else (s, n); h = min(n[2], s[2]); add.append((p[:2], q[:2], h - .2, h + 5.75, 3)); add.append((p[:2], q[:2], h + 6.1, max(n[3], s[3]) + .35, 1))
        for p, h, q in up:                         # tracks beside the cutting: their ballast ends at the wall
            if a["rb"].size == 0: continue
            for i, v in enumerate(q):
                if not x0 - 2 < p[i, 0] < x1 + 2: continue
                d = shapely.distance(shapely.Point(*p[i]), reg)
                if 0 < d < 13: a["sg"][v] = max(a["sg"][v], a["sy"][v] - 70)      # its foot must not come out of the wall
                if 0 < d < 6: c = shapely.Point(*p[i]); g = a["sa"][v] / 32767 * np.pi; r = shapely.contains_xy(reg.buffer(.6), *(p[i] + np.array([-np.sin(g), np.cos(g)]) * (d + .3))); e = int(np.clip((d - .38) * 10, 16, 29)); a["sr" if r else "sl"][v] = min(a["sr" if r else "sl"][v], e); a["se"][v] &= ~(12 if r else 3) & 255; a["sg"][v] = max(a["sg"][v], a["sy"][v] - 70)
    # the ground falls into the cutting over the last metres before the wall (4 m terrain grid): a flat shoulder of ballast from the coping out to where the ground is level again
    from build_structures_rails import drawn; R0 = shapely.union_all([shapely.Polygon(r) for r in holes]).buffer(6.5); v = (np.c_[a["lx"], a["lz"]] / 50 - 128 + org).reshape(-1, 3, 2); kl = ~shapely.contains_xy(R0, *v.mean(1).T); V, H = [], []
    for w in add:
        if w[4] != 1 or w[3] - w[2] < 1 or np.hypot(*(w[1] - w[0])) > 9: continue
        d = w[1] - w[0]; n = np.array([-d[1], d[0]]) / np.hypot(*d); n = -n if any(shapely.contains_xy(shapely.Polygon(r), *((w[0] + w[1]) / 2 + n)) for r in holes) else n; p = np.array([w[0], w[1], w[1] + n * 5.6, w[0] + n * 5.6]); h = np.r_[[w[3] - .62] * 2, np.minimum(drawn(p[2:]) + .04, w[3] - .62)]
        V += [p[[0, 1, 2]], p[[0, 2, 3]]]; H += [h[[0, 1, 2]], h[[0, 2, 3]]]
    for i in range(len(V)):                         # all the same way round (seen from above)
        (ax_, az_), (bx_, bz_), (cx_, cz_) = V[i]
        if (bx_ - ax_) * (cz_ - az_) - (bz_ - az_) * (cx_ - ax_) > 0: V[i], H[i] = V[i][::-1], H[i][::-1]
    V, H = np.concatenate(V), np.concatenate(H); kk = np.repeat(kl, 3); a["lx"] = np.r_[a["lx"][kk], np.round((V[:, 0] - org[0] + 128) * 50)].astype(np.uint16); a["lz"] = np.r_[a["lz"][kk], np.round((V[:, 1] - org[1] + 128) * 50)].astype(np.uint16); a["ly"] = np.r_[a["ly"][kk], np.round(H * 100)].astype(np.int16)
    keep = np.flatnonzero(~gone); k2 = np.repeat(keep * 2, 2) + np.tile([0, 1], len(keep)); enc = lambda v, o: np.round((np.array(v) - o + 128) * 50)
    a["wk"] = np.r_[W["wk"][keep], [w[4] for w in add]].astype(np.uint8); a["wx"] = np.r_[W["wx"][k2], np.ravel([enc([w[0][0], w[1][0]], org[0]) for w in add])].astype(np.uint16); a["wz"] = np.r_[W["wz"][k2], np.ravel([enc([w[0][1], w[1][1]], org[1]) for w in add])].astype(np.uint16); a["wy"] = np.r_[W["wy"][k2], np.round(np.ravel([(w[2], w[3]) for w in add]) * 100)].astype(np.int16)
    write_gz(f, pack_arrays(m, a)); T = json.load(open(DIR / "trenches.json")); R = [shapely.Polygon(r) for r in holes]; out = []
    for t in T:
        g = shapely.make_valid(shapely.Polygon(t)); hit = [r for r in R if g.intersects(r)]
        if hit: g = shapely.difference(g, shapely.union_all([r.buffer(9) for r in R]))
        out += [t] if not hit else [[[round(float(v), 2) for v in p] for p in q.exterior.coords[:-1]] for q in shapely.get_parts(g) if q.geom_type == "Polygon" and q.area > 3]
    out += [[[round(float(v), 2) for v in p] for p in r] for r in holes]; json.dump(out, open(DIR / "trenches.json", "w"), separators=(",", ":")); print("dive: old wall pieces out", int(gone.sum()), "new", len(add), "holes", len(T), "->", len(out))


def shoulders():
    """the foot of the ballast reaches the ground that is drawn beside the track"""
    from build_structures_rails import drawn
    for f in DIR.glob("*_*.bin"):
        m, a, S, P = tile_strips(f); n = 0
        for i, b, k, q in S:
            if b != 5: continue
            g = a["sa"][q] / 32767 * np.pi; N = np.c_[-np.sin(g), np.cos(g)]; lo = np.min([drawn(P[q] + N * o) for o in (-6, -4.5, -3, 3, 4.5, 6)], 0) * 100; c = (a["se"][q] >> 4 & 1 == 0) & (lo < a["sg"][q] - 15) & (a["sg"][q] < a["sy"][q] - 75) | (a["se"][q] >> 4 & 1 == 0) & (lo < a["sy"][q] - 110) & (lo < a["sg"][q] - 15) & (np.abs(P[q, 0] + 750) > 270); a["sg"][q] = np.where(c, np.maximum(lo, a["sy"][q] - 420), a["sg"][q]); n += c.sum()
        if n: write_gz(f, pack_arrays(m, a)); print("shoulders:", f.name, int(n))


def main(dry=False):
    lock = open(RAW / "structures_tiles.lock", "w"); fcntl.flock(lock, fcntl.LOCK_EX); K, P, Y, O, W, no = {}, [], [], [], [], 0
    for f in sorted(DIR.glob("*_*.bin")):
        m, a = read_pack(f)
        if "rn" not in a: continue
        t = np.array([int(v) for v in f.stem.split("_")]) * TILE; e = np.r_[0, np.cumsum(a["rn"].astype(int))]; sel = []
        for i in np.flatnonzero(a["rb"] == 5): q = np.arange(e[i], e[i + 1]); sel.append(q); P.append(np.c_[a["sx"][q], a["sz"][q]] / 50 - 128 + t); Y.append(a["sy"][q] / 100); O.append(np.full(len(q), no)); W.append(a["se"][q] >> 4 & 1); no += 1
        if sel: K[f] = (m, a, np.concatenate(sel))
    P, Y, O, E = (np.concatenate(v) for v in (P, Y, O, W)); n = len(P); y0 = Y.copy(); rnd = np.hypot(P[:, 0] - ROUND[0], P[:, 1] - ROUND[1]) < ROUND[2]; rnd &= np.isin(O, np.unique(O[rnd & (np.hypot(P[:, 0] - ROUND[0], P[:, 1] - ROUND[1]) < 50)])); rnd = np.isin(O, np.unique(O[rnd])); Y[rnd] = ROUND[3]
    sg = np.flatnonzero(O[1:] == O[:-1]); L = np.hypot(*(P[sg + 1] - P[sg]).T).clip(.5); end = np.flatnonzero(np.r_[True, O[1:] != O[:-1]] | np.r_[O[1:] != O[:-1], True]); tr = cKDTree(P); R, C, V, m = [], [], [], 0
    def rows(ix, co):
        nonlocal m
        R.append(np.repeat(np.arange(m, m + len(ix)), ix.shape[1])); C.append(ix.ravel()); V.append(co.ravel()); m += len(ix)
    j = np.arange(1, n - 1); j = j[(O[j - 1] == O[j]) & (O[j] == O[j + 1])]; a, b = (np.hypot(*(P[j] - P[j - 1]).T).clip(1), np.hypot(*(P[j + 1] - P[j]).T).clip(1)); K1 = 60.; rows(np.c_[j - 1, j, j + 1], K1 * np.c_[1 / a, -1 / a - 1 / b, 1 / b])
    eq = np.array([(i, q) for i, near in zip(end, tr.query_ball_point(P[end], .3)) for q in near if O[q] != O[i] and abs(y0[q] - y0[i]) < .3]).reshape(-1, 2); rows(eq, np.tile([60., -60.], (len(eq), 1)))
    inn = np.where(np.r_[True, O[1:] != O[:-1]][eq[:, 0]], eq[:, 0] + 1, eq[:, 0] - 1)
    for s in (-1, 1):                              # the same grade through joints and switches
        q = eq[:, 1] + s; ok = (q >= 0) & (q < n); ok[ok] &= O[q[ok]] == O[eq[ok, 1]]; a, b, c = inn[ok], eq[ok, 1], q[ok]; da, dc = P[a] - P[b], P[c] - P[b]; la, lc = np.hypot(*da.T).clip(1), np.hypot(*dc.T).clip(1); k = (da * dc).sum(1) / la / lc < -.9; a, b, c, la, lc = a[k], b[k], c[k], la[k], lc[k]; rows(np.c_[a, b, c], K1 * np.c_[1 / la, -1 / la - 1 / lc, 1 / lc])
    A = sp.csr_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), (m, n)); AtA = (A.T @ A).tocsc()
    pr = tr.query_pairs(6.5, output_type="ndarray"); pr = pr[(O[pr[:, 0]] != O[pr[:, 1]]) & (np.abs(Y[pr[:, 0]] - Y[pr[:, 1]]) < .8)]; B = sp.csr_matrix((np.tile([.5, -.5], len(pr)), (np.repeat(np.arange(len(pr)), 2), pr.ravel())), (len(pr), n)); bt = B @ Y; BtB = (B.T @ B).tocsc(); G = sp.csr_matrix((np.c_[-1 / L, 1 / L].ravel(), (np.repeat(np.arange(len(sg)), 2), np.c_[sg, sg + 1].ravel())), (len(sg), n)); y = Y.copy(); mu = np.zeros(len(sg)); lim = np.where((P[sg, 0] > DIVE[1]) & (P[sg, 0] < DIVE[2]) & (P[sg, 1] > -60), DIVE[0], LIM)
    for it in range(40):                           # flatten what is too steep: the weight on a segment grows until it obeys
        g = G @ y; over = np.abs(g) > lim; mu = np.where(over, np.minimum(mu * 1.6 + 30, 3e4), mu * .9); w = np.where(rnd, 100, 1.0) / (1 + (np.abs(y - Y) / .5) ** 2); y = spl.spsolve(AtA + BtB + (G.T @ sp.diags(mu * L) @ G).tocsc() + sp.diags(w), w * Y + B.T @ bt + G.T @ (mu * L * np.clip(g, -lim, lim)))
    y[rnd] = ROUND[3]; d = np.abs(y - y0)[~rnd]; q = lambda v: np.round(np.percentile(v, [50, 90, 99, 100]), 3); print("stations", n, "| moved m p50/90/99/max", q(d), "| grade before", q(np.abs(G @ y0)), "after", q(np.abs(G @ y))); w = np.argsort(-np.abs(y - y0) * ~rnd); seen = []
    for i in w[:4000]:
        if all(np.hypot(*(P[i] - P[s])) > 150 for s in seen): seen.append(i); print("   %.2f -> %.2f at %d %d" % (y0[i], y[i], *P[i]))
        if len(seen) > 9: break
    if dry: return
    o = 0
    for f, (m_, a, sel) in K.items():
        v = np.round(y[o:o + len(sel)] * 100).astype(np.int16); keep = np.abs(y[o:o + len(sel)] - a["sy"][sel] / 100) < .012; o += len(sel); v = np.where(keep, a["sy"][sel], v)
        if (v != a["sy"][sel]).any(): a["sy"][sel] = v; write_gz(f, pack_arrays(m_, a))
    lower_deck(); footbridge(); dive(); shoulders()
    subprocess.run(["node", str(DATA.parents[1] / "tools" / "fix-platform-heights.mjs"), "--apply"], check=True)
    import build_rail_details; build_rail_details.main()


if __name__ == "__main__": main("--dry" in sys.argv)
