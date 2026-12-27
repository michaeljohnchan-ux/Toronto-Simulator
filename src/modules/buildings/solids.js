// What you bump into: the walls of a tile as vertical prisms, and the relief (porches, steps, bay windows, columns) of a cell. Pure functions, run in the worker and in tools/test-walls.mjs.
import * as P from './poly.js';

/** every volume of the tile -> {start, xz, y0, y1, un, seg}: rings in tile metres, world heights; un[i] = 1 + first street of `seg` (ax, az, bx, bz, half width) that runs through below it, 0 = none */
export function tileSolids(t) {
  const d = t.d, start = [0], xz = [], y0 = [], y1 = [], un = [], seg = []; const put = (p, a, b, u = 0) => { for (const q of p) xz.push(q[0], q[1]); start.push(xz.length / 2); y0.push(a); y1.push(b); un.push(u); };
  for (let i = 0; i < t.n; i++) {
    if (t.skip[i]) continue; const p = P.clean(t.ring(i)); if (p.length < 3) continue; const base = d.base[i] * 0.05, top = base + Math.max(2.2, d.h[i] * 0.05); if (d.style[i] === 22) { put(p, top - 0.35, top); continue; }      // a canopy: only its roof (on a slope the high end can be at head height), the posts come with the relief
    let v0 = d.min[i] * 0.05; if (v0 > top - base - 0.3) v0 = 0;
    if (v0) { put(p, base + v0, top); continue; } const U = t.under?.get(i), n = p.length;
    if (!U) { let foot = base - 2; for (let k = 0; k < n; k++) { const a = p[k], b = p[(k + 1) % n], m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) || 1; for (let j = 0; j < m; j++) { const g = t.ground(a[0] + (b[0] - a[0]) * j / m, a[1] + (b[1] - a[1]) * j / m); if (g != null && g - 1.2 < foot) foot = g - 1.2; } } put(p, foot, top); continue; }
    // a street runs through below: open over its width, the rest of the wall reaches down to the ground, with abutments along the street (Builder.footing)
    const s0 = seg.length / 5; for (const u of U) seg.push(...u); const s1 = seg.length / 5; put(p, base - 0.6, top, (s0 + 1) * 64 + Math.min(63, s1 - s0)); const thin = (ax, az, bx, bz, nx, nz) => { const g = Math.min(t.ground(ax, az), t.ground(bx, bz), t.ground((ax + bx) / 2 + nx, (az + bz) / 2 + nz)); if (g < base - 0.65) put([[ax, az], [bx, bz], [bx - nx * 0.35, bz - nz * 0.35], [ax - nx * 0.35, az - nz * 0.35]], g - 1, base - 0.5); };
    const out = P.area(p) > 0 ? 1 : -1; for (let k = 0; k < n; k++) { const a = p[k], b = p[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, m = Math.ceil(l / 0.8); let from = -1; for (let j = 0; j <= m; j++) { const s = l * (j + 0.5) / m, shut = j < m && !P.onStreet(U, a[0] + dx * s, a[1] + dz * s); if (shut && from < 0) from = j; if (!shut && from >= 0) { thin(a[0] + dx * l * from / m, a[1] + dz * l * from / m, a[0] + dx * l * j / m, a[1] + dz * l * j / m, -dz * out, dx * out); from = -1; } } }
    for (const [ax, az, bx, bz, hw] of U) for (const s of [1, -1]) { const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L * s, dz = (bz - az) / L * s, X = (s > 0 ? ax : bx) + dz * hw, Z = (s > 0 ? az : bz) - dx * hw, m = Math.ceil(L / 1.2); let from = -1; for (let j = 0; j <= m; j++) { const q = L * (j + 0.5) / m, x = X + dx * q, z = Z + dz * q, shut = j < m && P.inside(x, z, p) && !P.onStreet(U, x + dz * 0.05, z - dx * 0.05); if (shut && from < 0) from = j; if (!shut && from >= 0) { thin(X + dx * L * from / m, Z + dz * L * from / m, X + dx * L * j / m, Z + dz * L * j / m, -dz, dx); from = -1; } } }
  }
  return { start: new Uint32Array(start), xz: new Float32Array(xz), y0: new Float32Array(y0), y1: new Float32Array(y1), un: new Uint32Array(un), seg: new Float32Array(seg) };
}
/** boxes of the relief that a body can meet: rec = Geo.rec (tile metres, 10 numbers a box) */
export function reliefSolids(t, rec) {
  const out = []; for (let i = 0; i < rec.length; i += 10) { const x = (rec[i] + rec[i + 4]) / 2, z = (rec[i + 1] + rec[i + 5]) / 2, y0 = rec[i + 8], y1 = rec[i + 9], g = t.ground(x, z); if (g == null || y0 > g + 2.1 || y1 < g + 0.1 || y1 - y0 < 0.09) continue; for (let k = 0; k < 10; k++) out.push(rec[i + k]); }
  return new Float32Array(out);
}
