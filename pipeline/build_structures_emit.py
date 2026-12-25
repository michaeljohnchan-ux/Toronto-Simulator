"""Stage 2 of build_structures.py: strips -> per-tile binaries (see src/modules/structures/build.js for the reader)."""
import math, pickle, re, sys, time
from collections import defaultdict
import numpy as np, pyarrow.compute as pc, shapely
from scipy.spatial import cKDTree
from shapely.strtree import STRtree
from common import *
from fix_underpasses import MOTOR, FOOT, orig_dtm
import fix_underpasses as fu
sample = lambda *a, **k: np.nan_to_num(fu.sample(*a, **k))
from build_structures import KIND, THICK, SPACING, OUT, E_SHARED, E_FREE, E_GRADE
t0 = time.time(); tick = lambda *a: print(*a, f"[{time.time() - t0:.0f}s]", flush=True)
XQ, YQ = 50.0, 100.0                              # x,z: u16 (v + 128) * 50 ; y: i16 cm
T_ = lambda x, z: (int(math.floor(x / TILE)), int(math.floor(z / TILE)))


def rdp(c, tol, maxgap):
    """indices kept by Douglas-Peucker in 3D (c = x,z,y*w) with a maximum station gap"""
    n = len(c); keep = np.zeros(n, bool); keep[[0, -1]] = True; st = [(0, n - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = c[b] - c[a]; l = np.hypot(d[0], d[1]); p = c[a + 1:b] - c[a]
        t = (p[:, :2] @ d[:2]) / max(l * l, 1e-9); e = np.abs(p - np.outer(t, d)).max(1); k = int(np.argmax(e)); m = a + 1 + k
        if e[k] > tol or l > maxgap: 
            if e[k] <= tol: m = (a + b) // 2
            keep[m] = True; st += [(a, m), (m, b)]
    return np.flatnonzero(keep)


class Tiles(dict):
    def __missing__(self, k): self[k] = v = defaultdict(list); return v


def main():
    S = pickle.load(open(RAW / "structures_stage1.pkl", "rb")); S.update({k: np.nan_to_num(S[k]) for k in ("Y", "ye", "g", "gmin", "ext", "Tn", "N")}); g_ = S; runs, I, P, Y, E, O = g_["runs"], g_["I"], g_["P"], g_["Y"], g_["E"], g_["O"]; kind, base, Tn, N_, ext, edge, ye, gmin, keep, W, joint, ends, sg, holes, dest = (g_[k] for k in ("kind", "base", "Tn", "N", "ext", "edge", "ye", "gmin", "keep", "W", "joint", "ends", "sg", "holes", "dest"))
    gc_ = g_["g"]; nr = len(runs); T = Tiles(); names = defaultdict(dict); tick("stage 1", nr)
    ang = np.arctan2(Tn[:, 1], Tn[:, 0])
    # ------------------------------------------------------------ strips
    far = defaultdict(list)
    for i in range(nr):
        if not keep[i]: continue
        s = np.arange(I[i], I[i + 1]); k = int(kind[i]); deck = E[s].any()
        c = np.c_[P[s], Y[s] * .8, ext[s] * (.35 if deck else 0), np.r_[0, np.cumsum(np.abs(np.diff(edge[s].sum(1).astype(int))))] * 9 * deck]
        idx = s[rdp(c, .035 if deck else .06, 17 if deck else 26)]; r = runs[i]
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(P[s], axis=0).T))][idx - s[0]]
        a = 0
        while a < len(idx) - 1:                 # chunks of <= 160 m so tiles stay local
            b = a + 1
            while b < len(idx) - 1 and L[b] - L[a] < 130: b += 1
            q = idx[a:b + 1]; m = P[q].mean(0); t = T_(*m); tile = T[t]; ox, oz = t[0] * TILE, t[1] * TILE
            tile["rk"].append(k); tile["rb"].append(int(base[i])); tile["rn"].append(len(q)); tile["rw"].append(int(round(r["w"] * 10))); tile["rl"].append(r["lanes"]); tile["ro"].append(r["ow"]); tile["rd"].append(int(L[a]) & 0xffff); tile["rf"].append((a == 0 and (i) not in joint) | ((b == len(idx) - 1 and (i + nr) not in joint) << 1) | ((r["sub"] == "link") << 2) | ((r["cls"] in ("motorway",)) << 3))
            tile["sx"] += list(np.round((P[q, 0] - ox + 128) * XQ)); tile["sz"] += list(np.round((P[q, 1] - oz + 128) * XQ)); tile["sy"] += list(np.round(Y[q] * YQ)); tile["sa"] += list(np.round(ang[q] / math.pi * 32767))
            tile["sl"] += list(np.round(ext[q, 0] * 10)); tile["sr"] += list(np.round(ext[q, 1] * 10)); tile["dl"] += list(np.clip(np.round((ye[q, 0] - Y[q]) * 50), -127, 127)); tile["dr"] += list(np.clip(np.round((ye[q, 1] - Y[q]) * 50), -127, 127))
            tile["se"] += list(edge[q, 0] | edge[q, 1] << 2 | E[q].astype(int) << 4); tile["sg"] += list(np.round(np.clip(gmin[q], -20, 320) * YQ)); a = b
        if deck and k not in (5, 6, 9, 8) and (k != 4 or L[-1] > 60):
            q = s[rdp(np.c_[P[s], Y[s]], .6, 90)]; f = far[(math.floor(P[q, 0].mean() / 4096), math.floor(P[q, 1].mean() / 4096))]; f.append((k, q, r))
    tick("strips")
    # ------------------------------------------------------------ bents
    low = [r for r in roads() if r["subtype"] == "road" and r["cls"] in MOTOR | {"service"} and len(r["xz"]) > 1 and not r["bridge"].all() and not r["tunnel"].all()]
    lowg = np.array([shapely.LineString(r["xz"]) for r in low], dtype=object); loww = np.array([r["width"] / 2 + .9 for r in low]); lt = STRtree(lowg)
    rl = [i for i in range(nr) if base[i] in (5, 6)]; rlg = np.array([shapely.LineString(P[I[i]:I[i + 1]]) for i in rl], dtype=object); rlt = STRtree(rlg); tick("obstacles")
    def blocked(x, z, y):
        p = shapely.Point(x, z); n = 0
        for j in lt.query(p.buffer(12)):
            if lowg[j].distance(p) < loww[j]:
                r = low[j]; k = int(np.argmin(np.hypot(*(r["xz"] - [x, z]).T)))
                if r["y"][k] < y - 3 and not r["bridge"][k]: n += 1
        for j in rlt.query(p.buffer(3)):
            if rlg[j].distance(p) < 2.9:
                i = rl[j]; k = I[i] + int(np.argmin(np.hypot(*(P[I[i]:I[i + 1]] - [x, z]).T)))
                if Y[k] < y - 3.5: n += 1
        return n
    A = np.arange(len(P) - 1); A = A[(O[A] == O[A + 1]) & keep[O[A]] & (E[A] | E[A + 1])]; segt = STRtree(shapely.linestrings(np.stack([P[A], P[A + 1]], 1))); bents = []; bt = defaultdict(list)
    def interval(i, k, lat0):
        """full deck interval across neighbouring strips at station k: (left, right) offsets along N"""
        L, R = ext[k, 0], ext[k, 1]; p, n = P[k], N_[k]
        for sd in (0, 1):
            far_, kk, sgn = (R if sd else L), k, 1 if sd else -1; so = sd
            for _ in range(5):
                if edge[kk, so] != E_SHARED: break
                q = p + n * sgn * (far_ + 1.0); best = None
                for j in segt.query(shapely.Point(*q).buffer(.5)):
                    for m in (A[j], A[j] + 1):
                        if O[m] in used or abs(Y[m] - Y[k]) > 2.2: continue
                        d = np.hypot(*(P[m] - q)); best = (d, m) if best is None or d < best[0] else best
                if best is None:
                    c = segt.query(shapely.Point(*q).buffer(9))
                    for j in c:
                        m = A[j]
                        if O[m] == O[kk] or O[m] in used or abs(Y[m] - Y[k]) > 2.2: continue
                        d = np.hypot(*(P[m] - q)); best = (d, m) if best is None or d < best[0] else best
                if best is None: break
                m = best[1]; used.add(O[m]); same = N_[m] @ n * sgn > 0; so = 1 if same else 0; far_ = abs((P[m] - p) @ n) + ext[m, so]; kk = m
            if sd: R = far_
            else: L = far_
        return min(L, 40), min(R, 40)
    done = np.zeros(nr, bool)
    for i0 in sorted(range(nr), key=lambda i: -(I[i + 1] - I[i])):
        if done[i0] or not keep[i0] or base[i0] in (6, 8) or kind[i0] in (9, 10, 11, 13, 14, 15, 16, 20, 21) or not E[I[i0]:I[i0 + 1]].any(): continue
        # walk back to the start of the chain, then forward
        i, e = i0, 0; seen = {i0}
        while True:
            j = joint.get(i if e == 0 else i + nr)
            if j is None: break
            q = j % nr; 
            if q in seen or kind[q] != kind[i0]: break
            seen.add(q); i = q; e = 1 if j < nr else 0
        carry = 0.0; e = 1 - e if False else e; chain = set()
        while i is not None and i not in chain and not done[i]:
            chain.add(i); done[i] = True; s = np.arange(I[i], I[i + 1]); s = s if e == 0 else s[::-1]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(P[s], axis=0).T))]
            sp = SPACING.get(int(kind[i]), 26); at = sp * .55 - carry if carry == 0 else sp - carry; pos = at; last = None
            while pos < L[-1]:
                for shift in (0, 3, -3, 6, -6, 9, -9):
                    u = pos + shift
                    if not 0 <= u <= L[-1]: continue
                    j = min(max(int(np.searchsorted(L, u)), 1), len(s) - 1); f = (u - L[j - 1]) / max(L[j] - L[j - 1], 1e-6); a, b = s[j - 1], s[j]; k = b if f > .5 else a
                    p = P[a] * (1 - f) + P[b] * f; y = Y[a] * (1 - f) + Y[b] * f; clear = y - THICK[int(kind[i])] - gmin[k]
                    if not E[k] or clear < 1.6: ok = None; break
                    used = {i}; lf, rt = interval(i, k, 0); n = N_[k]; wd = lf + rt; ctr = p + n * (rt - lf) / 2
                    if any(abs((ctr - np.array(q[:2])) @ Tn[k]) < sp * .6 and abs((ctr - np.array(q[:2])) @ n) < (wd + q[3]) / 2 and abs(q[2] - y) < 2.5 for q in bt[T_(*ctr)] + bt[T_(ctr[0] + 20, ctr[1])] + bt[T_(ctr[0], ctr[1] + 20)] + bt[T_(ctr[0] - 20, ctr[1])] + bt[T_(ctr[0], ctr[1] - 20)]): ok = None; break
                    kd = int(kind[i]); fr = [0] if wd < 6 else [-.23, .23] if wd < 34 else [-.36, -.12, .12, .36]
                    if kd == 3: fr = [0] if wd < 5 else list(np.linspace(-.42, .42, max(2, int(wd / 4.2))))
                    if kd in (0, 2, 12, 17): fr = [0] if wd < 6 else [-.25, .25] if wd < 15 else list(np.linspace(-.38, .38, max(3, int(wd / 6.5))))
                    cols = []; bad = 0
                    for x in fr:
                        for dv in (0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6):
                            c = ctr + n * (x * wd + dv)
                            if abs(x * wd + dv) < wd / 2 - .3 and not blocked(c[0], c[1], y): cols.append(x * wd + dv); break
                        else: bad += 1
                    ok = (bad, shift, ctr, y, wd, cols, k)
                    if not bad: break
                else: pass
                if ok and ok[5]:
                    _, sh, ctr, y, wd, cols, k = ok; bents.append((ctr[0], ctr[1], y, wd, ang[k], int(kind[i]), cols)); bt[T_(*ctr)].append((ctr[0], ctr[1], y, wd))
                pos += sp
            carry = L[-1] - (pos - sp); j = joint.get(i + nr if e == 0 else i)
            if j is None: break
            q = j % nr
            if kind[q] != kind[i0]: break
            e = 0 if j < nr else 1; i = q
    pts = np.array([[b[0] - math.sin(b[4]) * c, b[1] + math.cos(b[4]) * c] for b in bents for c in b[6]]); gy = sample(pts, lambda *b: np.nan_to_num(raster("dtm", *b))); j = 0
    for x, z, y, wd, a, k, cols in bents:
        t = T_(x, z); q = T[t]; q["bx"].append(round((x - t[0] * TILE + 128) * XQ)); q["bz"].append(round((z - t[1] * TILE + 128) * XQ)); q["by"].append(round(y * YQ)); q["bw"].append(round(wd * 10)); q["ba"].append(round(a / math.pi * 32767)); q["bk"].append(k); q["bn"].append(len(cols))
        for c in cols: q["cv"].append(round(c * 50)); q["cg"].append(round(float(gy[j]) * YQ)); j += 1
    tick("bents", len(bents), "columns", len(pts))
    # ------------------------------------------------------------ underpass walls, columns and leftover lids
    decks = [shapely.Polygon(np.r_[P[s] - N_[s] * ext[s, :1], (P[s] + N_[s] * ext[s, 1:])[::-1]]).buffer(0.05) for i in range(nr) if keep[i] and E[I[i]:I[i + 1]].any() for s in [np.arange(I[i], I[i + 1])]]; dt = STRtree(decks); H = [r for r in low]; nw = 0
    for h in holes:
        d = shapely.get_coordinates(shapely.segmentize(h.exterior, 3.0)); m = (d[1:] + d[:-1]) / 2; e = d[1:] - d[:-1]; ln = np.hypot(*e.T); e = e / np.maximum(ln, 1e-6)[:, None]
        c = [j for j in lt.query(h) if lowg[j].intersection(h).length > 3 and low[j]["cls"] != "service"] or [j for j in lt.query(h)]
        cp = np.concatenate([(low[j]["xz"][1:] + low[j]["xz"][:-1]) / 2 for j in c]) if c else None
        if cp is None:
            rr = h.minimum_rotated_rectangle; q = shapely.get_coordinates(rr); ax = max((q[1] - q[0], q[2] - q[1]), key=lambda v: np.hypot(*v)); dirs = np.repeat((ax / np.hypot(*ax))[None], len(m), 0)
        else: ct = np.concatenate([np.diff(low[j]["xz"], axis=0) for j in c]); ct /= np.maximum(np.hypot(*ct.T), 1e-6)[:, None]; dirs = ct[cKDTree(cp).query(m)[1]]
        wall = np.abs((dirs * e).sum(1)) > .55; ins = m + np.c_[-e[:, 1], e[:, 0]] * .6; sgn = np.where(shapely.contains_xy(h, ins[:, 0], ins[:, 1]), 1, -1)[:, None]; nin = np.c_[-e[:, 1], e[:, 0]] * sgn
        yb = sample(m + nin * 1.0, lambda *b: np.nan_to_num(raster("dtm", *b))); yt = np.maximum(sample(m - nin * 1.5, lambda *b: np.nan_to_num(orig_dtm(*b))), sample(m, lambda *b: np.nan_to_num(orig_dtm(*b))))
        for q in np.flatnonzero(wall & (yt - yb > .6) & (ln > .3)):
            t = T_(*m[q]); w = T[t]; o = np.array(t) * TILE - 128; a, b = (d[q], d[q + 1]) if sgn[q] > 0 else (d[q + 1], d[q])
            w["wx"] += [round((a[0] - o[0]) * XQ), round((b[0] - o[0]) * XQ)]; w["wz"] += [round((a[1] - o[1]) * XQ), round((b[1] - o[1]) * XQ)]; w["wy"] += [round((float(yb[q]) - .5) * YQ), round((float(yt[q]) - .15) * YQ)]; w["wk"].append(0); nw += 1
        for j in c:                            # column rows between carriageway and walk
            r = low[j]
            if r["cls"] not in MOTOR: continue
            g = lowg[j].intersection(h)
            for g in getattr(g, "geoms", [g]):
                if g.length < 14: continue
                for sd in (-1, 1):
                    for u in np.arange(4, g.length - 3, 6.5):
                        p, p2 = g.interpolate(u), g.interpolate(u + .5); v = np.array([p2.x - p.x, p2.y - p.y]); v /= max(np.hypot(*v), 1e-6); x = np.array([p.x, p.y]) + np.array([-v[1], v[0]]) * sd * (r["width"] / 2 + .45)
                        if h.exterior.distance(shapely.Point(x)) < 1.6 or not h.contains(shapely.Point(x)) or blocked(x[0], x[1], 99): continue
                        t = T_(*x); w = T[t]; w["ux"].append(round((x[0] - t[0] * TILE + 128) * XQ)); w["uz"].append(round((x[1] - t[1] * TILE + 128) * XQ)); yy = np.interp(0, [0, 1], [0, 0]); w["ua"].append(round(math.atan2(v[1], v[0]) / math.pi * 32767)); w["_u"].append(x)
        lid = h.buffer(7, join_style="mitre"); q = dt.query(lid); lid = lid.difference(shapely.unary_union([decks[j] for j in q])) if len(q) else lid
        for p in getattr(lid, "geoms", [lid]):
            if p.is_empty or p.area < 1: continue
            tr = shapely.constrained_delaunay_triangles(shapely.segmentize(p, 6)); tc = np.array([shapely.get_coordinates(x)[:3] for x in tr.geoms])
            if not len(tc): continue
            v = tc.reshape(-1, 2); yy = sample(v, lambda *b: np.nan_to_num(orig_dtm(*b))); ca = sample(v, lambda *b: np.nan_to_num(raster("dtm", *b))); 
            for k in range(len(tc)):
                y3 = yy[k * 3:k * 3 + 3]
                if (y3 - ca[k * 3:k * 3 + 3]).max() < .5 and not h.intersects(shapely.Polygon(tc[k])): continue
                t = T_(*tc[k].mean(0)); w = T[t]; o = np.array(t) * TILE - 128; a = tc[k]; cr = (a[1] - a[0])[0] * (a[2] - a[0])[1] - (a[1] - a[0])[1] * (a[2] - a[0])[0]; od = (0, 1, 2) if cr < 0 else (0, 2, 1)
                for u in od: w["lx"].append(round((a[u][0] - o[0]) * XQ)); w["lz"].append(round((a[u][1] - o[1]) * XQ)); w["ly"].append(round((float(y3[u]) + .04) * YQ))
    for t, w in list(T.items()):
        if w.get("_u"): u = np.array(w.pop("_u")); w["ug"] = list(np.round(sample(u, lambda *b: np.nan_to_num(raster("dtm", *b))) * YQ)); w["uy"] = list(np.round(sample(u, lambda *b: np.nan_to_num(orig_dtm(*b))) * YQ))
    tick("underpasses", nw)
    # ------------------------------------------------------------ stairs
    ns = 0
    for r in roads():
        if r["cls"] != "steps" or r["id"] in g_["dest"]: continue
        c, y = r["xz"], r["y"].astype(float); m = r["tunnel"]
        if m.any() or r.get("indoor") or abs(y[-1] - y[0]) < .5 or r["level"].min() < 0 or len(c) < 2: continue
        L = np.hypot(*(c[-1] - c[0])); rise = abs(y[-1] - y[0])
        if L < 1 or rise / L > 1.1: continue
        t = T_(*c.mean(0)); w = T[t]; o = np.array(t) * TILE - 128; w["tn"].append(len(c)); w["tw"].append(round(min(r["width"], 6) * 10)); w["tx"] += list(np.round((c[:, 0] - o[0]) * XQ)); w["tz"] += list(np.round((c[:, 1] - o[1]) * XQ)); w["ty"] += list(np.round(y * YQ)); ns += 1
    tick("stairs", ns)
    # ------------------------------------------------------------ platforms, retaining walls, piers
    inf = overture("infrastructure", ["geometry", "class", "source_tags", "level"]); inf = inf.filter(pc.is_in(inf["class"], shapely_set(["platform", "retaining_wall", "wall", "pier"]))); G = wkb_to_local(inf["geometry"].to_pylist()); npl = 0
    def ring(kd, p, y, h):
        nonlocal npl
        c = shapely.get_coordinates(p.exterior.simplify(.15))[:-1]
        if len(c) < 3 or len(c) > 250: return
        t = T_(*c.mean(0)); w = T[t]; o = np.array(t) * TILE - 128
        if np.abs(c - c.mean(0)).max() > 700: return
        a = p.exterior.is_ccw; c = c[::-1] if a else c; w["pk"].append(kd); w["pn"].append(len(c)); w["px"] += list(np.round((c[:, 0] - o[0]) * XQ)); w["pz"] += list(np.round((c[:, 1] - o[1]) * XQ)); w["py"] += list(np.round(np.broadcast_to(y, len(c)) * YQ)); w["ph"].append(round(h * 100)); npl += 1
    med = lambda p: float(np.nanmedian(sample(np.asarray(p), lambda *b: np.nan_to_num(raster("dtm", *b)))))
    tr_ = cKDTree(P[np.isin(base[O], [5, 6]) & keep[O]]); TY = Y[np.isin(base[O], [5, 6]) & keep[O]]
    for g, r in zip(G, inf.to_pylist()):
        tg = dict(r["source_tags"] or []); cl = r["class"]; lev = tg.get("layer") or tg.get("level") or "0"
        if not (-21500 < g.centroid.x < 22500 and -24500 < g.centroid.y < 8100): continue
        if cl == "platform":
            if lev.startswith("-") or tg.get("tunnel") or tg.get("covered") == "yes" and tg.get("subway") == "yes" or tg.get("bus") == "yes" or tg.get("tram") == "yes": continue
            if g.geom_type == "Point": continue
            if g.geom_type == "LineString": g = g.buffer(1.8, cap_style="flat", join_style="mitre")
            for p in getattr(g, "geoms", [g]):
                if p.geom_type != "Polygon" or p.area < 30: continue
                d, j = tr_.query(shapely.get_coordinates(p.exterior))
                if d.min() > 8: continue
                k = np.argsort(d)[:6]; y = float(np.median(TY[j[k]])); sub = tg.get("subway") == "yes" or tg.get("light_rail") == "yes"; ring(1 if sub else 0, p, y + (1.05 if sub else .5), 1.6)
        elif cl == "pier":
            if g.geom_type == "LineString": 
                if g.length < 3: continue
                g = g.buffer(1.1 if tg.get("floating") == "yes" else 1.4, cap_style="flat", join_style="mitre")
            for p in getattr(g, "geoms", [g]):
                if p.geom_type == "Polygon" and p.area > 6:
                    q = sample(shapely.get_coordinates(p.exterior), lambda *b: raster("dsm", *b), rank=12); q = q[np.isfinite(q) & (q > .15) & (q < 3)]; ring(2, p, float(np.median(q)) if len(q) > 2 else .55, .35)
        elif g.geom_type == "LineString" and (cl == "retaining_wall" or tg.get("wall") == "noise_barrier"):
            c = shapely.get_coordinates(shapely.segmentize(g, 6)); m = (c[1:] + c[:-1]) / 2; e = np.diff(c, axis=0); l = np.hypot(*e.T); n = np.c_[-e[:, 1], e[:, 0]] / np.maximum(l, 1e-6)[:, None]; q = np.stack([sample(m + n * f, lambda *b: np.nan_to_num(raster("dtm", *b))) for f in (-2.5, -1, 1, 2.5)]); lo, hi = q.min(0), q.max(0); nb = cl != "retaining_wall"
            if nb: lo, hi = q.min(0), q.mean(0) + 4.5
            for k in range(len(m)):
                if l[k] < .3 or hi[k] - lo[k] < .35: continue
                t = T_(*m[k]); w = T[t]; o = np.array(t) * TILE - 128; w["wx"] += [round((c[k][0] - o[0]) * XQ), round((c[k + 1][0] - o[0]) * XQ)]; w["wz"] += [round((c[k][1] - o[1]) * XQ), round((c[k + 1][1] - o[1]) * XQ)]; w["wy"] += [round((float(lo[k]) - .4) * YQ), round((float(hi[k]) + (.12 if not nb else 0)) * YQ)]; w["wk"].append(2 if nb else 1)
    tick("platforms + piers", npl)
    # ------------------------------------------------------------ overhead guide signs (OSM destination tags)
    way = {r["id"]: r for r in roads() if r["cls"] in ("motorway", "trunk") or r["sub"] == "link"}; nsg = 0; placed = []
    for i, ds in dest.items():
        r = way.get(i)
        if r is None or r["cls"] != "motorway" or r["sub"] == "link": continue
        for d in ds:
            to = way.get(d["to_segment_id"])
            if to is None or to["sub"] != "link": continue
            lab = []; ref = []
            for l in d["labels"] or []:
                v = l["value"].strip()
                if v and v not in lab + ref: (ref if "ref" in l["type"] else lab).append(v)
            if not lab and not ref: continue
            fw = (d.get("when") or {}).get("heading", "forward") != "backward"; c = r["xz"] if fw else r["xz"][::-1]; y = r["y"] if fw else r["y"][::-1]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
            for back, kd in ((min(18, L[-1] * .5), 0), (320, 1)):
                if back > L[-1]: continue
                u = L[-1] - back; p = np.array([np.interp(u, L, c[:, 0]), np.interp(u, L, c[:, 1])]); j = min(max(int(np.searchsorted(L, u)), 1), len(c) - 1); v = c[j] - c[j - 1]; v = v / np.hypot(*v)
                if any(np.hypot(*(p - q)) < 45 for q in placed) or not (-21500 < p[0] < 22500): continue
                placed.append(p); t = T_(*p); w = T[t]; w["gx"].append(round((p[0] - t[0] * TILE + 128) * XQ)); w["gz"].append(round((p[1] - t[1] * TILE + 128) * XQ)); w["gy"].append(round(float(np.interp(u, L, y)) * YQ)); w["ga"].append(round(math.atan2(v[1], v[0]) / math.pi * 32767)); w["gw"].append(round((r["lanes"] * 3.6 / 2 + 1.6) * 10)); names[t].setdefault("signs", []).append([kd, ref[:2], lab[:2]]); nsg += 1
    tick("signs", nsg)
    # ------------------------------------------------------------ write
    dt_ = dict(rk="uint8", rb="uint8", rn="uint16", rw="uint16", rl="uint8", ro="int8", rd="uint16", rf="uint8", sx="uint16", sz="uint16", sy="int16", sa="int16", sl="uint8", sr="uint8", dl="int8", dr="int8", se="uint8", sg="int16", bx="uint16", bz="uint16", by="int16", bw="uint16", ba="int16", bk="uint8", bn="uint8", cv="int16", cg="int16",
               wx="uint16", wz="uint16", wy="int16", wk="uint8", ux="uint16", uz="uint16", ua="int16", ug="int16", uy="int16", lx="uint16", lz="uint16", ly="int16", tn="uint16", tw="uint8", tx="uint16", tz="uint16", ty="int16", pk="uint8", pn="uint16", px="uint16", pz="uint16", py="int16", ph="uint8", gx="uint16", gz="uint16", gy="int16", ga="int16", gw="uint8")
    lim = {k: (np.iinfo(v).min, np.iinfo(v).max) for k, v in dt_.items()}
    OUT.mkdir(parents=True, exist_ok=True); tot = 0; have = []
    
    for t, w in sorted(T.items()):
        if not (TX0 <= t[0] <= TX1 and TZ0 <= t[1] <= TZ1): continue
        ar = {k: np.clip(np.asarray(w[k], float), *lim[k]).astype(dt_[k]) for k in dt_ if w.get(k)}
        if not ar: continue
        write_gz(OUT / f"{t[0]}_{t[1]}.bin", pack_arrays({"signs": names[t].get("signs", [])}, ar)); have.append(list(t))
    F = defaultdict(list)
    for key, L in sorted(far.items()):
        for k, q, r in L:
            F["k"].append(k); F["n"].append(len(q)); F["f"].append((r["cls"] == "motorway") or k in (10, 11, 12, 13, 16, 17, 20)); F["x"] += list(P[q, 0]); F["z"] += list(P[q, 1]); F["y"] += list(np.round(Y[q] * 100)); F["a"] += list(np.round(ang[q] / math.pi * 32767)); F["l"] += list(np.round(ext[q, 0] * 10)); F["r"] += list(np.round(ext[q, 1] * 10)); F["g"] += list(np.round(np.clip(gmin[q], -20, 320) * 100))
    # bespoke bridges: one centre path per bridge, sampled every 4 m along its main axis
    sp = defaultdict(list)
    for kd in range(10, 22):
        ii = [i for i in range(nr) if kind[i] == kd and keep[i] and E[I[i]:I[i + 1]].any()]
        if not ii: continue
        cl = shapely.unary_union([shapely.LineString(P[I[i]:I[i + 1]]).buffer(14) for i in ii]); cl = list(getattr(cl, "geoms", [cl]))
        for c in cl:
            m = np.concatenate([np.arange(I[i], I[i + 1]) for i in ii if c.intersects(shapely.LineString(P[I[i]:I[i + 1]]))]); m = m[E[m]]; q = P[m]
            if len(q) < 4: continue
            u = np.linalg.svd(q - q.mean(0), full_matrices=False)[2][0]; v = np.array([-u[1], u[0]]); t = (q - q.mean(0)) @ u; L, Rr = t.min(), t.max()
            if Rr - L < 14 or kd == 15 and Rr - L > 130: continue
            pl, pr = P[m] - N_[m] * ext[m, :1], P[m] + N_[m] * ext[m, 1:]; al = np.r_[(pl - q.mean(0)) @ v, (pr - q.mean(0)) @ v]; tt = np.r_[t, t]; o = np.argsort(tt); tt, al = tt[o], al[o]; st = np.arange(L, Rr + .1, 4.0); rec = []
            for x in st:
                w = np.abs(tt - x) < 9
                if not w.any(): continue
                lo, hi = al[w].min(), al[w].max(); k = np.argsort(np.abs(t - x))[:3]; cc = q.mean(0) + u * x + v * (lo + hi) / 2; rec.append((cc[0], cc[1], float(np.mean(Y[m][k])), (hi - lo) / 2))
            rec = np.array(rec)
            if kd in (11, 14, 15, 19): rec[:, 3] = np.minimum(rec[:, 3], 2.4)
            for z in range(3): rec[1:-1] = (rec[:-2] + 2 * rec[1:-1] + rec[2:]) / 4
            gg = sample(rec[:, :2], lambda *b: np.nan_to_num(raster("dtm", *b))); sp["k"].append(kd); sp["n"].append(len(rec)); sp["x"] += list(rec[:, 0]); sp["z"] += list(rec[:, 1]); sp["y"] += list(rec[:, 2]); sp["w"] += list(rec[:, 3]); sp["g"] += list(gg)
            print("  special", [a for a, b in KIND.items() if b == kd][0], "len", int(Rr - L), "half width %.1f" % rec[:, 3].mean(), "at", rec[len(rec) // 2, :2].astype(int), "y %.1f" % rec[:, 2].mean(), "min ground %.1f" % gg.min())
    write_gz(OUT / "special.bin", pack_arrays({}, {k: (np.uint8 if k == "k" else np.uint16 if k == "n" else np.float32)(v) for k, v in sp.items()}))
    fb = [b for b in bents if b[2] - 4 > 0 and b[5] in (0, 1, 2, 3, 17)]
    write_gz(OUT / "far.bin", pack_arrays({"tiles": have}, dict(k=np.uint8(F["k"]), f=np.uint8(F["f"]), n=np.uint16(F["n"]), x=np.float32(F["x"]), z=np.float32(F["z"]), y=np.int16(F["y"]), a=np.int16(F["a"]), l=np.uint8(np.clip(F["l"], 0, 255)), r=np.uint8(np.clip(F["r"], 0, 255)), g=np.int16(F["g"]),
        bx=np.float32([b[0] for b in fb]), bz=np.float32([b[1] for b in fb]), by=np.int16([b[2] * 100 for b in fb]), bw=np.uint8([min(b[3] * 5, 255) for b in fb]), ba=np.int16([b[4] / math.pi * 32767 for b in fb]), bk=np.uint8([b[5] for b in fb]))))
    tick("written", len(have), "tiles", sum(f.stat().st_size for f in OUT.glob("*.bin")) // 1024, "KB")


def shapely_set(v):
    import pyarrow as pa
    return pa.array(v)


if __name__ == "__main__": main()
