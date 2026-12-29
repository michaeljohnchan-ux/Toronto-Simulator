"""Street furniture placement -> public/data/furniture/{tx}_{tz}.bin, citylights.bin, types.json.
Run build_furniture_signals.py first.  Sources, helpers and the tile format are documented in build_furniture_lib.py."""
from build_furniture_lib import *
from build_furniture_lib import IT, LINES, WIRES, _b
LINKS, DROPS, SIGH = [], [], []                 # (a,b) global item ids ; (item, dx, dz, h) ; (item, signal id, kind, arm, face yaw, arm yaw, length)
rot = lambda y: np.stack([np.sin(y), np.cos(y)], -1)          # yaw -> facing unit vector


def signals():
    """heads on the surveyed traffic-signal poles; synthetic poles where the survey has none. Returns used mask over POLE"""
    S = pickle.load(open(RAW / "furn_signals.pkl", "rb")); C = np.array([s["c"] for s in S]); m = np.flatnonzero(np.char.find(PS.astype(str), "Traffic Signal") >= 0); used = np.zeros(len(POLE), bool)
    d, own = cKDTree(C).query(POLE[m]); g = collections.defaultdict(list)
    for i, dd, o in zip(m, d, own):
        if dd < S[o]["ext"] + 34: g[o].append(i)
    ny = 0
    for si, s in enumerate(S):
        c = s["c"]; P = [POLE[i] for i in g[si]]; lamp = [int("Light" in PS[i]) for i in g[si]]; heads = []
        used[g[si]] = True
        def pole(cost, fb, lim):
            nonlocal ny
            if P:
                k = np.array([cost(p) for p in P]); j = int(np.argmin(k))
                if k[j] < lim: return j
            if fb is None: return -1
            q, ok = kerb_fix(np.array([fb]), .7, 9); P.append(q[0]); lamp.append(0); ny += 1; return len(P) - 1
        arms = s["arms"]
        for ai, a in enumerate(arms):
            dv = a["d"]; n = np.array([-dv[1], dv[0]]); cr = max([max(abs(b["lo"]), abs(b["hi"])) for b in arms if abs(b["d"] @ dv) < .8] or [2.0])
            if a["inn"]:
                lane = a["ihi"] - min(5.2, (a["ihi"] - a["ilo"]) * .55)
                def pc(p): w = p - c; al, l = w @ dv, w @ n; return abs(l - a["ihi"] - 1.2) + .35 * abs(al - cr - 2) + (0 if al > 0 else 30)
                j = pole(pc, c + dv * (cr + 2.0) + n * (a["ihi"] + 1.1), 11); l = (P[j] - c) @ n; heads.append((j, 0, ai, yaw_of(-dv), yaw_of(-n) if l > lane else yaw_of(n), float(np.clip(abs(l - lane), 1.0, 7.5))))
                if a["hi"] - a["lo"] > 6.5 or RANK[a["cls"]] > 2:
                    lt = a["ilo"] - 1.0 if a["ilo"] - a["lo"] > 9 else a["lo"] - 1.1
                    def sc(p): w = p - c; al, l = w @ dv, w @ n; return min(abs(l - lt), abs(l - a["ilo"] + 1) + .5) + .35 * abs(al - cr - 2) + (0 if al > 0 else 30)
                    j = pole(sc, c + dv * (cr + 2.0) + n * lt, 9); l = (P[j] - c) @ n
                    if j != heads[-1][0]: heads.append((j, 1, ai, yaw_of(-dv), yaw_of(n), float(np.clip(a["ilo"] + .5 - l, .55, 3.2))))
            for sd, e in ((1, a["hi"] + 1.6), (-1, a["lo"] - 1.6)):         # pedestrian heads at both ends of the crosswalk
                q = c - dv * a["cw"] + n * e; j = pole(lambda p: np.hypot(*(p - q)), None, 7.5)
                if j >= 0: heads.append((j, 2, ai, yaw_of(-n * sd), 0., 0.))
        if not P: continue
        P = np.array(P); y, k, dist, _, _ = face(P); it = add("sig_pole", P, y, v=np.array(lamp) + 2 * np.array([is_led(NAME[a]) for a in k]) + 4 * (H(P, 3) < .3), dy=deck(k, P))
        SIGH.extend((it[h[0]], s["id"], *h[1:]) for h in heads)
        h = H(P, 5); j = int(np.argmin(h)); w = P[j] - c; w /= np.hypot(*w) or 1; q = P[j] + w * 2.2       # controller cabinet on one corner
        if not in_road(q[None])[0] and not in_bld(q[None], .4)[0]: add("cabinet", q, y[j], v=1 + 2 * int(h[j] < .16), dy=0)
    log("signals", len(S), "heads", len(SIGH), "synthetic poles", ny); return used


def tram(used):
    """streetcar overhead: contact wires on every track, spans to the surveyed poles on both sides"""
    TR = [r for r in RAIL if r["cls"] == "tram" and np.hypot(*np.ptp(r["xz"], 0)) > 4]; L = np.array([shapely.LineString(r["xz"]) for r in TR], object); T = STRtree(L); usedT = []; sp = 0
    for r, l in zip(TR, L):
        c = shapely.get_coordinates(shapely.segmentize(l.simplify(.1), 34)); j = np.array([int(np.argmin(np.hypot(*(r["xz"] - p).T))) for p in c])
        for a in range(len(c) - 1):
            if not r["tunnel"][j[a]] and not r["tunnel"][j[a + 1]]: WIRES.append((c[a][0], r["y"][j[a]] + 5.6, c[a][1], c[a + 1][0], r["y"][j[a + 1]] + 5.6, c[a + 1][1], 0, .04))
    mm = shapely.line_merge(shapely.MultiLineString(list(L))); ST = []
    for line in sorted(getattr(mm, "geoms", None) or [mm], key=lambda l: -l.length):
        if line.length > 40: p, d = walk(line, 31, 10); ST += list(zip(p, d))
    P = np.array([s[0] for s in ST]); D = np.array([s[1] for s in ST]); N = np.stack([-D[:, 1], D[:, 0]], 1); mid = P.copy(); hg = np.zeros(len(P))
    for i in range(len(P)):          # centre between parallel tracks
        o = [0.]; ray = shapely.LineString([P[i] - N[i] * 6, P[i] + N[i] * 6])
        for k in T.query(ray):
            I = L[k].intersection(ray)
            if I.geom_type == "Point": o.append(float((np.array([I.x, I.y]) - P[i]) @ N[i]))
        mid[i] += N[i] * (min(o) + max(o)) / 2; hg[i] = (max(o) - min(o)) / 2
    tn = np.array([[int(np.argmin(np.hypot(*(TR[k]["xz"] - m).T))), k] for m, k in zip(mid, T.nearest(pts(P)))]); tnl = np.array([TR[k]["tunnel"][j] for j, k in tn]); yT = np.array([TR[k]["y"][j] for j, k in tn])
    ok = thin(mid, 19) & ~tnl; mid, D, N, hg, yT = mid[ok], D[ok], N[ok], hg[ok], yT[ok]
    cand = np.flatnonzero(~used & np.isin(PS, ["Street Light Pole", "Miscellaneous Pole"])); CT = cKDTree(POLE[cand]); k, dist, foot, rdv, _ = nearest(mid); taken = {}; gy = ground(mid)
    for i in range(len(mid)):
        for s in (1, -1):
            j = [a for a in CT.query_ball_point(mid[i], 21)]; best, bc = None, 15.
            for a in j:
                w = POLE[cand[a]] - mid[i]; la, lt = w @ D[i], (w @ N[i]) * s
                if lt > hg[i] + 1.6 and abs(la) < 15 and lt < 16: c = abs(la) + .35 * lt; (best, bc) = (cand[a], c) if c < bc else (best, bc)
            if best is not None: q = POLE[best]; y0 = yT[i]
            else:
                q = None
                mixed = dist[i] < 3 and abs(rdv[i] @ D[i]) > .9
                for ex in ([VW[k[i]] + .8 + e for e in (0, 1.5, 3, 5)] if mixed else [hg[i] + 2.4, hg[i] + 3.2]):
                    t = mid[i] + N[i] * s * ex
                    if not in_road(t[None], .1, False)[0] and not in_bld(t[None], .3)[0]: q = t; break
                if q is None: continue
            key = best if best is not None else (round(q[0], 1), round(q[1], 1))
            if key not in taken:
                lampp = best is not None and PS[best] == "Street Light Pole"; nm = NAME[k[i]]; dk = max(0., yT[i] - gy[i]) if yT[i] - gy[i] > 1.5 else 0
                add("tram_pole", q, yaw_of(-N[i] * s), v=int(lampp) + 2 * int(is_led(nm)) + 4 * int(nm.startswith("Spadina") or nm.startswith("St. Clair")), dy=dk); taken[key] = 1; usedT.append(q)
                if best is not None: used[best] = True
            a = mid[i] + N[i] * s * hg[i]; WIRES.append((q[0], yT[i] + 7.7, q[1], a[0], yT[i] + 6.0, a[1], 1, .10)); WIRES.append((a[0], yT[i] + 6.0, a[1], a[0], yT[i] + 5.6, a[1], 1, 0)); sp += 1
        if hg[i] > .3: a, b = mid[i] + N[i] * hg[i], mid[i] - N[i] * hg[i]; WIRES.append((a[0], yT[i] + 6.0, a[1], b[0], yT[i] + 6.0, b[1], 1, .01))
    log("streetcar poles", len(usedT), "spans", sp, "wires", len(WIRES)); return np.array(usedT)


def link(Q, D=None):
    """greedy pole-to-pole chains: short, straight, at most two spans per pole plus branches at corners"""
    pr = cKDTree(Q).query_pairs(66, output_type="ndarray"); v = Q[pr[:, 1]] - Q[pr[:, 0]]; l = np.hypot(*v.T); m = l > 9; pr, v, l = pr[m], v[m] / l[m][:, None], l[m]
    al = np.maximum(abs((v * D[pr[:, 0]]).sum(1)), abs((v * D[pr[:, 1]]).sum(1))); cost = l * (1 + 2.2 * (1 - al)); o = np.argsort(cost); adj = [[] for _ in Q]; out = []; par = list(range(len(Q)))
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for e in o:
        if cost[e] > 82: break
        a, b = pr[e]; w = v[e]
        if len(adj[a]) > 1 or len(adj[b]) > 1 or f(a) == f(b): continue
        if any(w @ x > -.55 for x in adj[a]) or any(-w @ x > -.55 for x in adj[b]): continue
        adj[a].append(w); adj[b].append(-w); par[f(a)] = f(b); out.append((a, b))
    for e in o:                                      # branch at the corner / tie into the main line
        if l[e] > 42: continue
        a, b = pr[e]; w = v[e]
        if f(a) != f(b) and min(len(adj[a]), len(adj[b])) <= 1 and all(abs(w @ x) < .8 or w @ x < 0 for x in adj[a]) and all(abs(w @ x) < .8 or w @ x > 0 for x in adj[b]): adj[a].append(w); adj[b].append(-w); par[f(a)] = f(b); out.append((a, b))
    return np.array(out).reshape(-1, 2)


def poles(used, tramP):
    G, T = osm("street_lamp"); R = shapely.get_coordinates(shapely.centroid(G)); hm = np.array([t.get("street_lamp") == "high_mast" or t.get("lamp_mount") == "high_mast" or t.get("support") == "high_mast" for t in T]); fl = np.array(["field" in t.get("street_lamp", "") + t.get("note", "") or "tennis" in t.get("note", "") for t in T])
    LU = overture("land_use", ["class", "geometry"]); lc = np.array(LU["class"].to_pylist()); pk = wkb_to_local(LU["geometry"].take(np.flatnonzero(np.isin(lc, ["park", "plaza", "cemetery", "university", "garden", "pedestrian"]))).to_pylist()); PKT = STRtree(pk)
    fw = [r for r in ROADS if r["cls"] in ("path", "footway", "cycleway", "pedestrian") and r["sub"] not in ("sidewalk", "crosswalk")]; FT = STRtree([shapely.LineString(r["xz"]) for r in fw]); FL = FT.geometries
    j = np.flatnonzero(~used & np.isin(PS, ["Street Light Pole", "Miscellaneous Pole", "Pedestrian Light Pole", "Traffic Signal Pole", "Street Light and Traffic Signal Pole"])); P, S = POLE[j], PS[j]
    k, dist, foot, d, side = nearest(P); street = dist < VW[k] + 8; da = np.full(len(P), 99.); aq = AT.query_nearest(pts(P), all_matches=False, return_distance=True, max_distance=9); da[aq[0][0]] = aq[1]; ka = np.zeros(len(P), int); ka[aq[0][0]] = ALY[aq[0][1]]
    lane = (da < 5) & (dist > VW[k] + 5); light = np.char.startswith(S.astype(str), "Street Light"); misc = S == "Miscellaneous Pole"; mw = np.isin(CLS[k], ["motorway", "trunk"]) & (dist < VW[k] + 14)
    onpark = np.zeros(len(P), bool); onpark[PKT.query(pts(P), predicate="intersects")[0]] = True; tr = ~free(P, tramP, 26)
    # overhead lines run along this block? share of unlit poles per 300 m block of each street
    blk = [f"{NAME[a]}|{int(x // 300)}|{int(z // 300)}" for a, (x, z) in zip(k, foot)]; g = collections.defaultdict(lambda: [0, 0])
    for b, m, s, t in zip(blk, misc, street, tr):
        if s and not t: g[b][int(m)] += 1
    fr = np.array([g[b][1] / max(1, sum(g[b])) for b in blk]); nb = np.array([sum(g[b]) for b in blk]); core = in_core(P); res = np.isin(CLS[k], ["residential", "unclassified", "living_street"])
    over = street & ~mw & ~tr & (fr > np.where(core, .24, .1)) & (nb > 2); hyd = ((over & (light | misc)) | (lane & (light | misc)) | (misc & ~street & ~onpark & ~core)) & ~mw
    # one-pole-per-side cleanup is not needed: the survey is real. Everything else becomes a lamp or a bare pole
    path = ~hyd & ((S == "Pedestrian Light Pole") | (light & ~street & ~mw & (onpark | ~np.ones(len(P), bool))))
    dirw = np.where(lane[:, None], 0, 0) + foot - P; q = pts(P); yy = yaw_of(dirw)
    if lane.any(): a = np.flatnonzero(lane); La = VL[ka[a]]; f2 = shapely.get_coordinates(shapely.line_interpolate_point(La, shapely.line_locate_point(La, q[a]))); yy[a] = yaw_of(f2 - P[a])
    n = np.stack([-d[:, 1], d[:, 0]], 1) * -side[:, None]; yy[street] = yaw_of(n[street]); dk = deck(k, P) * street
    led = np.array([is_led(NAME[a]) for a in k]); hh = H(P)
    hi = np.zeros(len(P), bool); far = cKDTree(R[hm]).query(P)[0] < 12; hi = far & (light | misc) & ~hyd | (light & mw & (dist > VW[k] + 6) & (hh < .25)); fld = (cKDTree(R[fl]).query(P)[0] < 9) & ~hyd
    # hydro
    h = np.flatnonzero(hyd); sz = np.where(lane[h], 92, np.where(res[h] | ~street[h], 104, 122)); idx = add("hydro_pole", P[h], yy[h], v=(light[h] * 1) + 2 * ((hh[h] < .17) & ~misc[h] | (hh[h] < .3) & misc[h]) + 4 * led[h] + 8 * (~res[h] & street[h] & (hh[h] > .4)) + 16 * lane[h], sz=sz, dy=dk[h])
    HP = [P[h]]; HD = [np.where(lane[h][:, None], np.stack([np.cos(yy[h]), -np.sin(yy[h])], 1), d[h])]; HI = [idx]
    # lamps
    o = np.flatnonzero(~hyd); t = np.full(len(P), -1)
    for i in o:
        if hi[i]: t[i] = TI["lamp_highmast"]
        elif fld[i]: t[i] = TI["lamp_field"]
        elif path[i]: t[i] = TI["lamp_path"]
        elif mw[i] and light[i]: t[i] = TI["lamp_cobra"]
        elif light[i] and street[i]: t[i] = TI[street_lamp(NAME[k[i]], CLS[k[i]], P[i], i)]
        elif light[i]: t[i] = TI["lamp_lot"]
        elif misc[i] or S[i] == "Traffic Signal Pole": t[i] = TI["plain_pole"] if street[i] or hh[i] < .3 else -1
    for ty in set(t[t >= 0]): m = np.flatnonzero(t == ty); add(int(ty), P[m], yy[m], v=led[m] + 2 * (mw[m] | (VW[k[m]] > 8)), dy=dk[m])
    log("surveyed poles: hydro", len(h), "of which lane", lane[h].sum(), collections.Counter(TYPES[a] for a in t if a >= 0))
    # beyond the city limits: OSM + spacing along the streets
    use = ~city(R); used2 = np.r_[P, R[use]]; i = np.flatnonzero(use); yk, kk, dd, _, _ = face(R[i]); near = dd < VW[kk] + 9; pt, ok = R[i], None
    for a, p, y, kx, nr in zip(i, pt, yk, kk, near):
        ty = "lamp_highmast" if hm[a] else "lamp_field" if fl[a] else "lamp_path" if not nr and onp(PKT, p) else street_lamp(NAME[kx], CLS[kx], p) if nr else "lamp_lot"; add(ty, p, y, v=int(is_led(NAME[kx])))
    ch = []; lam = []; sel = np.flatnonzero(np.isin(CLS, ["residential", "unclassified", "living_street", "tertiary", "secondary", "primary", "trunk"]) & np.array([not r["sub"] for r in VR]))
    for nm, line in merged(sel):
        mid = np.array(line.interpolate(.5, normalized=True).coords[0]); kx = int(MI[MT.nearest(shapely.Point(mid))]); c = CLS[kx]; hx = hsh(nm + str(int(mid[0] // 3000)))
        if hx < .36 and line.length > 60: p, dv = walk(line, 41, 7, 1.5); ch.append((p, dv, np.full(len(p), 1 if hx < .18 else -1)))
        else:
            for a, s in enumerate([1] if c in ("residential", "unclassified", "living_street") else [1, -1]): p, dv = walk(line, 42, 9 + a * 12, 1); lam.append((p, dv, np.full(len(p), s)))
    for lst, hy in ((ch, 1), (lam, 0)):
        p, dv, s = (np.concatenate([a[b] for a in lst if len(a[0])]) for b in range(3)); m = ~city(p); p, dv, s = p[m], dv[m], s[m]; kx = MI[MT.nearest(pts(p))]; n = np.stack([-dv[:, 1], dv[:, 0]], 1) * s[:, None]; q = p + n * (VW[kx] + .8)[:, None]
        ok = ~in_road(q, .2) & ~in_bld(q, .2) & free(q, R[use], 24) & ~city(q); q, n, dv, kx = q[ok], n[ok], dv[ok], kx[ok]
        if hy: h2 = H(q); rs = np.isin(CLS[kx], ["residential", "unclassified", "living_street"]); idx = add("hydro_pole", q, yaw_of(-n), v=1 * (h2 < .6) + 2 * (h2 < .15) + 8 * ~rs, sz=np.where(rs, 104, 122), dy=deck(kx, q)); HP.append(q); HD.append(dv); HI.append(idx)
        else:
            ty = np.array([TI[street_lamp(NAME[a], CLS[a], b, i)] for i, (a, b) in enumerate(zip(kx, q))], int)
            add(ty, q, yaw_of(-n), v=[int(is_led(NAME[a])) for a in kx], dy=deck(kx, q))
        log("905", "hydro" if hy else "lamps", len(q))
    RP, _ = osmpts("power_pole"); RP = RP[~city(RP)]; RP = RP[free(RP, HP[1], 15)]; y, kx, dd, _, dv = face(RP); idx = add("hydro_pole", RP, y, v=2 * (H(RP) < .15), sz=112); HP.append(RP); HD.append(dv); HI.append(idx)
    HP, HD, HI = np.concatenate(HP), np.concatenate(HD), np.concatenate(HI); lk = link(HP, HD); LINKS.append(HI[lk]); log("hydro spans", len(lk), "mean", np.hypot(*(HP[lk[:, 0]] - HP[lk[:, 1]]).T).mean().round(1))
    # service drops to houses
    j = np.flatnonzero(in_old(HP)); q = pts(HP[j]); a, b = BT.query(q, predicate="dwithin", distance=17); m = (BA[b] > 30) & (BA[b] < 900); a, b = a[m], b[m]; ds = shapely.distance(q[a], BG[b]); o = np.lexsort((ds, a)); a, b, ds = a[o], b[o], ds[o]
    st = np.r_[0, np.flatnonzero(np.diff(a)) + 1]; r = np.arange(len(a)) - np.repeat(st, np.diff(np.r_[st, len(a)])); m = (r < 3) & (ds > 2.5); e = shapely.get_coordinates(shapely.shortest_line(q[a[m]], BG[b[m]])).reshape(-1, 2, 2)[:, 1]; hb = np.where(BH[b[m]] > 2, BH[b[m]], 6.5)
    v = e - HP[j[a[m]]]; DROPS.append(np.column_stack([HI[j[a[m]]], v, np.clip(hb - .9, 2.8, 6.6)])); log("service drops", m.sum())


def onp(tree, p): return len(tree.query(shapely.Point(p), predicate="intersects")) > 0


def towers():
    G, T = osm("power_line"); TP, TT = osmpts("power_tower"); tt = cKDTree(TP); V = {}; n = 0
    def tid(p, dv, volt):
        nonlocal n
        key = (round(p[0]), round(p[1]))
        if key not in V:
            x0, z0 = int(p[0]) - 6, int(p[1]) - 6; h = raster("dsm", x0, z0, x0 + 13, z0 + 13) - raster("dtm", x0, z0, x0 + 13, z0 + 13); h = float(np.nanmax(h)) if np.isfinite(h).any() else 0; h = h if 20 < h < 75 else (48 if volt >= 5e5 else 42 if volt >= 2.3e5 else 34)
            V[key] = int(add("tower", p, yaw_of(np.array(dv)), v=(2 if volt >= 5e5 else 1 if volt >= 2.3e5 else 0), sz=h)[0]); n += 1
        return V[key]
    for g, t in zip(G, T):
        if g.geom_type != "LineString" or t.get("line") in ("busbar", "bay") or t.get("tunnel") or t.get("location") == "underground": continue
        c = shapely.get_coordinates(g); 
        try: volt = float(t.get("voltage", "115000").split(";")[0])
        except ValueError: volt = 115000
        prev = None
        for i in range(len(c)):
            a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]; dv = (b - a) / max(1e-6, np.hypot(*(b - a))); dd, j = tt.query(c[i])
            if dd > 6 or not (TX0 * TILE < c[i][0] < (TX1 + 1) * TILE and TZ0 * TILE < c[i][1] < (TZ1 + 1) * TILE): prev = None if dd <= 6 else prev; continue
            k = tid(TP[j], dv, volt)
            if prev is not None and prev != k: LINKS.append(np.array([[prev, k]]))
            prev = k
    log("transmission towers", n)


def places_and_street():
    """everything on the sidewalk"""
    def put(t, P, v=0, sz=0, out=.5, lim=4., flip=False, off=0., bld=True):
        P, ok = kerb_fix(P, out, lim); y, k, dist, n, d = face(P); keep = ok & (~in_bld(P) if bld else True); v, sz = np.broadcast_to(v, len(P)), np.broadcast_to(sz, len(P)); P = P + n * off
        add(t, P[keep], y[keep] + (np.pi if flip else 0), v=v[keep], sz=sz[keep], dy=(deck(k, P) * (dist < VW[k] + 5))[keep]); return P[keep]
    occ = []
    P, R = rd("street-furniture-transit-shelter"); st = np.array([r["STYLE"] for r in R]); ty = [r["ASSETTYPE"] for r in R]; SH = put("shelter", P, v=1 * (st == "Enseicom") + 2 * np.array(["N" in t for t in ty]), sz=[37 if "N" in t or t in ("B", "C") else 45 for t in ty], out=1.3, lim=6)
    B, T = osmpts("bus_stop", "platform"); keep = np.array([t.get("highway") == "bus_stop" or t.get("tram") == "yes" and t.get("railway") != "platform_edge" for t in T]); B, T = B[keep], [t for t, a in zip(T, keep) if a]; m = thin(B, 5); B, T = B[m], [t for t, a in zip(T, m) if a]
    net = np.array([0 if "TTC" in t.get("network", "") or "Toronto" in t.get("operator", "") else 1 if "York" in t.get("network", "") else 2 if "Mi" in t.get("network", "") else 3 if "GO" in t.get("network", "") else 4 for t in T]); net = np.where((net == 4) & city(B), 0, net); shl = np.array([t.get("shelter") == "yes" for t in T]); bn = np.array([t.get("bench") == "yes" for t in T])
    y, k, dist, n, d = face(B); ds, j = cKDTree(SH).query(B); near = ds < 5.5; BP = np.where(near[:, None], SH[j] + d * np.where(H(SH[j], 6) < .5, 3.6, -3.6)[:, None], B)      # the pole stands clear of its shelter
    put("stop_pole", BP, v=net, out=.6); q = B[shl & ~city(B)]; q = put("shelter", q, v=0, sz=42, out=1.6); q = B[bn & ~shl & ~city(B)]
    def beside(P, t, dl, **k):       # offset along the street
        y, kk, dist, n, d = face(P); return put(t, P + d * dl, **k)
    beside(B[bn & ~shl & free(B, SH, 12)], "bench", 3.0, v=0)
    log("stops", len(B), "shelters", len(SH)); occ += [SH, B]
    P, R = rd("street-furniture-litter-receptacle"); put("bin_astral", P, v=[int(r["ASSETTYPE"][-1]) - 1 for r in R]); LB = P
    W, T = osmpts("waste_basket", "recycling"); m = free(W, LB, 7) & np.array([t.get("indoor") != "yes" and t.get("recycling_type") != "centre" for t in T]); y, k, dist, _, _ = face(W); road = dist < VW[k] + 5
    put("bin_astral", W[m & road & city(W)], v=3); put("bin_park", W[m & ~(road & city(W))], v=[0 if t.get("amenity") == "waste_basket" else 1 for t, a in zip(T, m & ~(road & city(W))) if a]); log("bins", len(P) + m.sum())
    P, R = rd("street-furniture-bench"); put("bench", P, v=[1 if r["ASSETTYPE"] == "Mini" else 0 for r in R])
    W, T = osmpts("bench"); m = free(W, P, 5) & ~in_bld(W); yb, k, dist, _, _ = face(W); F = {"north": 0, "ne": 45, "northeast": 45, "east": 90, "southeast": 135, "se": 135, "south": 180, "southwest": 225, "sw": 225, "west": 270, "northwest": 315, "nw": 315}; fw = [r for r in ROADS if r["cls"] in ("path", "footway", "cycleway", "pedestrian", "steps") and r["sub"] != "crosswalk"]; FL = np.array([shapely.LineString(r["xz"]) for r in fw], object); FT = STRtree(FL)
    kf = FT.nearest(pts(W)); ff = shapely.get_coordinates(shapely.line_interpolate_point(FL[kf], shapely.line_locate_point(FL[kf], pts(W)))) - W; l = np.hypot(*ff.T); yb = np.where((l < 14) & (l > .4), yaw_of(ff), yb)
    for i, t in enumerate(T):
        s = t.get("direction") or t.get("facing") or ""; a = F.get(s.lower().strip()); 
        try: a = float(s) if a is None else a
        except ValueError: a = None
        if a is not None: g = math.radians(a - 1.0); yb[i] = math.atan2(math.sin(g), -math.cos(g))
    j = np.flatnonzero(m); mat = np.array([1 if T[i].get("backrest") == "no" else 2 if T[i].get("material") in ("concrete", "stone") else 3 if T[i].get("material") in ("metal", "steel", "aluminium") else 0 for i in j]); pb, ok = kerb_fix(W[j], .6, 4); add("bench_park", pb[ok], yb[j][ok], v=mat[ok]); log("benches", len(j))
    P, R = rd("street-furniture-bicycle-parking"); ty = np.array([r["ASSETTYPE"] for r in R]); core = in_inner(P); h = H(P, 7); nb = np.where(h < np.where(in_core(P), .24, np.where(core, .16, .03)), 2, np.where(h < np.where(in_core(P), .66, np.where(core, .46, .14)), 1, 0)); rg_ = ty != "Rack"; RP = put("ring_post", P[rg_], v=nb[rg_], out=.45)
    P2, R2 = rd("bicycle-parking-high-capacity-outdoor"); P3, _ = rd("bicycle-parking-racks"); put("rack", np.r_[P[~rg_], P2, P3], sz=30)
    W, T = osmpts("bicycle_parking"); m = free(W, np.r_[P, P2, P3], 5) & np.array([t.get("bicycle_parking") not in ("building", "shed", "lockers", "two-tier") and t.get("indoor") != "yes" for t in T]) & ~in_bld(W); i = np.flatnonzero(m); bl = np.array([T[a].get("bicycle_parking") == "bollard" for a in i]); cap = np.array([min(24, int(T[a].get("capacity", "6")) if T[a].get("capacity", "6").isdigit() else 6) for a in i]); put("ring_post", W[i[bl]], v=(H(W[i[bl]], 7) < .4) * 1); put("rack", W[i[~bl]], sz=np.maximum(12, cap[~bl] * 4.2)); log("bike parking", len(P) + len(i))
    W, T = osmpts("bicycle_rental"); cap = np.array([int(t.get("capacity", "15")) if t.get("capacity", "15").isdigit() else 15 for t in T]); BS = put("bikeshare", W, sz=np.clip(cap, 7, 31), out=1.3, lim=6); log("bike share", len(BS))
    P, R = rd("fire-hydrants"); FH = put("hydrant", P, v=0, out=.55); W, T = osmpts("fire_hydrant"); m = free(W, FH, 14); put("hydrant", W[m], v=[1 if "red" in t.get("colour", "") else 0 for t, a in zip(T, m) if a]); log("hydrants", len(P) + m.sum())
    W, T = osmpts("post_box"); op = [t.get("operator", "") for t in T]; ty = np.array([2 if any(a in o for a in ("Purolator", "FedEx", "UPS")) else 1 if t.get("post_box:type") in ("community", "cmb") or t.get("colour") in ("brown", "grey", "gray") else 0 for o, t in zip(op, T)])
    ty = np.where((ty == 0) & ~in_old(W) & np.array(["colour" not in t for t in T]) & (H(W, 2) < .5), 1, ty); put("mailbox", W[ty == 0], v=H(W[ty == 0], 3) < .5); put("community_mail", W[ty == 1], v=H(W[ty == 1], 3) * 3); put("dropbox", W[ty == 2], v=[0 if "Puro" in o else 1 if "Fed" in o else 2 for o, a in zip(op, ty) if a == 2])
    P, R = rd("street-furniture-publication-structure"); put("news_corral", P); P, R = rd("street-furniture-poster-structure"); put("poster_col", P); P, R = rd("street-furniture-information-pillar-wayfinding-structure"); put("info_totem", P, v=[0 if r["ASSETTYPE"] == "TO360" else 1 for r in R])
    W, T = osmpts("vending_machine"); v = np.array([t.get("vending", "") for t in T]); ind = np.array([t.get("indoor") == "yes" for t in T]) | in_bld(W); PM = W[(v == "parking_tickets") & ~ind]; put("paystation", PM); q = W[np.char.find(v.astype(str), "news") >= 0]; put("news_box", q, v=H(q, 1) * 5); q = W[(v == "drinks") & ~ind]; put("vending", q, v=H(q, 1) * 2)
    P, R = rd("parks-drinking-fountains"); put("fountain", P, v=["Bottle" in r["TYPE"] for r in R]); W, T = osmpts("drinking_water"); m = free(W, P, 12) & ~in_bld(W); put("fountain", W[m])
    W, _ = osmpts("charging_station"); put("charger", W[~in_bld(W)]); W, _ = osmpts("lift_gate"); y, k, d, n, dr = face(W); ks = VT.nearest(pts(W)); _, _, _, ds, _ = nearest(W, VT, np.arange(len(VR))); add("liftgate", W + np.stack([-ds[:, 1], ds[:, 0]], 1) * 2.4, yaw_of(ds))
    W, T = osmpts("bollard"); add("bollard", W[~in_bld(W)], v=[1 if t.get("colour") == "yellow" else 0 for t, a in zip(T, in_bld(W)) if not a]); W, _ = osmpts("planter"); add("planter", W, face(W)[0], v=0); W, _ = osmpts("street_cabinet", "transformer"); m = ~in_bld(W); put("cabinet", W[m], v=np.where(H(W[m]) < .3, 2, 0) + 4 * (H(W[m], 4) < .4))
    W, T = osmpts("communication_tower", "mobile_phone_tower"); m = ~in_bld(W); add("mast", W[m], H(W[m]) * 6, v=0, sz=np.array([float(re.sub(r"[^\d.]", "", t.get("height", "")) or 38) for t, a in zip(T, m) if a]).clip(18, 100))
    P, R = rd("traffic-signals-tabular_px"); k, dist, foot, d, _ = nearest(P); w = VW[k]
    if True:                                  # kerb to kerb width from the survey
        rays = [shapely.LineString([f - np.array([-b[1], b[0]]) * 14, f + np.array([-b[1], b[0]]) * 14]) for f, b in zip(foot, d)]; i, j = ET.query(rays, predicate="intersects"); I = shapely.intersection(np.array(rays, object)[i], EG[j]); ln = np.zeros(len(P)); np.maximum.at(ln, i, shapely.length(I)); w = np.where((ln > 5) & (ln < 26), ln / 2, w)
    add("pxo", foot, yaw_of(d), sz=w * 10 + 8, dy=deck(k, foot)); log("post boxes, papers, pillars, crossovers done")
    # generated along the main streets of the city: pay stations, utility boxes, planters, newspaper boxes
    p, d = [], []
    for nm, l in merged(np.flatnonzero(np.isin(CLS, ["primary", "secondary", "tertiary"]) & np.array([not r["sub"] for r in VR]))): a, b = walk(l, 9, 12); p.append(a); d.append(b)
    p, d = np.concatenate(p), np.concatenate(d); m = city(p) & in_old(p); p, d = p[m], d[m]; k = MI[MT.nearest(pts(p))]; s = np.where(H(p, 9) < .5, 1, -1); n = np.stack([-d[:, 1], d[:, 0]], 1) * s[:, None]; ray = p + n * 14; b = EBT.query(shapely.linestrings(np.stack([p + n * 2.5, ray], 1)), predicate="intersects")
    I = shapely.distance(pts(p[b[0]] + n[b[0]] * 2.5), shapely.intersection(shapely.linestrings(np.stack([p + n * 2.5, ray], 1))[b[0]], EB[b[1]])); w = np.full(len(p), 99.); np.minimum.at(w, b[0], I); g = w < 11; p, n, d, k, w = p[g], n[g], d[g], k[g], w[g] + 2.5
    allp = np.concatenate([np.concatenate(IT["x"])[:, None], np.concatenate(IT["z"])[:, None]], 1); used = allp
    def gen(t, prob, off, gap, v=None, zone=None, sz=0):
        nonlocal used
        q = p + n * (w + off)[:, None]; m = (H(p, TI[t] + 20) < prob) & (zone(q) if zone else True); m &= free(q, used, gap); i = np.flatnonzero(m); i = i[~in_road(q[i], .1) & ~in_bld(q[i], .8)]; add(t, q[i], yaw_of(-n[i]), v=0 if v is None else v(q[i]), sz=sz, dy=deck(k[i], q[i])); used = np.r_[used, q[i]]; log("generated", t, len(i))
    shop = ~free(p, _shops(), 16); gen("paystation", np.where(shop, .07, .01), .55, 1.6, zone=in_inner); gen("cabinet", .035, 1.0, 1.8, v=lambda q: 2 * (H(q, 1) < .45) + 4 * (H(q, 4) < .5)); gen("planter", np.where(shop, .10, .0), .85, 1.9, v=lambda q: H(q, 1) * 3, zone=in_inner); gen("news_box", np.where(shop, .035, 0), .6, 1.6, v=lambda q: H(q, 1) * 5, zone=in_core); gen("bollard", np.where(shop, .02, 0), .45, 1.0, zone=in_core)
    return SH


_sh = None
def _shops():
    global _sh
    if _sh is None:
        Q = overture("place", ["basic_category", "geometry"]); c = np.array([a or "" for a in Q["basic_category"].to_pylist()]); G = shapely.get_coordinates(wkb_to_local(Q["geometry"].to_pylist())); _sh = G[np.isin(c, ["restaurant", "casual_eatery", "coffee_shop", "bar", "cafe", "fashion_and_apparel_store", "food_and_beverage_store", "convenience_store", "specialty_store", "bank_or_credit_union", "fast_food_restaurant", "flowers_and_gifts_store"])]
    return _sh


def patios():
    P, R = rd("cafeto-curb-lane-parklet-cafe-locations"); m = thin(P, 7); P = P[m]; n0 = len(P)
    Q = overture("place", ["basic_category", "geometry"]); c = np.array([a or "" for a in Q["basic_category"].to_pylist()]); G = shapely.get_coordinates(wkb_to_local(Q["geometry"].to_pylist())); G = G[np.isin(c, ["restaurant", "casual_eatery", "coffee_shop", "bar", "cafe"])]; G = G[in_inner(G) & (H(G, 11) < .16)]; P = np.r_[P, G]; P = P[thin(P, 9)]
    y, k, dist, n, d = face(P); m = (dist < 32) & np.isin(CLS[k], ["primary", "secondary", "tertiary", "residential"]); P, y, k, dist, n, d = P[m], y[m], k[m], dist[m], n[m], d[m]; s = np.arange(0, 30, .25); X = P[:, None] + n[:, None] * s[None, :, None]; inb = in_bld(X.reshape(-1, 2), .05).reshape(len(P), -1); inr = in_road(X.reshape(-1, 2), 0, False).reshape(len(P), -1)
    out = []
    for i in range(len(P)):
        r = np.flatnonzero(inr[i]); 
        if not len(r): continue
        b = np.flatnonzero(inb[i][:r[0]]); a = b[-1] + 1 if len(b) else 0; free_ = (r[0] - a) * .25
        if free_ > 3.6: out.append((X[i, a] + n[i] * .95, y[i], min(free_ - 2.4, 3.0)))          # against the building, keeps 2 m of sidewalk clear
    q = np.array([o[0] for o in out]); m = ~in_bld(q, .3); y = np.array([o[1] for o in out]); add("patio", q[m], y[m], v=H(q[m], 1) * 4, sz=45); log("patios", m.sum(), "of", len(P))


def lines():
    kind = {"chain_link": 0, "wood": 1, "board": 1, "slatted": 1, "railing": 2, "metal": 2, "bars": 2, "metal_bars": 2, "wrought_iron": 2, "split_rail": 3, "picket": 3}
    def push(c, k, h):
        c = shapely.get_coordinates(shapely.LineString(c).simplify(.12)) if len(c) > 2 else np.asarray(c); LINES.append((k, h, c))
    G, T = osm("fence", "wall", "retaining_wall", "hedge", "guard_rail", "jersey_barrier")
    for g, t in zip(G, T):
        b = t.get("barrier"); 
        try: h = float(re.sub(r"[^\d.]", "", t.get("height", "")) or 0)
        except ValueError: h = 0
        if b == "fence": k = kind.get(t.get("fence_type") or t.get("material"), 0 if hsh(str(g.centroid.x)) < .6 or t.get("leisure") else 2); h = h or (1.5 if k == 0 else 1.9 if k == 1 else 1.3)
        elif b == "hedge": k, h = 4, h or 1.3
        elif b in ("wall", "retaining_wall"): m = (t.get("material", "") + t.get("wall", "")); k = 7 if "noise" in m else 6 if "brick" in m else 5; h = h or (4 if k == 7 else 1.1)
        elif b == "guard_rail": k, h = 9, .75
        else: k, h = 10, .85
        for q in shapely.get_parts(g if g.geom_type.endswith("LineString") else shapely.boundary(g)):
            if q.length > 1: push(shapely.get_coordinates(q), k, min(h, 12))
    n0 = len(LINES); log("mapped lines", n0)
    U = overture("land_use", ["class", "geometry", "source_tags"]); C = np.array(U["class"].to_pylist()); UG = wkb_to_local(U["geometry"].to_pylist()); UT = U["source_tags"].to_pylist(); FN = STRtree([shapely.LineString(l[2]) for l in LINES])
    def box(g):
        r = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
        if len(r) < 5: return None
        a, b = r[1] - r[0], r[2] - r[1]; la, lb = np.hypot(*a), np.hypot(*b); c = r[:4].mean(0)
        return (c, a / la, b / lb, la, lb) if la > lb else (c, b / lb, a / la, lb, la)          # centre, long axis, short axis, lengths
    def fence(g, h, k=0, near=5):
        if len(FN.query(g, predicate="dwithin", distance=near)): return
        c = shapely.get_coordinates(g.exterior if g.geom_type == "Polygon" else shapely.get_parts(g)[0].exterior); push(c, k, h)
    cnt = collections.Counter()
    for i in np.flatnonzero(np.isin(C, ["pitch"])):
        g = UG[i]; t = dict(UT[i] or []); sp = t.get("sport") or ""; 
        if g.geom_type not in ("Polygon", "MultiPolygon") or g.area < 40: continue
        b = box(g)
        if b is None: continue
        c, u, v, L, W = b; cnt[sp] += 1
        if sp in ("soccer", "rugby", "field_hockey", "multi") and L > 25: add("goal_soccer", [c + u * (L / 2 - .5), c - u * (L / 2 - .5)], [yaw_of(-u), yaw_of(u)], v=0, sz=min(73, W * 2.2))
        elif "football" in sp: add("goal_soccer", [c + u * (L / 2 - .5), c - u * (L / 2 - .5)], [yaw_of(-u), yaw_of(u)], v=1, sz=56)
        elif sp == "basketball": add("hoop", [c + u * (L / 2 - .3), c - u * (L / 2 - .3)], [yaw_of(-u), yaw_of(u)])
        elif sp in ("tennis", "pickleball"):
            nc = max(1, round(L / 18.5)) if L > 30 and W > 28 else 1; ax, ot = (u, v) if nc > 1 else (v, u)
            for a in range(nc): add("net_tennis", c + ax * ((a + .5) / nc - .5) * (L if nc > 1 else W), yaw_of(ot), sz=105)
            fence(shapely.buffer(g, 1.5, join_style="mitre"), 3.0)
        elif "volleyball" in sp: add("net_volley", c, yaw_of(u), sz=90)
        elif sp == "table_tennis": add("tt_table", c, yaw_of(v))
        elif sp == "baseball":         # home plate = sharpest corner of the fan
            r = shapely.get_coordinates(shapely.simplify(g if g.geom_type == "Polygon" else shapely.get_parts(g)[0], 2).exterior)[:-1]; m = len(r)
            if m < 3: continue
            f = lambda j: (lambda a, b: a @ b / (np.hypot(*a) * np.hypot(*b) + 1e-9) if min(np.hypot(*a), np.hypot(*b)) > 12 else -9)(r[j - 1] - r[j], r[(j + 1) % m] - r[j]); j = max(range(m), key=lambda j: f(j)); a, bb = r[j - 1] - r[j], r[(j + 1) % m] - r[j]; a, bb = a / np.hypot(*a), bb / np.hypot(*bb); w = -(a + bb); w /= np.hypot(*w) or 1; o = r[j] + w * 3
            push(np.array([o + a * 9, o + a * 2.6, o + bb * 2.6, o + bb * 9]), 12, 5.5); add("bench_park", [r[j] + a * 12 + w * 3, r[j] + bb * 12 + w * 3], [yaw_of(bb), yaw_of(a)], v=1)
    log("pitches", cnt.most_common(6))
    for i in np.flatnonzero(C == "dog_park"): fence(UG[i], 1.4)
    np_ = 0
    for i in np.flatnonzero(C == "playground"):
        g = UG[i]
        if g.geom_type != "Polygon" or g.area < 60: 
            if g.geom_type != "Point": continue
            c, u, v, L, W = shapely.get_coordinates(g)[0], np.array([1., 0]), np.array([0, 1.]), 16, 12
        else:
            b = box(g)
            if b is None: continue
            c, u, v, L, W = b
        if in_bld(c[None], 1)[0]: continue
        hv = hsh(f"{c[0]:.0f}"); add("playground", c - u * min(L * .2, 7), yaw_of(v), v=int(hv * 4)); np_ += 1
        if L > 15: add("swings", c + u * min(L * .27, 11), yaw_of(u if W > 9 else v), v=int(hv * 7) % 3)
        if L > 10: add("bench_park", c + v * (W / 2 + 1.2), yaw_of(-v), v=0)
    for i in np.flatnonzero(C == "construction"):
        g = UG[i]
        if g.geom_type != "Polygon" or not 200 < g.area < 60000: continue
        c = shapely.get_coordinates(g.exterior); k = 8 if g.area < 14000 else 0; push(c, k, 2.4 if k else 1.9); ct = np.array(shapely.point_on_surface(g).coords[0]); y, kk, dist, n, d = face(c[:-1]); j = int(np.argmin(dist))
        if dist[j] < 25: q = c[j] + n[j] * 1.2; add("road_sign", kerb_fix(np.array([q - d[j] * 9, q + d[j] * 9]), .5)[0], [yaw_of(-d[j]), yaw_of(d[j])], v=[0, 1]); cp = np.array([q + d[j] * a for a in (-6, -3, 0, 3, 6)]); cp, _ = kerb_fix(cp, .35); add("cone", cp, v=0); add("barrel", kerb_fix(np.array([q - d[j] * 12, q + d[j] * 12]), .35)[0])
        if g.area > 900 and in_inner(ct[None])[0]: add("crane", ct, hsh(str(ct[0])) * 6.28, v=0, sz=70 + 90 * hsh(str(ct[1])))
    log("playgrounds", np_, "lines", len(LINES))
    # laneway edges: board or chain-link fences wherever no garage closes the lot
    m0 = len(LINES)
    for l in getattr(shapely.line_merge(shapely.MultiLineString(list(VL[ALY]))), "geoms", []):
        if l.length < 20: continue
        p, d = walk(l, 3.0, 2)
        if not len(p) or not in_old(p[:1])[0]: continue
        for s in (1, -1):
            n = np.stack([-d[:, 1], d[:, 0]], 1) * s; q = p + n * 2.75; op = ~in_bld(q, 1.3) & ~in_bld(p + n * 4.4, .2) & ~in_road(q, .4); run = []
            for a, o in enumerate(list(op) + [False]):
                if o: run.append(a); continue
                if len(run) > 1:
                    h = hsh(f"{q[run[0]][0]:.0f}{s}")
                    for u in range(0, len(run) - 1, 3):
                        w = run[u:u + 4]; h = (h * 7.13 + .31) % 1
                        if len(w) > 1 and h < .8: push(q[w], 1 if h < .52 else 0 if h < .74 else 6, 1.8 if h > .1 else 2.2)
                run = []
    log("laneway fences", len(LINES) - m0)
    # front yards in the old city: hedges and iron or picket fences on the lot line behind the sidewalk
    m0 = len(LINES); hs = np.flatnonzero((BA > 38) & (BA < 260)); ct = shapely.get_coordinates(shapely.centroid(BG[hs])); m = in_inner(ct); hs, ct = hs[m], ct[m]; y, k, dist, n, d = face(ct); m = np.isin(CLS[k], ["residential", "unclassified", "living_street"]) & (dist < 26); hs, ct, n, d, k = hs[m], ct[m], n[m], d[m], k[m]
    st = np.array([hsh(NAME[a]) for a in k]); h = H(ct, 13); m = h < .22 + .5 * (st < .3); hs, ct, n, d, h = hs[m], ct[m], n[m], d[m], h[m]
    for g, c, nn, dd, hh in zip(BG[hs], ct, n, d, h):
        x = shapely.get_coordinates(g) - c; fr = (x @ nn).max(); lo, hi = (x @ dd).min(), (x @ dd).max(); hh = hh * 977 % 1
        for dep in (3.4,): f = c + nn * (fr + dep); break
        gate = lo + (hi - lo) * (.25 if hh * 31 % 1 < .5 else .75); kd, ht = (4, .95) if hh < .4 else (2, 1.0) if hh < .72 else (3, .95) if hh < .88 else (6, .55); FY.append((kd, ht, f + dd * (lo - .2), f + dd * (gate - .6), f + dd * (gate + .6), f + dd * (hi + .2), c + nn * (fr + .1) + dd * lo))
    pc = np.array([[f[2], f[3], f[4], f[5]] for f in FY]).reshape(-1, 2); bad = (in_road(pc, .9) | in_bld(pc, .15)).reshape(-1, 4).any(1)
    for f, b in zip(FY, bad):
        if b: continue
        kd, ht, a, g1, g2, e, w = f
        if np.hypot(*(g1 - a)) > .7: push(np.array([w, a, g1]) if hsh(str(a[0])) < .5 else np.array([a, g1]), kd, ht)
        if np.hypot(*(e - g2)) > .7: push(np.array([g2, e]), kd, ht)
    log("front yards", len(LINES) - m0)


FY = []


def extras():
    ll = lambda a: np.array([ll_to_local(lo, la) for lo, la in a])
    def curb(P, off):      # snap to the kerb of the nearest street
        y, k, dist, n, d = face(P); q = pts(P); b = EBT.nearest(q); s = shapely.get_coordinates(shapely.shortest_line(q, EB[b])).reshape(-1, 2, 2)[:, 1]; return s - n * off, y
    cart = ll([(-79.38370, 43.65195), (-79.38440, 43.65180), (-79.38560, 43.65150), (-79.38070, 43.64560), (-79.38150, 43.64535), (-79.38395, 43.64470), (-79.38060, 43.65600), (-79.38110, 43.65655), (-79.39230, 43.65390), (-79.39455, 43.66755), (-79.39300, 43.66800), (-79.38650, 43.64240), (-79.38940, 43.64120), (-79.37960, 43.64930), (-79.38130, 43.64860), (-79.38680, 43.65060), (-79.38890, 43.65970), (-79.38015, 43.63890)])
    q, y = curb(cart, 1.3); m = ~in_bld(q, .5); add("hotdog", q[m], y[m], v=H(q[m]) * 3)
    trk = ll([(-79.38330, 43.65205), (-79.38405, 43.65188), (-79.38480, 43.65170), (-79.38215, 43.64520), (-79.38270, 43.64503), (-79.38760, 43.64200), (-79.38820, 43.64185), (-79.39010, 43.64290)])
    q, y = curb(trk, -1.35); add("foodtruck", q, y, v=np.arange(len(q)) % 4)
    LU = overture("land_use", ["class", "geometry"]); C = np.array(LU["class"].to_pylist()); G = wkb_to_local(LU["geometry"].take(np.flatnonzero(np.isin(C, ["park", "school"]))).to_pylist()); C = C[np.isin(C, ["park", "school"])]; n = 0
    fw = [r for r in ROADS if r["cls"] in ("path", "footway", "cycleway") and r["sub"] is None]; FL = np.array([shapely.LineString(r["xz"]) for r in fw], object); FT = STRtree(FL); pg = STRtree(BG)
    PQ = []; FG = []
    for g, c in zip(G, C):
        if c == "school":
            e = shapely.boundary(g); p = np.array(e.interpolate(hsh(str(g.area)), normalized=True).coords[0]); FG.append(p); continue
        if g.area < 4000: continue
        L = [FL[k] for k in FT.query(g, predicate="intersects")][:40]
        for a in range(min(5, 1 + int(g.area // 25000))):
            if not L: break
            h = hsh(f"{g.area:.0f}{a}"); l = L[int(h * len(L)) % len(L)]
            if l.length < 25: continue
            s = l.length * (h * 17 % 1); p, b = np.array(l.interpolate(s).coords[0]), np.array(l.interpolate(min(l.length, s + 1)).coords[0]); dv = b - p; dv = dv / (np.hypot(*dv) or 1); nn = np.array([-dv[1], dv[0]]) * (1 if h * 7 % 1 < .5 else -1)
            for b in range(2 + int(h * 13 % 3)): PQ.append(p + nn * (4.5 + (b % 2) * 4) + dv * b * 4.2)
    q = np.array(PQ); m = ~in_bld(q, 1) & ~in_road(q, 1) & (free(q, FT_pts(FL), 1.2)); add("picnic", q[m], H(q[m]) * 6.28, v=H(q[m], 2) * 3); k = m & (H(q, 5) < .12); add("bbq", q[k] + [2.4, 1.2], H(q[k]) * 6)
    q = np.array(FG); q, ok = kerb_fix(q, 3, 8); y, k, dist, nn, d = face(q); q = q - nn * 4; m = ~in_bld(q, 1) & ~in_road(q, .5) & (dist < 40); add("flagpole", q[m], y[m], v=0, sz=90)
    fl = ll([(-79.38385, 43.65230), (-79.38370, 43.65234), (-79.38355, 43.65238), (-79.38340, 43.65242)]); add("flagpole", fl, 0, v=[0, 1, 2, 0], sz=130); log("picnic, flags, carts done")


def FT_pts(FL): return shapely.get_coordinates(shapely.segmentize(FL, 2.0))


def write():
    A = {k: np.concatenate(v) for k, v in IT.items()}; n = len(A["t"]); X = np.column_stack([A["x"], A["z"]]); T = np.floor(X / TILE).astype(int); inr = (T[:, 0] >= TX0) & (T[:, 0] <= TX1) & (T[:, 1] >= TZ0) & (T[:, 1] <= TZ1)
    # small things never sit inside each other
    small = ~np.isin(A["t"], [TI[t] for t in ("tower", "crane", "mast", "pxo", "liftgate", "net_tennis", "goal_soccer")]); pr = np.full(len(TYPES), 1.0); pr[[TI[t] for t in ("sig_pole", "hydro_pole", "tram_pole", "shelter")]] = 5; pr[TI["stop_pole"]] = 4; big = np.ones(len(TYPES)) * .55
    for t, r in dict(shelter=1.9, bikeshare=1.6, foodtruck=2.5, patio=1.5, bench=1.0, bench_park=1.0, rack=1.0, news_corral=1.0, cabinet=.8, playground=4, picnic=1.6, community_mail=1.1, hotdog=1.4, planter=.8).items(): big[TI[t]] = r
    drop = ~inr; i = np.flatnonzero(small); tr = cKDTree(X[i]); pp = tr.query_pairs(4.4, output_type="ndarray"); a, b = i[pp[:, 0]], i[pp[:, 1]]; c = np.hypot(*(X[a] - X[b]).T) < (big[A["t"][a]] + big[A["t"][b]]) * .8; a, b = a[c], b[c]; pa, pb = pr[A["t"][a]], pr[A["t"][b]]; lo = np.where(pa < pb, a, b); lo = np.where((pa == pb), np.maximum(a, b), lo)
    lk = np.concatenate(LINKS); drop[lo] = True; log("overlaps dropped", drop.sum(), collections.Counter(TYPES[t] for t in A["t"][lo]).most_common(8)); 
    y256 = np.round(A["r"] / (2 * np.pi) * 256).astype(int) % 256; o = OUT = DATA / "furniture"; o.mkdir(parents=True, exist_ok=True); [f.unlink() for f in o.glob("*_*.bin")]
    json.dump(dict(types=TYPES, lines=list(LK)), open(o / "types.json", "w")); by = collections.defaultdict(list); keep = np.flatnonzero(~drop); od = np.lexsort((X[keep, 0], np.floor(X[keep, 1] / 64), A["t"][keep], T[keep, 1], T[keep, 0])); keep = keep[od]; loc = np.full(n, -1)
    tk = T[keep]; ch = np.r_[0, np.flatnonzero(np.any(np.diff(tk, axis=0), 1)) + 1, len(keep)]; tiles = {}
    for a, b in zip(ch[:-1], ch[1:]): tiles[tuple(int(v) for v in tk[a])] = keep[a:b]; loc[keep[a:b]] = np.arange(b - a)
    L = collections.defaultdict(list); D = collections.defaultdict(list); S = collections.defaultdict(list); W = collections.defaultdict(list); F = collections.defaultdict(list)
    for a, b in lk:
        if drop[a] and drop[b] or loc[a] < 0 and loc[b] < 0: continue
        if loc[a] < 0: a, b = b, a
        if T[a][0] * 100 + T[a][1] > T[b][0] * 100 + T[b][1] and loc[b] >= 0: a, b = b, a
        if loc[b] < 0 and inr[b]: continue
        L[tuple(T[a])].append((a, b))
    for d in np.concatenate(DROPS): 
        if loc[int(d[0])] >= 0: D[tuple(T[int(d[0])])].append(d)
    for h in SIGH:
        if loc[h[0]] >= 0: S[tuple(T[h[0]])].append(h)
    for w in WIRES: W[(int(w[0] // TILE), int(w[2] // TILE))].append(w)
    for l in LINES:
        c = l[2]
        for a in range(0, len(c) - 1, 200):
            q = c[a:a + 201]; key = (int(q[0][0] // TILE), int(q[0][1] // TILE)); 
            if np.abs(q - [key[0] * TILE, key[1] * TILE]).max() < 2040: F[key].append((l[0], l[1], q))
    tot = 0; U8 = lambda v: np.clip(np.round(v), 0, 255).astype(np.uint8); I16 = lambda v: np.clip(np.round(v), -32767, 32767).astype(np.int16)
    for key in sorted(set(tiles) | set(F) | set(W)):
        if not (TX0 <= key[0] <= TX1 and TZ0 <= key[1] <= TZ1): continue
        k = tiles.get(key, np.zeros(0, int)); org = np.array([key[0] * TILE, key[1] * TILE]); q = np.clip(np.round((X[k] - org) * 64), 0, 65535).astype(np.uint16); gh = {}; wa, wb = [], []
        for a, b in L[key]:
            if tuple(T[b]) == key: j = loc[b]
            else: j = len(k) + gh.setdefault(int(b), len(gh))
            wa.append(loc[a]); wb.append(j)
        g = list(gh); G = np.column_stack([(X[g] - org) * 16, y256[g], A["s"][g], A["d"][g] * 10]) if g else np.zeros((0, 5)); sg = collections.OrderedDict()
        for h in S[key]: sg.setdefault(h[1], []).append(h)
        hs = [h for v in sg.values() for h in v]; f8 = lambda y: int(round(y / (2 * math.pi) * 256)) % 256; w = np.array(W[key]).reshape(-1, 8); wo = w[:, :6] - [org[0], 0, org[1]] * 2; d = np.array(D[key]).reshape(-1, 4); f = F[key]
        arr = dict(t=A["t"][k].astype(np.uint8), v=A["v"][k].astype(np.uint8), x=q[:, 0], z=q[:, 1], r=y256[k].astype(np.uint8), s=U8(A["s"][k]), d=U8(A["d"][k] * 10), g=I16(G).ravel(), wa=np.array(wa, np.uint16), wb=np.array(wb, np.uint16),
            pi=loc[d[:, 0].astype(int)].astype(np.uint16), pd=np.clip(np.round(np.column_stack([d[:, 1:3] * 4, d[:, 3] * 10])), -127, 127).astype(np.int8).ravel(),
            lk=np.array([a[0] for a in f], np.uint8), lh=U8(np.array([a[1] for a in f]) * 10), ln=np.array([len(a[2]) for a in f], np.uint8), lp=I16((np.concatenate([a[2] for a in f]) - org) * 16 if f else np.zeros(0)).ravel(),
            w=I16(wo * 16).ravel(), wk=w[:, 6].astype(np.uint8), ws=U8(w[:, 7] * 50), si=np.array(list(sg), np.uint32), sn=np.array([len(v) for v in sg.values()], np.uint8), hp=np.array([loc[h[0]] for h in hs], np.uint16), hk=np.array([h[2] for h in hs], np.uint8), ha=np.array([h[3] for h in hs], np.uint8), hy=np.array([f8(h[4]) for h in hs], np.uint8), hr=np.array([f8(h[5]) for h in hs], np.uint8), hl=U8(np.array([h[6] for h in hs]) * 10))
        fn = o / f"{key[0]}_{key[1]}.bin"; write_gz(fn, pack_arrays({"n": len(k)}, {a: b for a, b in arr.items()})); tot += fn.stat().st_size
    # all street lamps of the region for the night view: x,z i16 (metres / 1), y u8 (metres), kind u8 (0 sodium 1 LED 2 high mast 3 path)
    hgt = dict(lamp_cobra=8.6, lamp_cobra2=10, lamp_acorn=4.2, lamp_twin=4.5, lamp_led=10, lamp_quay=9, lamp_highmast=30, lamp_lot=8, lamp_path=4, lamp_field=18, hydro_pole=8, sig_pole=8.6, tram_pole=8.4); t = A["t"][keep]; m = np.zeros(len(keep), bool); hh = np.zeros(len(keep)); led = A["v"][keep] & 1
    for nm, h in hgt.items(): a = t == TI[nm]; a &= (A["v"][keep] & 1 == 1) if nm in ("hydro_pole", "sig_pole", "tram_pole") else True; m |= a; hh[a] = h; led = np.where(a & (t == TI["hydro_pole"]), A["v"][keep] >> 2 & 1, np.where(a & np.isin(t, [TI["sig_pole"], TI["tram_pole"]]), A["v"][keep] >> 1 & 1, led))
    k = keep[m]; q = X[k]; y = ground(q) + A["d"][k] + hh[m]; tt = t[m]; hmm = tt == TI["lamp_highmast"]; lo = np.isin(tt, [TI["lamp_path"], TI["lamp_acorn"], TI["lamp_twin"]])
    # same columns as build_lighting.py lamps(): x, z, y(head), intensity, kind (0 warm sodium, 1 warm-white LED, 2 neutral LED)
    yaw = A["r"][k]; arm = np.where(lo | hmm | np.isin(tt, [TI["lamp_field"], TI["lamp_lot"], TI["lamp_led"]]), 0, 2.3); hd = q + np.stack([np.sin(yaw), np.cos(yaw)], 1) * arm[:, None]
    np.save(RAW / "furn_lamps.npy", np.column_stack([hd, y, np.where(hmm, 3.0, np.where(lo, .7, 1.0)), np.where(hmm | (tt == TI["lamp_led"]) | (tt == TI["lamp_field"]), 2, np.where(led[m] == 1, 1, 0))]))
    log("written", len(keep), "items", len(sorted(set(tiles))), "tiles", round(tot / 1e6, 2), "MB; lamps", int(m.sum()))
    print(collections.Counter(TYPES[t] for t in A["t"][keep]).most_common(80))


def run():
    used = signals(); tp = tram(used); poles(used, tp); towers(); places_and_street(); patios(); lines(); extras(); write()


if __name__ == "__main__":
    run(); import subprocess; from pathlib import Path; subprocess.run(["node", str(Path(__file__).with_name("clear_track_objects.mjs"))], check=True)      # nothing in the way of streetcars, trains and cars
