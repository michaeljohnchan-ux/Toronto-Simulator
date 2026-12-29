"""Quick stand-ins for public/textures/pbr/<name>/{color,normal,arm}.jpg so modules can be built before the real CC0 scans land."""
import json, numpy as np
from PIL import Image
from scipy import ndimage as nd
from common import ROOT
N = {"asphalt": ("55565a", 3, .92, 0), "asphalt_worn": ("6b6a68", 3, .9, 0), "concrete": ("a3a09a", 4, .85, 0), "concrete_panels": ("adaaa4", 4, .8, 0), "sidewalk": ("b1aea7", 3, .9, 0), "pavers": ("9c8f85", 2, .85, 0),
 "granite_pavers": ("8d8c8e", 2, .7, 0), "cobble": ("7c736b", 2, .85, 0), "brick_red": ("8e4a3a", 2, .85, 0), "brick_buff": ("c2a676", 2, .85, 0), "brick_brown": ("6e4a3b", 2, .85, 0), "brick_painted": ("d5d0c6", 2, .8, 0),
 "limestone": ("cbc2ae", 3, .8, 0), "sandstone": ("a8745a", 3, .85, 0), "granite_dark": ("3d3c40", 3, .35, 0), "marble": ("e2dfd9", 3, .3, 0), "stucco": ("d8cfbf", 3, .95, 0), "metal_panel": ("a9adb1", 3, .4, .8), "metal_brushed": ("b9bcc0", 2, .35, 1),
 "roof_copper": ("6fa08c", 3, .7, .3), "roof_shingles": ("5a534e", 2, .95, 0), "roof_gravel": ("9b968c", 3, .98, 0), "roof_tar": ("4a4a4b", 4, .9, 0), "wood_planks": ("9a7450", 2, .75, 0), "wood_dark": ("4b3323", 2, .6, 0),
 "grass": ("55702f", 3, .95, 0), "grass_dry": ("8c8650", 3, .95, 0), "dirt": ("6f5640", 3, .95, 0), "gravel": ("8a847b", 2, .95, 0), "sand": ("c9b48c", 3, .95, 0), "forest_floor": ("5b4a33", 3, .95, 0), "rock": ("7d7870", 4, .9, 0),
 "snow": ("eef2f7", 4, .8, 0), "bark": ("5c4a3b", 1, .95, 0), "ballast": ("7d7770", 2, .95, 0), "turf": ("3f7a35", 3, .9, 0), "tile_ceramic": ("d9dad7", 2, .2, 0), "terrazzo": ("b8b2a8", 2, .3, 0)}
P = ROOT / "public/textures/pbr"; idx = {}
for i, (k, (c, m, r, me)) in enumerate(N.items()):
    d = P / k; idx[k] = {"metres": m, "source": "placeholder"}
    if (d / "color.jpg").exists(): continue
    d.mkdir(parents=True, exist_ok=True); g = np.random.default_rng(i); n = sum(nd.gaussian_filter(g.standard_normal((256, 256)), s, mode="wrap") * s for s in (.7, 2, 6)); n /= n.std()
    rgb = np.array([int(c[j:j + 2], 16) for j in (0, 2, 4)], float); Image.fromarray(np.clip(rgb * (1 + .07 * n[..., None]), 0, 255).astype(np.uint8)).save(d / "color.jpg", quality=88)
    gx, gy = np.roll(n, -1, 1) - np.roll(n, 1, 1), np.roll(n, -1, 0) - np.roll(n, 1, 0); v = np.dstack([-gx * .25, gy * .25, np.ones_like(n)]); v /= np.linalg.norm(v, axis=2, keepdims=True); Image.fromarray(((v * .5 + .5) * 255).astype(np.uint8)).save(d / "normal.jpg", quality=90)
    Image.fromarray(np.clip(np.dstack([np.full_like(n, 245) + 5 * n, 255 * (r + .03 * n), np.full_like(n, me * 255)]), 0, 255).astype(np.uint8)).save(d / "arm.jpg", quality=88)
json.dump(idx, open(P / "index.json", "w"), indent=1); print(len(idx))
