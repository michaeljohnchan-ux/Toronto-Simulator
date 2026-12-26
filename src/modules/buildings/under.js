// Streets that pass below a building: tile.under = Map(volume index -> [[ax, az, bx, bz, half width], ...]) in tile coordinates.
import { TILE } from './consts.js';
import * as P from './poly.js';
const CLEAR = 2.2, WALK = 2.2; // least height from the road to the foot of the wall; pavement beside the kerb

/** segments of a traffic tile in the coordinates of tile tx,tz: [ax, az, ay, bx, bz, by, half width] */
function segments(d, dx, dz, out) {
  const u = (a, k) => { const o = new Float32Array(a.length); let v = 0; for (let i = 0; i < a.length; i++) { v = (v + a[i]) << 16 >> 16; o[i] = v * k; } return o; }, X = u(d.px, 0.05), Z = u(d.pz, 0.05), Y = u(d.py, 0.02); let o = 0;
  for (let i = 0; i < d.ep.length; i++) { const n = d.ep[i], hw = d.ew[i] * 0.05 + (d.ec[i] === 8 ? 0.6 : WALK); for (let k = o; k < o + n - 1; k++) out.push([X[k] + dx, Z[k] + dz, Y[k], X[k + 1] + dx, Z[k + 1] + dz, Y[k + 1], hw]); o += n; }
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
