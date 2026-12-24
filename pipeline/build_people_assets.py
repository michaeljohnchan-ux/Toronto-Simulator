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
    V = human(sex, age, race, mus, wei, hei, .62, .42, .62, ex); V = relax_hands(V); V[:, 1] -= V[:NBODY, 1].min(); V[:, 2] -= skeleton(V)[0][2]; return V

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
