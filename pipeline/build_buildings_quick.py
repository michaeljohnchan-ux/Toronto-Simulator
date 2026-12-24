"""First-pass tiles: footprints + median lidar height only (superseded by build_buildings.py, kept as a fast smoke test)."""
import pickle, sys
import shapely
from common import *
from build_buildings_enc import write, DIR
from build_buildings_geom import mask, main_axis, rings_of

def quick(tx, tz):
    p = RAW / "bld" / "prep" / f"{tx}_{tz}.pkl"
    if not p.exists(): return 0
    B = pickle.load(open(p, "rb")); M = 256; x0, z0 = tx * TILE - M, tz * TILE - M; S = TILE + 2 * M
    top, gnd = raster("dsm", x0, z0, x0 + S, z0 + S), raster("dtm", x0, z0, x0 + S, z0 + S); vols = []
    for b in sorted(B, key=lambda b: (b["cen"][1] // 64, b["cen"][0])):
        P = shapely.simplify(b["poly"], 0.15); a, c, d, e = map(int, np.floor(P.bounds)); a -= 1; c -= 1; d += 2; e += 2
        if a < x0 or c < z0 or d > x0 + S or e > z0 + S or P.geom_type != "Polygon": continue
        s = np.s_[c - z0:e - z0, a - x0:d - x0]; E = P.buffer(-1); m = mask(E if E.area > 8 and E.geom_type == "Polygon" else P, a, c, d - a, e - c); g = gnd[s][m]; t = top[s][m]
        if not len(t) or np.isnan(t).all(): base, h = 0.0, b["height"] or 6.0
        else: base = float(np.nanmin(g)) if not np.isnan(g).all() else 0.0; h = float(np.nanmedian(t)) - base
        if h < 2.5: h = b["height"] or (b["floors"] or 1) * 3.2
        A = P.area; cl = b["cls"]; fr = np.arctan2(b["front"][1] - b["cen"][1], b["front"][0] - b["cen"][0]); ax = main_axis(P)
        st = 1 if h > 90 else 5 if cl == "apartments" and h > 30 else 6 if h > 18 else 17 if A < 45 else 13 if cl == "retail" else 14 if cl == "industrial" else 15 if cl == "school" else 7 if A < 260 else 3
        vols.append(dict(rings=rings_of(P), id=fnv1a(b["id"]), base=base, min=0, h=h, rh=0, rt=0, rd=ax, style=st, wall=(150, 90, 70) if st in (5, 6, 7) else (150, 150, 148), roof=(90, 88, 86), fl=max(1, round(h / 3.2)), flags=2 if b["ret"] else 0, front=ax + round((fr - ax) / (np.pi / 2)) * np.pi / 2, name=b["name"]))
    return write(DIR / f"{tx}_{tz}.bin", vols, tx * TILE, tz * TILE)

if __name__ == "__main__":
    n = sum(quick(x, z) for x in range(CORE[0], CORE[1] + 1) for z in range(CORE[2], CORE[3] + 1)); print("bytes", n)
