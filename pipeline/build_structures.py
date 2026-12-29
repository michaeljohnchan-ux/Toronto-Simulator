"""roads() + lidar + Overture -> public/data/structures/<tx>_<tz>.bin (near data), far.bin (simplified decks for the whole city).
Run after fix_underpasses.py + build_terrain.py. Stage 1 must see the terrain as build_terrain.py wrote it, not after fix_railbeds.py --apply
(originals: RAW/terrain_before_railbeds); then fix_railbeds.py --apply, stage 2, fix_people_heights.py, tools/fit-lanes.mjs.    python3 build_structures.py

Everything linear is a STRIP: a centre line with a measured left/right extent per station. Neighbouring strips (dual
carriageways, ramps, parallel tracks) meet at a shared edge, so there are no gaps, no overlaps, and parapets only on free edges.
Strip kinds are listed in KIND (mirrored in src/modules/structures/consts.js)."""
import pickle, re, sys, time
import numpy as np, pyarrow.compute as pc, shapely
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely.strtree import STRtree
from common import *
from fix_underpasses import MOTOR, FOOT, orig_dtm, sample
from build_structures_rails import crossings, regrade, drawn, lift

OUT = DATA / "structures"
KIND = dict(road=0, gardiner=1, motorway=2, rail=3, foot=4, track=5, subway=6, tramdeck=7, skywalk=8, embedded=9,
            bloor=10, humberarch=11, queen=12, brock=13, luz=14, garrison=15, cherry=16, leaside=17, glen=18, millennium=19, cherry_s=20, commissioners=21)
THICK = {0: 1.35, 1: 1.85, 2: 1.6, 3: 1.7, 4: .45, 5: 0, 6: 0, 7: 1.2, 8: .6, 9: 0, 10: .7, 11: .6, 12: 1.2, 13: 1.0, 14: .6, 15: .6, 16: .9, 17: .8, 18: .7, 19: .6, 20: .9, 21: .9}
SPACING = {0: 24, 1: 21.5, 2: 28, 3: 14, 4: 26, 7: 22, 8: 30, 12: 24}
E_SHARED, E_FREE, E_GRADE = 0, 1, 2
UNION = ([100, 180, 260, 380, 500, 560, 620, 700, 780, 860, 900, 1100, 1460], [6.9, 7.2, 7.55, 7.9, 8.1, 8.2, 8.05, 7.8, 7.5, 7.3, 7.25, 7.1, 7.2])
t0 = time.time(); tick = lambda *a: print(*a, f"[{time.time() - t0:.0f}s]", flush=True)


def style(r, k, mid):
    """bespoke or generic kind for a way (k = generic kind)"""
    n = r["name"] or ""; x, z = mid; near = lambda a, b, d: np.hypot(x - a, z - b) < d
    if k in (0, 2):
        if "Bloor" in n and near(1830, -3640, 420) or "Prince Edward" in n: return "bloor"
        if "Queen Street" in n and near(2556, -1727, 260): return "queen"
        if n.startswith("Bathurst") and near(-1140, 266, 130): return "brock"
        if "Millwood" in n and near(2837, -6323, 420): return "leaside"
        if "Glen Road" in n: return "glen"
        if "Mount Pleasant" in n and near(1262, -3375, 200): return None
        if "Cherry" in n and near(2538, -548, 170): return "cherry"
        if "Cherry" in n and near(2807, -204, 170): return "cherry_s"
        if "Commissioners" in n and near(3274, -675, 200): return "commissioners"
    if k == 4:
        if near(-6769, 1316, 120): return "humberarch"
        if near(-882, 181, 110): return "luz"
        if "Garrison" in n or near(-1560, 420, 160): return "garrison"
        if "Glen Road" in n or near(910, -3400, 90): return "glen"
    if k == 7 and near(2538, -548, 170): return "cherry"
    if k == 7 and near(2807, -204, 170): return "cherry_s"
    if k == 7 and near(2556, -1727, 260): return "queen"
    if k == 6 and near(1700, -3630, 420): return None
    return None


def main():
    carve = pickle.load(open(RAW / "structures_carve.pkl", "rb")); holes = [shapely.Polygon(p) for p in carve["polys"]]; Ht = STRtree(holes)
    T = overture("segment", ["id", "rail_flags", "road_flags", "destinations"]); skip = set(); dest = {}
    for i, a, b, d in zip(T["id"].to_pylist(), T["rail_flags"].to_pylist(), T["road_flags"].to_pylist(), T["destinations"].to_pylist()):
        if a and any(v in ("is_abandoned", "is_under_construction") for f in a for v in f["values"] or []): skip.add(i)
        if b and any(v in ("is_abandoned", "is_under_construction") for f in b for v in f["values"] or []): skip.add(i)
        if d: dest[i] = d
    del T; R = roads(); s = R[0].s; off = s["off"]; el = s["pts"]["bridge"]; anyel = np.add.reduceat(el, off[:-1]) > 0; tick("network", len(R))
    # ---------------------------------------------------------------- 1. runs
    runs = []                                   # dict(kind, xz, y, g, el, w, lanes, oneway, grp, way)
    for r in R:
        i = r.i; israil = r["subtype"] == "rail"
        if r["id"] in skip or israil and r["cls"] == "unknown" or not (anyel[i] or israil or Ht.query(shapely.LineString(r["xz"]), predicate="intersects").size): continue
        cls, xz, tu, e = r["cls"] or "", r["xz"], r["tunnel"], r["bridge"].copy()
        inn = np.ones(len(xz), bool)
        if israil and xz[:, 0].min() < -21500 and xz[:, 0].max() > -21400: inn = xz[:, 0] > -21500; tu = tu | ~inn       # a line that leaves the map: keep the part inside
        elif xz[:, 0].min() < -21500: continue
        if cls in ("funicular", "monorail"): continue
        ind = r["id"] in carve["indoor"]
        if not israil and cls not in MOTOR | FOOT | {"service"}: continue
        yy = r["y"].astype(float)
        if israil and cls == "standard_gauge":     # Union Station: the DTM is guesswork under the train shed, the track grade is not
            fx = (xz[:, 0] > 100) & (xz[:, 0] < 1460) & (np.abs(xz[:, 1] - (-60 - (xz[:, 0] - 100) * .335)) < 110) & ~tu; u = (xz[:, 0] > 100) & (xz[:, 0] < 1460) & (np.abs(xz[:, 1] - (-60 - (xz[:, 0] - 100) * .335)) < 110) & ~tu; f = np.interp(xz[:, 0], *UNION); q = u & (np.abs(yy - f) > .35); yy[q] = f[q]; e |= q & (yy - r["ground"] > .4)
        over = np.zeros(len(xz), bool)          # sits on top of an underpass that is not tagged as a bridge
        h = Ht.query(shapely.LineString(xz), predicate="intersects")
        if len(h) and not tu.all() and cls != "steps":
            pts = shapely.points(xz)
            for q in h: over |= shapely.contains(holes[q].buffer(5), pts) & (r["y"] - r["ground"] > -0.5) & ~tu
            # a way that is itself carved is below, not over
            if over.any() and not israil: over &= False
        grd = israil and cls in ("standard_gauge", "subway", "light_rail")          # "unknown" = disused, planned, under construction, miniature: not drawn
        m = (e | over) & ~tu if not grd else ~tu
        if cls == "tram" and not e.any(): continue
        if cls == "steps": continue
        if not m.any(): continue
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(xz, axis=0).T))]; lab, nl = nd.label(m)
        for q in range(1, nl + 1):
            k = np.flatnonzero(lab == q); a, b = k[0], k[-1]; a = max(a - 1, 0) if not tu[max(a - 1, 0)] else a; b = min(b + 1, len(xz) - 1) if not tu[min(b + 1, len(xz) - 1)] else b
            if b == a: continue
            c = xz[a:b + 1]; ee = (e | over)[a:b + 1]; mid = c.mean(0)
            if israil: k0 = {"subway": 6, "light_rail": 6, "tram": 7}.get(cls, 5)
            elif cls in FOOT: k0 = 8 if ind or r["id"] in carve["covered"] else 4
            else: k0 = 1 if cls == "motorway" and z_gardiner(mid) else 2 if cls == "motorway" else 0
            nm = style(r, k0, mid); kk = KIND[nm] if nm else k0; w = r["width"]
            if cls == "motorway": w = r["lanes"] * 3.6 + (3.0 if r["sub"] != "link" else 3.4)
            runs.append(dict(kind=kk, base=k0, xz=c, y=yy[a:b + 1], g=r["ground"][a:b + 1].astype(float), el=ee, w=2.9 if israil else w, lanes=r["lanes"], ow=r["oneway"], id=r["id"], name=r["name"], cls=cls, sub=r["sub"], grp=1 if israil and cls != "tram" else 0, lev=int(r["level"][a:b + 1].max()), fix=fx[a:b + 1] if israil and cls == "standard_gauge" else np.zeros(b - a + 1, bool)))
    tick("runs", len(runs)); crossings(runs, R, tick); regrade(runs, tick)
    if "rails" in sys.argv[1:]: pickle.dump(runs, open(RAW / "structures_runs.pkl", "wb"), protocol=5); return
    n = np.array([len(r["xz"]) for r in runs]); I = np.r_[0, np.cumsum(n)]; P = np.concatenate([r["xz"] for r in runs]); Y = np.concatenate([r["y"] for r in runs]); E = np.concatenate([r["el"] for r in runs]); O = np.repeat(np.arange(len(runs)), n)
    kind = np.array([r["kind"] for r in runs]); base = np.array([r["base"] for r in runs]); W = np.array([r["w"] for r in runs])[O]; grp = np.array([r["grp"] for r in runs])
    # tangents, averaged over joints between runs that continue each other
    Tn = np.zeros_like(P)
    for i in range(len(runs)): c = P[I[i]:I[i + 1]]; d = np.gradient(c, axis=0) if len(c) > 1 else c * 0; Tn[I[i]:I[i + 1]] = d / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    ends = np.r_[I[:-1], I[1:] - 1]; sg = np.r_[-np.ones(len(runs)), np.ones(len(runs))]; joint = {}
    pairs = cKDTree(P[ends]).query_pairs(0.3); best = {}
    for a, b in pairs:
        ra, rb = O[ends[a]], O[ends[b]]
        if grp[ra] != grp[rb]: continue
        c = -(Tn[ends[a]] * sg[a]) @ (Tn[ends[b]] * sg[b])
        for u, v in ((a, b), (b, a)):
            if c > 0.8 and c > best.get(u, (0, 0))[0]: best[u] = (c, v)
    for a, (c, b) in best.items():
        if best.get(b, (0, -1))[1] == a and a < b:
            i, j = ends[a], ends[b]; f = -sg[a] * sg[b]; t = Tn[i] + f * Tn[j]; t /= np.hypot(*t); Tn[i] = t; Tn[j] = f * t; joint[a] = b; joint[b] = a
    N_ = np.c_[-Tn[:, 1], Tn[:, 0]]             # normal pointing to the RIGHT of travel (x east, z south)
    tick("stations", len(P), "elevated", E.sum(), "joints", len(joint) // 2)
    # ---------------------------------------------------------------- 2. measured extents
    offs = np.arange(0.5, 20.01, 0.5); ext = np.zeros((len(P), 2)); isdeck = E & ~np.isin(base[O], [5, 6]) | E & np.isin(base[O], [5, 6])
    q = np.flatnonzero(isdeck); wcap = np.where(np.isin(base[O[q]], [5, 6, 7]), 3.4, np.where(np.isin(base[O[q]], [4, 8]), W[q] / 2 + 1.2, W[q] / 2 + 9)); wmin = np.where(np.isin(base[O[q]], [5, 6, 7]), 2.3, np.where(np.isin(base[O[q]], [4, 8]), np.minimum(W[q] / 2, 1.0), W[q] / 2 - 0.4)); wdef = W[q] / 2 + np.where(base[O[q]] == 4, .1, .8)
    for sd, sgn in ((0, -1), (1, 1)):
        pts = (P[q][:, None] + sgn * offs[None, :, None] * N_[q][:, None]).reshape(-1, 2); d = sample(pts, lambda *b: raster("dsm", *b)).reshape(len(q), -1)
        ok = (d > Y[q][:, None] - 0.75) & (d < Y[q][:, None] + 4.6); ok |= np.c_[ok[:, 1:], ok[:, -1:]] & np.c_[ok[:, :1], ok[:, :-1]]; k = np.argmin(np.c_[ok, np.zeros(len(q), bool)], 1); v = offs[np.maximum(k - 1, 0)] + 0.25
        v = np.where(k < 2, wdef, v); full = k >= len(offs); v = np.where(full, wdef, np.clip(v, wmin, wcap)); ext[q, sd] = v
    g_ = ~isdeck; ext[g_] = 2.9; tick("extents")
    for i in range(len(runs)):
        s_ = slice(I[i], I[i + 1])
        if E[s_].any() and n[i] > 2: ext[s_] = nd.gaussian_filter1d(nd.median_filter(ext[s_], (5, 1), mode="nearest"), 1.2, axis=0, mode="nearest")
    Y, drop = lift(P, Y, E, O, N_, W, base, tick); X = np.concatenate([r["xing"] for r in runs])
    # ---------------------------------------------------------------- 3. neighbours: shared edges
    A = np.arange(len(P) - 1); A = A[O[A] == O[A + 1]]; segs = shapely.linestrings(np.stack([P[A], P[A + 1]], 1)); St = STRtree(segs)
    reach = 26.0; perp = shapely.linestrings(np.stack([P - N_ * reach, P + N_ * reach], 1)); a, b = St.query(perp, predicate="intersects"); j = A[b]
    m = (O[a] != O[j]) & (grp[O[a]] == grp[O[j]]); a, j = a[m], j[m]
    D = P[j + 1] - P[j]; det = N_[a, 0] * -D[:, 1] + N_[a, 1] * D[:, 0]; m = np.abs(det) > 1e-6; a, j, D, det = a[m], j[m], D[m], det[m]
    Q = P[j] - P[a]; dist = (Q[:, 0] * -D[:, 1] + Q[:, 1] * D[:, 0]) / det; tt = (N_[a, 0] * Q[:, 1] - N_[a, 1] * Q[:, 0]) / det; tt = np.clip(tt, 0, 1); yo = Y[j] * (1 - tt) + Y[j + 1] * tt
    par = np.abs((Tn[a] * D).sum(1)) / np.hypot(*D.T) > 0.8; foot_a, foot_j = np.isin(base[O[a]], [4, 8]), np.isin(base[O[j]], [4, 8]); tram_a, tram_j = base[O[a]] == 7, base[O[j]] == 7
    lvl = np.abs(yo - Y[a]) < np.where(np.abs(dist) < 8, 1.3, 1.7)
    # walks and trams on top of a road deck disappear into it
    m = par & lvl & (foot_a | tram_a) & ~(foot_j | tram_j) & (np.abs(dist) < np.where(dist > 0, 1, 1) * (W[j] / 2 + 9)); inroad = np.zeros(len(P), bool)
    so = np.where((dist > 0) == ((Tn[a] * D).sum(1) > 0), 0, 1); exj = np.where(so == 0, ext[j, 0], ext[j, 1]); m &= (np.abs(dist) < exj + 1.0) & E[a]; inroad[a[m]] = True
    # parapet-side test uses only strips of the same family
    fam = np.where(foot_a, 1, 0) == np.where(foot_j, 1, 0); m = par & lvl & fam & (tram_a == tram_j) & (np.abs(dist) > 0.35) & ~inroad[a] & ~inroad[j]; a, j, dist, yo = a[m], j[m], dist[m], yo[m]
    edge = np.full((len(P), 2), E_FREE, np.uint8); ye = np.c_[Y, Y].copy(); ex2 = ext.copy()
    for sd in (0, 1):
        m = (dist > 0) == (sd == 1); aa, jj, dd, yy = a[m], j[m], np.abs(dist[m]), yo[m]; o = np.lexsort((dd, aa)); aa, jj, dd, yy = aa[o], jj[o], dd[o], yy[o]; f = np.r_[True, np.diff(aa) > 0]; aa, jj, dd, yy = aa[f], jj[f], dd[f], yy[f]
        wa, wj = W[aa], W[jj]; lim = dd * wa / (wa + wj); tol = np.where(grp[O[aa]] == 1, 1.6, 1.0); hit = ext[aa, sd] > lim - tol; aa, lim, dd, yy = aa[hit], lim[hit], dd[hit], yy[hit]
        ex2[aa, sd] = lim + 0.04; edge[aa, sd] = E_SHARED; ye[aa, sd] = Y[aa] + (yy - Y[aa]) * lim / dd
    ext = ex2
    # joints: equal extents on both sides
    for a_, b_ in joint.items():
        if a_ < b_:
            i, j = ends[a_], ends[b_]; same = -sg[a_] * sg[b_] > 0
            for sd in (0, 1):
                o = sd if same else 1 - sd; v = (ext[i, sd] + ext[j, o]) / 2; ext[i, sd] = ext[j, o] = v; v = (ye[i, sd] + ye[j, o]) / 2; ye[i, sd] = ye[j, o] = v; e_ = min(edge[i, sd], edge[j, o]); edge[i, sd] = edge[j, o] = e_
    # curvature limit so ribbons never fold
    for i in range(len(runs)):
        s_ = slice(I[i], I[i + 1]); c = P[s_]; 
        if len(c) < 3: continue
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; h = np.unwrap(np.arctan2(Tn[s_, 1], Tn[s_, 0])); k = np.gradient(h, np.maximum(L, np.arange(len(L)) * 1e-3)); ext[s_, 1] = np.minimum(ext[s_, 1], np.where(k > .02, .85 / np.maximum(k, 1e-6), 99)); ext[s_, 0] = np.minimum(ext[s_, 0], np.where(k < -.02, .85 / np.maximum(-k, 1e-6), 99))
    # ground under both edges and the centre
    dtm = lambda p: sample(p, lambda *b: np.nan_to_num(raster("dtm", *b)))
    gc_, gl, gr = dtm(P), dtm(P - N_ * (ext[:, :1] + 1.2)), dtm(P + N_ * (ext[:, 1:] + 1.2)); GE = np.c_[gl, gr]
    edge[(edge == E_FREE) & (GE > Y[:, None] - 0.45) & E[:, None]] = E_GRADE; gmin = np.minimum(gc_, np.minimum(gl, gr)); tick("edges")
    keep = np.ones(len(runs), bool)
    # drop swallowed walks; swallowed trams become embedded rails
    newruns = []
    for i in range(len(runs)):
        s_ = slice(I[i], I[i + 1]); f = inroad[s_]
        if base[i] == 7: 
            if f.mean() > .5: kind[i] = 9
        elif base[i] in (4, 8) and f.any():
            if f.mean() > .7 or n[i] - f.sum() < 3: keep[i] = False
    tick("swallowed", (~keep).sum(), "embedded trams", (kind == 9).sum())
    ctxd = dict(runs=runs, I=I, P=P, Y=Y, E=E, O=O, kind=kind, base=base, Tn=Tn, N=N_, ext=ext, edge=edge, ye=ye, g=gc_, gmin=gmin, keep=keep, W=W, inroad=inroad, joint=joint, ends=ends, sg=sg, holes=holes, dest=dest, xing=X, drop=drop)
    pickle.dump(ctxd, open(RAW / "structures_stage1.pkl", "wb"), protocol=5); tick("stage 1 saved")


def z_gardiner(m):
    """elevated Gardiner and its ramps"""
    x, z = m; return -3300 < x < 3400 and -1700 < z < 1300


if __name__ == "__main__":
    if "2" not in sys.argv[1:]: main()
    if "1" not in sys.argv[1:] and "rails" not in sys.argv[1:]:
        import build_structures_emit; build_structures_emit.main()
        import subprocess, fix_rail_grades; fix_rail_grades.main()              # grades of the tracks, viaduct, platform heights
        subprocess.run(["node", str(DATA.parents[1] / "tools" / "fix-rail-net.mjs")], check=True)      # the trains follow; then: fix_railbeds --apply, smooth_roads, clear_tracks
