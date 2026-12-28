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
TX0, TX1, TZ0, TZ1 = -2, 1, -3, 0      # the tiles of the map (same as RANGE in src/core/util.js; its outline: src/core/edge.js)
GONE = {(-2, -3), (1, -3)}             # corners of that block wholly beyond the edge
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



def wait_for_memory(gb, limit=900):
    """Block until `gb` of RAM is available (shared 15 GB box). Call before anything that needs > 1.5 GB."""
    import time
    t = time.time()
    while time.time() - t < limit:
        a = int(next(l for l in open("/proc/meminfo") if l.startswith("MemAvailable")).split()[1]) / 1e6
        if a > gb:
            return True
        time.sleep(2)
    return False


class Road:
    """Dict-like view of one segment in a shared columnar store: r["xz"], r.get("name"), dict(r), {**r}. Assigning a key keeps it on this object only."""
    __slots__ = ("s", "i", "o")
    KEYS = ("id", "subtype", "cls", "sub", "name", "oneway", "lanes", "width", "xz", "bridge", "tunnel", "level", "surface", "speed", "conn", "routes", "y", "ground")

    def __init__(self, s, i): self.s, self.i, self.o = s, i, None
    def __getitem__(self, k):
        if self.o and k in self.o: return self.o[k]
        s, i = self.s, self.i
        if k in s["pts"]: return s["pts"][k][s["off"][i]:s["off"][i + 1]].copy()
        if k == "conn": a, b = s["coff"][i], s["coff"][i + 1]; return [(s["cid"][c], float(t)) for c, t in zip(s["ci"][a:b], s["ct"][a:b])]
        if k == "routes": return s["routes"].get(i, [])
        if k in s["enum"]: t, c = s["enum"][k]; return t[c[i]]
        if k in s["num"]: return s["num"][k][i].item()
        raise KeyError(k)
    def __setitem__(self, k, v):
        if self.o is None: self.o = {}
        self.o[k] = v
    def get(self, k, d=None):
        try: return self[k]
        except KeyError: return d
    def keys(self): return list(self.KEYS) + [k for k in (self.o or ()) if k not in self.KEYS]
    def __iter__(self): return iter(self.keys())
    def __contains__(self, k): return k in self.KEYS or bool(self.o and k in self.o)
    def items(self): return [(k, self[k]) for k in self.keys()]
    def copy(self): return dict(self.items())
    def __reduce__(self): return (dict, (self.items(),))


def _build_road_columns(src, dst):
    import gc, pickle
    wait_for_memory(3.6)
    gc.disable(); R = pickle.load(open(src, "rb")); n = np.array([len(r["xz"]) for r in R])
    s = {"n": len(R), "off": np.r_[0, np.cumsum(n)], "pts": {k: np.concatenate([r[k] for r in R]) for k in ("xz", "bridge", "tunnel", "level", "y", "ground")}, "num": {}, "enum": {}}
    for k, t in (("oneway", np.int8), ("lanes", np.int8), ("width", np.float64)): s["num"][k] = np.array([r[k] for r in R], t)
    for k in ("id", "subtype", "cls", "sub", "name", "surface", "speed"):
        t = {}; c = np.array([t.setdefault(r[k], len(t)) for r in R], np.uint32); s["enum"][k] = (list(t), c)
    t = {}; s["ci"] = np.array([t.setdefault(c[0], len(t)) for r in R for c in r["conn"]], np.uint32); s["cid"] = list(t)
    s["ct"] = np.array([c[1] for r in R for c in r["conn"]], np.float64); s["coff"] = np.r_[0, np.cumsum([len(r["conn"]) for r in R])]
    s["routes"] = {i: r["routes"] for i, r in enumerate(R) if r["routes"]}
    st = s["off"][:-1]; xz = s["pts"]["xz"]; s["bb"] = np.column_stack([np.minimum.reduceat(xz, st), np.maximum.reduceat(xz, st)])
    pickle.dump(s, open(str(dst) + ".tmp", "wb"), protocol=5); os.replace(str(dst) + ".tmp", dst)


def roads(bounds=None, subtype=None):
    """Shared 3D network (build_roads.py), as a list of dict-like Road views (light: about 250 MB for the whole city, not 3 GB). Keys: id, subtype road|rail, cls, sub, name,
    oneway(0,1 fwd,-1 back), lanes, width(m), xz (N,2) local metres (<= 8 m spacing), y (N) deck/road height, ground (N) bare earth, bridge/tunnel (N bool), level (N), surface,
    speed, conn [(connector_id, 0..1)], routes. bounds=(x0,z0,x1,z1) filters by bounding box: prefer it, tile by tile."""
    import fcntl, pickle, subprocess, sys
    src = RAW / "roads.pkl"; tag = int(src.stat().st_mtime); dst = RAW / f"roads_cols_{tag}.pkl"
    s = _ROADS.get(tag)
    if s is None:
        if not dst.exists():
            with open(RAW / "roads_cols.lock", "w") as lk:
                fcntl.flock(lk, fcntl.LOCK_EX)
                if not dst.exists():
                    subprocess.run([sys.executable, "-c", f"import common; common._build_road_columns({str(src)!r}, {str(dst)!r})"], check=True, cwd=str(ROOT / "pipeline"))
        s = pickle.load(open(dst, "rb")); _ROADS.clear(); _ROADS[tag] = s
    m = np.ones(s["n"], bool)
    if subtype: t, c = s["enum"]["subtype"]; m &= c == t.index(subtype)
    if bounds: b = s["bb"]; m &= (b[:, 2] >= bounds[0]) & (b[:, 0] <= bounds[2]) & (b[:, 3] >= bounds[1]) & (b[:, 1] <= bounds[3])
    return [Road(s, int(i)) for i in np.flatnonzero(m)]


_ROADS = {}
