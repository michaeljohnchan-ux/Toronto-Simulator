"""Numba geometry kernels for the building pipeline: scanline masks and robust roof-model fits on the 1 m lidar."""
import numpy as np
from numba import njit


@njit(cache=True)
def fill(xy, starts, x0, z0, w, h, s):
    """even-odd scanline mask of rings (N,2 float, ring starts) sampled at cell centres; s = cell size."""
    m = np.zeros((h, w), np.uint8); buf = np.empty(len(xy) + 4)
    for r in range(h):
        z = z0 + (r + 0.5) * s; k = 0
        for q in range(len(starts) - 1):
            a, b = starts[q], starts[q + 1]; j = b - 1
            for i in range(a, b):
                z1, z2 = xy[j, 1], xy[i, 1]
                if (z1 > z) != (z2 > z): buf[k] = xy[j, 0] + (z - z1) / (z2 - z1) * (xy[i, 0] - xy[j, 0]); k += 1
                j = i
        c = np.sort(buf[:k])
        for p in range(0, k - 1, 2):
            i0 = max(0, int(np.ceil((c[p] - x0) / s - 0.5))); i1 = min(w - 1, int(np.floor((c[p + 1] - x0) / s - 0.5)))
            for i in range(i0, i1 + 1): m[r, i] = 1
    return m


def rings_of(poly):
    return [np.asarray(poly.exterior.coords)[:-1, :2]] + [np.asarray(i.coords)[:-1, :2] for i in poly.interiors]


def flat(rs):
    return np.concatenate(rs), np.cumsum([0] + [len(r) for r in rs]).astype(np.int64)


def mask(poly, x0, z0, w, h, s=1.0):
    xy, st = flat(rings_of(poly)); return fill(xy, st, float(x0), float(z0), w, h, float(s)).astype(bool)


def main_axis(poly):
    """dominant wall direction (radians, 0..pi/2) by length-weighted 4-fold circular mean + refinement on the longest edges."""
    r = np.asarray(poly.exterior.coords)[:, :2]; d = np.diff(r, axis=0); l = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 1], d[:, 0]) * 4
    if l.sum() == 0: return 0.0
    best, bs = 0.0, -1
    for k in np.argsort(-l)[:6]:
        w = np.maximum(0, np.cos(a - a[k]) - 0.9) * l; s = w.sum()
        if s > bs: bs, best = s, np.arctan2((np.sin(a) * w).sum(), (np.cos(a) * w).sum())
    return (best / 4) % (np.pi / 2)


@njit(cache=True)
def resample(a, ax, az, res, cx, cz, c, sn, u0, v0, w, h, s, near):
    """samples of raster a (cell centres at ax+(i+.5)*res) on a rotated grid: world = centre + u*(c,sn) + v*(-sn,c). near: nearest instead of bilinear."""
    o = np.empty((h, w), np.float32); H, W = a.shape
    for r in range(h):
        v = v0 + (r + 0.5) * s
        for q in range(w):
            u = u0 + (q + 0.5) * s; x = (cx + u * c - v * sn - ax) / res - 0.5; z = (cz + u * sn + v * c - az) / res - 0.5
            if near: x = np.floor(x + 0.5); z = np.floor(z + 0.5)
            i, j = int(np.floor(x)), int(np.floor(z))
            if i < 0 or j < 0 or i >= W - 1 or j >= H - 1: o[r, q] = np.nan; continue
            f, g = x - i, z - j
            o[r, q] = a[j, i] if near else (a[j, i] * (1 - f) + a[j, i + 1] * f) * (1 - g) + (a[j + 1, i] * (1 - f) + a[j + 1, i + 1] * f) * g
    return o


@njit(cache=True)
def shape_fn(t, u, v, a, b):
    """unit roof height (0 at the eaves, 1 at the ridge) on a box |u|<=a, |v|<=b. t: 0 flat, 1/2 gable ridge along u/v, 3 hip, 4..7 skillion rising to +v,-v,+u,-u"""
    if t == 1: return max(0.0, 1 - abs(v) / b)
    if t == 2: return max(0.0, 1 - abs(u) / a)
    if t == 3:
        m = min(a, b); return max(0.0, min(1.0, min((a - abs(u)) / m, (b - abs(v)) / m)))
    if t == 4: return min(1.0, max(0.0, (v + b) / (2 * b)))
    if t == 5: return min(1.0, max(0.0, (b - v) / (2 * b)))
    if t == 6: return min(1.0, max(0.0, (u + a) / (2 * a)))
    if t == 7: return min(1.0, max(0.0, (a - u) / (2 * a)))
    return 0.0


@njit(cache=True)
def wmedian(x, w, q):
    o = np.argsort(x); t = w.sum() * q; s = 0.0
    for k in o:
        s += w[k]
        if s >= t: return x[k]
    return x[o[-1]]


@njit(cache=True)
def fit_roof(u, v, h, w, a, b, allow, cap, flatk=0.86):
    """robust fit h = e + r*shape(u,v). allow: bitmask of shapes. returns (type, eaves, rise, score, flat eaves, flat score, inlier fraction)"""
    n = len(h); s = np.empty(n); y = np.empty(n); W = w.sum(); bt, be, br, bsc = 0, 0.0, 0.0, 1e9; fe = 0.0; fs = 1e9
    for t in range(8):
        if not (allow >> t) & 1: continue
        for k in range(n): s[k] = shape_fn(t, u[k], v[k], a, b)
        tb, te, tr = 1e9, 0.0, 0.0
        run = b if t == 1 else (a if t == 2 else (min(a, b) if t == 3 else (2 * b if t in (4, 5) else 2 * a)))
        rmax = 0.0 if t == 0 else min(9.0 if min(a, b) < 12 else 16.0, run * 1.45); r = 0.0 if t == 0 else 0.7; dr = max(0.35, rmax / 22)
        while r <= rmax + 1e-6:
            for k in range(n): y[k] = h[k] - r * s[k]
            e = wmedian(y, w, 0.47); sc = 0.0
            for k in range(n): sc += w[k] * min(abs(y[k] - e), cap)
            sc /= W
            if sc < tb: tb, te, tr = sc, e, r
            r += dr
        if t == 0: fe, fs = te, tb; bt, be, br, bsc = 0, te, 0.0, tb * flatk - 0.015 * (flatk < 1); continue
        if tr > 0:                                   # least squares polish on the inliers
            for _ in range(2):
                sw = sx = sy = sxx = sxy = 0.0
                for k in range(n):
                    if abs(h[k] - te - tr * s[k]) < cap * 0.7:
                        q = w[k]; sw += q; sx += q * s[k]; sy += q * h[k]; sxx += q * s[k] * s[k]; sxy += q * s[k] * h[k]
                det = sw * sxx - sx * sx
                if det < 1e-6 or sw < 3: break
                r2 = (sw * sxy - sx * sy) / det; e2 = (sy - r2 * sx) / sw
                if r2 < 0.5 or r2 > rmax * 1.1: break
                sc = 0.0
                for k in range(n): sc += w[k] * min(abs(h[k] - e2 - r2 * s[k]), cap)
                sc /= W
                if sc < tb: tb, te, tr = sc, e2, r2
        pen = 1.0 if t in (1, 2, 3) else 1.06
        if tb * pen < bsc: bt, be, br, bsc = t, te, tr, tb * pen
    inl = 0.0
    for k in range(n): inl += w[k] * (abs(h[k] - be - br * shape_fn(bt, u[k], v[k], a, b)) < 0.55)
    return bt, be, br, bsc, fe, fs, inl / W


@njit(cache=True)
def crack(m):
    """outlines of a boolean mask on cell borders -> (K,2) int corners (col,row) at the turns, and ring starts. x*z'-x'*z > 0 for outer rings, < 0 for holes."""
    H, W = m.shape; M = np.zeros((H + 2, W + 2), np.uint8); M[1:-1, 1:-1] = m; seen = np.zeros((H + 1, W + 1), np.uint8); pts = [(0, 0)]; st = [0]; pts.pop()
    DR = (0, 1, 0, -1); DC = (1, 0, -1, 0)              # E, S, W, N
    AL = ((0, 1), (1, 1), (1, 0), (0, 0)); AR = ((1, 1), (1, 0), (0, 0), (0, 1))      # cells ahead-left / ahead-right of corner (y,x) in padded M
    for r in range(H):
        for c in range(W):
            if M[r + 1, c + 1] and not M[r, c + 1] and not seen[r, c]:
                y, x, d = r, c, 0; first = True
                while True:
                    if d == 0: seen[y, x] = 1
                    y += DR[d]; x += DC[d]
                    L = M[y + AL[d][0], x + AL[d][1]]; R = M[y + AR[d][0], x + AR[d][1]]
                    nd = d if (R and not L) else ((d + 3) % 4 if (L and R) else (d + 1) % 4)
                    if nd != d: pts.append((x, y))
                    d = nd
                    if y == r and x == c and d == 0: break
                st.append(len(pts))
    P = np.empty((len(pts), 2))
    for i in range(len(pts)): P[i, 0] = pts[i][0]; P[i, 1] = pts[i][1]
    return P, np.array(st)


@njit(cache=True)
def dejog(p, tol):
    """drop jogs, spikes and notches shorter than tol from an axis-aligned ring. Works on the alternating edge LINES: removing edge i merges lines i-1 and i+1 at their length-weighted mean."""
    n = len(p); f = 0 if p[0, 0] == p[1, 0] else 1       # edge 0 (p0->p1) vertical: line = x
    c = [p[i, (i + f) % 2] for i in range(n)]
    while len(c) > 4:
        n = len(c); bi, bl = -1, tol
        for i in range(n):
            l = abs(c[(i + 1) % n] - c[i - 1])
            if l < bl: bl, bi = l, i
        if bi < 0: break
        i = bi; w0, w1 = abs(c[i] - c[i - 2]), abs(c[(i + 2) % n] - c[i]); m = (c[i - 1] * w0 + c[(i + 1) % n] * w1) / (w0 + w1) if w0 + w1 > 0 else c[i - 1]
        c[i - 1] = m
        if i == n - 1: c.pop(n - 1); c.pop(0); f ^= 1     # removing line 0 shifts the parity
        else: c.pop(i + 1); c.pop(i)
    return c_to_ring(np.array(c), f), np.array(c), f


@njit(cache=True)
def c_to_ring(c, f):
    """edge lines (line i is x=const when (i+f)%2==0) -> vertices: vertex i joins edge i-1 and edge i."""
    n = len(c); o = np.empty((n, 2))
    for i in range(n):
        a = (i + f) % 2; o[i, a] = c[i]; o[i, 1 - a] = c[i - 1]
    return o


@njit(cache=True)
def snap_lines(c, f, segs, tol):
    """move each edge line onto the closest parallel parent wall (rows: axis 0/1, coord, lo, hi) within tol when they overlap."""
    n = len(c); o = c.copy()
    for i in range(n):
        a = (i + f) % 2; lo, hi = min(c[i - 1], c[(i + 1) % n]), max(c[i - 1], c[(i + 1) % n]); best = tol
        for k in range(len(segs)):
            if segs[k, 0] != a: continue
            ov = min(hi, segs[k, 3]) - max(lo, segs[k, 2])
            if ov > 0.35 * (hi - lo) and abs(segs[k, 1] - c[i]) < best: best = abs(segs[k, 1] - c[i]); o[i] = segs[k, 1]
    return o


@njit(cache=True)
def rough(a):
    """second-derivative magnitude, 3x3 mean: ~0.4 on roofs, > 1 in tree crowns."""
    H, W = a.shape; r = np.zeros((H, W), np.float32); o = np.zeros((H, W), np.float32)
    for j in range(1, H - 1):
        for i in range(1, W - 1):
            xx = a[j, i - 1] - 2 * a[j, i] + a[j, i + 1]; zz = a[j - 1, i] - 2 * a[j, i] + a[j + 1, i]; xz = (a[j - 1, i - 1] - a[j - 1, i + 1] - a[j + 1, i - 1] + a[j + 1, i + 1]) / 4; v = np.sqrt(xx * xx + zz * zz + 2 * xz * xz); r[j, i] = 4.0 if not v < 4 else v
    for j in range(1, H - 1):
        for i in range(1, W - 1): o[j, i] = r[j - 1:j + 2, i - 1:i + 2].mean()
    return o


@njit(cache=True)
def best_step(H, e, base, s):
    """best two-level split of a height grid along u (axis 0) or v (axis 1): (error, axis, index of the first cell of side 2, level 1, level 2, first index). error 1e9 = none"""
    b0 = (1e9, 0, 0, 0.0, 0.0); h, w = H.shape; buf = np.empty(max(h, w)); k0 = max(2, int(2.0 / s))
    for ax in range(2):
        N = w if ax == 0 else h; med = np.empty(N); cnt = np.empty(N); idx = np.empty(N, np.int64); n = 0
        for q in range(N):
            k = 0
            for r in range(h if ax == 0 else w):
                y, x = (r, q) if ax == 0 else (q, r)
                if e[y, x] and H[y, x] == H[y, x]: buf[k] = H[y, x]; k += 1
            if k: med[n] = np.median(buf[:k]); cnt[n] = k; idx[n] = q; n += 1
        if n * s < 5: continue
        tot = cnt[:n].sum()
        for q in range(k0, n - k0 + 1):
            a, b = np.median(med[:q]), np.median(med[q:n])
            if abs(a - b) < 1.9: continue
            er = 0.0
            for i in range(n): er += min(abs(med[i] - (a if i < q else b)), 3.0) * cnt[i]
            er /= tot
            if er < b0[0]: b0 = (er, ax, int(idx[min(q, n - 1)]), a, b)
    return b0
