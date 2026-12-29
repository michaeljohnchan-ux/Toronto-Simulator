"""Cuts the finished data in public/data down to the tile range in common.py (TX0..TZ1): deletes tiles outside it, crops the whole-area grids and renumbers the road graph,
so that the map can be made smaller without rebuilding (and without touching a single thing inside it).   python3 crop_map.py [--dry]
Rebuild after it: build_storefronts.py, build_player.py, build_ui.py, build_ground_far.py, build_buildings_far.py.  Transit is cropped by crop_transit.py / at load.  Safe to run twice."""
import gzip, json, re, struct, sys
import numpy as np
from common import *
DRY = "--dry" in sys.argv; T8 = {"u8": np.uint8, "i8": np.int8, "u16": np.uint16, "i16": np.int16, "u32": np.uint32, "i32": np.int32, "f32": np.float32}
IN = lambda x, z: TX0 <= x <= TX1 and TZ0 <= z <= TZ1 and (x, z) not in GONE
BX = (TX0 * TILE, TZ0 * TILE, (TX1 + 1) * TILE, (TZ1 + 1) * TILE)
def read(p):
    b = p.read_bytes(); b = gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b; n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n])
    return h["meta"], {k: np.frombuffer(b, T8[t], c, 4 + n + o).copy() for k, (t, o, c) in h["arrays"].items()}
def save(p, m, a):
    s = p.stat().st_size
    if not DRY: write_gz(p, pack_arrays(m, a))
    print(f"{p.relative_to(DATA)}: {s // 1024} -> {p.stat().st_size // 1024} KB")
def undelta(a, w): return np.cumsum(a.reshape(-1, w), axis=1, dtype=np.uint8)
def delta(a): return np.diff(a, axis=1, prepend=np.uint8(0)).astype(np.uint8).ravel()

def tiles():
    n = s = 0
    for d, k in [("ground", 1), ("ground/l1", 1), ("buildings", 1), ("buildings/far", 4), ("structures", 1), ("vegetation", 1), ("storefronts", 1), ("furniture", 1), ("terrain", 1), ("traffic", 1), ("people", 1), ("water", 1), ("lighting", 1), ("ui/map/1", 4), ("ui/map/2", 2)]:
        for f in (DATA / d).glob("*.bin"):
            m = re.fullmatch(r"(?:p|t_|core_)?(-?\d+)_(-?\d+)\.bin", f.name)
            if not m: continue
            x, z = int(m[1]) * k, int(m[2]) * k
            if x + k - 1 < TX0 or x > TX1 or z + k - 1 < TZ0 or z > TZ1 or (k == 1 and (x, z) in GONE):
                n += 1; s += f.stat().st_size
                if not DRY: f.unlink()
    print("tiles deleted", n, "MB", round(s / 1e6, 1))

def grid(p, hk, only=None, pad=0):
    """crop a {w, hk, x0, z0, step} grid whose arrays are all w*h"""
    m, a = read(p); w, h, st = m["w"], m[hk], m["step"]; i0, j0 = max(0, (BX[0] - pad - m["x0"]) // st), max(0, (BX[1] - pad - m["z0"]) // st); i1, j1 = min(w, (BX[2] + pad - m["x0"]) // st), min(h, (BX[3] + pad - m["z0"]) // st)
    for k in a: a[k] = a[k].reshape(h, w)[j0:j1, i0:i1].ravel()
    m.update(w=i1 - i0, x0=m["x0"] + i0 * st, z0=m["z0"] + j0 * st); m[hk] = j1 - j0; save(p, m, a)

def water():
    p = DATA / "water/mask.bin"; m, a = read(p); M, L = m["mid"], m["low"]; k = 256; i0, j0 = max(0, (BX[0] - 512 - M["x0"]) // k * k // 16), max(0, (BX[1] - 512 - M["z0"]) // k * k // 16); i1, j1 = min(M["w"], (BX[2] + 512 - M["x0"]) // 16), min(M["h"], (BX[3] + 512 - M["z0"]) // 16)
    for n in ("sdf", "soft"): a[n] = delta(undelta(a[n], M["w"])[j0:j1, i0:i1])
    s = (slice(j0 // 4, j1 // 4), slice(i0 // 4, i1 // 4)); f = np.cumsum(a["fetch"].reshape(L["h"], L["w"], 4), axis=1, dtype=np.uint8)[s]; a["fetch"] = np.diff(f, axis=1, prepend=np.uint8(0)).astype(np.uint8).ravel(); a["turb"] = delta(undelta(a["turb"], L["w"])[s])
    L.update(w=(i1 // 4 - i0 // 4), h=(j1 // 4 - j0 // 4), x0=M["x0"] + i0 * 16, z0=M["z0"] + j0 * 16); M.update(w=i1 - i0, h=j1 - j0, x0=L["x0"], z0=L["z0"]); save(p, m, a)
    p = DATA / "water/far.bin"; m, a = read(p); x, z = a["x"] / 4, a["z"] / 4; ok = (x > BX[0]) & (x < BX[2]) & (z > BX[1]) & (z < BX[3]); t = a.pop("idx").reshape(-1, 3); t = t[ok[t].any(1)]; u, inv = np.unique(t, return_inverse=True)
    a = {k: v[u] for k, v in a.items()}; a["idx"] = inv.astype(np.uint32).ravel(); save(p, m, a)
    p = DATA / "water/index.json"; j = json.loads(p.read_text()); j["tiles"] = {k: v for k, v in j["tiles"].items() if IN(*map(int, k.split("_")))}; j["fountains"] = [f for f in j["fountains"] if BX[0] < f[0] < BX[2] and BX[1] < f[1] < BX[3]]
    if not DRY: p.write_text(json.dumps(j, separators=(",", ":")))

def lamps():
    p = DATA / "lighting/lamps.bin"; m, a = read(p); n = len(a["count"]); tx = m["tx0"] + np.arange(n) % m["w"]; tz = m["tz0"] + np.arange(n) // m["w"]; ok = (tx >= TX0) & (tx <= TX1) & (tz >= TZ0) & (tz <= TZ1); q = np.repeat(ok, a["count"])
    a = {k: v[ok if k == "count" else q] for k, v in a.items()}; m.update(tx0=TX0, tz0=TZ0, w=TX1 - TX0 + 1, h=TZ1 - TZ0 + 1); save(p, m, a)

def signals():
    p = DATA / "furniture/signals.json"; j = json.loads(p.read_text()); S = j["signals"]; keep = [i for i, s in enumerate(S) if BX[0] - 60 < s["x"] < BX[2] + 60 and BX[1] - 60 < s["z"] < BX[3] + 60]; new = np.full(len(S) + 1, -1, np.int32); new[keep] = np.arange(len(keep))
    j["signals"] = [S[i] for i in keep]; j["meta"]["count"] = len(keep); print("signals", len(S), "->", len(keep))
    if len(keep) == len(S) or DRY: return
    for f in (DATA / "people").glob("*_*.bin"): m, a = read(f); a["es"] = np.where(a["es"] >= 0, new[a["es"]], -1).astype(np.int32); write_gz(f, pack_arrays(m, a))    # people name a signal by its place in this list
    p.write_text(json.dumps(j, separators=(",", ":"), ensure_ascii=False)); (DATA / "furniture/citylights.bin").unlink(missing_ok=True)   # nothing reads it

def traffic():
    D = DATA / "traffic"; m, g = read(D / "graph.bin"); A = np.cumsum(g["a"], dtype=np.int64); B = A + g["ba"]; ne = len(A); T = [t for t in m["tiles"] if IN(t[0], t[1])]
    if len(T) == len(m["tiles"]): print("traffic: already cropped"); return
    E = np.concatenate([np.arange(t[2], t[2] + t[3]) for t in T]); en = np.full(ne, -1, np.int64); en[E] = np.arange(len(E)); N = np.unique(np.r_[A[E], B[E]]); nn = np.full(len(g["nx"]), -1, np.int64); nn[N] = np.arange(len(N)); a, b = nn[A[E]], nn[B[E]]; e0 = 0; TT = []
    for x, z, o, n in T:
        f = D / f"{x}_{z}.bin"; mt, t = read(f); assert mt["e0"] == o and len(t["ep"]) == n; t["nid"] = nn[t["nid"]].astype(np.uint32); assert (a[e0:e0 + n] == t["nid"][t["ea"]]).all() and (b[e0:e0 + n] == t["nid"][t["eb"]]).all(); mt["e0"] = e0; TT.append([x, z, e0, n]); e0 += n
        if not DRY: write_gz(f, pack_arrays(mt, t))
    m["tiles"] = TT; save(D / "graph.bin", m, dict(nx=g["nx"][N], nz=g["nz"][N], a=np.diff(a, prepend=0).astype(np.int32), ba=(b - a).astype(np.int32), len=g["len"][E], cls=g["cls"][E], spd=g["spd"][E]))
    m, f = read(D / "fit.bin"); k = en[f["id"]] >= 0; f = {**f, "c": f["c"][k], "w": f["w"][k], "n": f["n"][k], "id": en[f["id"]][k].astype(np.uint32)}
    lane = lambda v: np.where(en[v // 32] >= 0, en[v // 32] * 32 + v % 32, -1); ta, tb = lane(f["ta"].astype(np.int64)), lane(f["tb"].astype(np.int64)); k = (ta >= 0) & (tb >= 0); f.update(ta=ta[k].astype(np.uint32), tb=tb[k].astype(np.uint32), tv=f["tv"][k]); la = lane(f["la"].astype(np.int64)); k = la >= 0; f.update(la=la[k].astype(np.uint32), lv=f["lv"][k])
    v = f["trap"].astype(np.int64); v = np.where(en[v // 2] >= 0, en[v // 2] * 2 + v % 2, -1); f["trap"] = v[v >= 0].astype(np.uint32); t = f["tile"].reshape(-1, 3); o = np.r_[0, np.cumsum(t[:, 2])]; k = [i for i, q in enumerate(t) if IN(q[0], q[1])]; f["drop"] = np.concatenate([f["drop"][o[i]:o[i + 1]] for i in k]); f["tile"] = t[k].ravel(); m["n"] = len(f["id"]); save(D / "fit.bin", m, f)
    m, f = read(D / "far.bin"); o = np.r_[0, np.cumsum(f["n"].astype(int))]; ok = (f["x"] > BX[0]) & (f["x"] < BX[2]) & (f["z"] > BX[1]) & (f["z"] < BX[3]); k = np.array([ok[o[i]:o[i + 1]].all() for i in range(len(f["n"]))]); q = np.repeat(k, f["n"]); save(D / "far.bin", m, {n: v[k] if len(v) == len(k) else v[q] for n, v in f.items()})

def structures():
    p = DATA / "structures/far.bin"; m, a = read(p); m["tiles"] = [t for t in m["tiles"] if IN(*t)]; o = np.r_[0, np.cumsum(a["n"].astype(int))]; ok = (a["x"] > BX[0]) & (a["x"] < BX[2]) & (a["z"] > BX[1]) & (a["z"] < BX[3]); k = np.array([ok[o[i]:o[i + 1]].any() for i in range(len(a["n"]))]); q = np.repeat(k, a["n"]); b = (a["bx"] > BX[0]) & (a["bx"] < BX[2]) & (a["bz"] > BX[1]) & (a["bz"] < BX[3])
    save(p, m, {n: v[b] if n[0] == "b" else v[k] if n in "kfn" else v[q] for n, v in a.items()})

if __name__ == "__main__":
    tiles(); grid(DATA / "lighting/city.bin", "h"); grid(DATA / "vegetation/far.bin", "hgt"); grid(DATA / "terrain/coarse.bin", "hgt"); water(); lamps(); signals(); traffic(); structures()
