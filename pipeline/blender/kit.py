"""Small modelling kit on Blender's bmesh for street fronts. Local frame of a front: x to the right for someone facing it, y up, z out to the street.
   Every solid gets softened edges (bevel), weighted normals, box-projected UVs in metres and a vertex colour whose alpha is the paint's wear."""
import bmesh, bpy, math, numpy as np
from mathutils import Vector
def lin(h, k=1.):
    if isinstance(h, tuple): return h
    return tuple(min(1., (c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) * k) for c in ((h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255))
import random; RG = random.Random(7)
class Kit:
    def __init__(s): s.parts = {}; s.x = 0.; s.wear = 0.; s.uv = {}
    glow = None
    def part(s, mat): return s.parts.setdefault(mat, dict(v=[], f=[], c=[], u=[]))
    def _add(s, mat, bm, col, uvf=None):
        p = s.part(mat); o = len(p["v"]); c = (*lin(col), s.wear); bm.verts.index_update()
        p["v"] += [(q.co.x + s.x, q.co.y, q.co.z) for q in bm.verts]
        for f in bm.faces: p["f"].append([o + q.index for q in f.verts]); p["c"].append(c); p["u"].append([uvf(q.co) for q in f.verts] if uvf else None)
        bm.free()
    def solid(s, mat, pts, faces, col, bev=.012, skip=(), seg=1):
        """closed solid; faces in skip (indices) are left out: nobody sees the back of a thing on a wall"""
        bm = bmesh.new(); V = [bm.verts.new(p) for p in pts]; F = [bm.faces.new([V[i] for i in f]) for f in faces]; bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=F); bad = [F[i] for i in skip]
        if bad: bmesh.ops.delete(bm, geom=bad, context="FACES_ONLY")
        E = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .5]
        if bev and E: bmesh.ops.bevel(bm, geom=E, offset=bev, segments=seg, profile=.6, affect="EDGES", clamp_overlap=True)
        s._add(mat, bm, col)
    def box(s, mat, x0, x1, y0, y1, z0, z1, col, bev=.012, back=False, skip=()):
        P = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        names = "back front bottom top right left".split(); s.solid(mat, P, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (3, 7, 6, 2), (1, 2, 6, 5), (0, 4, 7, 3)], col, bev, [names.index(k) for k in skip] + ([] if back else [0]))
    def prism(s, mat, poly, z0, z1, col, bev=.01, back=False):                                   # front outline (x, y) pushed out from z0 to z1
        n = len(poly); s.solid(mat, [(x, y, z0) for x, y in poly] + [(x, y, z1) for x, y in poly], [list(range(n))[::-1], list(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], col, bev, [] if back else [0])
    def plan(s, mat, poly, y0, y1, col, bev=.012, skip=()):                                      # plan outline (x, z) raised from y0 to y1; skip = side indices
        n = len(poly); s.solid(mat, [(x, y0, z) for x, z in poly] + [(x, y1, z) for x, z in poly], [list(range(n))[::-1], list(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], col, bev, [2 + i for i in skip])
    def quad(s, mat, a, b, c, d, col=0xffffff, uv=None):
        bm = bmesh.new(); V = [bm.verts.new(p) for p in (a, b, c, d)]; bm.faces.new(V); p = s.part(mat); o = len(p["v"]); p["v"] += [(q[0] + s.x, q[1], q[2]) for q in (a, b, c, d)]; p["f"].append([o, o + 1, o + 2, o + 3]); p["c"].append((*lin(col), s.wear if mat != "pane" else s.glow if s.glow is not None else RG.random()))      # panes: how early this window is lit at night
        if uv: u0, v0, u1, v1 = uv; p["u"].append([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
        else: p["u"].append(None)
        bm.free()
    def pic(s, mat, name, x0, x1, y0, y1, z, col=0xffffff, crop=(0, 0, 1, 1)):
        a, b, c, d = s.uv[name]; q = crop; s.quad(mat, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), col, (a + (c - a) * q[0], b + (d - b) * q[1], a + (c - a) * q[2], b + (d - b) * q[3]))
    def tube(s, mat, a, b, r, col, n=8):
        A, B = Vector(a), Vector(b); d = (B - A).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); p = s.part(mat); o = len(p["v"]); c = (*lin(col), 0)
        for P in (A, B): p["v"] += [tuple(P + (u * math.cos(t) + w * math.sin(t)) * r + Vector((s.x, 0, 0))) for t in [i / n * math.tau for i in range(n)]]
        for i in range(n): p["f"].append([o + i, o + (i + 1) % n, o + n + (i + 1) % n, o + n + i]); p["c"].append(c); p["u"].append(None)
        p["f"].append([o + n + i for i in range(n)]); p["c"].append(c); p["u"].append(None)
    def pipe(s, mat, pts, r, col, n=8): [s.tube(mat, a, b, r, col, n) for a, b in zip(pts, pts[1:])]
    def ball(s, mat, x, y, z, r, col, n=8):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=max(4, n * 2 // 3), radius=r); [setattr(v, "co", v.co + Vector((x, y, z))) for v in bm.verts]; s._add(mat, bm, col)
    def text(s, mat, t, font, x, y, z, size, depth, col, res=2, rot=0.):
        """raised letters, lower left corner at x, y; faces at z + depth"""
        c = bpy.data.curves.new("t", "FONT"); c.body = t; c.font = bpy.data.fonts.load(font, check_existing=True); c.size = size; c.extrude = depth / 2; c.resolution_u = res; o = bpy.data.objects.new("t", c); bpy.context.collection.objects.link(o); bpy.context.view_layer.update(); me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); p = s.part(mat); b = len(p["v"]); q = (*lin(col), 0)
        if isinstance(x, tuple): V = [v.co.x for v in me.vertices]; x = x[0] - (min(V) + max(V)) / 2                       # (centre,)
        a = s.uv["white"]; w = ((a[0] + a[2]) / 2, (a[1] + a[3]) / 2) if mat == "sign" else None
        C, S = math.cos(rot), math.sin(rot); p["v"] += [(v.co.x * C - v.co.y * S + x + s.x, v.co.x * S + v.co.y * C + y, v.co.z + z + depth / 2) for v in me.vertices]
        for f in me.polygons:
            if f.normal.z > -.5: p["f"].append([b + i for i in f.vertices]); p["c"].append(q); p["u"].append([w] * len(f.vertices) if w else None)
        bpy.data.objects.remove(o)
    def wall(s, mat, x0, x1, y0, y1, z, holes, col, d=.16, reveal=None, rmat="plain"):
        """flat wall with rectangular openings (x0, x1, y0, y1) and their reveals d deep"""
        X = sorted({x0, x1, *[h[i] for h in holes for i in (0, 1)]}); Y = sorted({y0, y1, *[h[i] for h in holes for i in (2, 3)]})
        for i in range(len(X) - 1):
            for j in range(len(Y) - 1):
                cx, cy = (X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2
                if not any(h[0] < cx < h[1] and h[2] < cy < h[3] for h in holes): s.quad(mat, (X[i], Y[j], z), (X[i + 1], Y[j], z), (X[i + 1], Y[j + 1], z), (X[i], Y[j + 1], z), col)
        for a, b, c, e in holes:
            k = reveal if reveal is not None else col; w = z - d
            s.quad(rmat, (a, c, z), (a, c, w), (a, e, w), (a, e, z), k); s.quad(rmat, (b, c, w), (b, c, z), (b, e, z), (b, e, w), k); s.quad(rmat, (a, e, z), (a, e, w), (b, e, w), (b, e, z), k); s.quad(rmat, (a, c, w), (a, c, z), (b, c, z), (b, c, w), k)
    def course(s, mat, x0, x1, y, h, z0, z1, col, n=None, var=.12, rnd=None, gap=.008):          # a row of single bricks or blocks
        import random; R = rnd or random; n = n or max(1, round((x1 - x0) / .21)); w = (x1 - x0) / n
        for i in range(n): k = 1 + (R.random() - .5) * 2 * var; s.box(mat, x0 + i * w + gap / 2, x0 + (i + 1) * w - gap / 2, y, y + h, z0, z1 + R.random() * .004, lin(col, k), 0, skip=('left', 'right'))
    def window(s, x0, x1, y0, y1, z, fr, cur, split=.42, bars=(), f=.06, sub=0, hop=()):
        """sash window set at depth z: frame, meeting rail at split, upright bars at fractions; cur = pictures behind the panes, one per light"""
        s.box("plain", x0, x0 + f, y0, y1, z, z + .06, fr, .008); s.box("plain", x1 - f, x1, y0, y1, z, z + .06, fr, .008); s.box("plain", x0 + f, x1 - f, y1 - f, y1, z, z + .06, fr, .008); s.box("plain", x0 + f, x1 - f, y0, y0 + f * 1.2, z, z + .07, fr, .008)
        m = y0 + (y1 - y0) * split; s.box("plain", x0 + f, x1 - f, m - .028, m + .028, z, z + .05, fr, .007); X = [x0 + f, *[x0 + (x1 - x0) * b for b in bars], x1 - f]
        for b in X[1:-1]: s.box("plain", b - .022, b + .022, y0 + f, y1 - f, z, z + .045, fr, .007)
        if sub: q = (x0 + x1) / 2; s.box("plain", q - .02, q + .02, y0 + f, m, z, z + .04, fr, .006)
        for i in range(len(X) - 1): n = cur[i % len(cur)]; s.pic("pane", n, X[i], X[i + 1], y0 + f, y1 - f, z + .012, 0xffffff)

def finish(name, p, mat):
    """list of faces -> Blender object with weighted normals"""
    me = bpy.data.meshes.new(name); me.from_pydata([(x, -z, y) for x, y, z in p["v"]], [], p["f"])
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); nl = len(me.loops)
    C = np.zeros((nl, 4), np.float32); U = np.zeros((nl, 2), np.float32); V = np.array(p["v"], np.float32); k = 0
    for f, c, u in zip(p["f"], p["c"], p["u"]):
        n = len(f); C[k:k + n] = c; q = V[f]
        if u is not None: U[k:k + n] = [(a, 1 - b) for a, b in u]
        else:
            N = np.zeros(3)
            for i in range(n): N += np.cross(q[i] - q[0], q[(i + 1) % n] - q[0])
            a = np.abs(N); U[k:k + n] = q[:, [0, 1]] if a[2] >= max(a[0], a[1]) - 1e-9 else q[:, [2, 1]] if a[0] >= a[1] else q[:, [0, 2]]
        k += n
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER"); ca.data.foreach_set("color", C.ravel()); ul = me.uv_layers.new(name="UVMap"); ul.data.foreach_set("uv", U.ravel())
    me.materials.append(mat); me.shade_smooth(); bpy.context.view_layer.objects.active = o
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004); [setattr(e, "smooth", len(e.link_faces) == 2 and e.calc_face_angle(3) < .95) for e in bm.edges]; bm.to_mesh(me); bm.free()
    w = o.modifiers.new("wn", "WEIGHTED_NORMAL"); w.keep_sharp = True; w.weight = 60; return o
