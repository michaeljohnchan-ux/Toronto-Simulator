"""Procedural leaf-cluster atlas + bark layers for the vegetation module -> public/textures/vegetation/.
leaf_a.webp: R luminance detail, G per-leaf random id, B leaf coverage.   leaf_b.webp: R,G normal xy, B twig coverage (twigs stay when leaves fall).
4x4 cells of 512 px, cluster grows from the bottom centre.  bark.webp: 4 layers of 512 stacked (furrowed, smooth, plated conifer, birch): R luminance, GB normal xy."""
import sys, io, urllib.request, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from common import ROOT, RAW
OUT = ROOT / "public/textures/vegetation"; S = 1024; ST = 256
half = {  # right half outlines, base (0,0) tip (0,1)
 "maple": [(0,.05),(.10,.0),(.27,-.05),(.33,.05),(.50,.06),(.50,.17),(.63,.26),(.47,.32),(.37,.37),(.45,.48),(.61,.54),(.54,.62),(.60,.76),(.43,.69),(.33,.72),(.29,.62),(.15,.53),(.16,.66),(.25,.74),(.16,.78),(.17,.89),(.07,.88),(0,1)],
 "silver": [(0,.04),(.14,-.02),(.24,-.10),(.30,.02),(.46,.03),(.44,.13),(.60,.22),(.38,.26),(.20,.29),(.35,.42),(.55,.47),(.53,.58),(.66,.76),(.45,.68),(.34,.70),(.27,.56),(.08,.42),(.09,.60),(.22,.70),(.14,.76),(.18,.90),(.07,.87),(0,1)],
 "oak": [(0,0),(.04,.10),(.13,.15),(.22,.13),(.20,.21),(.09,.28),(.20,.34),(.37,.36),(.33,.43),(.40,.50),(.26,.50),(.11,.50),(.20,.59),(.38,.66),(.33,.71),(.36,.79),(.22,.75),(.10,.71),(.15,.82),(.24,.90),(.12,.89),(.07,.95),(0,1)],
 "ovate": [(0,0),(.12,.04),(.24,.12),(.33,.24),(.36,.36),(.34,.50),(.27,.64),(.18,.78),(.08,.90),(0,1)],
 "birch": [(0,0),(.16,.03),(.30,.14),(.36,.27),(.32,.42),(.22,.60),(.11,.80),(0,1)],
 "poplar": [(0,.04),(.20,.0),(.38,.06),(.48,.18),(.45,.30),(.34,.48),(.20,.68),(.08,.86),(0,1)],
 "heart": [(0,.10),(.10,.01),(.24,.0),(.38,.08),(.46,.24),(.45,.42),(.36,.60),(.22,.77),(.09,.91),(0,1)],
 "willow": [(0,0),(.04,.10),(.075,.28),(.08,.45),(.06,.68),(.03,.88),(0,1)],
 "ginkgo": [(0,0),(.03,.22),(.14,.42),(.33,.58),(.55,.70),(.50,.82),(.38,.90),(.24,.96),(.10,.97),(.03,.90),(0,.66)],
 "petal": [(0,0),(.10,.12),(.28,.32),(.42,.55),(.42,.78),(.28,.94),(.10,.98),(0,.90)],
}
def smooth(p, k=1):
    p = np.array(p, float)
    for _ in range(k): q = np.empty((2 * len(p), 2)); q[0::2] = .8 * p + .2 * np.roll(p, -1, 0); q[1::2] = .2 * p + .8 * np.roll(p, -1, 0); p = q
    return p
def stamp(kind, veins=6, serr=0):
    """alpha, luminance, normal xy of one flat leaf in a STxST box: x in [-.75,.75], y in [-.25,1.25]"""
    h = np.array(half[kind], float); o = np.r_[h, h[::-1][1:-1] * [-1, 1]]
    if kind not in ("maple", "silver", "oak"): o = smooth(o, 2)
    k = 4; to = lambda p: [((x + .75) / 1.5 * ST * k, (1.25 - y) / 1.5 * ST * k) for x, y in p]
    if serr:
        L = np.cumsum(np.r_[0, np.hypot(*np.diff(np.r_[o, o[:1]], axis=0).T)]); t = np.linspace(0, L[-1], 240, endpoint=False); c = np.r_[o, o[:1]]; o = np.column_stack([np.interp(t, L, c[:, i]) for i in (0, 1)]); n = np.roll(o, -1, 0) - np.roll(o, 1, 0); n = np.column_stack([n[:, 1], -n[:, 0]]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9; o += n * (serr * ((np.arange(240) % 6) / 6 - .4))[:, None]
    im = Image.new("L", (ST * k, ST * k)); d = ImageDraw.Draw(im); d.polygon(to(o), fill=255); d.line(to([(0, -.22), (0, .1)]), fill=255, width=9); a = np.array(im.resize((ST, ST), Image.LANCZOS)) / 255.
    v = Image.new("L", (ST * k, ST * k)); d = ImageDraw.Draw(v); d.line(to([(0, -.2), (0, .98)]), fill=255, width=11)
    if kind in ("maple", "silver"):
        for x, y in ((.57, .72), (.6, .25), (.3, -.03)):
            for s in (-1, 1): d.line(to([(0, .06), (s * x, y)]), fill=210, width=8); [d.line(to([(s * x * f, .06 + (y - .06) * f), (s * (x * f + g), .06 + (y - .06) * f + e)]), fill=120, width=4) for f, g, e in ((.45, .02, .16), (.6, .12, .02), (.75, .0, .1))]
        for y in (.35, .5, .65, .8): [d.line(to([(0, y), (s * .13, y + .12)]), fill=120, width=4) for s in (-1, 1)]
    elif kind == "ginkgo": [d.line(to([(0, .02), (np.sin(t) * 1.0, np.cos(t))]), fill=110, width=4) for t in np.linspace(-.75, .75, 21)]
    else:
        for y in np.linspace(.08, .85, veins): [d.line(to([(0, y), (s * .45, y + .22)]), fill=150, width=5) for s in (-1, 1)]
    v = np.array(v.resize((ST, ST), Image.LANCZOS)) / 255.; vb = nd.gaussian_filter(v, 3); hgt = -vb * 1.0 + nd.gaussian_filter(a, 9) * .5; gy, gx = np.gradient(hgt); X = np.linspace(-.75, .75, ST)[None].repeat(ST, 0)
    return dict(a=a, l=np.clip(.80 + .34 * v - .16 * vb, 0, 1.3), nx=np.clip(gx * 7 - X * .55, -1, 1), ny=np.clip(gy * 7, -1, 1))
def compound(kind, n, lf, w=1.):
    """pinnate leaf made of n leaflet pairs"""
    q = stamp(kind, 5); C = dict(a=np.zeros((ST, ST)), l=np.zeros((ST, ST)), nx=np.zeros((ST, ST)), ny=np.zeros((ST, ST))); r = np.random.default_rng(5)
    def put(x, y, ang, L):
        blit(C, None, q, ((x + .75) / 1.5 * ST, (1.25 - y) / 1.5 * ST), ang, L / 1.5 * ST * 1.5, (r.normal(0, .25), r.normal(0, .2)), 0, sh=0, width=w)
    for i in range(n): y = -.02 + i / n * .95; L = lf * (1.0 - .45 * abs(i / n - .45) ** 1.5); [put(s * .012, y, s * (68 - 14 * i / n) + r.normal(0, 5), L) for s in (-1, 1)]
    put(0, .93, 0, lf * .9); im = Image.new("L", (ST, ST)); ImageDraw.Draw(im).line([(ST / 2, ST * .99), (ST / 2, ST * .22)], fill=255, width=3); m = np.array(im) / 255.; C["a"] = np.maximum(C["a"], m); C["l"] = np.where(m > 0, .9, C["l"]); return C
def blit(C, ids, q, at, ang, size, tilt, lid, sh=.35, width=1., bend=0):
    """draw stamp q at pixel `at` (petiole base) pointing `ang` deg clockwise from up, tilted in 3D"""
    H, W = C["a"].shape; t = np.radians(ang); fx, fy = np.cos(tilt[0]), np.cos(tilt[1]); ux, uy = np.cos(t) * fx * width, np.sin(t) * fx * width; vx, vy = np.sin(t) * fy, -np.cos(t) * fy       # local x and y axes in image space
    R = size * .95; x0, x1, y0, y1 = int(max(0, at[0] - R)), int(min(W, at[0] + R)), int(max(0, at[1] - R)), int(min(H, at[1] + R))
    if x1 <= x0 or y1 <= y0: return
    Y, X = np.mgrid[y0:y1, x0:x1]; dx, dy = (X - at[0]) / size * 1.5, (Y - at[1]) / size * 1.5; det = ux * vy - vx * uy; det = det if abs(det) > .05 else .05
    lx, ly = (dx * vy - dy * vx) / det, (dy * ux - dx * uy) / det; lx = lx + bend * ly * ly; c = [(1.25 - ly) / 1.5 * ST, (lx + .75) / 1.5 * ST]
    s = {k: nd.map_coordinates(v, c, order=1, mode="constant") for k, v in q.items()}; m = np.clip((s["a"] - .5) * 3 + .5, 0, 1); b = np.s_[y0:y1, x0:x1]
    if sh: k = nd.gaussian_filter(m, size * .03); C["l"][b] *= 1 - sh * np.roll(k, (int(size * .04), int(size * .02)), (0, 1))
    nx, ny = s["nx"] * .5 + np.sin(tilt[0]) * .9, s["ny"] * .5 + np.sin(tilt[1]) * .9; NX = nx * np.cos(t) + ny * np.sin(t); NY = -nx * np.sin(t) + ny * np.cos(t)
    C["l"][b] = C["l"][b] * (1 - m) + m * s["l"] * (1 + .10 * np.sin(lid * 91.7)); C["nx"][b] = C["nx"][b] * (1 - m) + m * NX; C["ny"][b] = C["ny"][b] * (1 - m) + m * NY; C["a"][b] = np.maximum(C["a"][b], m)
    if ids is not None: ids[b] = np.where(m > .4, lid, ids[b])
def twigs(r, n, L, droop=0, spread=55, depth=2):
    """[(points, width px)], leaf nodes [(x, y, angle, order)]; y up in cell units"""
    T, Nd = [], []
    def grow(x, y, a, l, w, d):
        k = max(3, int(l / .035)); P = [(x, y)]; c = r.normal(0, 6 / k ** .5)
        for i in range(k): a += c + r.normal(0, 5) + droop; x += np.sin(np.radians(a)) * l / k; y += np.cos(np.radians(a)) * l / k; P.append((x, y)); Nd.append((x, y, a, i / k, d)) if (d or i > 1) else None
        T.append((P, w))
        if d < depth:
            m = n if d == 0 else max(2, n // 2)
            for j in range(m): i = int(k * (.12 + .82 * (j + r.random() * .6) / m)); p = P[min(i, k)]; s = 1 if j % 2 else -1; grow(p[0], p[1], a * .4 + s * (spread + r.normal(0, 9)) * (1 - .35 * j / m), l * (.62 - .30 * j / m) * r.uniform(.8, 1.15), w * .62, d + 1)
    grow(.5, 0, r.normal(0, 4), L, 15, 0); return T, Nd
def cell(kind, seed, leaf=.14, n=95, twn=6, L=.8, droop=0, spread=55, lam=None, width=1., facing=.55, stampk=None):
    r = np.random.default_rng(seed); C = {k: np.zeros((S, S)) for k in ("a", "l", "nx", "ny")}; ids = np.zeros((S, S)); T, Nd = twigs(r, twn, L, droop, spread); px = lambda x, y: (x * S, (1 - y) * S)
    tw = Image.new("L", (S * 2, S * 2)); d = ImageDraw.Draw(tw)
    for P, w in T: [d.line([tuple(2 * c for c in px(*P[i])), tuple(2 * c for c in px(*P[i + 1]))], fill=255, width=max(9, int(w * 2 * (1 - .5 * i / len(P))))) for i in range(len(P) - 1)]
    tw = np.array(tw.resize((S, S), Image.LANCZOS)) / 255.; q = lam if lam is not None else stamp(stampk or kind, 6, .03 if kind in ("ovate", "birch") else 0)
    pick = [Nd[i] for i in r.permutation(len(Nd))[:n]] if len(Nd) > n else [Nd[i] for i in r.integers(0, len(Nd), n)]
    for x, y, a, t, o in sorted(pick, key=lambda _: r.random()):
        s = leaf * r.uniform(.72, 1.15); ang = a + r.choice([-1, 1]) * r.uniform(15, 75) + (droop and r.uniform(-20, 20)); e = s * 1.25; cx, cy = x + np.sin(np.radians(ang)) * e, y + np.cos(np.radians(ang)) * e
        if not (.02 < cx < .98 and .02 < cy < .985 and .02 < x < .98): continue
        blit(C, ids, q, px(x, y), ang, s * S * 1.5, (r.normal(0, facing), r.normal(0, facing)), r.random() * .98 + .01, width=width, bend=r.normal(0, .12))
    return C, ids, tw
def needles(kind, seed):
    r = np.random.default_rng(seed); K = 2; A, Lm, I, X, Y = (Image.new("F", (S * K, S * K)) for _ in range(5)); dr = [ImageDraw.Draw(i) for i in (A, Lm, I, X, Y)]; tw = Image.new("L", (S * K, S * K)); td = ImageDraw.Draw(tw)
    P = lambda x, y: (x * S * K, (1 - y) * S * K)
    def ndl(x, y, a, l, w, lid):
        t = np.radians(a); q = (P(x, y), P(x + np.sin(t) * l, y + np.cos(t) * l)); nn = r.normal(0, .5)
        for d, v in zip(dr, (1., r.uniform(.7, 1.12), lid, np.cos(t) * nn, np.sin(t) * nn)): d.line(q, fill=float(v), width=w)
    if kind == "spruce": T, Nd = twigs(r, 17, .95, 0, 52, 2)
    elif kind == "pine": T, Nd = twigs(r, 6, .72, 0, 42, 1)
    else: T, Nd = twigs(r, 13, .9, 0, 38, 2)
    for Q, w in T: td.line([P(*p) for p in Q], fill=255, width=int(w * 1.3) if kind != "cedar" else 5)
    for Q, w in T:
        Q = np.array(Q); seg = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; ln = seg[-1]; lid = r.random() * .9 + .05
        if kind == "pine":
            for f in np.linspace(.35, 1, 3 if ln < .5 else 5):
                x, y = np.interp(f * ln, seg, Q[:, 0]), np.interp(f * ln, seg, Q[:, 1]); a0 = np.degrees(np.arctan2(*(Q[-1] - Q[0]))); lid = r.random() * .9 + .05; [ndl(x, y, a0 + r.normal(0, 48), r.uniform(.11, .19), 5, lid) for _ in range(95)]
        else:
            stp = .0042 if kind == "spruce" else .006
            for t in np.arange(0, ln, stp):
                x, y = np.interp(t, seg, Q[:, 0]), np.interp(t, seg, Q[:, 1]); j = min(len(Q) - 2, np.searchsorted(seg, t, "right") - 1); a0 = np.degrees(np.arctan2(*(Q[j + 1] - Q[j])))
                if kind == "spruce": [ndl(x, y, a0 + s * r.uniform(28, 70), r.uniform(.026, .042), 7, lid) for s in (-1, 1)]
                else: [ndl(x, y, a0 + s * r.uniform(15, 45), r.uniform(.018, .034), 9, lid) for s in (-1, 1)]
    f = lambda i: np.array(i.resize((S, S), Image.BOX)); a = f(A); g = np.maximum(a, 1e-3); C = dict(a=a, l=f(Lm) / g, nx=np.clip(f(X) / g, -1, 1), ny=np.clip(f(Y) / g, -1, 1)); dp = nd.gaussian_filter(a, 14); C["l"] *= 1.12 - .35 * dp; return C, f(I) / g, np.array(tw.resize((S, S), Image.LANCZOS)) / 255.
def blossom(seed):
    r = np.random.default_rng(seed); P = stamp("petal", 3); f = dict(a=np.zeros((ST, ST)), l=np.zeros((ST, ST)), nx=np.zeros((ST, ST)), ny=np.zeros((ST, ST)))
    for i in range(5): blit(f, None, P, (ST / 2, ST * .52), i * 72 + 8, ST * .62, (r.normal(0, .3), .25), i / 5, sh=.18, width=1.05)
    yy, xx = np.mgrid[:ST, :ST]; k = np.exp(-(((xx - ST / 2) ** 2 + (yy - ST * .52) ** 2) / (ST * .045) ** 2)); f["l"] *= 1 - .45 * k
    f = {k_: np.roll(v, int(ST * .31), 0) for k_, v in f.items()}; return cell("petal", seed, leaf=.052, n=330, twn=8, L=.86, spread=50, lam=f, facing=.45)
def main():
    lo, pin = compound("birch", 11, .20, .8), compound("ovate", 6, .44, .62)
    cells = [cell("maple", 1, .125, 120, 7), cell("silver", 2, .12, 120, 7), cell("ovate", 3, .20, 85, 7, lam=lo, spread=60), cell("oak", 4, .145, 105, 7), cell("ovate", 5, .10, 170, 8), cell("ovate", 6, .33, 34, 5, lam=pin, L=.66), cell("ginkgo", 7, .085, 190, 8, L=.86), cell("heart", 8, .20, 62, 6, L=.72),
        cell("willow", 9, .115, 290, 5, .94, 0, 16, width=1.25, facing=.4), cell("poplar", 10, .095, 165, 8), cell("birch", 11, .072, 230, 9), needles("spruce", 12), needles("pine", 13), needles("cedar", 14), blossom(15), cell("ovate", 16, .068, 300, 9, L=.84)]
    A, B = np.zeros((4 * S, 4 * S, 3), np.float32), np.zeros((4 * S, 4 * S, 3), np.float32)
    for i, (C, ids, tw) in enumerate(cells):
        m = C["a"] > .3; ix = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); ex = lambda a: a[tuple(ix)]        # bleed colour under transparent texels
        s = np.s_[(i // 4) * S:(i // 4) * S + S, (i % 4) * S:(i % 4) * S + S]; A[s] = np.dstack([np.clip(ex(C["l"]) * .72, 0, 1), ex(ids), C["a"]]); B[s] = np.dstack([ex(C["nx"]) * .5 + .5, ex(C["ny"]) * .5 + .5, np.clip(tw, 0, 1)]); print(i, "coverage", round(float(C["a"].mean()), 3), flush=True)
    sv = lambda a, n, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((2048, 2048), Image.BOX).save(OUT / n, quality=q, method=6)
    sv(A, "leaf_a.webp", 90); sv(B, "leaf_b.webp", 88); bark()
def bark():
    c = RAW / "veg_bark"; c.mkdir(exist_ok=True)
    def get(slug, k):
        p = c / f"{slug}_{k}.jpg"
        if not p.exists(): p.write_bytes(urllib.request.urlopen(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{slug}/{slug}_{k}_1k.jpg", timeout=60).read())
        return Image.open(p).convert("RGB").resize((512, 512), Image.LANCZOS)
    L = []
    for slug in ("bark_willow", "tree_bark_03", "pine_bark"):
        d = np.asarray(get(slug, "diff"), np.float32) / 255; g = (d @ [.3, .59, .11]); g = g - nd.gaussian_filter(g, 90, mode="wrap") + .5; g = np.clip((g - .5) / (g.std() * 5) + .5, 0, 1); n = np.asarray(get(slug, "nor_gl"), np.float32) / 255; L.append(np.dstack([g, n[..., 0], n[..., 1]]))
    r = np.random.default_rng(3); b = .86 + .05 * nd.gaussian_filter(r.normal(size=(512, 512)), (1.2, 14), mode="wrap") * 12
    im = Image.new("L", (1024, 1024)); d = ImageDraw.Draw(im)
    for _ in range(170): x, y, w = r.uniform(0, 1024), r.uniform(0, 1024), r.gamma(2, 26); h = r.uniform(3, 7) + w * .03; [d.ellipse([x + o - w, y - h, x + o + w, y + h], fill=int(r.uniform(150, 255))) for o in (-1024, 0, 1024)]
    for _ in range(7): x, y, w = r.uniform(100, 900), r.uniform(100, 900), r.uniform(40, 90); d.polygon([(x - w, y + w * .5), (x, y - w * .5), (x + w, y + w * .5), (x, y + w * .15)], fill=255)
    m = nd.gaussian_filter(np.array(im.resize((512, 512), Image.LANCZOS)) / 255., .7); g = np.clip(b * (1 - .82 * m), 0, 1); gy, gx = np.gradient(nd.gaussian_filter(g, 1.5)); L.append(np.dstack([g, .5 - gx * 2.5, .5 + gy * 2.5]))
    Image.fromarray((np.clip(np.vstack(L), 0, 1) * 255).astype(np.uint8)).save(OUT / "bark.webp", quality=88, method=6)
if __name__ == "__main__": main()
