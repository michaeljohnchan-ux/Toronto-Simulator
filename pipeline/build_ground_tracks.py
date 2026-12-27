"""Streetcar tracks in the ground partition (called from build_ground_tiles.tile): smooth alignment, raised rights-of-way with ramps down to every crossing, and Spadina Crescent.
At One Spadina the 510 has its own way right around the central island: northbound track on the east side, southbound on the west side, both inside the one-way counterclockwise roadway.
Cars cross the tracks at two places only, the short links north and south of the island; people at the three mapped crosswalks."""
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import LineString, Polygon, box, Point
from common import *
from build_ground import ribbon, cumlen, sub
from tram_lines import warp, head
DEAD = [((864.3, -1190), (879.3, -1219.2)), ((874.1, -1190), (884.8, -1212.1))]        # Queen west of Church: the rails are out for the Ontario Line works, the two curves (end, switch) lead to nothing
CRES, CEN = (-1216, -1983, -1058, -1786), (-1141, -1880)
RAMP, HALF, IN = 12.0, 1.95, 1.25       # length of a ramp between raised and level track (smooth at both ends), half width of the bed, half width that both rails share

def smooth_lines(O, L, oi):
    """swap the mapped tracks for the smoothed ones; returns the lines still in use"""
    out = []
    for i in oi:
        if O[i][1] == "rail" and O[i][2] == "tram":
            c = O[i][0]
            for d, w in DEAD:
                if min(np.hypot(*(c[0] - d)), np.hypot(*(c[-1] - d))) < 1: t = LineString(c).project(Point(w)); c = sub(c, 0, t) if np.hypot(*(c[-1] - d)) < 1 else sub(c, t, cumlen(c)[-1])
            w = warp(c)[0]
            for e in (0, -1):                             # the switch lies further back than on the map
                h = head(c[e])
                if h is not None and len(w) > 1 and (w[1] - w[0] if e == 0 else w[-2] - w[-1]) @ (h[-1] - h[0]) > 0: w = np.vstack([h, w]) if e == 0 else np.vstack([w, h[::-1]])
            if len(w) > 1: O[i] = (w, *O[i][1:]); L[i] = LineString(w)
        out.append(i)
    return out

def opened(g, d): return shapely.buffer(shapely.buffer(g, -d, join_style="mitre"), d * 1.02, join_style="mitre", mitre_limit=2)

def crescent_sections(S):
    """the painted roadway of the ring: the asphalt outside the right-of-way, three lanes. S: road sections (dicts); the ring's are replaced by shifted copies"""
    T = LineString(np.vstack([warp(c)[0] for c in _ring()])); out = []
    for s in S:
        c = np.asarray(s["line"], float); m = c[len(c) // 2]; r = np.hypot(*(m - CEN)); 
        if s["ty"] != 3 or not 55 < r < 82 or s["p"][0] < 6.5: out.append(s); continue
        q = np.array([np.asarray(p.coords[0]) for p in [LineString(c).interpolate(f, normalized=True) for f in (.2, .35, .5, .65, .8)]]); left = -float(np.median([Point(p).distance(T) for p in q])) + HALF; hw0 = s["p"][0]; d = (hw0 + left) / 2; p = list(s["p"]); p[0] = (hw0 - left) / 2 - .02; p[4] = 3; p[7] = p[9] = 0
        l = shapely.get_coordinates(LineString(c).offset_curve(d, quad_segs=8, join_style="round")); l = l if (l[-1] - l[0]) @ (c[-1] - c[0]) > 0 else l[::-1]; L = cumlen(l)[-1]; k = L / cumlen(c)[-1]; p[1] = L; p[2] *= k; p[3] = min(L - .25, p[3] * k); out.append({**s, "line": l, "p": p})
    return out

_R = None
def _ring():
    global _R
    if _R is None: _R = [r["xz"] for r in roads(CRES, "rail") if r["cls"] == "tram" and any(CRES[1] + 40 < z < CRES[3] - 40 and CRES[0] < x < CRES[2] for x, z in r["xz"])]; assert len(_R) == 1; c = _R[0]; m = (c[:, 0] > CRES[0] - 30) & (c[:, 0] < CRES[2] + 30) & (c[:, 1] > CRES[1] - 60) & (c[:, 1] < CRES[3] + 60); j = np.flatnonzero(np.diff(np.r_[0, m.astype(int), 0])); _R = [c[a:b] for a, b in zip(j[::2], j[1::2])]
    return _R

def crescent(st, Ug, X):
    """returns the raised way (polygon) and draws bed, fillers, islands and the level crossings"""
    bx = box(*CRES); W = [LineString(warp(c)[0]) for c in _ring()]; bed = shapely.union_all([w.buffer(HALF, cap_style="flat") for w in W])
    links = [r["xz"] for r in roads(CRES, "road") if r["sub"] == "link"]; lk = shapely.union_all([ribbon(c, 3.1, 1.5) for c in links]); xw = [ribbon(c, 1.75, 1.5) for c, _ in X if shapely.intersects(LineString(c).buffer(1.6), bed) and not shapely.intersects(LineString(c), box(-1300, -2300, -900, CRES[1]))]
    road = shapely.intersection(Ug, bx); rest = shapely.difference(road, bed); wide = opened(rest, 1.25); thin = shapely.difference(rest, wide)       # leftovers between the track and the island: too narrow for anything, they belong to the way
    fill = shapely.intersection(shapely.buffer(shapely.buffer(bed, 1.5), -1.5), bx); way = shapely.union_all([shapely.intersection(bed, bx), shapely.intersection(thin, bed.buffer(3)), fill]); cross = shapely.union_all([lk, *xw])
    road = shapely.intersection(Ug, bx); rest = shapely.difference(road, bed); wide = opened(rest, 1.25); thin = shapely.difference(rest, wide)       # leftovers between the track and the island: too narrow for anything, they belong to the way
    fill = shapely.intersection(shapely.buffer(shapely.buffer(bed, 1.5), -1.5), bx); way = shapely.union_all([shapely.intersection(bed, bx), shapely.intersection(thin, bed.buffer(3)), fill]); cross = shapely.union_all([lk, *xw])
    # a crossing meets the track at an angle; the way still ends square to the rails, so that both rails come down together
    band = shapely.union_all([shapely.intersection(w, cross.buffer(.7)).buffer(1.75, cap_style="flat") for w in W if shapely.intersects(w, cross)]); cross = shapely.union(cross, band)
    # the wedges between the two tracks at both ends are islands, not road
    both = shapely.convex_hull(shapely.union_all([shapely.intersection(w, box(-1200, CRES[1], -1100, -1952)) for w in W])), shapely.convex_hull(shapely.union_all([shapely.intersection(w, box(-1140, -1808.5, -1100, CRES[3])) for w in W]))
    isl = shapely.union_all([shapely.difference(shapely.difference(b, bed.buffer(.05)), lk) for b in both]); isl = opened(isl, .35); way = shapely.difference(way, isl)
    up, low = shapely.difference(way, cross), shapely.intersection(shapely.intersection(way, cross), Ug.buffer(.6)); up = opened(up, .3)
    rest = shapely.difference(road, shapely.union_all([way, isl, low])); st.add(shapely.intersection(shapely.difference(rest, opened(rest, 1.1)), bed.buffer(4)), "MEDIAN")
    st.add(up, "TRACKROW", var=1); refs = []
    for w in W: r = st.ref(np.asarray(w.coords), [1.3, w.length]); refs.append(r); st.add(shapely.intersection(w.buffer(1.72, cap_style="flat"), up), "TRACKROW", r)
    st.add(isl, "MEDIAN"); st.add(shapely.buffer(isl, -1.1), "GARDEN"); st.add(low, "TRACK", var=1)
    for w, r in zip(W, refs): st.add(shapely.intersection(w.buffer(1.68, cap_style="flat"), low), "TRACK", r)
    return up

_LV = None
def finish(st, up, Ug, bb, L):
    """last word on the height of every track: the bed under both rails is either raised or level (RAW/track_levels.json from track_levels.mjs), with a 12 m ramp between. Goes on top of the asphalt, below the crosswalks"""
    global _LV
    if _LV is None:
        f, g = RAW / "tram_lines.json", RAW / "track_levels.json"
        if not g.exists(): print("  no track_levels.json yet: beds as mapped"); _LV = []
        else: _LV = [(np.array(l), r) for l, r in zip(json.loads(f.read_text()), json.loads(g.read_text()))]
    b = box(*bb).buffer(20); here = shapely.intersection(shapely.union_all(L), b.buffer(20)).buffer(.4); low, hi, rp = [], [], []; cut = lambda c, a, e: sub(c, a, e)
    for c, runs in _LV:
        if not shapely.intersects(LineString(c), b): continue
        L = float(cumlen(c)[-1]); s = 0.0
        for a, e in runs:
            if a > s + .1: low.append(LineString(cut(c, s, a)))
            s = e; a1, e1 = a + (RAMP if a > .3 else 0), e - (RAMP if e < L - .3 else 0)
            if a > .3: rp.append(cut(c, a, a1))
            if e < L - .3: rp.append(cut(c, e1, e)[::-1])
            if e1 > a1 + .1: hi.append(LineString(cut(c, a1, e1)))
        if s < L - .1: low.append(LineString(cut(c, s, L)))
    F = lambda l, w: shapely.union_all([p.buffer(w, cap_style="flat") for g in l if shapely.intersects(g, here) for p in shapely.get_parts(shapely.intersection(g, here)) if p.geom_type == "LineString" and p.length > .05]) if l else Polygon()
    lo = F(low, IN); lo = shapely.union(shapely.difference(lo, Ug), shapely.intersection(lo, up)); st.add(lo, "TRACK", var=1); st.add(F(hi, IN), "TRACKROW", var=1)
    for c in rp:
        l = LineString(c)
        if not shapely.intersects(l.interpolate(.5, normalized=True), here): continue
        st.add(shapely.union(shapely.intersection(l.buffer(HALF, cap_style="flat"), up), l.buffer(IN, cap_style="flat")), "TRACKROW", st.ref(c, [1.3, l.length]), var=3)

def split_beds(L, tram, Ug, bp):
    """track beds off the asphalt -> (raised way, strips to lower): where a bed only brushes the sidewalk the curb gives way, a raised splinter under one rail is no right-of-way"""
    if not tram: return Polygon(), Polygon()
    G = .002; pol = lambda g: shapely.union_all([p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == "Polygon"], grid_size=G)
    un = lambda w: shapely.union_all([L[i].buffer(w, cap_style="flat") for i in tram], grid_size=G); raised = pol(shapely.intersection(shapely.difference(un(1.9), Ug, grid_size=G), bp, grid_size=G))
    if raised.is_empty: return Polygon(), Polygon()
    up = pol(shapely.intersection(opened(raised, 1.0), raised, grid_size=G)); rest = pol(shapely.difference(raised, up, grid_size=G))
    # both rails of a track are either on the raised way or off it: where its middle runs well inside, the way is made wide enough; else the bed is level
    T = shapely.union_all([L[i] for i in tram]); ins = shapely.intersection(T, up.buffer(-.85)); ins = shapely.union_all([g for g in shapely.get_parts(shapely.line_merge(ins) if ins.geom_type == "MultiLineString" else ins) if g.geom_type == "LineString" and g.length > 6])
    if ins.is_empty: low = un(1.15); up1 = pol(shapely.difference(up, low, grid_size=G))
    else:
        low = shapely.difference(T, ins.buffer(.05)).buffer(1.15, cap_style="flat"); low = pol(shapely.difference(pol(low), ins.buffer(1.15, cap_style="flat"), grid_size=G)) if not low.is_empty else Polygon()
        up1 = pol(shapely.difference(shapely.union(up, ins.buffer(1.15, cap_style="flat"), grid_size=G), low, grid_size=G))
    up1 = pol(shapely.intersection(opened(up1, .6), up1, grid_size=G)) if not up1.is_empty else up1; rest = pol(shapely.union(rest, shapely.difference(up, up1, grid_size=G), grid_size=G)); up = up1
    return up, Polygon() if rest.is_empty else pol(opened(pol(shapely.intersection(rest, un(1.15), grid_size=G)), .03))
