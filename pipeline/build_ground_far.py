"""Horizon splat: far.webp (16 m/px Sentinel-2 albedo, sRGB(2*reflectance)), far_l.webp (8 m/px luminance detail from the class raster, 128 = neutral), far.bin (lake mask 16 m)."""
import numpy as np, shapely
from PIL import Image
from scipy import ndimage as nd
from rasterio import features
from rasterio.transform import Affine
from common import *
from build_ground import C, OUT, TMP
from build_ground_tiles import s2grid
ALB = {"BED": .03, "ROAD": .11, "JUNCTION": .11, "TRACK": .17, "CROSSWALK": .18, "BIKE": .11, "LANE": .13, "SERVICE": .12, "LOT": .12, "STALL": .12, "DRIVEWAY": .14, "SIDEWALK": .26, "PAVE": .22, "CURB": .28, "MEDIAN": .22, "PLAZA": .24, "WALK": .25, "APRON": .2, "GRASS": .075, "LAWN": .07, "PITCH": .08, "WOODS": .04, "SAND": .3, "DIRT": .18, "GRAVEL": .2, "BALLAST": .14, "COURT": .1, "RUNWAY": .12, "GARDEN": .07}
def main():
    X0, Z0, W, H = TX0 * TILE, TZ0 * TILE, (TX1 - TX0 + 1) * 64, (TZ1 - TZ0 + 1) * 64
    X, Z = np.meshgrid(X0 + (np.arange(W) + .5) * 16, Z0 + (np.arange(H) + .5) * 16); a = np.clip(s2grid("rgb", X, Z), 0, .5) * 2; a = np.where(a < .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055)
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(OUT / "far.webp", quality=82, method=6)
    T = overture("water", ["geometry", "class"]).to_pylist(); g = wkb_to_local([t["geometry"] for t in T]); k = np.isin(shapely.get_type_id(g), (3, 6)) & np.array([t["class"] not in ("swimming_pool",) for t in T]); bb = shapely.box(X0, Z0, X0 + W * 16, Z0 + H * 16); g = shapely.intersection(shapely.make_valid(g[k]), bb); g = g[shapely.area(g) > 400]
    m = features.rasterize(((q, 255) for q in g), (H * 2, W * 2), transform=Affine(8, 0, X0, 0, 8, Z0)).reshape(H, 2, W, 2).mean((1, 3)); cz = nd.zoom(np.zeros((1, 1)), 1)
    import gzip; b = gzip.decompress((DATA / "terrain" / "coarse.bin").read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); o = h["arrays"]["h"]; c = np.frombuffer(b, np.int16, o[2], 4 + n + o[1]).reshape(h["meta"]["hgt"], h["meta"]["w"]) * .02
    low = np.kron(nd.minimum_filter(c, 3), np.ones((4, 4))) < 1.3; write_gz(OUT / "far.bin", pack_arrays({"w": W, "h": H, "x0": X0, "z0": Z0, "step": 16}, {"m": np.where(low, m, 0).astype(np.uint8)}))
    lut = np.full(64, .12, np.float32)
    for k_, v in C.items(): lut[v + 1] = ALB.get(k_, .12)
    L = np.full((H * 2, W * 2), np.nan, np.float32); nt = 0
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            f = TMP / f"c{tx}_{tz}.npz"
            if f.exists(): L[(tz - TZ0) * 128:(tz - TZ0 + 1) * 128, (tx - TX0) * 128:(tx - TX0 + 1) * 128] = lut[np.load(f)["c"]].reshape(128, 2, 128, 2).mean((1, 3)); nt += 1
    w = ~np.isnan(L); f0 = np.where(w, L, 0); lo = nd.gaussian_filter(f0, 3) / np.maximum(nd.gaussian_filter(w.astype(np.float32), 3), 1e-3); d = np.where(w, L / np.maximum(lo, .02), 1); Image.fromarray(np.clip(128 * d, 0, 255).astype(np.uint8)).save(OUT / "far_l.webp", quality=35, method=6)
    print("far", W, H, "tiles", nt, [(p.name, p.stat().st_size) for p in OUT.glob("far*")])
