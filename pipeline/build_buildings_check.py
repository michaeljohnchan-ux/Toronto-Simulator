"""Integrity check of the shipped tiles: none missing, every array consistent, geometry sane."""
import collections, pickle, sys
import numpy as np
from common import *
from build_buildings_enc import unpack, DIR

def check(p, scale):
    m, a = unpack(p); n = m["n"]; e = []
    for k, c in dict(id=1, base=1, min=1, h=1, rh=1, rt=1, rd=1, style=1, wall=3, roof=3, fl=1, flags=1, front=1).items():
        if len(a[k]) != n * c: e.append(f"len {k}")
    r, v = a["ring0"], a["vert0"]
    if len(r) != n + 1 or r[-1] != len(v) - 1 or v[-1] * 2 != len(a["xz"]) or (np.diff(r.astype(int)) < 1).any() or (np.diff(v.astype(int)) < 3).any(): e.append("rings")
    xz = a["xz"].reshape(-1, 2).astype(float) / scale; o = v[r[:-1]].astype(int); q = np.concatenate([np.full(v[i + 1] - v[i], v[i + 1] - 1) for i in range(len(v) - 1)]).astype(int) if n else np.zeros(0, int)
    nx = np.arange(len(xz)) + 1; nx[v[1:].astype(int) - 1] = v[:-1]; s = xz[:, 0] * xz[nx, 1] - xz[nx, 0] * xz[:, 1]; ar = np.add.reduceat(s, v[:-1].astype(int)) / 2
    if (ar[r[:-1].astype(int)] <= 0).any(): e.append("winding")
    if (a["h"] <= a["min"]).any(): e.append(f"h<=min {(a['h'] <= a['min']).sum()}")
    if (a["style"] > 22).any() or (a["rt"] > 8).any(): e.append("enum")
    if a["h"].max(initial=0) / 20 > 560: e.append("too tall")
    return n, len(set(a["id"].tolist())), len(xz), a, e

if __name__ == "__main__":
    want = {f"{x}_{z}" for x, z, _ in pickle.load(open(RAW / "bld" / "index.pkl", "rb"))}; have = {p.stem for p in DIR.glob("*_*.bin")}; print("tiles", len(have), "missing", sorted(want - have), "extra", sorted(have - want)); tot = np.zeros(3, int); by = bad = 0; st, rt = collections.Counter(), collections.Counter()
    for sub, sc in (("", 40.0), ("far", 65536 / 4608)):
        tot[:] = 0; by = 0
        for p in sorted((DIR / sub).glob("*_*.bin")):
            try: n, b, v, a, e = check(p, sc)
            except Exception as x: n = b = v = 0; e = [repr(x)]; a = None
            tot += (n, b, v); by += p.stat().st_size; bad += bool(e)
            if e: print(sub, p.stem, e)
            if a and not sub: st.update(a["style"].tolist()); rt.update(a["rt"].tolist())
        print(sub or "tiles", "volumes %d buildings %d vertices %d" % tuple(tot), "MB", round(by / 1e6, 2))
    print("bad", bad, "styles", sorted(st.items()), "roofs", sorted(rt.items())); sys.exit(bool(bad or want - have))
