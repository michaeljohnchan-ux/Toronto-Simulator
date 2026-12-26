"""Lighting data: city height field (sky occlusion + far sun shadows), canopy, road decks, street-lamp positions and night glow.
 -> public/data/lighting/lamps.bin          every lit road's lamps (x,z tile-local 1/32 m, y dm, kind), sorted by tile
 -> public/data/lighting/city.bin           16 m grids of the whole city
 -> public/data/lighting/core_<tx>_<tz>.bin 4 m heights + 8 m canopy/deck/glow for the downtown core
Heights are sqrt coded: h = (v/255)^2 * 560 m above ground.  Glow: E = (v/255)^2 * 4 (relative ground irradiance)."""
import sys, time
import numpy as np, shapely
from multiprocessing import Pool
from PIL import Image, ImageDraw
from common import *

OUT = DATA / "lighting"; TMP = RAW / "lighting"; TMP.mkdir(exist_ok=True)
HMAX, EMAX = 560.0, 4.0
enc = lambda v, m: np.clip(np.sqrt(np.clip(v, 0, m) / m) * 255 + .5, 0, 255).astype(np.uint8)
LIT = {"motorway": (52, 1.5, 12), "trunk": (40, 1.4, 11), "primary": (34, 1.25, 10), "secondary": (36, 1.15, 10), "tertiary": (40, 1.0, 9), "residential": (46, .8, 8), "unclassified": (46, .8, 8), "living_street": (36, .7, 6), "pedestrian": (24, .6, 5), "unknown": (70, .6, 7)}


def lamps():
    """x, z, y(head), intensity, kind (0 warm sodium, 1 warm-white LED, 2 neutral LED)."""
    src = RAW / "furn_lamps.npy"                     # surveyed heads (furniture module): same poles as the ones drawn
    if src.exists():
        A = np.load(src); return A[(A[:, 0] >= TX0 * TILE) & (A[:, 0] < (TX1 + 1) * TILE) & (A[:, 1] >= TZ0 * TILE) & (A[:, 1] < (TZ1 + 1) * TILE)]
    rows = []
    for r in roads(subtype="road"):
        k = LIT.get(r["cls"]); sub = r["sub"]
        if r["cls"] == "service" and sub == "parking_aisle": k = (45, .7, 8)
        if not k: continue
        sp, inten, hgt = k; c = r["xz"]; seg = np.hypot(*np.diff(c, axis=0).T); L = np.r_[0, np.cumsum(seg)]
        if L[-1] < sp * .4: continue
        h = fnv1a((r["name"] or r["id"]) + "l"); wide = r["width"] > 12
        n = max(1, int(L[-1] / sp + .3)) * (2 if wide else 1); s = (np.arange(n) + .5) * L[-1] / n
        i = np.clip(np.searchsorted(L, s) - 1, 0, len(seg) - 1); f = ((s - L[i]) / np.maximum(seg[i], 1e-6))[:, None]
        if r["tunnel"].any(): m = ~(r["tunnel"][i] | r["tunnel"][i + 1])
        else: m = np.ones(n, bool)
        p = c[i] * (1 - f) + c[i + 1] * f; d = (c[i + 1] - c[i]) / np.maximum(seg[i], 1e-6)[:, None]
        side = np.where((np.arange(n) + (h & 1)) % 2 == 0, 1., -1.) if wide else np.full(n, 1. if h & 1 else -1.)
        q = p + np.column_stack([-d[:, 1], d[:, 0]]) * (side * (r["width"] / 2 - .5))[:, None]
        y = r["y"][i] * (1 - f[:, 0]) + r["y"][i + 1] * f[:, 0] + hgt
        kind = (0 if h % 100 < 45 else 1 if h % 100 < 70 else 2) if r["cls"] not in ("motorway",) else 2
        rows.append(np.column_stack([q, y, np.full(n, inten), np.full(n, kind)])[m])
    A = np.concatenate(rows); return A[(A[:, 0] >= TX0 * TILE) & (A[:, 0] < (TX1 + 1) * TILE) & (A[:, 1] >= TZ0 * TILE) & (A[:, 1] < (TZ1 + 1) * TILE)]


def mask(polys, x0, z0, s=1):
    im = Image.new("L", (TILE // s, TILE // s)); d = ImageDraw.Draw(im)
    for g in polys:
        for p in shapely.get_parts(g):
            if p.geom_type != "Polygon" or p.is_empty: continue
            d.polygon([((x - x0) / s - .5, (z - z0) / s - .5) for x, z in p.exterior.coords], fill=1, outline=1)
            for h in p.interiors: d.polygon([((x - x0) / s - .5, (z - z0) / s - .5) for x, z in h.coords], fill=0)
    return np.asarray(im, bool)


def blk(a, n, f=np.mean):
    k = a.shape[0] // n; return f(a.reshape(n, k, n, k), axis=(1, 3))


G = {}
def init():
    G["L"] = np.load(TMP / "lamps.npy", mmap_mode="r"); G["D"] = np.load(TMP / "decks.npy")


def glow(tx, tz, n):
    """irradiance at the ground from the lamps on an n x n grid: (warm, neutral)"""
    x0, z0 = tx * TILE, tz * TILE; A = G["L"]; R = 60; A = A[(A[:, 0] > x0 - R) & (A[:, 0] < x0 + TILE + R) & (A[:, 1] > z0 - R) & (A[:, 1] < z0 + TILE + R)]
    st = 8; m = TILE // st; o = np.zeros((2, m, m), np.float32); k = R // st + 1
    for x, z, y, inten, kind in A:
        i, j = int((x - x0) // st), int((z - z0) // st); a, b, c, d = max(0, i - k), min(m, i + k + 1), max(0, j - k), min(m, j + k + 1)
        if a >= b or c >= d: continue
        gx = (np.arange(a, b) + .5) * st + x0 - x; gz = (np.arange(c, d) + .5) * st + z0 - z; r2 = gx[None] ** 2 + gz[:, None] ** 2
        e = inten * 9 ** 3 / (81 + r2) ** 1.5 * np.clip(1 - r2 / R ** 2, 0, 1) ** 2; w = (1., .45, 0.)[int(kind)]; o[0, c:d, a:b] += e * w; o[1, c:d, a:b] += e * (1 - w)
    return [blk(v, n) if n < m else v for v in o]


def tile(t):
    tx, tz = t; x0, z0, x1, z1 = b = (tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE); fn = TMP / f"{tx}_{tz}.npz"
    core = CORE[0] <= tx <= CORE[1] and CORE[2] <= tz <= CORE[3]
    if fn.exists() and "-g" in sys.argv:             # lamps changed: glow only
        z = dict(np.load(fn))
        for pre, nc in (("c_", 64), ("f_", 128)):
            if pre + "lw" in z: z[pre + "lw"], z[pre + "ln"] = (enc(v, EMAX) for v in glow(tx, tz, nc))
        np.savez(fn.with_suffix(".tmp.npz"), **z); fn.with_suffix(".tmp.npz").replace(fn)
        if core: write_gz(OUT / f"core_{tx}_{tz}.bin", pack_arrays({}, {k: z["f_" + k] for k in ("h", "c", "d", "lw", "ln")}))
        return t
    if fn.exists() and "-f" not in sys.argv: return t
    dsm, dtm = raster("dsm", *b), raster("dtm", *b); g = np.nan_to_num(dtm, nan=0.); a = np.nan_to_num(dsm - g, nan=0.); a[a < 0] = 0
    T = overture("building", ["geometry", "height", "is_underground"], b).to_pydict(); P = wkb_to_local(T["geometry"]) if T["geometry"] else []
    P = [(p, h) for p, h, u in zip(P, T["height"], T["is_underground"]) if not u]
    M = mask([p for p, _ in P], x0, z0)
    H = np.where(M, a, 0.)
    for p, h in P:                                   # towers finished after the lidar flight
        if h and h > 25:
            q = p.centroid; i, j = int(q.x - x0), int(q.y - z0)
            if 0 <= i < TILE and 0 <= j < TILE and np.median(a[max(0, j - 3):j + 4, max(0, i - 3):i + 4]) < h * .5: H = np.where(mask([p], x0, z0), np.maximum(H, h), H)
    D = np.zeros_like(a)
    B = G["D"]; B = B[(np.maximum(B[:, 0], B[:, 2]) > x0 - 30) & (np.minimum(B[:, 0], B[:, 2]) < x1 + 30) & (np.maximum(B[:, 1], B[:, 3]) > z0 - 30) & (np.minimum(B[:, 1], B[:, 3]) < z1 + 30)]
    for q in B: D = np.maximum(D, mask([shapely.LineString([q[:2], q[2:4]]).buffer(float(q[4]))], x0, z0) * q[5])
    C = (a > 3) & ~M & (D == 0); ch = np.where(C, a, 0)
    def grids(n, nc):
        cov = blk(M.astype(np.float32), n); h = blk(H, n, np.sum) / np.maximum(blk((H > 0).astype(np.float32), n, np.sum), 1)
        h = np.where(cov >= .5, h, 0) if n > 100 else h * np.clip(cov * 1.25, 0, 1)
        cc = blk(C.astype(np.float32), nc); hh = blk(ch, nc, np.sum) / np.maximum(blk(C.astype(np.float32), nc, np.sum), 1)
        c = (np.round(cc * 7).astype(np.uint8) << 4) | np.clip(np.round(hh / 2), 0, 15).astype(np.uint8); c[cc < .07] = 0
        lw, ln = glow(tx, tz, nc)
        return dict(h=enc(h, HMAX), c=c, d=enc(blk(D, nc, np.max), HMAX), lw=enc(lw, EMAX), ln=enc(ln, EMAX))
    np.savez(fn.with_suffix(".tmp.npz"), **{"c_" + k: v for k, v in grids(64, 64).items()}, **({"f_" + k: v for k, v in grids(256, 128).items()} if core else {}))
    fn.with_suffix(".tmp.npz").replace(fn)
    if core: z = np.load(fn); write_gz(OUT / f"core_{tx}_{tz}.bin", pack_arrays({}, {k: z["f_" + k] for k in ("h", "c", "d", "lw", "ln")}))
    return t


def decks():
    """x0, z0, x1, z1, half width, height above ground of every raised bridge piece (small table: workers never load the road network)."""
    o = []
    for r in roads():
        if r["subtype"] not in ("road", "rail"): continue
        b = r["bridge"]
        if not b.any(): continue
        c, y, g, w = r["xz"], r["y"], r["ground"], r["width"]
        for i in np.nonzero(b[:-1] & b[1:])[0]:
            hh = y[i:i + 2].mean() - g[i:i + 2].mean()
            if hh > 3.5: o.append([*c[i], *c[i + 1], w / 2 + .5, hh])
    return np.array(o, np.float32)


if __name__ == "__main__":
    t0 = time.time()
    for name, fn in (("lamps", lamps), ("decks", decks)):          # one at a time in a child, so the network is freed again
        if not (TMP / f"{name}.npy").exists():
            wait_for_memory(1.5)
            if os.fork() == 0: np.save(TMP / f"{name}.npy", fn()); os._exit(0)
            os.wait()
    A = np.load(TMP / "lamps.npy"); print("lamps", len(A), time.time() - t0, flush=True)
    tx, tz = np.floor(A[:, 0] / TILE).astype(int), np.floor(A[:, 1] / TILE).astype(int); o = np.lexsort((tx, tz)); A, tx, tz = A[o], tx[o], tz[o]
    idx = (tz - TZ0) * (TX1 - TX0 + 1) + tx - TX0; cnt = np.bincount(idx, minlength=(TX1 - TX0 + 1) * (TZ1 - TZ0 + 1)).astype(np.uint16)
    write_gz(OUT / "lamps.bin", pack_arrays({"tx0": TX0, "tz0": TZ0, "w": TX1 - TX0 + 1, "h": TZ1 - TZ0 + 1}, {"count": cnt, "x": np.round((A[:, 0] - tx * TILE) * 32).astype(np.uint16), "z": np.round((A[:, 1] - tz * TILE) * 32).astype(np.uint16),
        "y": np.round(A[:, 2] * 10).astype(np.int16), "k": (A[:, 4].astype(np.uint8) | (np.round(A[:, 3] * 10).astype(np.uint8) << 2)).astype(np.uint8)}))
    del A, tx, tz, idx, o
    order = sorted([(x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1)], key=lambda t: not (CORE[0] <= t[0] <= CORE[1] and CORE[2] <= t[1] <= CORE[3]))
    wait_for_memory(2.5)
    with Pool(2, init, maxtasksperchild=40) as p:
        for i, t in enumerate(p.imap_unordered(tile, order)):
            if i % 40 == 0: print(i, t, round(time.time() - t0), flush=True)
    W, Hh = (TX1 - TX0 + 1) * 64, (TZ1 - TZ0 + 1) * 64; big = {k: np.zeros((Hh, W), np.uint8) for k in ("h", "c", "lw", "ln")}
    for x, z in order:
        q = np.load(TMP / f"{x}_{z}.npz")
        for k in big: big[k][(z - TZ0) * 64:(z - TZ0 + 1) * 64, (x - TX0) * 64:(x - TX0 + 1) * 64] = q["c_" + k]
    write_gz(OUT / "city.bin", pack_arrays({"x0": TX0 * TILE, "z0": TZ0 * TILE, "step": 16, "w": W, "h": Hh}, big)); print("done", time.time() - t0)
