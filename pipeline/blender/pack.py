"""python pack.py <work dir> <public dir> 405 407 ...   -> built.bin, light.webp, far.webp, atlas.webp for the buildings named (north to south order does not matter)"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image
W, OUT, names = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]; OUT.mkdir(parents=True, exist_ok=True)
def pack(meta, arrays):
    nm = {"uint8": "u8", "int8": "i8", "uint16": "u16", "int16": "i16", "uint32": "u32"}; off, hdr, body = 0, {}, []
    for k, a in arrays.items(): b = np.ascontiguousarray(a).tobytes(); hdr[k] = [nm[a.dtype.name], off, int(a.size)]; b += b"\0" * (-len(b) % 4); body.append(b); off += len(b)
    j = json.dumps(dict(meta=meta, arrays=hdr), separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); return struct.pack("<I", len(j)) + j + b"".join(body)
def small(i, kind):                                                                                 # low fronts were baked at 56 px per metre: 44 keep the sheet under 4096
    k = 44 / 56 if i.height in (683, 342, 341) else 1; return i if k == 1 or kind == "far" else i.resize((round(i.width * k), round(i.height * k)), Image.LANCZOS)
def sheet(kind, q):
    ims = [small(Image.open(W / f"{n}_{kind}.png").convert("RGB"), kind) for n in names]; room = 4090 if kind == "light" else 2000; at, x, y, row = [None] * len(ims), 0, 0, 0                          # laid out in rows: small graphics chips stop at 4096
    for o in sorted(range(len(ims)), key=lambda o: -ims[o].height):                                  # tallest first wastes least
        i = ims[o]
        if x and x + i.width > room: x, y, row = 0, y + row + 4, 0
        at[o] = (x, y); x += i.width + 4; row = max(row, i.height)
    w, h = max(a + i.width for (a, _), i in zip(at, ims)), y + row; assert max(w, h) <= 4096, (kind, w, h); S = Image.new("RGB", (w, h), (255, 128, 128)); R = []
    for (x, y), i in zip(at, ims): S.paste(i, (x, y)); R.append([x / w, i.width / w, i.height / h, y / h])
    S.save(OUT / f"{kind}.webp", quality=q); return R
light, far = sheet("light", 78), sheet("far", 80); arr, meta = {}, []
for i, n in enumerate(names):
    d = np.load(W / f"{n}.npz"); v, t = d["v"], d["t"]; s = [round(float(q), 3) for q in d["size"]]; g = v[:, 12] == 6; op = ~g[t[:, 0]]; t = np.concatenate([t[op], t[~op]]); k = 1 if np.abs(v[:, :3]).max() < 32768 else 2; v[:, :3] = v[:, :3] // k; assert len(v) < 65536 and np.abs(v[:, :3]).max() < 32768
    d1 = lambda a: np.diff(a, axis=0, prepend=0)                                                    # differences pack far better than values
    arr |= {f"p{i}": d1(v[:, :3]).T.ravel().astype(np.int16), f"n{i}": v[:, 3:6].T.ravel().astype(np.int8), f"u{i}": d1(v[:, 6:8]).T.ravel().astype(np.uint16), f"c{i}": v[:, 8:12].T.ravel().astype(np.uint8), f"m{i}": v[:, 12].astype(np.uint8), f"i{i}": d1(t.ravel()).astype(np.uint16)}
    meta.append(dict(id=n, x=s[0], w=s[1], h=s[2], m=s[3], y0=s[4], hy=s[5], solid=int(op.sum()) * 3, k=k, tris=len(t), light=light[i], far=far[i]))
z = gzip.compress(pack(dict(b=meta), arr), 9, mtime=0); (OUT / "built.bin").write_bytes(z); a = Image.open(W / "atlas.png"); a.save(OUT / "atlas.webp", quality=86)
print(sum(m["tris"] for m in meta), "triangles;", {f.name: f"{f.stat().st_size / 1024:.0f} kB" for f in sorted(OUT.iterdir())})
