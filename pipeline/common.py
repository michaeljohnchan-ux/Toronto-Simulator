"""Shared geo helpers for every pipeline script.  See docs/ARCHITECTURE.md.

Local frame: metres, origin at the CN Tower.  x = east, z = SOUTH (so north is -z), y = up.
y = 0 is the Lake Ontario surface.  Horizontal CRS is EPSG:26917 (NAD83 / UTM 17N).
"""
import gzip, json, os, struct
from pathlib import Path
import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
RAW = Path(os.environ.get("TOSIM_RAW", "/tmp/claude-0/s/782012760130/scratchpad/raw"))
DATA = ROOT / "public" / "data"
ORIGIN_LON, ORIGIN_LAT = -79.387057, 43.642566
_fwd = Transformer.from_crs(4326, 26917, always_xy=True)
_inv = Transformer.from_crs(26917, 4326, always_xy=True)
E0, N0 = _fwd.transform(ORIGIN_LON, ORIGIN_LAT)
LAKE_ELEV = 74.6            # metres CGVD2013 that map to y = 0
TILE = 1024                 # metres
TX0, TX1, TZ0, TZ1 = -21, 21, -24, 7      # inclusive tile range of the whole city
CORE = (-5, 5, -6, 3)       # inclusive tx0,tx1,tz0,tz1: full-detail downtown core


def ll_to_local(lon, lat):
    e, n = _fwd.transform(lon, lat)
    return np.asarray(e) - E0, N0 - np.asarray(n)


def local_to_ll(x, z):
    return _inv.transform(np.asarray(x) + E0, N0 - np.asarray(z))


def geom_to_local(g):
    """shapely geometry lon/lat -> local (x, z) metres."""
    import shapely
    return shapely.transform(g, lambda a: np.column_stack(ll_to_local(a[:, 0], a[:, 1])))


def wkb_to_local(wkb_array):
    """Vectorised: iterable of WKB (lon/lat) -> numpy array of shapely geoms in local metres."""
    import shapely
    return geom_to_local(shapely.from_wkb(np.asarray(wkb_array, dtype=object)))


def bbox_ll(pad=0.0):
    xs = [TX0 * TILE - pad, (TX1 + 1) * TILE + pad]
    zs = [TZ0 * TILE - pad, (TZ1 + 1) * TILE + pad]
    lon, lat = local_to_ll([xs[0], xs[0], xs[1], xs[1]], [zs[0], zs[1], zs[0], zs[1]])
    return min(lon), min(lat), max(lon), max(lat)


def raster(kind, x0, z0, x1, z1):
    """1 m lidar raster ('dsm' = top surface with buildings+trees, 'dtm' = bare earth) as float32
    y in LOCAL metres (0 = lake).  a[row, col] is the 1 m cell centred at (x0+col+.5, z0+row+.5).
    Integer bounds. NaN = no data (mostly open lake)."""
    x0, z0, x1, z1 = map(int, (x0, z0, x1, z1))
    out = np.full((z1 - z0, x1 - x0), np.nan, np.float32)
    for tz in range(z0 // TILE, (z1 - 1) // TILE + 1):
        for tx in range(x0 // TILE, (x1 - 1) // TILE + 1):
            p = RAW / kind / f"{tx}_{tz}.npy"
            if not p.exists():
                continue
            a = np.load(p, mmap_mode="r")
            ax, az = tx * TILE, tz * TILE
            cx0, cx1 = max(x0, ax), min(x1, ax + TILE)
            cz0, cz1 = max(z0, az), min(z1, az + TILE)
            s = np.asarray(a[cz0 - az:cz1 - az, cx0 - ax:cx1 - ax]).astype(np.float32)
            s[s == -32768] = np.nan
            out[cz0 - z0:cz1 - z0, cx0 - x0:cx1 - x0] = s * 0.02 - LAKE_ELEV + 300.0
    return out


def overture(theme_type, columns=None, bounds=None):
    """pyarrow table of a raw Overture layer, e.g. overture('building'). bounds=(x0,z0,x1,z1) local.
    'geometry' is WKB lon/lat: use wkb_to_local()."""
    import pyarrow.compute as pc, pyarrow.dataset as ds
    d = ds.dataset(RAW / "overture" / f"{theme_type}.parquet")
    f = None
    if bounds:
        x0, z0, x1, z1 = bounds
        lon, lat = local_to_ll([x0, x0, x1, x1], [z0, z1, z0, z1])
        f = ((pc.field("bbox", "xmax") >= min(lon)) & (pc.field("bbox", "xmin") <= max(lon))
             & (pc.field("bbox", "ymax") >= min(lat)) & (pc.field("bbox", "ymin") <= max(lat)))
    return d.to_table(columns=columns, filter=f)


def fnv1a(s):
    """32-bit id hash used for Overture ids inside binary tiles (same as core/util.js fnv1a)."""
    h = 0x811C9DC5
    for b in s.encode():
        h = ((h ^ b) * 0x01000193) & 0xFFFFFFFF
    return h


def write_gz(path, payload: bytes):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as f:
        f.write(gzip.compress(payload, 9, mtime=0))


def pack_arrays(meta: dict, arrays: dict) -> bytes:
    """Generic container read by core/loader.js unpack(): u32 headerLen, JSON header, 4-byte aligned arrays.
    arrays: name -> numpy array (u8,i8,u16,i16,u32,i32,f32)."""
    names = {"uint8": "u8", "int8": "i8", "uint16": "u16", "int16": "i16", "uint32": "u32", "int32": "i32", "float32": "f32"}
    off, hdr, body = 0, {}, []
    for k, a in arrays.items():
        a = np.ascontiguousarray(a)
        b = a.tobytes()
        hdr[k] = [names[a.dtype.name], off, int(a.size)]
        b += b"\0" * (-len(b) % 4)
        body.append(b)
        off += len(b)
    j = json.dumps({"meta": meta, "arrays": hdr}, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    return struct.pack("<I", len(j)) + j + b"".join(body)


def roads(bounds=None, subtype=None):
    """Shared 3D network (build_roads.py). List of dicts: id, subtype road|rail, cls, sub, name, oneway(0,1 fwd,-1 back), lanes, width(m),
    xz (N,2) local metres (<= 8 m spacing), y (N) deck/road height, ground (N) bare earth, bridge/tunnel (N bool), level (N), surface, speed, conn [(connector_id, 0..1)], routes."""
    import pickle
    R = pickle.load(open(RAW / "roads.pkl", "rb"))
    if subtype: R = [r for r in R if r["subtype"] == subtype]
    if bounds:
        x0, z0, x1, z1 = bounds
        R = [r for r in R if r["xz"][:, 0].max() >= x0 and r["xz"][:, 0].min() <= x1 and r["xz"][:, 1].max() >= z0 and r["xz"][:, 1].min() <= z1]
    return R
