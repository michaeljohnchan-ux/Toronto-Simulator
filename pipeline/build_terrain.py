"""raw DTM -> public/data/terrain/<tx>_<tz>.bin (4 m core, 8 m elsewhere, 2 cm row-delta) + coarse.bin (64 m)."""
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy import ndimage as nd
from common import *
P = 24
def fill(a):
    m = np.isnan(a)
    if m.all(): return np.zeros_like(a)
    if m.any():
        i = nd.distance_transform_edt(m, return_distances=False, return_indices=True); a = a[tuple(i)]
        a = np.where(m & (a < 1.5), 0, a)
    return a
def one(t):
    tx, tz = t
    a = fill(raster("dtm", tx * TILE - P, tz * TILE - P, (tx + 1) * TILE + P, (tz + 1) * TILE + P))
    core = CORE[0] <= tx <= CORE[1] and CORE[2] <= tz <= CORE[3]
    s = 4 if core else 8
    g = nd.gaussian_filter(a, s * 0.45, mode="nearest")
    n = TILE // s + 1; c = np.arange(n) * s + P - 0.5       # node positions in pixel-centre index space
    h = nd.map_coordinates(g, np.meshgrid(c, c, indexing="ij"), order=1)
    base = float(np.floor(h.min())); q = np.round((h - base) / 0.02).astype(np.int32)
    d = np.diff(q, axis=1, prepend=0).astype(np.int16)
    write_gz(DATA / "terrain" / f"{tx}_{tz}.bin", pack_arrays({"n": n, "base": base}, {"d": d}))
    cc = nd.uniform_filter(a, 32)[P:P + TILE, P:P + TILE][::64, ::64]
    return tx, tz, cc
if __name__ == "__main__":
    T = [(x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1)]
    W, H = (TX1 - TX0 + 1) * 16, (TZ1 - TZ0 + 1) * 16; C = np.zeros((H, W), np.float32)
    with ProcessPoolExecutor() as ex:
        for tx, tz, cc in ex.map(one, T, chunksize=8): C[(tz - TZ0) * 16:(tz - TZ0) * 16 + 16, (tx - TX0) * 16:(tx - TX0) * 16 + 16] = cc
    write_gz(DATA / "terrain" / "coarse.bin", pack_arrays({"w": W, "hgt": H, "x0": TX0 * TILE, "z0": TZ0 * TILE, "step": 64}, {"h": np.round(C / 0.02).astype(np.int16)}))
    print("ok", C.min(), C.max())
