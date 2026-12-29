"""Signalised intersections -> public/data/furniture/signals.json (shared with the traffic module) + RAW/furn_signals.pkl.

signals.json = {meta, signals:[{id,x,z,y,r,cycle,offset,split,arms:[...]}]}
  id      stable u32 (fnv1a of the Overture ids in the cluster)
  arms[i] {h, p, w, in, out, cls, name, stop:[x,z]}  h = travel heading INTO the intersection, degrees (0 = -z/north, 90 = +x/east),
          p = phase group 0|1, w = carriageway half width (m), in/out = vehicles may enter / leave by this arm, stop = stop-line centre point.
Default timing (src/modules/furniture/signals.js phaseAt) unless the `roads` service answers signalState(id).
"""
import json, math, pickle, collections
import numpy as np, shapely
from shapely import STRtree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from common import *

VEH = {"motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "service"}
RANK = {"motorway": 7, "trunk": 6, "primary": 5, "secondary": 4, "tertiary": 3, "unclassified": 2, "residential": 2, "living_street": 1, "service": 0}


def is_veh(r):
    return r["subtype"] == "road" and r["cls"] in VEH and r["sub"] not in ("driveway", "parking_aisle", "alley")


def head(d):
    return (math.degrees(math.atan2(d[0], -d[1])) + 360) % 360


def main():
    T = overture("infrastructure", ["id", "class", "geometry", "source_tags"], None)
    import pyarrow.compute as pc
    T = T.filter(pc.equal(T["class"], "traffic_signals"))
    G = wkb_to_local(T["geometry"].to_pylist()); ids = T["id"].to_pylist(); tags = [dict(t or []) for t in T["source_tags"].to_pylist()]
    keep = [i for i, t in enumerate(tags) if t.get("traffic_signals") not in ("ramp_meter",)]
    P = np.array([[G[i].x, G[i].y] for i in keep]); ids = [ids[i] for i in keep]; tags = [tags[i] for i in keep]
    # City of Toronto traffic signal list: add the ones OSM lacks
    od = RAW / "furn_od" / "traffic-signals-tabular.csv"
    if od.exists():
        import csv, re
        C = [(r["PX"], re.findall(r"-?\d+\.\d+", r["geometry"])) for r in csv.DictReader(open(od, encoding="utf-8-sig"))]; C = [(a, m) for a, m in C if len(m) > 1]
        q = np.column_stack(ll_to_local([float(m[0]) for _, m in C], [float(m[1]) for _, m in C])); d, _ = cKDTree(P).query(q); add = d > 40
        P = np.r_[P, q[add]]; ids += [f"px{C[i][0]}" for i in np.flatnonzero(add)]; tags += [{} for _ in range(int(add.sum()))]; print("added PX", add.sum())
    R = [r for r in roads(subtype="road") if is_veh(r) or r["sub"] == "crosswalk"]
    V = [r for r in R if is_veh(r) and not r["tunnel"].all()]; X = [r for r in R if r["sub"] == "crosswalk"]
    Vl = [shapely.LineString(r["xz"]) for r in V]; Vt = STRtree(Vl); Xl = [shapely.LineString(r["xz"]) for r in X]; Xt = STRtree(Xl)
    # cluster signal nodes: within 34 m (dual carriageways, stop-line mapping)
    tr = cKDTree(P); pr = tr.query_pairs(34, output_type="ndarray"); n = len(P)
    _, lab = connected_components(coo_matrix((np.ones(len(pr)), (pr[:, 0], pr[:, 1])), shape=(n, n)), directed=False)
    groups = collections.defaultdict(list)
    for i, l in enumerate(lab): groups[l].append(i)
    out, full = [], []
    for l, g in groups.items():
        q = P[g]; c = q.mean(0)
        ped = any(tags[i].get("crossing") == "traffic_signals" or tags[i].get("traffic_signals") == "pedestrian_crossing" for i in g) and len(g) == 1
        # refine the centre with real junctions (points where >= 2 named roads meet) nearby
        ext = float(np.hypot(*(q - c).T).max()); near = [int(k) for k in Vt.query(shapely.Point(c).buffer(ext + 30))]
        if not near: continue
        pts = []
        for a in range(len(near)):
            for b in range(a + 1, len(near)):
                A, B = V[near[a]], V[near[b]]
                if A["name"] == B["name"] and A["name"] or A["bridge"].any() != B["bridge"].any() and abs(A["y"].mean() - B["y"].mean()) > 4: continue
                if min(RANK[A["cls"]], RANK[B["cls"]]) < 1 and len(near) > 6: continue
                I = Vl[near[a]].intersection(Vl[near[b]])
                for p in ([I] if I.geom_type == "Point" else getattr(I, "geoms", [])):
                    if p.geom_type == "Point" and math.hypot(p.x - c[0], p.y - c[1]) < ext + 16: pts.append((p.x, p.y))
        if pts: pts = np.unique(np.round(pts, 1), axis=0); c = pts.mean(0)
        ext = float(np.hypot(*(pts - c).T).max()) if len(pts) else 0.0; ext = min(ext, 32)
        rad = ext + 26; circ = shapely.Point(c).buffer(rad, 24); ring = circ.exterior; arms = []
        for k in near:
            I = Vl[k].intersection(ring)
            for p in ([I] if I.geom_type == "Point" else getattr(I, "geoms", [])):
                if p.geom_type != "Point": continue
                r = V[k]; s = Vl[k].project(p); L = Vl[k].length
                a, b = Vl[k].interpolate(max(0, s - 3)), Vl[k].interpolate(min(L, s + 3)); t = np.array([b.x - a.x, b.y - a.y]); m = np.hypot(*t)
                if m < 1: continue
                t /= m; inw = c - [p.x, p.y]; inw /= np.hypot(*inw); dot = t @ inw
                if abs(dot) < 0.45: continue
                j = int(np.argmin(np.hypot(*(r["xz"] - [p.x, p.y]).T)))
                if r["bridge"][j] and abs(r["y"][j] - r["ground"][j]) > 5 and len(near) > 4 and not pts.__len__(): continue
                f = 1 if dot > 0 else -1          # line runs inward?
                arms.append(dict(p=np.array([p.x, p.y]), d=t * f, w=r["width"] / 2, cls=r["cls"], name=r["name"], inn=r["oneway"] == 0 or r["oneway"] == f, out=r["oneway"] == 0 or r["oneway"] == -f, k=k, ow=r["oneway"] != 0))
        # merge dual carriageways / duplicates into one arm
        arms.sort(key=lambda a: -RANK[a["cls"]]); M = []
        for a in arms:
            for b in M:
                sep = a["p"] - b["p"]; lat = abs(sep @ np.array([-b["d"][1], b["d"][0]]))
                if a["d"] @ b["d"] > 0.9 and lat < 34 and (a["name"] == b["name"] or lat < 9 or a["cls"] == b["cls"] and a["ow"]):
                    b["m"].append(a); break
            else: a["m"] = [a]; M.append(a)
        res = []
        for b in M:
            m = b["m"]; d = np.mean([a["d"] for a in m], 0); d /= np.hypot(*d); nrm = np.array([-d[1], d[0]])       # right of travel (z south): (−dz, dx)
            off = [(a["p"] - c) @ nrm for a in m]; lo = min(o - a["w"] for o, a in zip(off, m)); hi = max(o + a["w"] for o, a in zip(off, m))
            inn = [(o, a["w"]) for o, a in zip(off, m) if a["inn"]]
            ilo, ihi = (min(o - w for o, w in inn), max(o + w for o, w in inn)) if inn else (0, 0)
            if inn and len(m) == 1 and not m[0]["ow"]: ilo = (lo + hi) / 2                                         # two-way: inbound half is the right half
            res.append(dict(d=d, lo=lo, hi=hi, ilo=ilo, ihi=ihi, inn=bool(inn), out=any(a["out"] for a in m), cls=b["cls"], name=b["name"]))
        res = [r for r in res if r["hi"] - r["lo"] < 60]
        if len(res) < 2: continue
        res.sort(key=lambda a: head(a["d"]))
        main_a = max(res, key=lambda a: (RANK[a["cls"]], a["hi"] - a["lo"])); mh = head(main_a["d"])
        for a in res:
            h = head(a["d"]); dv = abs((h - mh + 90) % 180 - 90); a["h"] = h; a["ph"] = 0 if dv < 42 else 1
        cr = [int(k) for k in Xt.query(circ)]
        for a in res:      # stop line: behind the crosswalk on that arm, else from the widths of the crossing arms
            cross = max([max(abs(b["lo"]), abs(b["hi"])) for b in res if abs(a["d"] @ b["d"]) < 0.8] or [5.0]); s0 = cross + 5.2; nr = np.array([-a["d"][1], a["d"][0]]); mid = (a["ilo"] + a["ihi"]) / 2 if a["inn"] else (a["lo"] + a["hi"]) / 2
            ray = shapely.LineString([c + nr * mid, c + nr * mid - a["d"] * rad]); best = None
            for k in cr:
                I = Xl[k].intersection(ray)
                if I.is_empty: continue
                s = math.hypot(I.centroid.x - ray.coords[0][0], I.centroid.y - ray.coords[0][1])
                v = np.diff(X[k]["xz"][[0, -1]], axis=0)[0]; v = v / (np.hypot(*v) or 1)
                if s > max(3, cross * .55) and abs(v @ a["d"]) < 0.6 and (best is None or s < best): best = s
            a["cw"] = best if best else s0 - 2.9; a["stop"] = c + nr * mid - a["d"] * ((best + 2.9) if best else s0)
        sid = fnv1a("|".join(sorted(ids[i] for i in g))); big = RANK[main_a["cls"]] >= 4; two = max([RANK[a["cls"]] for a in res if a["ph"] == 1] or [0])
        cyc = 90 if big and two >= 4 else 80 if big else 70; split = 0.5 if two >= 4 else 0.56 if two == 3 else 0.62
        y = float(np.nanmedian([V[k]["y"][int(np.argmin(np.hypot(*(V[k]["xz"] - c).T)))] for k in near]))
        out.append(dict(id=sid, x=round(float(c[0]), 1), z=round(float(c[1]), 1), y=round(y, 1), r=round(ext, 1), cycle=cyc, offset=sid % cyc, split=split,
            arms=[dict(h=round(a["h"], 1), p=a["ph"], w=round((a["hi"] - a["lo"]) / 2, 1), **{"in": int(a["inn"]), "out": int(a["out"])}, cls=a["cls"], name=a["name"], stop=[round(float(v), 1) for v in a["stop"]]) for a in res]))
        full.append(dict(id=sid, c=c, y=y, ext=ext, ped=ped, arms=res, sound=any(tags[i].get("traffic_signals:sound") == "yes" for i in g)))
    o = DATA / "furniture"; o.mkdir(parents=True, exist_ok=True)
    meta = dict(count=len(out), timing="t=(simSeconds+offset)%cycle; phase 0 green for split*cycle-6 s, amber 4 s, all-red 2 s; then phase 1 likewise", heading="deg, 0=-z(north) 90=+x(east), direction of travel into the intersection")
    (o / "signals.json").write_text(json.dumps(dict(meta=meta, signals=out), separators=(",", ":")))
    pickle.dump(full, open(RAW / "furn_signals.pkl", "wb"))
    print(len(out), "signals; arms", collections.Counter(len(a["arms"]) for a in out), (o / "signals.json").stat().st_size)
    for s in out:
        if math.hypot(s["x"] - 491, s["z"] + 1513) < 60 or math.hypot(s["x"] + 60, s["z"] + 780) < 60: print(json.dumps(s))


if __name__ == "__main__": main()
