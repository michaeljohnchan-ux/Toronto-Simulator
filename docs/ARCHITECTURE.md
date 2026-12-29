# Toronto Simulator: engine contract

A photoreal, explorable, data-driven Toronto in the browser. Three.js r188 **WebGLRenderer / WebGL2 / GLSL** (not WebGPU/TSL), plain ES modules, Vite.
The bar is "looks like a photograph / AAA open-world game", at street level **and** from the air, day and night.
It must hold 60 fps at 1080p on a mid-range GPU (RTX 3060 / M2) at `high`.

## World

* Metres. Origin = CN Tower. **+x east, +z SOUTH, +y up.** `y = 0` is Lake Ontario's surface. True (UTM) north: Toronto's street grid is rotated about 17° (streets "north" run toward roughly x-, z- : Yonge runs about 343° true).
* Tiles are 1024 m: `tx = floor(x/1024)`, `tz = floor(z/1024)`. The map (`RANGE` in core/util.js) is tx −2..2, tz −4..0: Bathurst to the Don, Yorkville to the inner harbour, 5.1 km square. The last ~250 m on each side lie in mist, and walking on into it brings you back (core/edge.js, player/edge.js). The city used to reach Pickering and Brampton; `pipeline/crop_map.py` cut it down.
* Geometry vertices must be relative to a nearby origin (tile corner or object), never raw world floats of 20 km.
* Handy local coords: CN Tower 0,0 · Union Station (515,−314) · Nathan Phillips Sq (265,−1109) · Yonge & Dundas (491,−1513) · Rogers Centre (−170,133) · ROM (−679,−2779) · Distillery (2198,−902). Use `llToLocal(lon,lat)` (core/util.js) or `ll_to_local` (pipeline/common.py) for anything else.

## Raw data (already downloaded; read with `pipeline/common.py`)

`from common import *` in a script under `pipeline/`, run as `cd pipeline && python3 build_x.py`.
* `raster('dsm'|'dtm', x0,z0,x1,z1)`: **real 1 m lidar** (NRCan HRDEM). DSM = roofs + tree crowns, DTM = bare earth. Local y metres, NaN over open lake. DSM−DTM gives true building heights, roof shapes, tree heights, bridge decks. Use it: it is why this can look real.
* `overture('building'|'building_part'|'segment'|'place'|'infrastructure'|'land'|'land_use'|'water'|'address'|'division_area', columns, bounds)`: Overture Maps 2026-12 (mostly OSM). `infrastructure` holds real street_lamp, traffic_signals, fire_hydrant, bench, bus_stop, waste_basket, bicycle_parking, fence, power_tower, pier, manhole...; `land` holds individual trees; `source_tags` keeps raw OSM tags. Geometry = WKB lon/lat → `wkb_to_local()`.
* `roads(bounds, subtype)`: shared 3D road/rail/path network with names, class, width, lanes, oneway, bridge/tunnel flags and lidar deck heights. Use this one so every module agrees. Pass `bounds` where you can.
* `RAW/opendata/<package>/`: City of Toronto Open Data (surveyed road edges, sidewalk polygons, poles, street trees with species, 3D massing 2026, TTC GTFS, street furniture, heritage register, neighbourhoods, billboards; fetched by `fetch_opendata.py`). Licence: Open Government Licence - Toronto.
* `wait_for_memory(gb)`: call before anything that needs more than 1.5 GB. The box has 15 GB for everyone and has already run out once.
* `write_gz(path, pack_arrays(meta, arrays))` ↔ `ctx.loadPack('data/...bin')`: compact binary (typed arrays, quantise!). Output goes in `public/data/<module>/`. Never commit raw data.

## Runtime

`src/core/` is the shared engine (lead-owned: tell the lead about bugs; only make small additive fixes). Each feature is a module: `src/modules/<name>/index.js`

```js
export const order = 50;                       // update order
export default async function create(ctx) {    // auto-discovered; a crash is isolated
  return { update(dt, ctx) {}, busy: false };  // busy=true while still loading (delays screenshots)
}
```

`ctx`: `THREE, renderer, scene, camera, engine, params, util, quality` (live), `env, terrain, heightAt(x,z), tiles, materials, assets, loadPack, loadBin, loadJSON, url, events, services, interact, collision, exclusions, ui (DOM root), canvas`.

* **ctx.materials.register(mat, {wet,snow,lights,shadows,fog})** MUST be called once on every lit material, after setting your own `onBeforeCompile`. The `lighting` module injects shadows, local lights, aerial perspective, rain wetness and snow there. Unlit/emissive things: pass `{lights:false, shadows:false}`. Custom `ShaderMaterial`s must apply fog themselves via `ctx.services.get('lighting')?.glslFog`.
* **ctx.env**: `time` (0–24), `date`, `sunDir`, `night` 0..1, `weather`, `wet`, `snow`, `rain`, `wind`, `season`; `env.uniforms` holds shared uniform objects (uTime, uSunDir, uNight, uWet, uSnow, uRain, uWind, uCamPos...): put the same objects in your shaders.
* **ctx.tiles.layer({name, lods:[{radius, load(tx,tz,signal,lod)}], unload(handle)})**: streaming. Await `ctx.terrain.load(tx,tz)` before using `heightAt` for geometry.
* **ctx.assets.pbr('brick_red')** → map/normal/ARM props; names in `public/textures/pbr/index.json` (placeholders now, real CC0 scans replace them under the same names; `metres` = tile size).
* **createFacade(ctx, opts)** (src/materials/facade.js) glass/office/condo facade with night-lit interiors. **MeshBuilder** (src/core/meshbuilder.js) merges geometry per material, metric UVs.
* **ctx.collision.addSolids(key,[{poly,y0,y1}]) / addFloors(key,[{poly,y|yAt}])**, **ctx.interact.add({...})**, **ctx.exclusions.has(kind,x,z)** (skip generic content where a landmark stands; kinds building, tree, furniture, sign, ground).
* **Services** (`ctx.services.provide/get/when`). Agreed names:

| service | owner | API |
|---|---|---|
| `lighting` | lighting | `addLight({x,y,z,color,intensity,range,dir?,cone?,nightOnly?}) → handle{remove(),set({...})}`, `addLights(key, Float32Array/array)`, `removeKey(key)`, `glslFog` (string: `vec3 applyFog(vec3 c, vec3 worldPos)`), `uniforms` |
| `sky` | sky | `setWeather(name)` ('changeable' = drifts by itself with the month), `auto`, `skyColorAt(dir)`, `exposure` |
| `roads` | traffic | `nearest(x,z) → {name,cls,dist,x,z,heading}`, `signalState(id)`, `vehiclesNear(x,z,r)`, lane graph |
| `structures` | structures | `deckAt(x,z,yRef) → y|null` walkable/drivable deck height |
| `buildings` | buildings | `at(x,z) → {id,height,name,...}|null`, `raycast(origin,dir,max)` |
| `transit` | transit | `vehicles`, `board(id)`, `stops` |
| `player` | player | `mode` ('walk','fly','drive','ride'), `position`, `setMode`, `teleport(x,z,yaw,y?)`, `attach(obj)`, `isOutside` |
| `places` | storefronts | `search(q) → [{name,cat,x,z}]`, `near(x,z,r)` |
| `ui` | ui | `toast(text)`, `prompt`, `openPanel` |
| `audio` | audio | `play(name,{x,y,z,gain})` |

  Always tolerate a missing service (modules load in any order and may be skipped).
* Events: `quality`, `resize`, `teleport`, `loaded`, `load`, `mode`, `weather`.

## Landmarks

Test one file alone with `--query "lm=<slug>"`. One file per landmark (or small cluster) in `src/landmarks/<slug>.js`; the header of `src/modules/landmarks/index.js` documents the export shape. `footprint` hides generic buildings under it. Look up the real footprint, orientation and height from Overture + lidar (don't guess), then model bespoke, recognisable detail with MeshBuilder: true proportions, facade rhythm, signature materials, entrances at street level, roof, night lighting. Budget ≤ 60k triangles near, ≤ 2k far, few materials.

## Budgets at `high`

| module | draw calls | triangles | shipped data |
|---|---|---|---|
| ground | 120 | 1.0 M | 40 MB |
| buildings | 250 | 1.5 M | 45 MB |
| structures | 60 | 0.3 M | 5 MB |
| vegetation | 80 | 1.2 M | 10 MB |
| storefronts / signage | 80 | 0.3 M | 5 MB |
| furniture | 80 | 0.4 M | 5 MB |
| traffic + transit | 120 | 0.8 M | 8 MB |
| people | 40 | 0.6 M | 8 MB |
| landmarks | 200 | 0.8 M | 0 |
| water / sky / weather | 20 | 0.2 M | 8 MB |

Instancing and merging, not many meshes. Heavy CPU work goes in a Web Worker (`new Worker(new URL('./w.js', import.meta.url), {type:'module'})`), and no frame may stall > 8 ms while streaming. No per-frame allocations in hot loops. Dispose what you unload. Respect `ctx.quality`.

## Working together

* The dev server runs at http://127.0.0.1:5173 (no HMR; every page load gets the current files, including new public/data). If it is down (container restart), run `tools/serve.sh`; never kill it.
* Look at your work: `node tools/shot.mjs --name <you> --only sky,ground,<yours> --cam "x,y,z,yaw,pitch" [--cam ...] [--time 21] [--weather rain] [--q high]`, then Read `.shots/<name>_0.png`. It is a software renderer shared by about 20 agents on 4 cores: use `--only`, keep to 960x540 or smaller, batch several `--cam`s in one run, and run it when you have something to judge. fps numbers there mean nothing; watch `calls` and `tris`.
* Judge images hard against what the real place looks like. Iterate until a Torontonian would recognise it and a stranger would call it realistic. Fix what is wrong, not just what is easy.
* Only write inside your own directories (`src/modules/<yours>`, `pipeline/build_<yours>.py`, `public/data/<yours>`, `public/models/<yours>`). Others are editing at the same time. **No git commands that change state**: the lead commits. New npm package? `flock /tmp/claude-0/s/782012760130/scratchpad/npm.lock npm i <pkg> --legacy-peer-deps`, and only if it earns its weight.
* Need another module's owner? Addresses for SendMessage are in `/tmp/claude-0/s/782012760130/scratchpad/agents.txt`. Only for interface questions; keep it to a few lines.
* Machine etiquette: 4 cores and 15 GB are shared. At most 2 worker processes and 3 GB in total per agent, stream tile by tile, keep each command under about a minute, or run it in the background and carry on.
* Third-party assets: only CC0 / CC-BY / ODbL / MIT / OGL style licences. Record every one in `docs/credits/<module>.json` as `[{"what","source","url","licence","author"}]`. No real company's logo artwork: names set in type are fine.
* Everything ships as static files with relative URLs and must work offline from the server: no runtime calls to other hosts.

## Finishing (added by the lead)

Usage comes in 5-hour windows shared by all agents, and both earlier runs were cut off with nothing finished. So:

1. **Land v1 first.** Within your first few steps, get a complete, plain version of your module on screen for the core tiles, and verify it with one screenshot. Then improve it in small steps that each leave it working.
2. **Then stop.** When v1 plus the most visible improvements are in, finish with a short report (what works, checks you ran and their results, what is missing). The lead will come back with specific critique. Don't polish open-endedly.
3. Spend little on orientation: your own context is intact, so continue from it. Write large files in one go, and print short outputs.
4. New modules and landmark files now appear on the next page load; no `touch` is needed.
5. Screenshots are the scarcest resource (4 cores). Take one at a time, always with `--only` naming the few modules you need, wait for it, and look at it. Never queue several or leave them running in the background while you work.
