"""City of Toronto 3D Massing 2026 (Open Government Licence - Toronto) -> RAW/bld/cp/<tx>_<tz>.pkl and RAW/bld/gcc.pkl.
'City Planning' features are true 3D models: every face is rasterised at 0.5 m into a crisp model height field (roof elevation).
'Geospatial Competency Centre' features are footprint prisms: kept as polygons + height.
The multipatch geodatabase has a geometry type the usual bindings refuse, so OGR is driven through ctypes."""
import collections, ctypes, glob, os, pickle, sys, time
import numpy as np, shapely
from numba import njit
from pyproj import Transformer
from common import *

OD = RAW / "opendata"; OUT = RAW / "bld"
_t = Transformer.from_crs(3857, 26917, always_xy=True)


def to_local(x, y):
    e, n = _t.transform(x, y); return np.asarray(e) - E0, N0 - np.asarray(n)


@njit(cache=True)
def parse(b, maxp, maxr):
    """ISO WKB (any nesting of polygon-like Z types) -> coords, ring starts, face starts (in rings)."""
    P = np.empty((maxp, 3)); R = np.zeros(maxr + 1, np.int64); F = np.zeros(maxr + 1, np.int64); np_, nr, nf = 0, 0, 0; o = 0; n = len(b)
    def u32(o): return int(b[o]) | int(b[o + 1]) << 8 | int(b[o + 2]) << 16 | int(b[o + 3]) << 24
    while o + 9 <= n:
        t = u32(o + 1); c = u32(o + 5); o += 9; k = t % 1000
        if k in (3, 17):
            dim = 3 if t >= 1000 else 2
            for _ in range(c):
                m = u32(o); o += 4; v = b[o:o + m * dim * 8].copy().view(np.float64); o += m * dim * 8
                for i in range(m - 1):
                    P[np_, 0] = v[i * dim]; P[np_, 1] = v[i * dim + 1]; P[np_, 2] = v[i * dim + 2] if dim == 3 else 0; np_ += 1
                nr += 1; R[nr] = np_
            nf += 1; F[nf] = nr
        elif k in (6, 7, 15, 16): continue            # container: members follow
        else: break
    return P[:np_].copy(), R[:nr + 1].copy(), F[:nf + 1].copy()


@njit(cache=True)
def zbuf(P, R, F, x0, z0, w, h, s):
    """max elevation of all faces per cell."""
    o = np.full((h, w), np.nan, np.float32); buf = np.empty(4096)
    for f in range(len(F) - 1):
        a0, a1 = R[F[f]], R[F[f] + 1]
        if a1 - a0 < 3: continue
        nx = ny = nz = 0.0; j = a1 - 1; cx = cy = cz = 0.0
        for i in range(a0, a1):
            nx += (P[j, 1] - P[i, 1]) * (P[j, 2] + P[i, 2]); ny += (P[j, 2] - P[i, 2]) * (P[j, 0] + P[i, 0]); nz += (P[j, 0] - P[i, 0]) * (P[j, 1] + P[i, 1]); cx += P[i, 0]; cy += P[i, 1]; cz += P[i, 2]; j = i
        l = np.sqrt(nx * nx + ny * ny + nz * nz)
        if l < 1e-6 or abs(nz) / l < 0.08: continue
        k = a1 - a0; cx /= k; cy /= k; cz /= k; b0, b1 = R[F[f]], R[F[f + 1]]; lo, hi = P[a0:a1, 1].min(), P[a0:a1, 1].max(); zl, zh = P[a0:a1, 2].min(), P[a0:a1, 2].max()
        for r in range(max(0, int((lo - z0) / s - 0.5)), min(h - 1, int((hi - z0) / s + 0.5)) + 1):
            y = z0 + (r + 0.5) * s; q = 0
            for g in range(F[f], F[f + 1]):
                j = R[g + 1] - 1
                for i in range(R[g], R[g + 1]):
                    if (P[j, 1] > y) != (P[i, 1] > y) and q < 4096: buf[q] = P[j, 0] + (y - P[j, 1]) / (P[i, 1] - P[j, 1]) * (P[i, 0] - P[j, 0]); q += 1
                    j = i
            c = np.sort(buf[:q])
            for p in range(0, q - 1, 2):
                for i in range(max(0, int(np.ceil((c[p] - x0) / s - 0.5))), min(w - 1, int(np.floor((c[p + 1] - x0) / s - 0.5))) + 1):
                    v = cz - ((x0 + (i + 0.5) * s - cx) * nx + (y - cy) * ny) / nz; v = min(zh, max(zl, v))
                    if not (o[r, i] >= v): o[r, i] = v
    return o


def ogr():
    import pyogrio
    L = ctypes.CDLL(glob.glob(os.path.join(os.path.dirname(os.path.dirname(pyogrio.__file__)), "pyogrio.libs", "libgdal*"))[0]); V, C, I = ctypes.c_void_p, ctypes.c_char_p, ctypes.c_int
    def fn(n, r, *a): f = getattr(L, n); f.restype = r; f.argtypes = a; return f
    fn("GDALAllRegister", None)(); ds = fn("GDALOpenEx", V, C, ctypes.c_uint, V, V, V)(glob.glob(str(OD / "x_multipatch26" / "*.gdb"))[0].encode(), 4, None, None, None)
    gl = fn("GDALDatasetGetLayer", V, V, I); nf = fn("OGR_L_GetNextFeature", V, V); gr = fn("OGR_F_GetGeometryRef", V, V); fs = fn("OGR_F_GetFieldAsString", C, V, I); fx = fn("OGR_F_GetFieldIndex", I, V, C)
    ws = fn("OGR_G_WkbSize", I, V); ew = fn("OGR_G_ExportToIsoWkb", I, V, I, ctypes.c_char_p); de = fn("OGR_F_Destroy", None, V)
    for i in range(fn("GDALDatasetGetLayerCount", I, V)(ds)):
        l = gl(ds, i)
        while True:
            f = nf(l)
            if not f: break
            g = gr(f)
            if g and fs(f, fx(f, b"source")).startswith(b"City"):
                b = ctypes.create_string_buffer(ws(g)); ew(g, 1, b); yield int(float(fs(f, fx(f, b"buildingid")))), float(fs(f, fx(f, b"bldheight")) or 0), np.frombuffer(b.raw, np.uint8)
            de(f)


def models():
    t0 = time.time(); T = collections.defaultdict(list); n = 0
    for bid, h, b in ogr():
        P, R, F = parse(b, len(b) // 24 + 8, len(b) // 16 + 8)
        if len(P) < 4: continue
        x, z = to_local(P[:, 0], P[:, 1]); y = P[:, 2] - LAKE_ELEV; P = np.column_stack([x, z, y])
        x0, z0 = np.floor(x.min()) - 1, np.floor(z.min()) - 1; w, d = int((x.max() - x0 + 2) * 2), int((z.max() - z0 + 2) * 2)
        if w * d > 3e7: print("huge", bid, w, d); continue
        o = zbuf(P, R, F, x0, z0, w, d, 0.5); cx, cz = (x.min() + x.max()) / 2, (z.min() + z.max()) / 2
        T[(int(cx // TILE), int(cz // TILE))].append(dict(id=bid, h=h, x0=x0, z0=z0, y=np.where(np.isnan(o), -32768, np.round(o * 50)).astype(np.int16), ymin=float(y.min()), ymax=float(y.max()), faces=len(F) - 1)); n += 1
        if n % 500 == 0: print(n, round(time.time() - t0), flush=True)
    (OUT / "cp").mkdir(parents=True, exist_ok=True)
    for (x, z), v in T.items(): pickle.dump(v, open(OUT / "cp" / f"{x}_{z}.pkl", "wb"), protocol=5)
    print("models", n, "tiles", len(T), round(time.time() - t0))


def prisms():
    import pyogrio
    p = str(OD / "x_massing26" / "3DMassingShapefile_2026_WGS84.shp"); N = pyogrio.read_info(p)["features"]; T = collections.defaultdict(list)
    for s in range(0, N, 200000):
        _, _, g, (bid, src, be, h) = pyogrio.raw.read(p, skip_features=s, max_features=200000, columns=["buildingid", "source", "baseelev", "bldgheight"], force_2d=True)
        k = np.flatnonzero(src != "City Planning")
        if not len(k): continue
        g = shapely.transform(shapely.from_wkb(g[k]), lambda a: np.column_stack(to_local(a[:, 0], a[:, 1]))); c = shapely.centroid(g); tx, tz = np.floor(shapely.get_x(c) / TILE), np.floor(shapely.get_y(c) / TILE)
        for i, q in enumerate(k):
            if tx[i] == tx[i]: T[(int(tx[i]), int(tz[i]))].append((int(bid[q]), g[i], float(be[q]) - LAKE_ELEV, float(h[q])))
        print(s, len(k), flush=True)
    pickle.dump(dict(T), open(OUT / "gcc.pkl", "wb"), protocol=5); print("prisms", sum(map(len, T.values())))


if __name__ == "__main__":
    if "models" in sys.argv: models()
    if "prisms" in sys.argv: prisms()
