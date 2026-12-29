"""One vertical curve per streetcar track, shared by the drawn rails, the ground under them and the vehicles (which stand on what is drawn). Run after smooth_roads.py, which grades the streets but knows neither
raised track beds nor the rails on bridges; again after every run of smooth_roads.py, tram_lines.py or track_levels.mjs. About 20 s.
 1. rails on road bridges (strips of kind EMBED) are laid on the deck below them.   2. a smoothing curve along every track: held by the bridge decks, with the 15 cm of a raised bed taken into account, so that ground and deck meet;
 3. the 4 m terrain nodes beside the track are moved by the least that puts the ground on that curve.   python3 smooth_tracks.py [--dry]"""
import fcntl, gzip, sys
import numpy as np, scipy.sparse as sp, scipy.sparse.linalg as spl
from scipy.spatial import cKDTree
from common import *
from smooth_roads import read, write, walls, tracks, SRC, LAST, X0, Z0, NX, NZ, S
STEP, RAMP = 2.0, 12.0; DIR = DATA / "structures"; TY = {"u8": "<u1", "i8": "<i1", "u16": "<u2", "i16": "<i2", "u32": "<u4", "i32": "<i4", "f32": "<f4"}


def load(f): b = gzip.decompress(f.read_bytes()); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); return h["meta"], {k: np.frombuffer(b, TY[t], c, 4 + n + o).copy() for k, (t, o, c) in h["arrays"].items()}
class Ground:
    """the drawn ground between the 4 m nodes, walls included, as src/core/height.js has it. Z: heights of all nodes, then those of the other level beside a wall"""
    def __init__(self, files):
        H = np.zeros((NZ, NX)); self.c = np.zeros(NZ * NX, bool); self.w = {}; g = {}
        for (tx, tz), f in files.items():
            j, i = (tz - TZ0) * 256, (tx - TX0) * 256; H[j:j + 257, i:i + 257] = read(f); w = walls(f); at = lambda k: (j + k // 257) * NX + i + k % 257
            if w is not None and len(w["w"]): self.w[tx, tz] = w | {"at": at(w["i"])}; self.c[at(w["w"])] = True; g.update(zip(at(w["i"]).tolist(), zip(w["s"], w["g"])))
        self.k = np.array(sorted(g), int); self.e = np.full(NZ * NX, 0); self.e[self.k] = np.arange(len(self.k)); q = np.array([g[k] for k in self.k.tolist()]).reshape(-1, 2); self.s = q[:, 0]; self.Z = np.r_[H.ravel(), q[:, 1]]
    def wts(self, P):
        """indices into Z and weights, 8 x n"""
        fx, fz = np.clip((P[:, 0] - X0) / S, 0, NX - 1.0001), np.clip((P[:, 1] - Z0) / S, 0, NZ - 1.0001); i, j = fx.astype(int), fz.astype(int); u, v = fx - i, fz - j; k = j * NX + i; n = np.stack([k, k + 1, k + NX, k + NX + 1]); f = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]); g, o = np.zeros_like(f), n.copy(); z = np.flatnonzero(self.c[k])
        if len(z):
            e = self.e[n[:, z]]; a, b, c, d = self.s[e]; U, V = u[z], v[z]; t = np.clip(np.where(U > V, a + (b - a) * U + (d - b) * V, a + (c - a) * V + (d - c) * U) / .3 + .5, 0, 1); up = np.where(self.s[e] > 0, t, 1 - t); f[:, z] = np.stack([1 - np.maximum(U, V), np.maximum(U - V, 0), np.maximum(V - U, 0), np.minimum(U, V)]); g[:, z] = f[:, z] * (1 - up); f[:, z] *= up; o[:, z] = NZ * NX + e
        return np.vstack([n, o]), np.vstack([f, g])
    def at(self, P): n, w = self.wts(P); return (self.Z[n] * w).sum(0)
    def tile(self, tx, tz):
        """-> heights and walls for write()"""
        w = self.w.get((tx, tz)); return self.Z[:NZ * NX].reshape(NZ, NX)[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257], w and {k: w[k] for k in "wis"} | {"g": self.Z[NZ * NX + self.e[w["at"]]]}


class Deck:
    """height of the drawn bridge decks, as src/modules/structures/decks.js has it"""
    def __init__(self, packs, kinds=None):
        R = []
        for f, (_, a) in packs.items():
            if "rn" not in a: continue
            ox, oz = np.array(f.stem.split("_"), int) * TILE; o = 0; X, Z, Y = a["sx"] / 50 - 128 + ox, a["sz"] / 50 - 128 + oz, a["sy"] / 100; se = a["se"]; L, Q, dl, dr = a["sl"] / 10, a["sr"] / 10, a["dl"] / 50, a["dr"] / 50
            for k, b, m, w, fl in zip(*(a[q].tolist() for q in ("rk", "rb", "rn", "rw", "rf"))):
                i = np.arange(o, o + m - 1); o += m
                if k == 9 or b in (5, 6) or not len(i) or kinds and b not in kinds: continue
                i = i[((se[i] >> 7) == 0) & (((se[i] >> 4) & 1) | ((se[i + 1] >> 4) & 1)).astype(bool)]
                R += [np.r_[X[j], Z[j], X[j + 1], Z[j + 1], Y[j], Y[j + 1], L[j], L[j + 1], Q[j], Q[j + 1], dl[j], dl[j + 1], dr[j], dr[j + 1]] for j in i]
        self.R = np.array(R); self.M = np.hypot(self.R[:, 0] - self.R[:, 2], self.R[:, 1] - self.R[:, 3]).max() / 2; self.t = cKDTree((self.R[:, :2] + self.R[:, 2:4]) / 2)
    def __call__(self, P, ref):
        """highest deck within 1.6 m of the reference height, NaN where there is none"""
        out = np.full(len(P), np.nan); n = self.t.query_ball_point(P, self.M + 12)
        for i, c in enumerate(n):
            if not c: continue
            r = self.R[c]; d = r[:, 2:4] - r[:, :2]; l2 = (d ** 2).sum(1); q = P[i] - r[:, :2]; t = (q * d).sum(1) / l2; l = np.sqrt(l2); o = (-q[:, 0] * d[:, 1] + q[:, 1] * d[:, 0]) / l; mix = lambda a, b: r[:, a] + (r[:, b] - r[:, a]) * t; A, B = mix(6, 7), mix(8, 9)
            ok = (t > -.03) & (t < 1.03) & (o > -A - .05) & (o < B + .05); y = mix(4, 5) + np.where(o < 0, mix(10, 11) * np.minimum(1, -o / np.maximum(A, .1)), mix(12, 13) * np.minimum(1, o / np.maximum(B, .1))); ok &= np.abs(y - ref[i]) < 1.6
            if ok.any(): out[i] = y[ok].max()
        return out


def rails_on_decks(packs, D):
    """rails on bridges: at every station the height of the deck, and one more station wherever the deck bends between two of them"""
    worst, add = 0, 0
    for f, (_, a) in packs.items():
        if "rn" not in a: continue
        org = np.array(f.stem.split("_"), int) * TILE; r = 0
        while r < len(a["rn"]):
            o, m = int(a["rn"][:r].sum()), int(a["rn"][r])
            if a["rk"][r] != 9: r += 1; continue
            i = np.arange(o, o + m); P = np.c_[a["sx"][i], a["sz"][i]] / 50 - 128 + org; h = D(P, a["sy"][i] / 100); k = np.isfinite(h); worst = max(worst, np.nanmax(np.abs(h - a["sy"][i] / 100), initial=0)); y = np.where(k, h, a["sy"][i] / 100); a["sy"][i] = np.round(y * 100); done = True
            for j in range(m - 2, -1, -1):
                l = np.hypot(*(P[j + 1] - P[j]))
                if l < 3 or not (k[j] and k[j + 1]): continue
                t = np.arange(1, int(l)) / int(l); q = P[j] + (P[j + 1] - P[j]) * t[:, None]; e = np.abs(D(q, y[j] + (y[j + 1] - y[j]) * t) - (y[j] + (y[j + 1] - y[j]) * t)); e = np.where(np.isfinite(e), e, 0); b = int(e.argmax())
                if e[b] < .015 or min(t[b], 1 - t[b]) * l < .9: continue
                T = lambda n_: a["sa"][o + n_] / 32767 * np.pi; t = t[b]; u0, u1 = (np.array([np.cos(T(n_)), np.sin(T(n_))]) for n_ in (j, j + 1)); p = (2 * t ** 3 - 3 * t ** 2 + 1) * P[j] + (t ** 3 - 2 * t ** 2 + t) * l * u0 + (3 * t ** 2 - 2 * t ** 3) * P[j + 1] + (t ** 3 - t ** 2) * l * u1; g = 6 * (t ** 2 - t) * (P[j] - P[j + 1]) + (3 * t ** 2 - 4 * t + 1) * l * u0 + (3 * t ** 2 - 2 * t) * l * u1
                for n_ in ("sl", "sr", "dl", "dr", "sy", "se", "sg", "sx", "sz", "sa"):
                    v = a[n_]; w = v[o + j] if n_ == "se" else min(v[o + j], v[o + j + 1]) if n_ == "sg" else round((p[0] - org[0] + 128) * 50) if n_ == "sx" else round((p[1] - org[1] + 128) * 50) if n_ == "sz" else round(float(np.arctan2(g[1], g[0])) / np.pi * 32767) if n_ == "sa" else round(float(v[o + j]) * (1 - t) + float(v[o + j + 1]) * t); a[n_] = np.insert(v, o + j + 1, w)
                a["rn"][r] += 1; add += 1; done = False
            if done: r += 1
    print("rails on bridges moved by at most %.2f m onto their decks, stations added %d" % (worst, add))


def main(dry):
    from track_profile import offsets
    seen = []; lock = open(RAW.parent / "ground.lock", "w"); dry or "--nolock" in sys.argv or fcntl.flock(lock, fcntl.LOCK_EX); files = {(tx, tz): SRC / f"{tx}_{tz}.bin" for tz in range(TZ0, TZ1 + 1) for tx in range(TX0, TX1 + 1)}; was, src = {}, {}
    B0, B1 = RAW / "terrain_before_tracks", RAW / "terrain_after_tracks"; B0.mkdir(exist_ok=True); B1.mkdir(exist_ok=True)      # run twice, it starts from the same terrain
    for (tx, tz), f in files.items():
        was[f] = f.read_bytes(); mine = (B1 / f.name).exists() and (B0 / f.name).exists() and (B1 / f.name).read_bytes() == was[f]
        if not mine and not dry: (B0 / f.name).write_bytes(was[f])
        src[tx, tz] = B0 / f.name if mine else f
    GR = Ground(src); H = GR.Z
    S0, S1 = RAW / "structures_before_tracks", RAW / "structures_after_tracks"; S0.mkdir(exist_ok=True); S1.mkdir(exist_ok=True); packs = {}
    for f in sorted(DIR.glob("*_*.bin")):
        mine = (S1 / f.name).exists() and (S0 / f.name).exists() and (S1 / f.name).read_bytes() == f.read_bytes(); packs[f] = load(S0 / f.name if mine else f)
        if not mine and not dry: (S0 / f.name).write_bytes(f.read_bytes())
    old = {f: {k: v.copy() for k, v in a.items()} for f, (_, a) in packs.items()}; D = Deck(packs)
    P, up, C, SQ = offsets(STEP); g = GR.at(P); inside = (P[:, 0] > X0) & (P[:, 0] < X0 + (NX - 1) * S) & (P[:, 1] > Z0) & (P[:, 1] < Z0 + (NZ - 1) * S)
    # which stations lie on a bridge, and how high: the rails' own strips know roughly
    Q = []
    for f, (_, a) in packs.items():
        o = 0
        for k, m in zip(a.get("rk", np.zeros(0)).tolist(), a.get("rn", np.zeros(0)).tolist()):
            if k in (7, 9):
                q = np.c_[a["sx"][o:o + m] / 50 - 128 + int(f.stem.split("_")[0]) * TILE, a["sz"][o:o + m] / 50 - 128 + int(f.stem.split("_")[1]) * TILE, a["sy"][o:o + m] / 100]
                for u, v, e0 in zip(q[:-1], q[1:], a["se"][o:o + m - 1]): n = max(1, int(np.hypot(*(v - u)[:2]))); Q += [np.r_[u + (v - u) * t, k == 7] for t in np.linspace(0, 1, n + 1)]
            o += m
    Q = np.array(Q); d, j = cKDTree(Q[:, :2]).query(P); b = np.flatnonzero((d < 1.2) & inside); dk = np.full(len(P), np.nan); dk[b] = D(P[b], Q[j[b], 2]); on = np.isfinite(dk); own = on & (Q[j, 3] > 0)
    # tracks on a bridge of their own: at the height of the road deck beside them, else at their own, smoothed
    R = Deck(packs, (0,)); st = np.flatnonzero(own); t = np.gradient(P, axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; rd = np.array([R(P[st] + np.c_[-t[st, 1], t[st, 0]] * v, dk[st]) for v in (-6, -3, 0, 3, 6)]); rd = np.where(np.isfinite(rd).any(0), np.nanmean(np.where(np.isfinite(rd), rd, np.nan), 0), dk[st]); dk[st] = rd
    # under the ground (routes in tunnels, ramps down to them) there is nothing to do
    M_, A_ = load(DATA / "transit" / "net.bin"); un = []
    for r_ in M_["routes"]:
        if r_["mode"] != "streetcar": continue
        for l in r_["legs"]:
            cut = l["cut"]; st_ = [c[0] for c in cut] + [l["n"]]; dd = A_["d"].reshape(-1, 2)[l["o"]:l["o"] + l["n"]].astype(float); fl = A_["f"][l["o"]:l["o"] + l["n"]]
            for c, a_, e_ in zip(cut, st_, st_[1:]):
                q = dd[a_:e_].copy(); q[0] = c[1:3]; q = np.cumsum(q, 0) / 100; k = np.flatnonzero((fl[a_:e_ - 1] == 2) & (fl[a_ + 1:e_] == 2))
                for i in k: n = max(1, int(np.hypot(*(q[i + 1] - q[i])))); un += [q[i] + (q[i + 1] - q[i]) * v for v in np.arange(n + 1) / n]
    pt = DATA / "transit" / "portals.json"; un += [np.array(v[2:4]) * (1 - w) + np.array(v[4:6]) * w for o in (json.loads(pt.read_text()) if pt.exists() else []) for v in o["st"] for w in (-.5, 0, .5, 1, 1.5)]; under = cKDTree(np.array(un)).query(P)[0] < 2.2; inside &= ~under
    # the curve
    n = len(P); de = cKDTree(P[on & ~own]).query(P)[0]; w0 = np.where(on, np.where(own, 1., .25), np.clip((de - 6) / 14, .04, 1)) * inside + 1e-6; tgt = np.where(on, dk, g + up); tgt[under] = 0; a = np.flatnonzero((C[1:-1] == C[:-2]) & (C[1:-1] == C[2:])) + 1; da, db = SQ[a] - SQ[a - 1], SQ[a + 1] - SQ[a]; m = 2 / (da + db); r = np.arange(len(a)); B = sp.csr_matrix((np.r_[m / da, -m / da - m / db, m / db], (np.r_[r, r, r], np.r_[a - 1, a, a + 1])), (len(a), n)); K = 11. ** 4 * (B.T @ B)
    pr = cKDTree(P).query_pairs(1.0, output_type="ndarray"); pr = pr[(C[pr[:, 0]] != C[pr[:, 1]]) | (np.abs(pr[:, 0] - pr[:, 1]) > 3)]; r = np.arange(len(pr)); G = sp.csr_matrix((np.r_[np.ones(len(r)), -np.ones(len(r))], (np.r_[r, r], np.r_[pr[:, 0], pr[:, 1]])), (len(r), n)); K = K + 3 * (G.T @ G); w = w0.copy(); y = tgt
    for _ in range(10): y = spl.spsolve((K + sp.diags(w)).tocsc(), w * tgt); w = w0 / (1 + ((y - tgt) / .06) ** 2) ** .5
    e = np.abs(y - tgt); k = inside & ~on; print("curve against the ground, off the bridges: median %.3f, 99 %% %.3f, most %.2f at %s; on the bridges at most %.3f" % (np.median(e[k]), np.quantile(e[k], .99), e[k].max(), P[k][e[k].argmax()].round().tolist(), e[on].max()))
    t = cKDTree(P); mv = [0., 0.]; a = np.flatnonzero((C[:-1] == C[1:]) & (on[:-1] | on[1:])); v = np.arange(8)[:, None] / 8; PF = (P[a] * (1 - v[:, :, None]) + P[a + 1] * v[:, :, None]).reshape(-1, 2); YF = (y[a] * (1 - v) + y[a + 1] * v).ravel(); KF = D(PF, np.tile(np.where(on[a], dk[a], dk[a + 1]), 8)); k = np.isfinite(KF); PF, YF, KF = PF[k], YF[k], KF[k]; to = cKDTree(PF)      # every 25 cm, up to the very end of the deck
    for f, (_, a) in packs.items():                    # the decks follow the curve: a bridge of its own takes its height, a road bridge that carries streetcars moves by the difference; piers and lamps on it go with it
        o = 0; org = np.array(f.stem.split("_"), int) * TILE
        for k, b, m in zip(*(a.get(q, np.zeros(0)).tolist() for q in ("rk", "rb", "rn"))):
            i = np.arange(o, o + m); o += m
            if k == 9 or b not in (0, 7) or not m: continue
            q = np.c_[a["sx"][i], a["sz"][i]] / 50 - 128 + org; h0 = a["sy"][i] / 100
            if k == 7: d, c = t.query(q, k=2); v = 1 / (d + 1e-3); h = np.where(d[:, 0] < 2, (y[c] * v).sum(1) / v.sum(1), h0)
            else:                                      # every deck by its own height below the track (two decks overlap where streets fork on a bridge)
                d, c = to.query(q); u = np.gradient(q, axis=0) if m > 1 else np.ones((1, 2)); u /= np.hypot(*u.T)[:, None] + 1e-9; o_ = (PF[c] - q)[:, 1] * u[:, 0] - (PF[c] - q)[:, 0] * u[:, 1]; al = np.abs(((PF[c] - q) * u).sum(1)); cr = np.where(o_ < 0, a["dl"][i] / 50 * np.minimum(1, -o_ / np.maximum(a["sl"][i] / 10, .1)), a["dr"][i] / 50 * np.minimum(1, o_ / np.maximum(a["sr"][i] / 10, .1)))
                h = h0 + np.where((d < 8) & (np.abs(KF[c] - h0) < .8), np.where(al < .5, YF[c] - cr - h0, YF[c] - KF[c]), 0)
            if np.abs(h - h0).max() < .005: continue
            a["sy"][i] = np.round(h * 100); mv[k == 7] = max(mv[k == 7], np.abs(h - h0).max()); w = np.linspace(0, 1, 13)[:, None, None]; B_ = (q[:-1] * (1 - w) + q[1:] * w).reshape(-1, 2); w = w[:, :, 0]; y0, dy = (h0[:-1] * (1 - w) + h0[1:] * w).ravel(), ((h - h0)[:-1] * (1 - w) + (h - h0)[1:] * w).ravel(); wd = float(np.maximum(a["sl"][i], a["sr"][i]).max()) / 10 + 1; T = cKDTree(B_)
            for ax, az, ay in (("bx", "bz", "by"), ("lx", "lz", "ly"), ("qx", "qz", "qy")):
                if ay in a and len(a[ay]): d, c = T.query(np.c_[a[ax], a[az]] / 50 - 128 + org); z = (d < wd) & (np.abs(a[ay] / 100 - y0[c]) < 1.3); a[ay] = (a[ay] + np.where(z, np.round(dy[c] * 100), 0)).astype(a[ay].dtype)
    print("decks moved by at most %.2f m (road bridges), %.2f m (streetcar bridges)" % tuple(mv)); D = Deck(packs); rails_on_decks(packs, D); v = D(P[on], y[on]); dk[on] = np.where(np.isfinite(v), v, y[on])
    for f, (_, a) in packs.items():                    # the first metres of a strip often lie on the street in front of the bridge: rails at the height of the street
        o = 0; org = np.array(f.stem.split("_"), int) * TILE
        for k, m in zip(*(a.get(q, np.zeros(0)).tolist() for q in ("rk", "rn"))):
            i = np.arange(o, o + m); o += m
            if k == 9: q = np.c_[a["sx"][i], a["sz"][i]] / 50 - 128 + org; d, c = t.query(q); z = ~on[c] & (d < 1.2) & (np.abs(y[c] - a["sy"][i] / 100) < 1.5) & np.isnan(D(q, a["sy"][i] / 100)); a["sy"][i[z]] = np.round(y[c[z]] * 100)
    # the terrain nodes
    ty = y - up; near = cKDTree(P[on]).query(P)[0] if on.any() else np.full(n, 1e9); off = cKDTree(P[~on & inside]).query(P)[0]; t = np.gradient(P, axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; nr = np.c_[-t[:, 1], t[:, 0]]
    a = np.flatnonzero(inside & ~on); b = a; c = np.flatnonzero(inside & on & (off < 14)); f = np.flatnonzero(inside & on & ((off < 3) | (off < 8.5) & (g > dk - 1.2)))      # on the track; beside its rails, so that no slope next to the track tilts it; below the first metres of a bridge, the ground mesh bends every 8 m, so it goes on close under the deck and must not come through it
    PT = np.vstack([P[a], P[b] - nr[b] * 1.3, P[b] + nr[b] * 1.3, P[f], P[c] - nr[c] * 1.4, P[c], P[c] + nr[c] * 1.4]); TY = np.r_[ty[a], ty[b], ty[b], dk[f] - up[f] - np.where(off[f] < 2.1, .005, .08), np.tile(dk[c] - up[c] - np.clip(off[c] * .02 - .035, .0, .12), 3)]; WS = np.r_[np.where(near[a] < 5, 25., np.where(near[a] < 14, 6., 2.)), np.full(2 * len(b), 1.), np.where(off[f] < 2.1, 25., 3.), np.full(3 * len(c), 30.)]; cap = np.r_[np.zeros(len(a) + 2 * len(b) + len(f), bool), np.ones(3 * len(c), bool)]
    jj, ii = np.mgrid[0:NZ, 0:NX]; N = np.c_[ii.ravel() * S + X0, jj.ravel() * S + Z0]; d_, q = cKDTree(P[c]).query(N, distance_upper_bound=3); m_ = np.flatnonzero(np.isfinite(d_)); v_ = D(N[m_], dk[c][q[m_]]); v_ = v_ - up[c][q[m_]]; m_, v_ = m_[np.isfinite(v_)], v_[np.isfinite(v_)]; PT = np.vstack([PT, N[m_] + 1e-6]); TY = np.r_[TY, v_ - .04]; WS = np.r_[WS, np.full(len(m_), 30.)]; cap = np.r_[cap, np.ones(len(m_), bool)]      # the nodes themselves stay under the deck, too
    N = np.vstack([N, N[GR.k]]); k = (PT[:, 0] > X0) & (PT[:, 0] < X0 + (NX - 1) * S) & (PT[:, 1] > Z0) & (PT[:, 1] < Z0 + (NZ - 1) * S); PT, TY, WS, cap = PT[k], TY[k], WS[k], cap[k]; dn = cKDTree(PT).query(N, distance_upper_bound=14)[0]
    V = np.flatnonzero(np.isfinite(dn)); ix = np.full(len(N), -1); ix[V] = np.arange(len(V)); r = np.arange(len(PT))
    nd4, w4 = GR.wts(PT); w4 = np.where(H[nd4] < TY - 1.2, 0, w4); sm = w4.sum(0); ok = sm > .15; w4 = np.where(ok, w4 / np.maximum(sm, 1e-9), 0); WS = np.where(ok, WS, 0)      # nodes at the foot of an abutment belong to what is down there: they stay, and the edge is drawn as a wall (src/core/height.js)
    A = sp.csr_matrix((w4.ravel(), (np.tile(r, 8), np.maximum(ix[nd4.ravel()], 0))), (len(PT), len(V)))
    I = ix[:NZ * NX].reshape(NZ, NX); rows = []
    for p, q, z in ((I[:, :-2], I[:, 1:-1], I[:, 2:]), (I[:-2], I[1:-1], I[2:])): k = (p >= 0) & (q >= 0) & (z >= 0); rows.append((p[k], q[k], z[k]))
    p, q, z = (np.concatenate(v) for v in zip(*rows)); r = np.arange(len(p)); F = sp.csr_matrix((np.r_[np.ones(len(r)), -2 * np.ones(len(r)), np.ones(len(r))], (np.r_[r, r, r], np.r_[p, q, z])), (len(r), len(V))); res = np.where(ok, TY - (w4 * H[nd4]).sum(0), 0); act = ~cap | (res < 0); R_ = .002 * (F.T @ F) + sp.diags(.004 + .05 * (dn[V] / 5) ** 4)
    for _ in range(14): W = sp.diags(WS * act); dl = spl.spsolve((A.T @ W @ A + R_).tocsc(), A.T @ (W @ res)); act = ~cap | (A @ dl > res - 1e-3)
    T = tracks(); hv = cKDTree(T[:, :2]).query(N[V])[0] < 7.2; dl[hv] = np.minimum(dl[hv], 0); dl[np.asarray((A.T @ (WS > 0)) == 0).ravel()] *= .5; h = H.copy(); h[V] += dl; GR.Z = h; u = a; k = np.ones(len(a), bool); e = np.abs(ty[a] - GR.at(P[a])); over = ((w4 * h[nd4]).sum(0) - TY)[cap & ok]; print("ground over the deck line at most %.2f" % over.max(initial=0))
    print("ground against the curve now: 99 %% %.3f, 99.9 %% %.3f, most %.2f at %s; nodes moved > 5 cm %d, > 20 cm %d, most %.2f" % (np.quantile(e, .99), np.quantile(e, .999), e.max(), P[u][k][e.argmax()].round().tolist(), (np.abs(dl) > .05).sum(), (np.abs(dl) > .2).sum(), np.abs(dl).max()))
    if "--v" in sys.argv:
        for k in np.argsort(-np.abs(dl))[:400]:
            if not any(np.hypot(*(N[V[k]] - q)) < 25 for q in seen): seen.append(N[V[k]]); print("  node", N[V[k]].astype(int).tolist(), "moved %.2f" % dl[k])
        bad = np.where(on, np.abs(y - dk), 0); seen = []
        for k in np.argsort(-bad)[:300]:
            if bad[k] > .06 and not any(np.hypot(*(P[k] - q)) < 25 for q in seen): seen.append(P[k]); print("  deck against the curve", P[k].round().tolist(), "%.2f" % (dk[k] - y[k]))
    if dry: return
    for (tx, tz), f in files.items():
        write(f, *GR.tile(tx, tz))
        if (LAST / f.name).exists() and (LAST / f.name).read_bytes() == was[f]: (LAST / f.name).write_bytes(f.read_bytes())
        (B1 / f.name).write_bytes(f.read_bytes())      # smooth_roads.py goes on taking this for its own output and starts from the lidar again
    ch = 0
    for f, (mt, a) in packs.items():
        b = f.read_bytes()
        if any(len(a[q]) != len(old[f][q]) or (a[q] != old[f][q]).any() for q in a): write_gz(f, pack_arrays(mt, a)); ch += f.read_bytes() != b
        (S1 / f.name).write_bytes(f.read_bytes())
    print("written; structures tiles changed:", ch)


if __name__ == "__main__": main("--dry" in sys.argv)
