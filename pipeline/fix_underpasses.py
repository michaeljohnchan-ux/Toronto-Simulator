"""Vertical clean-up of the shared network.  Order: fetch_lidar, build_roads, fix_underpasses, build_terrain.

 1. bridge ends: extend the elevated part to where the lidar deck really meets the ground
 2. decks: remove truss tops, sign gantries, tree crowns and upper decks from the lidar deck profile
 3. underpasses: where the "bare earth" DTM still contains the bridge above, give the lower ways a real profile
    and CARVE the DTM to it, only inside the underpass footprint.
Always starts from the pristine files, so it can be re-run: RAW/roads_orig.pkl and RAW/dtm_orig/<tile>.npy.
Writes RAW/roads.pkl, RAW/dtm/<tile>.npy (temp file + rename) and RAW/structures_carve.pkl (hole polygons, for build_structures.py).
python3 fix_underpasses.py [--dry DIR]   (--dry writes everything into DIR instead)
"""
import gc, os, pickle, shutil, subprocess, sys, time
import cv2, numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spl, shapely
from scipy import ndimage as nd
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from common import *
import common

MOTOR = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street"}
FOOT = {"footway", "cycleway", "path", "pedestrian", "steps", "bridleway", "track"}
ORIG = RAW / "dtm_orig"


def columns(src):
    """columnar store of a roads pickle (see common.roads)"""
    dst = RAW / f"{src.stem}_cols_{int(src.stat().st_mtime)}.pkl"
    if not dst.exists(): subprocess.run([sys.executable, "-c", f"import common; common._build_road_columns({str(src)!r}, {str(dst)!r})"], check=True, cwd=str(ROOT / "pipeline"))
    return pickle.load(open(dst, "rb"))


def orig_tile(tx, tz):
    p = ORIG / f"{tx}_{tz}.npy"
    return p if p.exists() else RAW / "dtm" / f"{tx}_{tz}.npy"


def orig_dtm(x0, z0, x1, z1):
    """raster('dtm') before our own carving"""
    x0, z0, x1, z1 = map(int, (x0, z0, x1, z1)); a = raster("dtm", x0, z0, x1, z1)
    for tz in range(z0 // TILE, (z1 - 1) // TILE + 1):
        for tx in range(x0 // TILE, (x1 - 1) // TILE + 1):
            p = ORIG / f"{tx}_{tz}.npy"
            if not p.exists(): continue
            q = np.load(p, mmap_mode="r"); ax, az = tx * TILE, tz * TILE
            cx0, cx1, cz0, cz1 = max(x0, ax), min(x1, ax + TILE), max(z0, az), min(z1, az + TILE)
            s = np.asarray(q[cz0 - az:cz1 - az, cx0 - ax:cx1 - ax]).astype(np.float32); s[s == -32768] = np.nan
            a[cz0 - z0:cz1 - z0, cx0 - x0:cx1 - x0] = s * 0.02 - LAKE_ELEV + 300.0
    return a


def sample(P, fn, rank=None):
    """fn(x0,z0,x1,z1)->raster, evaluated tile by tile at points P; rank = that order statistic of the 5x5 window instead of the pixel"""
    out = np.full(len(P), np.nan, np.float32); ti = np.floor(P / TILE).astype(int); key = (ti[:, 0] + 100) * 1000 + ti[:, 1] + 100
    o = np.argsort(key, kind="stable"); ks, st = np.unique(key[o], return_index=True)
    for k, a, b in zip(ks, st, np.r_[st[1:], len(o)]):
        tx, tz = k // 1000 - 100, k % 1000 - 100
        if not (TX0 <= tx <= TX1 and TZ0 <= tz <= TZ1): continue
        ii = o[a:b]; x0, z0 = tx * TILE - 6, tz * TILE - 6; q = np.clip(np.floor(P[ii] - [x0, z0]).astype(int), 0, TILE + 11)
        r = fn(x0, z0, x0 + TILE + 12, z0 + TILE + 12); q = np.clip(q, 2, TILE + 9)
        if rank is None: out[ii] = r[q[:, 1], q[:, 0]]
        else: w = np.nan_to_num(np.stack([r[q[:, 1] + v, q[:, 0] + u] for v in range(-2, 3) for u in range(-2, 3)], 1)); out[ii] = np.partition(w, rank, 1)[:, rank]
    return out


def main(dry=None):
    t0 = time.time(); tick = lambda *a: print(*a, f"[{time.time() - t0:.0f}s]", flush=True)
    op = RAW / "roads_orig.pkl"
    if not op.exists(): shutil.copy(RAW / "roads.pkl", RAW / "roads_orig.tmp"); (RAW / "roads_orig.tmp").rename(op)
    C = columns(op); N, I = int(C["off"][-1]), C["off"]; n = np.diff(I); NR = C["n"]; tick("loaded", NR)
    flags = {}
    T = overture("segment", ["id", "road_flags", "rail_flags"])
    for i, a, b in zip(T["id"].to_pylist(), T["road_flags"].to_pylist(), T["rail_flags"].to_pylist()):
        if a or b:
            v = {x for f in (a or []) + (b or []) for x in f["values"] or []}
            if v & {"is_covered", "is_indoor"}: flags[i] = v
    del T
    en = lambda k: np.array([x or "" for x in C["enum"][k][0]])[C["enum"][k][1]]
    p_ = C["pts"]; P, y, g, br, tu, lv = p_["xz"], p_["y"].astype(float), p_["ground"].astype(float), p_["bridge"], p_["tunnel"], p_["level"].astype(int); width = C["num"]["width"]
    O = np.repeat(np.arange(NR), n); W = np.repeat(width, n); cls = en("cls"); rail = en("subtype") == "rail"; motor = np.isin(cls, list(MOTOR)); foot = np.isin(cls, list(FOOT)); ids = C["enum"]["id"][0]; ids = [ids[k] for k in C["enum"]["id"][1]]
    subway = cls == "subway"; stairs = cls[O] == "steps"
    indoor = np.array(["is_indoor" in flags.get(k, ()) for k in ids]); covered = np.array(["is_covered" in flags.get(k, ()) for k in ids])
    el0 = (br | (lv > 0)) & ~tu
    # --- graph: consecutive stations + shared connectors
    A = np.arange(N - 1); A = A[O[A] == O[A + 1]]; d = np.hypot(*np.diff(P, axis=0).T); d[I[1:-1] - 1] = 0; L = np.r_[0, np.cumsum(d)]
    co = np.repeat(np.arange(NR), np.diff(C["coff"])); at = L[I[co]] + C["ct"] * (L[I[co + 1] - 1] - L[I[co]]); s = np.clip(np.searchsorted(L, at), I[co], I[co + 1] - 1); s -= (s > I[co]) & (np.abs(L[np.maximum(s - 1, 0)] - at) < np.abs(L[s] - at))
    ci = C["ci"].astype(int); o = np.argsort(ci, kind="stable"); f = np.r_[True, np.diff(ci[o]) > 0]; head = s[o][np.maximum.accumulate(np.where(f, np.arange(len(o)), 0))]; ca, cb = head[~f], s[o][~f]
    E0, E1 = np.r_[A, ca].astype(int), np.r_[A + 1, cb].astype(int); D = np.maximum(np.hypot(*(P[E0] - P[E1]).T), 0.5)
    G = sp.csr_matrix((np.r_[D, D], (np.r_[E0, E1], np.r_[E1, E0])), shape=(N, N)); G.sum_duplicates(); ip, ix, dd = G.indptr, G.indices, G.data
    rows = np.repeat(np.arange(N), np.diff(ip)); tick("graph", N, len(ca)); wt = np.where(foot[O[rows]] != foot[O[ix]], 1e-3, 1) / dd     # a crosswalk must not hold a road up

    def solve(y, unk):
        """harmonic interpolation of the unknown stations from their known neighbours -> (y, stations with no anchor)"""
        u = np.flatnonzero(unk); out = y.copy()
        if not len(u): return out, u
        m = np.full(N, -1); m[u] = np.arange(len(u)); s = unk[rows]; r, cc, ww = m[rows[s]], ix[s], wt[s]; kn = ~unk[cc]
        rhs = np.bincount(r[kn], ww[kn] * y[cc[kn]], len(u)); diag = np.bincount(r, ww, len(u)) + 1e-12
        L = sp.csr_matrix((-ww[~kn], (r[~kn], m[cc[~kn]])), shape=(len(u),) * 2)
        lab = connected_components(L, directed=False)[1]; has = np.bincount(lab, np.bincount(r[kn], minlength=len(u)) > 0) > 0
        sol = spl.spsolve((L + sp.diags(diag)).tocsc(), rhs); ok = has[lab]; out[u[ok]] = sol[ok]; return out, u[~ok]

    # --- lidar surface near decks (30th percentile of 5x5 like build_roads)
    d, _ = cKDTree(P[el0]).query(P, distance_upper_bound=90); near = np.isfinite(d); dsm = np.full(N, np.nan); ii = np.flatnonzero(near)
    dsm[ii] = sample(P[ii], lambda *b: raster("dsm", *b), rank=7); tick("dsm", len(ii))
    # 1. extend bridge ends along the graph
    el = el0.copy(); src = np.zeros(N); y1 = np.where(tu | ~(d < 30), y, g); k = el & ~np.isnan(dsm); y1[k] = np.maximum(dsm, g)[k]
    bnd = np.unique(rows[el[rows] & ~el[ix]]); st = list(bnd); add = 0
    while st:
        i = st.pop()
        for k in range(ip[i], ip[i + 1]):
            j, w = ix[k], dd[k]
            if el[j] or tu[j] or np.isnan(dsm[j]) or src[i] + w > 70 or rail[O[j]] != rail[O[i]] or lv[j] < 0: continue
            if dsm[j] - g[j] > 0.35 and abs(dsm[j] - y1[i]) < 0.09 * w + 0.35: el[j] = True; y1[j] = dsm[j]; src[j] = src[i] + w; st.append(j); add += 1
    mo = el & (motor | rail)[O]; Td = cKDTree(P[mo]); yd = y1[mo]        # walks on a deck without a bridge tag
    c = np.flatnonzero(near & ~el & foot[O] & ~tu & (lv >= 0) & (dsm - g > 1.5)); dq, jq = Td.query(P[c], distance_upper_bound=16); ok = np.isfinite(dq)
    ok[ok] = np.abs(yd[jq[ok]] - dsm[c[ok]]) < 0.5; el[c[ok]] = True; y1[c[ok]] = dsm[c[ok]]; tick("extended", add, "untagged walks", ok.sum())
    # --- who is above whom (elevated stations densified to 4 m)
    eff = np.where(tu, np.minimum(lv, -1), np.where(el, np.maximum(lv, 1), lv)); a = A[el[A] & el[A + 1]]; up = np.flatnonzero(el)
    Pu = np.r_[P[up], (P[a] + P[a + 1]) / 2]; Yu = np.r_[y1[up], (y1[a] + y1[a + 1]) / 2]; ou = np.r_[up, a]; Eu, Ou = eff[ou], O[ou]; Wu = np.where(rail[Ou], 4.0, W[ou])
    cand = np.flatnonzero(near & ~(subway[O] & tu)); dq, jq = cKDTree(Pu).query(P[cand], k=24, distance_upper_bound=16); ok = np.isfinite(dq); jj = np.where(ok, jq, 0)
    above = ok & (Eu[jj] > eff[cand][:, None]) & (dq < Wu[jj] / 2 + 3.0) & (Ou[jj] != O[cand][:, None]); top = np.where(above, Yu[jj], np.inf).min(1)
    cs = np.zeros(N, bool); cs[cand[above.any(1)]] = True; csm = np.zeros(N, bool); csm[cand[(above & ~foot[Ou[jj]]).any(1)]] = True; need = np.where(foot[O[cand]], 2.3, np.where(rail[O[cand]], 5.0, 3.7))
    bad = np.zeros(N, bool); bad[cand[y1[cand] > top - need]] = True; tick("covered", cs.sum(), "low clearance", bad.sum())
    # real tunnels that open to the air: short motor-road runs, short outdoor paths (never the PATH, runways, parking ramps)
    for i in np.unique(O[tu & ~rail[O] & ~indoor[O]]):
        c = P[I[i]:I[i + 1]]; m = tu[I[i]:I[i + 1]]; L = np.r_[0, np.hypot(*np.diff(c, axis=0).T)][m].sum(); path_net = abs(c[0, 0] - 300) < 1800 and -3200 < c[0, 1] < -330
        lim = 330 if motor[i] else 70 if cls[i] in ("cycleway", "path", "footway") and not path_net else 0
        if L < lim and (lv[I[i]:I[i + 1]][m] < 0).all(): bad[I[i]:I[i + 1]] |= m
    path_net = (np.abs(P[:, 0] - 300) < 1800) & (P[:, 1] > -3200) & (P[:, 1] < -330) | (np.abs(P[:, 0] - 550) < 260) & (np.abs(P[:, 1] + 250) < 130)
    bad &= ~(indoor[O] | (covered[O] & ~br & ~csm)) & (P[:, 0] > -21500)
    def plateau(kn, y2):
        """from known road stations beside a dip walk outwards (<= 90 m): if the ground then falls down an embankment face (> 14 %), everything up to its foot is still deck"""
        res = []
        for k in kn:
            path, seen, i, w, face = [k], {k}, k, 0.0, False
            while w < 90:
                c = [(ix[q], dd[q]) for q in range(ip[i], ip[i + 1]) if not unk[ix[q]] and not el[ix[q]] and motor[O[ix[q]]] and ix[q] not in seen]
                c.sort(key=lambda t: y2[t[0]] - .3 * (O[t[0]] == O[i]))
                if not c:
                    if face: res += path[:-1]
                    break
                j, l = c[0]; f = (y2[i] - y2[j]) / max(l, 3)
                if f > .14: face = True
                elif face and f < .06: res += path[:-1]; break
                seen.add(j); path.append(j); i = j; w += l
        return res

    unk = bad.copy(); glim = np.where(foot[O], 0.22, np.where(rail[O], 0.035, 0.105)); glim[stairs] = 9
    # 3. solve; let the unknown set grow back out of the embankment while the step at its edge is too steep
    for it in range(9):
        y2, orphan = solve(np.where(unk, 0, y1), unk); y2[orphan] = y1[orphan]
        s = (unk[E0] != unk[E1]) & (np.abs(y2[E0] - y2[E1]) / D > np.minimum(glim[E0], glim[E1])); kn = np.where(unk[E0[s]], E1[s], E0[s]); un = np.where(unk[E0[s]], E0[s], E1[s])
        grow = kn[(y2[kn] > y2[un]) & ~el[kn]]
        # a known road station beside the dip that is higher than the next one further out still sits on the embankment
        s = unk[E0] != unk[E1]; kn = np.unique(np.where(unk[E0[s]], E1[s], E0[s])); kn = kn[motor[O[kn]] & ~el[kn]]
        if it < 6: grow = np.r_[grow, [k for k in kn if any(not unk[j] and motor[O[j]] and y2[k] - y2[j] > .2 for j in ix[ip[k]:ip[k + 1]]) and any(unk[j] and y2[k] - y2[j] > -.05 for j in ix[ip[k]:ip[k + 1]])]].astype(int)
        if it < 4: grow = np.r_[grow, plateau(kn, y2)].astype(int)
        grow = np.unique(grow); tick("  pass", it, "unknown", unk.sum(), "grow", len(grow))
        if not len(grow): break
        unk[grow] = True
    # leftovers of the embankment: near a dip no road climbs faster than 9 %
    e0, e1, ds = np.r_[E0, E1], np.r_[E1, E0], np.r_[D, D]; mg = motor[O] & ~el; k = mg[e0] & mg[e1]; e0, e1, ds = e0[k], e1[k], ds[k]; zone = unk & mg
    for _ in range(9): t = zone.copy(); np.logical_or.at(t, e1, zone[e0]); zone = t
    k = zone[e0] & zone[e1]; e0, e1, ds = e0[k], e1[k], ds[k]
    for _ in range(3):
        lo = y2.copy()
        for _ in range(25): t = lo.copy(); np.minimum.at(t, e1, lo[e0] + .09 * ds); lo = t
        k = zone & (y2 - lo > .3); unk |= k; y2, orphan = solve(np.where(unk, 0, y1), unk); y2[orphan] = y1[orphan]; tick("  embankment", k.sum())
    # 2. deck outliers: slope-limited lower envelope, then re-interpolate whatever it clipped
    gm = np.where(foot[O], 0.13, np.where(rail[O], 0.03, 0.085)); e0, e1, ds = np.r_[E0, E1], np.r_[E1, E0], np.r_[D, D]; k = el[e0] & el[e1]; e0, e1, ds = e0[k], e1[k], ds[k]
    lo = y2.copy(); gg = np.minimum(gm[e0], gm[e1]) * ds
    for _ in range(40): t = lo.copy(); np.minimum.at(t, e1, lo[e0] + gg); lo = t
    out = el & (y2 - lo > 0.45) & ~stairs
    for _ in range(2): t = out.copy(); np.logical_or.at(t, e1, out[e0]); out = t
    y3, orphan = solve(np.where(out, 0, y2), out); y3[orphan] = lo[orphan]; tick("deck outliers", out.sum(), "without anchor", len(orphan))
    for i in np.unique(O[el & foot[O]]):                # footbridges hidden in the canopy: straight line between the banks
        s = slice(I[i], I[i + 1]); m = el[s]
        if not m.any() or indoor[i] or cls[i] == "steps": continue
        k = np.flatnonzero(m); a, b = k[0], k[-1]; yy = y3[s]
        if a == 0 or b + 1 == len(yy) or a == b: continue
        q = np.interp(k, [a - 1, b + 1], [yy[a - 1], yy[b + 1]])
        if (yy[k] - q).max() > 2.2 and (b - a) * 8 < 130 and not cs[s].any(): y3[I[i] + k] = q
    ch = np.abs(y3 - y) > 0.02; Y = y3.copy(); touched = np.unique(O[ch])
    for i in touched:
        if n[i] > 3 and cls[i] != "steps": s = slice(I[i], I[i + 1]); q = nd.gaussian_filter1d(y3[s], 0.8, mode="nearest"); q[0], q[-1] = y3[I[i]], y3[I[i + 1] - 1]; Y[s] = q
    tick("touched ways", len(touched), "stations", ch.sum())
    # --- the holes: ground-level stations that ended up well below the DTM, under a deck or in a tunnel
    cv = unk & ~el & (g - Y > 0.5) & ~(rail[O] & subway[O]) & ~stairs & ~(foot[O] & path_net) & (csm | tu | ~foot[O])
    tw = np.flatnonzero(tu & foot[O] & ~cv & (lv < 0)); mc = cv & motor[O]; dq, jq = cKDTree(P[mc]).query(P[tw], distance_upper_bound=15); ok = np.isfinite(dq)
    Y[tw[ok]] = Y[mc][jq[ok]] + 0.15; cv[tw[ok]] = True; G2 = g.copy(); G2[cv] = Y[cv]; tick("carved stations", cv.sum(), "teamway", ok.sum())   # walks beside an underpass road follow it
    polys, ss, yy = [], [], []
    for i in np.unique(O[cv]):
        s = np.arange(I[i], I[i + 1]); lab, k = nd.label(cv[s]); hw = 3.0 if rail[i] else width[i] / 2 + (1.6 if motor[i] else 0.7)
        for q in range(1, k + 1):
            q = s[lab == q]; a, b = max(q[0] - 1, s[0]), min(q[-1] + 1, s[-1]); c = P[a:b + 1]
            if len(c) < 2: continue
            L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; t = np.arange(0, L[-1] + .1, 1.0)
            polys.append(shapely.LineString(c).buffer(hw, cap_style="flat", join_style="mitre")); ss.append(np.c_[np.interp(t, L, c[:, 0]), np.interp(t, L, c[:, 1])]); yy.append(np.interp(t, L, Y[a:b + 1]))
    U = shapely.unary_union(polys).buffer(3.0, join_style="mitre").buffer(-3.0, join_style="mitre"); U = [shapely.Polygon(p.exterior) for p in (U.geoms if hasattr(U, "geoms") else [U]) if p.area > 12]
    ss, yy = np.concatenate(ss), np.concatenate(yy); Ts = cKDTree(ss); tick("holes", len(U), "area m2", int(sum(p.area for p in U)))
    # --- carve
    out_dtm = Path(dry) / "dtm" if dry else RAW / "dtm"; out_dtm.mkdir(parents=True, exist_ok=True); ORIG.mkdir(exist_ok=True); tiles, done = {}, []
    for p in U:
        x0, z0, x1, z1 = p.bounds
        for tx in range(int(x0 // TILE), int(x1 // TILE) + 1):
            for tz in range(int(z0 // TILE), int(z1 // TILE) + 1): tiles.setdefault((tx, tz), []).append(p)
    for (tx, tz), ps in sorted(tiles.items()):
        f = orig_tile(tx, tz)
        if not f.exists(): continue
        a = np.load(f); m = np.zeros((TILE, TILE), np.uint8)
        for p in ps: cv2.fillPoly(m, [np.round((np.array(p.exterior.coords) - [tx * TILE, tz * TILE] - 0.5) * 16).astype(np.int32)], 1, shift=4)
        j, i = np.nonzero(m)
        if not len(j): continue
        dq, k = Ts.query(np.c_[i + tx * TILE + .5, j + tz * TILE + .5], k=3, distance_upper_bound=60); w = np.where(np.isfinite(dq), 1 / (dq + .3) ** 2, 0); v = (np.r_[yy, 0][k] * w).sum(1) / np.maximum(w.sum(1), 1e-9)
        old = np.where(a[j, i] == -32768, 1e9, a[j, i] * 0.02 - LAKE_ELEV + 300); a[j, i] = np.round((np.minimum(v, old) + LAKE_ELEV - 300) / 0.02).astype(np.int16)
        name = f"{tx}_{tz}.npy"
        if not dry and not (ORIG / name).exists(): shutil.copy(f, RAW / "tmp_so.npy"); os.replace(RAW / "tmp_so.npy", ORIG / name)
        np.save(RAW / "tmp_sc.npy", a); os.replace(RAW / "tmp_sc.npy", out_dtm / name); done.append((tx, tz))
    if not dry:                                   # tiles carved by an earlier version but not any more
        for f in ORIG.glob("*.npy"):
            if tuple(map(int, f.stem.split("_"))) not in done: shutil.copy(f, RAW / "tmp_sc.npy"); os.replace(RAW / "tmp_sc.npy", RAW / "dtm" / f.name); f.unlink()
    tick("tiles carved", len(done), done)
    o = Path(dry) if dry else RAW; bridge = el & ~tu
    np.savez(o / "fix_arrays.npz", y=Y.astype(np.float32), ground=G2.astype(np.float32), bridge=bridge)
    pickle.dump(dict(polys=[np.array(p.exterior.coords) for p in U], tiles=done, indoor={ids[i] for i in np.flatnonzero(indoor)}, covered={ids[i] for i in np.flatnonzero(covered)}), open(o / "sc.tmp", "wb")); os.replace(o / "sc.tmp", o / "structures_carve.pkl"); tick("solved")
    if dry: return
    for k in list(locals()):
        if k not in ("Y", "G2", "bridge", "I", "op", "tick"): locals().pop(k)
    wait_for_memory(3.8); gc.disable(); R = pickle.load(open(op, "rb"))
    for i, r in enumerate(R): s = slice(I[i], I[i + 1]); r["y"], r["ground"], r["bridge"] = Y[s].astype(np.float32), G2[s].astype(np.float32), bridge[s].copy()
    pickle.dump(R, open(RAW / "roads.tmp", "wb"), protocol=5); os.replace(RAW / "roads.tmp", RAW / "roads.pkl"); tick("done")


if __name__ == "__main__": main(sys.argv[2] if "--dry" in sys.argv else None)
