"""Streetcar track alignment shared by the drawn rails (build_ground_tiles.py) and the vehicles (tram_routes.mjs).
The map draws curves as chains of 5-15 m chords and lets branches leave at an angle; streetcars on such rails jerk round corners. Here every track becomes one smooth line:
 - segments that run straight on into each other form a chain; the chain is fitted at 1 m stations with the least change of curvature that stays within about 20 cm of the map (circles stay circles)
 - a branch starts on the smoothed main track and leaves it tangentially, as at a real switch.
warp(polyline) carries any line that lies on the mapped track network over to the smoothed network.      python3 tram_lines.py  prints what moved and writes RAW/tram_lines.json"""
import sys
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from common import *
BOUNDS = (-2700, -4800, 3700, 1700); ELL = 4.6; _N = None

def clen(c): return np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
def unit(v): return v / (np.hypot(*v) + 1e-12)
def at(c, L, s): return np.c_[np.interp(s, L, c[:, 0]), np.interp(s, L, c[:, 1])]
def rdp(c, t): import shapely; return shapely.get_coordinates(shapely.simplify(shapely.LineString(c), t))

def chains():
    R = [r for r in roads(BOUNDS, "rail") if r["cls"] == "tram"]; P = []
    for r in R:
        c = np.asarray(r["xz"], float); c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > 1e-3]]
        if len(c) < 2: continue
        # a track that comes back on itself (a loop mapped as one way) is cut in the middle so that both halves can be paired freely
        P.append(c)
    key = lambda p: (round(p[0] * 20), round(p[1] * 20)); ends = {}
    for i, c in enumerate(P):
        for e in (0, 1): ends.setdefault(key(c[-1 if e else 0]), []).append((i, e))
    inner = cKDTree(np.vstack([c[1:-1] for c in P if len(c) > 2])); out = lambda i, e: unit(P[i][-1] - P[i][-2]) if e else unit(P[i][0] - P[i][1]); nxt = {}
    for k, l in ends.items():
        thru = inner.query([k[0] / 20, k[1] / 20])[0] < .06; q = sorted((-float(out(*a) @ out(*b)), a, b) for x, a in enumerate(l) for b in l[x + 1:]); used = set()
        for d, a, b in q[::-1]:
            if d < (.985 if thru else .76): break
            if a in used or b in used: continue
            used |= {a, b}; nxt[a] = b; nxt[b] = a
    seen, C = set(), []
    for i in range(len(P)):
        if i in seen: continue
        a, st = (i, 0), i                              # walk back to the start of the chain
        while a in nxt and nxt[a][0] != st: a = (nxt[a][0], 1 - nxt[a][1])
        c = []; j, e = a
        while j not in seen:
            seen.add(j); q = P[j] if e == 0 else P[j][::-1]; c.append(q if not c else q[1:]); k = nxt.get((j, 1 - e))
            if k is None: break
            j, e = k
        C.append(np.vstack(c))
    return C

def fit(q, fix):
    """q: 1 m stations on the map line. fix: {0 | -1: (point, direction along the line)}. Least squares on third differences, map points as springs that stiffen where the fit strays"""
    n = len(q)
    if n < 6: return q.copy()
    D3 = sp.diags([-1, 3, -3, 1], [0, 1, 2, 3], shape=(n - 3, n)); A3 = (D3.T @ D3) * ELL ** 6; D2 = sp.diags([1, -2, 1], [0, 1, 2], shape=(n - 2, n)); A2 = (D2.T @ D2) * .6; p = q; r = np.ones(n)
    for k in fix: r = np.minimum(r, np.clip((np.arange(n) if k == 0 else np.arange(n)[::-1]) / min(9, n / 3), .02, 1) ** 3)      # the map lets a branch leave at an angle: free to bend near a switch
    w = r.copy()
    for it in range(7):
        W = w.copy(); b = q * W[:, None]
        E = sp.lil_matrix((n, n))
        for k, (pt, u) in fix.items():
            i, j = (0, 1) if k == 0 else (n - 1, n - 2); W[i] += 1e6; b[i] += np.asarray(pt) * 1e6
            W[j] += 1e5; b[j] += (np.asarray(pt) + np.asarray(u) * (1 if k == 0 else -1) * np.hypot(*(q[1] - q[0]))) * 1e5
        p = spl.splu(sp.csc_matrix(A3 + A2 + sp.diags(W))).solve(b); d = np.hypot(*(p - q).T); w = np.clip(w / r * np.clip((d / .16) ** 1.5, .7, 6), 1, 4000) * r
    return p

EXT = []
def head(p):
    """smoothed piece of track in front of a switch that was moved: from the new switch to the map's switch p"""
    for q, k, e, x in EXT:
        if np.hypot(*(q - p)) < .05: c, L, _, sm = network()[k]; n = max(2, int(round(x / L[-1] * (len(sm) - 1)))); return sm[:n] if e == 0 else sm[::-1][:n]
    return None
def network():
    """[(map polyline, its arc length, 1 m stations, smoothed stations)]"""
    global _N
    if _N is not None: return _N
    C = chains(); C.sort(key=lambda c: -clen(c)[-1]); N = []
    Tq = [cKDTree(at(c, clen(c), np.arange(0, clen(c)[-1] + .5, .5))) for c in C]; LS = [clen(c)[-1] for c in C]; B = list(C)
    for k in range(len(C)):                             # a branch that the map lets leave with a corner: the switch moves back along the main track, so that the curve has room to begin
        for e in (0, -1):
            p = C[k][e]; u = unit(C[k][min(3, len(C[k]) - 1)] - p) if e == 0 else unit(C[k][max(-4, -len(C[k]))] - p); best = None
            for m in range(len(C)):
                if m == k or Tq[m].query(p)[0] > .6: continue
                r, s = _seg(C[m], p)
                if r < .2 and (best is None or LS[m] > LS[best[0]]): best = (m, s)
            if best is None: continue
            m, s = best; Lm = clen(C[m]); g = unit(at(C[m], Lm, np.array([min(s + .5, Lm[-1])]))[0] - at(C[m], Lm, np.array([max(s - .5, 0)]))[0]); sg = 1 if g @ u > 0 else -1; a = np.degrees(np.arccos(np.clip(abs(g @ u), -1, 1)))
            if not 9 < a < 50: continue
            x = float(min(8, a / 4, (s if sg > 0 else Lm[-1] - s) - 1.5))
            if x < 1.5: continue
            pre = at(C[m], Lm, s - sg * np.arange(np.ceil(x), 0, -1) * x / np.ceil(x)); B[k] = np.vstack([pre, B[k]]) if e == 0 else np.vstack([B[k], pre[::-1]]); EXT.append((p, k, e, x))
    C = B
    Q = [at(c, clen(c), np.linspace(0, clen(c)[-1], max(3, int(round(clen(c)[-1])) + 1))) for c in C]; T = [cKDTree(q) for q in Q]
    def hosts(k):                                       # which chains do the ends of chain k sit on?
        h = {}
        for e in (0, -1):
            p = C[k][e]; best = None
            for m in range(len(C)):
                d, j = T[m].query(p)
                if m == k:
                    j = np.array(T[m].query_ball_point(p, 1.5)); n = len(Q[m]); j = j[(j > 6) & (j < n - 7)] if len(j) else j
                    if not len(j): continue
                    d = np.hypot(*(Q[m][j] - p).T).min()
                if d > 1.5: continue
                if m == k: best = k if best is None and d < .8 else best; continue
                ls = _seg(C[m], p)
                if ls[0] < .5 and 1e-6 < ls[1]: best = m if best is None or clen(C[m])[-1] > clen(C[best])[-1] else best
            if best is not None: h[e] = best
        return h
    H = [hosts(k) for k in range(len(C))]; done = {}
    def again(k):
        fix = {}
        for e, m in H[k].items():
            if m not in done: continue
            _, s = _seg(C[m], C[k][e])
            if m == k:                                   # a track that starts on itself (a loop)
                n = len(Q[k]); i = 7 + int(np.hypot(*(Q[k][7:n - 7] - C[k][e]).T).argmin()); g = unit(Q[k][i + 1] - Q[k][i - 1]); s = (i + float((C[k][e] - Q[k][i]) @ g)) * clen(C[k])[-1] / (n - 1)
            a, b = move(C[m], done[m], s); u = unit(C[k][min(3, len(C[k]) - 1)] - C[k][0]) if e == 0 else unit(C[k][-1] - C[k][max(-4, -len(C[k]))]); c = b @ u; fix[e] = (a, b * np.sign(c) if abs(c) > .75 else u)
            if abs(c) <= .75: fix[e] = (a, u)
        return fit(Q[k], fix)
    while len(done) < len(C):
        k = next((k for k in range(len(C)) if k not in done and all(m in done or C[m] is C[k] for m in H[k].values())), None)
        if k is None: k = next(k for k in range(len(C)) if k not in done)
        done[k] = again(k)
    for _ in range(3):                                   # rings of tracks that start on each other: go round again until the ends agree
        for k in range(len(C)): done[k] = again(k)
    _N = [(C[k], clen(C[k]), Q[k], done[k]) for k in range(len(C))]; return _N

def _seg(c, p):
    a, d = c[:-1], np.diff(c, axis=0); l2 = (d ** 2).sum(1); t = np.clip(((p - a) * d).sum(1) / l2, 0, 1); r = np.hypot(*(a + d * t[:, None] - p).T); i = int(r.argmin()); L = clen(c); return float(r[i]), float(L[i] + t[i] * np.sqrt(l2[i]))
def move(c, p, s):
    """smoothed position and direction at arc length s of the map line"""
    L = clen(c)[-1]; f = np.clip(s / L * (len(p) - 1), 0, len(p) - 1); i = int(min(f, len(p) - 2)); t = f - i; g = np.gradient(p, axis=0); return p[i] * (1 - t) + p[i + 1] * t, unit(g[i] * (1 - t) + g[i + 1] * t)

_I = None
def _index():
    global _I
    if _I is None:
        N = network(); X, D, K, F = [], [], [], []
        for k, (c, L, q, p) in enumerate(N): u = np.gradient(q, axis=0); X.append(q); D.append(u / np.hypot(*u.T)[:, None]); K.append(np.full(len(q), k)); F.append(np.arange(len(q)))
        _I = cKDTree(np.vstack(X)), np.vstack(D), np.concatenate(K), np.concatenate(F)
    return _I

def warp(line, step=1.0, tol=.012):
    """a polyline on the mapped tracks -> the same way on the smoothed tracks. Returns (points, arc length on the old line at each point); points off the network stay where they are"""
    line = np.asarray(line, float); L = clen(line); s = np.unique(np.r_[np.arange(0, L[-1], step), L]); q = at(line, L, s); d = np.gradient(q, axis=0) if len(q) > 2 else np.repeat([line[-1] - line[0]], len(q), 0); d /= np.hypot(*d.T)[:, None] + 1e-9
    T, D, K, F = _index(); N = network(); out = np.empty_like(q); hit = np.zeros(len(q), bool); cost, back = [], []; cand = []
    for i, p in enumerate(q):                           # which track is it at every station? the choice that jumps least (tracks overlap at switches)
        J = np.array(T.query_ball_point(p, .9), int); c = []
        if len(J):
            J = J[np.abs(D[J] @ d[i]) > .9]
            for k in dict.fromkeys(K[J].tolist()):
                f = np.sort(F[J[K[J] == k]]); sm, u = N[k][3], N[k][2]; n = len(sm) - 1
                for f in np.split(f, np.flatnonzero(np.diff(f) > 6) + 1):      # a long track can pass here twice
                    j = f[np.hypot(*(u[f] - p).T).argmin()]; g = None
                    for a in (max(0, j - 1), min(n - 1, j)):
                        v = u[a + 1] - u[a]; t = np.clip((p - u[a]) @ v / (v @ v), 0, 1); r = np.hypot(*(u[a] + v * t - p))
                        if g is None or r < g[0]: g = (r, a, t)
                    if g[0] < .45: c.append((k, sm[g[1]] * (1 - g[2]) + sm[g[1] + 1] * g[2], g[0], g[1]))
        if not c: c = [(-1, p, .6, 0)]
        un = np.array([x[2] * .5 for x in c])
        # changing over costs what the two tracks lie apart at that place
        if i:
            st = q[i] - q[i - 1]; same = lambda x, y: x[0] == y[0] and abs(x[3] - y[3]) < 7
            tr = np.array([[0 if same(x, y) else .05 + min(((x[1] - next((z[1] for z in c if same(z, y)), y[1] + st)) ** 2).sum() * 150, 30) for y in cand[-1]] for x in c]) + cost[-1]; back.append(tr.argmin(1)); un = un + tr.min(1)
        else: back.append(None)
        cost.append(un); cand.append(c)
    j = int(cost[-1].argmin())
    for i in range(len(q) - 1, -1, -1): out[i] = cand[i][j][1]; hit[i] = cand[i][j][0] >= 0; j = int(back[i][j]) if i else 0
    k = np.r_[True, np.hypot(*np.diff(out, axis=0).T) > .02]; out, s, hit = out[k], s[k], hit[k]
    if tol:
        import shapely; g = shapely.get_coordinates(shapely.simplify(shapely.LineString(out), tol)); m = np.zeros(len(out), bool); j = 0
        for p in g:
            while not (out[j] == p).all(): j += 1
            m[j] = True
        out, s, hit = out[m], s[m], hit[m]
    return out, s, hit


_G = None
def route(a, b, ua, ub, turn=35, pad=60):
    """shortest way along the mapped tracks from a to b that no streetcar would jump at: at every point it bends by less than `turn` degrees. ua, ub: directions of travel at the ends"""
    import heapq
    lo, hi = np.minimum(a, b) - pad, np.maximum(a, b) + pad; P, K, E = [], {}, {}
    def node(p):
        k = (round(p[0] * 20), round(p[1] * 20))
        if k not in K: K[k] = len(P); P.append(p)
        return K[k]
    for r in roads((*lo, *hi), "rail"):
        if r["cls"] != "tram": continue
        c = r["xz"]; n = [node(p) for p in c]
        for i, j in zip(n, n[1:]):
            if i != j: E.setdefault(i, set()).add(j); E.setdefault(j, set()).add(i)
    P = np.array(P); d = lambda i, j: unit(P[j] - P[i]); cs = np.cos(np.radians(turn)); T = int(np.hypot(*(P - b).T).argmin()); s0 = int(np.hypot(*(P - a).T).argmin()); Q = [(0.0, s0, j, None) for j in E[s0] if d(s0, j) @ ua > .8]; best, back = {}, {}
    Q = [(float(np.hypot(*(P[j] - P[s0]))), s0, j, None) for _, s0, j, _ in Q]; heapq.heapify(Q)
    while Q:
        L, i, j, prev = heapq.heappop(Q)
        if (i, j) in back: continue
        back[i, j] = prev
        if j == T and d(i, j) @ ub > .8:
            o, e = [j], (i, j)
            while e: o.append(e[0]); e = back[e]
            return P[o[::-1]]
        for k in E[j]:
            if k != i and (j, k) not in back and d(i, j) @ d(j, k) > cs: heapq.heappush(Q, (L + float(np.hypot(*(P[k] - P[j]))), j, k, (i, j)))
    return None


if __name__ == "__main__":
    N = network(); mv = np.concatenate([np.hypot(*(p - q).T) for _, _, q, p in N]); print("chains", len(N), "km", round(sum(l[-1] for _, l, _, _ in N) / 1000, 1), "moved p50/95/99/max", np.round(np.percentile(mv, [50, 95, 99, 100]), 3))
    def turn(p): u = np.diff(p, axis=0); u = u[np.hypot(*u.T) > .02]; a = np.unwrap(np.arctan2(u[:, 1], u[:, 0])); return np.degrees(np.abs(np.diff(a)))
    a, b = np.concatenate([turn(q) for _, _, q, _ in N if len(q) > 5]), np.concatenate([turn(p) for _, _, _, p in N if len(p) > 5]); print("bend per metre, degrees p99/99.9/max: map", np.round(np.percentile(a, [99, 99.9, 100]), 1), "smoothed", np.round(np.percentile(b, [99, 99.9, 100]), 1))
    w = [(round(float(turn(p).max()), 1), np.round(p[turn(p).argmax() + 1], 0).tolist(), len(p)) for _, _, _, p in N if len(p) > 5]; print(sorted(w)[::-1][:14])
    json.dump([np.round(p, 3).tolist() for _, _, _, p in N], open(RAW / "tram_lines.json", "w"))
