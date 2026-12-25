# Building tiles (contract between `buildings-data` pipeline and the `buildings` renderer)

`public/data/buildings/<tx>_<tz>.bin` = `pack_arrays(meta, arrays)`. A building belongs to the tile of its centroid. Outer ring CCW in (x,z) seen from above with z down, no repeated last point.

meta: `{n, names:{index:name,...}}`
| array | type | meaning |
|---|---|---|
| id | u32 n | fnv1a(Overture id) |
| ring0 | u32 n+1 | first ring index per building (first ring = outer, rest = courtyards) |
| vert0 | u32 rings+1 | first vertex index per ring |
| xz | u16 2·verts | (local − tile corner + 256 m) × 40  (2.5 cm) |
| base | i16 n | ground y at the LOWEST footprint corner, 5 cm units |
| min | u16 n | bottom of this volume above base (parts / overhangs), 5 cm |
| h | u16 n | eaves or flat-roof height above base, 5 cm |
| rh | u16 n | roof rise above h, 5 cm (0 = flat) |
| rt | u8 n | roof type: 0 flat 1 gabled 2 hipped 3 pyramidal 4 mansard 5 dome 6 skillion 7 gambrel 8 barrel |
| rd | u8 n | ridge direction, 0..255 = 0..180° (atan2(dz,dx)) |
| style | u8 n | facade style, see below |
| wall, roof | u8 3n | sRGB colours (real where OSM has them, else plausible per style and neighbourhood) |
| fl | u8 n | storeys |
| flags | u16 n | 1 = is a part of / stacked on another volume, 2 = retail ground floor, 4 = rooftop mechanical box, 8 = heritage, 16 = has balconies, 32 = porch, 64 = garage door, 128 = party wall building (row/semi) |
| front | u8 n | outward azimuth of the street-facing side, 0..255 = 0..360° (atan2(dz,dx)) |

styles: 0 generic, 1 glass office tower, 2 modernist black steel/glass, 3 concrete/stone office, 4 glass condo with balconies, 5 concrete slab apartment (60s-70s, balconies), 6 brick mid-rise, 7 Victorian bay-and-gable brick, 8 Edwardian foursquare/semi brick, 9 post-war bungalow, 10 suburban detached, 11 main-street brick shopfront (2-4 storeys), 12 brick-and-beam warehouse/loft, 13 big-box/retail, 14 industrial shed, 15 school/institutional, 16 church, 17 garage/outbuilding, 18 gothic/stone collegiate, 19 modern townhouse, 20 parking structure, 21 construction, 22 canopy/roof only

`public/data/buildings/far/<bx>_<bz>.bin`: 4×4-tile blocks (bx = floor(tx/4)), same arrays, only volumes worth seeing from > 3 km, simplified footprints (min-area rectangles or ≤ 8 vertices), flat roofs.

## Clarifications (data side; all compatible with the table above)

* Winding: outer rings have `sum(x_i*z_{i+1} - x_{i+1}*z_i) > 0` (same as `MeshBuilder.ccw`), courtyard rings `< 0`. So for an edge a→b the outward wall normal is `(dz, -dx)/len` for every ring.
* `h`, `rh`, `min` are all measured from `base`: a volume spans `base+min … base+h`, its roof rises to `base+h+rh`. `fl` counts the storeys of this volume only, i.e. between `min` and `h`.
* `rt = 6` (skillion / one half of a semi's gable): `rd` is the DOWNHILL azimuth over the full circle, 0..255 = 0..360° (atan2(dz,dx)); the high edge is on the other side, at `h+rh`. For every other type `rd` is the ridge direction 0..180°.
* `rt = 4` mansard: steep slope over about the outer 1.2 m, then flat at `h+rh`. `rt = 1` with `rd` across a party wall simply continues into the neighbour, so rows keep one roof.
* Volumes of one building share the same `id` and are consecutive: the ground volume first, stacked ones after it (flag 1, `min` = roof of what they stand on). Flag 4 volumes are rooftop mechanical penthouses / lift overruns.
* `front` of a stacked volume is copied from the ground volume. Where the building fronts a lane or nothing at all it is the longest side.
* `far` blocks: `xz` = (local − block corner + 256 m) × 65536/4608 (7 cm steps), so a whole 4096 m block fits; everything else as above.
* Style 22 with flag 32 = the roof of an open front porch (posts, no walls). Style 17 with flag 64 = garage.
* Buildings the City's 2026 massing has and Overture lacks (many lane garages, new towers) have ids hashed from `gcc:<id>` / `cp:<x>:<z>`.
* Party walls (flag 128): the walls shared with a neighbour are the edges that coincide (≤ 0.35 m) with an edge of another volume in this or a neighbouring tile; they carry no windows.
