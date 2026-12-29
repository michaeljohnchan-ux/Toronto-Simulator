"""Puts the streetcar routes of public/data/transit/net.bin on the smoothed tracks (tram_lines.py), so vehicles run exactly on the rails that build_ground_tiles.py draws.
Run after crop_transit.mjs. The mapped streetcar routes are kept in RAW/transit_net_map.bin (a net.bin without the mark meta.tram is a fresh build and replaces it); everything else in net.bin stays as it is.      python3 tram_routes.py [--out FILE]"""
import gzip, sys
import numpy as np, shapely
from common import *
from tram_lines import warp, clen, route, unit
WRONG = {"509": [(1100, 2010)], "510": [(7140, 7440, (-388.4, 513.2), (-.3, -.95))], "511": [(3440, 3540)]}      # eastbound 509 on the westbound track from Fleet St to Spadina, northbound 510 through the turning loop at Queens Quay, southbound 511 across the junction at Fleet St: s ranges on the map, and a point to go by with its direction
SIDE = {("501", "Yonge Street"): 4.6, ("506", "St Matthews Road"): 5.2}      # from the track to the sidewalk on its right, m; platforms beside the track 3.2
F, BASE = DATA / "transit" / "net.bin", RAW / "transit_net_map.bin"
TYP = {"u8": "<u1", "i16": "<i2"}

def reroute(id, l, cut, P, s, y, k):
    """the timetable's map matching hops between tracks where two of them cross. Those stretches are laid again along rails that connect"""
    d = np.diff(P, axis=0); u = d / (np.hypot(*d.T)[:, None] + 1e-9); c = (u[1:] * u[:-1]).sum(1); R = [q for q in WRONG.get(id, [])]; ends = {q[0] for q in cut} | {q[0] - 1 for q in cut}
    for i in np.flatnonzero(c < np.cos(np.radians(24))) + 1:
        if edge(P[i]) > 0 and not any(a[0] <= s[i] <= a[1] for a in R) and not ends & {i - 1, i, i + 1} and 3 < i < len(P) - 3: R.append((s[i] - 35, s[i] + 35))
    for a, b, *via in sorted(R)[::-1]:
        i, j = int(np.searchsorted(s, a)), int(np.searchsorted(s, b))
        for grow in range(4):
            if via: v, w = np.array(via[0]), unit(np.array(via[1])); q0, q1 = route(P[i], v, u[i], w), route(v, P[j], w, u[j - 1]); q = np.vstack([q0, q1[1:]]) if q0 is not None and q1 is not None else None
            else: q = route(P[i], P[j], u[i], u[j - 1])
            if q is not None: break
            i, j = max(1, i - 3), min(len(P) - 2, j + 3)
        old = P[i:j + 1]
        if q is None or clen(q)[-1] > clen(old)[-1] * 1.25 + 8: print("  no better way:", id, np.round(P[(i + j) // 2])); continue
        dv = max(np.hypot(*(q - p).T).min() for p in old)
        if dv < .1: continue
        so, sn = s[i:j + 1], s[i] + clen(q); g = sn[-1] - s[j]; print("  relaid:", id, np.round(P[i]), "->", np.round(P[j]), round(so[-1] - so[0]), "m, up to", round(float(dv), 1), "m aside")
        def f(v):
            if v <= s[i]: return v
            if v >= s[j]: return v + g
            p = np.array([np.interp(v, s, P[:, 0]), np.interp(v, s, P[:, 1])]); return float(sn[np.hypot(*(q - p).T).argmin()])
        for w in l["stops"] + l.get("sig", []): w[0] = f(w[0])
        if "turn" in l: l["turn"] = f(l["turn"])
        fr = (sn - sn[0]) / (sn[-1] - sn[0]) * (so[-1] - so[0]) + so[0]; Y2, K2 = np.interp(fr, so, y[i:j + 1]), k[i:j + 1][np.clip(np.searchsorted(so, fr), 0, j - i)]
        for w in cut:
            if w[0] > j: w[0] += len(q) - (j - i + 1); w[3] += g
        P, s, y, k = np.vstack([P[:i], q, P[j + 1:]]), np.r_[s[:i], sn, s[j + 1:] + g], np.r_[y[:i], Y2, y[j + 1:]], np.r_[k[:i], K2, k[j + 1:]]; d = np.diff(P, axis=0); u = d / (np.hypot(*d.T)[:, None] + 1e-9)
    return P, s, y, k
def edge(p): return min(p[0] - TX0 * TILE, (TX1 + 1) * TILE - p[0], p[1] - TZ0 * TILE, (TZ1 + 1) * TILE - p[1])

_PT = None
def ramp(q):
    """height of the tunnel ramps (public/data/transit/portals.json, tools/build-portals.mjs) under the points q, NaN beside them"""
    global _PT
    if _PT is None: f = DATA / "transit" / "portals.json"; _PT = [(p := np.array(o["st"]), shapely.Polygon(np.vstack([p[:, :2], p[::-1, 6:8]])), shapely.LineString((p[:, 2:4] + p[:, 4:6]) / 2)) for o in (json.loads(f.read_text()) if f.exists() else [])]
    h = np.full(len(q), np.nan)
    for st, pg, c in _PT:
        i = np.flatnonzero(shapely.contains_xy(pg, q[:, 0], q[:, 1])); cl = clen(shapely.get_coordinates(c))
        if len(i): h[i] = np.interp(shapely.line_locate_point(c, shapely.points(q[i])), cl, st[:, 8])
    return h

def main():
    out = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else F; cur = F.read_bytes()
    def read(raw): b = gzip.decompress(raw); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); return h["meta"], {k: np.frombuffer(b, TYP[t], c, 4 + n + o).astype(np.int64) for k, (t, o, c) in h["arrays"].items()}
    M, A = read(cur)
    if not M.get("tram"): BASE.write_bytes(cur)
    M0, A0 = read(BASE.read_bytes()); old = {r["id"]: r for r in M0["routes"] if r["mode"] == "streetcar"}; M["tram"] = "smoothed"
    M["routes"] = [old.get(r["id"], r) for r in M["routes"]]
    d2 = A["d"].reshape(-1, 2); N0 = len(d2); d2 = np.vstack([d2, A0["d"].reshape(-1, 2)]); A = {k: np.r_[A[k], A0[k]] for k in ("y", "f")}; D, Y, K = [], [], []; o1 = 0; moved = []
    for r in M["routes"]:
        for l in r["legs"]:
            o, m = l["o"] + (N0 if r["mode"] == "streetcar" else 0), l["n"]; cut = l.get("cut") or [[0, l["base"][0] + d2[o, 0], l["base"][1] + d2[o, 1], 0]]; y, k = A["y"][o:o + m], A["f"][o:o + m]; P, s = np.empty((m, 2)), np.empty(m); st = [c[0] for c in cut] + [m]
            for c, a, e in zip(cut, st, st[1:]):
                q = d2[o + a:o + e].copy(); q[0] = c[1:3]; P[a:e] = np.cumsum(q, 0) / 100; s[a:e] = c[3] + clen(P[a:e]) if e - a > 1 else c[3]
            if r["mode"] == "streetcar":
                e = next((e for e in range(m - 1, max(m - 200, 20), -1) if m - e > 3 and np.hypot(*(P[e:] - P[:m - e])[:min(m - e - 1, 40)].T).max() < .3 and len(cut) == 1), None)      # the closed way overlaps itself across the seam: it would drive that piece twice, after a jump back
                if e: print(r["id"], "seam overlap removed:", round(s[-1] - s[e]), "m"); m = e + 1; P, s, y, k = P[:m], s[:m], y[:m], k[:m]; l["stops"] = [q for q in l["stops"] if q[0] < s[-1] - 1]; l["sig"] = [q for q in l.get("sig", []) if q[0] < s[-1] - 1]; l["len"] = float(s[-1]); st[-1] = m; P[-1] = P[0]
                P, s, y, k = reroute(r["id"], l, cut, P, s, y, k); m = len(P); st = [c[0] for c in cut] + [m]
                NP, NS, NY, NK, NC, S0, S1 = [], [], [], [], [], [], []; at = 0; shift = 0
                for c, a, e in zip(cut, st, st[1:]):
                    q, so, hit = warp(P[a:e], tol=0) if e - a > 1 else (P[a:e], np.zeros(1), None); so = so + s[a]; g = shapely.get_coordinates(shapely.simplify(shapely.LineString(q), .01)) if len(q) > 2 else q; kk = k[a:e][np.clip(np.searchsorted(s[a:e], so - .01), 0, e - a - 1)]; keep = np.zeros(len(q), bool); keep[[0, -1]] = True; j = 0
                    for p in g:
                        while not (q[j] == p).all(): j += 1
                        keep[j] = True
                    fl = ramp(q); kk = np.where(np.isnan(fl), kk, 0); inr = ~np.isnan(fl); keep[inr] = True      # on the ramps into the tunnels every metre counts
                    keep[1:] |= kk[1:] != kk[:-1]; keep[:-1] |= kk[1:] != kk[:-1]; last = 0
                    for i in range(len(q)):
                        if keep[i]: last = i
                        elif so[i] - so[last] >= 7.6: keep[i] = True; last = i
                    for _ in range(4):                  # a hop of a few centimetres from one track to the next must not become a corner
                        i = np.flatnonzero(keep); v = np.diff(q[i], axis=0); g_ = np.hypot(*v.T); an = np.abs((np.degrees(np.diff(np.arctan2(v[:, 1], v[:, 0]))) + 180) % 360 - 180); dv = q[i[2:]] - q[i[:-2]]; w_ = q[i[1:-1]] - q[i[:-2]]; off = np.abs(dv[:, 0] * w_[:, 1] - dv[:, 1] * w_[:, 0]) / (np.hypot(*dv.T) + 1e-9); bad = np.flatnonzero((an > 5) & (np.minimum(g_[:-1], g_[1:]) < .45) | (an > 7) & (off < .04)) + 1; bad = bad[np.r_[True, np.diff(bad) > 1]] if len(bad) else bad
                        if not len(bad): break
                        keep[i[bad]] = False
                    if e - a > 1: yy = np.interp(so, s[a:e], y[a:e])
                    else: yy = y[a:e].astype(float)
                    yy = np.where(inr, fl * 100, yy) if len(yy) == len(fl) else yy; q = np.round(q[keep], 2); sn = s[a] + shift + clen(q) if len(q) > 1 else np.array([s[a] + shift]); moved.append(sn[-1] - sn[0] - (so[-1] - so[0])); NC.append([at, round(q[0, 0] * 100), round(q[0, 1] * 100), round(float(sn[0]), 2)]); at += len(q); NP.append(q); NS.append(sn); NY.append(yy[keep]); NK.append(kk[keep]); S0.append(so[keep]); S1.append(sn); shift += moved[-1]
                S0, S1 = np.concatenate(S0), np.concatenate(S1); f = lambda v: round(float(np.interp(v, S0, S1)), 1)
                for q in l["stops"] + l.get("sig", []): q[0] = f(q[0])
                if "turn" in l: l["turn"] = f(l["turn"])
                for q in l["stops"]:                # streetcars have doors on the right only: where the timetable's point lies on the track or on its left, the stop is at the curb (or platform) on the right
                    if q[4] >= -.1 or edge(q[2:4]) < 60: continue
                    C_ = np.vstack(NP); i = int(np.clip(np.searchsorted(S1, q[0]), 1, len(S1) - 1)); u = unit(C_[i] - C_[i - 1]); p = C_[i - 1] + u * (q[0] - S1[i - 1])
                    if edge(p) < 0: continue
                    w = SIDE.get((r["id"], q[1]), 3.2); p = p + np.array([-u[1], u[0]]) * w; print("  stop on the right:", r["id"], q[1], [round(v, 1) for v in q[2:5]], "->", np.round(p, 1).tolist(), w); q[2], q[3], q[4] = round(float(p[0]), 1), round(float(p[1]), 1), w
                l["len"] = round(float(S1[-1]), 2); cut = NC; P, y, k = np.vstack(NP), np.round(np.concatenate(NY)).astype(int), np.concatenate(NK); m = len(P)
                if m - cut[-1][0] == 1 and len(cut) > 1: pass
            cm = np.round(P * 100).astype(np.int64); dd = np.diff(cm, axis=0, prepend=cm[:1])
            for c in cut: dd[c[0]] = 0
            l["cut"] = cut; l.pop("base", None); l["o"], l["n"] = o1, m; o1 += m; D.append(dd); Y.append(y); K.append(k)
    D = np.vstack(D); assert np.abs(D).max() < 32768
    write_gz(out, pack_arrays(M, {"y": np.concatenate(Y).astype(np.int16), "d": D.ravel().astype(np.int16), "f": np.concatenate(K).astype(np.uint8)}))
    print("points", len(d2), "->", len(D), "KB", len(cur) >> 10, "->", out.stat().st_size >> 10, "| length changed by at most", round(max(map(abs, moved)), 1), "m")

if __name__ == "__main__": main()
