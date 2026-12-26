"""City of Toronto Open Data (Open Government Licence - Toronto) -> RAW/opendata/<package>/<file>. python3 fetch_opendata.py [package...]; --list shows resources."""
import json, os, re, sys, urllib.parse, urllib.request
from common import RAW
B = "https://ckan0.cf.opendata.inter.prod-toronto.ca"; UA = {"User-Agent": "TorontoSimulatorAssetFetcher/1.0"}
PK = ["topographic-mapping-edge-of-road", "topographic-mapping-physical-area-of-sidewalks", "topographic-mapping-physical-location-of-trees", "topographic-mapping-poles", "topographic-mapping-treed-area",
      "topographic-mapping-impermeable-surface", "topographic-mapping-physical-area-of-parking-lots", "topographic-mapping-railway", "3d-massing", "street-tree-data", "heritage-register", "neighbourhoods", "public-art-and-monuments",
      "street-furniture-bench", "street-furniture-bicycle-parking", "street-furniture-litter-receptacle", "street-furniture-transit-shelter", "street-furniture-information-pillar-wayfinding-structure", "street-furniture-poster-structure",
      "street-furniture-publication-structure", "bicycle-post-and-ring-locations", "signs-third-party-sign-inventory", "merged-gtfs-ttc-routes-and-schedules", "ttc-subway-shapefiles", "cafeto-curb-lane-parklet-cafe-locations"]
def res(p):
    with urllib.request.urlopen(urllib.request.Request(f"{B}/api/3/action/package_show?id={p}", headers=UA), timeout=60) as r: return json.load(r)["result"]["resources"]
def pick(rs):
    """one file per theme: prefer WGS84 geopackage/shapefile/geojson/zip, then csv; skip duplicates in other projections"""
    def score(r):
        n, f = (r["name"] or "").lower(), (r["format"] or "").lower(); return (("2952" in n) * 5, {"gpkg": 0, "geojson": 1, "shp": 2, "zip": 1, "csv": 4}.get(f, 9))
    ok = [r for r in rs if (r["format"] or "").lower() in ("gpkg", "geojson", "shp", "zip", "csv")]; g = {}
    for r in sorted(ok, key=score): g.setdefault(re.sub(r"( - )?(4326|2952|wgs84|mtm3)|\.(\w+)$", "", (r["name"] or "").lower()).strip(), r)
    return list(g.values())
if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--list"] or PK
    for p in a:
        try:
            rs = res(p)
            if "--list" in sys.argv:
                print("##", p); [print("   ", r["name"], r["format"], r.get("size"), (r.get("last_modified") or "")[:10]) for r in rs]; continue
            for r in pick(rs):
                ext = (r["format"] or "").lower(); n = re.sub(r"[^A-Za-z0-9._-]+", "_", r["name"]); n = n if n.lower().endswith((".zip", ".csv", ".gpkg", ".geojson")) else n + "." + ("zip" if ext in ("shp", "zip") else ext)
                d = RAW / "opendata" / p; f = d / os.path.basename(n); d.mkdir(parents=True, exist_ok=True)
                if f.exists(): continue
                u = r["url"]
                if not u.startswith(B): print("skip foreign host", u); continue
                with urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(u, safe=":/?=&%"), headers=UA), timeout=600) as h, open(str(f) + ".part", "wb") as o:
                    while (c := h.read(1 << 20)): o.write(c)
                os.replace(str(f) + ".part", f); print(p, f.name, f.stat().st_size // 1024, "KB", flush=True)
        except Exception as e: print("FAIL", p, e, flush=True)
    print("done")
