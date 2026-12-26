"""Player data: public/data/player/world.bin
   water   4 m water mask, 1 bit per cell, per 1024 m tile (index: tile -> row, 0xFFFF = dry, 0xFFFE = all water)
   docks   Bike Share Toronto stations (x,z,capacity,heading along the nearest street) + names in meta.
Source: Overture Maps water / infrastructure (OpenStreetMap, ODbL)."""
import json
import numpy as np, shapely
from rasterio.features import rasterize
from rasterio.transform import Affine
from common import *

S, N = 4, TILE // 4
KEEP = {("lake", "lake"), ("lake", "oxbow"), ("river", "river"), ("water", "water"), ("pond", "pond"), ("physical", "bay"), ("physical", "strait"),
        ("canal", "canal"), ("reservoir", "reservoir"), ("reservoir", "basin")}


def water():
    t = overture("water", ["subtype", "class", "geometry"])
    k = [(a, b) in KEEP for a, b in zip(t["subtype"].to_pylist(), t["class"].to_pylist())]
    g = wkb_to_local(np.array(t["geometry"].to_pylist(), dtype=object)[k])
    g = g[np.isin(shapely.get_type_id(g), (3, 6))]
    box = shapely.box(TX0 * TILE - 50, TZ0 * TILE - 50, (TX1 + 1) * TILE + 50, (TZ1 + 1) * TILE + 50)
    g = shapely.intersection(shapely.make_valid(g), box); g = g[~shapely.is_empty(g)]
    tree = shapely.STRtree(g); idx, rows = [], []
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            b = shapely.box(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE)
            h = tree.query(b, predicate="intersects")
            if not len(h): idx.append(0xFFFF); continue
            c = shapely.intersection(g[h], b); c = [q for q in c if q.area > 1]
            if not c: idx.append(0xFFFF); continue
            m = rasterize(c, out_shape=(N, N), transform=Affine(S, 0, tx * TILE, 0, S, tz * TILE), fill=0, default_value=1, dtype=np.uint8)
            if m.all(): idx.append(0xFFFE); continue
            if not m.any(): idx.append(0xFFFF); continue
            idx.append(len(rows)); rows.append(np.packbits(m, bitorder="little"))
    return np.array(idx, np.uint16), np.concatenate(rows)


def docks():
    t = overture("infrastructure", ["class", "names", "source_tags", "geometry"])
    m = np.array(t["class"].to_pylist()) == "bicycle_rental"
    t = t.filter(m); pts = shapely.centroid(wkb_to_local(t["geometry"].to_pylist())); R = roads(subtype="road")
    segs, hd = [], []
    for r in R:
        if r["cls"] in ("footway", "steps", "path", "cycleway", "service", "pedestrian", "track", "motorway"): continue
        a = r["xz"]; segs += list(shapely.linestrings(np.stack([a[:-1], a[1:]], 1))); d = np.diff(a, axis=0); hd += list(np.arctan2(d[:, 0], -d[:, 1]))
    tree = shapely.STRtree(segs); near = tree.query_nearest(pts, all_matches=False)[1]
    names, xz, meta = [], [], []
    for p, tags, nm, j in zip(pts, t["source_tags"].to_pylist(), t["names"].to_pylist(), near):
        tags = dict(tags or [])
        if "Bike Share" not in tags.get("brand", "") + tags.get("operator", "") + tags.get("network", "") and "bike_share" not in tags.get("ref:gbfs", ""): continue
        if not (TX0 * TILE < p.x < (TX1 + 1) * TILE and TZ0 * TILE < p.y < (TZ1 + 1) * TILE): continue
        try: cap = int(tags.get("capacity", 15))
        except ValueError: cap = 15
        names.append((nm or {}).get("primary") or tags.get("name") or "Bike Share"); xz += [p.x, p.y]; meta += [min(cap, 60), round(hd[j] * 1000)]
    return names, np.array(xz, np.float32), np.array(meta, np.int16)


if __name__ == "__main__":
    idx, bits = water(); names, xz, m = docks()
    write_gz(DATA / "player" / "world.bin", pack_arrays({"cell": S, "tx0": TX0, "tz0": TZ0, "w": TX1 - TX0 + 1, "docks": names}, {"idx": idx, "bits": bits, "dockXZ": xz, "dockM": m}))
    print("water tiles", (idx < 0xFFFE).sum(), "full", (idx == 0xFFFE).sum(), "docks", len(names), (DATA / "player" / "world.bin").stat().st_size)
