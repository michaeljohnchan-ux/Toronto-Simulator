"""Encode volumes -> the binary tile format of docs/buildings-format.md, and decode them again (used by the tests and `far`)."""
import gzip, json, struct
import numpy as np
from common import *

DIR = DATA / "buildings"


def shoelace(r):
    x, z = r[:, 0], r[:, 1]
    return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))


def clean_ring(r, ox, oz, sign, scale):
    """quantise, drop repeats + exactly collinear points, orient (sign > 0: x*z' - x'*z > 0). None when degenerate."""
    q = np.round((np.asarray(r)[:, :2] - (ox, oz)) * scale).astype(np.int64)
    while True:
        k = np.any(q != np.roll(q, 1, 0), axis=1); q = q[k]
        if len(q) < 3: return None
        a, b = q - np.roll(q, 1, 0), np.roll(q, -1, 0) - q; c = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]
        if (c != 0).all(): break
        q = q[c != 0]
        if len(q) < 3: return None
    s = shoelace(q.astype(float))
    if s == 0: return None
    if (s > 0) != (sign > 0): q = q[::-1]
    return np.roll(q, -int(np.argmin(q[:, 0] + q[:, 1])), 0)


def encode(vols, x0, z0, margin=256.0, scale=40.0):
    """vols: dicts with rings [outer, *holes] (world metres), id, base, min, h, rh, rt, rd (rad), style, wall, roof (0-255 rgb), fl, flags, front (rad), name"""
    out = {k: [] for k in ("id", "base", "min", "h", "rh", "rt", "rd", "style", "fl", "flags", "front")}; wall, roof, ring0, vert0, xz, names = [], [], [0], [0], [], {}; nv = 0
    q = lambda v, hi=65535: int(min(hi, max(0, round(v))))
    for v in vols:
        rs = [clean_ring(r, x0 - margin, z0 - margin, 1 if i == 0 else -1, scale) for i, r in enumerate(v["rings"])]
        if rs[0] is None or rs[0].min() < 0 or rs[0].max() > 65535: continue
        rs = [r for r in rs if r is not None]
        for r in rs: xz.append(r.astype(np.uint16)); nv += len(r); vert0.append(nv)
        ring0.append(ring0[-1] + len(rs))
        if v.get("name"): names[len(out["id"])] = v["name"]
        out["id"].append(v["id"]); out["base"].append(int(round(np.clip(v["base"], -1600, 1600) * 20))); out["min"].append(q(v["min"] * 20)); out["h"].append(q(v["h"] * 20)); out["rh"].append(q(v["rh"] * 20)); out["rt"].append(v["rt"])
        out["rd"].append(int(round((v["rd"] % (2 * np.pi)) / (2 * np.pi) * 256)) % 256 if v["rt"] == 6 else int(round((v["rd"] % np.pi) / np.pi * 256)) % 256)
        out["style"].append(v["style"]); out["fl"].append(q(v["fl"], 255)); out["flags"].append(v["flags"]); out["front"].append(int(round((v["front"] % (2 * np.pi)) / (2 * np.pi) * 256)) % 256); wall += list(v["wall"]); roof += list(v["roof"])
    ty = dict(id="u4", base="i2", min="u2", h="u2", rh="u2", rt="u1", rd="u1", style="u1", fl="u1", flags="u2", front="u1")
    A = {"id": np.array(out["id"], "u4"), "ring0": np.array(ring0, "u4"), "vert0": np.array(vert0, "u4"), "xz": np.concatenate(xz).reshape(-1) if xz else np.zeros(0, "u2")}
    for k in ("base", "min", "h", "rh", "rt", "rd", "style"): A[k] = np.array(out[k], ty[k])
    A["wall"] = np.array(wall, "u1"); A["roof"] = np.array(roof, "u1")
    for k in ("fl", "flags", "front"): A[k] = np.array(out[k], ty[k])
    return pack_arrays({"n": len(out["id"]), "names": names}, A)


def write(path, vols, x0, z0, **kw):
    p = Path(path); tmp = p.with_suffix(".tmp"); write_gz(tmp, encode(vols, x0, z0, **kw)); os.replace(tmp, p); return p.stat().st_size


def unpack(path):
    b = gzip.decompress(open(path, "rb").read()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); T = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4")
    return h["meta"], {k: np.frombuffer(b, T[t], c, 4 + n + o) for k, (t, o, c) in h["arrays"].items()}


def decode(path, x0, z0, margin=256.0, scale=40.0):
    m, a = unpack(path); xz = a["xz"].reshape(-1, 2) / scale + (x0 - margin, z0 - margin); out = []
    for i in range(m["n"]):
        out.append(dict(rings=[xz[a["vert0"][r]:a["vert0"][r + 1]] for r in range(a["ring0"][i], a["ring0"][i + 1])], id=int(a["id"][i]), base=a["base"][i] / 20, min=a["min"][i] / 20, h=a["h"][i] / 20, rh=a["rh"][i] / 20, rt=int(a["rt"][i]),
                        rd=a["rd"][i] / 256 * (2 * np.pi if a["rt"][i] == 6 else np.pi), style=int(a["style"][i]), wall=tuple(map(int, a["wall"][3 * i:3 * i + 3])), roof=tuple(map(int, a["roof"][3 * i:3 * i + 3])), fl=int(a["fl"][i]), flags=int(a["flags"][i]), front=a["front"][i] / 256 * 2 * np.pi, name=m["names"].get(str(i))))
    return out
