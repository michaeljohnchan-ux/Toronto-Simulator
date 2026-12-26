"""far blocks (4x4 tiles): only what reads on the horizon, from the finished tiles. Flat roofs, <= 8 vertices."""
import collections
import numpy as np, shapely
from common import *
from build_buildings_enc import write, decode, DIR


def simple(r):
    P = shapely.make_valid(shapely.Polygon(r)); P = max((p for p in shapely.get_parts([P]) if p.geom_type == "Polygon"), key=lambda p: p.area, default=None)
    if P is None: return None
    A = P.area
    for t in (0.5, 1, 2, 3, 4.5):
        q = P.simplify(t)
        if q.geom_type == "Polygon" and q.is_valid and len(q.exterior.coords) <= 9 and abs(q.area - A) < 0.08 * A: return np.asarray(q.exterior.coords)[:-1]
    m = P.minimum_rotated_rectangle
    if m.geom_type != "Polygon": return None
    c = P.centroid; k = np.sqrt(A / m.area); return np.asarray(shapely.affinity.scale(m, k, k, origin=c).exterior.coords)[:-1]


def far():
    import shapely.affinity
    T = collections.defaultdict(list); tot = nv = 0
    for p in DIR.glob("*_*.bin"): x, z = map(int, p.stem.split("_")); T[(x // 4, z // 4)].append((x, z, p))
    for (bx, bz), L in sorted(T.items()):
        out = []
        for x, z, p in sorted(L):
            B = collections.defaultdict(list)
            for v in decode(p, x * TILE, z * TILE): B[v["id"]].append(v)
            for vs in B.values():
                a = [shapely.Polygon(v["rings"][0]).area for v in vs]; top = max(v["h"] + v["rh"] * 0.5 for v in vs); keep = []
                if not (top > 13 or (max(a) > 900 and top > 5)): continue
                for v, A in zip(vs, a):
                    h = v["h"] + v["rh"] * 0.5
                    if v["min"] > 0.5 and (h - v["min"] < 3.0 or A < 60 and h - v["min"] < 15): continue
                    if v["min"] <= 0.5 and len(vs) > 1 and h < 0.12 * top and A < 1.15 * max(a): h = v["h"]
                    r = simple(v["rings"][0])
                    if r is not None: keep.append({**v, "rings": [r], "h": h, "rh": 0.0, "rt": 0, "name": None})
                out += keep
        if out: tot += write(DIR / "far" / f"{bx}_{bz}.bin", out, bx * 4 * TILE, bz * 4 * TILE, margin=256.0, scale=65536 / (4 * TILE + 512)); nv += len(out)
    print("far blocks", len(T), "volumes", nv, "bytes", tot)


if __name__ == "__main__": far()
