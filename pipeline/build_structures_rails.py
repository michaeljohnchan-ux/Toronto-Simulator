"""Track grades for build_structures.py: one smooth profile per railway corridor, lying on (never under) the ground that is really drawn.
   drawn(p)       height of the terrain grid the game draws (public/data/terrain), not the 1 m raster
   regrade(runs)  replaces runs[i]["y"] of heavy rail and subway; adds stations and a flag runs[i]["xing"] at street level crossings"""
import gzip, json, struct
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spl, shapely
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from shapely.strtree import STRtree
from common import *
from fix_underpasses import MOTOR, sample

_T = {}
def terrain_tile(tx, tz, folder=None):
    k = (tx, tz, str(folder))
    if k not in _T:
        p = (folder or DATA / "terrain") / f"{tx}_{tz}.bin"
        if not p.exists(): _T[k] = None
        else:
            b = gzip.decompress(p.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); m = h["meta"]; _, o, c = h["arrays"]["d"]
            _T[k] = np.cumsum(np.frombuffer(b, np.int16, c, 4 + n + o).reshape(m["n"], m["n"]).astype(np.int32), 1).astype(np.float32) * .02 + m["base"]
    return _T[k]

def drawn(P, folder=None):
    P = np.asarray(P, float); out = np.zeros(len(P)); ti = np.floor(P / TILE).astype(int); key = (ti[:, 0] + 100) * 1000 + ti[:, 1] + 100; o = np.argsort(key, kind="stable"); ks, st = np.unique(key[o], return_index=True)
    for k, a, b in zip(ks, st, np.r_[st[1:], len(o)]):
        h = terrain_tile(k // 1000 - 100, k % 1000 - 100, folder)
        if h is None: continue
        q = o[a:b]; n = len(h); f = np.clip((P[q] - ti[q] * TILE) / (TILE / (n - 1)), 0, n - 1.0001); i = f.astype(int); u, v = (f - i).T; x, z = i.T
        out[q] = (h[z, x] * (1 - u) + h[z, x + 1] * u) * (1 - v) + (h[z + 1, x] * (1 - u) + h[z + 1, x + 1] * u) * v
    return out


def crossings(runs, R, log):
    """street level crossings: stations at both kerbs, flag between them"""
    road = [r for r in R if r["subtype"] == "road" and r["cls"] in MOTOR | {"service"} and len(r["xz"]) > 1 and not r["bridge"].all() and not r["tunnel"].all()]
    G = np.array([shapely.LineString(r["xz"]) for r in road], object); T = STRtree(G); n = 0
    for u in runs:
        u["xing"] = np.zeros(len(u["xz"]), bool)
        if not u["grp"]: continue
        c = u["xz"]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; ln = shapely.LineString(c); iv = []
        for j in T.query(ln, predicate="intersects"):
            r = road[j]
            for p in shapely.get_parts(shapely.intersection(ln, G[j])):
                if p.geom_type != "Point": continue
                s = ln.project(p); k = min(max(int(np.searchsorted(L, s)), 1), len(L) - 1); q = np.array([p.x, p.y]); m = int(np.argmin(np.hypot(*(r["xz"] - q).T))); m = min(max(m, 1), len(r["xz"]) - 1)
                if u["el"][k] or u["el"][k - 1] or r["bridge"][m] or r["tunnel"][m] or r["level"][m] != 0 or abs(r["y"][m] - np.interp(s, L, u["y"])) > 1.6: continue
                a, b = c[k] - c[k - 1], r["xz"][m] - r["xz"][m - 1]; sn = abs(a[0] * b[1] - a[1] * b[0]) / max(np.hypot(*a) * np.hypot(*b), 1e-6); h = min((r["width"] / 2 + .5) / max(sn, .35), 16); iv.append((max(s - h, 0), min(s + h, L[-1])))
        if not iv: continue
        iv.sort(); mg = [list(iv[0])]
        for a, b in iv[1:]:
            if a < mg[-1][1] + 3: mg[-1][1] = max(b, mg[-1][1])
            else: mg.append([a, b])
        n += len(mg); add = np.array([v for m in mg for v in m]); add = add[np.abs(add[:, None] - L).min(1) > .3]; L2 = np.sort(np.r_[L, add]); src = np.clip(np.searchsorted(L, L2 - 1e-6), 0, len(L) - 1); prv = np.clip(np.searchsorted(L, L2 + 1e-6, side="right") - 1, 0, len(L) - 1)
        u["xz"] = np.c_[np.interp(L2, L, c[:, 0]), np.interp(L2, L, c[:, 1])]; u["y"] = np.interp(L2, L, u["y"]); u["g"] = np.interp(L2, L, u["g"]); u["el"] = u["el"][src] & u["el"][prv]; u["fix"] = u["fix"][src] & u["fix"][prv]; u["xing"] = np.zeros(len(L2), bool)
        for a, b in mg: u["xing"] |= (L2 >= a - .31) & (L2 <= b + .31)
    log("level crossings", n)


def regrade(runs, log):
    I = [i for i, u in enumerate(runs) if u["grp"]]; n = np.array([len(runs[i]["xz"]) for i in I]); O = np.repeat(np.arange(len(I)), n); S = np.r_[0, np.cumsum(n)]; P = np.concatenate([runs[i]["xz"] for i in I]); Y = np.concatenate([runs[i]["y"] for i in I]).astype(float); E = np.concatenate([runs[i]["el"] for i in I]); X = np.concatenate([runs[i]["xing"] for i in I]); un = np.concatenate([runs[i].get("fix", np.zeros(len(runs[i]["xz"]), bool)) for i in I]); N = len(P)
    Tn = np.zeros_like(P)
    for a, b in zip(S[:-1], S[1:]): d = np.gradient(P[a:b], axis=0); Tn[a:b] = d / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
    Nn = np.c_[-Tn[:, 1], Tn[:, 0]]; dt = sample(P, lambda *b: raster("dtm", *b)); void = ndi.binary_dilation(~np.isfinite(dt), iterations=6) & ~(E & np.isfinite(dt)); void &= np.abs(P[:, 1] + 8192) > 15800; void |= ~np.isfinite(dt) & (np.abs(P[:, 0]) > 21400); dt = np.nan_to_num(sample(P, lambda *b: raster("dtm", *b), rank=12)).astype(float); t = np.where(E | un, Y, dt); bed = np.max([drawn(P + Nn * o) for o in (-2.9, -1.5, 0, 1.5, 2.9)], 0); w0 = np.where(void, 1e-3, np.where(un, 3, np.where(E, .22, 1.0)))
    raised = t + np.clip(bed - .08 - t, 0, .5); raised = np.where(X, drawn(P) - .28, raised); w0 = np.where(X & ~void, 6, w0)
    rows, cols, vals, m = [], [], [], 0
    def rowset(ix, co):                         # rows of a sparse matrix from (k, c) index and coefficient arrays
        nonlocal m
        k, c = ix.shape; rows.append(np.repeat(np.arange(m, m + k), c)); cols.append(ix.ravel()); vals.append(co.ravel()); m += k
    j = np.arange(1, N - 1); j = j[(O[j - 1] == O[j]) & (O[j + 1] == O[j])]; h1, h2 = np.hypot(*(P[j] - P[j - 1]).T).clip(1), np.hypot(*(P[j + 1] - P[j]).T).clip(1); K = 40.0
    rowset(np.c_[j - 1, j, j + 1], K * np.c_[1 / h1, -1 / h1 - 1 / h2, 1 / h2])
    ends = np.r_[S[:-1], S[1:] - 1]; tree = cKDTree(P); eq = [(e, q) for e, near in zip(ends, tree.query_ball_point(P[ends], .35)) for q in near if O[q] != O[e]]; eq = np.array(eq) if eq else np.zeros((0, 2), int); rowset(eq, np.tile([25.0, -25.0], (len(eq), 1)))
    inn = np.where(np.isin(eq[:, 0], S[:-1]), eq[:, 0] + 1, eq[:, 0] - 1) if len(eq) else np.zeros(0, int)         # same grade through a joint or switch
    for s in (-1, 1):
        q = eq[:, 1] + s; ok = (q >= 0) & (q < N); ok[ok] &= O[q[ok]] == O[eq[ok, 1]]; a, b, c = inn[ok], eq[ok, 1], q[ok]; da, dc = P[a] - P[b], P[c] - P[b]; la, lc = np.hypot(*da.T).clip(1), np.hypot(*dc.T).clip(1); k = (da * dc).sum(1) / la / lc < -.9; a, b, c, la, lc = a[k], b[k], c[k], la[k], lc[k]; rowset(np.c_[a, b, c], K * np.c_[1 / la, -1 / la - 1 / lc, 1 / lc])
    pr = tree.query_pairs(7.0, output_type="ndarray"); d = P[pr[:, 0]] - P[pr[:, 1]]; al = np.abs((d * Tn[pr[:, 0]]).sum(1)); k = (O[pr[:, 0]] != O[pr[:, 1]]) & (al < 3) & (np.abs(t[pr[:, 0]] - t[pr[:, 1]]) < 1.0) & (E[pr[:, 0]] == E[pr[:, 1]]) & (np.abs((Tn[pr[:, 0]] * Tn[pr[:, 1]]).sum(1)) > .95); pr = pr[k]; rowset(pr, np.tile([.35, -.35], (len(pr), 1)))
    A = sp.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), (m, N)); AtA = (A.T @ A).tocsc(); y = t.copy()
    for tgt, sc in ((t, 1e3), (t, 2.0), (t, .8), (t, .4), (t, .3), (raised, .3), (raised, .3)):
        r = np.abs(y - tgt) if sc < 1e3 else np.zeros(N); w = w0 ** 2 / (1 + (r / sc / np.where(E, 4, 1)) ** 2); y = spl.spsolve(AtA + sp.diags(w + 1e-6), w * tgt)
    log("rail stations", N, "grade change p50/95/99.9", *np.round(np.percentile(np.abs(y - Y), [50, 95, 99.9]), 2), "steepest p99.9 %.3f" % np.percentile(np.abs(np.diff(y)[O[1:] == O[:-1]]) / np.hypot(*np.diff(P, axis=0).T).clip(1)[O[1:] == O[:-1]], 99.9))
    q = bed - (y + .16); q = q[~X & ~E & ~void]; log("ground above ballast before %.1f%% after %.1f%%; more than 0.18 m %.1f%%, 0.5 m %.1f%%" % (100 * np.mean((bed - Y - .16)[~X & ~E & ~void] > 0), 100 * np.mean(q > 0), 100 * np.mean(q > .18), 100 * np.mean(q > .5)))
    for a, b, i in zip(S[:-1], S[1:], I):       # leave out what lies outside the surveyed area
        u = runs[i]; u["y0"] = u["y"]; u["y"] = y[a:b]; k = np.flatnonzero(~void[a:b]); u["n0"] = b - a
        if len(k) == b - a: continue
        lo, hi = (k[0], k[-1] + 1) if len(k) > 1 else (0, 0)
        for f in ("xz", "y", "y0", "g", "el", "xing", "fix"): u[f] = u[f][lo:hi]
    runs[:] = [u for u in runs if len(u["xz"]) > 1]


def lift(P, Y, E, O, N, W, base, log):
    """decks that the survey puts slightly under the drawn ground come up to it; walks that are far under it are not real. -> (Y, drop)"""
    rail = np.isin(base[O], [5, 6, 7]); k = np.flatnonzero(E & ~rail); g = np.max([drawn(P[k] + N[k] * W[k, None] * f) for f in (-.38, 0, .38)], 0); d = np.zeros(len(P)); d[k] = g + np.where(np.isin(base[O[k]], [4, 8]), .18, .06) - Y[k]; up = np.where(d > .7, 0, np.clip(d, 0, .7)); bad = d > .7; out = Y.copy(); drop = np.zeros(len(P), bool)
    for i in np.unique(O[k]):
        q = np.flatnonzero(O == i) if False else np.arange(np.searchsorted(O, i), np.searchsorted(O, i, "right")); foot = base[i] in (4, 8)
        if len(q) > 2: out[q] += np.maximum(ndi.gaussian_filter1d(ndi.maximum_filter1d(up[q], 3), 1.0, mode="nearest"), up[q])
        else: out[q] += up[q]
        if foot: drop[q] = bad[q]
    log("decks lifted", int((up > .02).sum()), "stations; far under the ground", int(bad.sum()), "of which walks (dropped)", int(drop.sum())); return out, drop


# how the underside of a segment is made: nothing can hang into the ground, because girders exist only where there is room for them
FILL, SLAB, GIRDERS = 0, 1, 2
def undersides(P, Y, ye, E, O, N, ext, kind, base, drop, xing, joint, R, thick, log):
    """per fine segment j -> j+1 (stored at j): mode, skip; per station: lowest and highest drawn ground under the deck.
    skip: decks: the ground draws this piece. tracks: street crossing, rails only."""
    n = len(P); of = np.array([-1, -.5, 0, .5, 1.0]); seg = np.r_[O[1:] == O[:-1], False]; rail = np.isin(base[O], [5, 6]); foot = np.isin(base[O], [4, 8]); live = np.ones(n, bool)
    off = np.where(of[None] < 0, -of[None] * -ext[:, :1], of[None] * ext[:, 1:]); G = np.full((n, 5), np.nan); k = np.flatnonzero(live)
    for c in range(5): G[k, c] = drawn(P[k] + N[k] * off[k, c, None])
    D = np.c_[ye[:, 0], (Y + ye[:, 0]) / 2, Y, (Y + ye[:, 1]) / 2, ye[:, 1]] - G; s = np.flatnonzero(seg & live & np.r_[live[1:], False]); clear = np.full(n, 99.0); top = np.full(n, -99.0); clear[s] = np.minimum(D[s], D[s + 1]).min(1); top[s] = np.maximum(D[s], D[s + 1]).max(1)
    L = np.r_[np.hypot(*np.diff(P, axis=0).T), 0]
    for f in (.25, .5, .75):                       # the drawn terrain between the stations
        q = s[L[s] > 3]; p = P[q] * (1 - f) + P[q + 1] * f; m = N[q] * (1 - f) + N[q + 1] * f
        for c in range(5): h = D[q, c] * (1 - f) + D[q + 1, c] * f + G[q, c] * (1 - f) + G[q + 1, c] * f - drawn(p + m * (off[q, c] * (1 - f) + off[q + 1, c] * f)[:, None]); clear[q] = np.minimum(clear[q], h)
    kd = kind[O]; th = np.array([thick.get(int(a), 1.0) for a in kd]); slab = np.where(rail, .5, np.where(foot, th, .32)); plain = foot | (kd >= 10) & ~np.isin(kd, [12, 17]); need_s = slab + np.where(foot, .35, .9); need_g = th + 1.3
    # something passes underneath: never wall it up
    low = [r for r in R if r["subtype"] in ("road", "rail") and len(r["xz"]) > 1 and not r["bridge"].all() and not r["tunnel"].all() and r["cls"] != "steps"]; lg = np.array([shapely.LineString(r["xz"]) for r in low], object); LT = STRtree(lg); es = s[E[s] | E[s + 1]]; sl = shapely.linestrings(np.stack([P[es], P[es + 1]], 1)); under = np.zeros(n, bool)
    a, b = LT.query(shapely.buffer(sl, 1.0), predicate="intersects")
    for i, j in zip(a, b):
        r = low[j]; k = int(np.argmin(np.hypot(*(r["xz"] - P[es[i]]).T)))
        if not r["bridge"][k] and not r["tunnel"][k] and r["y"][k] < Y[es[i]] - 2.6: under[es[i]] = True
    mode = np.zeros(n, np.uint8); skip = np.zeros(n, bool)
    for i in np.unique(O[es]):
        q = np.arange(np.searchsorted(O, i), np.searchsorted(O, i, "right"))[:-1]; ok = (E[q] | E[q + 1]) & ((clear[q] >= need_s[q]) | under[q] & (clear[q] >= slab[q] + .3)); lab, m = ndi.label(ok)
        for u in range(1, m + 1):
            w = q[lab == u]
            if L[w].sum() < 3.5 and not under[w].any(): continue
            g = clear[w] >= need_g[w]
            if plain[w[0]] or not g.any() or L[w][g].sum() < 5: mode[w] = SLAB
            else: mode[w[g]] = GIRDERS; mode[w[~g & under[w]]] = SLAB
    road = live & ~rail; q = np.flatnonzero(seg & road); skip[q] = ~(E[q] & E[q + 1]) & (top[q] < .35) | drop[q] | drop[q + 1]; q = np.flatnonzero(seg & rail); skip[q] = xing[q] & xing[q + 1]
    lo = np.nanmin(np.where(np.isnan(G), np.inf, G), 1); lo = np.where(np.isfinite(lo), lo, 0); log("segments: girders", int((mode == 2).sum()), "slab", int((mode == 1).sum()), "filled", int((mode[es] == 0).sum()), "left to the ground", int(skip.sum())); return mode, skip, lo, top


def covered_walks(S, log):
    """glazed walkways: keep only stretches that really bridge something, on an even floor"""
    I, P, Y, E, O, N, W, base, drop, keep = (S[k] for k in ("I", "P", "Y", "E", "O", "N", "W", "base", "drop", "keep")); nk = nd = 0
    from fix_railbeds import walls
    lm = RAW / "landmark_footprints.json"; ii = np.flatnonzero((base == 8) & keep); tl = {tuple(v) for i in ii for v in np.floor(P[I[i]:I[i + 1]] / TILE).astype(int)}; poly = [shapely.Polygon(w[0]) for c in tl for w in walls(c) if len(w[0]) > 2] + [shapely.Polygon(e["p"]) for e in (json.load(open(lm)) if lm.exists() else []) if "building" in e["k"]]; bt = STRtree(poly); held = lambda p: len(bt.query(shapely.Point(p), predicate="dwithin", distance=6)) > 0
    for i in np.flatnonzero((base == 8) & keep):
        q = np.arange(I[i], I[i + 1]); c = Y[q] - drawn(P[q]); L = np.r_[0, np.cumsum(np.hypot(*np.diff(P[q], axis=0).T))]; ok = E[q] & (c > 2.6) & (c < 16); lab, m = ndi.label(ok); good = np.zeros(len(q), bool)
        for u in range(1, m + 1):
            w = np.flatnonzero(lab == u)
            if L[w[-1]] - L[w[0]] < 10: continue
            f = np.polyfit(L[w], Y[q][w], 1); r = np.abs(Y[q][w] - np.polyval(f, L[w]))
            if abs(f[0]) > .08 or np.percentile(r, 80) > 1.6: continue
            if not (held(P[q[w[0]]]) and held(P[q[w[-1]]])): continue         # a box that touches no building at one end is not a walkway
            Y[q[w]] = np.polyval(f, L[w]); S["ye"][q[w]] = Y[q[w], None]; good[w] = True
        nk += good.any(); nd += not good.any(); drop[q] = ~good
        if not good.any(): keep[i] = False
    log("covered walks kept", nk, "dropped", nd)
