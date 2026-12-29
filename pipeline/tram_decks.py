"""Streetcar rails on bridges: puts the stations of the rails that src/modules/structures draws (kinds TRAM and EMBED) on the smoothed tracks of tram_lines.py, with their directions, so that rails, ground rails
and streetcars follow one line. Changes sx, sz, sa of those strips in public/data/structures/<tile>.bin only. Run after build_structures (and the scripts that fix rails).   python3 tram_decks.py [--dry]"""
import fcntl, gzip, sys
import shapely
from scipy.spatial import cKDTree
from common import *
from tram_lines import network, EXT, head
from tram_ramps import RAMP, OPEN
DIR = DATA / "structures"; X, U = [], []; lock = open(RAW.parent / "ground.lock", "w"); "--dry" in sys.argv or "--nolock" in sys.argv or fcntl.flock(lock, fcntl.LOCK_EX)
NW = network()
def tang(i, o, m):
    """direction of a rail at station i, as tangents() in src/modules/structures/consts.js has it"""
    if i in (o, o + m - 1): return float(A["sa"][i]) / 32767 * np.pi
    q = np.c_[A["sx"][i - 1:i + 2], A["sz"][i - 1:i + 2]] / 50; a, b = q[1] - q[0], q[2] - q[1]; la, lb = np.hypot(*a) or 1e-3, np.hypot(*b) or 1e-3; v = a / la * lb + b / lb * la; return float(np.arctan2(v[1], v[0]))
for _, _, _, p in NW:
    n = np.linspace(0, len(p) - 1, (len(p) - 1) * 50 + 1); q = np.c_[np.interp(n, np.arange(len(p)), p[:, 0]), np.interp(n, np.arange(len(p)), p[:, 1])]; g = np.gradient(p, axis=0); g = np.c_[np.interp(n, np.arange(len(p)), g[:, 0]), np.interp(n, np.arange(len(p)), g[:, 1])]; X.append(q); U.append(g / np.hypot(*g.T)[:, None])
X, U = np.vstack(X), np.vstack(U); T = cKDTree(X); mv = []; far = 0
for f in sorted(DIR.glob("*_*.bin")):
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; hd = json.loads(b[4:4 + n])
    if "wk" in hd["arrays"] and RAMP:                   # retaining walls of the map in the streetcar ramps: src/modules/transit/portals.js draws the walls there
        A = {k: np.frombuffer(b, {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4", "f32": "<f4"}[t], c, 4 + n + o).copy() for k, (t, o, c) in hd["arrays"].items()}; w = np.stack([A["wx"], A["wz"]], 1).reshape(-1, 2, 2) / 50 - 128 + np.array(f.stem.split("_"), int) * TILE; g = shapely.points(w.mean(1)); z = (A["wk"] == 1) & np.any([shapely.contains(q, g) for q in RAMP], 0)
        if z.any(): A["wx"], A["wz"], A["wy"] = (A[q][~np.repeat(z, 2)] for q in ("wx", "wz", "wy")); A["wk"] = A["wk"][~z]; print("  walls in a ramp left out", f.stem, int(z.sum())); b = pack_arrays(hd["meta"], A); "--dry" in sys.argv or write_gz(f, b); n = struct.unpack("<I", b[:4])[0]; hd = json.loads(b[4:4 + n])
    if "rn" not in hd["arrays"]: continue
    TY = {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4", "f32": "<f4"}; A = {k: np.frombuffer(b, TY[t], c, 4 + n + o).copy() for k, (t, o, c) in hd["arrays"].items()}; tx, tz = map(int, f.stem.split("_")); o = 0; hit = 0; ends = []
    for k, m in zip(A["rk"].tolist(), A["rn"].tolist()):
        if k in (7, 9):
            i = np.arange(o, o + m); p = np.c_[A["sx"][i], A["sz"][i]] / 50 - 128 + [tx * TILE, tz * TILE]; a = A["sa"][i] / 32767 * np.pi; d = np.c_[np.cos(a), np.sin(a)]
            for j, q, e in zip(i, p, d):
                c = np.array(T.query_ball_point(q, .8), int); c = c[np.abs(U[c] @ e) > .97] if len(c) else c
                if not len(c): far += 1; continue
                r = np.hypot(*(X[c] - q).T); c = c[r.argmin()]; u = U[c] * np.sign(U[c] @ e); mv.append(r.min()); v = np.round((X[c] + 128 - [tx * TILE, tz * TILE]) * 50); A["sx"][j], A["sz"][j] = v; A["sa"][j] = round(float(np.arctan2(u[1], u[0]) / np.pi * 32767)); hit = 1
            for j, sg in ((o, 1), (o + m - 1, -1)):      # the switch in front of a curve was moved (EXT in tram_lines.py): the strip begins there too, at the height of the main track
                q = np.array([A["sx"][j], A["sz"][j]]) / 50 - 128 + [tx * TILE, tz * TILE]; a = A["sa"][j] / 32767 * np.pi; u = np.array([np.cos(a), np.sin(a)]) * sg; b0 = np.array([A["sx"][j + sg], A["sz"][j + sg]]) / 50 - 128 + [tx * TILE, tz * TILE]; b1 = b0 - q; b1 /= np.hypot(*b1)
                for p, kk, e, x in EXT:
                    if np.hypot(*(p - q)) > .4: continue
                    h = head(p); c, L, _, sm = NW[kk]; n2 = len(h) + 4; nx = sm[n2] if e == 0 else sm[::-1][n2]
                    if (nx - h[-1]) @ b1 / np.hypot(*(nx - h[-1])) < .98 or h.shape[0] < 2: continue      # the strip of the main track itself
                    if abs(b1 @ np.array([-u[1], u[0]])) < .02: continue
                    ends.append((j, q, h[0], h[1] - h[0], sg))
        o += m
    for j, q, h, d, sg in ends:
        d = d / np.hypot(*d) * sg; best = None; o = 0
        for k, m in zip(A["rk"].tolist(), A["rn"].tolist()):
            if k in (7, 9) and not o <= j < o + m:
                P = np.c_[A["sx"][o:o + m], A["sz"][o:o + m]] / 50 - 128 + [tx * TILE, tz * TILE]
                for i in range(m - 1):
                    v = P[i + 1] - P[i]; t = np.clip((h - P[i]) @ v / (v @ v), 0, 1); r = np.hypot(*(P[i] + v * t - h))
                    if r < .6 and (best is None or r < best[0]): best = (r, int(round(A["sy"][o + i] * (1 - t) + A["sy"][o + i + 1] * t)))
            o += m
        print("  strip", f.stem, j, "begins", np.round(np.hypot(*(h - q)), 1), "m earlier", np.round(h, 1).tolist(), "height", best and best[1] - int(A["sy"][j])); v = np.round((h + 128 - [tx * TILE, tz * TILE]) * 50); A["sx"][j], A["sz"][j] = v; A["sa"][j] = round(float(np.arctan2(d[1], d[0]) / np.pi * 32767)); A["sy"][j] = best[1] if best else A["sy"][j]; hit = 1
    o = 0; ins = []                                      # one more station where the drawn curve between two of them (a cubic) runs more than 2.5 cm beside the track
    for k, m in zip(A["rk"].tolist(), A["rn"].tolist()):
        for j in range(o, o + m - 1):
            if k not in (7, 9): break
            p0, p1 = (np.array([A["sx"][i], A["sz"][i]]) / 50 - 128 + [tx * TILE, tz * TILE] for i in (j, j + 1)); l = np.hypot(*(p1 - p0)); a0, a1 = (tang(i, o, m) for i in (j, j + 1))
            if l < 4: continue
            m0 = (p0 + p1) / 2 + (np.array([np.cos(a0), np.sin(a0)]) - [np.cos(a1), np.sin(a1)]) * l / 8; c = np.array(T.query_ball_point(m0, .6), int); c = c[np.abs(U[c] @ (p1 - p0)) / l > .97] if len(c) else c
            if not len(c): continue
            c = c[np.hypot(*(X[c] - m0).T).argmin()]
            if np.hypot(*(X[c] - m0)) > .025 or l > 8 and abs((a1 - a0 + np.pi) % (2 * np.pi) - np.pi) > .025: u = U[c] * np.sign(U[c] @ (p1 - p0)); ins.append((j, X[c], u, A["rn"], next(q for q in range(len(A["rn"])) if A["rn"][:q + 1].sum() > j)))
        o += m
    for j, p, u, _, r in ins[::-1]:
        for q in ("sl", "sr", "dl", "dr", "sy", "se", "sg", "sx", "sz", "sa"):
            v = A[q]; w = {"sx": lambda: round((p[0] + 128 - tx * TILE) * 50), "sz": lambda: round((p[1] + 128 - tz * TILE) * 50), "sa": lambda: round(float(np.arctan2(u[1], u[0]) / np.pi * 32767)), "se": lambda: v[j], "sg": lambda: min(v[j], v[j + 1])}.get(q, lambda: round((float(v[j]) + float(v[j + 1])) / 2))(); A[q] = np.insert(v, j + 1, w)
        A["rn"][r] += 1; hit = 1; print("  station added", f.stem, np.round(p, 1).tolist())
    if hit and "--dry" not in sys.argv: write_gz(f, pack_arrays(hd["meta"], A))
print(len(mv), "stations moved by at most", round(float(max(mv)), 2), "m, median", round(float(np.median(mv)), 3), "; not on a track:", far)
# rails of the ground tiles end where a ramp begins: the ground is open there and the ramp has its own
for f in sorted((DATA / "ground").glob("*_*.bin")) if OPEN else ():
    b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; hd = json.loads(b[4:4 + n]); org = np.array(f.stem.split("_"), int) * TILE
    if "tn" not in hd["arrays"] or not any(shapely.intersects(q, shapely.box(*org, *(org + TILE))) for q in OPEN): continue
    A = {k: np.frombuffer(b, {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4", "f32": "<f4"}[t], c, 4 + n + o).copy() for k, (t, o, c) in hd["arrays"].items()}; p = np.cumsum(np.c_[A["tx"], A["tz"]].astype(int), 0) % 65536 / 32 + org; e = np.cumsum(A["tn"].astype(int)); tn, tk, tc, cut = [], [], [], 0.
    for k, a, c in zip(A["tk"], e - A["tn"], e):
        l = shapely.LineString(p[a:c]); parts = [p[a:c]]
        if k == 0 and any(l.intersects(q) and l.intersection(q).length > .1 for q in OPEN): r = l.difference(shapely.union_all(OPEN)); cut += l.length - r.length; parts = [shapely.get_coordinates(h) for h in shapely.get_parts(r) if h.length > .2]
        for q in parts: tn.append(len(q)); tk.append(k); tc.append(np.round((q - org) * 32).astype(np.int64))
    if cut < .1: continue
    d = (((np.diff(np.vstack([[[0, 0]]] + tc), axis=0) + 32768) & 65535) - 32768).astype(np.int16); A.update(tn=np.array(tn, A["tn"].dtype), tk=np.array(tk, A["tk"].dtype), tx=d[:, 0], tz=d[:, 1]); print("  rails over a ramp left out", f.stem, round(cut, 1), "m"); "--dry" in sys.argv or write_gz(f, pack_arrays(hd["meta"], A))
