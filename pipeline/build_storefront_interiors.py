"""Path-traced shop interiors (Blender/Cycles, all geometry generated here) -> public/data/storefronts/interiors.jpg (room faces) and cutouts.webp (alpha layers).
Run with a Python that has bpy:  python build_storefront_interiors.py <workdir> [name ...]     then with no bpy:  python3 build_storefront_interiors.py --pack <workdir>
Room 6 x 8 x 3.4 m. Face sheet 1024x512 per shop: back 512x288 @0,0; ceiling|floor 256x224 @0,288 (floor first); left 512x256 @512,0; right @512,256. Cutouts 1024x512: window display (6 x 2.4 m) 1024x320, middle of the room 1024x192. sqrt-encoded."""
import sys, math, random
from pathlib import Path
import numpy as np
NAMES = ['restaurant', 'cafe', 'bar', 'grocery', 'clothing', 'salon', 'pharmacy', 'office', 'gift', 'fastfood', 'gallery', 'gym']
W, D, H = 6., 8., 3.4
if sys.argv[1] == "--pack":
    from PIL import Image
    w = Path(sys.argv[2]); out = Path(__file__).resolve().parent.parent / "public/data/storefronts"; n = len(NAMES); A = Image.new("RGB", (2048, 512 * (n // 2))); C = Image.new("RGBA", (2048, 512 * (n // 2)))
    for i, k in enumerate(NAMES):
        o = (i % 2 * 1024, i // 2 * 512); g = lambda f, s: Image.open(w / f"{k}_{f}.png").resize(s, Image.LANCZOS)
        for f, s, p in (("back", (512, 288), (0, 0)), ("floor", (256, 224), (0, 288)), ("ceil", (256, 224), (256, 288)), ("left", (512, 256), (512, 0)), ("right", (512, 256), (512, 256))): A.paste(g(f, s).convert("RGB"), (o[0] + p[0], o[1] + p[1]))
        q = np.asarray(g("left", (128, 64)).convert("RGB")) / 255.; e = min(1.5, max(.7, (.3 / (q ** 2).mean()) ** .5)) * (.8 if k == 'bar' else 1); box = (*o, o[0] + 1024, o[1] + 512); A.paste(A.crop(box).point(lambda v: min(255, int(v * e + .5))), box[:2])          # even exposure
        C.paste(g("disp", (1024, 320)), o); C.paste(g("mid", (1024, 192)), (o[0], o[1] + 320))
    A.save(out / "interiors.jpg", quality=84); C.save(out / "cutouts.webp", quality=80, alpha_quality=85); print([(p, (out / p).stat().st_size) for p in ("interiors.jpg", "cutouts.webp")]); sys.exit()
import bpy
wd = Path(sys.argv[1]); wd.mkdir(exist_ok=True); S = bpy.context.scene; R = random.Random(1); MAT = {}
def mat(c, rough=.6, metal=0, em=0, tex=None):
    k = (tuple(round(v, 3) for v in c), rough, metal, em, tex)
    if k in MAT: return MAT[k]
    m = bpy.data.materials.new("m"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if em: b.inputs["Emission Color"].default_value = (*c, 1); b.inputs["Emission Strength"].default_value = em
    if tex:
        N, L = m.node_tree.nodes, m.node_tree.links; co = N.new("ShaderNodeTexCoord"); r = N.new("ShaderNodeValToRGB"); d = tuple(v * .55 for v in c)
        if tex == "wood": mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.2, 9, 9); t = N.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = 2.5; L.new(co.outputs["Object"], mp.inputs[0]); L.new(mp.outputs[0], t.inputs["Vector"]); f = t.outputs[0]
        else: t = N.new("ShaderNodeTexBrick"); t.inputs["Scale"].default_value = 1; t.inputs["Brick Width"].default_value = .24 if tex == "brick" else .6; t.inputs["Row Height"].default_value = .08 if tex == "brick" else .6; t.inputs["Mortar Size"].default_value = .008; t.inputs["Color1"].default_value = (*c, 1); t.inputs["Color2"].default_value = (*[v * .75 for v in c], 1); t.inputs["Mortar"].default_value = (*[v * .5 + .05 for v in c], 1); mp = N.new("ShaderNodeMapping"); L.new(co.outputs["Object"], mp.inputs[0]); L.new(mp.outputs[0], t.inputs["Vector"])
        if tex == "brick": sp = N.new("ShaderNodeSeparateXYZ"); ad = N.new("ShaderNodeMath"); cb = N.new("ShaderNodeCombineXYZ"); L.new(co.outputs["Object"], sp.inputs[0]); L.new(sp.outputs[0], ad.inputs[0]); L.new(sp.outputs[1], ad.inputs[1]); L.new(ad.outputs[0], cb.inputs[0]); L.new(sp.outputs[2], cb.inputs[1]); L.new(cb.outputs[0], mp.inputs[0])
        if tex != "wood": L.new(t.outputs["Color"], b.inputs["Base Color"]); f = None
        if f: r.color_ramp.elements[0].color = (*d, 1); r.color_ramp.elements[1].color = (*c, 1); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .65; L.new(f, r.inputs[0]); L.new(r.outputs[0], b.inputs["Base Color"])
    MAT[k] = m; return m
LAYER = "shell"; OBJ = []
class Mesh:                                                                      # many boxes in one object, per-face material
    def __init__(s): s.v, s.f, s.m, s.ms = [], [], [], []
    def box(s, x, y, z, w, d, h, m):
        o = len(s.v); s.v += [(x + a * w / 2, y + b * d / 2, z + c * h) for c in (0, 1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; s.f += [tuple(o + i for i in q) for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
        if m not in s.ms: s.ms.append(m)
        s.m += [s.ms.index(m)] * 6
    def lathe(s, x, y, z, prof, m, n=12, sx=1, sy=1):
        o = len(s.v)
        for r, h in prof: s.v += [(x + math.cos(i / n * 6.2832) * r * sx, y + math.sin(i / n * 6.2832) * r * sy, z + h) for i in range(n)]
        if m not in s.ms: s.ms.append(m)
        for j in range(len(prof) - 1): s.f += [(o + j * n + i, o + j * n + (i + 1) % n, o + (j + 1) * n + (i + 1) % n, o + (j + 1) * n + i) for i in range(n)]
        s.m += [s.ms.index(m)] * (n * (len(prof) - 1))
    def done(s):
        me = bpy.data.meshes.new("x"); me.from_pydata(s.v, [], s.f); [me.materials.append(m) for m in s.ms]; me.polygons.foreach_set("material_index", s.m); o = bpy.data.objects.new("x", me); S.collection.objects.link(o); OBJ.append((o, LAYER)); return o
B = None
box = lambda *a: B.box(*a); lathe = lambda *a, **k: B.lathe(*a, **k); hsv = lambda h, s, v: __import__("colorsys").hsv_to_rgb(h % 1, s, v)
WOOD, DARK, PALE = (.36, .19, .09), (.10, .055, .035), (.62, .44, .27); BLK, WHT, STL = (.02, .02, .022), (.8, .79, .76), (.55, .56, .58)
def goods():                                                                       # stock colours: mostly muted, some black / off-white, few bright accents
    q = R.random(); h = R.choice([.02, .06, .09, .12, .3, .42, .56, .6, .64, .93]) + R.random() * .03
    return mat(hsv(h, R.uniform(.12, .5), R.uniform(.08, .42)) if q < .68 else (R.choice([.03, .06, .55, .68]),) * 3 if q < .9 else hsv(h, R.uniform(.7, .9), R.uniform(.4, .75)), .45)
def bottle(x, y, z, s=1): m = mat(R.choice([(.03, .1, .03), (.25, .1, .02), (.5, .5, .48), (.3, .02, .02), (.05, .12, .2), (.6, .42, .12)]), .12); lathe(x, y, z, [(.001, 0), (.036 * s, 0), (.036 * s, .17 * s), (.013 * s, .23 * s), (.013 * s, .29 * s), (.001, .29 * s)], m, 10)
def shelf(x, y, w, d, h, rot, n, c, fill, back=True, z0=.1):                      # rot 0 faces -y, 1 faces +x (left wall), 2 faces -x (right wall)
    t = lambda a, b, dw, dd: (x + a, y + b, dw, dd) if rot == 0 else (x - b * (1 if rot == 1 else -1), y + a, dd, dw)
    def bx(a, b, z, dw, dd, dh, m): X, Y, ww, dd2 = t(a, b, dw, dd); box(X, Y, z, ww, dd2, dh, m)
    m = mat(c, .5, 0, 0, "wood") if c[0] < .7 and c != STL else mat(c, .4)
    if back: bx(0, d / 2 - .01, 0, w, .02, h, m)
    for a in (-w / 2, w / 2): bx(a, 0, 0, .03, d, h, m)
    for i in range(n + 1):
        z = z0 + (h - z0) * i / n; bx(0, 0, z - .03, w, d, .03, m)
        if i == n: break
        gap = (h - z0) / n - .05; a = -w / 2 + .05
        while a < w / 2 - .07:
            if fill == "box": g = goods(); bw = R.uniform(.06, .2); bh = min(gap, R.uniform(.12, .32)); k = R.randint(2, 6); [bx(a + bw / 2 + j * (bw + .005), -.06, z, bw, d * .6, bh, g) for j in range(k) if a + (j + 1) * bw < w / 2 - .03]; a += k * (bw + .005) + R.choice([.01, .02, .02, .12])
            elif fill == "book": g = goods() if R.random() < .7 or "g" not in dir() else g; bw = R.uniform(.02, .05); bx(a + bw / 2, 0, z, bw, .2, min(gap, R.uniform(.18, .29)), g); a += bw + .001
            elif fill == "bottle": X, Y, _, _ = t(a + .05, -.02, 0, 0); bottle(X, Y, z, min(1.05, gap / .3)); a += .1
            elif fill == "fruit": g = mat(hsv(R.choice([.0, .06, .1, .14, .27, .33, .8]), .85, .6), .4); X, Y, _, _ = t(a + .16, -.02, 0, 0); [lathe(X + R.uniform(-.13, .13), Y + R.uniform(-.13, .13), z + R.uniform(0, .1), [(.001, 0), (.036, .015), (.04, .04), (.03, .07), (.001, .08)], g, 7) for _ in range(26)]; a += .36
            elif fill == "fold": g = goods(); [bx(a + .14, -.03, z + j * .035, .25, .3, .03, g) for j in range(R.randint(2, 6))]; a += .32
            else: a += .3 + R.random() * .5; q = R.random(); g = goods(); X, Y, _, _ = t(a, 0, 0, 0); lathe(X, Y, z, [(.001, 0), (.05 + .04 * q, 0), (.07 + .05 * q, .1), (.03, .16 + .08 * q), (.05, .2 + .08 * q)], g, 12)
def rail(x, y, w, rot=0, h=1.55):                                                 # clothes rail
    m = mat(BLK, .3, 1); t = (lambda a, b: (x + a, y + b)) if rot == 0 else (lambda a, b: (x + b, y + a))
    for a in (-w / 2, w / 2): X, Y = t(a, 0); box(X, Y, 0, .03, .03, h, m)
    box(x, y, h, w if rot == 0 else .03, .03 if rot == 0 else w, .03, m); a = -w / 2 + .06; g = goods()
    while a < w / 2 - .05:
        if R.random() < .3: g = goods()
        X, Y = t(a, 0); L = R.uniform(.65, 1.05); k = .035; box(X, Y, h - L - .05, k if rot == 0 else .42, .42 if rot == 0 else k, L, g); a += R.uniform(.05, .075)
def mannequin(x, y, z=0, dress=None):
    sk = mat(R.choice([(.75, .72, .68), (.05, .05, .055)]), .35); c = goods(); c2 = goods(); e = lambda zz, pr, m, sx=1, sy=.62, xx=0: lathe(x + xx, y, z + zz, pr, m, 14, sx, sy); lathe(x, y, z, [(.18, 0), (.18, .02), (.001, .02)], mat(STL, .3, 1), 16)
    if R.random() < .5: e(.55, [(.27, 0), (.24, .25), (.17, .5), (.19, .72), (.2, .82), (.07, .9)], c)
    else:
        for s in (-.085, .085): e(.05, [(.045, 0), (.06, .35), (.085, .75), (.09, .88)], c2, 1, .9, s)
        e(.86, [(.18, 0), (.17, .15), (.2, .42), (.2, .52), (.07, .6)], c)
    for s in (-.24, .24): e(.85, [(.03, 0), (.04, .25), (.05, .5), (.03, .58)], c if R.random() < .7 else sk, 1, .9, s)
    e(1.44, [(.05, 0), (.045, .08)], sk); e(1.52, [(.001, 0), (.075, .04), (.1, .13), (.085, .22), (.001, .27)], sk, .85, 1)
def table(x, y, c=WOOD, chairs=2, z=.74, sz=.72):
    m = mat(c, .35, 0, 0, "wood"); k = mat(BLK, .4, .6); box(x, y, z - .04, sz, sz, .04, m); box(x, y, 0, .07, .07, z, k); box(x, y, 0, .45, .45, .02, k); cc = mat(R.choice([DARK, PALE, BLK, (.35, .06, .04)]), .5)
    for s in (-1, 1)[:chairs]:
        cx = x + s * (sz / 2 + .22); box(cx, y, .43, .4, .4, .04, cc); box(cx + s * .19, y, .45, .03, .38, .42, cc); [box(cx + a, y + b, 0, .03, .03, .43, cc) for a in (-.17, .17) for b in (-.17, .17)]
    for _ in range(2): lathe(x + R.uniform(-.22, .22), y + R.uniform(-.2, .2), z, [(.03, 0), (.035, .1)], mat((.8, .8, .8), .1), 10)
    lathe(x, y, z, [(.03, 0), (.025, .07), (.012, .1), (.001, .1)], mat((1, .55, .2), .4, 0, 4), 8)
def pendant(x, y, z=2.1, c=BLK, e=14, col=(1, .72, .42)): m = mat(c, .4, .4); box(x, y, z + .2, .008, .008, H - z - .2, m); lathe(x, y, z, [(.16, 0), (.15, .05), (.05, .17), (.02, .22)], m, 20); lathe(x, y, z - .01, [(.001, -.04), (.06, -.02), (.06, .03)], mat(col, .5, 0, e), 12)
def plant(x, y, z=0, s=1):
    lathe(x, y, z, [(.001, 0), (.11 * s, 0), (.15 * s, .26 * s), (.13 * s, .27 * s)], mat(R.choice([WHT, (.5, .22, .12), (.12, .12, .13)]), .6), 14); g = mat((.05, R.uniform(.14, .26), .04), .5)
    for _ in range(int(70)): a = R.random() * 6.28; r = R.random() ** .6 * .36 * s; h = R.uniform(.3, 1.) * s; X, Y, Z = x + math.cos(a) * r, y + math.sin(a) * r, z + .2 * s + h; o = len(B.v); l = .16 * s; dx, dy = math.cos(a), math.sin(a); B.v += [(X - dx * l, Y - dy * l, Z - .05), (X - dy * .035 * s, Y + dx * .035 * s, Z), (X + dx * l, Y + dy * l, Z - .06), (X + dy * .035 * s, Y - dx * .035 * s, Z)]; B.f.append((o, o + 1, o + 2, o + 3)); (g in B.ms) or B.ms.append(g); B.m.append(B.ms.index(g))
def art(side, y, z, w, h):
    c = goods(); fr = mat(R.choice([BLK, WOOD, WHT]), .4); 
    if side == 0: box(y, D - .02, z, w, .03, h, fr); box(y, D - .04, z + .03, w - .06, .02, h - .06, mat(WHT, .7)); box(y, D - .055, z + h * .2, w * .6, .01, h * .6, c); box(y + w * .1, D - .062, z + h * .3, w * .25, .01, h * .3, goods())
    else: s = -1 if side == 1 else 1; x = s * (W / 2 - .02); box(x, y, z, .03, w, h, fr); box(x - s * .02, y, z + .03, .02, w - .06, h - .06, mat(WHT, .7)); box(x - s * .035, y, z + h * .2, .01, w * .6, h * .6, c); box(x - s * .042, y + w * .1, z + h * .3, .01, w * .25, h * .3, goods())
def counter(x, y, w, d=.65, h=1.05, c=WOOD, top=DARK): box(x, y, 0, w, d, h - .05, mat(c, .5, 0, 0, "wood")); box(x, y - .02, h - .05, w + .08, d + .1, .05, mat(top, .25)); box(x + w * .3, y, h, .34, .25, .28, mat(BLK, .3)); box(x + w * .3, y + .02, h + .28, .4, .04, .26, mat((.35, .5, .6), .2, 0, .8))
def panels(col=(1, .97, .92), e=7):
    for y in (1.3, 3.3, 5.3, 7.1): [box(x, y, H - .03, .6, 1.2, .03, mat(col, .5, 0, e)) for x in (-1.6, 1.6)]
def tracks(col=(1, .85, .68), e=30):
    for x in (-1.8, 1.8): box(x, D / 2, H - .1, .04, D - .6, .04, mat(BLK, .4)); [lathe(x, .8 + i * .95, H - .27, [(.001, 0), (.045, 0), (.05, .15)], mat(col, .5, 0, e), 10) for i in range(8)]
def fridge(x, y, n, rot):
    for i in range(n): shelf(*((x + i * .8, y) if rot == 0 else (x, y + i * .8)), .78, .6, 2.05, rot, 5, WHT, "bottle"); (box(x + i * .8, y - .26, 2.05, .78, .1, .16, mat((.7, .88, 1), .4, 0, 3)) if rot == 0 else box(x, y + i * .8, 2.05, .5, .78, .16, mat((.7, .88, 1), .4, 0, 3)))
def go(k):
    global LAYER, B, S; bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; MAT.clear(); OBJ.clear(); R.seed(NAMES.index(k) * 17 + 3)
    wall, floor, wt, ft, ceil = {'restaurant': ((.55, .2, .13), WOOD, "brick", "wood", (.12, .11, .10)), 'cafe': ((.72, .69, .62), PALE, None, "wood", (.75, .74, .7)), 'bar': ((.10, .13, .12), DARK, None, "wood", (.04, .04, .04)), 'grocery': ((.7, .7, .66), (.6, .6, .57), None, "tile", (.75, .75, .73)), 'clothing': ((.78, .76, .73), (.42, .4, .38), None, None, (.7, .7, .69)), 'salon': ((.72, .66, .64), (.55, .53, .5), None, "tile", (.76, .75, .73)), 'pharmacy': ((.75, .77, .77), (.68, .68, .66), None, "tile", (.8, .8, .79)), 'office': ((.62, .65, .68), (.2, .22, .25), None, None, (.78, .78, .77)), 'gift': ((.35, .42, .40), WOOD, None, "wood", (.6, .58, .54)), 'fastfood': ((.62, .12, .08), (.35, .33, .31), None, "tile", (.75, .73, .7)), 'gallery': ((.82, .82, .81), (.42, .41, .4), None, None, (.8, .8, .8)), 'gym': ((.25, .27, .3), (.06, .06, .065), None, None, (.12, .12, .13))}[k]
    LAYER = "shell"; B = Mesh(); fl = mat(floor, .35, 0, 0, ft); wm = mat(wall, .75, 0, 0, wt); box(0, D / 2, -.1, W + .2, D + .2, .1, fl); box(0, D / 2, H, W + .2, D + .2, .1, mat(ceil, .9)); box(0, D + .05, 0, W + .2, .1, H, wm)
    for x in (-W / 2 - .05, W / 2 + .05): box(x, D / 2, 0, .1, D + .2, H, wm)
    box(1.9 if k != 'bar' else -2.3, D - .01, 0, .9, .04, 2.1, mat(R.choice([WHT, DARK, WOOD]), .5)); B.done(); B = Mesh(); L = "disp mid".split()
    X = W / 2
    if k == 'restaurant':
        shelf(-.8, D - .25, 3, .35, 2.4, 0, 5, DARK, "bottle", True, 1.1); counter(-.8, D - 1.1, 3.2); [art(s, y, 1.4, .7, .9) for s in (1, 2) for y in (1.6, 3.4, 5.2)]; [box(-X + .28, y, 0, .5, 1.7, .45, mat((.28, .05, .04), .5)) for y in (1.6, 3.5, 5.4)]; [box(-X + .07, y, .45, .12, 1.7, .55, mat((.28, .05, .04), .5)) for y in (1.6, 3.5, 5.4)]; [pendant(x, y) for x in (-1.6, 0, 1.6) for y in (1.8, 4, 6.2)]
    elif k == 'cafe':
        counter(.2, D - 1.6, 4, .7, 1.05, PALE, (.75, .73, .7)); box(-1, D - 1.6, 1.05, .8, .5, .42, mat(STL, .2, 1)); box(.4, D - 1.6, 1.05, 1.1, .5, .35, mat((.7, .62, .5), .2, 0, .3)); shelf(-.6, D - .2, 3, .3, 2.3, 0, 4, PALE, "pot", True, 1.2); [box(x, D - .06, 2.35, 1.2, .04, .7, mat((.03, .035, .035), .8)) for x in (-1.6, -.2)]; [box(x + R.uniform(-.1, .1), D - .09, 2.45 + i * .085, R.uniform(.5, 1), .01, .02, mat(WHT, .8)) for x in (-1.6, -.2) for i in range(6)]; [art(2, y, 1.35, .6, .8) for y in (1.5, 2.6, 3.7, 4.8)]; shelf(-X + .16, 3.6, 2.4, .28, 2.2, 1, 5, PALE, "box"); [pendant(x, D - 1.7, 1.95, WHT) for x in (-1.2, .2, 1.6)]; [pendant(x, 2.8, 2.2, WHT) for x in (-1.5, 1.5)]; plant(-X + .4, 6.2, 0, 1.3)
    elif k == 'bar':
        shelf(.6, D - .2, 4.4, .3, 2.7, 0, 5, DARK, "bottle", True, 1.1); [box(.6, D - .37, 1.1 + i * .32 - .045, 4.3, .01, .012, mat((1, .5, .18), .5, 0, 14)) for i in range(5)]; counter(.6, D - 1.4, 4.4, .6, 1.1, DARK, WOOD); [(lathe(x, D - 2., 0, [(.2, 0), (.03, .03), (.03, .7), (.18, .72), (.18, .78), (.001, .78)], mat(BLK, .3, .5), 14)) for x in (-1.2, -.5, .2, .9, 1.6, 2.3)]; [art(1, y, 1.3, .8, .6) for y in (1.5, 3, 4.5)]; [art(2, y, 1.3, .5, .7) for y in (1.4, 2.4, 3.4, 4.4)]; box(-X + .04, 5.6, 2.1, .04, 1.4, .1, mat((1, .1, .25), .5, 0, 18)); [pendant(x, D - 1.5, 1.95, (.4, .22, .05), 16) for x in (-1, .1, 1.2, 2.3)]; [pendant(x, 2.6, 2., BLK, 9) for x in (-1.6, .1, 1.7)]
    elif k in ('grocery', 'pharmacy'):
        c = STL if k == 'grocery' else WHT; [shelf(-X + .2, 1 + i * 1.22, 1.2, .38, 2.1, 1, 6, c, "box") for i in range(6)]; panels()
        if k == 'grocery': fridge(X - .32, .9, 9, 2); shelf(-.9, D - .22, 3.4, .4, 2.1, 0, 6, c, "box"); [box(-X + .02, y, 2.4, .02, 1.6, .4, mat(hsv(R.random(), .8, .5), .5)) for y in (1.5, 3.6, 5.7)]
        else: [shelf(X - .2, 1 + i * 1.22, 1.2, .38, 1.9, 2, 5, c, "box") for i in range(6)]; counter(-.6, D - 1.5, 3.4, .6, 1.1, WHT, (.1, .3, .5)); shelf(-.8, D - .2, 3.4, .3, 2.2, 0, 6, c, "box"); box(-.8, D - .1, 2.5, 3.4, .06, .5, mat((.03, .3, .22), .4, 0, .6))
    elif k == 'clothing':
        tracks(); [rail(-X + .35, 1.3 + i * 1.7, 1.4, 1) for i in range(4)]; [rail(X - .35, 1.3 + i * 1.7, 1.4, 1) for i in range(3)]; [shelf(-X + .2, 1.3 + i * 1.7, 1.4, .34, 2.4, 1, 2, PALE, "fold", False, 1.75) for i in range(4)]; counter(-.8, D - 1.3, 2.2, .6, 1., PALE, WHT); shelf(-.8, D - .2, 2.4, .32, 2.3, 0, 5, PALE, "fold"); box(X - .02, 6.8, .3, .03, .9, 2, mat((.6, .65, .68), .05, 1))
    elif k == 'salon':
        panels((1, .93, .86), 5); [(box(s * (X - .02), y, 1., .03, .8, 1.3, mat((.65, .7, .72), .04, 1)), box(s * (X - .2), y, .8, .36, .9, .04, mat(PALE, .4)), [bottle(s * (X - .2), y + R.uniform(-.35, .35), .84, .6) for _ in range(5)], box(s * (X - 1), y, .42, .5, .5, .1, mat(BLK, .35)), box(s * (X - 1.24), y, .5, .08, .5, .55, mat(BLK, .35)), lathe(s * (X - 1), y, 0, [(.26, 0), (.26, .02), (.04, .04), (.04, .42)], mat(STL, .2, 1), 16)) for s in (-1, 1) for y in (1.6, 3.2, 4.8, 6.4)]; shelf(-.8, D - .2, 2.6, .3, 2, 0, 5, WHT, "bottle"); counter(-.8, D - 1.2, 1.8, .5, 1.05, WHT, PALE)
    elif k == 'office':
        panels((.95, .97, 1), 5); counter(-.6, D - 1.6, 3, .7, 1.1, (.5, .52, .55), WHT); box(-.6, D - .03, 1.7, 2.6, .04, .6, mat((.05, .16, .34), .4)); [(box(s * (X - .35), 1.2 + i * .62, .42, .5, .5, .06, mat((.12, .2, .3), .7)), box(s * (X - .1), 1.2 + i * .62, .48, .05, .5, .42, mat((.12, .2, .3), .7))) for s in (-1, 1) for i in range(5)]; [art(s, y, 1.4, 1, .7) for s in (1, 2) for y in (1.8, 3.4)]; plant(-X + .4, 5.2, 0, 1.4); plant(X - .4, 5.2, 0, 1.4)
    elif k == 'gift':
        tracks(); [shelf(-X + .18, 1.2 + i * 1.32, 1.3, .32, 2.3, 1, 6, PALE, R.choice(["book", "pot", "box", "book"])) for i in range(5)]; [shelf(X - .18, 1.2 + i * 1.32, 1.3, .32, 2.3, 2, 6, PALE, R.choice(["book", "pot", "box"])) for i in range(5)]; shelf(-.9, D - .2, 3.2, .3, 2.5, 0, 6, PALE, "book"); counter(-.6, D - 1.4, 2)
    elif k == 'fastfood':
        panels((1, .95, .86), 7); counter(0, D - 2, 5.6, .7, 1.1, (.5, .08, .05), STL); [(box(x, D - 1.95, 2.3, 1.25, .06, .7, mat((.05, .05, .05), .4)), box(x - .3, D - 1.99, 2.4, .5, .02, .5, mat(hsv(R.uniform(.02, .12), .8, .8), .5, 0, 2.2)), [box(x + .3, D - 1.99, 2.45 + i * .1, .45, .02, .03, mat(WHT, .5, 0, 2)) for i in range(5)]) for x in (-2, -.67, .67, 2)]; box(0, D - .4, .9, 5.4, .6, .06, mat(STL, .25, 1)); [box(x, D - .4, .96, .6, .45, .5, mat(STL, .2, 1)) for x in (-1.8, 0, 1.6)]; [box(s * (X - .02), 3.4, 0, .03, 6, 1.2, mat((.75, .73, .68), .2, 0, 0)) for s in (-1, 1)]; [art(s, y, 1.6, .8, .8) for s in (1, 2) for y in (1.6, 3.2, 4.8)]
    elif k == 'gallery': tracks((1, .93, .85)); [art(s, y, 1.05, w, h) for s in (1, 2) for y, w, h in ((1.3, 1., 1.3), (3, 1.5, 1.1), (4.9, .9, 1.3), (6.6, 1.3, .9))]; art(0, -.8, .9, 2.2, 1.5)
    elif k == 'gym':
        [box(x, D / 2, H - .12, .06, D - 1, .04, mat((.85, .93, 1), .5, 0, 16)) for x in (-1.8, 0, 1.8)]; box(-X + .02, 4, .2, .03, 7, 2.1, mat((.6, .64, .66), .04, 1)); [(box(X - .8, y, 0, 1.5, .7, .18, mat(BLK, .4)), box(X - .25, y, .15, .1, .7, 1.1, mat((.1, .1, .11), .3, .5)), box(X - .3, y, 1.25, .06, .5, .3, mat((.3, .5, .8), .3, 0, 1.2))) for y in (1.4, 2.7, 4, 5.3)]; shelf(-.8, D - .3, 3.4, .5, 1., 0, 3, BLK, "pot"); box(0, D - .03, 1.7, 4, .03, .16, mat((.9, .25, .05), .5, 0, 4))
    B.done(); B = Mesh()
    LAYER = "mid"                                                                # middle of the room (depth about 3.3 m)
    if k == 'restaurant': [table(x, 3.3 + R.uniform(-.2, .2)) for x in (-1.9, 0, 1.9)]
    elif k in ('cafe', 'fastfood'): [table(x, 3.3, PALE if k == 'cafe' else WHT, 2) for x in (-1.9, 0, 1.9)]
    elif k == 'bar': [table(x, 3.3, DARK, 2, 1.05, .6) for x in (-1.9, 0, 1.9)]
    elif k in ('grocery', 'pharmacy'): [shelf(x, 3.3, 1.5, .5, 1.5, 0, 5, STL if k == 'grocery' else WHT, "box") for x in (-1.1, 1.0)]
    elif k == 'clothing': rail(-1.5, 3.3, 1.5); box(.7, 3.3, .75, 1.3, .7, .05, mat(PALE, .4, 0, 0, "wood")); [box(.7 + a, 3.3, 0, .05, .6, .75, mat(BLK, .4)) for a in (-.55, .55)]; [box(.25 + i * .31, 3.25, .8 + j * .035, .26, .32, .03, goods()) for i in range(4) for j in range(4)]; mannequin(2.2, 3.3)
    elif k == 'gift': [(box(x, 3.3, .78, 1.3, .7, .05, mat(WOOD, .4, 0, 0, "wood")), box(x, 3.3, 0, 1.1, .5, .78, mat(PALE, .5)), [lathe(x + R.uniform(-.55, .55), 3.1 + R.uniform(-.1, .2), .83, [(.05, 0), (.07, .1), (.03, .2)], goods(), 12) for _ in range(9)]) for x in (-1.2, 1.2)]
    elif k == 'gallery': [(box(x, 3.3, 0, .4, .4, 1., mat(WHT, .6)), lathe(x, 3.3, 1., [(.02, 0), (.13, .12), (.05, .3), (.12, .45), (.001, .5)], goods(), 16)) for x in (-1.2, 1.3)]; box(0, 3.5, .4, 1.4, .4, .06, mat(DARK, .4))
    elif k == 'gym': [(box(x, 3.3, .42, .3, 1.2, .1, mat(BLK, .5)), box(x, 3.3, 0, .08, 1., .42, mat(STL, .3, 1)), box(x, 3.8, 1.15, 1.8, .04, .04, mat(STL, .2, 1)), [lathe(x + s * .8, 3.8, .95, [(.2, .0), (.22, .22), (.2, .44)], mat(BLK, .5), 14, .2, 1) for s in (-1, 1)]) for x in (-1.3, 1.3)]
    elif k == 'office': [(box(x, 3.3, .72, 1.4, .7, .04, mat(WHT, .4)), box(x - .3, 3.3, .76, .5, .05, .36, mat(BLK, .3)), [box(x + a, 3.3, 0, .04, .6, .72, mat(STL, .3, 1)) for a in (-.65, .65)]) for x in (-1.3, 1.3)]
    B.done(); B = Mesh(); LAYER = "disp"                                         # window display (depth about 0.55 m, bottom of the window at 0)
    if k == 'restaurant': [plant(x, .55, .55, .7) for x in (-2.6, 2.6)]; [table(x, .6, WOOD, 2) for x in (-1.5, 1.4)]
    elif k == 'cafe': box(0, .5, 1.02, 5.8, .4, .05, mat(PALE, .4, 0, 0, "wood")); [lathe(x, .75, 0, [(.18, 0), (.02, .03), (.02, .68), (.17, .7), (.17, .75), (.001, .75)], mat(BLK, .4), 14) for x in (-2.3, -1.5, -.7, .7, 1.5, 2.3)]; [plant(x, .4, 1.07, .45) for x in (-2.7, .1)]; [lathe(x, .45, 1.07, [(.03, 0), (.04, .09)], mat(WHT, .3), 10) for x in (-1.4, 1.2, 1.9)]
    elif k == 'bar': [bottle(-2.7 + i * .2, .5, .7, 1.1) for i in range(28) if i % 7 != 6]; box(0, .5, .62, 5.8, .3, .06, mat(DARK, .4)); plant(2.8, .5, .68, .5)
    elif k == 'grocery': [shelf(x, .5, 1.25, .5, 1.0, 0, 3, WOOD, "fruit", True) for x in (-2.2, -.9, .9, 2.2)]
    elif k == 'clothing': [mannequin(x, .55, .15) for x in (-2.4, -1.75, -1.0, 1.1, 1.8, 2.5)]; box(0, .55, 0, 5.8, .7, .15, mat(WHT, .5))
    elif k == 'salon': [plant(x, .5, 0, 1.1) for x in (-2.7, 2.6)]; [box(x, .55, .42, .55, .5, .08, mat((.3, .25, .22), .6)) for x in (-1.6, -.9, 1.1)]; [box(x, .75, .5, .55, .06, .45, mat((.3, .25, .22), .6)) for x in (-1.6, -.9, 1.1)]
    elif k == 'pharmacy': [shelf(x, .5, 1.3, .35, 1.1, 0, 4, WHT, "box", True) for x in (-2.2, -.8, 1.0, 2.3)]
    elif k == 'office': [plant(x, .5, 0, 1.2) for x in (-2.6, .4, 2.6)]; [box(x, .8, .4, 1.6, .6, .12, mat((.16, .2, .24), .7)) for x in (-1.2, 1.5)]; [box(x, 1.05, .4, 1.6, .12, .5, mat((.16, .2, .24), .7)) for x in (-1.2, 1.5)]
    elif k == 'gift': [(box(x, .55, 0, .5, .4, h, mat(R.choice([WHT, PALE, WOOD]), .5)), lathe(x, .55, h, [(.06, 0), (.12, .12), (.05, .3), (.08, .36)], goods(), 14), box(x + .16, .45, h, .14, .12, .2, goods())) for x, h in ((-2.5, .7), (-1.9, 1.05), (-1.2, .5), (1., .85), (1.6, .45), (2.3, 1.1))]; box(-.6, .6, .3, .5, .35, .04, mat(PALE, .4)); [box(-.75 + i * .1, .6, .34, .06, .2, .26, goods()) for i in range(4)]
    elif k == 'fastfood': box(0, .45, .98, 5.8, .38, .05, mat(STL, .3, .8)); [lathe(x, .8, 0, [(.18, 0), (.03, .03), (.03, .7), (.17, .72), (.17, .78), (.001, .78)], mat((.6, .1, .05), .4), 14) for x in (-2.4, -1.7, -1, 1, 1.7, 2.4)]
    elif k == 'gallery': box(-1.6, .6, .5, 1.3, .05, 1.2, mat(BLK, .4)); box(-1.6, .56, .55, 1.2, .02, 1.1, goods()); box(-1.5, .54, .8, .6, .02, .5, goods()); box(1.9, .55, 0, .4, .4, .9, mat(WHT, .5)); lathe(1.9, .55, .9, [(.05, 0), (.16, .15), (.1, .4), (.14, .5)], goods(), 18)
    elif k == 'gym': [box(x, .6, 0, 1.6, .7, .22, mat(BLK, .4)) for x in (-1.8, 1.6)]; [box(x - .7, .6, .2, .1, .7, 1.2, mat(STL, .3, .8)) for x in (-1.8, 1.6)]
    B.done()
    w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.75, .85, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .5     # daylight through the open front
    r = S.render; r.engine = "CYCLES"; r.film_transparent = True; r.threads_mode = "FIXED"; r.threads = 2; r.use_persistent_data = True; r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_mode = "RGBA"; S.cycles.samples = 14; S.cycles.use_denoising = True; S.cycles.max_bounces = 4; S.cycles.device = "CPU"; S.view_settings.view_transform = "Raw" if "Raw" in [i.identifier for i in S.view_settings.bl_rna.properties["view_transform"].enum_items] else S.view_settings.view_transform
    warm = k in ('restaurant', 'cafe', 'bar', 'clothing', 'gift'); [(lambda l, o: (setattr(l, "shape", "RECTANGLE"), setattr(l, "size", 4.), setattr(l, "size_y", 2.2), setattr(l, "energy", 60 if k == 'bar' else 130), setattr(l, "color", (1, .8, .6) if warm else (1, .96, .9)), setattr(o, "location", (0, yy, H - .15)), setattr(o, "visible_camera", False), S.collection.objects.link(o)))(l := bpy.data.lights.new("a", "AREA"), bpy.data.objects.new("a", l)) for yy in (1.6, 4.3, 6.8)]
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.clip_start = .01; co = bpy.data.objects.new("c", cam); S.collection.objects.link(co); S.camera = co
    V = {"back": ((0, D - 2.3, H / 2), (90, 0, 0), W, H, 512, "shell"), "left": ((0, D / 2, H / 2), (90, 0, 90), D, H, 512, "shell"), "right": ((0, D / 2, H / 2), (90, 0, -90), D, H, 512, "shell"), "floor": ((0, D / 2, .35), (0, 0, 0), W, D, 256, "shell"), "ceil": ((0, D / 2, 2.7), (180, 0, 0), W, D, 256, "shell"), "mid": ((0, 1.6, 1.2), (90, 0, 0), W, 2.4, 768, "mid"), "disp": ((0, -.6, 1.2), (90, 0, 0), W, 2.4, 1024, "disp")}
    from PIL import Image
    for f, (p, a, ww, hh, px, ly) in V.items():
        for o, l in OBJ: o.visible_camera = l == ly
        co.location = p; co.rotation_euler = [math.radians(v) for v in a]; cam.ortho_scale = max(ww, hh); r.resolution_x = px if ww >= hh else int(px * ww / hh); r.resolution_y = int(px * hh / ww) if ww >= hh else px; r.filepath = str(wd / f"{k}_{f}.exr"); bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath); im.colorspace_settings.name = "Non-Color"; n = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(n); n = n.reshape(im.size[1], im.size[0], 4)[::-1]; al = np.clip(n[..., 3:], 0, 1); c = n[..., :3] / np.maximum(al, .02); c = c / (1 + np.maximum(0, c.max(-1, keepdims=True) - .8) * .55); Image.fromarray((np.concatenate([np.sqrt(np.clip(c, 0, 1)), al], -1) * 255).astype(np.uint8)).save(wd / f"{k}_{f}.png"); bpy.data.images.remove(im); Path(r.filepath).unlink()
    print("DONE", k, flush=True)
for k in sys.argv[2:] or NAMES: go(k)
