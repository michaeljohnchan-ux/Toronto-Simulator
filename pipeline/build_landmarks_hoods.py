"""Real street rows for the bespoke neighbourhood landmarks: footprint (Overture), ground, eaves, ridge and front-extension heights (1 m lidar)
and the business behind each front (Overture places) -> src/landmarks/_hoods_rows.js.   python3 build_landmarks_hoods.py"""
import json, re, shapely
from common import *
from shapely.geometry import LineString, Point

ROWS = {   # key: (bounds, {street: max distance front <-> centre line}, clip box)
    "kens": ((-1330, -1480, -960, -1040), {"Kensington Avenue": 17, "Augusta Avenue": 13, "Baldwin Street": 13}),
    "china": ((-1060, -1420, -800, -760), {"Spadina Avenue": 26}),
}


def fronts(key):
    B, streets = ROWS[key]
    dsm, dtm = raster("dsm", *B), raster("dtm", *B)
    at = lambda a, x, z: a[min(max(int(z - B[1]), 0), a.shape[0] - 1), min(max(int(x - B[0]), 0), a.shape[1] - 1)]
    lines = {n: shapely.unary_union([LineString(r["xz"]) for r in roads(B) if r["name"] == n and r["cls"] not in ("footway", "cycleway", "steps") and len(r["xz"]) > 1]) for n in streets}
    t = overture("building", ["id", "names", "height", "num_floors", "class", "geometry"], B)
    G = wkb_to_local(t["geometry"].to_pylist()); D = t.to_pylist()
    P = overture("place", ["names", "confidence", "basic_category", "geometry"], B); PG = wkb_to_local(P["geometry"].to_pylist()); PD = P.to_pylist()
    tree = shapely.STRtree(PG); out = []; bt = shapely.STRtree(G); near = lambda q: D[bt.nearest(q)]["id"]
    for d, g in zip(D, G):
        c = g.centroid
        if g.geom_type != "Polygon" or g.area < 28 or (key == "kens" and g.area > 950) or not (B[0] < c.x < B[2] and B[1] < c.y < B[3]): continue
        p = np.array(shapely.simplify(g, 0.45).exterior.coords)[:-1]
        if ((p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()) < 0: p = p[::-1]
        best = None; second = None
        for i in range(len(p)):
            a, b = p[i], p[(i + 1) % len(p)]; l = np.hypot(*(b - a))
            if l < 2.4: continue
            n = np.array([b[1] - a[1], a[0] - b[0]]) / l; m = (a + b) / 2
            for s, ln in lines.items():
                q = ln.interpolate(ln.project(Point(m))); v = np.array([q.x, q.y]) - m; dist = np.hypot(*v)
                if dist > streets[s] or dist < 1 or (v @ n) / dist < 0.8: continue
                sc = l - dist * 0.5
                if best is None or sc > best[0]: second = best if best and best[3] != s else second; best = (sc, i, n, s, dist, l)
                elif s != best[3] and (second is None or sc > second[0]): second = (sc, i, n, s, dist, l)
        if best is None: continue
        _, i, n, s, dist, l = best; a, b = p[i], p[(i + 1) % len(p)]; u = (b - a) / l
        gy = np.nanmedian([at(dtm, *(a + u * k + n * 1.5)) for k in np.arange(.5, l, 1)])
        prof = []
        for dep in np.arange(.8, 26, 1):
            q = [at(dsm, *(a + u * k - n * dep)) - gy for k in np.arange(min(1, l / 3), l - min(1, l / 3) + .01, .7) if g.contains(Point(a + u * k - n * dep))]
            if not q: break
            prof.append(float(np.nanmedian(q)))
        if len(prof) < 3: continue
        prof = np.array(prof); body = float(np.percentile(prof, 60)); body = min(max(body, 3.2), 45); ext = 0; eh = 0
        if 2.2 < prof[1] < 5.4 and body > prof[1] + 1.8:
            k = np.argmax(prof > prof[1] + 1.6); ext = int(k); eh = float(np.median(prof[:max(1, k)]))
        xx = [at(dsm, x, z) - gy for x in np.arange(g.bounds[0], g.bounds[2]) for z in np.arange(g.bounds[1], g.bounds[3]) if g.contains(Point(x, z))]
        lo, hi = np.nanpercentile(xx, [35, 88]) if xx else (body, body)
        nm = []
        for k in tree.query(g.buffer(3)):
            if PG[k].distance(g) > 2.5 or near(PG[k]) != d["id"]: continue
            v = (PD[k]["names"] or {}).get("primary") or ""; f = PD[k]["confidence"] or 0
            if re.search(r"ATM|Toronto|Inc\b|Ltd|Kensington Market$|parking|Dr\.", v, re.I) or len(v) > 26: f *= .3
            if v and f > .35: nm.append((-f, v))
        out.append([np.round(p - 0, 1).tolist(), i, second[1] if second and second[1] != i and second[5] > 5 else -1, round(float(gy), 2), round(body, 1), round(float(min(hi, body + 5) - min(lo, body)), 1), ext, round(eh, 1), s.split()[0][0], list(dict.fromkeys(v for _, v in sorted(nm)))[:max(1, int(l / 5.6 + .5))], d["num_floors"] or 0, round(dist, 1)])
    print(key, len(out)); return out


def lane(B, names):
    """wall faces along a lane: [ax, az, bx, bz, ground y, height] (outward = right-hand rule of a CCW footprint) and gaps without a building."""
    dsm, dtm = raster("dsm", *B), raster("dtm", *B); at = lambda a, x, z: float(a[int(z - B[1]), int(x - B[0])])
    ln = shapely.line_merge(shapely.unary_union([LineString(r["xz"]) for r in roads(B) if r["name"] in names and r["cls"] == "service"])); assert ln.geom_type == "LineString"
    t = overture("building", ["geometry"], B); G = [g for g in wkb_to_local(t["geometry"].to_pylist()) if g.geom_type == "Polygon" and g.distance(ln) < 9 and g.area > 8]; U = shapely.unary_union(G); E = []
    for g in G:
        p = np.array(shapely.simplify(g, 0.12).exterior.coords)[:-1]
        if ((p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()) < 0: p = p[::-1]
        for i in range(len(p)):
            a, b = p[i], p[(i + 1) % len(p)]; l = np.hypot(*(b - a)); m = (a + b) / 2
            if l < 0.9: continue
            n = np.array([b[1] - a[1], a[0] - b[0]]) / l; o = m + n * 0.6
            if Point(m).distance(ln) > 9 or U.contains(Point(o)) or LineString([o, ln.interpolate(ln.project(Point(o)))]).intersection(U).length > .3: continue
            q = ln.interpolate(ln.project(Point(m))); 
            if l > 14 and Point(a).distance(ln) > 14: a = a + (b - a) * (1 - 12 / l); l = 12.
            if l > 14 and Point(b).distance(ln) > 14: b = b + (a - b) * (1 - 12 / l); l = 12.
            h = np.nanmedian([at(dsm, *(a + (b - a) * k - n * 1.2)) - at(dtm, *(a + (b - a) * k + n)) for k in (.2, .35, .5, .65, .8)])
            E.append([*np.round([*a, *b], 2).tolist(), round(at(dtm, *(m + n)), 2), round(float(max(2.6, min(h, 30))), 1)])
    gaps = []; c = np.array(ln.coords); L = ln.length; cross = [LineString(r["xz"]) for r in roads(B) if r["name"] not in names and r["cls"] in ("residential", "secondary", "primary", "service")]
    for side in (-1, 1):
        run = None
        for d in np.arange(4, L - 4, 1.0):
            a, b = ln.interpolate(d - .5), ln.interpolate(d + .5); u = np.array([b.x - a.x, b.y - a.y]); n = np.array([-u[1], u[0]]) * side; q = ln.interpolate(d); seg = LineString([(q.x, q.y), (q.x + n[0] * 9, q.y + n[1] * 9)]); P = np.array([q.x, q.y]) + n * 3.1
            ok = not seg.intersects(U) and all(x.distance(Point(*P)) > 6 for x in cross)
            if ok: run = run or [P, P]; run[1] = P
            if (not ok or d > L - 5.1) and run:
                if np.hypot(*(run[1] - run[0])) > 3: x, y = (run if side > 0 else run[::-1]); gaps.append([*np.round([*x, *y], 2).tolist(), round(at(dtm, *((run[0] + run[1]) / 2)), 2)])
                run = None
    print("lane", len(E), len(gaps), round(L)); return dict(line=np.round(np.array(shapely.simplify(ln, .1).coords), 1).tolist(), walls=E, gaps=gaps)


if __name__ == "__main__":
    R = {k: fronts(k) for k in ROWS}; ga = lane((-1190, -660, -740, -480), ("Graffiti Alley", "Rush Lane"))
    js = "/* Generated by pipeline/build_landmarks_hoods.py (Overture Maps ODbL footprints + places, NRCan 1 m lidar heights).\n   [footprint xz (world m, CCW), front edge, second front edge | -1, ground y, height, roof relief, front extension depth, its height, street, businesses, storeys, distance front to road centre] */\n"
    js += "export default {\n" + ",\n".join(f"{k}: [\n" + ",\n".join(json.dumps(r, separators=(",", ":"), ensure_ascii=False) for r in v) + "]" for k, v in R.items()) + ",\nalley: " + json.dumps(ga, separators=(",", ":")) + "};\n"
    (ROOT / "src/landmarks/_hoods_rows.js").write_text(js); print(len(js))
