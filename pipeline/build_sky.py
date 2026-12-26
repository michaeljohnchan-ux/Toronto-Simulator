"""Sky assets: tileable cloud noise volumes, 2D weather / cirrus maps, star catalogue, moon albedo.
Everything is generated here except the star list (Yale Bright Star Catalogue v5, repacked from @takram/three-atmosphere).
Run: cd pipeline && python3 build_sky.py   ->  public/data/sky/{noise,maps,stars}.bin"""
import numpy as np
from pathlib import Path
from scipy.ndimage import map_coordinates, gaussian_filter
from common import write_gz, pack_arrays

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/data/sky"
rs = np.random.default_rng(43)
norm = lambda a, lo=0.0, hi=100.0: np.clip((a - np.percentile(a, lo)) / (np.percentile(a, hi) - np.percentile(a, lo)), 0, 1)
remap = lambda v, a, b, c, d: c + (v - a) / np.maximum(b - a, 1e-5) * (d - c)

def worley(n, f, dim):
    """1 - F1 distance, tileable, f cells per period."""
    pts = rs.random((f,) * dim + (dim,)).astype(np.float32)
    g = np.meshgrid(*[np.arange(n, dtype=np.float32) * f / n] * dim, indexing="ij")
    c = [np.floor(a).astype(np.int32) for a in g]; fr = [a - b for a, b in zip(g, c)]
    best = np.full((n,) * dim, 9.0, np.float32)
    for off in np.ndindex(*(3,) * dim):
        o = [k - 1 for k in off]
        p = pts[tuple((ci + oi) % f for ci, oi in zip(c, o))]
        d = sum((p[..., i] + o[i] - fr[i]) ** 2 for i in range(dim))
        np.minimum(best, d, out=best)
    return 1 - np.clip(np.sqrt(best), 0, 1)

def perlin(n, f, dim):
    gr = rs.normal(size=(f,) * dim + (dim,)).astype(np.float32); gr /= np.linalg.norm(gr, axis=-1, keepdims=True)
    g = np.meshgrid(*[np.arange(n, dtype=np.float32) * f / n] * dim, indexing="ij")
    c = [np.floor(a).astype(np.int32) for a in g]; fr = [a - b for a, b in zip(g, c)]
    w = [t ** 3 * (t * (t * 6 - 15) + 10) for t in fr]; out = np.zeros((n,) * dim, np.float32)
    for off in np.ndindex(*(2,) * dim):
        gg = gr[tuple((ci + oi) % f for ci, oi in zip(c, off))]
        d = sum(gg[..., i] * (fr[i] - off[i]) for i in range(dim))
        for i in range(dim): d = d * (w[i] if off[i] else 1 - w[i])
        out += d
    return out

def fbm(fn, n, f, dim, oct, gain=0.5):
    a, s, t = 1.0, 0, 0
    for i in range(oct): s = s + a * fn(n, f << i, dim); t += a; a *= gain
    return s / t

u8 = lambda a: np.clip(np.round(a * 255), 0, 255).astype(np.uint8)

# --- 3D: perlin-worley base (cauliflower billows) + high-frequency worley detail
def volumes():
    n = 128
    p = norm(fbm(perlin, n, 4, 3, 4, 0.55), 1, 99)
    w1, w2, w3 = worley(n, 4, 3), worley(n, 8, 3), worley(n, 16, 3)
    w = norm(0.625 * w1 + 0.25 * w2 + 0.125 * w3, 0.5, 99.8)
    pw = np.clip(remap(p, 0.0, 1.0, w * 0.75, 1.0), 0, 1)                    # connected billows
    hf = norm(0.6 * w2 + 0.4 * w3, 0.5, 99.5)
    shape = np.clip(remap(pw, (1 - hf) * 0.35, 1.0, 0.0, 1.0), 0, 1)
    shape = norm(shape, 0.3, 99.7)
    print("shape", shape.mean(), np.percentile(shape, [5, 25, 50, 75, 95]))
    m = 32
    det = norm(0.6 * worley(m, 4, 3) + 0.4 * worley(m, 8, 3), 0.5, 99.5)
    write_gz(OUT / "noise.bin", pack_arrays({"n": n, "m": m}, {"shape": u8(shape), "detail": u8(det)}))

# --- 2D weather: r cumulus cells, g very-low-frequency modulation, b stratocumulus deck, a storm / nimbus texture
def maps():
    n = 512
    clump = norm(fbm(perlin, n, 3, 2, 4, 0.55), 1, 99)
    cells = norm(0.55 * worley(n, 9, 2) + 0.3 * worley(n, 17, 2) + 0.15 * worley(n, 31, 2), 0.5, 99.5)
    cu = np.clip(cells * (0.45 + 0.75 * clump), 0, 1)
    cu = norm(cu, 1, 99.6)
    low = norm(fbm(perlin, n, 2, 2, 5, 0.5), 0.5, 99.5)
    # closed-cell stratocumulus: domain-warped worley, softened
    wx, wy = [fbm(perlin, n, 5, 2, 3) * 26 for _ in range(2)]
    sc = 0.62 * worley(n, 14, 2) + 0.38 * worley(n, 26, 2)
    ii, jj = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
    sc = map_coordinates(sc, [ii + wx, jj + wy], order=1, mode="grid-wrap")
    sc = norm(0.72 * norm(sc, 0.5, 99.5) + 0.28 * low, 0.5, 99.5)
    st = norm(fbm(perlin, n, 4, 2, 6, 0.6), 0.5, 99.5)
    weather = np.stack([u8(cu), u8(low), u8(sc), u8(st)], -1)
    # cirrus: line-integral convolution of noise along a wavy tileable field gives real mares'-tail fibres
    m = 1024
    ii, jj = np.meshgrid(np.arange(m, dtype=np.float32), np.arange(m, dtype=np.float32), indexing="ij")
    ang = fbm(perlin, m, 3, 2, 5, 0.55) * 4.2 + 0.3; vx, vy = np.cos(ang), np.sin(ang)
    g = lambda sg: norm(gaussian_filter(rs.random((m, m)).astype(np.float32), sg, mode="wrap"), 0.2, 99.8)
    seed = np.clip(0.3 * g(1.6) + 0.7 * g(5) + 0.9 * (g(14) - 0.5), 0, 1.4) ** 1.8
    acc = np.zeros((m, m), np.float32); px, py = ii.copy(), jj.copy(); L = 64; wsum = 0
    for k in range(L):
        w = (1 - k / L) ** 1.3; acc += w * map_coordinates(seed, [py, px], order=1, mode="grid-wrap") ; wsum += w
        a, b = map_coordinates(vx, [py, px], order=1, mode="grid-wrap"), map_coordinates(vy, [py, px], order=1, mode="grid-wrap")
        px += a * 1.6; py += b * 1.6
    fib = norm(acc / wsum, 2, 99.7)
    patch = norm(fbm(perlin, m, 3, 2, 5, 0.55), 2, 98)
    fine = norm(fbm(perlin, m, 16, 2, 5, 0.6), 1, 99)
    ci = np.clip((0.25 * patch + fib ** 1.3) * np.clip(remap(patch, 0.38, 0.9, 0, 1), 0, 1) ** 1.3 * (0.55 + 0.9 * fine), 0, 1); ci = norm(ci, 0, 99.8)
    # cirrocumulus / altocumulus ripple field
    rip = worley(m, 46, 2); wx, wy = [fbm(perlin, m, 6, 2, 3) * 40 for _ in range(2)]
    rip = map_coordinates(rip, [ii * 1.0 + wx, jj + wy], order=1, mode="grid-wrap")
    rip = np.clip(norm(rip, 2, 99.5) ** 1.6 * np.clip(remap(norm(fbm(perlin, m, 4, 2, 5, 0.55), 1, 99), 0.45, 0.8, 0, 1), 0, 1), 0, 1)
    cirrus = np.stack([u8(ci), u8(rip)], -1)
    write_gz(OUT / "maps.bin", pack_arrays({"n": n, "m": m}, {"weather": weather.reshape(-1), "cirrus": cirrus.reshape(-1)}))
    from PIL import Image
    S = Path("/tmp/claude-0/s/782012760130/scratchpad"); Image.fromarray(np.concatenate([weather[..., i] for i in range(4)], 1)).save(S / "weather.png"); Image.fromarray(np.concatenate([cirrus[..., 0], cirrus[..., 1]], 1)).save(S / "cirrus.png")

# --- stars: x,y,z i16 (J2000 equatorial), magnitude, rgb. Keep what a suburban sky could ever show.
def stars():
    raw = np.fromfile(ROOT / "node_modules/@takram/three-atmosphere/assets/stars.bin", np.uint8).reshape(-1, 10)
    pos = raw[:, :6].copy().view(np.int16).reshape(-1, 3); mag = raw[:, 6] / 255 * 10 - 2; col = raw[:, 7:10]
    i = np.argsort(mag)[:12]
    for k in i: v = pos[k] / 32767; print("mag %.2f ra %.2fh dec %.1f" % (mag[k], np.degrees(np.arctan2(v[1], v[0])) % 360 / 15, np.degrees(np.arcsin(v[2]))), col[k])
    keep = mag < 5.6; print("stars", keep.sum())
    write_gz(OUT / "stars.bin", pack_arrays({"count": int(keep.sum())}, {"pos": pos[keep].reshape(-1), "mag": np.round((mag[keep] + 2) * 25).astype(np.uint8), "col": col[keep].reshape(-1)}))

# --- moon near side, orthographic: highlands + maria at their selenographic positions + bright rayed craters
def moon():
    n = 256; y, x = np.mgrid[0:n, 0:n]; u, v = (x + .5) / n * 2 - 1, 1 - (y + .5) / n * 2; r2 = u * u + v * v; z = np.sqrt(np.clip(1 - r2, 0, 1))
    P = np.stack([u, v, z], -1)
    maria = [(-18, 57, 21, 1), (33, -16, 17.5, .95), (28, 17, 10.5, .9), (8.5, 31, 13, .95), (17, 59, 7.5, .95), (-8, 51, 11, .85), (-15, 34.5, 5.6, .8), (-21, -17, 9.5, .75), (-24, -39, 6.4, .9), (13, 3.6, 4, .6), (2, -30, 14, .7), (45, -5, 5, .7), (-10, -23, 5.6, .7), (56, 1, 6, .45), (8, -60, 13, .8), (30, -57, 12, .75), (-5, -45, 9, .7), (-27, -5, 0, 0), (38, 30, 5, .4), (-3, 85, 5, .5), (7, 22, 5, .6)]
    maria = [(la, lo, r, a) for la, lo, r, a in maria if r > 0]
    noise = norm(fbm(perlin, n, 6, 2, 5, 0.6), 1, 99); m = np.zeros((n, n))
    # list above is (lat, lon E): Imbrium, Serenitatis, ... placed as published; Procellarum is the big western group
    pts = [(33, -16, 19, .95), (28, 17, 11.5, .95), (8.5, 31, 14, 1), (17, 59, 8, 1), (-8, 51, 14, .85), (-15, 35, 6.5, .8), (-21, -16, 11, .75), (-24, -39, 7, .95), (13, 4, 5, .6), (0, -30, 12, .75), (18, -57, 20, .8), (-5, -45, 12, .75), (40, -40, 12, .7), (56, 0, 5, .5), (57, -30, 5, .45), (-10, -23, 8, .75), (45, 55, 4, .3), (7, 22, 6, .7)]
    for la, lo, r, a in pts:
        la, lo = np.radians([la, lo]); c = np.array([np.cos(la) * np.sin(lo), np.sin(la), np.cos(la) * np.cos(lo)]); d = np.degrees(np.arccos(np.clip(P @ c, -1, 1)))
        m = np.maximum(m, a * (1 / (1 + np.exp((d - r * (0.8 + 0.42 * noise)) / 1.3))))
    alb = 0.92 - 0.52 * m + (noise - 0.5) * 0.16
    for la, lo, r, a in [(-43, -11, 2.2, .35), (10, -20, 1.9, .3), (8, -38, 1.2, .28), (24, -47.5, 1, .4), (-9, 61, 1.6, .2), (16, 46, .8, .3)]:
        la, lo = np.radians([la, lo]); c = np.array([np.cos(la) * np.sin(lo), np.sin(la), np.cos(la) * np.cos(lo)]); d = np.degrees(np.arccos(np.clip(P @ c, -1, 1)))
        t = np.arctan2(P @ np.cross(c, [0, 1, 0]), P @ np.cross(c, [1, 0, 0])); ray = 0.55 + 0.45 * np.sin(t * 9 + noise * 5)
        alb += a * np.exp(-(d / r) ** 2) + a * 0.45 * ray * np.exp(-d / (r * 5))
    alb = np.clip(gaussian_filter(alb, 0.6), 0, 1); alb[r2 > 1] = 0
    write_gz(OUT / "moon.bin", pack_arrays({"n": n}, {"albedo": u8(alb[::-1])}))
    from PIL import Image; Image.fromarray(u8(alb)).save("/tmp/claude-0/s/782012760130/scratchpad/moon.png")

if __name__ == "__main__":
    import sys
    todo = sys.argv[1:] or ["volumes", "maps", "stars", "moon"]
    for t in todo: globals()[t]()
