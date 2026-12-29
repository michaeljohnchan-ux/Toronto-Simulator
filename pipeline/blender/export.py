"""One building out of Blender: <name>.npz (triangles), <name>_light.png (contact shadow, rain streaks, wear), <name>_far.png. pack.py puts the finished ones on the simulator's shared sheets."""
import math
import bpy, numpy as np
IDS = dict(plain=0, brick=1, bred=2, sign=3, pane=4, room=5, glass=6, pict=7); WHOLE = ("600", "297"); M, Y0, HY, PX = .15, -.7, 12.2, 56           # margin, lowest and total height of the pictures (m), pixels per metre
def run(g, b):
    global HY, PX; HY, PX = (12.2, 56) if b[3] < 11.5 else (b[3] + 1.8, 36)                             # taller fronts: coarser
    n, x, w, H = b; W, sc, camera, bgn = (g[k] for k in ("W", "sc", "camera", "bg")); mine = {m: o for (q, m), o in g["OBJ"].items() if q == n}
    for (q, m), o in g["OBJ"].items(): o.hide_render = q != n
    g["so"].hide_render = True; bgn.inputs[0].default_value = (.62, .74, .95, 1); bgn.inputs[1].default_value = .35; sc.cycles.samples = 40; bpy.context.view_layer.material_override = None; sc.view_settings.view_transform = "Standard"
    if "room" in mine: o = mine["room"]; ca = o.data.color_attributes.new("Bake", "FLOAT_COLOR", "CORNER"); o.data.color_attributes.active_color = ca; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type="COMBINED", target="VERTEX_COLORS")
    wx = w + 2 * M; at, rot, res = (x + w / 2, -30, Y0 + HY / 2), (math.pi / 2, 0, 0), lambda k: (round(wx * k), round(HY * k)); sc_ = max(wx, HY)
    bgn.inputs[0].default_value = (1, 1, 1, 1); bgn.inputs[1].default_value = .95; n.startswith(WHOLE) or camera(sc_, at, rot, res(PX // 2), f"{n}_far.png", 16)
    big = n.startswith(WHOLE)                                                                        # seen from all sides: no picture of the front fits it, contact shadows come from the simulator
    if big: from PIL import Image; [Image.new("RGB", (8, 8), c).save(W / f"{n}_{q}.png") for q, c in (("light", (255, 143, 100)), ("far", (150, 146, 138)))]
    m = bpy.data.materials.get("ao")
    if not m:
        m = bpy.data.materials.new("ao"); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; N.clear(); o = N.new("ShaderNodeOutputMaterial"); e = N.new("ShaderNodeEmission"); L.new(e.outputs[0], o.inputs[0]); a = N.new("ShaderNodeAmbientOcclusion"); a.inputs["Distance"].default_value = .75; a.samples = 16; c = N.new("ShaderNodeCombineColor"); L.new(a.outputs["AO"], c.inputs[0]); p = N.new("ShaderNodeNewGeometry")
        def noise(sx, sz, detail, rough): q = N.new("ShaderNodeVectorMath"); q.operation = "MULTIPLY"; q.inputs[1].default_value = (sx, .3, sz); L.new(p.outputs["Position"], q.inputs[0]); k = N.new("ShaderNodeTexNoise"); k.inputs["Scale"].default_value = 1; k.inputs["Detail"].default_value = detail; k.inputs["Roughness"].default_value = rough; L.new(q.outputs[0], k.inputs["Vector"]); return k.outputs[0]
        L.new(noise(7., .32, 5, .62), c.inputs[1]); L.new(noise(3.1, 3.1, 9, .74), c.inputs[2]); L.new(c.outputs[0], e.inputs[0])
    bpy.context.view_layer.material_override = m; sc.view_settings.view_transform = "Raw"; bgn.inputs[1].default_value = 1
    for k in ("glass", "room"):
        if k in mine: mine[k].hide_render = True
    big or camera(sc_, at, rot, res(PX), f"{n}_light.png", 16); bpy.context.view_layer.material_override = None
    dg = bpy.context.evaluated_depsgraph_get(); V, T, base, cnt = [], [], 0, {}
    for mat, ob in mine.items():
        me = ob.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); nl = len(me.loops)
        def f(col, k, d): a = np.zeros(len(col) * d, np.float32); col.foreach_get(k, a); return a.reshape(-1, d)
        co = f(me.vertices, "co", 3); vi = np.zeros(nl, np.int32); me.loops.foreach_get("vertex_index", vi); nr = f(me.corner_normals, "vector", 3); uv = f(me.uv_layers[0].data, "uv", 2); cl = f(me.color_attributes["Bake" if mat == "room" else "Col"].data, "color", 4)
        pos = np.round((co[vi] - [x, 0, 0])[:, [0, 2, 1]] * [1000, 1000, -1000]).astype(np.int32); nrm = np.round(nr[:, [0, 2, 1]] * [127, 127, -127]).astype(np.int32); q = np.stack([uv[:, 0], 1 - uv[:, 1]], 1) * 65535 if mat in ("sign", "pane", "pict") else np.zeros((nl, 2)) if mat in ("plain", "room", "glass") else (uv + 4) * 2000
        if mat == "room": cl = np.concatenate([cl[:, :3] / 2.5, np.ones((nl, 1))], 1)
        cc = np.round(np.concatenate([np.sqrt(np.clip(cl[:, :3], 0, 1)), cl[:, 3:4].clip(0, 1)], 1) * 255).astype(np.int32)
        key = np.concatenate([pos, nrm, np.clip(np.round(q), 0, 65535).astype(np.int32), cc, np.full((nl, 1), IDS[mat], np.int32)], 1); un, inv = np.unique(key, axis=0, return_inverse=True); tr = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get("loops", tr); i = inv.ravel()[tr].reshape(-1, 3); i = i[(i[:, 0] != i[:, 1]) & (i[:, 1] != i[:, 2]) & (i[:, 0] != i[:, 2])]
        V.append(un); T.append(i + base); base += len(un); cnt[mat] = len(i)
    np.savez_compressed(W / f"{n}.npz", v=np.concatenate(V), t=np.concatenate(T), size=np.array([x, w, H, M, Y0, HY])); print(n, "triangles", sum(cnt.values()), cnt, "vertices", base)
