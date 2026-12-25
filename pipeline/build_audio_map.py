"""City-wide acoustic map for the audio module -> public/audio/map.bin (64 m grid + point lists).

Road noise is a real propagation sum over the whole road network (energy per metre by class, 1/r^2 spreading, air + building
excess attenuation); canopy, building mass and lake distance come from the lidar; shops from Overture places; accessible
crossing signals from Toronto Open Data 'Traffic Signals Tabular' (AUDIBLEPEDSIGNAL / APS_OPERATION).
"""
import json, pickle, time, urllib.request
import numpy as np, shapely
from scipy import ndimage as nd, signal as sg
from common import *

C, F = 64, 8                                    # output cell, working cell
X0, Z0 = TX0 * TILE, TZ0 * TILE; W, H = (TX1 - TX0 + 1) * TILE // C, (TZ1 - TZ0 + 1) * TILE // C
CACHE = Path(os.environ.get("TOSIM_AUDIO", "/tmp/claude-0/s/782012760130/scratchpad/audio")) / "od"
SIGNALS = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/datastore_search?resource_id=139e5357-0caf-4c9a-a6be-ce94d38bcfeb&limit=5000"
# daytime Leq dB(A) at 10 m from one carriageway line
LEQ = {"motorway": 76.5, "trunk": 74, "primary": 70, "secondary": 68.5, "tertiary": 63, "residential": 53, "unclassified": 56, "living_street": 48, "service": 45}


def down(a, k, f=np.mean): h, w = a.shape; return f(a.reshape(h // k, k, w // k, k), axis=(1, 3))


def main():
    t0 = time.time(); log = lambda *a: print(*a, round(time.time() - t0, 1), flush=True)
    R = roads(); log("roads", len(R)); E = {k: np.zeros((H, W)) for k in ("road", "hwy")}; elev, tram, rail, tracks = [], [], [], {}
    for r in R:
        p = r["xz"]; L = np.hypot(*np.diff(p, axis=0).T)
        if r["subtype"] == "road" and r["cls"] in LEQ:
            if r["tunnel"].mean() > .5 or len(L) == 0: continue
            hw = r["cls"] in ("motorway", "trunk") and r["sub"] != "link"; e = 10 ** ((LEQ[r["cls"]] - (5 if r["sub"] == "link" else 0) - (8 if r["sub"] in ("driveway", "parking_aisle", "alley") else 0)) / 10) * 10 / np.pi
            m = (p[1:] + p[:-1]) / 2; i = ((m[:, 0] - X0) / C).astype(int); j = ((m[:, 1] - Z0) / C).astype(int); k = (i >= 0) & (i < W) & (j >= 0) & (j < H); np.add.at(E["hwy" if hw else "road"], (j[k], i[k]), e * L[k])
            h = r["y"] - r["ground"]
            if hw and (h > 4.5).mean() > .3 and L.sum() > 60:
                q = np.unique(np.r_[0:len(p):4, len(p) - 1]); elev.append(np.column_stack([p[q], r["ground"][q], r["y"][q]]))
        elif r["subtype"] == "rail":
            if r["cls"] == "tram" or (r["cls"] == "light_rail"):
                for c, at in r["conn"]: d = np.r_[0, np.cumsum(L)]; s = at * d[-1]; tracks.setdefault(c, []).append((np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1]), 0 < at < 1))
            elif r["cls"] == "standard_gauge" and r["tunnel"].mean() < .5 and L.sum() > 40: rail.append(p[::25])
    # propagation kernel (32 m effective source spread inside a cell)
    k = np.arange(-60, 61) * C; r2 = k[:, None] ** 2.0 + k[None] ** 2.0; r = np.sqrt(r2); ker = 1 / (r2 + 15 ** 2) * 10 ** (-(.004 * r + 8 * (1 - np.exp(-r / 260))) / 10); ker[60, 60] = np.mean([1 / (x * x + z * z + 15 ** 2) for x in np.linspace(-32, 32, 17) for z in np.linspace(-32, 32, 17)])
    lev = {}
    for n, e in E.items(): lev[n] = 10 * np.log10(np.maximum(sg.fftconvolve(e, ker, mode="same"), 1)); log(n, np.percentile(lev[n], [5, 50, 95]).round(1))
    # lidar: 8 m samples of canopy, building mass, lake
    hs, ws = (TZ1 - TZ0 + 1) * TILE // F, (TX1 - TX0 + 1) * TILE // F; hag = np.zeros((hs, ws), np.float32); lake = np.zeros((hs, ws), bool); n = TILE // F
    for tz in range(TZ0, TZ1 + 1):
        for tx in range(TX0, TX1 + 1):
            a, b = (RAW / q / f"{tx}_{tz}.npy" for q in ("dsm", "dtm")); s = np.s_[(tz - TZ0) * n:(tz - TZ0 + 1) * n, (tx - TX0) * n:(tx - TX0 + 1) * n]
            if not b.exists(): lake[s] = tz >= -3; continue
            u = np.asarray(np.load(a, mmap_mode="r")[4::F, 4::F]).astype(np.float32); v = np.asarray(np.load(b, mmap_mode="r")[4::F, 4::F]).astype(np.float32); bad = (v == -32768); y = v * .02 - LAKE_ELEV + 300; lake[s] = bad | (y < .35); hag[s] = np.where(bad | (u == -32768), 0, (u - v) * .02)
    lab, m = nd.label(nd.binary_opening(lake, iterations=2)); big = np.argmax(np.bincount(lab.ravel())[1:]) + 1; lake = lab == big; log("lidar; lake km2", lake.sum() * F * F / 1e6)
    B = overture("building", ["bbox"])["bbox"].to_pylist(); bb = np.array([[b["xmin"], b["ymin"], b["xmax"], b["ymax"]] for b in B]); cx, cz = ll_to_local((bb[:, 0] + bb[:, 2]) / 2, (bb[:, 1] + bb[:, 3]) / 2); hw = (bb[:, 2] - bb[:, 0]) * 80400 / 2 * .86; hh = (bb[:, 3] - bb[:, 1]) * 111100 / 2 * .86; bm = np.zeros((hs, ws), bool)
    for a, b, c, d in np.column_stack([(cx - hw - X0) / F, (cx + hw - X0) / F + 1, (cz - hh - Z0) / F, (cz + hh - Z0) / F + 1]).clip(0).astype(int): bm[c:d, a:b] = True
    log("buildings", len(B)); q = C // F; canopy = down(((hag > 3) & ~bm).astype(np.float32), q); mass = down(np.where(bm, np.clip(hag, 0, 300), 0), q); canopy, mass = nd.gaussian_filter(canopy, .6), nd.gaussian_filter(mass, 1.0)
    sd = nd.distance_transform_edt(~lake) * F - nd.distance_transform_edt(lake) * F; sd = down(sd, q)
    def near(ty, classes, maxd):
        t = overture(ty, ["geometry", "class"]); t = t.filter([c in classes for c in t["class"].to_pylist()]); g = shapely.segmentize(wkb_to_local(t["geometry"].to_pylist()), 10); p = shapely.get_coordinates(g); m = np.ones((hs, ws), bool); i, j = ((p[:, 0] - X0) / F).astype(int), ((p[:, 1] - Z0) / F).astype(int); k = (i >= 0) & (i < ws) & (j >= 0) & (j < hs); m[j[k], i[k]] = False; return down(np.minimum(nd.distance_transform_edt(m) * F, maxd), q)
    beach = near("land", ("beach", "sand", "shingle"), 400); beach[sd > 400] = 400; brook = near("water", ("stream", "river", "waterfall"), 250); log("water")
    P = overture("place", ["geometry", "basic_category", "confidence"]); pg = wkb_to_local(P["geometry"].to_pylist()); px, pz = shapely.get_x(pg), shapely.get_y(pg); cat = np.array([str(c) for c in P["basic_category"].to_pylist()]); busy = np.array([any(w in c for w in ("restaurant", "cafe", "coffee", "bar", "shop", "store", "food", "entertain", "theat", "mall", "market", "attraction", "music", "bakery", "pub", "stadium")) for c in cat]); g = np.zeros((H, W)); i, j = ((px - X0) / C).astype(int), ((pz - Z0) / C).astype(int); k = (i >= 0) & (i < W) & (j >= 0) & (j < H) & busy; np.add.at(g, (j[k], i[k]), 1); shops = nd.gaussian_filter(g, 1.1); log("shops max", shops.max())
    # point lists
    CACHE.mkdir(parents=True, exist_ok=True); f = CACHE / "signals.json"
    if not f.exists(): f.write_bytes(urllib.request.urlopen(SIGNALS, timeout=60).read())
    A = []
    for s in json.loads(f.read_text())["result"]["records"]:
        if s["AUDIBLEPEDSIGNAL"] in (1, -1): lon, lat = json.loads(s["geometry"])["coordinates"]; x, z = ll_to_local(lon, lat); A.append((float(x), float(z), 1 if s["APS_OPERATION"] == "Fixed Time" else 0))
    A = np.array(A); J = np.array([np.mean([(a, b) for a, b, _ in v], 0) for v in tracks.values() if len(v) >= 3 or (len(v) == 2 and any(t for *_, t in v))]); keep = []
    for p in J:
        if all(np.hypot(*(p - q)) > 9 for q in keep): keep.append(p)
    J = np.array(keep); RL = np.concatenate(rail); _, u = np.unique((RL / 150).astype(int), axis=0, return_index=True); RL = RL[u]; log("aps", len(A), "tram junctions", len(J), "rail", len(RL), "elevated", len(elev))
    EV = np.concatenate([np.vstack([e, [[32000, 32000, 0, 0]]]) for e in elev]); i16 = lambda a: np.round(a).clip(-32700, 32700).astype(np.int16)
    q8 = lambda a: np.diff(np.round(a).clip(0, 255).astype(np.int16), axis=1, prepend=0).astype(np.uint8)          # row deltas mod 256
    grids = dict(road=q8(lev["road"] * 2), hwy=q8(lev["hwy"] * 2), canopy=q8(canopy * 100), mass=q8(np.sqrt(mass) * 24), shore=q8(128 + sd / 8), beach=q8(beach / 2), brook=q8(brook), shops=q8(60 * np.log1p(shops)))
    meta = dict(x0=X0, z0=Z0, cell=C, w=W, h=H, scale=dict(road=.5, hwy=.5, canopy=.01, mass="(v/24)^2", shore="(v-128)*8", beach=2, brook=1, shops="exp(v/60)-1"))
    write_gz(ROOT / "public" / "audio" / "map.bin", pack_arrays(meta, {**grids, "aps": i16(A * [1, 1, 1]).ravel(), "junction": i16(J).ravel(), "rail": i16(RL).ravel(), "elev": i16(EV).ravel()}))
    log("size", (ROOT / "public/audio/map.bin").stat().st_size)
    for n, x, z in [("Yonge-Dundas", 491, -1513), ("Union", 515, -314), ("CN Tower", 0, 0), ("ROM", -679, -2779), ("Casa Loma", -1886, -3900), ("Distillery", 2198, -902), ("Billy Bishop", -691, 1576), ("Princes Gates", -1952, 1045)]:
        a, b = int((z - Z0) / C), int((x - X0) / C); print(f"{n:14s} road {lev['road'][a, b]:.0f} hwy {lev['hwy'][a, b]:.0f} canopy {canopy[a, b]:.2f} mass {mass[a, b]:.1f} shore {sd[a, b]:.0f} beach {beach[a, b]:.0f} brook {brook[a, b]:.0f} shops {shops[a, b]:.1f}")
if __name__ == "__main__": main()
