"""Footprint + height field -> stacked volumes with real roofs.  Everything here works in the building's own (u,v) frame."""
import cv2, numpy as np, shapely
from shapely import Polygon, box
from build_buildings_geom import *

K3 = np.ones((3, 3), np.uint8)


def polys(g, amin=0.0):
    return [p for p in shapely.get_parts(shapely.get_parts([g])) if p.geom_type == "Polygon" and p.area > amin]


def biggest(g):
    ps = polys(g); return max(ps, key=lambda p: p.area) if ps else None


def axis_segs(poly):
    """axis-aligned walls of a (u,v) polygon as rows (axis, coord, lo, hi)."""
    out = []
    for r in rings_of(poly):
        a, b = r, np.roll(r, -1, 0); d = np.abs(b - a)
        for i in range(len(a)):
            if d[i, 0] < 0.06 * d[i, 1]: out.append((0, (a[i, 0] + b[i, 0]) / 2, min(a[i, 1], b[i, 1]), max(a[i, 1], b[i, 1])))
            elif d[i, 1] < 0.06 * d[i, 0]: out.append((1, (a[i, 1] + b[i, 1]) / 2, min(a[i, 0], b[i, 0]), max(a[i, 0], b[i, 0])))
    return np.array(out, float).reshape(-1, 4)


class Frame:
    """Local rotated grid over one footprint. H: roof elevation (abs), V: roughness, G: ground."""
    def __init__(s, P, rast, res=None):
        s.th = main_axis(P); c, n = np.cos(s.th), np.sin(s.th); s.c, s.n = c, n; s.o = np.array(P.centroid.coords[0])
        s.P = s.to(P); u0, v0, u1, v1 = s.P.bounds; s.s = res or (0.5 if max(u1 - u0, v1 - v0) < 180 else 1.0); m = 2.0
        s.u0, s.v0 = u0 - m, v0 - m; s.w, s.h = int((u1 - u0 + 2 * m) / s.s) + 1, int((v1 - v0 + 2 * m) / s.s) + 1
        s.G = s.samp(rast.gnd); s.L = s.samp(rast.top); s.V = s.samp(rast.rough); s.C = s.samp(rast.cp, 0.5, True) if rast.cp is not None else None
        s.M = s.mask(s.P); s.uu = s.u0 + (np.arange(s.w) + 0.5) * s.s; s.vv = s.v0 + (np.arange(s.h) + 0.5) * s.s; s.H = s.L; s.crisp = False; s.x0z0 = None

    def samp(s, r, res=1.0, near=False):
        a, x0, z0 = r; return resample(a, x0, z0, res, s.o[0], s.o[1], s.c, s.n, s.u0, s.v0, s.w, s.h, s.s, near)

    def to(s, g): return shapely.transform(g, lambda a: np.column_stack([(a[:, 0] - s.o[0]) * s.c + (a[:, 1] - s.o[1]) * s.n, -(a[:, 0] - s.o[0]) * s.n + (a[:, 1] - s.o[1]) * s.c]))
    def back(s, g): return shapely.transform(g, lambda a: np.column_stack([s.o[0] + a[:, 0] * s.c - a[:, 1] * s.n, s.o[1] + a[:, 0] * s.n + a[:, 1] * s.c]))
    def mask(s, p): return mask(p, s.u0, s.v0, s.w, s.h, s.s) if p.geom_type == "Polygon" else np.any([mask(q, s.u0, s.v0, s.w, s.h, s.s) for q in polys(p)] or [np.zeros((s.h, s.w), bool)], 0)

    def erode(s, m, d):
        k = int(round(d / s.s)); return cv2.erode(m.astype(np.uint8), K3, iterations=k, borderValue=0).astype(bool) if k else m


def vol(poly, z0, z1, rh=0.0, t=0, kind=""):
    return dict(poly=poly, z0=float(z0), z1=float(z1), rh=float(rh), t=t, kind=kind)


def fit(F, m, poly, allow=255, cap=1.5, rboost=False, trees=True):
    """roof model of the region m (bool grid) with the box of poly. -> dict"""
    j, i = np.nonzero(m); n = len(j)
    if n > 420: k = np.linspace(0, n - 1, 420).astype(int); j, i = j[k], i[k]
    h = F.H[j, i].astype(float); ok = ~np.isnan(h); j, i, h = j[ok], i[ok], h[ok]
    if len(h) < 4: return None
    u0, v0, u1, v1 = poly.bounds; a, b = (u1 - u0) / 2, (v1 - v0) / 2; w = 1 / (1 + (F.V[j, i] / 0.8) ** 2) if trees else np.ones(len(h)); w = np.nan_to_num(w.astype(float), nan=0.1) + 0.02
    if min(a, b) < 1.2: allow = 1
    t, e, r, sc, fe, fs, inl = fit_roof(F.uu[i] - (u0 + u1) / 2, F.vv[j] - (v0 + v1) / 2, h, w, a, b, allow, cap)
    if t and r < max(0.75, 0.13 * min(a, b)): t, e, r = 0, fe, 0.0
    return dict(t=t, e=e, r=r, sc=sc, fe=fe, fs=fs, inl=inl, a=a, b=b, n=len(h))


def regular(F, m, parent, segs, crisp):
    """mask of a roof level -> clean polygons inside parent."""
    s = F.s; out = []; P, st = crack(m); par_a = parent.area
    if not len(P): return out
    P = P * s + (F.u0, F.v0); rs = [P[st[k]:st[k + 1]] for k in range(len(st) - 1)]; ar = [0.5 * np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]) for r in rs]
    k = int(np.argmax(ar)); A = ar[k]; tol = (1.05 if A < 80 else 1.6) if crisp else (1.6 if A < 60 else 2.2 if A < 400 else 2.8)
    def ring(r):
        raw = Polygon(r); q, c, f = dejog(r, tol if len(r) >= 6 else 0.0); q = c_to_ring(snap_lines(c, f, segs, 0.9 if crisp else 1.7), f) if len(segs) else q
        best = None; lim = raw.length * (0.45 if crisp else 0.8)
        for g, bias in ((Polygon(q), 0.0), (raw.simplify(0.62 * max(1, 2 * s)), 0.05), (raw.simplify(1.1 * max(1, 2 * s)), 0.03)):      # rectilinear fit, or free polygon for round / diagonal plans
            if g.is_empty or not g.is_valid or g.area < 0.5 * raw.area: continue
            d = g.symmetric_difference(raw).area; c = d / raw.length + 0.022 * len(g.exterior.coords) + bias + (0.5 if d > lim else 0)
            if best is None or c < best[0]: best = (c, g)
        return best[1] if best else shapely.make_valid(raw.simplify(0.5))
    g = ring(rs[k])
    for q in range(len(rs)):
        if ar[q] < 0 and -ar[q] > max(30, 0.05 * A): g = g.difference(ring(rs[q][::-1]))
    if g.area > 0.93 * par_a: return [parent]
    g = shapely.intersection(shapely.make_valid(g), parent); g = shapely.set_precision(g, 0.01)
    return [p for p in polys(g, 6.0)]


def level(F, m, h):
    """lowest significant flat level of the region (absolute y) or None."""
    lo, hi = np.percentile(h, [1, 99]); n = len(h); bins = np.arange(lo - 1, hi + 1.5, 0.5)
    if len(bins) < 4: return float(np.median(h))
    H = np.histogram(h, bins)[0]; W = np.convolve(H, np.ones(4), "same"); need = max(18 / F.s ** 2, 0.06 * n)
    for k in range(len(W)):
        if W[k] < need or (k + 1 < len(W) and W[k + 1] > W[k]): continue
        z = float(np.median(h[np.abs(h - (bins[k] + 0.0)) < 1.3])) if (np.abs(h - bins[k]) < 1.3).any() else bins[k]
        q = m & (np.abs(F.H - z) < 1.1); q = cv2.morphologyEx(q.astype(np.uint8), cv2.MORPH_OPEN, K3 if F.s > 0.7 else np.ones((5, 5), np.uint8))
        if q.sum() >= 0.6 * need: return float(np.median(F.H[q.astype(bool)]))
    return None


def stack(F, m, poly, z0, out, depth=0, amin=10.0, cap=24, sloped=True):
    """recursive: emit the volume for region m / poly starting at z0, then everything standing on it."""
    if len(out) >= cap: return
    e = F.erode(m, 1.0 if not F.crisp else 0.5); e = e if e.sum() * F.s ** 2 > 6 else m; h = F.H[e]; h = h[~np.isnan(h)]
    if len(h) < 4: return
    p5, p50, p95 = np.percentile(h, [6, 50, 94]); A = poly.area; top = None
    if p95 - p5 < 1.3: out.append(vol(poly, z0, p50, kind="flat")); return
    if sloped and min(poly.bounds[2] - poly.bounds[0], poly.bounds[3] - poly.bounds[1]) > 3:
        r = fit(F, e, poly, cap=1.5, trees=not F.crisp)
        if r and r["t"] and r["inl"] > 0.70 and r["r"] > max(1.0, 0.2 * min(r["a"], r["b"])) and A < 9000 and r["sc"] < 0.55:
            out.append(vol(poly, z0, r["e"], r["r"], r["t"], kind="roof")); u0, v0, u1, v1 = poly.bounds; UU, VV = np.meshgrid(F.uu - (u0 + u1) / 2, F.vv - (v0 + v1) / 2)
            S = np.vectorize(lambda u, v: shape_fn(r["t"], u, v, r["a"], r["b"]))(UU[::1], VV[::1]) if False else unit(r["t"], UU, VV, r["a"], r["b"]); top = r["e"] + r["r"] * S; L = r["e"]
    if top is None:
        L = level(F, e, h)
        if L is None: L = float(np.percentile(h, 35))
    up = m & (F.H > (top if top is not None else L) + (1.7 if top is None else 2.6))
    k = 3 if F.s > 0.7 else 5; up = cv2.morphologyEx(up.astype(np.uint8), cv2.MORPH_OPEN, np.ones((k, k) if not F.crisp else (3, 3), np.uint8)); n, lab, stt, _ = cv2.connectedComponentsWithStats(up, connectivity=4); ch = []
    for q in range(1, n):
        a = stt[q, cv2.CC_STAT_AREA] * F.s ** 2
        if a < amin: continue
        c = lab == q; ce = F.erode(c, 0.5); hh = F.H[ce if ce.any() else c]; lo = float(np.percentile(hh, 15)); veg = float(np.median(F.V[c]))
        if not F.crisp and veg > 1.05 and lo - z0 < 25 and np.percentile(hh, 90) - np.percentile(hh, 10) > 1.5 and lo - F.ground < 24: continue      # tree over a low roof
        ch.append((a, lo, c))
    ch.sort(key=lambda c: -c[0])
    if top is None:
        if ch and ch[0][0] > 0.9 * A and depth < 8:                       # the low level is only a rim: skip it
            return stack(F, m & (F.H > L + 1.7), poly, z0, out, depth + 1, amin, cap, sloped)
        out.append(vol(poly, z0, L, kind="flat"))
    if depth > 7: return
    segs = axis_segs(poly)
    for a, lo, c in ch[:16]:
        t = (L + lo) / 2 if top is None else lo - 1.3
        if lo - L > 4: c = cv2.dilate(c.astype(np.uint8), K3, iterations=2).astype(bool) & m & (F.H > t)
        for p in regular(F, c, poly, segs, F.crisp):
            if p.area < amin * 0.8: continue
            stack(F, c & F.mask(p) if p is not poly else c, p, L if top is None else r["e"], out, depth + 1, amin, cap, sloped)


def unit(t, u, v, a, b):
    if t == 1: s = 1 - abs(v) / b
    elif t == 2: s = 1 - abs(u) / a
    elif t == 3: s = np.minimum(a - abs(u), b - abs(v)) / min(a, b)
    elif t == 4: s = (v + b) / (2 * b)
    elif t == 5: s = (b - v) / (2 * b)
    elif t == 6: s = (u + a) / (2 * a)
    elif t == 7: s = (a - u) / (2 * a)
    else: s = np.zeros_like(u)
    return np.clip(s, 0, 1)


def render(F, vols):
    """volumes back to a height grid (max of tops)."""
    o = np.full((F.h, F.w), -1e9, np.float32)
    for v in vols:
        m = F.mask(v["poly"])
        if v["rh"] > 0: u0, v0, u1, v1 = v["poly"].bounds; U, W = np.meshgrid(F.uu - (u0 + u1) / 2, F.vv - (v0 + v1) / 2); z = v["z1"] + v["rh"] * unit(v["t"], U, W, (u1 - u0) / 2, (v1 - v0) / 2)
        else: z = v["z1"]
        o = np.where(m, np.maximum(o, z), o)
    return o


def small(F, m, poly, base, z0, house=True, depth=0, touch=0):
    """houses and other small buildings: one roof, or a split where a lower addition / porch meets the main body. -> vols"""
    e = F.erode(m, 1.0); e = e if e.sum() * F.s ** 2 > 10 else (F.erode(m, 0.5) if F.erode(m, 0.5).sum() > 12 else m); allow = 0b1111 | (0b11110000 if touch else 0)
    r = fit(F, e, poly, allow)
    if r is None: return None
    if depth < 2:
        best = None; W = 1 / (1 + (np.nan_to_num(F.V, nan=2) / 0.8) ** 2)
        for ax in (0, 1):
            cc = F.uu if ax == 0 else F.vv; idx = np.flatnonzero(e.any(axis=ax)); 
            if len(idx) * F.s < 5: continue
            med = np.array([np.nanmedian(F.H[e[:, q], q] if ax == 0 else F.H[q, e[q]]) for q in idx]); cnt = np.array([(e[:, q] if ax == 0 else e[q]).sum() for q in idx], float)
            med = np.nan_to_num(med, nan=base)
            k0 = max(2, int(2.0 / F.s))
            for q in range(k0, len(idx) - k0 + 1):
                a, b = np.median(med[:q]), np.median(med[q:])
                if abs(a - b) < 1.9: continue
                er = (np.minimum(abs(med[:q] - a), 3) * cnt[:q]).sum() + (np.minimum(abs(med[q:] - b), 3) * cnt[q:]).sum(); er /= cnt.sum()
                if best is None or er < best[0]: best = (er, ax, (cc[idx[q - 1]] + cc[idx[q]]) / 2 if q < len(idx) else cc[idx[-1]], a, b)
        if best and r["sc"] > 0.22:
            er, ax, c, a, b = best; V = np.concatenate(rings_of(poly))[:, ax]; k = np.argmin(abs(V - c)); lo, hi = poly.bounds[ax], poly.bounds[ax + 2]
            if abs(V[k] - c) < 1.4 and lo + 1.2 < V[k] < hi - 1.2: c = float(V[k])
            B = poly.bounds; h1 = box(B[0] - 1, B[1] - 1, c, B[3] + 1) if ax == 0 else box(B[0] - 1, B[1] - 1, B[2] + 1, c); p1, p2 = biggest(poly.intersection(h1)), biggest(poly.difference(h1))
            if p1 is not None and p2 is not None and min(p1.area, p2.area) > 5 and p1.area + p2.area > 0.93 * poly.area:
                g = (F.uu < c)[None, :] if ax == 0 else (F.vv < c)[:, None]; m1, m2 = m & g, m & ~g; r1, r2 = fit(F, F.erode(m1, .5) if F.erode(m1, .5).sum() > 8 else m1, p1, allow), fit(F, F.erode(m2, .5) if F.erode(m2, .5).sum() > 8 else m2, p2, allow)
                if r1 and r2:
                    sc = (r1["sc"] * p1.area + r2["sc"] * p2.area) / (p1.area + p2.area); t1, t2 = r1["e"] + r1["r"] * 0.5, r2["e"] + r2["r"] * 0.5
                    if sc < 0.74 * r["sc"] and abs(t1 - t2) > 1.6:
                        v1, v2 = small(F, m1, p1, base, z0, house, depth + 1, touch), small(F, m2, p2, base, z0, house, depth + 1, touch)
                        if v1 and v2: return v1 + v2
    return [vol(poly, z0, r["e"], r["r"], r["t"], kind="roof" if r["t"] else "flat") | dict(sc=r["sc"], inl=r["inl"])]
