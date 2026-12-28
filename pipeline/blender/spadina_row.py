"""401-409 Spadina Avenue, modelled in Blender: python spadina_row.py <work dir> [preview]
   Widths and heights: City footprints and lidar (as in the buildings data). Looks: worked out by eye from pictures the project's owner supplied; no picture is used as a texture."""
import json, math, random, sys, struct, gzip
from pathlib import Path
import bpy, numpy as np
sys.path.insert(0, str(Path(__file__).parent)); from kit import Kit, finish, lin
W = Path(sys.argv[1]); PREVIEW = "preview" in sys.argv; ONLY = [a[5:] for a in sys.argv if a.startswith("only=")]; UV = json.load(open(W / "atlas.json")); R = random.Random(405)
bpy.ops.wm.read_factory_settings(use_empty=True)
B = [("409", 0, 5.08, 10.8), ("407", 5.08, 5.37, 10.8), ("405", 10.45, 5.15, 11.0), ("403", 15.6, 5.32, 10.85), ("401", 20.92, 5.13, 10.8)]       # name, x, width, height; left to right = north to south
KITS = {}
STONE, DSTONE = 0x9a938a, 0x6f6a64

def cornice(k, w, H, col, trim, mat="brick", steps=3, dent=True):
    for i in range(steps): k.box(mat, 0, w, H - .62 + i * .16, H - .46 + i * .16, -.02, .05 + i * .055, col, .01)
    if dent:
        n = int(w / .34)
        for i in range(n): x = (i + .5) * w / n; k.box(mat, x - .06, x + .06, H - .86, H - .6, -.02, .09, col, 0, skip=("top",))
    k.box("plain", -.01, w + .01, H - .14, H + .02, -.3, .27, trim, .02); k.box("plain", -.01, w + .01, H + .02, H + .08, -.3, .31, trim, .015)
def sill(k, a, b, y, col=STONE): k.box("plain", a - .1, b + .1, y - .15, y, -.05, .09, col, .018)
def lintel(k, a, b, y, col=STONE, h=.24): k.box("plain", a - .14, b + .14, y, y + h, -.05, .035, col, .018)
def rough_pier(k, x0, x1, y1, cols, z=.12):                                                        # rock-faced blocks
    y = -.7; i = 0
    while y < y1 - .05:
        h = min(.27, y1 - y); half = i % 2; xs = [x0, (x0 + x1) / 2, x1] if half else [x0, x1]
        for a, b in zip(xs, xs[1:]): k.box("plain", a + .006, b - .006, y + .006, y + h - .006, -.02, z + R.random() * .035, lin(R.choice(cols), .85 + R.random() * .3), .03)
        y += h; i += 1
def ac(k, x, y, z, w=.62, h=.4, d=.34): k.box("plain", x, x + w, y, y + h, z - .1, z + d, 0xb9bab6, .02); k.pic("sign", "ac", x + .03, x + w - .03, y + .03, y + h - .03, z + d + .003); k.box("plain", x + .05, x + .09, y - .16, y, z, z + d - .04, 0x4c4c4a, .005); k.box("plain", x + w - .09, x + w - .05, y - .16, y, z, z + d - .04, 0x4c4c4a, .005)
def door(k, x, w, h, z, col, glass=True, name=None, pull=True, y=.1):
    """leaf with rails and stiles around a pane"""
    f = .11; k.box("plain", x, x + f, y, y + h, z, z + .06, col); k.box("plain", x + w - f, x + w, y, y + h, z, z + .06, col); k.box("plain", x + f, x + w - f, y + h - f, y + h, z, z + .06, col); k.box("plain", x + f, x + w - f, y, y + (.24 if glass else 1.), z, z + .06, col)
    if glass: k.quad("glass", (x + f, y + .24, z + .03), (x + w - f, y + .24, z + .03), (x + w - f, y + h - f, z + .03), (x + f, y + h - f, z + .03))
    else: k.box("plain", x + f, x + w - f, y + 1., y + 1.1, z, z + .06, col); k.box("plain", x + f, x + w - f, y + 1.1, y + h - f, z, z + .03, lin(col, .8), .004)
    if glass: k.box("plain", x + f, x + w - f, y + 1., y + 1.07, z, z + .055, col)
    if pull: k.tube("plain", (x + w - .17, y + .85, z + .11), (x + w - .17, y + 1.25, z + .11), .014, 0xb8bcc0); [k.tube("plain", (x + w - .17, q, z + .05), (x + w - .17, q, z + .11), .01, 0xb8bcc0, 6) for q in (y + .88, y + 1.22)]
def shopwin(k, x0, x1, y0, y1, z, col, n=2, rail=None, f=.055):
    k.box("plain", x0, x1, y0, y0 + f, z - .03, z + .05, col, .008); k.box("plain", x0, x1, y1 - f, y1, z - .03, z + .05, col, .008)
    for i in range(n + 1): x = x0 + (x1 - x0 - f) * i / n; k.box("plain", x, x + f, y0 + f, y1 - f, z - .03, z + .05, col, .008)
    if rail: k.box("plain", x0 + f, x1 - f, rail, rail + f, z - .03, z + .045, col, .008)
    k.quad("glass", (x0 + f, y0 + f, z), (x1 - f, y0 + f, z), (x1 - f, y1 - f, z), (x0 + f, y1 - f, z))
def interior(k, x0, x1, y1, z0, dep, walls, floor, ceil, lamps, fn):
    """shallow lit room; its light is baked by Cycles into the vertex colours"""
    def grid(a, u, v, n, m, c):
        for i in range(n):
            for j in range(m): P = lambda s, t: tuple(a[q] + u[q] * s / n + v[q] * t / m for q in range(3)); k.quad("room", P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), c)
    w, h, y0 = x1 - x0, y1 - .1, .1; grid((x0, y0, z0 - dep), (w, 0, 0), (0, h, 0), 6, 4, walls); grid((x0, y0, z0), (0, 0, -dep), (0, h, 0), 4, 4, walls); grid((x1, y0, z0 - dep), (0, 0, dep), (0, h, 0), 4, 4, walls); grid((x0, y0, z0), (w, 0, 0), (0, 0, -dep), 6, 5, floor); grid((x0, y1, z0 - dep), (w, 0, 0), (0, 0, dep), 4, 3, ceil)
    for x, y, z, c, e in lamps: LAMPS.append((k.x + x, y, z, c, e)); k.box("room", x - .28, x + .28, y1 - .05, y1 - .02, z - .06, z + .06, 0xffffff, 0, skip=("top",)) if y > y1 - .2 else (k.ball("room", x, y, z, .09, c, 8), k.tube("room", (x, y, z), (x, y1, z), .008, 0x222222, 4))
    for x, s in ((x0, 1), (x1, -1)): k.quad("plain", *([(x, -.1, z0), (x, -.1, .0), (x, y1 + .1, .0), (x, y1 + .1, z0)][::s]), lin(walls, .5))      # lining between glass and room
    k.quad("plain", (x0, y1, 0.), (x0, y1, z0), (x1, y1, z0), (x1, y1, 0.), 0x4a4a48)
    fn(k)
LAMPS = []
def ceiling_of_recess(k, x0, x1, y, z0, z1, col): k.quad("plain", (x0, y, z1), (x0, y, z0), (x1, y, z0), (x1, y, z1), col)

# ------------------------------------------------------------------------------------------------ 409: red painted brick, black shop front
def b409(k, w, H):
    red, blk = 0x7e2c26, 0x17181a; k.wear = .22; HO = [(.55, 1.85, 4.72, 6.75), (2.95, 4.35, 4.72, 6.75), (.55, 1.85, 8.3, 10.0), (2.95, 4.35, 8.3, 10.0)]
    k.wall("brick", 0, w, 4.4, H - .1, 0, HO, red, .2, lin(red, .8), "brick")
    for a, b in ((0, .34), (w - .36, w), (2.2, 2.56)): k.box("brick", a, b, 4.5, H - .62, -.02, .11, red, .014)
    k.box("brick", 0, w, 7.45, 7.62, -.02, .13, red); k.box("brick", 0, w, 7.62, 7.72, -.02, .17, red)
    k.wear = 0
    for i, (a, b, c, d) in enumerate(HO): k.window(a, b, c, d, -.2, 0xe4e2da, [["curtain3"], ["curtain2"], ["blinds"], ["curtain"]][i], .5, (.5,)); sill(k, a, b, c); lintel(k, a, b, d)
    ac(k, .62, 4.82, -.1); k.wear = .22; cornice(k, w, H, red, 0x3a3634); k.wear = 0
    k.box("plain", 0, w, 3.2, 4.42, -.05, .16, blk, .02); k.box("plain", -.0, w, 4.42, 4.52, -.05, .24, 0x5b5852, .02); k.pic("sign", "playde", .5, 4.6, 3.32, 4.3, .163)
    k.box("plain", 0, w, 3.08, 3.2, -.05, .1, 0x24262a)
    k.box("plain", 0, .22, -.7, 3.08, -.05, .14, blk); k.box("plain", w - .3, w, -.7, 3.08, -.05, .14, blk); k.box("plain", 1.75, 1.97, -.7, 3.08, -.6, .1, blk)
    door(k, .3, .95, 2.35, -1.05, 0x202225, False); k.box("plain", 1.25, 1.75, .0, 3.08, -1.1, -1.0, 0x1b1c1e); k.box("plain", .22, 1.75, 2.45, 3.08, -1.1, -1.0, 0x1b1c1e); k.quad("plain", (.22, 0, -1.05), (.22, 0, .14), (.22, 3.08, .14), (.22, 3.08, -1.05), 0x1d1e20); ceiling_of_recess(k, .22, 1.75, 3.08, -1.05, .1, 0x2a2b2d)
    k.box("plain", .22, 1.75, -.7, .1, -1.05, .04, 0x7d7a74, .02)
    k.box("plain", 1.97, w - .3, -.7, .78, -.05, .05, 0x2c4640, .02); [k.box("plain", 1.97 + .08 + i * .95, 1.97 + .9 + i * .95, .1, .66, .0, .075, 0x2c4640, .02) for i in range(3) if 1.97 + .9 + i * .95 < w - .3]
    k.box("plain", 1.97, w - .3, .78, .86, -.05, .11, 0x26393a)
    shopwin(k, 1.97, w - .3, .86, 3.08, 0, 0x1a1c1e, 2)
    x0, x1 = 2.05, w - .36                                                                         # folding lattice grille behind the glass
    n = 13
    for i in range(-6, n + 1):
        for s in (1, -1):
            a, b = x0 + i * .2, x0 + (i + 6) * .2; ya, yb = (.95, 2.95) if s > 0 else (2.95, .95); q = lambda t: ya + (yb - ya) * (t - a) / (b - a); c, d = max(a, x0), min(b, x1)
            if d - c > .1: k.tube("plain", (c, q(c), -.12 - .01 * s), (d, q(d), -.12 - .01 * s), .009, 0x3b3f42, 4)
    k.quad("sign", (2.05, .9, -.3), (w - .36, .9, -.3), (w - .36, 2.95, -.3), (2.05, 2.95, -.3), 0xc9ccce, (UV["shade"][0], UV["shade"][1], UV["shade"][2], UV["shade"][1] + .08)); k.pic("sign", "menu", 2.12, 2.82, 1.5, 2.45, -.02)
    k.tube("plain", (1.0, 5.4, .0), (1.0, 5.4, 1.0), .02, 0x1c1c1c); k.box("plain", .97, 1.03, 4.72, 5.36, .25, .9, 0x1c1c1e, .01)
    for sx, n in ((1, 1), (-1, -1)): x = 1.0 + sx * .036; a, b, c, d = UV["round"]; P = [(x, 4.75, .87 if sx > 0 else .28), (x, 4.75, .28 if sx > 0 else .87), (x, 5.33, .28 if sx > 0 else .87), (x, 5.33, .87 if sx > 0 else .28)]; k.quad("sign", *P, 0xffffff, (a, b, c, d))

# ------------------------------------------------------------------------------------------------ 407: worn white-painted brick, stone piers
def b407(k, w, H):
    pale, blk = 0x958a80, 0x121214; HO = [(.95, 2.3, 4.72, 6.8), (3.25, 4.6, 4.72, 6.8), (.95, 2.3, 8.35, 10.05), (3.25, 4.6, 8.35, 10.05)]; k.wear = .85
    k.wall("brick", 0, w, 4.4, H - .1, 0, HO, pale, .22, lin(0x8d6a5a), "brick"); k.wear = 1.
    for a, b in ((0, .42), (w - .5, w)): k.box("brick", a, b, 4.4, H - .62, -.02, .13, 0x94867b, .014)
    k.wear = .55; [k.course("brick", a - .1, b + .1, d + .0, .23, -.02, .035, 0xa8978a, 9, .1, R) for a, b, c, d in HO]; k.box("plain", .42, w - .5, 7.5, 7.66, -.02, .1, 0x8f8478, .02); cornice(k, w, H, 0x85786e, 0x4a4540); k.wear = 0
    for i, (a, b, c, d) in enumerate(HO): k.window(a, b, c, d, -.22, 0xeceae4, [["room", "curtain2"], ["curtain2", "room"], ["curtain", "curtain"], ["curtain3", "curtain"]][i], .5, (.5,), .075); sill(k, a, b, c, 0xa7a196)
    P = [0x9a9186, 0x877f76, 0xa59b8d, 0x7c766f]; rough_pier(k, 0, .48, 4.4, P); rough_pier(k, w - .52, w, 4.4, P)
    k.box("plain", .48, w - .52, 3.12, 4.36, -.05, .13, blk, .02); k.pic("sign", "incred", .52, w - .56, 3.2, 4.28, .133); k.box("plain", .4, w - .44, 4.36, 4.46, -.05, .2, 0x7f786e, .025)
    a, b, z = .48, w - .52, -.12; al = 0x26282a
    shopwin(k, a, a + 1.42, .12, 3.0, z, al, 1); shopwin(k, a + 1.42, a + 2.3, .12, 3.0, z, al, 1); shopwin(k, a + 2.3, a + 2.72, .12, 3.0, z - .3, al, 1); door(k, a + 2.75, .98, 2.86, z - .3, al, True, None, True, .12); k.box("plain", a + 2.24, a + 2.32, .12, 3., z - .35, z + .06, al)
    k.pic("sign", "stick1", a + 2.98, a + 3.4, .75, 1.75, z - .262); k.pic("sign", "stick2", a + 2.38, a + 2.66, 1.7, 2.3, z - .295); k.pic("sign", "open", a + 1.75, a + 2.05, 1.62, 2.05, z + .004)
    k.box("plain", a + 3.76, b, 2.1, 2.98, z - .1, z + .02, 0x20332c); door(k, a + 3.76, b - a - 3.76, 2.0, z - .12, 0x24382f, False, y=.1); k.pic("sign", "n407", a + 3.82, b - .12, 2.32, 2.5, z + .024); k.box("plain", a, b, 3.0, 3.12, -.4, .06, al)
    k.box("plain", a, b, -.7, .12, -1.4, .02, 0x8f8b83, .02)
    k.pipe("plain", [(w - .16, 10.1, .2), (w - .16, 5.0, .2), (w - .08, 4.75, .24), (w - .08, .1, .24)], .05, 0x7a4c33); [k.box("plain", w - .24, w - .06, y, y + .05, .12, .26, 0x5e4334, .008) for y in (9.4, 7.2, 5.3)]
    def room(k):
        for i in range(3): x = .85 + i * .95; k.box("room", x, x + .62, .78, .82, -1.7, -1.1, 0x9b6b3f, .008, True); k.box("room", x + .28, x + .34, .1, .78, -1.43, -1.37, 0x1d1d1f, 0, True); [(k.box("room", x + .12, x + .5, .52, .57, z0, z0 + .36, 0xb23a2a, .01, True), k.box("room", x + .12, x + .5, .57, 1.0, z0 + (.32 if z0 > -1.2 else 0), z0 + (.36 if z0 > -1.2 else .04), 0xb23a2a, .01, True)) for z0 in (-1.02, -2.14)]
        k.box("room", .6, 3.6, .1, 1.1, -3.2, -2.8, 0x6b4a30, .01, True); k.box("room", .6, 3.6, 1.1, 1.16, -3.25, -2.72, 0xd8d2c4, .01, True); [k.box("room", .8 + i * .9, 1.55 + i * .9, 1.85, 2.5, -3.42, -3.38, c, 0) for i, c in enumerate((0xf0d8a0, 0xc23a28, 0xf0d8a0))]
    interior(k, .5, w - .54, 3.0, -.5, 2.95, 0xcdbb9d, 0x6d6459, 0xd9d5cc, [(1.5, 2.93, -1.4, 0xfff0d8, 26), (3.4, 2.93, -1.4, 0xfff0d8, 26), (2.4, 2.93, -2.6, 0xfff0d8, 22)], room)

# ------------------------------------------------------------------------------------------------ 405: red brick with the big arch and the timber bay window
def b405(k, w, H):
    red, brown = 0x7c2f29, 0x4e3224; TW = [(.72, 1.62), (2.13, 3.02), (3.53, 4.43)]; HO = [(a, b, 8.42, 10.12) for a, b in TW]
    k.wear = .12; k.wall("bred", .36, w - .36, 7.95, H - .1, 0, HO, 0x8d4a3a, .2, 0x5a271d, "bred"); k.wear = .3
    for a, b in ((0, .36), (w - .36, w)): k.box("brick", a, b, 4.42, H - .62, -.2, .2, red, .016); k.box("brick", a - .0, b, 7.95, 8.1, -.05, .25, red); [k.box("brick", a, b, 4.42 + i * .1, 4.5 + i * .1, -.05, .3 - i * .03, red) for i in range(3)]
    k.wear = 0
    for a, b in ((1.62, 2.13), (3.02, 3.53)): k.box("bred", a + .06, b - .06, 8.42, 10.35, -.02, .09, 0x84402f, .014); k.box("bred", a + .02, b - .02, 10.2, 10.35, -.02, .13, 0x84402f)
    for i, (a, b, c, d) in enumerate(HO): k.window(a, b, c, d, -.2, 0x3b2a22, [["curtain"], ["curtain"], ["curtain3"]][i], .32, (), .06, 1 if i != 0 else 0); k.course("bred", a - .02, b + .02, d, .24, -.02, .05, 0x7d3d2f, 7, .14, R)
    k.box("plain", .3, w - .3, 8.18, 8.4, -.05, .2, 0x6e5148, .03); k.box("plain", .3, w - .3, 8.06, 8.18, -.05, .13, 0x5e443c, .02); [k.box("plain", x - .12, x + .12, 7.92, 8.06, -.05, .12, 0x5e443c, .02) for x in (.6, w - .6)]
    k.wear = .1; cornice(k, w, H, red, 0x4b2a22, "bred"); k.wear = 0
    # the arch: centre line, two rings of voussoirs, a moulded label, diamond brickwork around and a deep shadowed field behind the bay
    cx, r, spr = w / 2, 2.72, 0; hw = (w - .72) / 2; cy = 7.62 - r; a0 = math.asin(hw / (r + .0)) if hw < r else math.pi / 2
    N = 38; pt = lambda t, q: (cx + math.sin(t) * q, cy + math.cos(t) * q); A = a0 * .985
    for ring, (ra, rb, z) in enumerate(((r - .24, r - .02, .1), (r, r + .2, .13))):
        n = N - 2 + ring * 2
        for i in range(n):
            t0, t1 = -A + 2 * A * i / n + .0035, -A + 2 * A * (i + 1) / n - .0035; P = [pt(t0, ra), pt(t1, ra), pt(t1, rb), pt(t0, rb)]
            if max(p[0] for p in P) < .3 or min(p[0] for p in P) > w - .3: continue
            k.prism("bred", P, -.17, z + R.random() * .01, lin(0x7d3a2c, .8 + R.random() * .42), 0)
    for i in range(36): t0, t1 = -A + 2 * A * i / 36, -A + 2 * A * (i + 1) / 36; P = [pt(t0, r + .2), pt(t1, r + .2), pt(t1, r + .29), pt(t0, r + .29)]; (max(p[0] for p in P) > .3 and min(p[0] for p in P) < w - .3) and k.prism("plain", P, -.05, .17, 0x4a2c24, 0)
    n = 40; top = 7.95                                                                              # wall above the arch and the recessed field below it
    for i in range(n):
        x0, x1 = .36 + (w - .72) * i / n, .36 + (w - .72) * (i + 1) / n; ya, yb = [cy + math.sqrt(max(0, (r + .1) ** 2 - (x - cx) ** 2)) for x in (x0, x1)]; k.quad("bred", (x0, ya, 0), (x1, yb, 0), (x1, top, 0), (x0, top, 0), 0x82443a)
        ya, yb = [cy + math.sqrt(max(0, (r - .2) ** 2 - (x - cx) ** 2)) if abs(x - cx) < r - .2 else cy for x in (x0, x1)]; k.quad("bred", (x0, 4.4, -.16), (x1, 4.4, -.16), (x1, yb + .1, -.16), (x0, ya + .1, -.16), 0x6e3529)
    s = .155; row = 0; y = 6.55                                                                      # raised diamonds: spandrels and the field over the bay roof
    while y < 7.92:
        x = .45 + (s / 2 if row % 2 else 0)
        while x < w - .42:
            d = math.hypot(x - cx, y - cy); front = d > r + .33 and y < 7.9; back = d < r - .3 and y > 7.0
            if front or back:
                z = 0 if front else -.16; h = s * .43; c = lin(0x6c3427, .8 + R.random() * .4); q = [(x - h, y), (x, y - h), (x + h, y), (x, y + h)]
                for i in range(4): a, b = q[i], q[(i + 1) % 4]; k.quad("plain", (*a, z), (*b, z), (x, y, z + .045), (x, y, z + .045), c)
            x += s
        y += s / 2; row += 1
    # bay window
    f0, f1, b0, b1, D = 1.48, 3.68, .98, 4.18, .78; y0, y1 = 4.5, 6.62; pl = lambda e, h=0: [(b0 - e, -.16), (b1 + e, -.16), (f1 + e * .5, D + e), (f0 - e * .5, D + e)]
    PL = lambda e: [(b0 - e, -.14), (f0 - e * .45, D + e), (f1 + e * .45, D + e), (b1 + e, -.14)][::-1]
    k.plan("plain", PL(.06), y0 - .1, y0 + .04, brown, .015, (3,)); k.plan("plain", PL(0), y0 + .04, y0 + .42, brown, .012, (3,)); k.plan("plain", PL(.05), y0 + .42, y0 + .5, brown, .015, (3,)); k.plan("plain", PL(0), y1 - .2, y1, brown, .01, (3,)); k.plan("plain", PL(.08), y1, y1 + .1, lin(brown, .9), .015, (3,)); k.plan("plain", PL(.16), y1 + .1, y1 + .2, lin(brown, .8), .02, (3,))
    def face(p, q, cur, split):                                                                    # one glazed side of the bay, in its own plane
        ux, uz = q[0] - p[0], q[1] - p[1]; L = math.hypot(ux, uz); ux /= L; uz /= L; nx, nz = -uz, ux
        T = lambda u, y, o: (p[0] + ux * u + nx * -o * -1 * (1 if nz > 0 else -1), y, p[1] + uz * u + nz * o * (1 if nz > 0 else -1))
        def bar(u0, u1, ya, yb, o0, o1, c): P = [T(u0, ya, o0), T(u1, ya, o0), T(u1, yb, o0), T(u0, yb, o0), T(u0, ya, o1), T(u1, ya, o1), T(u1, yb, o1), T(u0, yb, o1)]; k.solid("plain", P, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2), (1, 2, 6, 5), (0, 4, 7, 3)], c, .008, [0])
        ya, yb = y0 + .5, y1 - .2; bar(0, .1, ya, yb, -.1, 0, brown); bar(L - .1, L, ya, yb, -.1, 0, brown); fr = 0x2e231d
        bar(.1, .16, ya, yb, -.09, -.03, fr); bar(L - .16, L - .1, ya, yb, -.09, -.03, fr); bar(.16, L - .16, ya, ya + .06, -.09, -.03, fr); bar(.16, L - .16, yb - .06, yb, -.09, -.03, fr); m = ya + (yb - ya) * split; bar(.16, L - .16, m - .03, m + .03, -.09, -.03, fr)
        a, b, c, d = UV[cur]; k.quad("pane", T(.16, ya + .06, -.075), T(L - .16, ya + .06, -.075), T(L - .16, yb - .06, -.075), T(.16, yb - .06, -.075), 0xffffff, (a, b, c, d))
    face((b0, -.14), (f0, D), "curtain", .4); face((f0, D), (f1, D), "room", .34); face((f1, D), (b1, -.14), "blinds", .4); k.box("plain", (f0 + f1) / 2 - .02, (f0 + f1) / 2 + .02, y0 + .56, y0 + 1.03, D - .09, D - .02, 0x2e231d, .006)
    top, yt = [(b0 - .2, -.16), (f0 - .1, D + .2), (f1 + .1, D + .2), (b1 + .2, -.16)], y1 + .2; ap = [(1.35, -.16), (1.85, .12), (3.31, .12), (3.81, -.16)]; rows = 7; hr = .56                   # slate roof, laid in rows
    for (i, j) in ((0, 1), (1, 2), (2, 3)):
        for q in range(rows):
            t0, t1 = q / rows, (q + 1) / rows; L = lambda a, b, t: a + (b - a) * t; e0 = [L(top[i][0], ap[i][0], t0), yt + hr * t0, L(top[i][1], ap[i][1], t0)]; e1 = [L(top[j][0], ap[j][0], t0), yt + hr * t0, L(top[j][1], ap[j][1], t0)]; g0 = [L(top[i][0], ap[i][0], t1), yt + hr * t1, L(top[i][1], ap[i][1], t1)]; g1 = [L(top[j][0], ap[j][0], t1), yt + hr * t1, L(top[j][1], ap[j][1], t1)]
            m = max(2, round(math.dist(e0, e1) / .2)); mix = lambda a, b, t, dy=0.: tuple(a[z] + (b[z] - a[z]) * t + (dy if z == 1 else 0) for z in range(3))
            for s_ in range(m): a, b = s_ / m, (s_ + 1) / m; c = lin(0x4a4a50, .7 + R.random() * .6); P0, P1, P2, P3 = mix(e0, e1, a + .008 / 1, .028), mix(e0, e1, b - .008, .028), mix(g0, g1, b - .008, .006), mix(g0, g1, a + .008, .006); k.quad("plain", P0, P1, P2, P3, c); k.quad("plain", mix(e0, e1, a + .008), mix(e0, e1, b - .008), P1, P0, lin(0x333338, .8))
    k.quad("plain", (ap[0][0], yt + hr, ap[0][1]), (ap[1][0], yt + hr, ap[1][1]), (ap[2][0], yt + hr, ap[2][1]), (ap[3][0], yt + hr, ap[3][1]), 0x3a3a40)
    k.tube("plain", (-.3, 5.95, .12), (1.3, 4.6, .35), .012, 0x202020, 5); k.tube("plain", (-.12, 5.95, .1), (-.12, 5.95, .3), .02, 0x5a4a40, 6)
    # shop front
    blk, z = 0x101113, -.1; k.box("plain", 0, w, 3.36, 4.42, -.1, .3, 0x0f0f10, .015); k.pic("sign", "tasty", .02, w - .02, 3.385, 4.395, .303); k.box("plain", -.02, w + .02, 4.4, 4.47, -.1, .34, 0xb9bbb8, .012); k.box("plain", -.02, w + .02, 3.31, 3.37, -.1, .34, 0xb9bbb8, .012)
    k.box("plain", 0, w, 2.72, 3.31, -.3, .02, blk, .015); k.box("plain", 0, .22, -.7, 2.72, -.2, .14, blk, .02); k.box("plain", w - .2, w, -.7, 2.72, -.2, .14, blk, .02)
    ac(k, .62, 2.8, .0, .5, .52, .28); ac(k, 1.78, 2.74, -.05, .72, .42, .3); [k.pipe("plain", [(.12 + i * .05, 3.3, .16), (.12 + i * .05, 2.6 - i * .12, .17), (.45, 2.35 - i * .12, .12)], .012, 0x26272a, 5) for i in range(4)]
    k.box("plain", .22, .5, .1, 2.72, -.9, -.4, blk); door(k, .5, .92, 2.2, -.42, 0x17181b, False, y=.1); k.box("plain", .22, 1.52, 2.3, 2.72, -.42, -.3, blk); k.box("plain", 1.42, 1.62, .1, 2.72, -.9, -.3, blk)
    door(k, 1.62, .98, 2.2, -.62, 0x1b1c1f, True, y=.1); k.box("plain", 1.62, 2.6, 2.3, 2.72, -.62, -.4, blk); k.pic("sign", "stick2", 1.8, 2.2, 1.25, 2.0, -.584); k.pic("sign", "open", 2.24, 2.42, 1.62, 1.86, -.584)
    k.box("plain", 2.6, 2.68, .1, 2.72, -.9, .04, blk); shopwin(k, 2.68, 4.95, .52, 2.72, .02, blk, 3, 1.42); k.box("plain", 2.6, 4.97, -.7, .52, -.12, .04, blk, .015); k.box("plain", 2.7, 4.9, .14, .42, .0, .065, 0x1b1c1f, .015); k.box("plain", 2.6, 4.97, .5, .56, -.1, .1, 0x1c1d20)
    k.pic("sign", "open", 2.78, 3.36, .6, 1.38, .026); k.pic("sign", "food", 2.72, 2.99, 1.55, 2.0, -.55) ; k.pic("sign", "stick1", 4.45, 4.7, 1.5, 1.95, .026); k.box("plain", .2, w - .2, -.7, .1, -1.5, .02, 0x77736c, .02); ceiling_of_recess(k, .2, 2.68, 2.72, -.9, .02, 0x18191b); k.box("sign", 4.05, 4.15, 2.2, 2.62, .0, .02, 0x111111, 0)
    k.pic("sign", "n405", .82, 1.1, 2.4, 2.53, -.297)
    def room(k):
        k.box("room", 2.0, 4.6, .1, 1.05, -2.7, -2.25, 0x4d2a1c, .01, True); k.box("room", 1.95, 4.65, 1.05, 1.11, -2.75, -2.18, 0x8a6a48, .01, True)
        for i in range(3): x = 2.95 + i * .68; k.tube("room", (x, .1, -1.05), (x, .72, -1.05), .025, 0x8c8f92, 6); k.tube("room", (x, .72, -1.05), (x, .78, -1.05), .17, 0xa22c20, 10)
        k.box("room", 2.75, 4.85, .98, 1.02, -.6, -.22, 0x6d4a30, .008, True); [k.box("room", .9 + i * 1.0, 1.75 + i * 1.0, 1.75, 2.45, -3.02, -2.97, c, 0) for i, c in enumerate((0x1c1c1c, 0xe8b23c, 0x1c1c1c, 0xc23424))]
        for i in range(22): t = i / 21; k.ball("room", 2.8 + t * 2.0, 2.5 - .16 * abs(math.sin(t * 9.4)), -.14, .018, 0x3cff70, 4); GLOW.append((k.x + 2.8 + t * 2.0, 2.5))
    interior(k, .24, w - .22, 2.72, -.64, 2.4, 0x6e2b22, 0x38302b, 0x4a4543, [(2.95, 2.05, -1.0, 0xffa050, 7), (3.62, 2.05, -1.0, 0xffa050, 7), (4.3, 2.05, -1.0, 0xffa050, 7), (2.6, 2.66, -2.0, 0xffe0b8, 22)], room)
GLOW = []

# ------------------------------------------------------------------------------------------------ 403 and 401: brick painted dark blue-grey
def upper_blue(k, w, H, col, HO, curs, frame):
    k.wear = .05; k.wall("brick", 0, w, 4.4, H - .1, 0, HO, col, .24, lin(col, .7), "brick")
    for a, b in ((0, .3), (w - .3, w)): k.box("brick", a, b, 4.4, H - .62, -.02, .14, col, .016)
    a, b = .3, w - .3; [k.box("brick", a, b, 7.32 + i * .1, 7.42 + i * .1, -.02, .04 + i * .045, col, .01) for i in range(3)]; [k.box("brick", x, x + .11, 7.12, 7.32, -.02, .07, col, 0, skip=("top",)) for x in np.arange(a + .06, b - .1, .27)]
    k.box("brick", a, b, 7.95, 8.1, -.02, .1, col); cornice(k, w, H, col, lin(col, .6)); k.wear = 0
    for i, (x0, x1, y0, y1) in enumerate(HO): k.window(x0, x1, y0, y1, -.24, frame, [curs[i]], .26, (), .06, 1); sill(k, x0, x1, y0, lin(col, .85)); k.course("brick", x0 - .08, x1 + .08, y1, .24, -.02, .04, col, round((x1 - x0 + .16) / .085), .06, R)
def b403(k, w, H):
    col = 0x35393f; upper_blue(k, w, H, col, [(.62, 2.12, 4.75, 6.75), (3.05, 4.55, 4.75, 6.75), (.62, 2.12, 8.4, 10.05), (3.05, 4.55, 8.4, 10.05)], ["shade", "room", "shade", "curtain3"], 0x2a2320)
    blk, z = 0x15171a, -.02; k.box("plain", .1, w - .1, 3.2, 4.4, -.05, .2, 0x14161a, .02); k.pic("sign", "jhair", .4, w - .4, 3.3, 4.3, .203); k.box("plain", 0, w, 4.4, 4.5, -.05, .27, lin(col, .8), .02); [k.box("brick", a, b, -.7, 4.4, -.05, .16, col, .016) for a, b in ((0, .3), (w - .34, w))]
    x0, x1 = .34, 3.3; k.box("plain", x0, x1, -.7, .1, -.3, .06, 0x2b2f33, .015)                                                                                                                    # overhead glass door in a grid
    for i in range(4): shopwin(k, x0, x1, .1 + i * .72, .1 + (i + 1) * .72, z, blk, 3, None, .06)
    k.box("plain", .3, w - .34, 2.98, 3.2, -.1, .1, blk); k.box("plain", x1, x1 + .16, -.7, 3., -.9, .08, blk); door(k, x1 + .2, .98, 2.3, -.72, 0x1f2226, True); k.box("plain", x1 + .16, w - .34, 2.4, 3., -.75, -.6, blk); ceiling_of_recess(k, x1 + .1, w - .34, 2.98, -.75, .1, 0x202327); k.box("plain", x1 + .16, w - .34, -.7, .1, -1.6, .02, 0x84817a, .015); k.box("plain", 4.66, w - .34, .1, 2.4, -.75, -.6, blk)
    k.box("plain", w - .46, w - .34, .1, 2.98, -.02, .12, 0xc9bfae, .015); [k.box("plain", w - .455, w - .345, .3 + i * .55, .7 + i * .55, .11, .135, 0xe6decf, .01) for i in range(5)]; k.pic("sign", "open", .5, .86, 1.62, 2.12, z + .004); k.pic("sign", "stick1", 3.72, 4.05, 1.3, 1.85, -.685)
    def room(k):
        for i in range(3): x = .75 + i * .95; k.box("room", x - .3, x + .3, 1.05, 2.2, -2.93, -2.9, 0xc9dbe4, .01); k.box("room", x - .34, x + .34, .85, .9, -2.93, -2.55, 0xece8e0, .01, True); k.tube("room", (x, .1, -2.0), (x, .5, -2.0), .05, 0xb0b4b8, 8); k.box("room", x - .25, x + .25, .5, .62, -2.25, -1.75, 0x1d1f23, .03, True); k.box("room", x - .25, x + .25, .62, 1.2, -1.83, -1.73, 0x1d1f23, .03, True)
    interior(k, .32, w - .36, 2.98, -.3, 2.65, 0xc6ccce, 0x55585a, 0xdadcdc, [(1.2, 2.92, -1.4, 0xf2f6ff, 26), (3.0, 2.92, -1.4, 0xf2f6ff, 26)], room)
def b401(k, w, H):
    col = 0x4d545c; upper_blue(k, w, H, col, [(.42, 2.08, 4.68, 6.72), (3.0, 4.55, 4.68, 6.72), (.6, 2.1, 8.4, 10.05), (3.05, 4.5, 8.4, 10.05)], ["shade", "blinds", "curtain", "shade"], 0x2a2320)
    br = 0x3a302d; k.box("plain", 0, w, 2.96, 4.42, -.05, .08, lin(br, .7), .02); n = 9                                                                                                              # quarter-round awning
    prof = [(math.sin(i / n * math.pi / 2) * .95 + .08, 3.42 + math.cos(i / n * math.pi / 2) * .86) for i in range(n + 1)]
    for (z0, y0), (z1, y1) in zip(prof, prof[1:]): k.quad("plain", (.06, y1, z1), (w - .06, y1, z1), (w - .06, y0, z0), (.06, y0, z0), br)
    k.quad("plain", (.06, 2.86, 1.03), (w - .06, 2.86, 1.03), (w - .06, 3.42, 1.03), (.06, 3.42, 1.03), br); k.pic("sign", "golden", .55, w - .55, 2.84, 3.42, 1.034); k.quad("plain", (.06, 2.86, .08), (.06, 2.86, 1.03), (.06, 3.42, 1.03), (.06, 3.42, .08), br); k.quad("plain", (w - .06, 2.86, 1.03), (w - .06, 2.86, .08), (w - .06, 3.42, .08), (w - .06, 3.42, 1.03), br)
    for x, s in ((.06, 1), (w - .06, -1)):
        for (z0, y0), (z1, y1) in zip(prof, prof[1:]): P = [(x, 3.42, .08), (x, y1, z1), (x, y0, z0)]; P = P if s > 0 else P[::-1]; k.quad("plain", P[0], P[1], P[2], P[2], lin(br, .8))
    k.quad("plain", (.06, 2.87, .08), (.06, 3.4, 1.02), (w - .06, 3.4, 1.02), (w - .06, 2.87, .08), lin(br, .5)); 
    for x in (1.35, 2.55): k.pipe("plain", [(x, 4.75, .1), (x, 5.0, .3), (x + .25, 5.06, .62), (x + .5, 4.86, .78)], .018, 0x2b2d30, 6); k.tube("plain", (x + .5, 4.86, .78), (x + .55, 4.7, .82), .08, 0x2b2d30, 8)
    x0, x1 = 1.32, w - .22; k.box("plain", x1, w, -.7, 2.96, -.05, .16, col, .02); k.box("plain", 0, .24, -.7, 2.96, -.05, .16, col, .02); k.box("plain", x0 - .16, x0, -.7, 2.96, -.9, .14, 0x2c333b, .02)
    k.box("plain", x0, x1, 2.62, 2.96, -.1, .1, 0x8a8173, .02); y = .12
    while y < 2.6:                                                                                                                                                                                  # slats of the roller shutter
        c = lin(0xa89c88, .92 + R.random() * .12); k.solid("plain", [(x0, y, -.06), (x1, y, -.06), (x1, y + .088, -.06), (x0, y + .088, -.06), (x0, y + .012, -.0), (x1, y + .012, -.0), (x1, y + .07, .012), (x0, y + .07, .012)], [(4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2)], c, 0); y += .09
    k.box("plain", x0, x1, .02, .13, -.08, .04, 0x8a8071, .015); k.box("plain", x0, x0 + .07, .05, 2.62, -.1, .05, 0x7c7466, .01); k.box("plain", x1 - .07, x1, .05, 2.62, -.1, .05, 0x7c7466, .01); k.box("plain", 0, w, -.7, .05, -1.2, .02, 0x85827a, .015)
    door(k, .3, .82, 2.15, -.75, 0x20242a, False, y=.05); k.box("plain", .24, x0, 2.2, 2.96, -.78, -.65, 0x23282e); ceiling_of_recess(k, .2, x0, 2.96, -.78, .1, 0x23282e); k.box("plain", 1.12, x0, .05, 2.2, -.78, -.65, 0x23282e); k.pic("sign", "n401", .55, .88, 2.35, 2.5, -.647); k.quad("plain", (.24, 0, -.75), (.24, 0, .16), (.24, 2.96, .16), (.24, 2.96, -.75), 0x2c333b)

# ------------------------------------------------------------------------------------------------ 421: grey stucco, big window, green and red sign, patio
def chair(k, x, z, back):
    c = 0x17181a; [k.tube("plain", (x + a, .0, z + b), (x + a * .85, .44, z + b * .85), .011, c, 4) for a in (-.2, .2) for b in (-.2, .2)]; k.box("plain", x - .21, x + .21, .43, .46, z - .21, z + .21, c, 0, True); u = x + back * .2
    [k.box("plain", u - .012, u + .012, y, y + .05, z - .2, z + .2, c, 0, True) for y in (.6, .72, .84)]; [k.tube("plain", (u, .44, z + b), (u + back * .04, .9, z + b), .011, c, 4) for b in (-.2, .2)]
def table(k, x, z): c = 0x1b1c1e; k.box("plain", x - .32, x + .32, .7, .73, z - .32, z + .32, c, .008, True); k.tube("plain", (x, 0, z), (x, .7, z), .025, c, 6); k.box("plain", x - .2, x + .2, 0, .03, z - .2, z + .2, c, 0, True)
def parasol(k, x, z, r=1.05, y=2.12, col=0x5d6066):
    k.tube("plain", (x, .7, z), (x, y + .42, z), .02, 0x2a2b2d, 6); n = 8; P = [(x + math.cos(i / n * math.tau + .39) * r, y, z + math.sin(i / n * math.tau + .39) * r) for i in range(n)]
    for i in range(n): a, b = P[i], P[(i + 1) % n]; t = (x, y + .42, z); k.quad("plain", b, a, t, t, lin(col, .92 + .16 * (i % 2))); k.quad("plain", a, b, t, t, lin(col, .45)); k.quad("plain", (a[0], y - .13, a[2]), a, b, (b[0], y - .13, b[2]), col); k.quad("plain", (b[0], y - .13, b[2]), b, a, (a[0], y - .13, a[2]), lin(col, .5))
def b421(k, w, H):
    st, cream = 0x9fa5a4, 0xc9c2b0; HO = [(.75, 3.2, 4.75, 6.75), (4.1, 6.55, 4.75, 6.75)]; k.wall("plain", 0, w, 4.4, H - .1, 0, HO, st, .2, lin(st, .75))
    for a, b in ((0, .4), (w - .4, w), (3.45, 3.85)): k.box("plain", a, b, 4.4, H - .1, -.02, .12, lin(st, .95), .02)
    k.box("plain", 0, w, 7.1, 7.22, -.02, .16, lin(st, 1.05), .02); k.box("plain", -.01, w + .01, H - .3, H + .02, -.3, .2, 0x7d8280, .03); k.box("plain", -.01, w + .01, H + .02, H + .08, -.3, .25, 0x5b5f60, .015)
    for i, (a, b, c, d) in enumerate(HO): k.window(a, b, c, d, -.19, 0x3a302a, [["room", "curtain2"], ["curtain3", "room"]][i], .3, (.62,), .07, 1); sill(k, a, b, c, 0x8a8f8e); k.box("plain", a + .06, b - .06, 5.32, 5.38, -.14, -.1, 0x3a302a, 0)
    ac(k, 1.35, 4.86, -.12, .56, .38, .3); [k.tube("plain", (3.65 + i * .06, 4.45, .13), (3.65 + i * .06, 7.0, .13), .014, 0x6b6e6c, 5) for i in range(2)]
    k.box("plain", 0, w, 3.02, 4.42, -.05, .2, 0x1c5234, .025); k.pic("sign", "mothers", .06, w - .06, 3.09, 4.29, .203); k.box("plain", 0, w, 2.86, 3.02, -.1, .12, cream, .02)
    k.box("plain", 0, .32, -.7, 2.86, -.9, .14, cream, .02); k.box("plain", 2.25, 2.72, -.7, 2.86, -.9, .14, cream, .02); k.box("plain", w - .3, w, -.7, 2.86, -.1, .14, cream, .02); k.box("plain", 2.72, w - .3, -.7, .62, -.1, .1, cream, .02); k.box("plain", 2.72, w - .3, .62, .7, -.15, .16, 0xb8b09e, .015)
    z = -.8; k.box("plain", .32, 2.25, -.7, .06, -1.6, .02, 0x6d6a65, .015); door(k, .98, 1.02, 2.12, z, 0x3a2a22, True, y=.06); k.box("plain", .32, .98, .06, 2.86, z - .06, z + .05, 0x2f2620); k.box("plain", 2., 2.25, .06, 2.86, z - .06, z + .05, 0x2f2620); k.box("plain", .98, 2., 2.2, 2.3, z - .05, z + .06, 0x2f2620); k.pic("sign", "mothers2", .34, 2.23, 2.36, 2.76, z + .07); k.box("plain", .32, 2.25, 2.3, 2.86, z - .06, z + .05, 0x2f2620); ceiling_of_recess(k, .32, 2.25, 2.86, z, .1, 0x8f8a7e)
    for i in range(9): x = .36 + i * .035; k.box("plain", x, x + .012, .1, 2.8, -.55 + .07 * (i % 2), -.52 + .07 * (i % 2), 0x202224, 0)                                                        # folded gate
    k.pic("sign", "open", .52, .78, 1.45, 1.8, z + .055); k.pic("sign", "stick2", 1.12, 1.42, 1.35, 1.95, z + .035); k.pic("sign", "menu", .5, .8, .95, 1.33, z + .055)
    a, b = 2.76, w - .32; shopwin(k, a, b, .7, 2.86, .02, 0x1a1b1d, 2, None, .07); k.pic("sign", "dishes", a + .1, b - .1, .78, 1.2, -.06); k.pic("sign", "neon", 5.7, 6.45, 2.2, 2.56, -.04); k.pic("sign", "stick1", a + .12, a + .42, 1.25, 1.8, .024); k.pic("sign", "open", 5.35, 5.62, 1.5, 1.9, .024)
    def room(k):
        for i in range(3): x = 3.4 + i * 1.25; k.box("room", x - .35, x + .35, .72, .76, -1.6, -.9, 0xa8794a, 0, True); k.box("room", x - .03, x + .03, .1, .72, -1.28, -1.22, 0x222222, 0, True); [k.box("room", x + s * .55 - .18, x + s * .55 + .18, .45, .5, -1.43, -1.07, 0x7a2a22, 0, True) for s in (-1, 1)]; [k.box("room", x + s * .72 - .02, x + s * .72 + .02, .5, .95, -1.43, -1.07, 0x7a2a22, 0, True) for s in (-1, 1)]
        k.box("room", 3.2, 6.6, .1, 1.05, -3.3, -2.9, 0x6e4a34, 0, True); [k.box("room", 3.3 + i * 1.1, 4.2 + i * 1.1, 1.6, 2.3, -3.42, -3.4, c, 0) for i, c in enumerate((0xe9dcc0, 0xc23a28, 0xe9dcc0))]
        for i in range(3): x = 3.4 + i * 1.25; k.ball("room", x, 2.3, -1.25, .16, 0xd8281c, 8)                                                                                                                     # red lanterns
    interior(k, .4, w - .34, 2.86, -.9, 2.6, 0xd2c3a0, 0x5d5046, 0xcfcabc, [(2.0, 2.8, -1.8, 0xfff0d4, 20), (4.4, 2.8, -1.8, 0xfff0d4, 24), (6.0, 2.8, -1.8, 0xfff0d4, 24)], room)
    for x in (3.55, 5.75): table(k, x, .78); parasol(k, x, .95, .98); [chair(k, x + s * .62, .78, s) for s in (-1, 1)]

# ------------------------------------------------------------------------------------------------ 425-427: Lucky's Trading, tiled front, with the door of 423 at its south end
def b425(k, w, H):
    red, tile, br = 0x83302a, 0x92765f, 0x4a342a; e = w - 1.3; HO = [(a, a + 1.12, 4.72, 6.85) for a in (.7, 2.75, 4.8)] + [(6.85, 7.97, 4.72, 6.85)]; k.wear = .25; k.wall("brick", 0, w, 4.3, H - .1, 0, HO, red, .2, lin(red, .8), "brick")
    for a, b in ((0, .36), (w - .36, w), (2.12, 2.42), (4.18, 4.48), (6.24, 6.54)): k.box("brick", a, b, 4.3, H - .62, -.02, .12, red, .014)
    cornice(k, w, H, red, 0x3c2a26); [k.course("brick", a - .08, b + .08, d, .24, -.02, .05, red, 13, .08, R) for a, b, c, d in HO]; k.wear = 0
    for i, (a, b, c, d) in enumerate(HO): k.window(a, b, c, d, -.18, 0xe9e7e0, [["curtain"], ["curtain2"], ["room"], ["blinds"]][i], .5, (), .07); sill(k, a, b, c, 0x8f877c)
    k.box("plain", 0, w, 2.95, 4.32, -.05, .1, br, .02); k.box("plain", -.01, w + .01, 4.32, 4.42, -.05, .2, 0x3b2c26, .02); m = 5.05
    k.box("plain", .08, m, 3.18, 4.18, .1, .2, 0x7a1a1c, .012); k.pic("sign", "lucky", .1, m - .02, 3.2, 4.16, .203); k.box("plain", m + .06, e - .02, 3.18, 4.18, .1, .2, 0x7a1a1c, .012); k.pic("sign", "lucky2", m + .08, e - .04, 3.2, 4.16, .203)
    k.box("plain", .06, e - .1, 2.9, 3.12, .05, .4, 0xd6d1c4, .04); k.box("plain", .06, e - .1, 2.78, 2.92, .36, .42, 0xc7bfae, .01)                                                                                 # rolled-up awning
    W0 = [(.42, 1.62, .95, 2.55), (3.35, 4.75, .55, 2.62)]; k.wall("plain", 0, 5.0, -.7, 2.95, .0, W0, tile, .14, 0x5b4a3c)
    for x in np.arange(0, 5.0, .62): k.box("plain", x - .006, x + .006, -.3, 2.95, .0, .004, 0x6a5444, 0)
    for y in (.32, .95, 1.6, 2.25): [k.box("plain", a, b, y - .006, y + .006, .0, .004, 0x6a5444, 0) for a, b in ((0, .42), (1.62, 3.35), (4.75, 5.0))]
    k.box("plain", 0, 5.0, -.7, .2, -.02, .04, lin(tile, .7), .015)
    a, b, c, d = W0[0]; shopwin(k, a, b, c, d, -.1, 0x8f9294, 1); k.pic("sign", "wares", a + .05, b - .05, c + .05, d - .05, -.16); [k.box("plain", a + .1 + i * .115, a + .112 + i * .115, c, d, -.03, -.015, 0xb9bcbe, 0) for i in range(10)]
    a, b, c, d = W0[1]; shopwin(k, a, b, c, d, -.1, 0x8f9294, 1); k.pic("sign", "wares", a + .05, b - .05, c + .03, c + 1.05, -.5); k.pic("sign", "wares", a + .05, b - .05, c + 1.05, d - .05, -.75, 0xffffff, (0, 0, 1, .9)); [k.pic("sign", "flag", a + .1 + i * .42, a + .48 + i * .42, 1.95 - .1 * (i % 2), 2.15 - .1 * (i % 2), -.13) for i in range(3)]
    k.box("plain", 5.0, 5.16, -.7, 2.95, -.9, .05, 0x7d6552, .015); k.box("plain", e - .16, e, -.7, 2.95, -.9, .05, 0x7d6552, .015); k.box("plain", 5.16, e - .16, -.7, .12, -.5, .3, 0x6b6660, .02); k.box("plain", 5.16, e - .16, .12, .26, -1.6, -.15, 0x77716a, .02); ceiling_of_recess(k, 5.16, e - .16, 2.95, -.9, .05, 0x4d4038)
    for s, x0 in ((1, 5.18), (-1, e - .18)):                                                                                                                                                                             # aluminium doors standing open
        for j in range(2): x = x0 + s * j * .1; k.box("plain", min(x, x + s * .045), max(x, x + s * .045), .27, 2.45, -.85 + j * .02, -.05 - j * .1, 0xa9adb0, .008, True)
    k.box("plain", 5.16, e - .16, 2.45, 2.95, -.88, -.8, 0x8f9294, .01); k.pic("sign", "flag", 5.6, 6.1, 2.55, 2.82, -.795); k.pic("sign", "flag", 6.3, 6.8, 2.55, 2.82, -.795)
    k.box("plain", 5.35, 5.8, .02, 1.5, .4, .42, 0x9ca0a3, 0, True); [k.pic("sign", n, 5.37, 5.78, y0, y1, .425) for n, y0, y1 in (("food", .95, 1.46), ("flag", .55, .8))]                                                  # wire rack of postcards
    x0, x1 = e + .1, w - .12; k.box("plain", e, w, 2.72, 2.95, -.4, .1, br); k.box("plain", e, x0, -.7, 2.72, -.6, .1, br); k.box("plain", x1, w, -.7, 2.72, -.6, .1, br); door(k, x0, x1 - x0, 2.1, -.42, 0x5a4232, False, y=.05); k.box("plain", x0, x1, 2.15, 2.72, -.44, -.36, 0x553c2e); k.pic("sign", "n423", x0 + .18, x1 - .18, 2.3, 2.6, -.355); k.pic("sign", "notice", e + .3, w - .3, 3.25, 3.9, .104); k.box("plain", x0, x1, -.7, .05, -.9, .02, 0x6b6660, .015)
    def room(k):
        for i in range(3): z = -1.4 - i * .55; [(k.box("room", x, x + .5, y, y + .03, z - .3, z, 0x9a8468, 0, True), [k.box("room", x + .04 + q * .15, x + .15 + q * .15, y + .03, y + .1 + R.random() * .2, z - .2, z - .05, R.choice((0xc22a26, 0xe9e4d6, 0xc99a3c, 0x3c6a4c, 0x34507c)), 0, True) for q in range(3)]) for x in (5.25, 6.75) for y in (.6, 1.1, 1.6)]
    interior(k, 5.18, e - .18, 2.9, -.95, 2.6, 0xc9b48c, 0x7a6a58, 0xd4cfc0, [(6.2, 2.85, -1.6, 0xfff0d8, 20), (6.2, 2.85, -2.8, 0xfff0d8, 20)], room)

# ------------------------------------------------------------------------------------------------ 474: Rexall at the south-west corner of College; the Spadina front and the College front (not on the picture, kept plain)
FONT = lambda n: str(W.parent / "fonts" / f"{n}.ttf")
def rex_panels(k, x0, x1, y0, y1, nx, ny, z=.32):
    k.box("plain", x0, x1, y0 - .12, y0, -.05, z, 0x2b3134, .02); k.box("plain", x0 - .04, x1 + .04, y1, y1 + .12, -.3, z + .04, 0x3a4448, .02); k.box("plain", x0, x0 + .06, y0, y1, -.05, z, 0x2a8c98, .02); k.box("plain", x1 - .06, x1, y0, y1, -.05, z, 0x2a8c98, .02)
    for i in range(nx):
        for j in range(ny): a, b, c, d = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx, y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny; k.pic("sign", "turq", a + .012, b - .012, c + .012, d - .012, z, lin(0xffffff, .93 + R.random() * .07))
    k.quad("plain", (x0, y0, z - .02), (x1, y0, z - .02), (x1, y1, z - .02), (x0, y1, z - .02), 0x17606a)
def b474e(k, w, H):
    m = 11.6; st = 0xa3a5a2; dk = 0x2c2f31; rex_panels(k, .06, m, 3.5, H - .15, 7, 4)
    k.text("sign", "Rexall", FONT("Poppins"), 5.6, 5.75, .325, 1.75, .1, 0xf4f8f8, 3); k.text("sign", "Drugstore", FONT("Poppins"), 7.85, 4.95, .325, .72, .06, 0xf4f8f8)
    k.box("plain", 0, m + .1, 2.95, 3.4, -.1, .55, dk, .025); z = -.05; k.box("plain", 0, .3, -.7, 2.95, -.1, .2, dk); k.box("plain", 0, 9.35, -.7, .3, -.15, .08, 0x4b4f50, .015); shopwin(k, .3, 9.35, .3, 2.95, z, 0x3a3f42, 5, None, .07)
    k.box("plain", 9.35, 9.5, -.7, 2.95, -.4, .12, dk); door(k, 9.55, 1.05, 2.25, z - .1, 0xb4b8ba, True, y=.05); k.box("plain", 9.5, 10.65, 2.3, 2.95, z - .15, z, 0x3a3f42); k.box("plain", 10.65, m + .1, -.7, 2.95, -.4, .12, 0x3b322c, .02); k.box("plain", 9.5, 10.65, -.7, .05, -.8, .05, 0x77746e)
    k.pic("sign", "late", 7.9, 8.45, 2.0, 2.58, z + .03) ; k.box("plain", 2.6, 6.2, 2.42, 2.8, -.5, -.46, 0x2b3032, .01); k.quad("sign", (.37, .37, z + .012), (9.28, .37, z + .012), (9.28, .95, z + .012), (.37, .95, z + .012), 0xdfe8ea, UV["shade"][:2] + [UV["shade"][2], UV["shade"][1] + .04])
    def room(k):
        for i in range(5): x = 1.1 + i * 1.75; k.box("room", x, x + .5, .1, 1.7, -3.9, -1.0, 0xe9ecec, 0, True); [k.box("room", x - .02 + (.02 if s else -.02), x + .52, .35 + j * .42, .62 + j * .42, -3.85 + q * .36, -3.55 + q * .36, R.choice((0x2c96aa, 0xd84a3c, 0xf0c446, 0x5078be, 0x78aa5a, 0xe696b4, 0xf0f0f0)), 0, True) for s in (0,) for j in range(3) for q in range(8)]; [k.box("room", x + .04, x + .46, .35 + j * .42, .62 + j * .42, -1.0, -.97, R.choice((0x2c96aa, 0xd84a3c, 0xf0c446, 0x5078be)), 0, True) for j in range(3)]
        k.box("room", .5, 9.0, 2.0, 2.45, -4.72, -4.66, 0x2fb0bc, 0, True)
    interior(k, .3, 10.7, 2.95, -.2, 4.6, 0xe4e8e8, 0xb9bab4, 0xeef0f0, [(x, 2.88, zz, 0xf4f8ff, 30) for x in (1.8, 5.4, 9.0) for zz in (-1.4, -3.4)], room)
    a, b = m + .1, w; k.wall("plain", a, b, 3.4, H, .0, [], st, .1); k.box("plain", a - .02, w + .02, H - .02, H + .12, -.3, .1, 0x4a4d4e, .02); [k.box("plain", a, b, y - .008, y + .008, 0, .006, 0x7c7f7d, 0) for y in (5.0, 6.6)]; k.pic("sign", "late", a + 1.2, a + 2.9, 4.9, 6.7, .03)
    k.box("plain", a, b, 2.95, 3.4, -.1, .4, dk, .02); k.wall("bred", a, b, -.7, 2.0, .0, [], 0x7a4a38, .1); k.box("plain", a, b, 2.0, 2.95, -.05, .02, 0x4a3a34, 0); k.box("plain", a + .3, b - .3, 2.12, 2.82, .0, .12, 0x2a8c98, .02); k.pic("sign", "rexstrip", a + .33, b - .33, 2.14, 2.8, .123); k.box("plain", b - .22, b, -.7, 3.4, -.05, .14, 0x55423a, .02)
    y = H + .45; [k.tube("plain", (x, H, -1.3), (x, y + 2.35, -1.3), .06, 0x55585a, 6) for x in (1.4, 3.6, 5.8)]; [k.tube("plain", (x, H, -2.6), (x, y + 1.9, -1.35), .04, 0x55585a, 5) for x in (1.4, 3.6, 5.8)]; k.box("plain", .5, 6.7, y - .06, y + 2.5, -1.3, -1.16, 0x33373a, .02); k.pic("sign", "billboard", .58, 6.62, y + .02, y + 2.42, -1.155); k.box("plain", .5, 6.7, y - .2, y - .14, -1.2, -.5, 0x6a6e70, .01); [k.tube("plain", (x, y - .15, -.55), (x, y - .02, -.45), .05, 0x2a2c2e, 6) for x in (1.5, 3.6, 5.7)]
def b474n(k, w, H):
    st = 0xa3a5a2; dk = 0x2c2f31; k.wall("plain", 0, w, 3.4, H, 0, [], st, .1); k.box("plain", -.02, w + .02, H - .02, H + .12, -.3, .1, 0x4a4d4e, .02); [k.box("plain", 0, w, y - .008, y + .008, 0, .006, 0x7c7f7d, 0) for y in (5., 6.6)]; [k.box("plain", x - .008, x + .008, 3.4, H, 0, .006, 0x7c7f7d, 0) for x in np.arange(3.48, w, 3.48)]
    k.box("plain", 0, w, 2.95, 3.4, -.1, .3, dk, .02); HO = [(1.2 + i * 4.1, 4.3 + i * 4.1, .9, 2.8) for i in range(4)] ; k.wall("bred", 0, w - 3.2, -.7, 2.95, 0, HO, 0x7a4a38, .14, 0x4a3a34)
    for a, b, c, d in HO: k.box("plain", a, b, c, c + .06, -.14, .02, dk, .01); [k.box("plain", x, x + .06, c, d, -.14, -.06, dk, .008) for x in (a, (a + b) / 2, b - .06)]; k.box("plain", a, b, d - .06, d, -.14, -.06, dk, .008); k.pic("pane", "shade", a + .06, b - .06, c + .06, d - .06, -.12, 0x9fd4da)
    k.wall("plain", w - 3.2, w, -.7, 2.95, 0, [(w - 2.6, w - 1.5, .05, 2.3)], st, .2, dk); door(k, w - 2.6, 1.1, 2.2, -.18, 0x4c5052, False, y=.05); rex_panels(k, 1.0, 5.6, 3.9, 6.9, 3, 2, .2); k.text("sign", "Rexall", FONT("Poppins"), 1.55, 5.0, .205, 1.3, .08, 0xf4f8f8)

# ------------------------------------------------------------------------------------------------ the bank at the north-west corner of College: sandstone slabs, tall dark windows between pairs of white fins; College front (s) and Spadina front (e)
def slabs(k, x0, x1, y0, y1, col, bx=1.5, by=.76):
    nx, ny = max(1, round((x1 - x0) / bx)), max(1, round((y1 - y0) / by))
    for i in range(nx):
        for j in range(ny): a, b, c, d = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx, y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny; g = .007; k.quad("plain", (a + g, c + g, .008), (b - g, c + g, .008), (b - g, d - g, .008), (a + g, d - g, .008), lin(col, .9 + R.random() * .17))
def bank(k, w, H, a, b, n, doorbay):
    sand, cream, pink, fin, dk = 0xb3a48c, 0xbcb39f, 0xa88c7c, 0xc9c6bc, 0x241f1d; T = 7.7; k.wall("plain", 0, w, .48, H, 0, [(a, b, .5, T)], lin(sand, .62), .4, lin(sand, .8))
    for x0, x1 in ((0, a), (b, w)): slabs(k, x0, x1, .5, 2.05, cream); slabs(k, x0, x1, 2.05, 2.6, pink, 1.5, .55); slabs(k, x0, x1, 2.6, H - .3, sand); k.box("plain", x0, x1, -.7, .5, -.02, .05, 0x3a2d28, .012)
    slabs(k, a, b, T, H - .3, sand); W0 = (b - a) / n; k.quad("plain", (a, .5, -.36), (b, .5, -.36), (b, T, -.36), (a, T, -.36), dk); k.box("plain", -.35, w + .35, H - .32, H - .06, -.4, .38, 0x3a2f2b, .02); k.box("plain", -.35, w + .35, H - .06, H + .03, -.4, .42, 0x5a4a42, .012)
    for i in range(n):
        x0 = a + W0 * i; x1 = x0 + W0; p, q = x0 + (.0 if i == 0 else .47), x1 - (.0 if i == n - 1 else .47); isd = i == doorbay
        if i: [k.box("plain", x0 + s - .15, x0 + s + .15, .42, T, -.36, .1, fin, .014) for s in (-.3, .3)]
        else: k.box("plain", x0, x0 + .24, .42, T, -.36, .1, fin, .014); p = x0 + .24
        if i == n - 1: k.box("plain", x1 - .24, x1, .42, T, -.36, .1, fin, .014); q = x1 - .24
        k.box("plain", x0 + (0 if i else 0), x1, -.7, .5, -.3, .05, 0x3a2d28, .01) if not isd else [k.box("plain", c, d, -.7, .5, -.3, .05, 0x3a2d28, .01) for c, d in ((x0, p), (q, x1))]
        lo = 2.9 if isd else .52; [k.pic("pane", "white", p + (q - p) * j / 3 + .025, p + (q - p) * (j + 1) / 3 - .025, y0, y1, -.3, c) for j in range(3) for y0, y1, c in ((lo, 3.45, 0x1f282b), (4.12, T - .05, 0x232c30))]
        k.box("plain", p, q, 3.45, 4.12, -.34, -.24, 0x8d8b84, .01); k.box("plain", p, q, lo - .04, lo + .03, -.33, -.24, 0x141617, 0); k.box("plain", p, q, T - .07, T, -.33, -.24, 0x141617, 0); [k.box("plain", p + (q - p) * j / 3 - .025, p + (q - p) * j / 3 + .025, lo, T, -.33, -.24, 0x141617, 0) for j in (1, 2)]
        if isd:
            k.quad("plain", (p, -.7, -.36), (q, -.7, -.36), (q, .5, -.36), (p, .5, -.36), 0x5a4632); k.box("plain", p, q, -.7, .06, -1.0, .06, 0x77736b); k.box("plain", p - .45, q + .45, 2.72, 3.12, -.3, .75, 0xb01f2c, .015); k.box("plain", p - .45, q + .45, 2.66, 2.73, -.3, .77, 0x2a2a2c, .008); m = (p + q) / 2; k.text("sign", "Entrance", FONT("Montserrat"), m - .56, 2.83, .755, .24, .02, 0xf4f2ee, 1)
            wd = min(1.05, (q - p) / 2 - .1); k.box("plain", p, q, .06, 2.72, -.36, -.3, 0x8a6a48, .01); [door(k, m + (-wd if s else 0) + .01, wd - .02, 2.2, -.28, 0x9a7a54, True, y=.07) for s in (0, 1)]; k.pic("sign", "open", m - wd + .3, m - wd + .55, 1.35, 1.7, -.24)
            y = T + .32; k.box("plain", m - 1.35, m + 1.35, y, y + 1.38, .0, .3, 0xb01f2c, .03); k.text("sign", "CIBC", FONT("Montserrat"), m - .97, y + .38, .305, .86, .05, 0xf6f4f0, 2)
            [k.box("plain", x - .03, x + .03, 2.45, 2.6, .55, .6, 0xf0e6c8, 0) for x in (p + .3, q - .3)]
def b500s(k, w, H): bank(k, w, H, 4.1, 23.0, 5, 2)
def b500e(k, w, H): bank(k, w, H, 5.2, 15.8, 3, 1)

# ------------------------------------------------------------------------------------------------ the stepped tower behind the bank. x along Spadina from the south corner, z out to the street. Volumes from the City's massing: x0, x1, z0 (back), z1 (front), foot, top
VOL = [(0, 17.3, -31.2, 0, 8.8, 33.1), (2.9, 17.3, -55, -31.2, 8.8, 33.1), (.15, 17.2, -31.2, -2.4, 33.1, 51.7), (2.9, 17.2, -39.3, -31.2, 33.1, 51.7), (2.9, 17.2, -47.3, -39.3, 33.1, 45.5)]
def tower(k, w, H, fine=True):
    stone, edge, dark, rail = 0xb9b4aa, 0xa9a49a, 0x2a3034, 0x8b9b9a
    def face(o, d, n, L, y0, y1, cols, floors, near=True):                                        # o left end seen from outside, d to the right, n outwards
        P = lambda s, y, q: (o[0] + d[0] * s + n[0] * q, y, o[1] + d[1] * s + n[1] * q); Q = lambda m, a, b, c, e, q, col, uv=None: k.quad(m, P(a, c, q), P(b, c, q), P(b, e, q), P(a, e, q), col, uv); W0, F = L / cols, (y1 - y0) / floors; r = -.28 if near else .02
        if not near: Q("plain", 0, L, y0, y1, 0, stone)
        for f in range(floors):
            y = y0 + F * f; lo, hi = y + .42, y + F - .3
            for i in range(cols):
                a, b = W0 * i + .36, W0 * (i + 1) - .36; name = R.choice(("curtain", "curtain2", "curtain3", "blinds", "room", "room", "room", "shade")); jul = (i + (f // 9)) % 3 == 1; k.glow = R.random(); u = UV[name]; Q("pane", a, b, lo, hi, r, lin(0x8fa3a8, .8 + .3 * R.random()), u); k.glow = None
                if not near: continue
                m = (a + b) / 2; Q("plain", m - .03, m + .03, lo, hi, r + .03, dark); Q("plain", a, b, lo + (.0 if jul else .62), lo + (.05 if jul else .68), r + .03, dark); Q("plain", a, b, hi - .06, hi, r + .03, dark)
                if jul: Q("plain", a, b, lo - .02, lo + .98, -.02, lin(rail, .9 + .2 * R.random())); k.quad("plain", P(b, lo - .02, -.03), P(a, lo - .02, -.03), P(a, lo + .98, -.03), P(b, lo + .98, -.03), rail)
            if near:
                for c, e in ((y, lo), (hi, y + F)): Q("plain", 0, L, c, e, 0, stone)
                k.quad("plain", P(0, lo, 0), P(L, lo, 0), P(L, lo, r), P(0, lo, r), edge); k.quad("plain", P(0, hi, r), P(L, hi, r), P(L, hi, 0), P(0, hi, 0), lin(stone, .8)); Q("plain", 0, L, y - .012, y + .012, .006, lin(stone, .62))
        if near:
            for i in range(cols + 1):
                a, b = (0, .36) if i == 0 else (L - .36, L) if i == cols else (W0 * i - .36, W0 * i + .36); Q("plain", a, b, y0, y1, .05, lin(stone, 1.04)); k.quad("plain", P(b, y0, .05), P(b, y0, r), P(b, y1, r), P(b, y1, .05), edge); k.quad("plain", P(a, y0, r), P(a, y0, .05), P(a, y1, .05), P(a, y1, r), edge)
    def top(x0, x1, z0, z1, y, rails=True):
        k.quad("plain", (x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0), 0x86847e)
        if not fine: return
        for a, b in (((x0, z1), (x1, z1)), ((x1, z1), (x1, z0)), ((x1, z0), (x0, z0)), ((x0, z0), (x0, z1))): k.box("plain", min(a[0], b[0]) - .06, max(a[0], b[0]) + .06, y - .02, y + .22, min(a[1], b[1]) - .06, max(a[1], b[1]) + .06, stone, 0); rails and [k.quad("glass", *(p if s else (p[1], p[0], p[3], p[2])), 0xffffff) for s in (0, 1) for p in [((a[0], y + .22, a[1]), (b[0], y + .22, b[1]), (b[0], y + 1.2, b[1]), (a[0], y + 1.2, a[1]))]]; rails and k.box("plain", min(a[0], b[0]) - .025, max(a[0], b[0]) + .025, y + 1.2, y + 1.25, min(a[1], b[1]) - .025, max(a[1], b[1]) + .025, 0x55595a, 0)
    fl = lambda y0, y1: round((y1 - y0) / 3.05)
    # south faces, two depths; the part behind the step is 2.8 m further in
    E, Wt, So, No = (0, 1), (0, -1), (-1, 0), (1, 0)
    for x0, z0, z1, y0, y1, c in ((0, -31.2, 0, 8.8, 33.1, 9), (2.9, -55, -31.2, 8.8, 33.1, 7), (.15, -31.2, -2.4, 33.1, 51.7, 8), (2.9, -39.3, -31.2, 33.1, 51.7, 2), (2.9, -47.3, -39.3, 33.1, 45.5, 2)): face((x0, z0), (0, 1), So, z1 - z0, y0, y1, c, fl(y0, y1), fine)
    for x1, z0, z1, y0, y1, c in ((17.3, -55, 0, 8.8, 33.1, 16), (17.2, -39.3, -2.4, 33.1, 51.7, 11), (17.2, -47.3, -39.3, 33.1, 45.5, 2)): face((x1, z1), (0, -1), No, z1 - z0, y0, y1, c, fl(y0, y1), fine)
    face((0, 0), (1, 0), E, 17.3, 8.8, 33.1, 6, 8, fine); face((.15, -2.4), (1, 0), E, 17.05, 33.1, 51.7, 6, 6, fine)
    face((17.3, -55), (-1, 0), Wt, 14.4, 8.8, 33.1, 4, 8, fine); face((17.2, -47.3), (-1, 0), Wt, 14.3, 33.1, 45.5, 4, 4, fine); face((17.2, -39.3), (-1, 0), Wt, 14.3, 45.5, 51.7, 4, 2, fine); face((2.9, -31.2), (-1, 0), Wt, 2.9, 8.8, 33.1, 1, 8, fine); face((2.9, -31.2), (-1, 0), Wt, 2.75, 33.1, 51.7, 1, 6, fine)
    top(0, 17.3, -2.4, 0, 33.1); top(2.9, 17.3, -55, -47.3, 33.1); top(2.9, 17.2, -47.3, -39.3, 45.5); top(.15, 17.2, -31.2, -2.4, 51.7); top(2.9, 17.2, -39.3, -31.2, 51.7)
    # glass top storey and the lift house
    for o, d, L, c in (((1.2, -7.4), (1, 0), 15.4, 8), ((16.6, -7.4), (0, -1), 25.4, 13), ((16.6, -32.8), (-1, 0), 15.4, 8), ((1.2, -32.8), (0, 1), 25.4, 13)):
        n = (-d[1], d[0]); P = lambda s, y, q: (o[0] + d[0] * s + n[0] * q, y, o[1] + d[1] * s + n[1] * q); s = L / c
        for i in range(c):
            k.glow = R.random() * .5; a, b = P(s * i + .04, 51.7, 0), P(s * (i + 1) - .04, 51.7, 0); k.quad("pane", a, b, (b[0], 56.4, b[2]), (a[0], 56.4, a[2]), lin(0x5f7884, .85 + .3 * R.random()), UV["white"]); k.glow = None
            if fine: a, b = P(s * i - .04, 51.7, .05), P(s * i + .04, 51.7, .05); k.quad("plain", a, b, (b[0], 56.4, b[2]), (a[0], 56.4, a[2]), 0x3a4246)
        if fine: a, b = P(0, 53.9, .05), P(L, 53.9, .05); k.quad("plain", a, b, (b[0], 54.15, b[2]), (a[0], 54.15, a[2]), 0x3a4246)
    k.box("plain", 1.05, 16.75, 56.4, 56.65, -32.95, -7.25, 0x4a4f52, 0); k.box("plain", 5, 12, 56.65, 58.4, -28, -20, 0x777a7a, 0)
    # podium: glass entrance beside the bank, slate wall to the north, the tower's underside
    sl = 0x3f4347; x0, x1 = -6.9, 19.8; k.quad("plain", (x0, 8.8, .05), (x1, 8.8, .05), (x1, 8.8, -56.3), (x0, 8.8, -56.3), 0x7c7a75)
    if not fine: [k.quad("plain", a, b, (b[0], 8.8, b[2]), (a[0], 8.8, a[2]), sl) for a, b in (((x0, -1.4, .05), (x1, -1.4, .05)), ((x1, -1.4, .05), (20.3, -1.4, -56.2)), ((20.3, -1.4, -56.2), (-4, -1.4, -56.5)), ((-4, -1.4, -56.5), (-6.9, -1.4, .05)))]; return
    g1 = 9.4; k.box("plain", g1, x1, -1.4, 8.8, -56.2, .05, sl, 0); k.box("plain", -4, g1, -1.4, 8.8, -56.4, -1.2, 0x55585a, 0); k.box("plain", x0, g1, 8.1, 8.8, -1.2, .1, 0x2a2d2f, 0); k.box("plain", x0, x0 + .4, -1.4, 8.1, -1.2, .1, 0x2a2d2f, 0)
    for i in range(6):
        for j in range(7): a = g1 + (x1 - g1) * i / 6; b = g1 + (x1 - g1) * (i + 1) / 6; y = -.1 + j * 1.27; k.quad("plain", (a + .01, y + .01, .06), (b - .01, y + .01, .06), (b - .01, y + 1.25, .06), (a + .01, y + 1.25, .06), lin(sl, .85 + R.random() * .4))
    for a, b, c, d in ((11, 13.6, .5, 3.1), (15, 17.6, .5, 3.1)): k.glow = 1; k.quad("pane", (a, c, .075), (b, c, .075), (b, d, .075), (a, d, .075), 0x9aa6aa, UV["room"]); k.glow = None; k.box("plain", (a + b) / 2 - .03, (a + b) / 2 + .03, c, d, .05, .1, 0x1b1d1f, 0); k.box("plain", a - .06, b + .06, c - .08, c, .04, .16, 0x1b1d1f, 0); k.box("plain", a - .06, b + .06, d, d + .08, .04, .16, 0x1b1d1f, 0)
    n = 8; s = (g1 - x0 - .4) / n
    for i in range(n):
        a = x0 + .4 + s * i; k.box("plain", a - .04, a + .04, 0, 8.1, -.5, -.36, 0x1b1d1f, 0)
        for j, (c, d) in enumerate(((.1, 2.5), (2.6, 5.2), (5.3, 8.1))): k.glow = .9; k.quad("pane", (a + .04, c, -.45), (a + s - .04, c, -.45), (a + s - .04, d, -.45), (a + .04, d, -.45), lin(0x55666c, .8 + .3 * R.random()), UV["room"] if j else UV["shade"]); k.glow = None
    for y in (0, 2.5, 5.2): k.box("plain", x0 + .4, g1, y, y + .1, -.5, -.34, 0x1b1d1f, 0)
    k.box("plain", x0 + .4, g1, -1.4, .02, -.6, .05, 0x77736b, 0); k.box("plain", x0 + 3.2, x0 + 7.4, 2.7, 2.95, -.4, .9, 0x2a2d2f, .01); [k.box("plain", x0 + 5.3 + q - .02, x0 + 5.3 + q + .02, .9, 1.5, -.33, -.28, 0xd0d3d4, 0) for q in (-.12, .12)]
def b600(k, w, H): tower(k, w, H)
def b600f(k, w, H): tower(k, w, H, False)

# ------------------------------------------------------------------------------------------------ the brown brick block at the north-east corner of College: College front (s), Spadina front (w). Three floors of windows in groups, stone tips on the piers, a striped canopy round the corner
def brown(k, w, H, groups, y0=4.15):
    br, st, fr = 0x5f4834, 0x9c8a72, 0xc9c8c2; FL = ((4.72, 6.82), (7.82, 9.92), (10.92, 13.02)); HO = []
    for a, b, n in groups: g = .62; t = (b - a - g - .34 * (n - 1)) / n; HO += [(a + g / 2 + i * (t + .34), a + g / 2 + i * (t + .34) + t) for i in range(n)]
    k.wall("bred", 0, w, y0, H - .28, 0, [(a, b, c, d) for a, b in HO for c, d in FL], br, .2, lin(br, .75)); k.box("plain", -.04, w + .04, H - .3, H, -.35, .1, st, .012)
    for x in [groups[0][0]] + [g[1] for g in groups]:
        p, q = max(0, x - .3), min(w, x + .3); k.box("bred", p, q, y0, H - .5, -.02, .13, lin(br, .93), 0); k.box("plain", p - .03, q + .03, H - .62, H + .5, -.3, .2, st, .02); [k.box("plain", x + s - .035, x + s + .035, H - .55, H + .42, .2, .225, lin(st, .8), 0) for s in (-.13, .0, .13) if p < x + s < q]
    for a, b in HO:
        k.quad("plain", (a - .2, 13.55, .012), (a - .1, 13.55, .012), (a - .1, 14.05, .012), (a - .2, 14.05, .012), lin(st, .9))
        for c, d in FL:
            k.pic("pane", R.choice(("curtain", "curtain2", "curtain3", "blinds", "blinds", "room", "shade", "shade")), a, b, c, d, -.16, lin(0xdfe4e4, .8 + .2 * R.random())); [k.quad("plain", (p, r, -.13), (q, r, -.13), (q, t, -.13), (p, t, -.13), fr) for p, q, r, t in ((a, a + .06, c, d), (b - .06, b, c, d), (a, b, d - .06, d), (a, b, c, c + .06), (a, b, c + .55, c + .61), ((a + b) / 2 - .025, (a + b) / 2 + .025, c, c + .55))]
            k.box("plain", a - .06, b + .06, c - .1, c, -.18, .06, lin(st, .95), 0)
def stripes(k, x0, x1, y0, y1, cx, endl=True, endr=True):                                                          # canopy with a sloped green top; its stripes glow at night
    g = 0x1d6a3c; z = .95; k.quad("plain", (x0, y1 - .35, z), (x1, y1 - .35, z), (x1, y1 + .12, .1), (x0, y1 + .12, .1), g); k.quad("plain", (x0, y0, .0), (x1, y0, .0), (x1, y0, z), (x0, y0, z), 0x8f8b80)
    w0 = UV["white"]; n = 6; t = (y1 - .35 - y0) / n
    for i, c in enumerate((g, 0xe06a28, 0xeceae4, 0xd23a2c, 0xeceae4, g)): k.quad("sign", (x0, y0 + t * i, z), (x1, y0 + t * i, z), (x1, y0 + t * (i + 1), z), (x0, y0 + t * (i + 1), z), c, w0)
    for e, x in ((endl, x0), (endr, x1)):
        if e: p = [(x, y0, 0), (x, y0, z), (x, y1 - .35, z), (x, y1 + .12, .1)]; k.quad("plain", *(p if x == x1 else p[::-1]), g)
    for c in cx: k.quad("sign", (c - .95, y0 + .06, z + .01), (c + .95, y0 + .06, z + .01), (c + .95, y1 - .4, z + .01), (c - .95, y1 - .4, z + .01), 0xf0efe8, w0); k.text("sign", "7-ELEVEN", FONT("Montserrat"), c - .86, y0 + .3, z + .015, .34, .03, 0xc8302a, 1)
def b510s(k, w, H):
    u = w / 6; brown(k, w, H, [(u * i, u * (i + 1), 3) for i in range(6)]); cr, dk = 0xb79a62, 0x26282a; e = u * 4; T = 3.0; rc = 4.1; stripes(k, 0.0, e, T, 4.3, (u * 2.55,), False)
    HO = [(4.7, 7.0, .75, 2.55), (8.2, 14.6, .6, 2.6), (17.6, 20.3, .7, 2.55)]; k.wall("plain", rc, e, -.7, T + .05, 0, HO, cr, .18, lin(cr, .8)); k.box("plain", rc, e, -.7, .22, -.02, .04, 0x5b4a3c, 0); k.box("plain", 0, w, T + .02, 4.2, -.3, .0, lin(cr, .7), 0)
    shopwin(k, *HO[0], -.08, dk, 1, None, .06); shopwin(k, *HO[1], -.08, dk, 4, None, .06); a, b, c, d = HO[2]; k.box("plain", a, b, c, d, -.16, -.1, 0x777b7c, 0); [k.box("plain", a, b, y, y + .03, -.1, -.07, 0x5f6364, 0) for y in np.arange(c + .1, d, .16)]; k.box("plain", 15.3, 16.9, .75, 2.5, .0, .06, 0x2a2a2c, .01); k.pic("sign", "food", 15.36, 16.84, .81, 2.44, .065); k.pic("sign", "stick1", 4.85, 5.5, 1.2, 2.3, -.04); k.pic("sign", "open", 8.4, 8.75, 1.5, 2.0, -.04); k.pic("sign", "stick2", 12.9, 13.6, 1.2, 2.3, -.04)
    # the recess at the corner: steel post, back and side walls with glass doors
    z = -2.6; k.box("plain", 0, rc, -.7, .03, z, .02, 0x77746c, 0); k.quad("plain", (0, T, z), (rc, T, z), (rc, T, 0), (0, T, 0), 0xb9b5a8); k.box("plain", .08, .34, 0, T, -.34, -.08, 0x8f9292, .012); k.quad("plain", (rc, 0, 0), (rc, 0, z), (rc, T, z), (rc, T, 0), cr); k.box("plain", 0, rc, 2.5, T, z - .1, z + .02, cr, 0)
    k.box("plain", 0, .12, 0, 2.5, z - .1, z + .03, dk, 0); [door(k, .2 + i * .98, .94, 2.3, z, 0xa7abad, True, y=.04) for i in range(2)]; k.box("plain", 2.2, 2.32, 0, 2.5, z - .1, z + .03, dk, 0); shopwin(k, 2.32, rc, .4, 2.5, z, dk, 1, None, .06); k.box("plain", 2.32, rc, 0, .4, z - .05, z + .02, cr, 0); k.pic("sign", "open", .5, .8, 1.3, 1.7, z + .06)
    def room(k):
        for i in range(4): x = 5.4 + i * 2.5; k.box("room", x, x + .5, .1, 1.45, -4.6, -1.6, 0xd9dcdc, 0, True); [k.box("room", x - .03, x + .53, .3 + j * .4, .56 + j * .4, -4.5 + q * .36, -4.2 + q * .36, R.choice((0xd84a3c, 0xf0c446, 0x3f7fc0, 0x58a050, 0xe88a30, 0xf0f0f0)), 0, True) for j in range(3) for q in range(8)]
        k.box("room", 4.6, 14.6, .1, 2.2, -5.75, -5.45, 0x2c3338, 0, True); [k.box("room", 4.7 + i * 1.0, 5.6 + i * 1.0, .4 + j * .45, .75 + j * .45, -5.45, -5.42, R.choice((0xc23028, 0x2f8a48, 0x2f66b0, 0xe8b030, 0xe9ecec)), 0) for i in range(10) for j in range(4)]; k.box("room", .3, 3.6, .1, 1.05, -5.2, -4.6, 0x7b4a34, 0, True)
    interior(k, .15, 14.8, T, z - .15 if False else -.25, 5.4, 0xdcdcd2, 0xaaa89e, 0xecece8, [(x, 2.92, q, 0xf4f8ff, 26) for x in (2.2, 6.5, 11) for q in (-3.2, -4.6)] + [(8, 2.92, -1.3, 0xf4f8ff, 20), (12.5, 2.92, -1.3, 0xf4f8ff, 20)], room)
    # Tim Hortons, one bay
    a, b = e, u * 5; k.wall("bred", a, b, -.7, 4.2, .02, [(a + 1.0, b - .55, .05, 2.6)], 0x5c4634, .5, 0x4b3a2c); k.text("sign", "Tim Hortons", FONT("Lobster"), a + .62, 3.2, .05, .82, .06, 0xc4161c, 2); k.box("plain", a + .8, b - .35, 2.62, 2.95, -.1, .5, 0x3a3c3e, .015); m = (a + b) / 2 + .2; [door(k, m + s, .95, 2.3, -.42, 0x2c2e30, True, y=.05) for s in (-.98, .02)]; k.box("plain", a + 1.0, b - .55, 2.35, 2.62, -.5, -.36, dk, 0); shopwin(k, a + 1.0, m - 1.0, .1, 2.35, -.42, dk, 1, None, .05); shopwin(k, m + 1.0, b - .55, .1, 2.35, -.42, dk, 1, None, .05); k.box("plain", a + 1., b - .55, -.7, .05, -.9, .03, 0x77746c, 0); k.pic("sign", "menu", a + .2, a + .75, 1.1, 2.0, .03)
    def room2(k): k.box("room", a + .9, b - .5, .1, 1.1, -3.2, -2.7, 0x7a4c30, 0, True); [k.box("room", a + .9 + i * 1.0, a + 1.8 + i * 1.0, 1.9, 2.4, -3.38, -3.35, 0xefe3c8, 0) for i in range(4)]
    interior(k, a + .7, b - .3, 2.9, -.95, 2.6, 0xb98a5a, 0x6a5342, 0xd8d0c0, [(a + 1.8, 2.8, -1.8, 0xffe8c8, 20), (b - 1.6, 2.8, -1.8, 0xffe8c8, 20)], room2)
    # the red shop with the striped awning
    a, b = u * 5, w; rd = 0x7c2420; WI = [(a + .35, a + 1.75, .8, 2.45), (a + 3.4, a + 4.8, .8, 2.45)]; k.wall("plain", a, b, -.7, 4.2, .02, WI + [(a + 2.05, a + 3.1, .05, 2.4)], rd, .25, lin(rd, .7)); [k.box("plain", x - .008, x + .008, .0, 4.2, .02, .028, lin(rd, .6), 0) for x in np.arange(a + .15, b, .3) if not any(p - .02 < x < q + .02 for p, q, *_ in WI + [(a + 2.05, a + 3.1)])]
    [(shopwin(k, *q, -.12, 0x1c1c1e, 1, None, .06), k.pic("sign", "round", (q[0] + q[1]) / 2 - .3, (q[0] + q[1]) / 2 + .3, 1.4, 2.0, -.08)) for q in WI]; door(k, a + 2.08, .99, 2.3, -.2, 0x1c1c1e, True, y=.05); n = 22
    for i in range(n): p, q = a + .12 + (b - a - .24) * i / n, a + .12 + (b - a - .24) * (i + 1) / n; c = 0xb3201f if i % 2 else 0x1d1a1a; k.quad("plain", (p, 2.62, .95), (q, 2.62, .95), (q, 3.35, .05), (p, 3.35, .05), c); k.quad("plain", (p, 2.42, .95), (q, 2.42, .95), (q, 2.62, .95), (p, 2.62, .95), c); k.quad("plain", (q, 2.6, .94), (p, 2.6, .94), (p, 3.33, .04), (q, 3.33, .04), lin(c, .5))
    for i in range(4): x = a + .8 + i * 1.23; k.tube("plain", (x, 3.95, .05), (x, 4.02, .5), .018, 0x222222, 5); k.tube("plain", (x, 4.02, .5), (x, 3.78, .62), .07, 0x222222, 6)
    interior(k, a + .2, b - .2, 2.7, -.4, 2.4, 0xc9a070, 0x5a4a3c, 0xd0c8b8, [(a + 1.4, 2.6, -1.4, 0xffe0b0, 18), (b - 1.4, 2.6, -1.4, 0xffe0b0, 18)], lambda k: [k.box("room", a + .8 + i * 1.5, a + 1.5 + i * 1.5, .72, .77, -1.7, -1.1, 0x7a5234, 0, True) for i in range(3)])
def b510w(k, w, H):
    c0 = 2.9; g = (w - c0) / 5; brown(k, w, H, [(g * i, g * (i + 1), 3) for i in range(5)] + [(w - c0, w, 2)]); cr, dk = 0xb79a62, 0x26282a; s0 = g * 2.6; T = 3.0; rc = 2.6; stripes(k, s0, w + .95, T, 4.3, (w - 7.6,), True, False); k.box("plain", 0, w, T + .02, 4.2, -.3, 0, lin(cr, .7), 0)
    HO = [(s0 + 1.0, s0 + 2.0, .8, 2.5), (s0 + 4.4, s0 + 7.6, .8, 2.5), (s0 + 8.6, s0 + 11.8, .8, 2.5), (s0 + 12.8, s0 + 14.2, .8, 2.5)]; k.wall("plain", s0, w - rc, -.7, T + .05, 0, HO, cr, .16, lin(cr, .8)); k.box("plain", s0, w - rc, -.7, .3, -.02, .05, 0x5b3c30, 0)
    for i, (a, b, c, d) in enumerate(HO): k.box("plain", a, b, c, c + .05, -.14, -.04, dk, 0); k.box("plain", a, b, d - .05, d, -.14, -.04, dk, 0); [k.box("plain", x, x + .05, c, d, -.14, -.04, dk, 0) for x in (a, (a + b) / 2 - .025, b - .05)]; k.pic("pane", ("shade", "room", "room", "shade")[i], a + .04, b - .04, c + .04, d - .04, -.12, 0x9fb0b2); i % 3 or k.pic("sign", ("stick1", "", "", "open")[i], a + .15, b - .55 if i else b - .3, 1.1, 2.1, -.1)
    k.box("plain", s0 + 2.5, s0 + 3.6, .5, 2.7, .0, .1, 0x2c7a44, .012); k.pic("sign", "menu", s0 + 2.6, s0 + 3.5, .65, 2.45, .105)
    for a, b, name, c, f, aw in ((0, s0 / 2, "THE CLUBHOUSE", 0x24312c, "Oswald", 0x1c5a34), (s0 / 2, s0, "SONNAM COMPUTERS", 0x33424f, "Oswald", None)):
        k.box("plain", a, a + .25, -.7, 4.2, -.3, .1, 0x5b4636, 0); k.box("plain", b - .25, b, -.7, 4.2, -.3, .1, 0x5b4636, 0); k.box("plain", a + .25, b - .25, 3.05, 4.05, -.2, .16, c, .015); L = len(name) * .285; k.text("sign", name, FONT(f), (a + b) / 2 - L / 2, 3.32, .165, .56, .03, 0xf2efe6, 1); k.box("plain", a + .25, b - .25, 4.05, 4.2, -.3, .02, 0x5b4636, 0)
        dx = b - 1.65; k.box("plain", a + .25, dx - .1, -.7, .55, -.25, .04, lin(c, .9), 0); shopwin(k, a + .25, dx - .1, .55, 3.05, -.06, dk, 3, None, .06); door(k, dx, 1.05, 2.3, -.12, dk, True, y=.05); k.box("plain", dx - .1, b - .25, 2.36, 3.05, -.2, -.06, dk, 0); k.box("plain", dx - .1, b - .25, -.7, .05, -.5, .03, 0x77746c, 0); k.box("plain", b - .5, b - .25, .0, 2.36, -.2, -.06, dk, 0); k.pic("sign", "open", a + .5, a + .85, 1.6, 2.1, -.03)
        if aw: k.quad("plain", (a + .2, 2.55, .95), (b - .2, 2.55, .95), (b - .2, 3.1, .1), (a + .2, 3.1, .1), aw); k.quad("plain", (b - .2, 2.53, .94), (a + .2, 2.53, .94), (a + .2, 3.08, .09), (b - .2, 3.08, .09), lin(aw, .5)); k.quad("plain", (a + .2, 2.35, .95), (b - .2, 2.35, .95), (b - .2, 2.55, .95), (a + .2, 2.55, .95), aw)
        col = (0xb9925c, 0xdfe3e4)[aw is None]; interior(k, a + .25, b - .25, 3.05, -.3, 2.8, col, 0x6b5a4a, 0xd8d4c8, [((a * 2 + b) / 3, 2.9, -1.5, 0xffe9cc if aw else 0xf2f6ff, 22), ((a + 2 * b) / 3, 2.9, -1.5, 0xffe9cc if aw else 0xf2f6ff, 22)], lambda k, a=a, b=b, aw=aw: [k.box("room", a + .7 + i * 1.7, a + 1.7 + i * 1.7, .1, .95, -1.9, -1.3, 0x7a5638 if aw else 0xc8ccce, 0, True) for i in range(4)] + [k.box("room", a + .5 + i * .8, a + 1.1 + i * .8, 1.3 + j * .5, 1.65 + j * .5, -3.05, -3.0, R.choice((0x2c4a66, 0x8a3a2c, 0xd9d2c0, 0x3c5a44)), 0) for i in range(8) for j in range(2)])

# ------------------------------------------------------------------------------------------------ the glass-fronted block at the south-east corner of College: College front (n), Spadina front (w, not on the picture), and the black brick house beside it (530)
CONC, BLK = 0xa89c88, 0x17191b
def glazed(k, a, b, y0, y1, n, bars=(), z=-.12, col=0x4a5a62):
    k.box("plain", a, b, y0 - .06, y0 + .04, z - .06, z + .1, BLK, 0); k.box("plain", a, b, y1 - .05, y1 + .06, z - .06, z + .1, BLK, 0); ys = [y0, *bars, y1]
    for i in range(n):
        p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        for c, d in zip(ys, ys[1:]): k.quad("pane", (p, c, z), (q, c, z), (q, d, z), (p, d, z), lin(col, .8 + R.random() * .45), UV["white"] if R.random() < .7 else UV["room"])
    [k.box("plain", a + (b - a) * i / n - .035, a + (b - a) * i / n + .035, y0, y1, z - .04, z + .11, BLK, 0) for i in range(n + 1)]; [k.box("plain", a, b, y - .035, y + .035, z - .04, z + .09, BLK, 0) for y in bars]
def lean(k, a, b, y, n, h=1.15, o=.62):                                                                       # parapet of metal panels that leans out over the street
    for i in range(n): p, q = a + (b - a) * i / n + .015, a + (b - a) * (i + 1) / n - .015; c = lin(0x77787a, .85 + R.random() * .3); k.quad("plain", (p, y, .1), (q, y, .1), (q, y + h, .1 + o), (p, y + h, .1 + o), c); k.quad("plain", (q, y, .06), (p, y, .06), (p, y + h, .06 + o), (q, y + h, .06 + o), lin(0x55565a)); k.quad("plain", (p, y + h, .1 + o), (q, y + h, .1 + o), (q, y + h, .06 + o), (p, y + h, .06 + o), c)
def disc(k, x, y, r, z, col, n=28):
    w0 = UV["white"]; P = lambda t, q=r: (x + math.sin(t) * q, y + math.cos(t) * q, z)
    for i in range(0, n, 2): a, b, c = (math.tau * (i + j) / n for j in (0, 1, 2)); k.quad("sign", (x, y, z), P(c), P(b), P(a), col, w0)
def shopf(k, a, b, name, sign, ink, font, size, T=2.95, top=3.62, dr=1, wall=0xd9d2c2, n=3, frame=BLK, lamp=0xfff0d8, cap=None, stuff=None):
    """one plain shop: name board, window, door at the right (dr = 1) or left end, lit room"""
    w = b - a; k.box("plain", a + .06, b - .06, T, top, -.12, .2, sign, .012); k.text("sign", name, FONT(font), ((a + b) / 2,), (T + top) / 2 - size * .34, .205, size, .025, ink, 1); d0 = b - 1.25 if dr else a + .2; p, q = (a + .1, b - 1.35) if dr else (a + 1.35, b - .1); k.box("plain", p, q, -.7, .5, -.2, .03, lin(frame, 1.6), 0); shopwin(k, p, q, .5, T, -.07, frame, n, None, .055); door(k, d0, 1.05, 2.3, -.12, frame, True, y=.05); k.box("plain", d0 - .1, d0 + 1.15, 2.36, T, -.2, -.06, frame, 0); k.box("plain", d0 - .1, d0 + 1.15, -.7, .05, -.5, .03, 0x77746c, 0); k.pic("sign", "open", p + .15, p + .42, 1.75, 2.13, -.035); q - p > 1.6 and k.pic("sign", R.choice(("menu", "food", "stick1")), q - .75, q - .2, 1.1, 1.95, -.035); [k.box("plain", c, d, -.7, top, -.32, .02, lin(frame, 1.3), 0) for c, d in ((a - .04, a + .12), (b - .12, b + .04))]; [k.box("plain", c, d, 0, T, -.2, -.06, frame, 0) for c, d in ((d0 - .12, d0), (d0 + 1.05, d0 + 1.2))]
    interior(k, a + .1, b - .1, T, -.3, 2.9, wall, 0x6f6458, 0xe2ded4, [(a + w * t, T - .15, -1.6, lamp, 20) for t in (.3, .7)], lambda k: (k.box("room", a + .5, b - 1.7, .1, 1.05, -2.6, -2.1, lin(sign, 1.2), 0, True), [k.box("room", a + .4 + i * .95, a + 1.2 + i * .95, 1.75, 2.35, -3.12, -3.08, R.choice((0xe9dcc0, sign, 0xc9b48c)), 0) for i in range(int((w - .8) / .95))], stuff and stuff(k)))
def b520n(k, w, H):
    T, U = 3.35, 7.35; c0 = 13.55; k.box("plain", 0, .42, -.7, U + .5, -.4, .14, CONC, .015); k.box("plain", 0, c0, U, U + .5, -.4, .12, 0x4d4e50, .015); lean(k, .1, c0, U + .5, 6); k.quad("plain", (0, U + .5, -.4), (c0, U + .5, -.4), (c0, U + .5, .12), (0, U + .5, .12), 0x55565a)
    glazed(k, .42, c0, T + .35, U, 11, (6.05,)); k.box("plain", .42, c0, T, T + .34, -.25, .1, 0x232527, .01)
    # corner pier with the round sign
    k.wall("plain", c0, w + .1, -.7, H, .1, [], CONC, .1); [k.box("plain", c0, w, y - .008, y + .008, .1, .107, lin(CONC, .6), 0) for y in (2.4, 4.6, 6.8)]; k.box("plain", c0, w, -.7, .3, .0, .16, 0x6b655a, .01); k.quad("plain", (c0, -.7, -.3), (c0, -.7, .1), (c0, H, .1), (c0, H, -.3), CONC); k.box("plain", c0 - .02, w + .16, H - .02, H + .14, -.4, .16, 0x6b675e, .015)
    m = (c0 + w) / 2; k.tube("plain", (m, 6.15, .1), (m, 6.15, .3), .93, 0x2e2f31, 28); disc(k, m, 6.15, .95, .302, 0xf4efe4); disc(k, m, 6.15, .84, .308, 0xd9691f); k.box("sign", m - .8, m + .8, 5.88, 6.42, .3, .312, 0xf4efe4, 0) if False else None; k.text("sign", "BK", FONT("Fredoka"), (m,), 5.78, .312, 1.0, .03, 0xf8f3ea, 2)
    # Burger King: letters on the beam, dark glass front, doors
    a, b = 7.35, c0; k.text("sign", "BURGER KING", FONT("ArchivoBlack"), a + .35, T + .42, .16, .74, .1, 0xf6f6f2, 2); k.box("plain", a, b, T + .33, T + .42, .02, .24, 0x232527, 0); k.box("plain", a, b, -.7, .28, -.2, .04, 0x504b45, 0); d = b - 2.35; shopwin(k, a, d - .05, .28, T, -.07, BLK, 3, 2.45, .06); [door(k, d + i * 1.1, 1.06, 2.4, -.12, BLK, True, y=.05) for i in range(2)]; k.box("plain", d - .05, b, 2.46, 2.56, -.2, -.04, BLK, 0); k.box("plain", d + 2.14, b + .03, 0, T, -.32, -.04, BLK, 0); k.box("plain", a - .06, a + .06, 0, T, -.32, -.04, BLK, 0); shopwin(k, d - .05, b, 2.56, T, -.07, BLK, 2, None, .05); k.box("plain", d - .05, b, -.7, .05, -.5, .05, 0x77746c, 0); k.pic("sign", "food", a + .3, a + 1.2, .9, 2.0, -.035); k.pic("sign", "open", d - .5, d - .2, 1.5, 1.95, -.035)
    def room(k):
        k.box("room", a + .4, b - 2.6, .1, 1.1, -4.4, -3.7, 0x6b3a22, 0, True); [k.box("room", a + .3 + i * 1.15, a + 1.35 + i * 1.15, 2.05, 2.75, -4.72, -4.66, c, 0) for i, c in enumerate((0x3a1c12, 0xd98a34, 0x3a1c12, 0xb8402a, 0x3a1c12))]
        for i in range(3): x = a + .9 + i * 1.7; k.box("room", x - .4, x + .4, .72, .77, -1.7, -1.0, 0xc49a62, 0, True); [k.box("room", x + s * .62 - .2, x + s * .62 + .2, .42, .5, -1.6, -1.1, 0xb3401f, 0, True) for s in (-1, 1)]; [k.box("room", x + s * .8 - .03, x + s * .8 + .03, .5, 1.05, -1.6, -1.1, 0xb3401f, 0, True) for s in (-1, 1)]
    interior(k, a, b, T, -.3, 4.4, 0xc78a4a, 0x7a6a5c, 0xe4ddd0, [(a + 1.4, 3.2, q, 0xffe6bc, 24) for q in (-1.4, -3.4)] + [(b - 1.6, 3.2, q, 0xffe6bc, 24) for q in (-1.4, -3.4)], room)
    # cream take-out hatch, the green shop, the grill 
    k.box("plain", 6.1, 7.3, -.7, 2.95, -.1, .34, 0xcdbd8e, .02); k.box("plain", 6.02, 7.38, 2.95, 3.12, -.1, .42, 0xbfae7e, .015); k.box("plain", 6.3, 7.1, 1.05, 2.3, .33, .36, 0xe8e2cc, .008); k.quad("pane", (6.36, 1.1, .365), (7.04, 1.1, .365), (7.04, 2.24, .365), (6.36, 2.24, .365), 0x6a7478, UV["room"]); k.box("plain", 6.25, 7.15, .96, 1.05, .3, .5, 0xe8e2cc, .01); k.pic("sign", "stick2", 6.45, 6.95, .3, .88, .345); k.quad("plain", (6.1, 2.95, -.25), (7.35, 2.95, -.25), (7.35, T, -.25), (6.1, T, -.25), BLK)
    shopf(k, 3.75, 6.08, "MR. SUB", 0x14623c, 0xf2f3ea, "Montserrat", .4, 2.7, 3.35, 0, 0xdcd8c4, 1, cap=.74); shopf(k, .42, 3.72, "GoGrill", 0x26282b, 0xf4f2ee, "Fredoka", .62, 2.6, 3.45, 1, 0xb98c62, 2, cap=.6); k.quad("sign", (.6, 2.66, .206), (3.5, 2.66, .206), (3.5, 2.74, .206), (.6, 2.74, .206), 0xc4242a, UV["white"])
def b520w(k, w, H):
    U = 7.35; c0 = 2.15; T = 3.35; k.wall("plain", -.1, c0, -.7, H, .1, [], CONC, .1); [k.box("plain", 0, c0, y - .008, y + .008, .1, .107, lin(CONC, .6), 0) for y in (2.4, 4.6, 6.8)]; k.box("plain", 0, c0, -.7, .3, .0, .16, 0x6b655a, .01); k.quad("plain", (c0, -.7, .1), (c0, -.7, -.3), (c0, H, -.3), (c0, H, .1), CONC); k.box("plain", -.16, c0 + .02, H - .02, H + .14, -.4, .16, 0x6b675e, .015)
    e = 9.6; glazed(k, c0, e, .32, T, 6, (2.45,), -.12, 0x59666a); glazed(k, c0, e, T + .35, U, 6, (6.05,)); k.box("plain", c0, e, T, T + .34, -.25, .1, 0x232527, .01); k.box("plain", c0, e, -.7, .3, -.2, .05, 0x504b45, 0); k.text("sign", "BURGER KING", FONT("ArchivoBlack"), c0 + .9, T + .42, .12, .74, .1, 0xf6f6f2, 2)
    k.wall("plain", e, w, T + .3, U + .1, 0, [(e + .5 + i * 3.2, e + 3.1 + i * 3.2, 4.75, 6.6) for i in range(8)], CONC, .2, lin(CONC, .8))
    for i in range(8): a = e + .5 + i * 3.2; b = a + 2.6; k.window(a, b, 4.75, 6.6, -.16, 0x2b2d2f, [R.choice((["curtain", "room"], ["blinds", "blinds"], ["room", "curtain3"], ["shade", "shade"]))][0], .34, (), .055, 0); k.box("plain", a - .08, b + .08, 4.64, 4.75, -.1, .08, lin(CONC, .85), .01)
    [k.box("plain", e + .2 + i * 6.4 - .14, e + .2 + i * 6.4 + .14, -.7, U + .1, -.05, .1, lin(CONC, .92), .012) for i in range(5)]; k.box("plain", c0, w, U, U + .5, -.4, .12, 0x4d4e50, .015); lean(k, c0, w - .05, U + .5, 12); k.quad("plain", (c0, U + .5, -.4), (w, U + .5, -.4), (w, U + .5, .12), (c0, U + .5, .12), 0x55565a)
    for i, q in enumerate((("Graination", 0x2f3a33, 0xf0e8d2, "Poppins", .56, .58), ("Qin's Garden", 0x8c2420, 0xf0cf72, "Lobster", .66, .4), ("POPEYES", 0xc8571c, 0xf8f2e8, "AlfaSlabOne", .58, .74), ("Korean Grill House", 0x2a2220, 0xe9b648, "Oswald", .6, .4))):
        a = e + .34 + i * 6.4; shopf(k, a, a + 6.12 if i < 3 else w - .02, q[0], q[1], q[2], q[3], q[4], 2.9, 3.72, i % 2, (0xd8cdb4, 0xc99a62, 0xe0b080, 0x8a6244)[i], 3, cap=q[5])
def b530(k, w, H):
    bk = 0x2b2b2d; HO = [(.55, 1.45, 4.35, 5.65), (2.3, 3.2, 4.35, 5.65), (4.75, 5.75, 4.35, 5.75), (6.7, 7.7, 4.35, 5.75)]; k.wear = .12; k.wall("brick", 0, w, 3.5, H - .1, 0, HO, bk, .2, lin(bk, .8), "brick"); k.wear = 0; k.box("plain", -.01, w + .01, H - .12, H + .06, -.3, .1, 0x1d1e20, .015)
    for a, b, c, d in HO: k.window(a, b, c, d, -.18, 0xcfcdc6, [R.choice(("blinds", "shade", "curtain"))], .45, (), .06); sill(k, a, b, c, 0x55555a)
    k.box("plain", w - .22, w, -.7, 3.5, -.3, .1, CONC, .015); k.box("plain", 0, .2, -.7, 3.5, -.3, .1, 0x3a3a3c, .015); k.box("plain", 3.35, 3.6, -.7, 3.5, -.3, .1, 0x3a3a3c, .015); k.box("plain", 0, w, 3.38, 3.52, -.3, .12, 0x1d1e20, 0)
    shopf(k, 3.6, w - .22, "UNLIMITED PHONE", 0x187a56, 0xf4f6f0, "Montserrat", .42, 2.6, 3.38, 0, 0xe6ecec, 3, 0x9ea3a5, 0xf2f7ff, cap=.7); shopf(k, .2, 3.35, "SHAWARMA", 0x9a1f1e, 0xf8e9c4, "Anton", .52, 2.65, 3.38, 1, 0xd2a468, 1, cap=.47)
    k.tube("plain", (.42, 4.0, .05), (.42, 4.0, 1.5), .025, 0x222222, 6); k.box("plain", .37, .47, 3.05, 3.9, .3, 1.5, 0x8d1c1c, .01); w0 = UV["white"]
    for s, x in ((1, .475), (-1, .365)): z0, z1 = (1.46, .34) if s > 0 else (.34, 1.46); [k.quad("sign", (x, c, z0), (x, c, z1), (x, d, z1), (x, d, z0), q, w0) for c, d, q in ((3.08, 3.45, 0xe9e4da), (3.47, 3.87, 0xb3261f))]
    k.box("plain", 4.2, 4.85, .02, 1.15, .75, .8, 0x8c1f22, .01); k.pic("sign", "food", 4.24, 4.81, .1, 1.1, .805)

B += [("421", 28.0, 7.28, 7.9), ("425", 35.28, 8.74, 7.9), ("474e", 50, 16.32, 8.3), ("474n", 72, 20.85, 8.3), ("500s", 100, 30.16, 10.1), ("500e", 136, 18.87, 10.1), ("600", 170, 17.33, 8.8), ("600f", 200, 17.33, 8.8), ("510s", 230, 31.69, 14.4), ("510w", 270, 33.91, 14.4), ("520n", 310, 15.72, 8.5), ("520w", 330, 35.24, 8.5), ("530", 370, 8.33, 6.9)]
JOBS = [q for q in zip(B, (b409, b407, b405, b403, b401, b421, b425, b474e, b474n, b500s, b500e, b600, b600f, b510s, b510w, b520n, b520w, b530)) if not ONLY or q[0][0] in ONLY]; B = [q[0] for q in JOBS]
for (n, x, w, H), fn in JOBS: R.seed(int(''.join(c for c in n if c.isdigit()))); k = KITS[n] = Kit(); k.x = x; k.uv = UV; fn(k, w, H)

# ================================================================ materials for baking and previews
def emat(name, build): m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); t.links.new(build(t.nodes, t.links), o.inputs[0]); return m
img = bpy.data.images.load(str(W / "atlas.png"))
def bsdf(rough, tex=False, metal=0., scale=None, glow=0.):
    def f(N, L):
        b = N.new("ShaderNodeBsdfPrincipled"); b.inputs["Roughness"].default_value = rough; c = N.new("ShaderNodeVertexColor"); c.layer_name = "Col"; q = c.outputs[0]
        if tex: t = N.new("ShaderNodeTexImage"); t.image = img; m = N.new("ShaderNodeMix"); m.data_type = "RGBA"; m.blend_type = "MULTIPLY"; m.inputs[0].default_value = 1; L.new(q, m.inputs[6]); L.new(t.outputs[0], m.inputs[7]); q = m.outputs[2]
        if scale: t = N.new("ShaderNodeTexBrick"); u = N.new("ShaderNodeUVMap"); L.new(u.outputs[0], t.inputs[0]); t.inputs["Scale"].default_value = 1; t.inputs["Brick Width"].default_value = .215; t.inputs["Row Height"].default_value = .075; t.inputs["Mortar Size"].default_value = .006; t.inputs["Color1"].default_value = (1, 1, 1, 1); t.inputs["Color2"].default_value = (.72, .72, .72, 1); t.inputs["Mortar"].default_value = (.5, .47, .45, 1); m = N.new("ShaderNodeMix"); m.data_type = "RGBA"; m.blend_type = "MULTIPLY"; m.inputs[0].default_value = 1; L.new(q, m.inputs[6]); L.new(t.outputs[0], m.inputs[7]); q = m.outputs[2]
        L.new(q, b.inputs["Base Color"]); return b.outputs[0]
    return f
def glassm(N, L): m = N.new("ShaderNodeMixShader"); m.inputs[0].default_value = .14; a = N.new("ShaderNodeBsdfTransparent"); g = N.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = .02; L.new(a.outputs[0], m.inputs[1]); L.new(g.outputs[0], m.inputs[2]); return m.outputs[0]
MATS = dict(plain=emat("plain", bsdf(.6)), brick=emat("brick", bsdf(.8, scale=1)), bred=emat("bred", bsdf(.85, scale=1)), sign=emat("sign", bsdf(.45, True)), pane=emat("pane", bsdf(.08, True)), room=emat("room", bsdf(.7)), glass=emat("glass", glassm))
OBJ = {}
for n, x, w, H in B:
    for m, p in KITS[n].parts.items():
        if p["f"]: OBJ[n, m] = finish(f"{n}_{m}", p, MATS[m])
tris = {m: sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for (a, b), o in OBJ.items() if b == m) for m in MATS}; print("triangles", tris, sum(tris.values()))
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.render.threads_mode = "FIXED"; sc.render.threads = 3; sc.cycles.use_denoising = True
wd = sc.world = bpy.data.worlds.new("w"); wd.use_nodes = True; bg = wd.node_tree.nodes["Background"] if "Background" in wd.node_tree.nodes else wd.node_tree.nodes.new("ShaderNodeBackground"); bg.inputs[0].default_value = (.62, .74, .95, 1); bg.inputs[1].default_value = .8
for i, (x, y, z, c, e) in enumerate(LAMPS): l = bpy.data.lights.new(f"l{i}", "POINT"); l.energy = e * 1.0; l.color = lin(c); l.shadow_soft_size = .12; o = bpy.data.objects.new(f"l{i}", l); o.location = (x, -(z + .02), y - .13); bpy.context.collection.objects.link(o)
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3.2; sun.angle = .01; so = bpy.data.objects.new("sun", sun); so.rotation_euler = (math.radians(48), 0, math.radians(-38)); bpy.context.collection.objects.link(so)
def camera(ortho, loc, rot, res, name, spp):
    c = bpy.data.cameras.new("c"); o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = rot; sc.camera = o; c.clip_end = 200
    if ortho: c.type = "ORTHO"; c.ortho_scale = ortho
    else: c.lens = 26
    sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = spp; sc.render.filepath = str(W / name); sc.render.image_settings.file_format = "PNG"; bpy.ops.render.render(write_still=True)
if __name__ == "__main__":
    if PREVIEW:
        g = bpy.data.meshes.new("g"); g.from_pydata([(-20, .3, 0), (50, .3, 0), (50, -40, 0), (-20, -40, 0)], [], [(0, 3, 2, 1)]); go = bpy.data.objects.new("g", g); bpy.context.collection.objects.link(go)
        sc.view_settings.view_transform = "AgX"; sc.render.resolution_percentage = 100; c = (min(b[1] for b in B) + max(b[1] + b[2] for b in B)) / 2; cam = [a[4:].split(",") for a in sys.argv if a.startswith("cam=")]; cam and camera(0, (c + float(cam[0][0]), float(cam[0][1]), float(cam[0][2])), (math.radians(float(cam[0][3])), 0, math.radians(float(cam[0][4]))), (1000, 1100), "prev0.png", 12); not cam and camera(0, (c, -13.5, 2.6), (math.radians(97), 0, 0), (1400, 800), "prev0.png", 16)
    else: import export; [export.run(globals(), q) for q in B]
