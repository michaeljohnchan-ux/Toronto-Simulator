"""Walls in the terrain: where two levels meet within a few metres (a street above another one or above the railway, a street on a retaining wall) the drop stands on the edge of the pavement, not on the 4 m grid.
Used by smooth_roads.py. What is drawn (tools/raster-ground.mjs, half metres) says where the pavement ends. Nodes near a wall get s = metres to it (+ above) and g = the height of the other level here; src/core/height.js draws from that."""
import subprocess
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from common import *
from build_ground import C
HALF, GAP, TH = .15, 1.2, .35          # half width of the wall; distance kept from a pavement with soft ground beside it; thickness of a wall between two pavements
SOFT = [C[k] for k in ("GRASS", "LAWN", "PITCH", "SAND", "DIRT", "GRAVEL", "WOODS", "PATHG", "GARDEN", "ROCK", "WOOD") if k in C] + [0, 255]
DBG = None
CORE = [C[k] for k in ("ROAD", "JUNCTION", "LANE", "SERVICE", "DRIVEWAY", "TRACK", "CROSSWALK", "BIKE", "APRON", "TRACKROW")]


# x, z, radius: places where levels run into each other in one pavement, so that a wall would cross it whichever way it went: the slope stays
# STAND: where a wall must stand and is not taken back
STAND = [(-524, 28, 7)]
SLOPE = [(-514, 38, 8), (172, 292, 14), (-501, 436, 14), (1364, -3391, 14), (-921, 596, 14), (-640, 754, 14), (2065, -2639, 14), (1342, -465, 14), (2637, -1877, 14), (2287, -2894, 14), (2060, -617, 14)]

def at(h, w, p):
    """height at p (cells) in one tile with its walls -> y, weight of the upper level, cell, u, v"""
    n = h.shape[1]; f = np.clip(p, 0, [n - 1.0001, len(h) - 1.0001]); i = f.astype(int); u, v = (f - i).T; x, z = i.T; k = z * n + x; H = h.ravel(); W = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]); o = np.stack([k, k + 1, k + n, k + n + 1]); y = (H[o] * W).sum(0); up = np.full(len(y), np.nan)
    if w is not None and len(w["w"]):
        c = np.zeros(h.size, bool); c[w["w"]] = True; m = c[k]
        if m.any():
            s, g = np.zeros(h.size), np.zeros(h.size); s[w["i"]], g[w["i"]] = w["s"], w["g"]; q = o[:, m]; S_, G_, h_ = s[q], g[q], H[q]; a, b = u[m], v[m]
            d = np.where(a > b, S_[0] + (S_[1] - S_[0]) * a + (S_[3] - S_[1]) * b, S_[0] + (S_[2] - S_[0]) * b + (S_[3] - S_[2]) * a); t = np.clip(d / (2 * HALF) + .5, 0, 1); f = np.stack([1 - np.maximum(a, b), np.maximum(a - b, 0), np.maximum(b - a, 0), np.minimum(a, b)]); W[:, m] = f; y[m] = (f * (np.where(S_ > 0, h_, G_) * t + np.where(S_ > 0, G_, h_) * (1 - t))).sum(0); up[m] = t
    return y, up, o, W


def lines():
    """the edge lines of the road graph cars use, and the sidewalks beside: x, z, x and z of the centre line, sidewalk?, height where the graph says bridge"""
    import gzip, json, struct
    out = []
    for f in sorted((DATA / "traffic").glob("[-0-9]*_*.bin")):
        b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; J = json.loads(b[4:4 + n])["arrays"]; T = {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4"}; a = {k: np.frombuffer(b, T[J[k][0]], J[k][2], 4 + n + J[k][1]) for k in ("ep", "px", "pz", "py", "ef", "ec", "ew", "el")}
        t = np.array(f.stem.split("_"), int) * TILE; P = np.c_[np.cumsum(a["px"].astype(int)), np.cumsum(a["pz"].astype(int))] * .05 + t; e = np.cumsum(a["ep"].astype(int)); yy = np.cumsum(a["py"].astype(int)) * .02
        for i in np.flatnonzero(((a["ef"] & 2) == 0) & (a["el"] > 0)):
            y = yy[e[i] - a["ep"][i]:e[i]]; br = a["ef"][i] & 1
            p = P[e[i] - a["ep"][i]:e[i]]; w = a["ew"][i] * .05; c = a["ec"][i]; O = [(w - .8, 0), (.8 - w, 0), (0, 2)] + ([] if c < 2 or c == 8 or br else [(w + 2, 1), (-w - 2, 1)])
            for q in range(len(p) - 1):
                d = p[q + 1] - p[q]; L = np.hypot(*d)
                if L < .1: continue
                u = np.arange(0, L, 1.) / L; m = p[q] + d * u[:, None]; g = np.where(br, y[q] + (y[q + 1] - y[q]) * u, np.nan); nn = np.array([-d[1], d[0]]) / L
                out += [np.c_[m + nn * o, m, np.full(len(m), k), g] for o, k in O]
    return np.concatenate(out)


def raster():
    d = RAW / "ground"; subprocess.run(["node", str(Path(__file__).resolve().parent.parent / "tools" / "raster-ground.mjs"), str(d)], check=True, stdout=subprocess.DEVNULL); return d


def breaks(out, cand, A, Ay, Ah, T, keep, X0, Z0, S, TX0, TX1, TZ0, TZ1, log):
    """out: node heights; cand: cells a drop runs through; A, Ay, Ah: points along the streets, height, half width; T: rail beds x, z, y; keep: nodes under decks, whose level is not touched -> out, {tile: w}"""
    NZ, NX = out.shape; D = raster(); out = out.copy(); p = np.pad(out, 1, mode="edge"); n4 = np.stack([p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]]); lw = n4 < out - 3; alone = keep & (lw.sum(0) >= 3)      # a single node under a bridge that stands up out of the cutting
    out[alone] = ((n4 * lw).sum(0) / np.maximum(lw.sum(0), 1))[alone]; log("nodes alone under bridges", int(alone.sum())); before = out; out = out.copy(); reach = nd.binary_dilation(cand, np.ones((3, 3)), 3)
    q4 = np.stack([out[:-1, :-1], out[:-1, 1:], out[1:, :-1], out[1:, 1:]]); mid = np.where(cand, (q4.max(0) + q4.min(0)) / 2, 0); kern = np.ones((3, 3)); mid = np.where(cand, nd.convolve(mid, kern) / np.maximum(nd.convolve(cand.astype(float), kern), 1), 0); ii = nd.distance_transform_edt(~cand, return_distances=False, return_indices=True); mid = mid[ii[0], ii[1]]
    ok = np.abs(T[:, 2] - nd.map_coordinates(out, [(T[:, 1] - Z0) / S, (T[:, 0] - X0) / S], order=1, mode="nearest")) < 2.5; T = T[ok]; P = np.r_[A, T[:, :2]]; Y = np.r_[Ay, T[:, 2] - .17]; Hw = np.r_[Ah, np.full(len(T), 2.4)]; rail = np.r_[np.zeros(len(A), bool), np.ones(len(T), bool)]; tree = cKDTree(P)
    zone = np.zeros((NZ, NX), bool); zone[:-1, :-1] |= reach; zone[1:, 1:] |= reach; zone[1:, :-1] |= reach; zone[:-1, 1:] |= reach; s = np.full((NZ, NX), np.nan); dl_, dh_ = np.full((NZ, NX), 99.), np.full((NZ, NX), 99.); M = 24; N_ = 2048
    pics = {(x, z): np.fromfile(D / f"d{x}_{z}.bin", "u1").reshape(N_, N_) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1) if (D / f"d{x}_{z}.bin").exists()}
    big = np.full(((TZ1 - TZ0 + 1) * N_ + 2 * M, (TX1 - TX0 + 1) * N_ + 2 * M), 255, np.uint8)
    for (x, z), a in pics.items(): big[M + (z - TZ0) * N_:M + (z - TZ0 + 1) * N_, M + (x - TX0) * N_:M + (x - TX0 + 1) * N_] = a
    soft, core = np.isin(np.arange(256), SOFT), np.isin(np.arange(256), CORE)
    pin = []
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            c0, r0 = (tx - TX0) * 256, (tz - TZ0) * 256; za = reach[r0:r0 + 256, c0:c0 + 256]
            if not za.any(): continue
            a = big[(tz - TZ0) * N_:(tz - TZ0 + 1) * N_ + 2 * M, (tx - TX0) * N_:(tx - TX0 + 1) * N_ + 2 * M]; m = np.zeros((NZ + 5, NX + 5), bool); m[3:-3, 3:-3] = reach; zp = np.kron(m[r0:r0 + 262, c0:c0 + 262], np.ones((8, 8), bool)); md = np.kron(np.pad(mid, 3, mode="edge")[r0:r0 + 262, c0:c0 + 262], np.ones((8, 8), np.float32)).astype(np.float32)      # cells at half-metre pixels, 3 cells of margin
            zp = zp[:a.shape[0], :a.shape[1]]; md = md[:a.shape[0], :a.shape[1]]; r, c = np.nonzero(zp); wx, wz = tx * TILE - M / 2 + (c + .5) / 2, tz * TILE - M / 2 + (r + .5) / 2; W = np.c_[wx, wz]; d, k = tree.query(W, k=32, distance_upper_bound=13); k = np.minimum(k, len(P) - 1); e = d - Hw[k]; cls = a[r, c]
            tr = np.where(rail[k], e, np.inf).min(1) < 0; e = np.where(rail[k] & ~(soft[cls] | (cls == C["BALLAST"]))[:, None], np.inf, e); j = e.argmin(1);      # pavement belongs to the street, even where a railway passes over it
            em = e[np.arange(len(j)), j]; lev = Y[k[np.arange(len(j)), j]]; far = em > 5; raw = nd.map_coordinates(out, [(wz - Z0) / S, (wx - X0) / S], order=1, mode="nearest"); lev = np.where(far | ~np.isfinite(em), raw, lev); mm = md[r, c]
            L = np.zeros(a.shape, np.int8); isC = core[cls] | (em < .3) & (~soft[cls] | tr); v = np.where(lev > mm, 1, -1); q = far & (cls <= C["SERVICE"]) & (cls > 0)      # where no street line is near (underpasses) the carriageway decides as a whole, and its sidewalk goes with it
            own = np.zeros(len(r), bool)
            if q.any(): F, K = np.zeros((2,) + a.shape, np.float32); F[r[q], c[q]] = np.clip(raw - mm, -1, 1)[q]; K[r[q], c[q]] = 1; F, K = nd.gaussian_filter(F, 6)[r, c], nd.gaussian_filter(K, 6)[r, c]; own = far & (K > .02); v = np.where(own, np.where(F > 0, 1, -1), v)
            L[r[isC], c[isC]] = v[isC]; rest = ~isC & ~soft[cls]
            # sidewalks and the like between two levels: a narrow strip belongs as a whole to the level the lidar shows there
            eH, eL = (nd.distance_transform_edt(L != g) if (L == g).any() else np.full(a.shape, 99.) for g in (1, -1)); gh, gl = eH[r, c] / 2, eL[r, c] / 2; F = np.zeros(a.shape, np.float32); K = np.zeros(a.shape, np.float32); st = rest & (gh + gl < 6.5); F[r[st], c[st]] = np.clip(raw - mm, -1, 1)[st]; K[r[st], c[st]] = 1; vote = nd.gaussian_filter(F, 20)[r, c] >= 0; near = np.where(np.minimum(gh, gl) < 8, gh <= gl, lev > mm); w_ = np.where(st, vote, near); w_ = np.where(own & (cls == C["SIDEWALK"]), v > 0, w_); L[r[rest], c[rest]] = np.where(w_, 1, -1)[rest]
            sd = lambda g: (nd.distance_transform_edt(L != g) - nd.distance_transform_edt(L == g)) / 2 if (L == g).any() else np.full(a.shape, 99.)
            dH, dL = sd(1), sd(-1); rim = (L == 1) & (dH > -1.2) & (dL < 6) | (L == -1) & (dL > -1.2) & (dH < 6); rim[:M] = rim[-M:] = False; rim[:, :M] = rim[:, -M:] = False; pr, pc = np.nonzero(rim); pin.append(np.c_[tx * TILE + (pc - M + .5) / 2, tz * TILE + (pr - M + .5) / 2, L[pr, pc], core[a[pr, pc]]])
            rr, cc = np.nonzero(zone[r0:r0 + 257, c0:c0 + 257]); y_, x_ = rr * 8 + M, cc * 8 + M; mean = lambda q: (q[y_, x_] + q[y_ - 1, x_] + q[y_, x_ - 1] + q[y_ - 1, x_ - 1]) / 4; h, l = mean(dH), mean(dL); g = np.maximum(h, 0) + np.maximum(l, 0)
            f = np.where(g <= 2 * GAP, (l - h) / 2 + np.clip(TH * (1 - g / .7), 0, TH), GAP - h); up_ = out[r0 + rr, c0 + cc] > mid[(r0 + rr).clip(0, NZ - 2), (c0 + cc).clip(0, NX - 2)]       # soft ground on one side: the wall stands beside the pavement only where the ground really is on the other level
            f = np.where((h > 7) & (l < 7), np.where(up_, l - GAP, -np.maximum(np.abs(l - GAP), .5)), f); f = np.where((l > 7) & (h < 7), np.where(up_, np.maximum(np.abs(GAP - h), .5), GAP - h), f); f = np.where((h > 7) & (l > 7), np.nan, f); s[r0 + rr, c0 + cc] = f; dh_[r0 + rr, c0 + cc], dl_[r0 + rr, c0 + cc] = h, l
    zn = np.argwhere(zone); W = np.c_[zn[:, 1] * S + X0, zn[:, 0] * S + Z0]; mdn = mid[zn[:, 0].clip(0, NZ - 2), zn[:, 1].clip(0, NX - 2)]; o = out[zone]; f = s[zone]; kp = keep[zone]; side = np.where(np.isnan(f) | kp, np.where(o > mdn, 2., -2.), f); side = np.where(np.abs(side) < HALF, np.where(side < 0, -HALF, HALF), side).clip(-6, 6)
    d, k = tree.query(W, k=40, distance_upper_bound=14); k = np.minimum(k, len(P) - 1); e = d - Hw[k] + .15 * np.where(np.isfinite(d), d, 0); lev = []
    for hi in (True, False): q = np.where((Y[k] > mdn[:, None]) == hi, e, np.inf); j = q.argmin(1); r = np.arange(len(j)); lev.append(np.where(np.isfinite(q[r, j]), Y[k[r, j]], np.nan))
    U, V = np.full((NZ, NX), np.nan), np.full((NZ, NX), np.nan); pos = side > 0; pn, dn = np.where(pos, lev[0], lev[1]), np.where(pos, dh_[zone], dl_[zone])
    good = kp | (((o > mdn) == pos) & (np.isnan(pn) | (np.abs(o - pn) < .5) | (dn > 3))); own = np.where(good, o, np.where((dn < 4) & ~np.isnan(pn), pn, np.nan)); s[:] = np.nan; s[zone] = side; lv = [np.full((NZ, NX), np.nan) for _ in range(2)]; lv[0][zone] = np.where(pos, own, np.nan); lv[1][zone] = np.where(pos, np.nan, own); K = np.hypot(*np.mgrid[-4:5, -4:5]); K = 1 / np.maximum(K, .5) ** 3
    for i in (0, 1):                                   # the level of a side, carried on under the other one: the street's own height, else what lies nearest
        a = lv[i]; m = ~np.isnan(a); w = nd.convolve(m.astype(float), K, mode="constant"); x = nd.convolve(np.where(m, a, 0), K, mode="constant") / np.maximum(w, 1e-9); x = np.where(w > 1e-3, x, np.nan)[zone]; y = np.where(np.isnan(lev[i]) | ((dh_, dl_)[i][zone] > 7), x, lev[i]); a[zone] = np.where(np.isnan(a[zone]), np.where(np.isnan(y), o, y), a[zone])
    hi, lo = lv; lo = np.minimum(lo, hi)
    # points across and along the streets: the wall must leave each on its own level
    t = np.roll(A, -1, 0) - A; L_ = np.hypot(*t.T); q = np.flatnonzero((L_ < 3) & (L_ > .05)); n_ = np.c_[-t[q, 1], t[q, 0]] / L_[q, None]; of = lambda v: [A[q] + n_ * v[:, None]]; a_ = Ah[q]; X = np.concatenate([A[q] + n_ * v[:, None] for v in (0 * a_, .5 * a_, -.5 * a_, a_ - .8, .8 - a_, a_ - .3, .3 - a_)]); yx = np.tile(Ay[q], 7)
    d, k = tree.query(X, k=12, distance_upper_bound=12); k = np.minimum(k, len(P) - 1); own_ = np.abs(Y[k[np.arange(len(k)), (d - Hw[k]).argmin(1)]] - yx) < .3; nc = int(own_[:len(a_)].sum()); X, yx = X[own_], yx[own_]; g_ = (X - [X0, Z0]) / S
    Q = lines(); d, k = cKDTree(A).query(Q[:, 2:4]); br = ~np.isnan(Q[:, 5]); d2, k2 = cKDTree(A).query(Q[:, :2]); q = np.where(br, (d2 > Ah[k2] + .5) & (np.abs(Q[:, 5] - nd.map_coordinates(before, [(Q[:, 1] - Z0) / S, (Q[:, 0] - X0) / S], order=1, mode="nearest")) < .6), d < 4); Q, yq = Q[q], np.where(br, Q[:, 5], Ay[k])[q]; g = ((Q[:, :2] - [TX0 * TILE, TZ0 * TILE]) * 2).astype(int) + M; g = g.clip(0, [big.shape[1] - 1, big.shape[0] - 1]); cq = big[g[:, 1], g[:, 0]]; wk = Q[:, 4] == 1; k = np.where(wk, cq == C["SIDEWALK"], ~soft[cq]); Q, yq, wk = Q[k], yq[k], wk[k]
    pin = np.concatenate(pin); Hi, Lo, s_ = hi.ravel(), lo.ravel(), s.ravel(); kn = keep.ravel()
    def cell(p):
        f = (p - [X0, Z0]) / S; i = np.floor(f).astype(int); ok = (i >= 0).all(1) & (i[:, 0] < NX - 1) & (i[:, 1] < NZ - 1); i = i.clip(0, [NX - 2, NZ - 2]); u, v = (f - i).T; k = i[:, 1] * NX + i[:, 0]; c = np.stack([k, np.where(u > v, k + 1, k + NX), k + NX + 1]); return c, np.stack([1 - np.maximum(u, v), np.abs(u - v), np.minimum(u, v)]), ok & ~np.isnan(s_[c]).any(0) & ((Hi - Lo)[c].max(0) > .35), np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]), np.stack([k, k + 1, k + NX, k + NX + 1])
    def hold(c, w, side, m, rounds):               # s at the points at least m on their side: spread what is missing over the corners of the triangle
        for _ in range(rounds):
            miss = np.maximum(m - side * (s_[c] * w).sum(0), 0); b = miss > .01
            if not b.any(): break
            cb, wb = c[:, b], w[:, b]; a = side[b] * miss[b] * wb / (wb ** 2).sum(0); up, dn = np.zeros(len(s_)), np.zeros(len(s_)); np.maximum.at(up, cb.ravel(), a.ravel()); np.minimum.at(dn, cb.ravel(), a.ravel()); new = s_ + .7 * (up + dn); s_[:] = np.where(kn, np.where(s_ > 0, np.maximum(new, .3), np.minimum(new, -.3)), new).clip(-6, 6)
        miss = -side * (s_[c] * w).sum(0); return f"{int((miss > 0).sum())} of {len(side)}"
    c, w, k, *_ = cell(pin[:, :2]); c, w, sd_, cr = c[:, k], w[:, k], pin[k, 2], pin[k, 3] > 0; 
    def level(X, yx, tol): cs, ws, k, w4, c4 = cell(X); h4, l4 = (Hi[c4] * w4).sum(0), (Lo[c4] * w4).sum(0); ss = np.where(yx > (h4 + l4) / 2, 1., -1.); k &= (h4 - l4 > .35) & (np.minimum(np.abs(yx - h4), np.abs(yx - l4)) < tol); return cs[:, k], ws[:, k], ss[k]
    cs, ws, ss = level(np.r_[X, Q[~wk, :2]], np.r_[yx, yq[~wk]], .5); cw, ww, sw = level(Q[wk, :2], yq[wk], .7)
    n1 = hold(c, w, sd_, .2, 40); n2 = hold(c[:, cr], w[:, cr], sd_[cr], .2, 40); nw = hold(cw, ww, sw, .2, 40); n3 = hold(cs, ws, ss, .2, 60); log("points on the wrong side of a wall: pavement", n1, "lanes", n2, "sidewalks", nw, "streets", n3)
    q = np.isnan(Q[:, 5]); we = np.r_[np.where(np.arange(len(X)) < nc, 4., 1.), np.where(Q[q, 4] == 2, 4., 1.)]; X, yx = np.r_[X, Q[q, :2]], np.r_[yx, yq[q]]; g_ = (X - [X0, Z0]) / S
    free = (cKDTree(X).query(np.c_[X0 + S * (np.arange(NZ * NX) % NX), Z0 + S * (np.arange(NZ * NX) // NX)], distance_upper_bound=5)[0] > 4).reshape(NZ, NX)
    for sg in (1, -1):                                 # one to three nodes alone on the other side are no wall but a thorn
        lb, n = nd.label(sg * np.nan_to_num(s) > 0); sz = nd.sum_labels(np.ones_like(lb), lb, np.arange(n + 1)); hk = nd.maximum(keep, lb, np.arange(n + 1)) > 0; th = (lb > 0) & (sz[lb] <= 3) & ~hk[lb] & free & (np.abs(before - np.where(sg > 0, lo, hi)) < np.abs(before - np.where(sg > 0, hi, lo)))
        near = nd.minimum_filter(np.where(th | np.isnan(s), 9, np.abs(s)), 3); s[th] = -sg * np.clip(near[th], .3, 2); log("thorns", int(th.sum()))
    s_[np.abs(s_) < HALF] = np.where(s_[np.abs(s_) < HALF] < 0, -HALF, HALF); pos = s[zone] > 0; hz, lz = hi[zone], lo[zone]; out[zone] = np.where(pos, hz, lz); G = np.full((NZ, NX), np.nan); G[zone] = np.where(pos, lz, hz)
    p4 = np.stack([s[:-1, :-1], s[:-1, 1:], s[1:, :-1], s[1:, 1:]]); all4 = ~np.isnan(p4).any(0); fl = all4 & (p4 > 0).any(0) & (p4 < 0).any(0); J = np.abs(np.where(np.isnan(G), out, G) - out); j4 = np.stack([J[:-1, :-1], J[:-1, 1:], J[1:, :-1], J[1:, 1:]]).max(0); fl &= (j4 > .7) & nd.binary_dilation(cand, np.ones((3, 3)))
    # a wall that would stand in a street instead of beside it is worse than a slope: such cells go back
    i_ = np.floor(g_).astype(int).clip(0, [NX - 2, NZ - 2]); cz = np.zeros((NZ, NX), bool); cz[:-1, :-1] = reach; m = cz[i_[:, 1], i_[:, 0]]; X, yx, g_, we = X[m], yx[m], g_[m], we[m]
    for x_, z_, r_ in SLOPE: r, c = np.ogrid[:NZ - 1, :NX - 1]; fl &= np.hypot(X0 + (c + .5) * S - x_, Z0 + (r + .5) * S - z_) > r_
    must = np.zeros_like(fl)
    for x_, z_, r_ in STAND: must |= np.hypot(X0 + (c + .5) * S - x_, Z0 + (r + .5) * S - z_) < r_
    must &= all4 & (p4 > 0).any(0) & (p4 < 0).any(0); fl |= must; f0 = fl.copy()
    if DBG is not None: DBG.update(s=s.copy(), hi=hi, lo=lo, fl=fl.copy(), mid=mid, dh=dh_, dl=dl_)
    all_ = lambda f: (lambda t: [t.__setitem__(np.s_[:-1, :-1], f), t.__setitem__(np.s_[1:, 1:], t[1:, 1:] | f), t.__setitem__(np.s_[1:, :-1], t[1:, :-1] | f), t.__setitem__(np.s_[:-1, 1:], t[:-1, 1:] | f)] and t)(np.zeros((NZ, NX), bool))
    wall_out, y0 = out, nd.map_coordinates(before, [g_[:, 1], g_[:, 0]], order=1); e0 = np.abs(y0 - yx); i_ = np.floor(g_).astype(int).clip(0, [NX - 2, NZ - 2]); full = np.where(np.isnan(G), out, G)
    def ends(out, fl):                                 # at the end of a wall both levels run together
        G = full.copy()
        for ax in (0, 1):
            a, b = (s[:, :-1], s[:, 1:]) if ax else (s[:-1], s[1:]); x = a * b < 0; F = np.pad(fl, 1); one = (F[:-1, 1:-1] ^ F[1:, 1:-1]) if ax else (F[1:-1, :-1] ^ F[1:-1, 1:]); r, c = np.nonzero(x & one); G[r, c] = out[r, c]; r2, c2 = (r, c + 1) if ax else (r + 1, c); G[r2, c2] = out[r2, c2]
        return G
    def state(fl): out = np.where(all_(fl), wall_out, before); G = ends(out, fl); nn = np.flatnonzero(~np.isnan(s)); y, *_ = at(out, dict(w=np.flatnonzero(np.pad(fl, ((0, 1), (0, 1)))), i=nn, s=s.ravel()[nn], g=G.ravel()[nn]), g_); return out, G, np.abs(y - yx)
    cost = lambda e: np.maximum(e - .15, 0)
    for it in range(8):                                # where a wall does more harm than the slope that was there, the slope stays: decided place by place
        out, G, eb = state(fl); b = (eb > .25) & (eb > e0 + .05); bad = np.zeros_like(fl); bad[i_[b, 1], i_[b, 0]] = True; cut = bad & fl if it % 2 == 0 else nd.binary_dilation(bad, np.ones((3, 3))) & fl
        lab, n = nd.label(nd.binary_dilation(bad, np.ones((3, 3)), 2), np.ones((3, 3))); _, _, e2 = state(fl & ~cut); l = lab[i_[:, 1], i_[:, 0]]; gain = np.bincount(l, we * (cost(eb) - cost(e2) + 2. * (eb > .25) - 2. * (e2 > .25)), n + 1); gain[0] = 0; cut &= (gain > .05)[lab] & ~must
        DBG is not None and DBG.setdefault("bad", []).append(np.c_[X, yx, yx + eb, y0][eb > .25]); log("  streets off by more than 25 cm", round(int((eb > .25).sum()) / 7), "m, before", round(int((e0 > .25).sum()) / 7), "cells taken back", int(cut.sum())); fl &= ~cut
    out, G, eb = state(fl); log("cells where a wall would have stood in a street", int((f0 & ~fl).sum()))
    log("wall cells", int(fl.sum())); W = {}
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            c0, r0 = (tx - TX0) * 256, (tz - TZ0) * 256; m = np.zeros((257, 257), bool); m[:256, :256] = fl[r0:r0 + 256, c0:c0 + 256]; n = nd.binary_dilation(m, [[1, 1, 0], [1, 1, 0], [0, 0, 0]], origin=0); i = np.flatnonzero(m)
            j = np.zeros((257, 257), bool); j |= m; j[1:] |= m[:-1]; j[:, 1:] |= m[:, :-1]; j[1:, 1:] |= m[:-1, :-1]; j = np.flatnonzero(j); W[tx, tz] = dict(w=i, i=j, s=s[r0:r0 + 257, c0:c0 + 257].ravel()[j], g=G[r0:r0 + 257, c0:c0 + 257].ravel()[j])
    return out, W
