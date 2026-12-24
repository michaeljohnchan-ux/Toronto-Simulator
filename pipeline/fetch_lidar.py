"""NRCan HRDEM 1 m mosaic (Open Government Licence - Canada) -> raw/{dsm,dtm}/tx_tz.npy, int16, 2 cm steps, offset 300 m."""
import os, sys
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_CACHEMAX="256")
os.environ.setdefault("CURL_CA_BUNDLE", "/root/.ccr/ca-bundle.crt")
from concurrent.futures import ProcessPoolExecutor
import numpy as np, rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from common import *
U = "/vsicurl/https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/8_2-mosaic-1m-%s.tif"
_o = {}
def one(a):
    k, tx, tz = a
    p = RAW / k / f"{tx}_{tz}.npy"
    if p.exists(): return 0
    for attempt in range(4):
        try:
            if k not in _o: _o[k] = rasterio.open(U % k)
            with WarpedVRT(_o[k], crs="EPSG:26917", resampling=Resampling.bilinear, nodata=-32767,
                           transform=from_origin(E0 + tx * TILE, N0 - tz * TILE, 1, 1), width=TILE, height=TILE) as v:
                m = v.read(1).astype(np.float32)
            bad = ~(m > -1000)
            q = np.clip(np.round((m - 300) / 0.02), -32767, 32767).astype(np.int16)
            q[bad] = -32768
            np.save(str(p) + ".tmp.npy", q); os.replace(str(p) + ".tmp.npy", p)
            return 1
        except Exception as e:
            _o.pop(k, None); err = e
    print("FAIL", a, err, flush=True); return -1
if __name__ == "__main__":
    for k in ("dsm", "dtm"): (RAW / k).mkdir(parents=True, exist_ok=True)
    jobs = [(k, x, z) for x in range(TX0, TX1 + 1) for z in range(TZ0, TZ1 + 1) for k in ("dtm", "dsm")]
    jobs.sort(key=lambda j: j[1] ** 2 + j[2] ** 2)
    with ProcessPoolExecutor(12) as ex:
        for i, r in enumerate(ex.map(one, jobs)):
            if i % 200 == 0: print(i, len(jobs), flush=True)
    print("done")
