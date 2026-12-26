"""Characters for src/modules/people: identities, wardrobe, skeleton, motion clips and texture atlases -> public/models/people/.
Source: the CC0 MakeHuman data set as packaged by npm `ara3d-data` 1.4.0 (assets/LICENSE.txt: CC0 1.0, Data Collection AB, Joel Palmius,
Jonas Hauquier + MakeHuman community packs suits01/dress01/hair01) and CMU Graphics Lab mocap (mocap.cs.cmu.edu, NSF EIA-0196217) as retargeted in npm `ara3d` 0.34.0.
The browser fits every garment/hair/shoe to every body with MakeHuman's .mhclo rule, so only one copy of each item ships.
  python3 build_people_assets.py [ids|items|tex|clips|all]"""
import gzip, io, json, os, struct, subprocess, sys, tarfile, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
WORK = Path(os.environ.get("TOSIM_PEOPLE", "/tmp/claude-0/s/782012760130/scratchpad/people/dl"))
OUT = ROOT / "public" / "models" / "people"
A = WORK / "ara3d-data" / "package" / "assets"

def fetch():
    for name, ver in (("ara3d-data", "1.4.0"), ("ara3d", "0.34.0")):
        d = WORK / name
        if (d / "package").exists(): continue
        d.mkdir(parents=True, exist_ok=True); b = urllib.request.urlopen(f"https://registry.npmjs.org/{name}/-/{name}-{ver}.tgz", timeout=300).read()
        tarfile.open(fileobj=io.BytesIO(b)).extractall(d, filter="data")

# ---------------------------------------------------------------- source packs
def pack(f):
    b = gzip.decompress((A / f).read_bytes()); n = struct.unpack("<I", b[4:8])[0]; h = json.loads(b[8:8 + n]); o = 8 + n; o += -o % 4
    T = {"Uint32Array": "<u4", "Float32Array": "<f4", "Uint8Array": "u1", "Uint16Array": "<u2", "Int16Array": "<i2", "Int32Array": "<i4", "Int8Array": "i1"}
    r = {"meta": h["meta"]}
    for a in h["arrays"]: r[a["name"]] = np.frombuffer(b, T[a["type"]], a["length"], o + a["offset"])
    if "faceSizes" in r and not (r["faceSizes"] == 4).all():
        fs = r["faceSizes"].astype(int); st = np.r_[0, np.cumsum(fs)[:-1]]
        q = np.stack([np.where(fs > k, st + np.minimum(k, fs - 1), st + fs - 1) for k in range(4)], 1)
        ex = [[st[i], st[i] + j, st[i] + j + 1, st[i] + j + 1] for i in np.nonzero(fs > 4)[0] for j in range(3, fs[i] - 1)]
        if ex: q = np.concatenate([q, np.array(ex)])
        r["faceVerts"] = r["faceVerts"][q].ravel(); r["faceUVs"] = r["faceUVs"][q].ravel()
    return r
fetch()
base = pack("base.pack"); BP = base["positions"].reshape(-1, 3).astype(float) * .1; NV = len(BP); NBODY = 13380
FV = base["faceVerts"].reshape(-1, 4).astype(np.int64); FU = base["faceUVs"].reshape(-1, 4).astype(np.int64); UV = base["uvs"].reshape(-1, 2).astype(float)
_T = pack("targets.pack"); TM = _T["meta"]["targets"]; CAT = json.load(open(A / "catalog.json"))
def target(n):
    o, c, s = TM[n]; ix = np.cumsum(_T["idx"][o:o + c].astype(np.int64))
    def ch(k): v = np.cumsum(_T[k + "lo"][o:o + c].astype(np.int64) | (_T[k + "hi"][o:o + c].astype(np.int64) << 8)) & 0xFFFF; return np.where(v > 32767, v - 65536, v)
    return ix, np.stack([ch("x"), ch("y"), ch("z")], 1) * s * .1
def tex(n, size=None, mode="RGBA"):
    im = Image.open(A / "textures" / n).convert("RGBA").convert(mode); return np.array(im.resize(size, Image.LANCZOS) if size else im)
def item(kind, i): return next(x for x in CAT[kind] if x["id"] == i)

# ---------------------------------------------------------------- bodies
def tri3(v, lo, mid, hi): return {lo: max(0, 1 - 2 * v), mid: 1 - abs(2 * v - 1), hi: max(0, 2 * v - 1)}
def human(sex=0., age=.5, race=(0, 0, 1), muscle=.5, weight=.5, height=.5, prop=.6, cup=.45, firm=.6, extra=None):
    """MakeHuman macro blend. sex 0 female..1 male; age 0 = about 11, .5 = 25, 1 = 85+; race = (african, asian, caucasian)."""
    V = BP.copy(); R = dict(zip(("african", "asian", "caucasian"), np.array(race, float) / sum(race)))
    def add(n, w):
        if w > 1e-4 and n in TM: ix, d = target(n); V[ix] += d * w
    M, W = tri3(muscle, "minmuscle", "averagemuscle", "maxmuscle"), tri3(weight, "minweight", "averageweight", "maxweight")
    H = {"minheight": max(0, 1 - 2 * height), "maxheight": max(0, 2 * height - 1)}; Q = {"uncommonproportions": max(0, 1 - 2 * prop), "idealproportions": max(0, 2 * prop - 1)}
    C, F = tri3(cup, "mincup", "averagecup", "maxcup"), tri3(firm, "minfirmness", "averagefirmness", "maxfirmness")
    for g, gw in {"female": 1 - sex, "male": sex}.items():
        for a, aw in {"child": max(0, 1 - 2 * age), "young": 1 - abs(2 * age - 1), "old": max(0, 2 * age - 1)}.items():
            if gw * aw <= 0: continue
            for r, rw in R.items(): add(f"macrodetails/{r}-{g}-{a}", gw * aw * rw)
            for m, mw in M.items():
                for w, ww in W.items():
                    k = gw * aw * mw * ww; b = f"{g}-{a}-{m}-{w}"
                    if k <= 0: continue
                    add(f"macrodetails/universal-{b}", k)
                    for h, hw in H.items(): add(f"macrodetails/height/{b}-{h}", k * hw)
                    for p, pw in Q.items(): add(f"macrodetails/proportions/{b}-{p}", k * pw)
                    if g == "female":
                        for c, cw in C.items():
                            for f, fw in F.items(): add(f"breast/{b}-{c}-{f}", k * cw * fw)
    for n, w in (extra or {}).items():
        n = n if w >= 0 else n.replace("-incr", "-decr").replace("-up", "-down").replace("-out", "-in")
        for s in (("l-", "r-") if "/*" in n else ("",)): add(n.replace("/*", "/" + s), abs(w))
    return V

af, ea, eu = "african", "asian", "caucasian"
# id, sex, age, race(af,as,ca), muscle, weight, height, skin [(ethnic, age band, weight)], tone (rgb gain), eyes, brow, beard, seed, tags
IDS = [
 ("m_wh1", 1, .50, (0, 0, 1), .55, .50, .62, [(eu, "young", 1)], (1, 1, 1), "blue", 1, .25, 1, "m w"),
 ("m_wh2", 1, .66, (0, .05, 1), .50, .72, .55, [(eu, "middleage", 1)], (.98, .95, .93), "brownlight", 3, .8, 2, "m w"),
 ("m_wh3", 1, .84, (0, 0, 1), .40, .58, .48, [(eu, "old", 1)], (1, .97, .95), "grey", 9, .3, 3, "m w old"),
 ("m_bl1", 1, .50, (1, 0, .1), .68, .48, .66, [(af, "young", 1)], (.92, .9, .9), "darkbrown", 6, .35, 4, "m b"),
 ("m_bl2", 1, .64, (1, 0, .25), .55, .66, .58, [(af, "middleage", 1)], (1.12, 1.08, 1.04), "blackbrown", 1, 1, 5, "m b"),
 ("m_ea1", 1, .47, (0, 1, 0), .45, .40, .50, [(ea, "young", 1)], (1.02, 1, .98), "blackbrown", 4, 0, 6, "m a"),
 ("m_ea2", 1, .68, (0, 1, .1), .42, .55, .42, [(ea, "middleage", 1)], (.97, .95, .92), "darkbrown", 2, .15, 7, "m a"),
 ("m_sa1", 1, .52, (.12, .22, .8), .50, .52, .52, [(eu, "young", .45), (af, "young", .4), (ea, "young", .15)], (.98, .93, .86), "darkbrown", 1, 1.1, 8, "m s"),
 ("m_sa2", 1, .67, (.12, .2, .8), .45, .68, .47, [(eu, "middleage", .42), (af, "middleage", .46), (ea, "middleage", .12)], (.95, .9, .84), "blackbrown", 3, 1.6, 9, "m s turban"),
 ("m_me1", 1, .56, (.05, .05, .95), .56, .58, .56, [(eu, "young", .75), (af, "young", .25)], (1, .95, .88), "brown", 1, 1.15, 10, "m s"),
 ("m_la1", 1, .50, (.1, .4, .6), .55, .56, .42, [(eu, "young", .6), (af, "young", .22), (ea, "young", .18)], (1, .95, .9), "brown", 4, .4, 11, "m l"),
 ("m_ph1", 1, .54, (.08, .85, .15), .48, .52, .38, [(ea, "young", .72), (af, "young", .28)], (1, .95, .89), "darkbrown", 2, .1, 12, "m a"),
 ("f_wh1", 0, .48, (0, 0, 1), .48, .42, .58, [(eu, "young", 1)], (1, 1, 1), "bluegreen", 7, 0, 21, "f w"),
 ("f_wh2", 0, .66, (0, 0, 1), .45, .62, .52, [(eu, "middleage", 1)], (1, .97, .95), "green", 8, 0, 22, "f w"),
 ("f_wh3", 0, .86, (0, 0, 1), .40, .56, .44, [(eu, "old", 1)], (1, .98, .97), "blue", 10, 0, 23, "f w old"),
 ("f_bl1", 0, .50, (1, 0, .12), .52, .50, .60, [(af, "young", 1)], (1.05, 1.02, 1), "darkbrown", 7, 0, 24, "f b"),
 ("f_bl2", 0, .62, (1, 0, .3), .48, .68, .52, [(af, "middleage", 1)], (1.2, 1.13, 1.06), "blackbrown", 11, 0, 25, "f b"),
 ("f_ea1", 0, .46, (0, 1, 0), .42, .36, .52, [(ea, "young", 1)], (1.03, 1.01, 1), "blackbrown", 5, 0, 26, "f a"),
 ("f_ea2", 0, .60, (0, 1, .12), .42, .48, .46, [(ea, "middleage", .6), (ea, "young", .4)], (.99, .97, .95), "darkbrown", 12, 0, 27, "f a"),
 ("f_ea3", 0, .88, (0, 1, 0), .38, .50, .34, [(ea, "old", 1)], (.99, .96, .93), "darkbrown", 10, 0, 28, "f a old"),
 ("f_sa1", 0, .49, (.1, .2, .8), .45, .46, .50, [(eu, "young", .46), (af, "young", .4), (ea, "young", .14)], (1.02, .95, .88), "darkbrown", 1, 0, 29, "f s"),
 ("f_sa2", 0, .64, (.1, .22, .8), .44, .62, .44, [(eu, "middleage", .44), (af, "middleage", .42), (ea, "middleage", .14)], (1, .94, .87), "blackbrown", 7, 0, 30, "f s"),
 ("f_me1", 0, .52, (.03, .05, .95), .45, .50, .50, [(eu, "young", .82), (af, "young", .18)], (1, .96, .9), "brown", 1, 0, 31, "f s hijab"),
 ("f_la1", 0, .50, (.12, .36, .62), .50, .55, .46, [(eu, "young", .66), (af, "young", .2), (ea, "young", .14)], (1.02, .97, .91), "brown", 8, 0, 32, "f l"),
 ("k_b1", 1, .06, (0, .1, 1), .45, .45, .40, [(eu, "young", 1)], (1.05, 1.03, 1.02), "blue", 4, 0, 41, "m kid w"),
 ("k_b2", 1, .12, (.9, .05, .2), .48, .45, .55, [(af, "young", 1)], (1.12, 1.08, 1.05), "darkbrown", 4, 0, 42, "m kid b"),
 ("k_g1", 0, .08, (0, .9, .2), .45, .45, .45, [(ea, "young", 1)], (1.05, 1.03, 1.02), "blackbrown", 5, 0, 43, "f kid a"),
 ("k_g2", 0, .10, (.1, .2, .8), .45, .45, .45, [(eu, "young", .55), (af, "young", .32), (ea, "young", .13)], (1.05, .98, .92), "darkbrown", 5, 0, 44, "f kid s"),
]
FACE = [("nose/nose-scale-horiz-incr", .35), ("nose/nose-scale-vert-incr", .3), ("nose/nose-hump-incr", .35), ("nose/nose-point-up", .3), ("nose/nose-volume-incr", .3), ("mouth/mouth-scale-horiz-incr", .3),
        ("mouth/mouth-lowerlip-volume-incr", .4), ("mouth/mouth-upperlip-volume-incr", .4), ("chin/chin-width-incr", .35), ("chin/chin-height-incr", .3), ("chin/chin-prominent-incr", .3), ("cheek/*cheek-bones-incr", .4),
        ("cheek/*cheek-volume-incr", .35), ("head/head-scale-horiz-incr", .2), ("head/head-scale-vert-incr", .2), ("eyes/*eye-scale-incr", .18), ("eyebrows/eyebrows-trans-up", .3), ("ears/*ear-scale-incr", .3), ("forehead/forehead-scale-vert-incr", .25)]
SHAPES = ["head/head-oval", "head/head-round", "head/head-rectangular", "head/head-square", "head/head-triangular", "head/head-diamond"]
BONES = [("hips", -1), ("spine1", 0), ("spine2", 1), ("chest", 2), ("neck", 3), ("head", 4), ("lids", 5), ("jaw", 5), ("clavL", 3), ("armL", 8), ("foreL", 9), ("handL", 10), ("fingL", 11),
         ("clavR", 3), ("armR", 13), ("foreR", 14), ("handR", 15), ("fingR", 16), ("thighL", 0), ("shinL", 18), ("footL", 19), ("toeL", 20), ("thighR", 0), ("shinR", 22), ("footR", 23), ("toeR", 24)]
BI = {n: i for i, (n, _) in enumerate(BONES)}; PAR = [p for _, p in BONES]
MHB = base["meta"]["bones"]; MHN = [b["name"] for b in MHB]; MHP = {b["name"]: b.get("parent") for b in MHB}
def bone_of(n):
    s = "L" if n.endswith(".L") else "R" if n.endswith(".R") else ""; k = n.split(".")[0]
    for pre, b in (("root", "hips"), ("pelvis", "hips"), ("spine05", "spine1"), ("spine04", "spine1"), ("spine03", "spine2"), ("spine0", "chest"), ("breast", "chest"), ("neck01", "neck"), ("neck02", "neck"), ("neck03", "head"), ("head", "head"),
                   ("jaw", "jaw"), ("clavicle", "clav"), ("shoulder", "clav"), ("upperarm", "arm"), ("lowerarm", "fore"), ("wrist", "hand"), ("finger1", "hand"), ("metacarpal", "hand"), ("finger", "fing"), ("upperleg", "thigh"), ("lowerleg", "shin"), ("foot", "foot"), ("toe", "toe")):
        if k.startswith(pre): return b + (s if b in ("clav", "arm", "fore", "hand", "fing", "thigh", "shin", "foot", "toe") else "")
    return None
def _map(n):
    while n:
        b = bone_of(n)
        if b: return b
        n = MHP[n]
    return "head"
MH2 = np.array([BI[_map(n)] for n in MHN])
W26 = np.zeros((NV, len(BONES)))
for v in range(NV):
    a, b = base["wOff"][v], base["wOff"][v + 1]; np.add.at(W26[v], MH2[base["wBone"][a:b]], base["wVal"][a:b])
W26 /= np.maximum(W26.sum(1, keepdims=True), 1e-9)
_J = base["meta"]["joints"]
def joint(V, n): return V[_J[n]].mean(0)
HEAD_AT = {"hips": "root", "spine1": "spine05", "spine2": "spine03", "chest": "spine02", "neck": "neck01", "head": "neck03", "jaw": "jaw", "clav": "clavicle", "arm": "upperarm01", "fore": "lowerarm01", "hand": "wrist", "fing": "finger3-1", "thigh": "upperleg01", "shin": "lowerleg01", "foot": "foot", "toe": "toe2-1"}
def skeleton(V):
    J = np.zeros((len(BONES), 3))
    for n, i in BI.items():
        if n == "lids": J[i] = (joint(V, "eye.L____head") + joint(V, "eye.R____head")) / 2; continue
        if n == "hips": J[i] = (joint(V, "upperleg01.L____head") + joint(V, "upperleg01.R____head")) / 2 + [0, .03, 0]; continue
        s = n[-1] if n[-1] in "LR" else ""; k = n[:-1] if s else n; J[i] = joint(V, HEAD_AT[k] + (("." + s) if s else "") + "____head")
    return J
def axis_rot(ax, a):
    ax = ax / np.linalg.norm(ax); c, s = np.cos(a), np.sin(a); x, y, z = ax; K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]); return np.eye(3) + s * K + (1 - c) * K @ K
_wi = None
def relax_hands(V):
    """bake naturally half-curled fingers into the rest pose (MakeHuman rests with splayed, flat hands)"""
    global _wi
    if _wi is None:
        _wi = np.zeros((NV, len(MHN)), np.float32)
        for v in range(NV): a, b = base["wOff"][v], base["wOff"][v + 1]; np.add.at(_wi[v], base["wBone"][a:b], base["wVal"][a:b])
    V = V.copy(); wi = _wi
    for s in "LR":
        w, i1, p1 = joint(V, f"wrist.{s}____head"), joint(V, f"finger2-1.{s}____head"), joint(V, f"finger5-1.{s}____head"); pn = np.cross(i1 - w, p1 - w); pn /= np.linalg.norm(pn)
        if s == "R": pn = -pn            # same side of the hand (back/palm) on both hands
        out = V.copy(); mid = joint(V, f"finger3-2.{s}____head") - joint(V, f"finger3-1.{s}____head")
        for f, c in {1: (.05, .22, .25), 2: (.34, .42, .22), 3: (.40, .5, .26), 4: (.46, .55, .28), 5: (.5, .58, .3)}.items():
            js = [joint(V, f"finger{f}-{k}.{s}____head") for k in (1, 2, 3)]; d = js[1] - js[0]; ax = np.cross(pn, d) * CURL; ax /= np.linalg.norm(ax); R = np.eye(3); t = np.zeros(3)
            dp, mp = d - pn * (d @ pn), mid - pn * (mid @ pn); ang = np.arctan2(np.cross(dp, mp) @ pn, dp @ mp) * (.55 if f > 1 else .25)   # close the splay toward the middle finger
            for k in range(3):
                Rk = axis_rot(R @ ax, c[k]) @ (axis_rot(pn, ang) if k == 0 else np.eye(3)); h = R @ js[k] + t; R2 = Rk @ R; t = h - R2 @ js[k]; R = R2
                n = f"finger{f}-{k + 1}.{s}"; out += wi[:, MHN.index(n)][:, None] * (V @ R.T + t - V)
        V = out
    return V
CURL = 1
def identity(row):
    i, sex, age, race, mus, wei, hei, skin, tone, eyes, brow, beard, seed, tags = row; r = np.random.default_rng(seed)
    ex = {n: float(np.clip(r.normal(0, .55), -1, 1)) * k for n, k in FACE}; ex[SHAPES[seed % len(SHAPES)]] = .35 * r.random()
    pre = "expression/units/" + ("african" if race[0] > .5 else "asian" if race[1] > .5 else "caucasian") + "/"
    ex |= {pre + "mouth-corner-puller": .16 + .12 * r.random(), pre + "eyebrows-left-inner-up": .22, pre + "eyebrows-right-inner-up": .22}
    if sex == 0: ex |= {"eyebrows/eyebrows-angle-up": .15, "eyes/*eye-scale-incr": .15}
    if "old" in tags: ex |= {"head/head-age-incr": .35, "eyes/*eye-bag-incr": .4, "neck/neck-double-incr": .3}
    hei = .5 + (hei - .5) * .42 if age > .2 else hei; V = human(sex, age, race, mus, wei, hei, .62, .42, .62, ex); V = relax_hands(V); V[:, 1] -= V[:NBODY, 1].min(); V[:, 2] -= skeleton(V)[0][2]; return V

# ---------------------------------------------------------------- geometry helpers
def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)
def q2t(q): q = np.asarray(q).reshape(-1, 4).astype(np.int64); F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); return F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
def fit(px, V):
    S = np.array([(abs(V[t[0], i] - V[t[1], i]) / t[2] if t else .1) for i, t in enumerate(px["meta"]["scale"])]) if px["meta"].get("scale") else np.full(3, .1)
    r = px["refs"].reshape(-1, 3).astype(np.int64); w = px["weights"].reshape(-1, 3).astype(float); o = px["offsets"].reshape(-1, 3).astype(float); return (V[r] * w[..., None]).sum(1) + o * S
def split_uv(fv, fu, uv):
    """quads with separate uv index -> (src vertex, uv, tris)"""
    q = np.asarray(fv).reshape(-1, 4).astype(np.int64); u = np.asarray(fu).reshape(-1, 4).astype(np.int64); un, inv = np.unique(q * (1 << 20) + u, return_inverse=True); return un >> 20, np.asarray(uv).reshape(-1, 2)[un & ((1 << 20) - 1)].astype(float), q2t(inv.reshape(-1, 4))

# ---------------------------------------------------------------- wardrobe
sys.path.insert(0, str(WORK.parent / "py"))         # numba, meshoptimizer, embreex, trimesh (pip install --target)
import numba as nb
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
STD = [(5399, 11998), (791, 881), (962, 5320)]      # head size reference verts (x, y, z)
def std_scale(V): return np.array([abs(V[a, i] - V[b, i]) for i, (a, b) in enumerate(STD)])
_ref = {}
def refbody(sex):
    if sex not in _ref: _ref[sex] = identity(("ref", sex, .5, (.2, .3, .5), .5, .5, .5, None, None, None, None, 0, 5, ""))
    return _ref[sex]
def comps(q, n):
    G = coo_matrix((np.ones(q.size), (q.ravel(), np.roll(q, 1, 1).ravel())), (n, n)); return connected_components(G, False)[1]
class Ray:
    def __init__(s, P, F):
        import trimesh; from trimesh.ray.ray_pyembree import RayMeshIntersector
        s.m = trimesh.Trimesh(np.asarray(P, float), np.asarray(F), process=False); s.r = RayMeshIntersector(s.m)
    def first(s, o, d):          # distance to first hit (inf = none)
        i, r, loc = s.r.intersects_id(o, d, multiple_hits=False, return_locations=True); t = np.full(len(o), np.inf); t[r] = np.linalg.norm(loc - o[r], axis=1); return t
def hemi(n):
    k = np.arange(n) + .5; ph = np.pi * (1 + 5 ** .5) * k; z = np.sqrt(1 - k / n); r = np.sqrt(1 - z * z); return np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)      # cosine weighted
def frames(N):
    a = np.where(np.abs(N[:, :1]) > .7, [[0., 1, 0]], [[1., 0, 0]]); t = np.cross(a, N); t /= np.linalg.norm(t, axis=1, keepdims=True); return t, np.cross(N, t)
def occlusion(ray, P, N, n=40, far=.5, cone=1.):
    t, b = frames(N); H = hemi(n); H = H[H[:, 2] > 1 - cone] if cone < 1 else H; D = (t[:, None] * H[None, :, :1] + b[:, None] * H[None, :, 1:2] + N[:, None] * H[None, :, 2:]).reshape(-1, 3)
    return ray.first(np.repeat(P + N * 4e-4, len(H), 0), D).reshape(len(P), len(H))
def body_faces(V=None): return q2t(FV[FV.max(1) < NBODY])

class Item:
    """refs/w/off per final (uv-split) vertex; uv in source texture space, v up; slot per vertex; F tris"""
    def __init__(s, name, kind, sex=1): s.name, s.kind, s.sex, s.slots, s.flags = name, kind, sex, {}, 0
def from_mh(name, kind, src, sex, cat="outfits", keep=None, slots=None, island=False):
    """keep(ctx)->face mask; slots: list of (slot id, fn(ctx)->face mask) applied in order. ctx has comp ids sorted by size, ref positions etc."""
    it = item(cat, src); px = pack(it["file"]); V = refbody(sex); Q = fit(px, V); q = px["faceVerts"].reshape(-1, 4).astype(np.int64); fu = px["faceUVs"].reshape(-1, 4).astype(np.int64); uv = px["uvs"].reshape(-1, 2).astype(float)
    lab = comps(q, len(Q))[q[:, 0]]; isl = comps(fu, len(uv))[fu[:, 0]]; order = np.argsort(-np.bincount(lab)); rank = np.empty(len(order), int); rank[order] = range(len(order))
    c = dict(comp=rank[lab], isl=isl, cen=Q[q].mean(1), uvc=uv[fu].mean(1), q=q, Q=Q, uv=uv, fu=fu); c["islc"] = np.stack([np.bincount(isl, c["uvc"][:, k]) / np.maximum(np.bincount(isl), 1) for k in (0, 1)], 1)[isl]
    fs = np.zeros(len(q), int)
    for sl, fn in slots or []: fs[fn(c)] = sl
    k = keep(c) if keep else np.ones(len(q), bool); q, fu, fs = q[k], fu[k], fs[k]
    un, inv = np.unique(q * (1 << 34) + fu * 16 + fs[:, None], return_inverse=True); src_v = (un >> 34).astype(int); ui = ((un >> 4) & ((1 << 30) - 1)).astype(int)
    r = Item(name, kind, sex); r.refs = px["refs"].reshape(-1, 3)[src_v].astype(int); r.w = px["weights"].reshape(-1, 3)[src_v].astype(float)
    S = np.array([(abs(V[t[0], i] - V[t[1], i]) / t[2] if t else .1) for i, t in enumerate(px["meta"]["scale"])]); r.off = px["offsets"].reshape(-1, 3)[src_v] * S / std_scale(V)
    r.uv = uv[ui]; r.slot = (un & 15).astype(int); r.F = q2t(inv.reshape(-1, 4)); r.tex = it["material"]["diffuse"]; r.nrm = it["material"].get("normal"); Nq = normals(Q, q2t(px["faceVerts"])); r.N = Nq[src_v]; r.srcv = src_v
    r.dbl = it["material"].get("doubleSided", False); return r
def pos(it, V): return (V[it.refs] * it.w[..., None]).sum(1) + it.off * std_scale(V)
def bind(name, kind, sex, P, F, uv, slot, region="body", N=None):
    """attach free geometry (modelled around refbody(sex)) to the nearest body / helper surface"""
    import trimesh
    V = refbody(sex); f = {"body": body_faces(), "tights": q2t(GR["helper-tights"]), "skirt": np.concatenate([q2t(GR["helper-tights"]), q2t(GR["helper-skirt"])]), "skirtonly": q2t(GR["helper-skirt"])}[region]
    if region == "body" and kind in ("hair", "head"): f = f[V[f].mean(1)[:, 1] > joint(V, "neck01____head")[1]]
    m = trimesh.Trimesh(V, f, process=False); cp, _, ti = trimesh.proximity.closest_point(m, P); t = V[f[ti]]; b = trimesh.triangles.points_to_barycentric(t, cp)
    r = Item(name, kind, sex); r.refs = f[ti].astype(int); r.w = np.clip(np.nan_to_num(b, nan=1 / 3), 0, 1); r.w /= r.w.sum(1, keepdims=True); r.off = (P - (V[r.refs] * r.w[..., None]).sum(1)) / std_scale(V)
    r.uv, r.F, r.slot = np.asarray(uv, float), np.asarray(F), np.full(len(P), slot) if np.isscalar(slot) else slot; r.N = normals(P, r.F) if N is None else N; r.tex = r.nrm = None; r.dbl = False; return r
def merge(name, kind, items):
    r = Item(name, kind, items[0].sex); o = np.r_[0, np.cumsum([len(i.refs) for i in items])]
    for k in ("refs", "w", "off", "uv", "slot", "N"): setattr(r, k, np.concatenate([getattr(i, k) for i in items]))
    r.F = np.concatenate([i.F + a for i, a in zip(items, o)]); r.parts = [(i, a, b) for i, a, b in zip(items, o, o[1:])]; r.tex = items[0].tex; r.nrm = items[0].nrm; r.dbl = any(i.dbl for i in items); return r
def groups():
    g, d = None, {}
    for l in open(os.environ.get("MH_BASE_OBJ", "/home/user/makehumancommunity/makehuman/makehuman/data/3dobjs/base.obj")):
        if l.startswith("g "): g = l.split()[1]
        elif l.startswith("f ") and "joint" not in g: d.setdefault(g, []).append([int(x.split("/")[0]) - 1 for x in l.split()[1:5]])
    return {k: np.array(v) for k, v in d.items()}
GR = groups()

# ---------------------------------------------------------------- item list.  slots: 0 as painted, 1-3 dyeable (grey detail x tint), 4 denim/keep-colour x tint, 5 hair, 6 skin, 7 eye
C = lambda *k: (lambda c: np.isin(c["comp"], k))
ALL = lambda c: np.ones(len(c["comp"]), bool)
def ibox(x0, y0, x1, y1): return lambda c: (c["islc"][:, 0] >= x0) & (c["islc"][:, 0] <= x1) & (c["islc"][:, 1] >= y0) & (c["islc"][:, 1] <= y1)
def low(y): return lambda c: c["cen"][:, 1] < y
def base_items():
    I = []; add = lambda *a, **k: I.append(from_mh(*a, **k))
    add("t_shirt", "top", "male_casualsuit01", 1, keep=lambda c: ~ibox(.35, 0, .72, 1)(c) & (c["cen"][:, 1] > .5), slots=[(1, ALL)])
    add("t_long", "top", "male_casualsuit02", 1, keep=C(0), slots=[(1, ALL)])
    add("t_button", "top", "male_casualsuit03", 1, keep=C(0), slots=[(1, ALL)])
    add("t_tee", "top", "male_casualsuit04", 1, keep=C(1), slots=[(1, ALL)])
    add("t_jacket", "top", "male_casualsuit05", 1, keep=C(0, 2, 3), slots=[(1, ALL), (2, C(2))])
    add("t_wtee", "top", "male_casualsuit06", 1, keep=C(0), slots=[(1, ALL)])
    add("t_suit", "top", "male_elegantsuit01", 1, keep=C(0), slots=[(1, ALL), (0, lambda c: ibox(.33, .78, .52, 1)(c) | ibox(.3, .5, .4, .84)(c))])
    add("f_tee", "top", "female_casualsuit01", 0, keep=C(0), slots=[(1, ALL)])
    add("f_blouse", "top", "female_elegantsuit01", 0, keep=C(0), slots=[(1, ALL)])
    add("f_crop", "top", "female_sportsuit01", 0, keep=C(0), slots=[(1, ALL)])
    add("f_blazer", "top", "toigo_female_suit", 0, keep=C(0, 3), slots=[(1, ALL), (0, C(3))])
    add("b_jeans", "bottom", "male_casualsuit04", 1, keep=C(0), slots=[(4, ALL)])
    add("b_suit", "bottom", "male_elegantsuit01", 1, keep=C(1), slots=[(3, ALL)])
    add("b_shorts", "bottom", "male_casualsuit06", 1, keep=lambda c: C(1)(c) & (c["cen"][:, 1] > .50), slots=[(3, ALL)])
    add("f_jeans", "bottom", "female_casualsuit01", 0, keep=C(1), slots=[(4, ALL)])
    add("f_shorts", "bottom", "female_casualsuit02", 0, keep=C(0, 1), slots=[(4, ALL)])
    add("f_skirt", "bottom", "female_elegantsuit01", 0, keep=C(1), slots=[(3, ALL)])
    add("f_legg", "bottom", "female_sportsuit01", 0, keep=C(1), slots=[(3, ALL)])
    add("d_bodice", "dress", "toigo_bodice_dress_with_lace_ruffle_skirt", 0, slots=[(1, ALL)])
    add("d_midi", "dress", "toigo_halter_dress_midi", 0, slots=[(1, ALL)])
    add("d_tunic", "dress", "wdg_mycenaean_tunic", 0, slots=[(1, ALL)])
    add("d_tier", "dress", "toigo_dress_with_tiered_skirt", 0, slots=[(1, ALL)])
    add("o_work", "dress", "male_worksuit01", 1, keep=C(0, 1, 2, 3, 4), slots=[(4, ALL), (1, C(1))])
    add("s_brown", "shoes", "shoes01", 1, cat="shoes"); add("s_black", "shoes", "shoes04", 1, cat="shoes")
    add("s_sneak", "shoes", "shoes02", 1, cat="shoes", slots=[(2, C(0, 1)), (0, C(2, 3))]); add("s_run", "shoes", "shoes06", 1, cat="shoes", slots=[(2, C(0, 1))])
    add("s_boot", "shoes", "shoes03", 1, cat="shoes"); add("s_flat", "shoes", "shoes04", 0, cat="shoes", keep=C(0, 1), slots=[(2, ALL)])
    for n, s, sex in (("h_crop", "short01", 1), ("h_short", "short02", 1), ("h_slick", "short04", 1), ("h_afro", "afro01", 1), ("h_fringe", "short03", 0), ("h_long", "long01", 0), ("h_bob", "bob01", 0), ("h_pony", "ponytail01", 0), ("h_bun", "rehmanpolanski_hair_bun_brown", 0),
                      ("h_blunt", "toigo_blunt_bob", 0), ("h_bangs", "toigo_blunt_bob_with_bangs", 0), ("h_braid", "braid01", 0), ("h_locs", "culturalibre_hair_01", 0)):
        add(n, "hair", s, sex, cat="hair", slots=[(5, ALL)])
    add("lash", "lash", "eyelashes01", 0, cat="eyelashes", slots=[(5, ALL)])
    return I
BUDGET = {"top": (2600, 900, 260, 60), "bottom": (1500, 600, 180, 50), "dress": (3800, 1300, 380, 90), "shoes": (1100, 340, 90, 24), "hair": (2600, 900, 260, 60), "lash": (184, 0, 0, 0), "head": (900, 360, 120, 40), "prop": (700, 260, 90, 24)}

# ---------------------------------------------------------------- finishing: LODs, AO, skin cover
def simplify(P, N, uv, F, target, err=.05, slot=None):
    import meshoptimizer as mo
    if len(F) <= target: return F
    P = np.asarray(P, np.float32); ext = float((P.max(0) - P.min(0)).max()); at = np.concatenate([N * .5, uv * .6] + ([slot[:, None] * 1.] if slot is not None else []), 1).astype(np.float32); w = np.ones(at.shape[1], np.float32)
    import ctypes; Z = ctypes.c_size_t; P, at = np.ascontiguousarray(P), np.ascontiguousarray(at)       # the binding declares no argtypes: pass exact C types
    for opt, e in ((mo.SIMPLIFY_PRUNE, err), (0, err), (0, 1.)):
        d = np.zeros(F.size, np.uint32); n = mo.simplify_with_attributes(d, F.ravel().astype(np.uint32), P, at, w, index_count=Z(F.size), vertex_count=Z(len(P)), vertex_positions_stride=Z(12), vertex_attributes_stride=Z(4 * at.shape[1]), attribute_count=Z(at.shape[1]), target_index_count=Z(int(target) * 3), target_error=ctypes.c_float(e), options=ctypes.c_uint(opt))
        if target * 3 * .6 <= n <= target * 3 * 1.35: return d[:n].reshape(-1, 3).astype(np.int64)
    return cluster(P, F, target)
def cluster(P, F, target):
    """vertex clustering on a grid sized to reach the target; keeps original vertices"""
    lo, hi = .002, float((P.max(0) - P.min(0)).max()) / 2; best = F
    for _ in range(18):
        h = (lo + hi) / 2; g = np.floor((P - P.min(0)) / h).astype(np.int64); k = g[:, 0] * 1000003 + g[:, 1] * 1009 + g[:, 2]; used = np.unique(F); u, inv = np.unique(k[used], return_inverse=True); c = np.stack([np.bincount(inv, P[used, j]) for j in range(3)], 1) / np.bincount(inv)[:, None]; dd = ((P[used] - c[inv]) ** 2).sum(1); o = np.lexsort((dd, inv)); rep = used[o[np.r_[True, inv[o][1:] != inv[o][:-1]]]]; m = np.zeros(len(P), np.int64); m[used] = rep[inv]
        T = m[F]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]; T = T[np.unique(np.sort(T, 1), axis=0, return_index=True)[1]] if len(T) else T
        if len(T) > target: lo = h
        else:
            hi = h
            if len(T) > target * .5: best = T
    return best
COVER = {}
def finish(it, near=None):
    V = refbody(it.sex); P = pos(it, V); bad = np.abs(it.w).max(1) > 3
    if bad.any() and not bad.all():          # wildly extrapolated bindings: borrow the binding of the nearest sane vertex, keep the position
        from scipy.spatial import cKDTree
        j = np.flatnonzero(~bad)[cKDTree(P[~bad]).query(P[bad])[1]]; it.refs[bad] = it.refs[j]; it.w[bad] = it.w[j]; it.off[bad] = (P[bad] - (V[it.refs[bad]] * it.w[bad][..., None]).sum(1)) / std_scale(V); print(it.name, "rebound", bad.sum(), "residual", np.abs(pos(it, V) - P).max())
    b = BUDGET[it.kind]; lods = [simplify(P, it.N, it.uv, it.F, b[0], slot=it.slot)] if b[0] else [it.F]
    for t in b[1:]: lods.append(simplify(P, it.N, it.uv, lods[-1], t, .2) if t else np.zeros((0, 3), np.int64))
    used = np.unique(np.concatenate([l.ravel() for l in lods])); mp = np.full(len(P), -1); mp[used] = np.arange(len(used))
    bf = body_faces(); occ = Ray(np.concatenate([V, P]), np.concatenate([bf, it.F + NV])); N = it.N[used]
    r = occlusion(occ, P[used] + (N * .002 if it.kind != "hair" else N * .004), N, 48, .6); it.ao = np.clip(np.minimum(r / .35, 1).mean(1) * 1.15, .12, 1)
    if it.kind in ("top", "bottom", "dress", "shoes", "head"):          # skin hidden by this garment
        bn = normals(V, bf); rr = occlusion(Ray(P, it.F), V[:NBODY], bn[:NBODY], 40, .6, .45); c = (rr < (.12 if it.kind != "head" else .06)).mean(1) > .85; ri = occlusion(Ray(P, it.F), V[:NBODY], -bn[:NBODY], 12, .6, .2); c |= (ri < .025).mean(1) > .6      # cloth just outside, or just inside a tight fit
        e = np.concatenate([bf[:, [0, 1]], bf[:, [1, 2]], bf[:, [2, 0]]]); e = e[(e < NBODY).all(1)]
        for _ in range(6): num = np.bincount(e[:, 0], c[e[:, 1]], NBODY) + np.bincount(e[:, 1], c[e[:, 0]], NBODY); den = np.bincount(e.ravel(), minlength=NBODY); c = c | (num > .62 * np.maximum(den, 1))
        COVER[it.name] = c
    w = np.einsum("ik,ikb->ib", it.w[used], W26[it.refs[used]]); w = np.maximum(w, 0); top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1); it.bi, it.bw = top, tw / tw.sum(1, keepdims=True)
    for k in ("refs", "w", "off", "uv", "slot", "N"): setattr(it, k, getattr(it, k)[used])
    it.lods = [mp[l] for l in lods]; it.P = P[used]; return it

# ---------------------------------------------------------------- texture atlases
@nb.njit(cache=True)
def _ras(uv, F, val, S, out, cov, pad):
    for f in range(len(F)):
        a, b, c = F[f]; x0, y0 = uv[a]; x1, y1 = uv[b]; x2, y2 = uv[c]; ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-12: continue
        for y in range(max(0, int(min(y0, y1, y2) - pad)), min(S[0] - 1, int(max(y0, y1, y2) + pad)) + 1):
            for x in range(max(0, int(min(x0, x1, x2) - pad)), min(S[1] - 1, int(max(x0, x1, x2) + pad)) + 1):
                p, q = x + .5, y + .5; w0 = ((x1 - p) * (y2 - q) - (x2 - p) * (y1 - q)) / ar; w1 = ((x2 - p) * (y0 - q) - (x0 - p) * (y2 - q)) / ar; w2 = 1 - w0 - w1
                if w0 < -.001 or w1 < -.001 or w2 < -.001: continue
                cov[y, x] = 1
                for k in range(val.shape[1]): out[y, x, k] = w0 * val[a, k] + w1 * val[b, k] + w2 * val[c, k]
def uvraster(uv_px, F, val, h, w):
    out = np.zeros((h, w, val.shape[1])); cov = np.zeros((h, w), np.uint8); _ras(np.asarray(uv_px, float), np.asarray(F, np.int64), np.asarray(val, float), (h, w), out, cov, 1); return out, cov > 0
s2l = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
l2s = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)
def fill(img, ok, it=4):
    """push valid pixels outward (texture padding / inpainting)"""
    i = nd.distance_transform_edt(~ok, return_distances=False, return_indices=True); return img[i[0], i[1]]
def dye(rgb, m, clean=True):
    """grey fabric detail with mean .5 linear inside mask m; prints and stripes of the source shirt removed"""
    lum = rgb @ np.array([.3, .55, .15]); med = np.median(lum[m]) if m.any() else .5; ok = m.copy()
    if clean:
        cm = np.median(rgb[m], 0); hue = np.abs(rgb / (lum[..., None] + .01) - cm / (cm @ [.3, .55, .15] + .01)).sum(-1); bad = m & ((hue > .9) | (lum > med * 1.75) | (lum < med * .45)); bad = nd.binary_dilation(bad, iterations=5) & m
        if bad.sum() < .5 * m.sum(): ok &= ~bad
    b = nd.gaussian_filter(np.where(ok, lum, 0), 14) / np.maximum(nd.gaussian_filter(ok.astype(float), 14), 1e-4); hi = np.where(ok, lum / np.maximum(b, 1e-3), 1); rnd = np.random.default_rng(1).normal(1, .04, lum.shape)
    v = np.where(ok, lum, b * nd.gaussian_filter(rnd, .7)); return np.clip(v / max(med, 1e-3) * .5, 0, 1), hi
SHEET = 1024
class Atlas:
    """max-rects packing into SHEET x SHEET layers; earlier layers are back-filled"""
    def __init__(s, ch): s.ch, s.layers, s.free = ch, [], []
    def place(s, h, w):
        for L in range(len(s.layers) + 1):
            if L == len(s.layers): s.layers.append([np.zeros((SHEET, SHEET, c), np.float32) for c in s.ch]); s.free.append([(0, 0, SHEET, SHEET)])
            fit = [(min(fw - w, fh - h), y, x) for x, y, fw, fh in s.free[L] if fw >= w and fh >= h]
            if not fit: continue
            _, y, x = min(fit); out = []
            for a, b, fw, fh in s.free[L]:
                if x >= a + fw or x + w <= a or y >= b + fh or y + h <= b: out.append((a, b, fw, fh)); continue
                if x > a: out.append((a, b, x - a, fh))
                if x + w < a + fw: out.append((x + w, b, a + fw - x - w, fh))
                if y > b: out.append((a, b, fw, y - b))
                if y + h < b + fh: out.append((a, y + h, fw, b + fh - y - h))
            s.free[L] = [r for i, r in enumerate(out) if not any(j != i and q[0] <= r[0] and q[1] <= r[1] and q[0] + q[2] >= r[0] + r[2] and q[1] + q[3] >= r[1] + r[3] and (q != r or j < i) for j, q in enumerate(out))]
            return L, y, x
def bake(items, cloth, hair):
    seen = {}
    for it in sorted([i for i in items if i.tex or getattr(i, "paint", None)], key=lambda i: -crop(i)[1][0]):
        (x0, y0), (h, w), s = crop(it); at = hair if it.kind in ("hair", "lash") else cloth; L, oy, ox = at.place(h, w); it.layer = L
        px = np.stack([(it.uv[:, 0] * s - x0), ((1 - it.uv[:, 1]) * s - y0)], 1)
        if getattr(it, "paint", None): img, nr = it.paint(it, px, h, w)
        else:
            im = Image.open(A / "textures" / it.tex).convert("RGBA").resize((s, s), Image.LANCZOS).crop((x0, y0, x0 + w, y0 + h)); a = np.asarray(im, np.float32) / 255; rgb = s2l(a[..., :3]); full = it.lods[0]
            if at is hair:
                al = a[..., 3]; lum = rgb @ np.array([.3, .5, .2]); m = al > .4; med = np.median(lum[m]); lo = nd.gaussian_filter(np.where(m, lum, 0), 9) / np.maximum(nd.gaussian_filter(m.astype(float), 9), 1e-3); g = np.clip(.5 * (lum / np.maximum(lo, 1e-3)) ** .8 * (.55 + .45 * np.clip(lo / med, .2, 1.8)), 0, 1)
                g = fill(g, al > .25); img = np.dstack([g, g, g, al])
                if it.kind == "lash": img[..., :3] = .05
            else:
                img = rgb.copy(); sl = it.slot[full].max(1)
                for k in (1, 2, 3):
                    if (sl == k).any():
                        _, m = uvraster(px, full[sl == k], np.zeros((len(px), 1)), h, w); m = nd.binary_dilation(m, iterations=2); d, _ = dye(rgb, m, it.kind != "shoes" and it.name not in ("d_bodice", "d_midi", "d_tier", "t_button", "f_blouse", "t_suit", "b_suit", "f_blazer", "s_flat")); img = np.where(m[..., None], d[..., None], img)
                _, m = uvraster(px, full, np.zeros((len(px), 1)), h, w); img = fill(img, m)
            nr = None
            if at is cloth:
                if it.nrm: n = Image.open(A / "textures" / it.nrm).convert("RGB").resize((s, s), Image.LANCZOS).crop((x0, y0, x0 + w, y0 + h)); nr = np.asarray(n, np.float32)[..., :2] / 255; nr = np.dstack([nr[..., 0], 1 - nr[..., 1]])
                else: g = nd.gaussian_filter(img.mean(-1), 1.2); nr = np.dstack([.5 - nd.sobel(g, 1) * .35, .5 - nd.sobel(g, 0) * .35]).clip(0, 1)
        at.layers[L][0][oy:oy + h, ox:ox + w] = img
        if at is cloth: at.layers[L][1][oy:oy + h, ox:ox + w] = nr
        it.auv = (px + [ox, oy]) / SHEET
RES = {"hair": .5, "lash": .16, "shoes": .26, "top": .48, "bottom": .46, "dress": .5, "head": .3, "prop": .3}
def crop(it):
    s = int(2048 * RES[it.kind] * getattr(it, "res", 1)); lo, hi = it.uv.min(0), it.uv.max(0); x0, y0 = int(max(0, lo[0] * s - 4)), int(max(0, (1 - hi[1]) * s - 4)); return (x0, y0), (min(SHEET, int((1 - lo[1]) * s + 5) - y0), min(SHEET, int(hi[0] * s + 5) - x0)), s
def save_webp(path, a, q=82, srgb=True):
    a = l2s(np.clip(a[..., :3], 0, 1)) if srgb and a.shape[2] < 4 else np.dstack([l2s(np.clip(a[..., :3], 0, 1)), a[..., 3]]) if srgb else np.dstack([a, np.full(a.shape[:2], .5)]) if a.shape[2] == 2 else a
    OUT.mkdir(parents=True, exist_ok=True); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(path, "WEBP", quality=q, method=6, exact=True); return os.path.getsize(path)

# skin: one 512 px tile per identity.  source rects (px of 2048, y down) -> tile rects
SK = [((1588, 716, 2048, 1404), (0, 0, 344, 512)), ((1290, 340, 2048, 1780), (346, 0, 512, 306)), ((726, 1650, 1580, 2048), (346, 308, 512, 386)), ((0, 40, 1300, 1790), (346, 388, 428, 512)), (None, (430, 388, 512, 470))]
def skin_uv(uv, Fuv):
    """remap MakeHuman uvs (v up) of a triangle list to the tile; returns per-corner uv (y down 0..1) and region"""
    p = np.stack([uv[:, 0] * 2048, (1 - uv[:, 1]) * 2048], 1); t = p[Fuv]; lo, hi = t.min(1), t.max(1); reg = np.full(len(Fuv), 3)
    for k in (2, 1, 0): s = SK[k][0]; reg[(lo[:, 0] >= s[0] - 1) & (lo[:, 1] >= s[1] - 1) & (hi[:, 0] <= s[2] + 1) & (hi[:, 1] <= s[3] + 1)] = k
    t[reg == 3, :, 0] = np.where(t[reg == 3, :, 0] > 1298, 2596 - t[reg == 3, :, 0], t[reg == 3, :, 0])         # the far arm reaches under the head islands: mirror it onto plain skin
    out = np.zeros(t.shape)
    for k in range(4): s, d = SK[k]; m = reg == k; out[m] = ((t[m] - [s[0], s[1]]) / [s[2] - s[0], s[3] - s[1]] * [d[2] - d[0] - 2, d[3] - d[1] - 2] + [d[0] + 1, d[1] + 1]) / 512
    return out, reg
def skin_tile(row, V):
    i, sex, age, race, mus, wei, hei, sk, tone, eyes, brow, beard, seed, tags = row; g = "male" if sex > .5 else "female"
    s = sum(s2l(np.asarray(Image.open(A / "textures" / f"skin_{a}_{e}_{g}.jpg").convert("RGB"), np.float32) / 255) * w for e, a, w in sk) * np.array(tone) ** 1.6; s = s.astype(np.float32)
    # brows and stubble are painted where the front view of the fitted brow cards / jaw falls on the face
    it = item("eyebrows", f"eyebrow{brow:03d}"); px = pack(it["file"]); Q = fit(px, V); sv, buv, bF = split_uv(px["faceVerts"], px["faceUVs"], px["uvs"]); bt = tex(it["material"]["diffuse"], (512, 512)).astype(np.float32) / 255
    x0, y0, x1, y1 = SK[0][0]; f = body_faces_uv(); P = V[f[0]]; N = normals(V, body_faces())[f[0]]; upx = np.stack([UV[f[1], 0] * 2048 - x0, (1 - UV[f[1], 1]) * 2048 - y0], 1); g3, cov = uvraster(upx, f[2], np.concatenate([P, N], 1), y1 - y0, x1 - x0)
    eye = skeleton(V)[BI["lids"]]; R = 2400; w2, h2 = int(.20 * R), int(.10 * R); bpx = np.stack([(Q[sv, 0] + .10) * R, (eye[1] + .07 - Q[sv, 1]) * R], 1); bi, bc = uvraster(bpx, bF, buv, h2, w2); ba = np.zeros((h2, w2), np.float32); tt = bi[bc]; ba[bc] = bt[np.clip(((1 - tt[:, 1]) * 511).astype(int), 0, 511), np.clip((tt[:, 0] * 511).astype(int), 0, 511), 3]
    ix = np.clip(((g3[..., 0] + .10) * R).astype(int), 0, w2 - 1); iy = np.clip(((eye[1] + .07 - g3[..., 1]) * R).astype(int), 0, h2 - 1); al = nd.gaussian_filter(ba, 1.)[iy, ix] * cov * (g3[..., 5] > .1); face = s[y0:y1, x0:x1]
    grey = "old" in tags; hc = np.array([.32, .30, .28] if grey and beard < .5 and sex > .5 or grey else [.012, .008, .006] if race[2] < .7 or eyes in ("darkbrown", "blackbrown") else [.06, .035, .018]); k = (.62 if sex < .5 else .75) * (.55 if "kid" in tags else 1); face[:] = face * (1 - (al * k)[..., None]) + hc * (al * k)[..., None]
    if beard > 0:
        m = joint(V, "jaw____tail") if "jaw____tail" in _J else eye - [0, .1, 0]; y, z, x = g3[..., 1], g3[..., 2], np.abs(g3[..., 0]); mouth = V[MOUTH].mean(0); d = np.hypot((g3[..., 0]) / .030, (y - mouth[1]) / .011); below = np.clip((mouth[1] + .020 - y - .55 * np.clip(x - .03, 0, 1)) / .012, 0, 1)      # below the nose, off the cheeks
        side = np.clip((x - .052) / .008, 0, 1) * np.clip((eye[1] - .035 - y) / .02, 0, 1); a = np.maximum(below * np.clip((d - .85) / .35, 0, 1), side) * np.clip((y - (mouth[1] - .085)) / .02, 0, 1) * cov; n = np.random.default_rng(seed).random(a.shape); n = nd.gaussian_filter1d(n, 2.2, 1); n = np.clip((n - n.mean()) / n.std() * .25 + .62, 0, 1); a = nd.gaussian_filter(a, 4) * np.clip(beard, 0, 1) * (n if beard < 1 else .55 + .45 * n) * .9; face[:] = face * (1 - a[..., None]) + hc * 1.3 * a[..., None]
    im = Image.fromarray((l2s(np.clip(s, 0, 1)) * 255).astype(np.uint8)); T = Image.new("RGB", (512, 512), im.getpixel((900, 500)))
    for r, d in SK[:4]: T.paste(im.crop(r).resize((d[2] - d[0], d[3] - d[1]), Image.LANCZOS), d[:2])
    T.paste(im.getpixel((900, 500)), (498, 250, 512, 307))
    e = np.asarray(Image.open(A / "textures" / f"eyes_{eyes}.png").convert("RGB").resize((82, 82), Image.LANCZOS), np.float32) / 255
    if "brown" in eyes: g0 = e.mean(-1, keepdims=True); e = (g0 * .45 + e * .55) * [1.05, 1, .9]
    d = SK[4][1]; T.paste(Image.fromarray((np.clip(e * .93, 0, 1) * 255).astype(np.uint8)), d[:2]); return T
_bfu = None
def body_faces_uv():
    global _bfu
    if _bfu is None: k = FV.max(1) < NBODY; sv, _, F = split_uv(FV[k], FU[k], UV); un = np.unique(FV[k] * (1 << 20) + FU[k]); _bfu = (un >> 20, un & ((1 << 20) - 1), F)
    return _bfu
_mt = target("expression/units/caucasian/mouth-open"); MOUTH = _mt[0][(np.abs(_mt[1]).max(1) > .5 * np.abs(_mt[1]).max()) & (_mt[0] < NBODY)]; MOUTH = np.array([v for v in MOUTH if BP[v, 2] > np.percentile(BP[MOUTH, 2], 60)])
# eyelids close with one bone: weight = how far MakeHuman's closure expression moves each vertex
for _s in ("left", "right"):
    _i, _d = target(f"expression/units/caucasian/eye-{_s}-closure"); _w = np.clip(-_d[:, 1] / np.percentile(-_d[:, 1], 99.5), 0, 1); W26[_i] *= (1 - _w)[:, None]; W26[_i, BI["lids"]] += _w

# ---------------------------------------------------------------- shared body mesh
def body_mesh():
    """one LOD chain for every identity: face kept dense, torso coarse. returns dict with src vertex, tile uv, region slot, lods"""
    k = FV.max(1) < NBODY; q, u = FV[k], FU[k]; F = q2t(q); Fu = np.concatenate([u[:, [0, 1, 2]], u[:, [0, 2, 3]]])
    if len(F) != len(Fu): Fu = None
    tuv, reg = skin_uv(UV, Fu); key = F * 8 + reg[:, None]; hu = np.round(tuv * 8192).astype(np.int64); full = np.stack([key.ravel(), hu.reshape(-1, 2)[:, 0], hu.reshape(-1, 2)[:, 1]], 1); un, inv = np.unique(full, axis=0, return_inverse=True); inv = inv.reshape(-1, 3); src = un[:, 0] >> 3; uv = un[:, 1:] / 8192
    V = refbody(.5); N = normals(V, body_faces()); ao = occlusion(Ray(V, body_faces()), V[:NBODY], N[:NBODY], 48, .6); ao = np.clip(np.minimum(ao / .25, 1).mean(1) * 1.1, 0, 1); neck = joint(V, "neck01____head")[1]; hand = np.zeros(NV); hand[:] = W26[:, [BI["handL"], BI["fingL"], BI["handR"], BI["fingR"]]].sum(1)
    P = V[src]; nn = N[src]; hid = (ao[src] < .03)[inv].all(1); inv = inv[~hid]; cy = P[inv].mean(1); part = np.where(cy[:, 1] > neck + .02, 0, np.where(hand[src][inv].mean(1) > .5, 1, 2)); L = []
    for b in ((5200, 1500, 2400), (1500, 420, 800), (420, 110, 260), (90, 24, 60)):
        s0 = L[-1] if L else inv; p0 = np.where(P[s0].mean(1)[:, 1] > neck + .02, 0, np.where(hand[src][s0].mean(1) > .5, 1, 2)); L.append(np.concatenate([simplify(P, nn, uv, s0[p0 == j], b[j], .02 if not L else .2) for j in range(3)]))
    used = np.unique(np.concatenate([l.ravel() for l in L])); mp = np.full(len(src), -1); mp[used] = np.arange(len(used)); w = W26[src[used]]; top = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top, 1)
    e = pack("proxies/eyes_low-poly.pack"); es, eu, eF = split_uv(e["faceVerts"], e["faceUVs"], e["uvs"]); d = SK[4][1]
    return dict(src=src[used], uv=uv[used], ao=ao[src[used]], bi=top, bw=tw / tw.sum(1, keepdims=True), lods=[mp[l] for l in L], eye=dict(refs=e["refs"].reshape(-1, 3)[es].astype(int), w=e["weights"].reshape(-1, 3)[es], off=e["offsets"].reshape(-1, 3)[es] * np.array([(abs(refbody(.5)[t[0], i] - refbody(.5)[t[1], i]) / t[2]) for i, t in enumerate(e["meta"]["scale"])]) / std_scale(refbody(.5)), uv=np.stack([(d[0] + eu[:, 0] * 82) / 512, (d[1] + (1 - eu[:, 1]) * 82) / 512], 1), F=eF))

# ---------------------------------------------------------------- motion.  Local rotations in rest-aligned world axes: identity = rest pose for every bone
def qm(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def mq(m):
    t = np.trace(m)
    if t > 0: s = np.sqrt(t + 1) * 2; q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2; q = [0, 0, 0, (m[k, j] - m[j, k]) / s]; q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s
    return np.array(q)
def swing(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c); return np.eye(3) if s < 1e-7 else axis_rot(c, np.arctan2(s, a @ b))
def eul(x=0, y=0, z=0): x, y, z = np.radians([x, y, z]); return axis_rot(np.array([0, 1., 0]), y) @ axis_rot(np.array([1., 0, 0]), x) @ axis_rot(np.array([0, 0, 1.]), z)
CM = {"Hips": "hips", "Spine": "spine1", "Spine1": "spine2", "Spine2": "chest", "Neck": "neck", "Head": "head", "LeftShoulder": "clavL", "LeftArm": "armL", "LeftForeArm": "foreL", "LeftHand": "handL", "RightShoulder": "clavR", "RightArm": "armR", "RightForeArm": "foreR", "RightHand": "handR",
      "LeftUpLeg": "thighL", "LeftLeg": "shinL", "LeftFoot": "footL", "RightUpLeg": "thighR", "RightLeg": "shinR", "RightFoot": "footR"}
TIP = {"arm": "fore", "fore": "hand", "hand": "fing", "thigh": "shin", "shin": "foot"}
class Motion:
    def __init__(s):
        s.V = refbody(.5); s.J = skeleton(s.V); s.leg = s.J[BI["hips"]][1]; js = WORK / "ara3d" / "mocap.json"
        if not js.exists(): subprocess.run(["node", str(ROOT / "pipeline" / "build_people_mocap.mjs"), str(WORK / "ara3d/package/dist/index.js"), str(js)], check=True, stdout=subprocess.DEVNULL)
        s.src = json.load(open(js)); s.clips = []; foot = np.nonzero(W26[:NBODY, [BI["footL"], BI["toeL"], BI["footR"], BI["toeR"]]].sum(1) > .8)[0]; s.sole = foot[s.V[foot, 1] < .02]
    def rd(s, b): t = TIP[b[:-1]] + b[-1]; return s.J[BI[t]] - s.J[BI[b]]
    def cmu(s, name):
        """list of (world rotation dict, hips (x,y,z) in hip heights)"""
        import base64
        m = s.src[name]; n, k = m["frames"], len(m["bones"]); q = np.frombuffer(base64.b64decode(m["rot"]), "<i2").reshape(n, k, 4) / 32767; h = np.frombuffer(base64.b64decode(m["hips"]), "<i2").reshape(n, 3) / 10000; pre = {}
        for b in m["bones"]:
            t = CM[b]; B = qm(m["bias"][b]) if b in m["bias"] else np.eye(3); d = m["dir"].get(b); pre[b] = B @ (swing(s.rd(t), np.array(d)) if d else np.eye(3))
        out = []
        for f in range(n):
            R = {CM[b]: qm(q[f, i] / np.linalg.norm(q[f, i])) @ pre[b] for i, b in enumerate(m["bones"])}; R["toeL"], R["toeR"], R["lids"], R["jaw"] = R["footL"], R["footR"], R["head"], R["head"]; R["fingL"], R["fingR"] = R["handL"], R["handR"]; out.append((R, h[f] - [0, 0, 0]))
        return out, m
    def fk(s, R, h):
        T = np.zeros((26, 3)); W = np.zeros((26, 3, 3))
        for b, i in BI.items(): W[i] = R[b]; T[i] = np.array([h[0], h[1], h[2]]) * s.leg if PAR[i] < 0 else T[PAR[i]] + W[PAR[i]] @ (s.J[i] - s.J[PAR[i]])
        return W, T
    def skin(s, R, h, idx): W, T = s.fk(R, h); p = s.V[idx]; return np.einsum("vb,bvk->vk", W26[idx], np.einsum("bij,bvj->bvi", W, p[None] - s.J[:, None]) + T[:, None])
    def level(s, fr, run=False):
        """flatten stance feet, bend toes at push-off, keep the lower foot on the ground"""
        an = np.array([[s.fk(R, h)[1][BI[f]][1] for f in ("footL", "footR")] for R, h in fr])
        for j, f in enumerate("LR"):
            st = np.argsort(an[:, j])[:max(3, int(len(fr) * .3))]; up = np.mean([fr[i][0]["foot" + f][:, 1] for i in st], 0); fw = np.mean([fr[i][0]["foot" + f][:, 2] for i in st], 0); fix = swing(up, np.array([0, 1., 0])); fw = fix @ fw; yaw = np.degrees(np.arctan2(fw[0], fw[2])); want = np.clip(yaw, -12, 12) if run else (7 if f == "L" else -7); fix = eul(y=want - yaw) @ fix
            for i, (R, h) in enumerate(fr):
                R["foot" + f] = fix @ R["foot" + f]; z = R["foot" + f][:, 2]; p = np.degrees(np.arcsin(np.clip(-z[1], -1, 1))); near = np.clip(1 - (an[i, j] - an[:, j].min() - .05) / .10, 0, 1); R["toe" + f] = R["foot" + f] @ eul(x=-np.clip(p, 0, 45) * near)
        y = np.array([s.skin(R, h, s.sole)[:, 1].min() for R, h in fr]); c = np.full(len(y), np.percentile(y, 12)) if run else nd.gaussian_filter1d(y, 1.2, mode="wrap"); return [(R, h - [0, c[i] / s.leg, 0]) for i, (R, h) in enumerate(fr)]
    def stride(s, fr):
        """travel per cycle (in hip heights) that keeps the planted sole still"""
        n = len(fr) - 1; P = np.array([s.skin(R, h, s.sole) for R, h in fr[:n]]); v = [(P[(i + 1) % n][k, 2] - P[i][k, 2]).mean() for i in range(n) for k in [np.argsort(P[i][:, 1])[:12]] if P[i][:, 1].min() < .015]; return float(-np.median(v) * n / s.leg)
    def leg_ik(s, R, h, side, foot, yaw, knee=(0, 0, 1)):
        W, T = s.fk(R, h); a, k, f = (s.J[BI[b + side]] for b in ("thigh", "shin", "foot")); hip = T[BI["thigh" + side]]; l1, l2 = np.linalg.norm(k - a), np.linalg.norm(f - k); d = foot - hip; L = min(np.linalg.norm(d), (l1 + l2) * .9995); d /= np.linalg.norm(d); ca = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L); kn = np.array(knee, float) + [np.sin(np.radians(yaw)), 0, 0]; pole = kn - d * (kn @ d); pole /= np.linalg.norm(pole)
        kp = hip + d * l1 * ca + pole * l1 * np.sqrt(max(0, 1 - ca * ca)); B = eul(y=yaw * .6); R["thigh" + side] = swing(B @ (k - a), kp - hip) @ B; R["shin" + side] = swing(R["thigh" + side] @ (f - k), hip + d * L - kp) @ R["thigh" + side]; R["foot" + side] = eul(y=yaw); R["toe" + side] = R["foot" + side]
    def arm(s, R, side, up, fore, hand=(0, 0, 0), tw=0):
        """up/fore: direction of upper arm / forearm in the chest frame (x = outwards, y up, z forward)"""
        m = 1 if side == "L" else -1; C = R["chest"]; u, f = (C @ (np.array(v, float) * [m, 1, 1]) for v in (up, fore)); R["clav" + side] = C; R["arm" + side] = swing(C @ s.rd("arm" + side), u) @ C
        F = swing(R["arm" + side] @ s.rd("fore" + side), f) @ R["arm" + side]; f = f / np.linalg.norm(f); F = axis_rot(f, np.radians(tw * m)) @ F; R["fore" + side] = F; e = eul(hand[0], hand[1] * m, hand[2] * m); R["hand" + side] = F @ e; R["fing" + side] = R["hand" + side]
    def stand(s, sway=0., roll=0., lean=0., turn=0., head=(0, 0), feet=((.105, .02, 9), (-.105, -.02, -9)), breathe=0., drop=0.):
        R = {b: np.eye(3) for b in BI}; P = eul(1, turn * .3, roll); R["hips"] = P
        for b, k in (("spine1", -.25), ("spine2", -.6), ("chest", -.9)): R[b] = eul(lean * (.3 + abs(k)) + breathe * (b == "chest"), turn * (.4 + abs(k) * .6), roll * k)
        R["neck"] = eul(lean * .5 + head[0] * .4, turn + head[1] * .5, 0); R["head"] = eul(head[0], turn + head[1], roll * -.2); R["lids"] = R["jaw"] = R["head"]; h = np.array([sway, 1 - .012 - drop, 0.]) 
        reach = []      # legs almost straight: as high as the shorter side allows
        for (x, z, yaw), f in zip(feet, "LR"):
            a, k, t = (s.J[BI[b + f]] for b in ("thigh", "shin", "foot")); W0, T0 = s.fk(R, h); hp = T0[BI["thigh" + f]]; r = .9965 * (np.linalg.norm(k - a) + np.linalg.norm(t - k)); reach.append(t[1] + np.sqrt(max(.01, r * r - (hp[0] - x) ** 2 - (hp[2] - z - t[2]) ** 2)) - hp[1])
        h[1] += min(reach) / s.leg + .012 if not drop else 0
        for (x, z, yaw), f in zip(feet, "LR"): s.leg_ik(R, h, f, np.array([x, s.J[BI["foot" + f]][1], z + s.J[BI["foot" + f]][2]]), yaw)
        s.arm(R, "L", (.12, -1, -.03), (.06, -1, .22), tw=0); s.arm(R, "R", (.12, -1, -.03), (.06, -1, .22)); return R, h
    def put(s, name, fr, dur, travel=0., mask=None, loop=True, n=None):
        n = n or len(fr); L = []; root = []
        for i in range(n):
            t = i / n * (len(fr) if not loop or len(fr) == n else len(fr) - 1); a = int(t); b = min(a + 1, len(fr) - 1); u = t - a; R0, h0 = fr[a]; R1, h1 = fr[b]; q = []
            for bn, bi in BI.items():
                l = [mq(R[bn] if PAR[bi] < 0 else R[BONES[PAR[bi]][0]].T @ R[bn]) for R in (R0, R1)]; l[1] = l[1] if l[0] @ l[1] >= 0 else -l[1]; v = l[0] * (1 - u) + l[1] * u; q.append(v / np.linalg.norm(v))
            L.append(q); root.append(np.r_[h0 * (1 - u) + h1 * u - [0, 1, 0], 0])
        L = np.array(L)
        for i in range(1, n): f = (L[i] * L[i - 1]).sum(1) < 0; L[i][f] *= -1
        s.clips.append(dict(name=name, q=L, root=np.array(root), dur=dur, travel=travel, mask=mask))
def make_clips():
    M = Motion(); g = lambda t, k=1, p=0: np.sin(2 * np.pi * (k * t + p))
    for name, src, n in (("walk", "walk", 32), ("walk2", "walk_slouch", 32), ("run", "run", 24)):
        fr, m = M.cmu(src); fr = M.level(fr, name == "run"); M.put(name, fr, m["duration"], M.stride(fr), n=n)
    fr, m = M.cmu("sit_idle"); y0 = fr[0][1]; fr = [(R, h - [y0[0], 0, y0[2]]) for R, h in fr]; M.put("sit", fr + fr[-2:0:-1], m["duration"] * 2, n=40)
    T = np.arange(48) / 48; T2 = np.arange(64) / 64
    M.put("idle", [M.stand(.006 * g(t), .5 * g(t), 1, 1.5 * g(t, 1, .2), (3 + 1.5 * g(t, 2), 9 * g(t, 1, .1)), breathe=.8 * g(t, 2)) for t in T], 8)
    M.put("idle2", [M.stand(.045 + .006 * g(t), 4.5 + .4 * g(t), 1, 3 + g(t), (4 + 2 * g(t, 2, .2), -12 + 10 * g(t, 1, .3)), feet=((.10, 0, 8), (-.15, .09, -22)), breathe=.8 * g(t, 2)) for t in T], 9)
    def talk(t, k):
        R, h = M.stand(.01 * g(t, 1, k), .8 * g(t, 1), 2, 4 * g(t, 1, .3 + k), (2 + 3 * g(t, 4 + int(k * 3)) * max(0, g(t, 1, k)), 8 * g(t, 2, k)), breathe=g(t, 2)); a = max(0, g(t, 1, k)) ** .7; b = max(0, g(t, 1, k + .4)) ** .7
        M.arm(R, "R", (.18, -1, .05 + .3 * a), (.1 + .25 * g(t, 3, k) * a, -1 + 1.15 * a + .15 * g(t, 5) * a, .22 + .75 * a), (-12 * a, 0, 14 * g(t, 4) * a), 35 * a); M.arm(R, "L", (.18, -1, .05 + .25 * b), (.1 + .2 * g(t, 3) * b, -1 + 1.05 * b, .22 + .7 * b), (-10 * b, 0, 10 * g(t, 4) * b), 30 * b); R["jaw"] = R["head"] @ eul(x=1.6 * max(0, g(t, 14)) * (a > .1)); return R, h
    M.put("talk", [talk(t, 0) for t in T2], 7); M.put("talk2", [talk(t, .37) for t in T2], 9)
    def ov(name, mask, *arms, head=None):
        R, h = M.stand(head=head or (0, 0))
        for a in arms: M.arm(R, *a)
        M.put(name, [(R, h)], 1, mask=mask, loop=False)
    RA, LA = ["clavR", "armR", "foreR", "handR", "fingR"], ["clavL", "armL", "foreL", "handL", "fingL"]
    ov("phone", RA + ["neck", "head"], ("R", (.16, -1, .22), (-.32, .62, .85), (-8, 10, 0), 70), head=(30, -6)); ov("call", RA, ("R", (.45, -.9, .35), (-.18, 1, -.12), (0, 0, 0), 40)); ov("cup", RA, ("R", (.14, -1, .1), (-.22, .28, .95), (0, 0, 0), 62)); ov("umbrella", RA, ("R", (.16, -1, .2), (-.12, .95, .55), (0, 0, 0), 75))
    ov("push", RA + LA, ("R", (.16, -1, .28), (-.06, -.12, .95), (0, 0, 0), 10), ("L", (.16, -1, .28), (-.06, -.12, .95), (0, 0, 0), 10)); ov("pocket", RA + LA, ("R", (.3, -1, -.18), (-.14, -1, .42), (0, 0, 0), 0), ("L", (.3, -1, -.18), (-.14, -1, .42), (0, 0, 0), 0)); ov("carry", RA, ("R", (.1, -1, 0), (.04, -1, .1), (0, 0, 0), 0)); ov("leash", LA, ("L", (.14, -1, .15), (.05, -.45, .9), (0, 0, 0), 20)); ov("strap", RA, ("R", (.2, -1, .12), (-.25, .8, .5), (0, 0, 0), 80))
    def skate(t):
        a = g(t); R, h = M.stand(.09 * a, 5 * a, 16, 9 * a, (-12, 0), feet=((.10 + .16 * max(0, -a), -.22 * max(0, -a), 22), (-.10 - .16 * max(0, a), -.22 * max(0, a), -22)), drop=.05 + .02 * abs(a)); M.arm(R, "L", (.25, -1, .5 * a), (.05, -.8, .3 + .4 * a)); M.arm(R, "R", (.25, -1, -.5 * a), (.05, -.8, .3 - .4 * a)); return R, h
    M.put("skate", [skate(t) for t in np.arange(32) / 32], 1.9, 5.2); return M

# ---------------------------------------------------------------- pack
def main():
    import time
    from common import pack_arrays, write_gz
    t0 = time.time(); log = lambda *a: print(f"{time.time() - t0:6.1f}s", *a, flush=True)
    items = base_items() + (extra_items() if "extra_items" in globals() else []); items = [finish(i) for i in items]; log("items", len(items), "verts", sum(len(i.refs) for i in items))
    cloth, hair = Atlas((3, 2)), Atlas((4,)); bake(items, cloth, hair); sz = 0
    for k, (a, n) in enumerate(cloth.layers): sz += save_webp(OUT / f"cloth{k}.webp", a, 80); m = Image.fromarray((np.clip(np.dstack([n, np.full(n.shape[:2], .5)]), 0, 1) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS); m.save(OUT / f"weave{k}.webp", "WEBP", quality=80, method=6); sz += os.path.getsize(OUT / f"weave{k}.webp")
    for k, (a,) in enumerate(hair.layers): sz += save_webp(OUT / f"hair{k}.webp", a, 78)
    log("cloth", len(cloth.layers), "hair", len(hair.layers), sz // 1024, "KB"); B = body_mesh(); log("body", len(B["src"]), [len(l) for l in B["lods"]])
    U = np.unique(np.concatenate([i.refs.ravel() for i in items] + [B["src"], B["eye"]["refs"].ravel(), np.ravel(STD)])); um = np.full(NV, -1); um[U] = np.arange(len(U)); mean = refbody(.5); bodies, norms, joints, scales, meta = [], [], [], [], []; bf = body_faces()
    for k, row in enumerate(IDS):
        V = identity(row); bodies.append(np.round((V[U] - mean[U]) * 1e4).astype(np.int16)); norms.append(np.round(normals(V, bf)[B["src"]] * 127).astype(np.int8)); joints.append(skeleton(V)); scales.append(std_scale(V)); meta.append(dict(id=row[0], tags=row[-1].split(), h=round(float(V[:NBODY, 1].max()), 3), sex=row[1], old=row[2]))
        t = skin_tile(row, V)
        if k % 8 == 0: sheet = Image.new("RGB", (2048, 1024))
        sheet.paste(t, (512 * (k % 8 % 4), 512 * (k % 8 // 4)))
        if k % 8 == 7 or k == len(IDS) - 1: f = OUT / f"skin{k // 8}.webp"; sheet.save(f, "WEBP", quality=84, method=6); sz += os.path.getsize(f)
    log("identities", len(IDS), "U", len(U), sz // 1024, "KB textures"); M = make_clips(); log("clips")
    ar = dict(ref=np.round(mean[U] * 1e4).astype(np.int16), body=np.stack(bodies).ravel(), bn=np.stack(norms).ravel(), joints=np.stack(joints).astype(np.float32).ravel(), scales=np.stack(scales + [std_scale(mean)]).astype(np.float32).ravel(), rj=skeleton(mean).astype(np.float32).ravel())
    names = [n for n in COVER]; cov = np.zeros((len(B["src"]), 2), np.uint32)
    for j, n in enumerate(names): cov[:, j // 32] |= COVER[n][B["src"]].astype(np.uint32) << np.uint32(j % 32)
    ar |= dict(bsrc=um[B["src"]].astype(np.uint16), buv=np.round(B["uv"] * 65535).astype(np.uint16), bao=np.round(B["ao"] * 255).astype(np.uint8), bbi=B["bi"].astype(np.uint8), bbw=np.round(B["bw"] * 255).astype(np.uint8), bcov=cov, bidx=np.concatenate(B["lods"]).astype(np.uint16).ravel())
    e = B["eye"]; ar |= dict(eref=um[e["refs"]].astype(np.uint16), ew=np.round(e["w"] * 8192).astype(np.int16), eoff=np.round(e["off"] * 8192).astype(np.int16), euv=np.round(e["uv"] * 65535).astype(np.uint16), eidx=e["F"].astype(np.uint16).ravel())
    c = lambda f: np.concatenate([f(i) for i in items]); im = []; v0 = i0 = 0
    for i in items:
        im.append(dict(name=i.name, kind=i.kind, layer=i.layer, v=[v0, len(i.refs)], lods=[], cov=names.index(i.name) if i.name in COVER else -1, dbl=bool(i.dbl), **getattr(i, "meta", {})))
        for l in i.lods: im[-1]["lods"].append([i0, l.size]); i0 += l.size
        v0 += len(i.refs)
    ar |= dict(iref=c(lambda i: um[i.refs]).astype(np.uint16), iw=np.round(c(lambda i: i.w) * 8192).clip(-32767, 32767).astype(np.int16), ioff=np.round(c(lambda i: i.off) * 8192).clip(-32767, 32767).astype(np.int16), iuv=np.round(c(lambda i: i.auv).clip(0, 1) * 65535).astype(np.uint16), inrm=np.round(c(lambda i: i.N) * 127).astype(np.int8), islot=c(lambda i: i.slot).astype(np.uint8), iao=np.round(c(lambda i: i.ao) * 255).astype(np.uint8), ibi=c(lambda i: i.bi).astype(np.uint8), ibw=np.round(c(lambda i: i.bw) * 255).astype(np.uint8), iidx=np.concatenate([l.ravel() for i in items for l in i.lods]).astype(np.uint16))
    cm = []; r0 = 0
    for k in M.clips: cm.append(dict(name=k["name"], row=r0, n=len(k["q"]), dur=k["dur"], travel=round(k["travel"], 4), mask=[BI[b] for b in k["mask"]] if k["mask"] else None)); r0 += len(k["q"])
    ar |= dict(cq=np.round(np.concatenate([k["q"] for k in M.clips]) * 32767).astype(np.int16), croot=np.round(np.concatenate([k["root"] for k in M.clips]) * 20000).astype(np.int16)); bl = []; q0 = 0
    for l in B["lods"]: bl.append([q0, l.size]); q0 += l.size
    head = dict(bones=[b for b, _ in BONES], parent=PAR, ids=meta, items=im, clips=cm, body=dict(n=len(B["src"]), lods=bl), eye=dict(n=len(e["refs"]), idx=int(e["F"].size)), nU=len(U), std=[[int(um[a]), int(um[b])] for a, b in STD], layers=dict(cloth=len(cloth.layers), hair=len(hair.layers), skin=(len(IDS) + 7) // 8), rows=r0)
    for k in ("body", "ref"): ar[k] = ar[k].reshape(-1, len(U), 3).transpose(0, 2, 1); ar[k] = np.diff(ar[k], axis=2, prepend=0).astype(np.int16)        # planar, delta coded: smaller
    write_gz(OUT / "people.bin", pack_arrays(head, ar)); log("people.bin", os.path.getsize(OUT / "people.bin") // 1024, "KB; total", sum(f.stat().st_size for f in OUT.iterdir()) // 1024, "KB")
if __name__ == "__main__": main()
