"""Stage 1 of the building pipeline: one global pass over Overture buildings, parts, addresses, places, roads and
neighbourhoods -> RAW/bld/prep/<tx>_<tz>.pkl (one dict of columns per tile).  Run once; build_buildings.py streams the tiles."""
import collections, pickle, re, sys, time
import numpy as np, shapely
from common import *

OUT = RAW / "bld" / "prep"
STREETS = {"residential", "secondary", "tertiary", "primary", "unclassified", "trunk", "living_street", "pedestrian", "unknown"}
MAIN = {"primary", "secondary", "tertiary", "trunk"}
ABBR = {"st": "street", "ave": "avenue", "av": "avenue", "rd": "road", "dr": "drive", "blvd": "boulevard", "cres": "crescent", "crt": "court", "ct": "court",
        "pl": "place", "sq": "square", "lane": "lane", "ln": "lane", "ter": "terrace", "terr": "terrace", "trl": "trail", "pkwy": "parkway", "gdns": "gardens", "gt": "gate",
        "crcl": "circle", "cir": "circle", "circ": "circle", "hts": "heights", "gr": "grove", "grv": "grove", "hwy": "highway", "e": "east", "w": "west", "n": "north", "s": "south", "pk": "park", "ptwy": "pathway", "wds": "woods", "sq.": "square"}
RETAIL = re.compile(r"restaurant|eatery|store|shop|cafe|bar$|^bar|bank_or|convenience|pharmacy|salon|laundry|beauty|food|bakery|deli|brewery|pub|lounge|gallery|market|optic|vision|gym|fitness|pet_|tattoo|spa|nail|shopping|dealer|grocery|florist|dance_club|movie|smoothie|printing|second_hand")
CIVIC = {"christian_place_of_worship": "worship", "place_of_worship": "worship", "muslim_place_of_worship": "worship", "jewish_place_of_worship": "worship", "buddhist_place_of_worship": "worship", "hindu_place_of_worship": "worship",
         "elementary_school": "school", "high_school": "school", "middle_school": "school", "college_university": "college", "campus_building": "college", "hospital": "hospital", "hotel": "hotel",
         "condominium": "condo", "apartment": "apartment", "museum": "museum", "library": "library", "parking_garage": "parking", "fire_station": "civic", "police_station": "civic", "corporate_or_business_office": "office"}


def norm(s):
    return " ".join(ABBR.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", (s or "").lower()).split())


def biggest(g):
    """Best single polygon of a possibly invalid / multi geometry list -> list of polygons (>= 6 m2)."""
    if not g.is_valid:
        g = shapely.make_valid(g)
    ps = [p for p in shapely.get_parts(shapely.get_parts([g])) if p.geom_type == "Polygon" and p.area >= 6]
    return sorted(ps, key=lambda p: -p.area)


def main():
    t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:6.1f}]", *a, flush=True)
    d = overture("division_area", ["subtype", "names", "geometry", "is_land"]).to_pylist()
    city = [r for r in d if r["subtype"] == "county" and r["names"]["primary"] == "Toronto" and r["is_land"]][0]
    cityp = wkb_to_local([city["geometry"]])[0].buffer(0)
    area = cityp.buffer(1000).union(shapely.box(CORE[0] * TILE, CORE[2] * TILE, (CORE[1] + 1) * TILE, (CORE[3] + 1) * TILE)).simplify(20)
    hoods = [r for r in d if r["subtype"] in ("neighborhood", "microhood", "locality") and "—" not in r["names"]["primary"]]
    hg = wkb_to_local([r["geometry"] for r in hoods]); hn = [r["names"]["primary"] for r in hoods]
    # smallest containing neighbourhood wins
    order = np.argsort(shapely.area(hg)); hg, hn = hg[order], [hn[i] for i in order]

    cols = ["id", "names", "sources", "level", "height", "min_height", "is_underground", "num_floors", "min_floor", "subtype", "class", "facade_color", "facade_material",
            "roof_material", "roof_shape", "roof_direction", "roof_orientation", "roof_color", "roof_height"]
    def load(kind, extra):
        t = overture(kind, [c for c in cols if kind == "building" or c not in ("subtype", "class")] + extra + ["geometry"])
        g = wkb_to_local(t["geometry"].to_pylist()); t = t.drop_columns(["geometry"])
        return t, g
    B, G = load("building", ["has_parts"]); log("buildings", len(G))
    shapely.prepare(area)
    ok = shapely.intersects(area, G) & ~np.array([bool(v) for v in B["is_underground"].to_pylist()]) & np.array([(v or 0) >= 0 for v in B["level"].to_pylist()])
    idx = np.flatnonzero(ok); B, G = B.take(idx), G[idx]; log("inside", len(G))
    P, PG = load("building_part", ["building_id"]); parts = collections.defaultdict(list)
    prow = P.to_pylist()
    for r, g in zip(prow, PG):
        if r["is_underground"] or (r["level"] or 0) < 0: continue
        for p in biggest(g):
            parts[r["building_id"]].append(dict(poly=p, height=r["height"], min_height=r["min_height"], floors=r["num_floors"], min_floor=r["min_floor"], fcol=r["facade_color"], fmat=r["facade_material"],
                                                rshape=r["roof_shape"], rheight=r["roof_height"], rdir=r["roof_direction"], rcol=r["roof_color"], name=(r["names"] or {}).get("primary")))
    # explode multipolygons
    rows, polys = [], []
    bl = B.to_pylist(); valid = shapely.is_valid(G) & (shapely.get_type_id(G) == 3); ar = shapely.area(G)
    for i, r in enumerate(bl):
        if valid[i]:
            if ar[i] >= 6: rows.append((r, 0)); polys.append(G[i])
        else:
            for k, p in enumerate(biggest(G[i])): rows.append((r, k)); polys.append(p)
    polys = np.array(polys, dtype=object); n = len(polys); log("polys", n)
    # duplicates / slivers: same-ish polygons -> keep the better source
    tr = shapely.STRtree(polys); ar = shapely.area(polys); score = np.array([(r["sources"][0]["dataset"] == "OpenStreetMap") * 4 + bool(r["has_parts"]) * 2 + bool(r["names"]) + 0.5 * bool(r["num_floors"]) for r, _ in rows])
    a, b = tr.query(polys, predicate="intersects"); m = a < b; a, b = a[m], b[m]
    inter = np.concatenate([shapely.area(shapely.intersection(polys[a[i:i + 20000]], polys[b[i:i + 20000]])) for i in range(0, len(a), 20000)]); drop = np.zeros(n, bool); inside = collections.defaultdict(list)
    for i in np.flatnonzero(inter > 0.25 * np.minimum(ar[a], ar[b])):
        p, q = a[i], b[i]
        if inter[i] > 0.65 * max(ar[p], ar[q]): drop[p if (score[p], ar[p]) < (score[q], ar[q]) else q] = True
        else:
            s, l = (p, q) if ar[p] < ar[q] else (q, p)          # s sits on / in l
            if inter[i] > 0.8 * ar[s]:
                if score[s] < 4 and score[l] >= 4: drop[s] = True        # ML blob over an OSM building
                else: inside[l].append(s)
            elif score[s] < 4 <= score[l]: drop[s] = True
            elif score[l] < 4 <= score[s]: drop[l] = True
    log("dups", drop.sum(), "nested", len(inside))
    cen = np.column_stack([shapely.get_x(shapely.centroid(polys)), shapely.get_y(shapely.centroid(polys))])
    rep = shapely.point_on_surface(polys)
    hood = np.full(n, -1); ti = shapely.STRtree(rep); qa, qb = ti.query(hg, predicate="contains")
    for h in range(len(hn) - 1, -1, -1): hood[qb[qa == h]] = h
    log("hoods", (hood >= 0).mean())
    # land use
    L = overture("land_use", ["subtype", "class", "geometry"]); lt = L["class"].to_pylist()
    want = {"residential": 1, "retail": 2, "industrial": 3, "commercial": 4, "school": 5, "university": 6, "college": 6, "hospital": 7, "religious": 8, "construction": 9, "park": 10, "military": 11, "allotments": 10, "railway": 12}
    sel = [i for i, c in enumerate(lt) if c in want]; lg = wkb_to_local([L["geometry"][i].as_py() for i in sel]); lu = np.zeros(n, np.uint8); la = shapely.area(lg)
    qa, qb = ti.query(shapely.make_valid(lg), predicate="contains"); o = np.argsort(-la[qa]); lu[qb[o]] = np.array([want[lt[sel[k]]] for k in qa[o]], np.uint8); log("landuse", np.bincount(lu))
    # streets
    R = [r for r in roads(None, "road") if r["cls"] in STREETS and not r["tunnel"].all() and (r["name"] or r["cls"] != "unknown") and r["sub"] not in ("link", "driveway", "alley")]
    rl = np.array([shapely.LineString(r["xz"]) for r in R], dtype=object); rt = shapely.STRtree(rl); names = [norm(r["name"]) for r in R]
    lane = [r for r in roads(None, "road") if r["cls"] == "service" and r["sub"] == "alley"]; lt2 = shapely.STRtree([shapely.LineString(r["xz"]) for r in lane]) if lane else None
    log("streets", len(R), "lanes", len(lane))
    # addresses -> street name + count per building
    A = overture("address", ["street", "number", "unit", "geometry"]); ag = wkb_to_local(A["geometry"].to_pylist()); ast = A["street"].to_pylist(); anum = A["number"].to_pylist()
    log("addresses", len(ag))
    bi, dist = [], []
    for s in range(0, len(ag), 200000):
        q, dd = tr.query_nearest(ag[s:s + 200000], max_distance=16, return_distance=True, all_matches=False); bi.append(np.column_stack([q[0] + s, q[1]])); dist.append(dd)
    bi = np.concatenate(bi); dist = np.concatenate(dist); ax, ay = shapely.get_x(ag), shapely.get_y(ag)
    addr = collections.defaultdict(dict)
    for (ai, b_), dd in zip(bi, dist): addr[b_].setdefault((ast[ai], anum[ai]), [ax[ai], ay[ai], dd, 0])[3] += 1
    log("addressed buildings", len(addr))
    # places
    PL = overture("place", ["basic_category", "names", "geometry", "confidence"]); pg = wkb_to_local(PL["geometry"].to_pylist()); pc_ = PL["basic_category"].to_pylist(); conf = PL["confidence"].to_pylist()
    q, dd = tr.query_nearest(pg, max_distance=9, return_distance=True, all_matches=False)
    ret = np.zeros(n, np.int32); civ = collections.defaultdict(collections.Counter)
    for pi, b_ in zip(*q):
        c = pc_[pi] or ""
        if (conf[pi] or 0) < 0.4: continue
        if RETAIL.search(c): ret[b_] += 1
        if c in CIVIC: civ[b_][CIVIC[c]] += 1
    log("retail buildings", (ret > 0).sum())
    # frontage: nearest street, preferring the addressed one
    q, _ = rt.query_nearest(polys, all_matches=False, return_distance=True, max_distance=400)
    near = np.full(n, -1); near[q[0]] = q[1]
    front = np.zeros((n, 2)); fdist = np.full(n, 999.0); fcls = [None] * n; fname = [None] * n; ambig = 0
    cand = rt.query(shapely.buffer(polys, 45, quad_segs=2), predicate="intersects"); byb = collections.defaultdict(list)
    for p, r_ in zip(*cand): byb[p].append(r_)
    log("street candidates")
    for i in range(n):
        k = near[i]
        if i in addr and len(byb[i]) > 1:
            nm = collections.Counter(); [nm.update({s: 1}) for (s, _) in addr[i]]; nn = norm(nm.most_common(1)[0][0])
            c = [r_ for r_ in byb[i] if names[r_] == nn] or [r_ for r_ in byb[i] if nn and names[r_] and names[r_].split()[0] == nn.split()[0]]
            if c: k = min(c, key=lambda r_: rl[r_].distance(polys[i]))
        if k < 0: continue
        near[i] = k
    has = near >= 0; c = shapely.points(cen[has]); L_ = rl[near[has]]; pt = shapely.line_interpolate_point(L_, shapely.line_locate_point(L_, c))
    front[has] = np.column_stack([shapely.get_x(pt), shapely.get_y(pt)]); fdist[has] = shapely.distance(L_, polys[has])
    lanedist = np.full(n, 999.0)
    if lt2 is not None:
        q, dd = lt2.query_nearest(polys, max_distance=30, return_distance=True, all_matches=False); lanedist[q[0]] = dd
    # touching neighbours (party walls)
    a, b = tr.query(polys, predicate="dwithin", distance=0.35); m = (a != b) & ~drop[a] & ~drop[b]; nb = collections.defaultdict(list)
    for p, r_ in zip(a[m], b[m]): nb[p].append(r_)
    log("neighbours")
    # dense-ness: buildings per ha around (used for era/style)
    tx = np.floor(cen[:, 0] / TILE).astype(int); tz = np.floor(cen[:, 1] / TILE).astype(int)
    OUT.mkdir(parents=True, exist_ok=True); tiles = collections.defaultdict(list)
    for i in np.flatnonzero(~drop & (tx >= TX0) & (tx <= TX1) & (tz >= TZ0) & (tz <= TZ1)): tiles[(tx[i], tz[i])].append(i)
    for (x, z), ii in tiles.items():
        out = []
        for i in ii:
            r, k = rows[i]; rd = R[near[i]] if near[i] >= 0 else None
            out.append(dict(id=r["id"] + (f"#{k}" if k else ""), name=(r["names"] or {}).get("primary") if k == 0 else None, src=r["sources"][0]["dataset"][0], height=r["height"], min_height=r["min_height"], floors=r["num_floors"], min_floor=r["min_floor"],
                level=r["level"], subtype=r["subtype"], cls=r["class"], fcol=r["facade_color"], fmat=r["facade_material"], rshape=r["roof_shape"], rmat=r["roof_material"], rcol=r["roof_color"], rori=r["roof_orientation"], rheight=r["roof_height"],
                poly=polys[i], cen=tuple(cen[i]), hood=hn[hood[i]] if hood[i] >= 0 else None, lu=int(lu[i]), city=True, front=tuple(front[i]), fdist=float(fdist[i]), road=(rd["cls"], rd["name"], rd["width"]) if rd else None, lane=float(lanedist[i]),
                addr=[(s, m_, v[0], v[1], v[3]) for (s, m_), v in list(addr[i].items())[:60]] if i in addr else [], naddr=len(addr[i]) if i in addr else 0, units=sum(v[3] for v in addr[i].values()) if i in addr else 0,
                ret=int(ret[i]), civ=dict(civ[i]) if i in civ else None, nb=[polys[j] for j in nb[i]] if i in nb else [], inner=[polys[j] for j in inside[i] if not drop[j]] if i in inside else [], parts=parts.get(r["id"], []) if k == 0 else []))
        pickle.dump(out, open(OUT / f"{x}_{z}.pkl", "wb"), protocol=5)
    pickle.dump(sorted((int(x), int(z), len(v)) for (x, z), v in tiles.items()), open(OUT.parent / "index.pkl", "wb")); log("done", len(tiles), sum(map(len, tiles.values())))


if __name__ == "__main__":
    main()
