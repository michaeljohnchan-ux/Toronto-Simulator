"""Shared PBR surface library -> public/textures/pbr/<name>/{color,normal,arm}.jpg + index.json + docs/credits/textures.json

  python3 build_textures.py [name ...]        # default: every surface; downloads are cached in $TEX_CACHE

Sources are Poly Haven photoscans (CC0). Each surface is re-lit flat (low-frequency light and stains removed so the tile does not show),
re-scaled to a measured size, moved to a physically plausible linear albedo, and written atomically. Stochastic surfaces are re-synthesised by
scatter() so no landmark repeats inside a tile; brickwork is re-laid brick by brick by relay() on the real Ontario module (200 x 66.7 mm
incl. joint); things no scan covers (shingles, metal, marble, ...) are built from structure in numpy with scan grain.
Normals are OpenGL (+Y up in the image). arm = AO r, roughness g, metalness b.
"""
import io, json, os, sys, time, urllib.request
import numpy as np, cv2
from PIL import Image, ImageFile
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/textures/pbr"; CRED = ROOT / "docs/credits/textures.json"
CACHE = Path(os.environ.get("TEX_CACHE", ROOT / ".cache/polyhaven")); CACHE.mkdir(parents=True, exist_ok=True)
cv2.setNumThreads(2); ImageFile.MAXBLOCK = 1 << 25
W = cv2.BORDER_WRAP

# ---------------------------------------------------------------- io
def fetch(slug, m, res="2k"):
    p = CACHE / f"{slug}_{m}_{res}.jpg"
    if not p.exists():
        u = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/{res}/{slug}/{slug}_{m}_{res}.jpg"
        b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "texture-pipeline/1.0"}), timeout=60).read()
        t = p.with_suffix(".tmp"); t.write_bytes(b); t.rename(p); time.sleep(.15)
    return np.asarray(Image.open(p))
lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055).astype(np.float32)
_LUT = lin(np.arange(256) / 255)

class S:
    """a surface in work: c linear rgb, n tangent normal (x right, y up, z), ao, r, m : float32"""
    def __init__(s, c, n, ao, r, m): s.c, s.n, s.ao, s.r, s.m = c, n, ao, r, m
    def map(s, f): return S(*(f(a) for a in (s.c, s.n, s.ao, s.r, s.m)))
    @property
    def size(s): return s.c.shape[0]

def scan(slug, res="2k"):
    c = _LUT[fetch(slug, "diff", res)[..., :3]]
    n = fetch(slug, "nor_gl", res)[..., :3].astype(np.float32) / 127.5 - 1
    a = fetch(slug, "arm", res).astype(np.float32) / 255
    if a.ndim == 2: a = np.dstack([a] * 3)
    return S(c, n, a[..., 0], a[..., 1], a[..., 2])
def height(slug, res="2k"):
    h = np.asarray(fetch(slug, "disp", res)).astype(np.float32); h = h[..., 0] if h.ndim == 3 else h
    return (h - h.min()) / max(1e-6, h.max() - h.min())

# ---------------------------------------------------------------- image ops (all periodic)
def blur(a, s):
    if s <= 0: return a
    n = a.shape[0]
    if s > 12:                                              # big kernels on a reduced copy
        k = max(1, int(s // 5)); m = n // k
        b = cv2.resize(a, (m, m), interpolation=cv2.INTER_AREA); b = _g(b, s * m / n); p = 4
        b = cv2.copyMakeBorder(b, p, p, p, p, W); f = n / m; M = np.float32([[f, 0, (f - 1) / 2 - p * f], [0, f, (f - 1) / 2 - p * f]])
        return cv2.warpAffine(b, M, (n, n), flags=cv2.INTER_CUBIC, borderMode=W).reshape(a.shape)
    return _g(a, s)
def _g(a, s):
    p = min(int(s * 3) + 2, a.shape[0]); q = cv2.copyMakeBorder(a, p, p, p, p, W); q = cv2.GaussianBlur(q, (0, 0), s); return q[p:-p, p:-p].reshape(a.shape)
def resize(a, n): return a if a.shape[0] == n else cv2.resize(a, (n, n), interpolation=cv2.INTER_AREA if a.shape[0] > n else cv2.INTER_CUBIC)
def noise(n, cells, seed, octaves=4, gain=.5):
    """periodic smooth noise, zero mean, unit std. cells = features per tile at octave 0 (int or (cx,cy))"""
    g = np.random.default_rng(seed); cx, cy = (cells if isinstance(cells, tuple) else (cells, cells)); o = np.zeros((n, n), np.float32); a = 1.
    for _ in range(octaves):
        if max(cx, cy) > n: break
        q = np.pad(g.standard_normal((cy, cx)).astype(np.float32), 3, mode="wrap"); fx, fy = n / cx, n / cy
        M = np.float32([[fx, 0, (fx - 1) / 2 - 3 * fx], [0, fy, (fy - 1) / 2 - 3 * fy]]); o += a * cv2.warpAffine(q, M, (n, n), flags=cv2.INTER_CUBIC); cx *= 2; cy *= 2; a *= gain
    return (o - o.mean()) / o.std()
def white(n, s, seed):
    a = blur(np.random.default_rng(seed).standard_normal((n, n)).astype(np.float32), s); return a / a.std()
def warp(a, dx, dy):
    n = a.shape[0]; y, x = np.mgrid[0:n, 0:n].astype(np.float32); return cv2.remap(a, (x + dx).astype(np.float32) % n, (y + dy).astype(np.float32) % n, cv2.INTER_LINEAR, borderMode=W).reshape(a.shape)
def h2n(h, px_mm):
    """height in mm -> normal"""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px_mm); gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px_mm); return norm(np.dstack([-gx, gy, np.ones_like(h)]))
def norm(v): return (v / np.maximum(1e-6, np.linalg.norm(v, axis=2, keepdims=True))).astype(np.float32)
def addn(a, b, k=1.):                                       # partial-derivative blend, detail b on a
    return norm(np.dstack([a[..., 0] / np.maximum(.1, a[..., 2]) + k * b[..., 0] / np.maximum(.1, b[..., 2]), a[..., 1] / np.maximum(.1, a[..., 2]) + k * b[..., 1] / np.maximum(.1, b[..., 2]), np.ones(a.shape[:2])]))
def cav(h, s, k): return np.clip(1 - k * np.maximum(0, blur(h, s) - h), 0, 1)      # crude AO from height (mm)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def flatten(s, frac=8, k=1.):
    """divide out light and stains wider than tile/frac"""
    lo = blur(s.c, s.size / frac); m = s.c.mean((0, 1)); s.c = s.c * (m / np.maximum(1e-4, lo)) ** k
    s.n = norm(np.dstack([s.n[..., 0] - blur(s.n[..., 0], s.size / frac), s.n[..., 1] - blur(s.n[..., 1], s.size / frac), s.n[..., 2]])); lr = blur(s.r, s.size / frac); s.r = np.clip(s.r - k * (lr - s.r.mean()), 0, 1); return s
def unseam(s, w=.06):
    """hide a non-periodic edge: cross-fade a band along both borders with the image shifted by half a tile"""
    n = s.size; e = np.minimum(np.arange(n), n - 1 - np.arange(n)) / (w * n); j = noise(n, 24, 5, 4) * .22
    for ax in (0, 1):
        t = e[:, None] if ax == 0 else e[None]; k = smooth(.35, .75, t + j * np.clip(t * 3, 0, 1)); f = lambda a: a * (k[..., None] if a.ndim == 3 else k) + np.roll(a, n // 2, ax) * (1 - (k[..., None] if a.ndim == 3 else k)); s = s.map(f)
    s.n = norm(s.n); return s
def seam(a):
    """edge step relative to the typical neighbour step (about 1 = seamless)"""
    a = a if a.ndim == 2 else a.mean(2); f = lambda b: np.abs(b[0] - b[-1]).mean() / max(1e-6, np.abs(np.diff(b, axis=0)).mean()); return max(f(a), f(a.T))
def scatter(s, n, scale=1., cell=.16, seed=1, guide=None, feather=5):
    """re-synthesise an n x n periodic tile from irregular patches of the scan at random offsets (source px -> scale output px).
    guide(c) -> score image: patches are drawn from where the scan scores highest."""
    m = int(round(s.size * scale)); q = s.map(lambda a: resize(a, m)); g = np.random.default_rng(seed); k = max(2, int(round(1 / cell))); cs = n / k
    P = [((i + .5 + g.uniform(-.38, .38)) * cs, (j + .5 + g.uniform(-.38, .38)) * cs) for j in range(k) for i in range(k)]
    y, x = np.mgrid[0:n, 0:n].astype(np.float32); jx, jy = noise(n, k * 3, seed + 7, 5) * cs * .13, noise(n, k * 3, seed + 8, 5) * cs * .13
    x2, y2 = x + jx, y + jy; best = np.full((n, n), 1e9, np.float32); own = np.zeros((n, n), np.int32)
    for i, (px, py) in enumerate(P):
        dx = np.abs(x2 - px); dx = np.minimum(dx, np.abs(n - dx)); dy = np.abs(y2 - py); dy = np.minimum(dy, np.abs(n - dy)); d = dx * dx + dy * dy; f = d < best; best[f] = d[f]; own[f] = i
    if guide is not None:
        sc = blur(guide(q.c).astype(np.float32), cs * .45); cand = np.argsort(-sc.ravel())[: int(m * m * .12)]
    acc = [np.zeros((n, n) + a.shape[2:], np.float32) for a in (q.c, q.n, q.ao, q.r, q.m)]; ws = np.zeros((n, n), np.float32)
    for i, (px, py) in enumerate(P):
        if guide is not None: t = cand[g.integers(len(cand))]; ox, oy = int(t % m - px), int(t // m - py)
        else: ox, oy = g.integers(m), g.integers(m)
        r = int(cs * 1.6); xs, ys = np.arange(int(px) - r, int(px) + r), np.arange(int(py) - r, int(py) + r)
        if len(xs) > n: xs, ys = np.arange(n), np.arange(n)
        ix = np.ix_(ys % n, xs % n); w = cv2.GaussianBlur((own[ix] == i).astype(np.float32), (0, 0), feather) ** 2; sx = np.ix_((ys + oy) % m, (xs + ox) % m)
        ws[ix] += w
        for A, a in zip(acc, (q.c, q.n, q.ao, q.r, q.m)): A[ix] += a[sx] * (w[..., None] if a.ndim == 3 else w)
    ws = np.maximum(ws, 1e-5); o = S(*[A / (ws[..., None] if A.ndim == 3 else ws) for A in acc]); o.n = norm(o.n); return o
def recolour(s, rgb, contrast=1., sat=1., hue=None):
    """scan luminance x target mean albedo (linear rgb); sat keeps that share of the scan's local hue variation"""
    L = np.maximum(1e-4, s.c @ np.float32([.2126, .7152, .0722])); m = np.maximum(1e-4, s.c.mean((0, 1))); ch = (s.c / m) / np.maximum(1e-3, (L / L.mean()))[..., None]
    c = (L / L.mean())[..., None] ** contrast * np.clip(ch, .2, 5) ** sat; c /= c.mean((0, 1)); s.c = (c * np.float32(rgb)).astype(np.float32); return s
def rough(s, mean, spread=1.): s.r = np.clip((s.r - s.r.mean()) * spread + mean, .04, 1); return s
def bump(s, k): s.n = norm(np.dstack([s.n[..., 0] * k, s.n[..., 1] * k, np.maximum(.05, s.n[..., 2])])); return s
def tile(s, n, reps): return s.map(lambda a: np.tile(resize(a, n // reps), (reps, reps) + (1,) * (a.ndim - 2)))
def flat(n, rgb, r=.5, m=0.): z = np.zeros((n, n), np.float32); return S(np.ones((n, n, 3), np.float32) * np.float32(rgb), np.dstack([z, z, z + 1]), z + 1, z + r, z + m)

# ---------------------------------------------------------------- output
def jpg(a8, cap, sub, lo=45, hi=90):
    im = Image.fromarray(a8); f = lambda q: (lambda b: (im.save(b, "JPEG", quality=q, subsampling=sub, optimize=True, progressive=True), b.getvalue())[1])(io.BytesIO())
    b = f(hi)
    if len(b) <= cap: return b
    while hi - lo > 2:
        q = (lo + hi) // 2; t = f(q)
        if len(t) <= cap: lo = q
        else: hi = q
    return f(lo)
def put(p, b): t = p.with_name(p.name + ".tmp"); t.write_bytes(b); os.replace(t, p)
def save(name, s, metres, source, slug=None, licence="CC0-1.0", res=1024, note=None, weight=1.):
    d = OUT / name; d.mkdir(parents=True, exist_ok=True); u8 = lambda a: np.clip(np.rint(a * 255), 0, 255).astype(np.uint8); big = res > 1024
    c = u8(srgb(np.clip(resize(s.c, res), 0, 1))); n = u8(norm(resize(s.n, res)) * .5 + .5); ar = min(res, 1024); arm = u8(np.dstack([resize(a, ar) for a in (s.ao, s.r, s.m)]))
    kb = lambda k: int(k * 1024 * weight); B = [jpg(c, kb(700 if big else 210), 2), jpg(n, kb(560 if big else 170), 2), jpg(arm, kb(130 if big else 60), 2)]
    for f, b in zip(("color", "normal", "arm"), B): put(d / f"{f}.jpg", b)
    e = {"metres": metres, "source": source, "slug": slug, "licence": licence, "avg": [round(float(v), 4) for v in s.c.mean((0, 1))], "rough": round(float(s.r.mean()), 3), "metal": round(float(s.m.mean()), 3), "px": res}
    if note: e["note"] = note
    ip = OUT / "index.json"; idx = json.loads(ip.read_text()) if ip.exists() else {}; idx[name] = e; put(ip, json.dumps(idx, indent=1).encode()); credits(idx)
    print(f"{name:18s} {metres} m  avg {e['avg']}  rough {e['rough']}  seam c {seam(s.c):.2f} n {seam(s.n[..., 0]):.2f}/{seam(s.n[..., 1]):.2f}  {sum(map(len, B)) // 1024} KB", flush=True)
def credits(idx):
    L = [{"what": f"Surface texture: {k}", "source": "Poly Haven" if v.get("slug") else "Generated in pipeline/build_textures.py", "url": " ".join(f"https://polyhaven.com/a/{x}" for x in v["slug"].split("+")) if v.get("slug") else "", "licence": "CC0 1.0" if v.get("slug") else "Project's own work", "author": "Poly Haven contributors" if v.get("slug") else "Toronto Simulator"}
         for k, v in sorted(idx.items()) if v.get("source") != "placeholder"]
    CRED.parent.mkdir(parents=True, exist_ok=True); put(CRED, json.dumps(L, indent=1).encode())

# ---------------------------------------------------------------- brickwork: cut a scanned wall into bricks (each with half its joints) and lay it again
def _peaks(p, d):
    """periodic peak picking with minimum spacing d"""
    n = len(p); o = []; p = p.copy(); idx = np.arange(n)
    while True:
        i = int(p.argmax())
        if p[i] == -np.inf: break
        o.append(i); dd = np.abs(idx - i); p[np.minimum(dd, n - dd) < d] = -np.inf
    return sorted(o)
def cells(mort, courses, across):
    """mort: mortar-ness image. -> list of (x0,x1,y0,y1) source rects bounded by joint centre lines (may run past the edge: periodic)"""
    n = mort.shape[0]; H, B = n / courses, n / across; sm = lambda v, s: cv2.GaussianBlur(np.tile(v.astype(np.float32), 3)[None], (0, 0), s)[0, len(v):2 * len(v)]
    ys = _peaks(sm(mort.mean(1), H * .06), H * .72); ys.append(ys[0] + n); out = []
    for a, b in zip(ys, ys[1:]):
        if not .8 * H < b - a < 1.25 * H: continue
        r = np.arange(a + int((b - a) * .3), b - int((b - a) * .3)) % n; xs = _peaks(sm(mort[r].mean(0), H * .06), B * .6); xs.append(xs[0] + n)
        for c, d in zip(xs, xs[1:]):
            if not .82 * B < d - c < 1.2 * B: continue
            q = np.arange(c + int(B * .15), d - int(B * .15)) % n; k = int(H * .16); f = lambda y: y - k + int(sm(mort[np.ix_(np.arange(y - k, y + k) % n, q)].mean(1), 2)[: 2 * k].argmax()); out.append((c, d, f(a), f(b)))
    return out
def relay(s, mort, rects, n, nx, ny, seed=1, header_every=0, feather=3, jitter=.10, flip=True):
    """lay nx x ny bricks in running bond. Returns the surface and the re-laid mortar mask"""
    g = np.random.default_rng(seed); src = [s.c, s.n, s.ao, s.r, mort]; N = s.size; acc = [np.zeros((n, n) + a.shape[2:], np.float32) for a in src]; ws = np.zeros((n, n), np.float32); cw, ch = n / nx, n / ny; deck = []
    for j in range(ny):
        for i in range(nx):
            if not deck: deck = list(g.permutation(len(rects)))
            x0, x1, y0, y1 = rects[deck.pop()]; X = (i + .5 * (j % 2)) * cw; Y = j * ch; ix, iy = int(np.floor(X)) - 4, int(np.floor(Y)) - 4; w, h = int(cw) + 10, int(ch) + 10
            fx, fy = (x1 - x0) / cw, (y1 - y0) / ch; fl = flip and g.random() < .5; px = max(1, int(round(fx)))
            u = np.arange(ix, ix + w) - X; v = np.arange(iy, iy + h) - Y; m = 8; pad = [np.arange(int(y0) - m * 2, int(y1) + m * 2) % N, np.arange(int(x0) - m * 2, int(x1) + m * 2) % N]; I = np.ix_(*pad)
            uu = (cw - u if fl else u) * fx + m * 2; vv = v * fy + m * 2; mx, my = np.meshgrid(uu.astype(np.float32), vv.astype(np.float32)); wt = (np.clip((np.minimum(u, cw - u) + feather) / (2 * feather), 0, 1)[None] * np.clip((np.minimum(v, ch - v) + feather) / (2 * feather), 0, 1)[:, None]).astype(np.float32); O = np.ix_(np.arange(iy, iy + h) % n, np.arange(ix, ix + w) % n)
            tone = np.exp(g.normal(0, jitter)); ws[O] += wt
            for q, (A, a) in enumerate(zip(acc, src)):
                t = a[I]; t = cv2.blur(t, (px, px)) if px > 1 else t; p = cv2.remap(t, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                if q == 0: p = p * tone
                if q == 1 and fl: p = p * np.float32([-1, 1, 1])
                A[O] += p * (wt[..., None] if p.ndim == 3 else wt)
    ws = np.maximum(ws, 1e-4); acc = [A / (ws[..., None] if A.ndim == 3 else ws) for A in acc]; return S(acc[0], norm(acc[1]), acc[2], acc[3], np.zeros((n, n), np.float32)), acc[4]
z = lambda a: (a - a.mean()) / a.std()
hue = lambda c, i, j: z(np.log((c[..., i] + .01) / (c[..., j] + .01)))         # log channel ratio, standardised
def walling(slug, courses, across, mortar, face_rgb, mortar_rgb, n=2048, nx=10, ny=30, contrast=.8, sat=.6, seed=1, jitter=.1, r=(.86, .95), thr=(.2, 1.1), nk=1., ny_flip=True, thin=0):
    s = scan(slug); h = height(slug); s = flatten(s, 5, .8); h = h - blur(h, s.size / 24); L = s.c @ np.float32([.2126, .7152, .0722]); mo = z(mortar(s.c, L / L.mean(), z(h))); R = [(a + thin, b - thin, c + thin, d - thin) for a, b, c, d in cells(blur(mo, 3), courses, across)]
    print(f"  {slug}: {len(R)} bricks of {courses * across}"); o, mk = relay(s, mo, R, n, nx, ny, seed, jitter=jitter, flip=ny_flip); k = smooth(*thr, blur(mk, 1.2)); f = 1 - k; L = np.maximum(1e-4, o.c @ np.float32([.2126, .7152, .0722]))
    ch = o.c / L[..., None]; c = 0
    for w, rgb, ct, st in ((f, face_rgb, contrast, sat), (k, mortar_rgb, contrast, .25)):
        W3 = w[..., None]; Lm = (L * w).sum() / w.sum(); cm = (ch * W3).sum((0, 1)) / w.sum(); t = (L / Lm)[..., None] ** ct * np.clip(ch / cm, .3, 3) ** st; t /= (t * W3).sum((0, 1)) / w.sum(); c = c + W3 * t * np.float32(rgb)
    o.c = c.astype(np.float32); o.r = np.clip(o.r - (o.r * f).sum() / f.sum() + r[0], 0, 1) * f + k * np.clip(o.r - (o.r * k).sum() / k.sum() + r[1], 0, 1); o.ao = np.clip(o.ao, .35, 1); return bump(o, nk), k

SURF = {}
def surface(f): SURF[f.__name__] = f; return f
PH = "Poly Haven photoscan"

# ================================================================ surfaces
@surface
def brick_red():                                            # Don Valley pressed red, thin grey lime joints
    s, k = walling("red_brick", 20, 6, lambda c, L, h: -hue(c, 0, 1) - .8 * h, (.202, .094, .060), (.205, .185, .155), contrast=.7, sat=.42, jitter=.12, r=(.86, .95), thr=(.25, 1.2), thin=5)
    save("brick_red", s, 2, PH + ", re-laid on the 200 x 66.7 mm Ontario module", "red_brick", res=2048)
@surface
def brick_buff():                                           # Don Valley / Yorkville buff-yellow
    s, k = walling("factory_brick", 16, 5.5, lambda c, L, h: -hue(c, 0, 1) - 1.2 * h, (.355, .27, .16), (.27, .245, .205), contrast=.62, sat=.5, jitter=.09, seed=2, r=(.87, .95), thr=(.15, 1.1), nk=.8)
    save("brick_buff", s, 2, PH + " (recoloured), re-laid on the 200 x 66.7 mm Ontario module", "factory_brick", res=2048)
@surface
def brick_brown():                                          # 1960s-80s iron-spot brown
    s, k = walling("brick_wall_10", 22, 8, lambda c, L, h: z(L) - h, (.122, .068, .044), (.23, .20, .16), contrast=.7, sat=.6, jitter=.12, seed=3, r=(.68, .93), thr=(.7, 1.9))
    save("brick_brown", s, 2, PH + ", re-laid on the 200 x 66.7 mm Ontario module", "brick_wall_10")
@surface
def brick_painted():                                        # white-painted masonry, joints painted over
    s, k = walling("red_brick", 20, 6, lambda c, L, h: -hue(c, 0, 1) - .8 * h, (.62, .60, .55), (.53, .51, .46), contrast=.16, sat=.08, jitter=.03, seed=4, r=(.55, .62), thr=(.25, 1.2), nk=.8)
    n = s.size; s.c *= (1 - .06 * smooth(0, 2, noise(n, (40, 3), 11, 4)))[..., None]
    save("brick_painted", s, 2, PH + " (painted white), re-laid on the 200 x 66.7 mm module", "red_brick")
@surface
def asphalt():                                              # grey, salted, polished aggregate
    s = scatter(flatten(scan("asphalt_pit_lane"), 10), 2048, .62, .14, 11); s = recolour(s, (.078, .079, .081), .85, .25); n = s.size
    s.c *= (1 + .02 * noise(n, 14, 12, 3))[..., None]; save("asphalt", bump(rough(s, .9, .8), .9), 3, PH + ", re-synthesised", "asphalt_pit_lane", res=2048)
@surface
def asphalt_worn():                                         # old, bleached, hairline cracks
    s = flatten(scatter(flatten(scan("asphalt_04"), 24), 1024, .5, .2, 13), 16); s = recolour(s, (.122, .122, .122), 1.0, .25); n = s.size
    d, own = voronoi(n, 5, 14, 9.); gate = smooth(-.2, .5, noise(n, 4, 15, 2)); k = np.exp(-(d / 1.3) ** 2) * gate; d2, _ = voronoi(n, 17, 16, 5.); k = np.maximum(k, .75 * np.exp(-(d2 / .9) ** 2) * smooth(.75, 1.4, noise(n, 3, 17, 2)))
    s.c *= (1 - .45 * k)[..., None] * (1 + .02 * noise(n, 14, 18, 3))[..., None]; s.n = addn(s.n, h2n(-3.5 * blur(k, .8), 2.9)); s.ao = s.ao * (1 - .5 * k); save("asphalt_worn", rough(s, .92, .8), 3, PH + ", re-synthesised with a crack network", "asphalt_04")
def voronoi(n, cells, seed, wob=0.):
    """distance (px) to the nearest cell border, and owner id; periodic"""
    g = np.random.default_rng(seed); cs = n / cells; P = np.array([((i + g.random()) * cs, (j + g.random()) * cs) for j in range(cells) for i in range(cells)]); y, x = np.mgrid[0:n, 0:n].astype(np.float32); x = x + wob * noise(n, cells * 4, seed + 1, 4); y = y + wob * noise(n, cells * 4, seed + 2, 4); a = np.full((n, n), 1e9, np.float32); b = a.copy(); o = np.zeros((n, n), np.int32)
    for i, (px, py) in enumerate(P):
        dx = np.abs(x - px); dx = np.minimum(dx, np.abs(n - dx)); dy = np.abs(y - py); dy = np.minimum(dy, np.abs(n - dy)); d = np.sqrt(dx * dx + dy * dy); f = d < a; b = np.where(f, a, np.minimum(b, d)); a = np.where(f, d, a); o[f] = i
    return (b - a) * .5, o
def broom(n=2048):
    """broom-finished flatwork: brush strokes run along x (across the walking direction, which is v)"""
    s = scatter(flatten(scan("brushed_concrete_03"), 10), n, .55, .2, 21); g = scatter(flatten(scan("granular_concrete"), 10), n, .42, .16, 22); s = recolour(s, (1, 1, 1), .38, .15); g = recolour(g, (1, 1, 1), .55, .3)
    s.c = s.c * g.c; s.n = addn(bump(s, .8).n, g.n, .5); s.ao = np.minimum(s.ao, g.ao); return recolour(s, (.372, .360, .335), 1, 1)
@surface
def sidewalk():
    s = broom(); n = s.size; s.c *= (1 + .015 * noise(n, 14, 23, 3))[..., None]; save("sidewalk", rough(s, .9, .8), 3, PH + "s combined, re-synthesised; no joints (see sidewalk_slabs)", "brushed_concrete_03+granular_concrete", res=2048)
@surface
def sidewalk_slabs():                                       # City of Toronto bays 1.5 m, 6 mm tooled joints with a trowelled 60 mm margin
    s = broom(1024); n = s.size; mm = 3000 / n; y, x = np.mgrid[0:n, 0:n].astype(np.float32) * mm; e = lambda v: 750 - np.abs((v % 1500) - 750); d = np.minimum(e(x), e(y)); j = 1 - smooth(2.5, 5.5, d); m = 1 - smooth(48, 56, d); g = np.random.default_rng(3); t = g.normal(0, .010, (2, 2))
    tone = t[(y // 1500).astype(int), (x // 1500).astype(int)]; s.c *= ((1 + tone) * (1 + .05 * m) * (1 - .62 * j) * (1 - .10 * np.exp(-d / 30)))[..., None]; hh = -7 * (1 - smooth(1, 10, d)); s.n = addn(s.n * np.dstack([1 - .7 * m, 1 - .7 * m, np.ones_like(m)]), h2n(hh, mm)); s.ao = s.ao * (1 - .5 * j)
    save("sidewalk_slabs", rough(s, .88, .8), 3, PH + "s combined; 1.5 m bays with tooled joints", "brushed_concrete_03+granular_concrete")
@surface
def concrete():                                             # board/ply-formed structural concrete
    s = flatten(scan("concrete_wall_008"), 5, .9); s = recolour(s, (.315, .305, .280), 1.0, .5); save("concrete", rough(s, .84), 4, PH, "concrete_wall_008")
@surface
def concrete_panels():                                      # precast, fine exposed aggregate, 2 x 2 m panels with 15 mm sealant joints
    n = 1024; mm = 4000 / n; s = scatter(flatten(scan("granular_concrete"), 10), n, .34, .16, 31); s = recolour(s, (.385, .365, .325), .7, .4); y, x = np.mgrid[0:n, 0:n].astype(np.float32) * mm; e = lambda v: np.minimum(v % 2000, 2000 - v % 2000); d = np.minimum(e(x), e(y)); j = 1 - smooth(6, 10, d); t = np.random.default_rng(5).normal(0, .05, (2, 2))[(y // 2000).astype(int), (x // 2000).astype(int)]
    streak = smooth(.4, 2.2, noise(n, (36, 2), 32, 4, .6)) * np.exp(-(y % 2000) / 900); s.c *= ((1 + t) * (1 - .16 * streak) * (1 - .10 * np.exp(-d / 40)))[..., None]; s.c = s.c * (1 - j[..., None]) + j[..., None] * np.float32([.12, .115, .105]); s.n = addn(s.n, h2n(-9 * (1 - smooth(5, 16, d)), mm)); s.ao = np.minimum(s.ao, 1 - .45 * j); s.r = s.r * (1 - j) + .7 * j
    save("concrete_panels", rough(s, .85), 4, PH + ", laid out as 2 m precast panels", "granular_concrete")
@surface
def limestone():                                            # Queenston / Indiana smooth ashlar, 600 mm courses
    s = flatten(scan("sandstone_blocks_08"), 4, .75); s = recolour(s, (.475, .44, .365), .9, .55); save("limestone", rough(s, .8), 3, PH, "sandstone_blocks_08")
@surface
def sandstone():                                            # Credit Valley brownstone, rock-faced coursed ashlar
    s = flatten(scan("sandstone_blocks_05"), 4, .7); s = recolour(s, (.205, .115, .082), .85, .4); save("sandstone", rough(s, .88), 2.4, PH + " (recoloured)", "sandstone_blocks_05")
@surface
def roof_gravel():                                          # built-up roof, pea gravel in bitumen
    s = scatter(flatten(scan("gravel_embedded_concrete"), 10), 1024, .36, .16, 41); s = recolour(s, (.27, .255, .23), .95, .6); s.c *= (1 + .03 * noise(1024, 13, 42, 3))[..., None]; save("roof_gravel", bump(rough(s, .95, .6), 1.2), 3, PH + ", re-synthesised", "gravel_embedded_concrete")
@surface
def pavers():                                               # 200 x 100 concrete unit pavers, running bond
    s = flatten(scan("pavement_03"), 16, .75); s = recolour(s, (.255, .228, .198), .8, .5); save("pavers", rough(s, .88), 2, PH, "pavement_03")
@surface
def granite_dark():                                         # polished black-grey granite cladding, 1500 x 750 panels
    n = 1024; mm = 3000 / n; s = scatter(unseam(flatten(scan("granite_tile_03"), 10).map(lambda a: a[130:770, 720:1360].copy()), .12), n, .45, .16, 51); s.n[..., :2] *= 0; s = recolour(s, (.042, .041, .043), .9, .35); y, x = np.mgrid[0:n, 0:n].astype(np.float32) * mm; e = lambda v, p: np.minimum(v % p, p - v % p); d = np.minimum(e(x, 1500), e(y, 750)); j = 1 - smooth(2, 5, d); t = np.random.default_rng(6).normal(0, .02, (4, 2))[(y // 750).astype(int), (x // 1500).astype(int)]
    s.c *= ((1 + t) * (1 - .6 * j))[..., None]; s.n = h2n(-3 * j, mm); s.ao = 1 - .4 * j; s.r = np.clip(.17 + .5 * j + .03 * noise(n, 5, 52, 4), .05, 1); s.m *= 0; save("granite_dark", s, 3, PH + " as polished 1500 x 750 mm panels", "granite_tile_03")

# ---------------------------------------------------------------- stochastic ground, straight from scans
def stoch(name, slug, metres, rgb, scale, seed, r, n=1024, cell=.16, contrast=.9, sat=.5, mott=.05, guide=None, nk=1., spread=.8, res="2k"):
    s = scatter(flatten(scan(slug, res), 10), n, scale, cell, seed, guide); s = recolour(s, rgb, contrast, sat); s.c *= (1 + .5 * mott * noise(n, 13, seed + 1, 3))[..., None]; save(name, bump(rough(s, r, spread), nk), metres, PH + ", re-synthesised", slug, res=n)
def plain(name, slug, metres, rgb, r, contrast=.9, sat=.5, fl=5, k=.8, nk=1., note=PH, res="2k", metal=None):
    s = recolour(flatten(scan(slug, res), fl, k), rgb, contrast, sat); s.m = s.m * 0 + (metal or 0); save(name, bump(rough(s, r), nk), metres, note, slug)
green = lambda c: (c[..., 1] - c[..., 0]) / (c.sum(2) + .02)
def _reg(name, f, *a, **k): SURF[name] = lambda: f(name, *a, **k)
_reg("grass", stoch, "grass_ground", 3, (.062, .088, .028), .85, 61, .93, 2048, .12, 1.0, .45, .07, green)
_reg("grass_dry", stoch, "grass_ground", 3, (.165, .138, .072), .45, 63, .95, 1024, .14, .9, .5, .07, lambda c: -green(c))
_reg("turf", stoch, "grass_ground", 3, (.040, .088, .030), .42, 65, .88, 1024, .14, .75, .12, .03, green)
_reg("dirt", stoch, "dirt", 3, (.125, .088, .058), .7, 67, .95)
_reg("gravel", stoch, "gravel_floor_02", 2, (.25, .235, .21), .42, 69, .94, nk=1.1)
_reg("ballast", stoch, "gravel_floor_02", 2, (.155, .147, .138), 1.15, 71, .93, cell=.3, contrast=1.1)
_reg("sand", stoch, "coast_sand_01", 3, (.36, .285, .19), .6, 73, .95, contrast=.75)
_reg("forest_floor", stoch, "leaves_forest_ground", 3, (.105, .070, .040), .6, 75, .92, cell=.25, contrast=.85, sat=.6)
_reg("stucco", stoch, "plastered_wall", 3, (.52, .46, .375), .55, 79, .93, mott=.03)
_reg("rock", plain, "rock_face_03", 4, (.205, .19, .168), .9, sat=.35)
_reg("bark", plain, "bark_willow_02", 1, (.115, .088, .064), .94, sat=.3, fl=6, k=.95, nk=1.1)
_reg("cobble", plain, "cobblestone_floor_08", 2, (.20, .188, .17), .82, sat=.5)
_reg("granite_pavers", plain, "granite_tile_03", 2, (.27, .262, .252), .62, contrast=.8, sat=.3)
_reg("wood_planks", plain, "wooden_planks", 2, (.27, .175, .105), .74)
_reg("wood_dark", plain, "dark_wooden_planks", 2, (.070, .043, .027), .6)
_reg("roof_tar", plain, "bitumen", 4, (.050, .049, .048), .88, sat=.2)
_reg("interlock", plain, "herringbone_pavement_03", 2, (.215, .152, .118), .88, contrast=.8)
_reg("brick_paving", plain, "double_brick_floor", 2, (.19, .078, .052), .84, contrast=.9)
_reg("roof_slate", plain, "grey_roof_tiles_02", 2, (.105, .112, .118), .72, sat=.2)
_reg("siding_wood", plain, "dark_planks", 2, (.46, .45, .42), .66, contrast=.45, sat=.2, note=PH + " (painted off-white: tint it)")
_reg("metal_corrugated", plain, "corrugated_iron_03", 2, (.42, .435, .44), .45, contrast=.7, sat=.3, metal=.7)
_reg("metal_painted", plain, "green_metal_rust", 2, (.52, .52, .51), .45, contrast=.12, sat=.05, note=PH + " (neutral paint: tint it)")
_reg("leaves_autumn", plain, "forest_floor", 2, (.19, .115, .048), .85, sat=.9, k=.6)
SY = "Generated: "
def grid(n, metres): mm = metres * 1000 / n; y, x = np.mgrid[0:n, 0:n].astype(np.float32) * mm; return y, x, mm
edge = lambda v, p: np.minimum(v % p, p - v % p)
@surface
def roof_shingles():                                        # laminated asphalt shingles, 143 mm exposure, courses run along x, up-slope = up
    n = 1024; y, x, mm = grid(n, 2); g = np.random.default_rng(81); E = 2000 / 14; row = (y // E).astype(int); f = E - y % E; tone = np.zeros((n, n), np.float32); hh = tone.copy(); xs = x[0]
    for r in range(14):
        w = g.uniform(90, 230, 40); c = np.cumsum(w); c = c[: np.searchsorted(c, 2000 - 60)]; c = c * 2000 / c[-1]; o = g.uniform(0, 2000); k = np.searchsorted(c, (xs + o) % 2000) % len(c); lam = (np.arange(len(c)) + r) % 2; tn = g.normal(0, .06, len(c)) - .07 * lam; m = slice(int(np.ceil(r * E / mm)), int(np.ceil((r + 1) * E / mm))); tone[m] = tn[k]; hh[m] = 2.6 * lam[k]
    s = scatter(flatten(scan("gravel_stones"), 10), n, .16, .2, 82); s = recolour(s, (1, 1, 1), .8, .25); d = y % E; lap = np.exp(-d / 5.5); s.c = s.c * np.exp(tone)[..., None] * (1 - .62 * lap)[..., None] * (1 + .06 * noise(n, 5, 83, 4))[..., None]; H = blur(hh + 5 * (d / E), .7); s.n = addn(bump(s, .7).n, h2n(H, mm), .8); s.ao = 1 - .5 * lap; s.m *= 0
    save("roof_shingles", rough(recolour(s, (.078, .074, .070), 1, 1), .94, .5), 2, SY + "laminated asphalt shingles, scan granules", "gravel_stones")
@surface
def metal_panel():                                          # aluminium composite cladding, 1500 x 1000 cassettes, 12 mm reveals
    n = 1024; y, x, mm = grid(n, 3); d = np.minimum(edge(x, 1500), edge(y, 1000)); j = 1 - smooth(5, 8, d); g = np.random.default_rng(85); s = flat(n, (.47, .485, .50), .36, .55); t = g.normal(0, .02, (3, 2))[(y // 1000).astype(int), (x // 1500).astype(int)]
    s.c *= ((1 + t + .012 * noise(n, (3, 40), 86, 4)) * (1 - .88 * j))[..., None]; s.n = addn(h2n(-10 * (1 - smooth(4, 10, d)), mm), h2n(.55 * noise(n, 5, 87, 2), mm)); s.r = np.clip(s.r + .035 * noise(n, 6, 88, 4) + .4 * j, 0, 1); s.m *= 1 - j; s.ao = 1 - .6 * j; save("metal_panel", s, 3, SY + "1500 x 1000 mm composite cassettes")
@surface
def metal_brushed():
    n = 1024; b = noise(n, (6, 512), 89, 2) + .6 * noise(n, (24, 256), 90, 2); s = flat(n, (.56, .57, .58), .34, 1); s.c *= (1 + .022 * b)[..., None]; s.r = np.clip(s.r + .035 * b + .02 * noise(n, 4, 91, 4), .1, 1); s.n = h2n(.05 * b, 2000 / n); save("metal_brushed", s, 2, SY + "horizontal satin brush")
@surface
def roof_copper():                                          # verdigris, standing seams every 500 mm running up-slope
    n = 1024; y, x, mm = grid(n, 3); d = edge(x, 500); p = noise(n, (30, 5), 92, 5, .6); q = noise(n, 9, 93, 6, .6); t = smooth(.7, 2.4, p * .7 + q * .6); v = smooth(-1.5, 2, q)
    c = np.float32([.135, .32, .245]) * (1 - v[..., None]) + np.float32([.235, .435, .345]) * v[..., None]; t = t * .22; c = c * (1 - t[..., None]) + t[..., None] * np.float32([.10, .085, .055]); xs = edge(y + 750 * ((x // 500) % 2), 1500); j = 1 - smooth(1.5, 4, xs); sh = np.exp(-np.maximum(0, d - 12) / 14) * (d > 12)
    s = flat(n, (1, 1, 1), .72, .12); s.c = c * ((1 + .05 * white(n, 1, 94)) * (1 - .3 * sh) * (1 - .4 * j))[..., None]; s.n = h2n(25 * blur(1 - smooth(8, 14, d), 1) - 1.5 * j + .5 * noise(n, 7, 95, 3), mm); s.ao = 1 - .4 * sh; s.r = np.clip(s.r + .06 * q, 0, 1); save("roof_copper", s, 3, SY + "standing-seam copper with verdigris")
@surface
def marble():                                               # white, grey-veined, 1500 x 1000 slabs, honed
    n = 1024; y, x, mm = grid(n, 3); s = flat(n, (.72, .71, .685), .24); px, py = (x // 1500).astype(int), (y // 1000).astype(int); v = np.zeros((n, n), np.float32)
    for sd, ce, a, w in ((96, (3, 5), .10, .09), (97, (6, 9), .07, .07), (98, (12, 14), .05, .06)):
        f = noise(n, ce, sd, 5, .55); q = a * np.exp(-np.abs(f) / w) * smooth(-.6, 1.4, noise(n, 5, sd + 50, 2)); o = np.zeros_like(v)
        for i in range(2):
            for k in range(3): m = (px == i) & (py == k); o[m] = np.roll(q, ((k * 2 + i) * 331, (i + k * 3) * 217), (0, 1))[m]
        v += o
    d = np.minimum(edge(x, 1500), edge(y, 1000)); j = 1 - smooth(1.5, 4, d); s.c = s.c * (1 - v[..., None] * np.float32([1, .97, .9])) * (1 + .02 * noise(n, 8, 99, 4))[..., None] * (1 - .5 * j)[..., None]; s.n = h2n(-2 * j, mm); s.r = np.clip(s.r + .03 * noise(n, 6, 100, 4) + .4 * j, 0, 1); s.ao = 1 - .3 * j; save("marble", s, 3, SY + "white veined slabs 1500 x 1000 mm")
@surface
def tile_ceramic():                                         # glazed 200 x 100 wall tile, stack of half-bond courses, 3 mm grout
    n = 1024; y, x, mm = grid(n, 2); r = (y // 100).astype(int); xx = (x + 100 * (r % 2)) % 2000; d = np.minimum(edge(xx, 200), edge(y, 100)); j = 1 - smooth(1.5, 3.2, d); g = np.random.default_rng(101); i = (r, (xx // 200).astype(int)); s = flat(n, (.68, .68, .655), .13); s.c = s.c * (1 + g.normal(0, .025, (20, 10))[i])[..., None] * (1 - j[..., None]) + j[..., None] * np.float32([.30, .29, .27])
    nn = h2n(-2.2 * (1 - smooth(1, 7, d)) + .12 * noise(n, 14, 102, 2), mm); s.n = addn(nn, norm(np.dstack([g.normal(0, .006, (20, 10))[i], g.normal(0, .006, (20, 10))[i], np.ones((n, n))]))); s.r = s.r * (1 - j) + .85 * j; s.ao = 1 - .3 * j; save("tile_ceramic", s, 2, SY + "glazed 200 x 100 mm tile")
@surface
def terrazzo():
    n = 1024; g = np.random.default_rng(103); a = np.full((n, n, 3), (.50, .47, .42), np.float32); P = np.float32([[.62, .60, .56], [.36, .33, .29], [.13, .125, .12], [.45, .33, .22], [.55, .53, .50], [.24, .15, .11]])
    for k, (lo, hi) in ((700, (6, 11)), (3500, (2.5, 6)), (9000, (1, 2.6))):
        for _ in range(k):
            c = g.uniform(0, n, 2); t = np.sort(g.uniform(0, 2 * np.pi, g.integers(4, 8))); q = c + np.c_[np.cos(t), np.sin(t)] * g.uniform(lo, hi) * g.uniform(.7, 1.2, (len(t), 1)); col = P[g.choice(6, p=[.3, .22, .13, .1, .18, .07])] * g.uniform(.85, 1.12)
            for ox in {0, n if c[0] < 14 else 0, -n if c[0] > n - 14 else 0}:
                for oy in {0, n if c[1] < 14 else 0, -n if c[1] > n - 14 else 0}: cv2.fillPoly(a, [np.int32((q + (ox, oy)) * 16)], [float(v) for v in col], cv2.LINE_AA if False else 8, 4)
    y, x, mm = grid(n, 2); d = np.minimum(edge(x, 1000), edge(y, 1000)); j = 1 - smooth(1.5, 3, d); s = flat(n, (1, 1, 1), .22); s.c = blur(a, .6) * (1 - j[..., None]) + j[..., None] * np.float32([.36, .27, .13]); s.r = np.clip(s.r + .03 * noise(n, 6, 104, 4), 0, 1); s.m = j * .8; save("terrazzo", s, 2, SY + "marble-chip terrazzo, 1 m bays, brass strips")
@surface
def siding_vinyl():                                         # double-4 lap siding, 100 mm exposure, neutral: tint it
    n = 1024; y, x, mm = grid(n, 2); d = 100 - y % 100; s = flat(n, (.62, .615, .59), .5); f = y % 100; lap = np.exp(-f / 4); gr = noise(n, (8, 200), 105, 3); s.c *= ((1 - .5 * lap) * (1 + .012 * gr))[..., None]; s.n = h2n(blur(9 * f / 100, .8) + .05 * gr, mm); s.ao = 1 - .5 * lap; save("siding_vinyl", s, 2, SY + "lap siding, 100 mm exposure (tint it)")
@surface
def concrete_stained():                                     # road-salt bloom over damp-dark concrete (splash zones, garages, underpasses)
    n = 1024; s = scatter(flatten(scan("granular_concrete"), 10), n, .42, .16, 113); s = recolour(s, (.285, .275, .255), .7, .3); f = noise(n, 11, 114, 6, .62); w = (.5 * smooth(.5, 2.2, f) * np.clip(.7 + .3 * white(n, 1.2, 115), 0, 1))[..., None]; dk = smooth(.4, 2.2, noise(n, 13, 116, 5, .6))[..., None]
    s.c = s.c * (1 - .16 * dk) * (1 - w) + w * np.float32([.56, .55, .53]); s.m *= 0; save("concrete_stained", rough(s, .88), 3, PH + " with generated salt bloom", "granular_concrete")
@surface
def snow():                                                 # settled snow: soft wind relief, crystal grain
    n = 1024; mm = 4000 / n; g = white(n, .8, 120); s = flat(n, (.83, .86, .90), .75); s.c *= (1 + .012 * g + .008 * noise(n, 14, 121, 4))[..., None]; s.n = addn(h2n(2.2 * noise(n, 9, 122, 4, .42), mm), h2n(.35 * g, mm)); s.r = np.clip(s.r + .04 * g, 0, 1); save("snow", s, 4, SY + "settled snow")
@surface
def ice():
    n = 1024; s = flat(n, (.50, .56, .60), .12); d, _ = voronoi(n, 5, 106, 25.); d2, _ = voronoi(n, 13, 107, 12.); k = .8 * np.exp(-d / 1.5) + .4 * np.exp(-d2 / 1.1) * smooth(0, 1.2, noise(n, 4, 108, 2)); f = smooth(.2, 2, noise(n, 6, 109, 5, .6)); w = np.clip(.8 * k + .14 * f, 0, 1)[..., None]
    s.c = s.c * (1 - w) + w * np.float32([.78, .82, .86]); s.r = np.clip(s.r + .25 * f + .2 * k + .03 * noise(n, 9, 110, 4), 0, 1); s.n = h2n(1.5 * noise(n, 5, 111, 4) - 1.2 * blur(k, 1), 3000 / n); save("ice", s, 3, SY + "lake / rink ice with cracks and frost")
@surface
def chainlink():                                            # 50 mm galvanised mesh; alpha.png holds the cut-out
    n = 1024; y, x, mm = grid(n, .5); p = 500 / 7; h = np.zeros((n, n), np.float32); a = h.copy()
    for sg in (1, -1):
        u = (x + sg * y) % p; e = np.abs(u - p / 2) * .7071; w = 1 - smooth(1.5, 2.1, e); hh = np.sqrt(np.maximum(0, 3.6 - e * e)) + .9 * sg * np.cos(2 * np.pi * (x - sg * y) / (2 * p)); h = np.where((w > .3) & (hh > h), hh, h); a = np.maximum(a, w)
    s = flat(n, (.40, .41, .41), .5, .85); s.c *= (1 + .06 * noise(n, 40, 112, 3))[..., None]; s.n = h2n(blur(h, .8), mm); save("chainlink", s, .5, SY + "50 mm mesh", note="cut-out mask in alpha.png")
    b = io.BytesIO(); Image.fromarray((a * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(b, "PNG", optimize=True); put(OUT / "chainlink/alpha.png", b.getvalue())

if __name__ == "__main__":
    for k in (sys.argv[1:] or SURF): SURF[k]()
