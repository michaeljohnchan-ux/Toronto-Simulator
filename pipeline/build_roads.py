"""Overture segments -> RAW/roads.pkl : shared 3D road/rail/path network for all pipelines (see common.roads())."""
import pickle, sys, time
import numpy as np, shapely
from scipy import ndimage as nd
from common import *
W = {"motorway": 3.7, "trunk": 3.6, "primary": 3.4, "secondary": 3.3, "tertiary": 3.3}
LANES2 = {"motorway": 3, "trunk": 4, "primary": 4, "secondary": 4, "tertiary": 2, "residential": 2, "unclassified": 2, "living_street": 1}
def main():
    t = time.time(); T = overture("segment").to_pylist(); print(len(T), time.time() - t, flush=True)
    G = wkb_to_local([r["geometry"] for r in T]); out = []
    for r, g in zip(T, G):
        if g.geom_type != "LineString" or g.length < 0.5: continue
        c0 = shapely.get_coordinates(g); L0 = np.r_[0, np.cumsum(np.hypot(*np.diff(c0, axis=0).T))]
        g2 = shapely.segmentize(g, 8.0); c = shapely.get_coordinates(g2); L = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        def spans(rules, test):
            m = np.zeros(len(c), bool)
            for f in rules or []:
                if test(f):
                    a, b = f.get("between") or (0, 1); m |= (L >= (a or 0) * L[-1] - .01) & (L <= (1 if b is None else b) * L[-1] + .01)
            return m
        fl = (r["road_flags"] or []) + (r["rail_flags"] or [])
        br = spans(fl, lambda f: "is_bridge" in (f["values"] or [])); tu = spans(fl, lambda f: "is_tunnel" in (f["values"] or []))
        lv = np.zeros(len(c), np.int8)
        for f in r["level_rules"] or []:
            a, b = f.get("between") or (0, 1); lv[(L >= (a or 0) * L[-1] - .01) & (L <= (1 if b is None else b) * L[-1] + .01)] = f["value"] or 0
        ow = 0
        for a in r["access_restrictions"] or []:
            w = a.get("when") or {}
            if a["access_type"] == "denied" and w.get("heading") and not w.get("mode") and not w.get("using"): ow = 1 if w["heading"] == "backward" else -1
        cl, sub = r["class"], r["subclass"]; lanes = LANES2.get(cl, 1)
        if ow and cl in ("primary", "secondary", "trunk"): lanes = 3
        if ow and cl in ("tertiary", "residential", "unclassified"): lanes = 1
        if sub == "link": lanes = 1
        wd = lanes * W.get(cl, 3.3) + {"motorway": 3.5, "primary": .6, "secondary": .6, "tertiary": 3.2, "residential": 2.0, "unclassified": 1.5}.get(cl, 0)
        if ow and cl in ("residential", "tertiary", "unclassified"): wd = 7.0
        wd = {"service": 5.5, "footway": 2.0, "cycleway": 2.6, "path": 1.8, "steps": 2.4, "pedestrian": 6, "track": 3, "bridleway": 2}.get(cl, wd)
        wd = {"alley": 4.6, "driveway": 3.2, "parking_aisle": 6.0, "sidewalk": 2.1, "crosswalk": 3.0, "cycle_crossing": 2.5}.get(sub, wd)
        if r["width_rules"]: wd = r["width_rules"][0]["value"] or wd
        nm = (r["names"] or {}).get("primary")
        out.append(dict(id=r["id"], subtype=r["subtype"], cls=cl, sub=sub, name=nm, oneway=ow, lanes=lanes, width=float(wd), xz=c, bridge=br, tunnel=tu, level=lv,
            surface=(r["road_surface"] or [{}])[0].get("value"), speed=((r["speed_limits"] or [{}])[0].get("max_speed") or {}).get("value"),
            conn=[(k["connector_id"], k["at"]) for k in r["connectors"] or []], routes=[(x.get("ref"), x.get("network"), x.get("name")) for x in r["routes"] or []]))
    print("parsed", len(out), time.time() - t, flush=True)
    n = np.array([len(o["xz"]) for o in out]); P = np.concatenate([o["xz"] for o in out]); I = np.r_[0, np.cumsum(n)]
    dtm, dsm = np.full(len(P), np.nan, np.float32), np.full(len(P), np.nan, np.float32); isb = np.concatenate([o["bridge"] | (o["level"] > 0) for o in out])
    ti = np.floor(P / TILE).astype(int); key = (ti[:, 0] + 100) * 1000 + ti[:, 1] + 100; order = np.argsort(key, kind="stable"); ks, st = np.unique(key[order], return_index=True)
    for k, a, b in zip(ks, st, np.r_[st[1:], len(order)]):
        tx, tz = k // 1000 - 100, k % 1000 - 100
        if not (TX0 <= tx <= TX1 and TZ0 <= tz <= TZ1): continue
        ii = order[a:b]; x0, z0 = tx * TILE - 4, tz * TILE - 4; q = (P[ii] - [x0, z0]).astype(int)
        d = raster("dtm", x0, z0, x0 + TILE + 8, z0 + TILE + 8); dtm[ii] = d[q[:, 1], q[:, 0]]
        m = isb[ii]
        if m.any():
            s = np.nan_to_num(raster("dsm", x0, z0, x0 + TILE + 8, z0 + TILE + 8), nan=0); s = nd.percentile_filter(s, 30, size=5); dsm[ii[m]] = s[q[m, 1], q[m, 0]]
    dtm = np.nan_to_num(dtm, nan=0.0)
    for i, o in enumerate(out):
        g = dtm[I[i]:I[i + 1]].copy(); s = dsm[I[i]:I[i + 1]]; m = (o["bridge"] | (o["level"] > 0)) & ~np.isnan(s); y = g.copy()
        if m.any():
            y[m] = np.maximum(s[m], g[m]); y[m] = nd.median_filter(y, 5, mode="nearest")[m]
        if o["tunnel"].any() and not o["tunnel"].all():
            k = np.arange(len(y)); y = np.interp(k, k[~o["tunnel"]], y[~o["tunnel"]])
        o["y"] = nd.gaussian_filter1d(y, 1.0, mode="nearest").astype(np.float32) if len(y) > 3 else y.astype(np.float32); o["ground"] = g.astype(np.float32); o["xz"] = o["xz"].astype(np.float64)
    pickle.dump(out, open(RAW / "roads.pkl", "wb"), protocol=5); print("done", len(out), time.time() - t)
if __name__ == "__main__": main()
