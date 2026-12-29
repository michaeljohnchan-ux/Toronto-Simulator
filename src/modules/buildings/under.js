// Streets that pass below a building: tile.under = Map(volume index -> [[ax, az, bx, bz, half width], ...]) in tile coordinates.
import { TILE } from './consts.js';
import * as P from './poly.js';
const CLEAR = 2.2, WALK = 2.2; // least height from the road to the foot of the wall; pavement beside the kerb

/** segments of a traffic tile in the coordinates of tile tx,tz: [ax, az, ay, bx, bz, by, half width] */
function segments(d, dx, dz, out) {
  const u = (a, k) => { const o = new Float32Array(a.length); let v = 0; for (let i = 0; i < a.length; i++) { v = (v + a[i]) << 16 >> 16; o[i] = v * k; } return o; }, X = u(d.px, 0.05), Z = u(d.pz, 0.05), Y = u(d.py, 0.02); let o = 0;
  for (let i = 0; i < d.ep.length; i++) { const n = d.ep[i], hw = d.ew[i] * 0.05 + (d.ec[i] === 8 ? 0.6 : WALK); for (let k = o; k < o + n - 1; k++) out.push([X[k] + dx, Z[k] + dz, Y[k], X[k + 1] + dx, Z[k + 1] + dz, Y[k + 1], hw]); o += n; }
}
// Footbridges between buildings (PATH, hospitals, the Moore Park ravine) that the source data stands on the ground, right across a street: a point of the street below each. tools/test-walls.mjs static lists what is still in the way.
const OVER = [[701, -203], [425, -117], [628, -3], [580, -34], [677, 84], [867, 117], [845, 174], [1562, -201], [45, -1668], [701, -1779], [536, -3110], [476, -3596], [663, -321], [845, -357]];
/** lifts them off the street: 4.7 m of room, at least 2.8 m of bridge. One that would hang lower than 2.6 m is the slab of a rail underpass, which src/modules/structures builds: not drawn. t.skip is changed too */
export function lift(t) {
  const d = t.d; for (const [X, Z] of OVER) { const x = X - t.tx * TILE, z = Z - t.tz * TILE; if (x < -40 || z < -40 || x > TILE + 40 || z > TILE + 40) continue; const g = t.ground(x, z); if (g == null) continue;
    for (let i = 0; i < t.n; i++) { const b = t.bb, k = i * 4; if (d.min[i] || x < b[k] - 1 || x > b[k + 2] + 1 || z < b[k + 1] - 1 || z > b[k + 3] + 1) continue; const p = t.ring(i); if (Math.abs(P.area(p)) > 400 || ![[0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, c]) => P.inside(x + a, z + c, p))) continue;
      const base = d.base[i] * 0.05, top = base + d.h[i] * 0.05, foot = Math.min(g + 4.7, top - 2.8); if (foot < g + 2.6) { t.skip[i] = 1; for (const c of t.cells) { const q = c.indexOf(i); if (q >= 0) c.splice(q, 1); } } else d.min[i] = Math.round((foot - base) / 0.05); } }
}
/** t = Tile with terrain, load(tx, tz) -> traffic tile or null. Street data is only fetched when some wall foot is high above the ground. */
export async function under(t, load) {
  const d = t.d, cand = []; for (let i = 0; i < t.n; i++) { if (t.skip[i] || d.min[i] || d.style[i] === 22) continue; const p = t.ring(i), base = d.base[i] * 0.05; let low = false; for (let k = 0; k < p.length && !low; k++) { const a = p[k], b = p[(k + 1) % p.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) || 1; for (let j = 0; j < n && !low; j++) low = t.ground(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n) < base - CLEAR; } if (low) cand.push(i); }
  const M = t.under = new Map(); if (!cand.length) return; const segs = [], N = []; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) N.push(load(t.tx + a, t.tz + c).then(q => { if (q?.px) segments(q, a * TILE, c * TILE, segs); })); await Promise.all(N);
  for (const i of cand) { const p = t.ring(i), base = d.base[i] * 0.05, k = i * 4, b = t.bb, U = []; let hit = false;
    for (const [ax, az, ay, bx, bz, by, hw] of segs) { if (Math.max(ax, bx) + hw < b[k] || Math.min(ax, bx) - hw > b[k + 2] || Math.max(az, bz) + hw < b[k + 1] || Math.min(az, bz) - hw > b[k + 3]) continue;
      const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; const n = Math.ceil(L), ok = (f) => { const x = ax + (bx - ax) * f, z = az + (bz - az) * f, y = ay + (by - ay) * f, g = t.ground(x, z); return y < base - CLEAR && g < y + 1.5 && g > y - 2; };
      let f0 = -1, f1 = 0; for (let j = 0; j <= n; j++) if (ok(j / n)) { if (f0 < 0) f0 = j / n; f1 = j / n; } if (f0 < 0 || f1 <= f0) continue; const s = [ax + (bx - ax) * f0, az + (bz - az) * f0, ax + (bx - ax) * f1, az + (bz - az) * f1, hw]; U.push(s);
      for (let j = 0; j <= n && !hit; j++) { const f = f0 + (f1 - f0) * j / n; hit = P.inside(ax + (bx - ax) * f, az + (bz - az) * f, p); } }
    if (hit) M.set(i, U); }
}
