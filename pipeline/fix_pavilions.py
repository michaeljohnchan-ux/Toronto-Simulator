"""Small detached low buildings standing among towers (PATH and subway entrances, park pavilions) were guessed to be brick houses:
make them one-storey glass pavilions with flat roofs. Safe to run again. Run after build_buildings.py.  python3 fix_pavilions.py"""
import gzip
import json
import struct

import numpy as np

from common import ROOT, TILE, pack_arrays

T = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4")
total = 0
for tx in range(-2, 2):
    for tz in range(-2, 1):
        f = ROOT / f"public/data/buildings/{tx}_{tz}.bin"
        raw = f.read_bytes()
        gz = raw[:2] == b"\x1f\x8b"
        b = gzip.decompress(raw) if gz else raw
        n = struct.unpack("<I", b[:4])[0]
        hd = json.loads(b[4:4 + n])
        a = {k: np.frombuffer(b, T[t], c, 4 + n + o).copy() for k, (t, o, c) in hd["arrays"].items()}
        m = hd["meta"]
        xy = a["xz"].reshape(-1, 2) / 40 - 256
        rings = [xy[a["vert0"][r]:a["vert0"][r + 1]] for r in a["ring0"][:-1]]
        c = np.array([r.mean(0) for r in rings])
        h = a["h"] / 20
        k = 0
        for i in range(m["n"]):
            if a["style"][i] not in (7, 8, 9, 10) or a["flags"][i] & 129 or h[i] >= 7 or np.ptp(rings[i], axis=0).max() >= 16:
                continue
            near = np.hypot(*(c - c[i]).T) < 90
            if (h[near] > 40).sum() < 3 or (h[near] < 14).sum() >= 10:
                continue
            a["style"][i], a["fl"][i], a["rt"][i], a["rh"][i], a["flags"][i] = 1, 1, 0, 0, 0
            a["wall"][3 * i:3 * i + 3] = 112, 114, 116
            a["roof"][3 * i:3 * i + 3] = 120, 122, 124
            k += 1
        if k:
            out = pack_arrays(m, a)
            f.write_bytes(gzip.compress(out, 9, mtime=0) if gz else out)
            print(f.name, k)
        total += k
print("pavilions", total, "tile", TILE)
