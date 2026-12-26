"""Lowers the drawn terrain (public/data/terrain/<tile>.bin) under railway beds, where the grid (4 m core, 8 m elsewhere) or leftovers of
bridges in the lidar "bare earth" stand above the ballast. Needs RAW/structures_stage1.pkl (build_structures.py 1). Only ever lowers grid nodes next to a track.
python3 fix_railbeds.py            writes the changed tiles to RAW/terrain_railbeds and prints what would change
python3 fix_railbeds.py --apply    copies them over public/data/terrain; the originals go to RAW/terrain_before_railbeds"""
import gzip, json, pickle, shutil, struct, sys
import numpy as np, shapely
from shapely.strtree import STRtree
from common import *
from build_structures_rails import drawn, terrain_tile, _T
from fix_underpasses import MOTOR
OUT, BAK, DST = RAW / "terrain_railbeds", RAW / "terrain_before_railbeds", DATA / "terrain"

def walls(c, roof=False):
    """wall samples of one tile: position, lowest ground the building can stand (its wall ends at `base`), polygon"""
    f = DATA / "buildings" / f"{c[0]}_{c[1]}.bin"; out = []
    if f.exists():
        b = f.read_bytes(); b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b; n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); T = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4"); a = {k: np.frombuffer(b, T[t], m, 4 + n + o) for k, (t, o, m) in h["arrays"].items()}
        xy = a["xz"].reshape(-1, 2) / 40 - 256 + np.array(c) * TILE
        for i in range(h["meta"]["n"]):
            if a["min"][i] < 20: out.append((xy[a["vert0"][a["ring0"][i]]:a["vert0"][a["ring0"][i] + 1]], a["base"][i] / 20) + (((a["base"][i] + a["h"][i]) / 20,) if roof else ()))        # parts that start higher up stand on something else
    return out


def main():
    if BAK.exists():                               # always start from the untouched tiles
        for f in BAK.glob("*.bin"): _T[(*map(int, f.stem.split("_")), "None")] = terrain_tile(*map(int, f.stem.split("_")), BAK)
    S = pickle.load(open(RAW / "structures_stage1.pkl", "rb")); I, P, Y, E, N, base, keep, X = (S[k] for k in ("I", "P", "Y", "E", "N", "base", "keep", "xing")); O = S["O"]
    j = np.flatnonzero(O[1:] == O[:-1]); j = j[np.isin(base[O[j]], [5, 6]) & keep[O[j]] & ~(X[j] & X[j + 1])]; p, t = [], []
    for f in np.arange(0, 1, .2):
        for o in np.arange(-3.6, 3.7, 1.2): p.append(P[j] * (1 - f) + P[j + 1] * f + N[j] * o); t.append(Y[j] * (1 - f) + Y[j + 1] * f + .06)
    p, t = np.concatenate(p), np.concatenate(t); g = drawn(p); k = g > t; print("bed samples", len(p), "ground above ballast - 0.1 m: %.2f%%" % (100 * k.mean()))
    ti = np.floor(p / TILE).astype(int); street = [r for r in roads() if r["subtype"] == "road" and r["cls"] in MOTOR and len(r["xz"]) > 1 and not r["bridge"].any() and not r["tunnel"].any()]; rt = STRtree([shapely.LineString(r["xz"]).buffer(r["width"] / 2 + 1) for r in street]); tracks = STRtree(shapely.linestrings(np.stack([P[j], P[j + 1]], 1)))
    new = {}; need = {}; pad = [(a, b) for a in (-1, 0, 1) for b in (-1, 0, 1)]
    for dx, dz in pad:                             # nodes on tile borders exist in both tiles
        T = ti[k] + [dx, dz]; key = [tuple(v) for v in np.unique(T, axis=0)]
        for c in key:
            h = terrain_tile(*c)
            if h is None: continue
            m = (T == c).all(1); n = len(h); st = TILE / (n - 1); q = (p[k][m] - np.array(c) * TILE) / st; i0 = np.floor(q).astype(int); w = need.setdefault(c, np.full((n, n), 1e9))
            for a in (0, 1):
                for b in (0, 1):
                    i = i0 + [a, b]; ok = (i >= 0).all(1) & (i < n).all(1); np.minimum.at(w, (i[ok, 1], i[ok, 0]), t[k][m][ok])
    # nothing may lose the ground under its walls: a wall sample keeps old - 0.3 m, or its own foot if that is lower. Exempt: the opening where a track runs into or under a building.
    lm = RAW / "landmark_footprints.json"; marks = [(np.array(e["p"], float), 1e3) for e in json.load(open(lm))] if lm.exists() else print("NO landmark footprints: landmarks are not guarded") or []; W, F = [], []
    tl = sorted(need); box = shapely.box(*np.array([[c[0] * TILE - 20, c[1] * TILE - 20, (c[0] + 1) * TILE + 20, (c[1] + 1) * TILE + 20] for c in tl]).T); bt = STRtree(box)
    for poly, foot in [w for c in tl for w in walls(c)] + [m for m in marks if len(bt.query(shapely.Polygon(m[0])))]:
        d = np.diff(np.r_[poly, poly[:1]], axis=0); m = np.maximum(np.ceil(np.hypot(*d.T) / .75).astype(int), 1); q = np.concatenate([poly[i] + d[i] * (np.arange(m[i]) / m[i])[:, None] for i in range(len(poly))]); W.append(q); F.append(np.full(len(q), foot))
    W, F = np.concatenate(W), np.concatenate(F); near = np.zeros(len(W), bool); a, _ = tracks.query(shapely.points(W), predicate="dwithin", distance=27); near[a] = True; W, F = W[near], F[near]; ex = np.zeros(len(W), bool); a, _ = tracks.query(shapely.points(W), predicate="dwithin", distance=2.6); ex[a] = True; W, F = W[~ex], F[~ex]; old = drawn(W); floor = np.minimum(old - .24, F)
    hb = np.concatenate([P[j] * (1 - f) + P[j + 1] * f + N[j] * o for f in (0, .25, .5, .75) for o in (-1.6, 0, 1.6)]); hy = np.concatenate([Y[j] * (1 - f) + Y[j + 1] * f for f in (0, .25, .5, .75) for o in (-1.6, 0, 1.6)]); ho = drawn(hb); m = np.abs(ho - hy) < 1.5       # an upper track keeps its embankment when a lower one runs beside it
    W, floor = np.r_[W, hb[m]], np.r_[floor, np.minimum(ho[m], hy[m]) - .3]; new = {c: np.where(need[c] < terrain_tile(*c) - .01, need[c], terrain_tile(*c)) for c in tl}; org = {c: terrain_tile(*c) for c in tl}
    ti = np.floor(W / TILE).astype(int); kept = 0
    for c in tl:                                   # raise nodes back until every wall is satisfied (borders are redone by the neighbour below)
        m = (np.abs(W - (np.array(c) + .5) * TILE) <= TILE / 2 + .01).all(1)
        if not m.any(): continue
        n = len(org[c]); st = TILE / (n - 1); q = np.clip((W[m] - np.array(c) * TILE) / st, 0, n - 1.0001); i = q.astype(int); u, v = (q - i).T; x, z = i.T; h = new[c]; o = org[c]; ix = [(z, x, (1 - u) * (1 - v)), (z, x + 1, u * (1 - v)), (z + 1, x, (1 - u) * v), (z + 1, x + 1, u * v)]; h0 = h.copy()
        for _ in range(400):
            d = floor[m] - sum(h[a, b] * w for a, b, w in ix); k2 = d > .005
            if not k2.any(): break
            s2 = sum(w * w for *_, w in ix)
            for a, b, w in ix: g_ = np.zeros_like(h); np.maximum.at(g_, (a[k2], b[k2]), (d * w / s2)[k2]); h += g_
            np.minimum(h, o, out=h)
        kept += int((h > h0 + .01).sum())
    for c in tl:                                   # one height per shared border node: the higher
        for d_, e1, e2 in (((1, 0), np.s_[:, -1], np.s_[:, 0]), ((0, 1), np.s_[-1, :], np.s_[0, :])):
            c2 = (c[0] + d_[0], c[1] + d_[1])
            if c2 in new and new[c][e1].shape == new[c2][e2].shape: v = np.maximum(new[c][e1], new[c2][e2]); new[c][e1] = v; new[c2][e2] = v
    need = {c: new[c] for c in tl}; print("nodes held up for walls", kept)
    held = []; tot = []; OUT.mkdir(exist_ok=True); [f.unlink() for f in OUT.glob("*.bin")]
    for c, w in need.items():
        h = terrain_tile(*c); st = TILE / (len(h) - 1); r, q = np.nonzero(w < h - .01); xy = np.c_[q, r] * st + np.array(c) * TILE; pt = shapely.points(xy); inroad = np.zeros(len(r), bool)
        if len(r):
            a, _ = rt.query(pt, predicate="within"); inroad[a] = True; a, _ = tracks.query(pt, predicate="dwithin", distance=4.0); inroad[a] = False      # a street beside the line keeps its height
        held += [(round(float(h[r[u], q[u]] - w[r[u], q[u]]), 2), *xy[u].round().astype(int).tolist()) for u in np.flatnonzero(inroad)]; r, q = r[~inroad], q[~inroad]
        if not len(r): continue
        a = h.copy(); a[r, q] = w[r, q]; tot += [(float(h[u, v] - w[u, v]), c, float(v * st + c[0] * TILE), float(u * st + c[1] * TILE)) for u, v in zip(r, q)]
        b = float(np.floor(a.min())); z = np.round((a - b) / .02).astype(np.int32); write_gz(OUT / f"{c[0]}_{c[1]}.bin", pack_arrays({"n": len(a), "base": b}, {"d": np.diff(z, axis=1, prepend=0).astype(np.int16)}))
    d = np.array([v[0] for v in tot]); print("tiles", len(list(OUT.glob('*.bin'))), "grid nodes lowered", len(d), "median %.2f p95 %.2f max %.2f m" % (np.median(d), np.percentile(d, 95), d.max()), "| left alone in streets", len(held))
    seen = []
    for v in sorted(tot, key=lambda v: -v[0]):
        if all(np.hypot(v[2] - s[0], v[3] - s[1]) > 150 for s in seen):
            seen.append((v[2], v[3])); print("   %.2f m at %d, %d" % (v[0], v[2], v[3]))
            if len(seen) >= 15: break
    if "--apply" in sys.argv:
        BAK.mkdir(exist_ok=True)
        for f in BAK.glob("*.bin"): shutil.copy2(f, DST / f.name)
        for f in OUT.glob("*.bin"):
            if not (BAK / f.name).exists(): shutil.copy2(DST / f.name, BAK / f.name)
            shutil.copy2(f, DST / f.name)
        print("applied")

if __name__ == "__main__": main()
