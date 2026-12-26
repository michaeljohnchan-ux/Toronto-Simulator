"""Overture Maps (ODbL / CDLA-Permissive) Toronto extract -> raw/overture/<type>.parquet"""
import os, sys, pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq
from concurrent.futures import ThreadPoolExecutor
from common import *
REL = "overturemaps-us-west-2/release/2026-12-16.0"
S = fs.S3FileSystem(anonymous=True, region="us-west-2", tls_ca_file_path=os.environ.get("CURL_CA_BUNDLE", "/root/.ccr/ca-bundle.crt"),
                    proxy_options=os.environ.get("HTTPS_PROXY"))
L = {"segment": "transportation", "connector": "transportation", "place": "places", "infrastructure": "base", "land": "base",
     "land_use": "base", "water": "base", "building_part": "buildings", "building": "buildings", "division_area": "divisions", "address": "addresses"}
b = bbox_ll()
def go(t):
    out = RAW / "overture" / f"{t}.parquet"
    if out.exists(): return
    d = ds.dataset(f"{REL}/theme={L[t]}/type={t}", filesystem=S, format="parquet")
    f = ((pc.field("bbox", "xmax") >= b[0]) & (pc.field("bbox", "xmin") <= b[2]) & (pc.field("bbox", "ymax") >= b[1]) & (pc.field("bbox", "ymin") <= b[3]))
    T = d.to_table(filter=f)
    pq.write_table(T, str(out) + ".tmp"); os.replace(str(out) + ".tmp", out)
    print(t, T.num_rows, flush=True)
(RAW / "overture").mkdir(parents=True, exist_ok=True)
with ThreadPoolExecutor(4) as ex: list(ex.map(go, sys.argv[1:] or L))
