"""Pedestrian paths on bridges store their height above the ground. After the ground was lowered under the railway (fix_railbeds.py) this puts those
points back at their old absolute height.   python3 fix_people_heights.py OLD_TERRAIN_DIR [--apply]
Hardly needed any more: the page (src/modules/people/footing.js) stands people on the live surface and only reads from these heights which level is meant, bridge or street.
Run once per terrain change; not needed after a full build_people.py."""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np
D = Path(__file__).resolve().parent.parent / "public/data"; OLD = Path(sys.argv[1]); T = 1024; TA = dict(u8="u1", i8="i1", u16="<u2", i16="<i2", u32="<u4", i32="<i4", f32="<f4"); cache = {}
def raw(p): b = p.read_bytes(); z = b[:1] == b"\x1f"; return (gzip.decompress(b) if z else b), z
def pack(b): n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); return h, {k: (4 + n + f, np.frombuffer(b, TA[t], c, 4 + n + f)) for k, (t, f, c) in h["arrays"].items()}
def drop(x, z):
    tx, tz = int(np.floor(x / T)), int(np.floor(z / T)); k = f"{tx}_{tz}.bin"
    if k not in cache:
        G = []
        for d in (OLD, D / "terrain"):
            h, a = pack(raw(d / k)[0]); n = h["meta"]["n"]; G.append(np.cumsum(a["d"][1].reshape(n, n).astype(int), 1) * .02 + h["meta"]["base"])
        cache[k] = G[0] - G[1]
    g = cache[k]; n = len(g); st = T / (n - 1); i, j = min((x - tx * T) / st, n - 1.001), min((z - tz * T) / st, n - 1.001); a, b = int(i), int(j); u, v = i - a, j - b
    return g[b, a] * (1 - u) * (1 - v) + g[b, a + 1] * u * (1 - v) + g[b + 1, a] * (1 - u) * v + g[b + 1, a + 1] * u * v
total = 0
for f in sorted((D / "people").glob("*_*.bin")):
    b, z = raw(f); h, a = pack(b); tx, tz = map(int, f.stem.split("_")); off, pdy = a["pdy"]; new = pdy.copy(); pts = a["pts"][1]; o = 0; ch = 0
    for n in a["en"][1]:
        q = [drop((tx + .5) * T + pts[2 * i] / 50, (tz + .5) * T + pts[2 * i + 1] / 50) for i in range(o, o + n)]; low = max(q) > .8
        if np.abs(pdy[o:o + n]).max() > 40 or low:      # paths on the ground that now cross a trench too: the page then finds nothing under them and leaves them out
            for i in range(o, o + n):
                if q[i - o] > (.05 if abs(pdy[i]) >= 5 else .3): new[i] = round(pdy[i] + q[i - o] * 100); ch += 1
        o += n
    if ch:
        total += ch; print(f.name, ch, "largest", (new.astype(int) - pdy).max() / 100, "m")
        if "--apply" in sys.argv: b = bytearray(b); b[off:off + new.nbytes] = new.tobytes(); f.write_bytes(gzip.compress(bytes(b), 9, mtime=0) if z else bytes(b))
print("points", total)
