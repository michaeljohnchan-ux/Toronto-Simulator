"""Contact wires of the streetcars over the smoothed tracks: where a wire hangs more than 25 cm beside its track, or more than 12 cm off its height (5.6 m over the rail, on bridges too), it is laid again;
the ends of the span wires go with it. Run after build_furniture.py, tram_lines.py and smooth_tracks.py; changes only the wires in public/data/furniture.   python3 relay_wires.py [--dry]"""
from smooth_tracks import *
import shapely
from track_profile import offsets


def main(dry):
    lock = open(RAW.parent / "ground.lock", "w"); dry or "--nolock" in sys.argv or fcntl.flock(lock, fcntl.LOCK_EX); H = np.zeros((NZ, NX))
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1): H[(tz - TZ0) * 256:(tz - TZ0) * 256 + 257, (tx - TX0) * 256:(tx - TX0) * 256 + 257] = read(SRC / f"{tx}_{tz}.bin")
    P, up, C, _ = offsets(.5); t = np.gradient(P, axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; T = cKDTree(P); g = bil(H, P) + up; packs = {f: load(f) for f in sorted(DIR.glob("*_*.bin"))}; D = Deck(packs)
    fur = {f: load(f) for f in sorted((DATA / "furniture").glob("*_*.bin"))}; W, K, at = [], [], []
    for f, (_, a) in fur.items():
        if "wk" in a: w = a["w"].reshape(-1, 6) / 16.; o = np.array(f.stem.split("_"), int) * TILE; w[:, [0, 3]] += o[0]; w[:, [2, 5]] += o[1]; W.append(w); K.append(a["wk"]); at.append((f, len(w), o))
    W, K = np.vstack(W), np.concatenate(K); old = W.copy(); E = np.vstack([W[:, :3], W[:, 3:]]); con = np.r_[K, K] == 0; u = W[:, [3, 5]] - W[:, [0, 2]]; u /= np.hypot(*u.T)[:, None] + 1e-9; u = np.vstack([u, u]); dl = np.zeros((len(E), 3)); n = [0, 0]
    ref = D(P, g + 5.6 * 0 + 0); lo = np.flatnonzero(np.isfinite(ref)); g[lo] = np.maximum(g[lo], ref[lo])
    for i in np.flatnonzero(con):                      # contact wires
        c = np.array(T.query_ball_point(E[i, [0, 2]], 2.4), int); c = c[np.abs(t[c] @ u[i]) > .9] if len(c) else c
        if not len(c): continue
        j = c[np.hypot(*(P[c] - E[i, [0, 2]]).T).argmin()]; h = D(P[j:j + 1], np.array([E[i, 1] - 5.6]))[0]; h = g[j] if not np.isfinite(h) else max(h, g[j]) if abs(h - g[j]) < 1 else h; d = P[j] - E[i, [0, 2]]; e = h + 5.6 - E[i, 1]
        if np.hypot(*d) > .25: dl[i, [0, 2]] = d; n[0] += 1
        if .12 < abs(e) < 1.6: dl[i, 1] = e; n[1] += 1
    m = len(W); L = np.hypot(*(W[:, [0, 2]] - W[:, [3, 5]]).T); X, V = [], []
    for i in np.flatnonzero((K == 0)): s = np.linspace(0, 1, max(2, int(L[i]) + 1))[:, None]; X.append(W[i, :3] * (1 - s) + W[i, 3:] * s); V.append(dl[i] * (1 - s) + dl[i + m] * s)
    X, V = np.vstack(X), np.vstack(V); d, j = cKDTree(X[:, [0, 2]]).query(E[:, [0, 2]]); k = ~con & (d < .9) & (np.abs(E[:, 1] - X[j, 1] - .2) < .35); dl[k] = V[j[k]]; E += dl; W = np.hstack([E[:m], E[m:]]); mv = np.abs(W - old).max(1) > .03
    print("wire ends moved sideways %d, up or down %d (most %.2f m), span ends with them %d; wires changed %d of %d" % (*n, np.abs(dl[:, 1]).max(), (np.abs(dl[k]).max(1) > .03).sum(), mv.sum(), m))
    # walls and fences of the map that stand in the two ramps to the tunnels (src/modules/transit/portals.js draws the walls there)
    from tram_ramps import RAMP; cut = shapely.union_all(RAMP) if RAMP else None; ch = set(); gone = 0.
    for f, (_, a) in fur.items():
        if cut is None or not len(a.get("lk", ())): continue
        o = np.array(f.stem.split("_"), int) * TILE; q = a["lp"].reshape(-1, 2) / 16 + o; e = np.cumsum(a["ln"]); out = {"lk": [], "lh": [], "ln": [], "lp": []}; hit = False
        for k, h, b, c in zip(a["lk"], a["lh"], e - a["ln"], e):
            l = shapely.LineString(q[b:c]) if c - b > 1 else None; parts = [q[b:c]]
            if l is not None and l.intersects(cut): r = l.difference(cut); gone += l.length - r.length; hit = True; parts = [shapely.get_coordinates(p) for p in shapely.get_parts(r) if p.length > 1.5]
            for p in parts: out["lk"].append(k); out["lh"].append(h); out["ln"].append(len(p)); out["lp"].append(np.round((p - o) * 16))
        if hit: ch.add(f); a.update({k: (np.concatenate(v).ravel() if k == "lp" else np.array(v)).astype(a[k].dtype) if v else a[k][:0] for k, v in out.items()})
    print("walls in the ramps left out: %.0f m" % gone)
    if dry: return
    o = 0
    for f, c, org in at:
        w, z = W[o:o + c].copy(), mv[o:o + c]; o += c
        if z.any(): ch.add(f); w[:, [0, 3]] -= org[0]; w[:, [2, 5]] -= org[1]; a = fur[f][1]; v = a["w"].reshape(-1, 6).copy(); v[z] = np.round(w[z] * 16); a["w"] = v.ravel().astype(np.int16)
    for f in ch: write_gz(f, pack_arrays(*fur[f]))


if __name__ == "__main__": main("--dry" in sys.argv)
