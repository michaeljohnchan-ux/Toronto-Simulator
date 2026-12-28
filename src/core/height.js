/* Heights between the nodes of a terrain tile. The grid has a node every 4 m. Where a retaining wall, an abutment or a cutting runs beside a pavement (pipeline/ground_breaks.py) the nodes around it also carry
   s = metres to the wall (+ on its upper side, linear in the two triangles of a cell) and g = the height the ground on the other side of the wall would have here. Both levels are flat in each of the two triangles, as the mesh is. So the two levels stay level right up to the wall,
   and the wall stands on the edge of the pavement and not on the grid. Everything that draws or walks on the ground uses this one function. */
export const HALF = .15;         // the wall is drawn over 2 x 15 cm
/** height data of a tile -> {n, step, h, w: null or {c: flags of the cells with a wall, i: node -> entry, s, g}} */
export function decode(p, size) {
  const n = p.meta.n, h = new Float32Array(n * n), d = p.d; for (let j = 0, i = 0; j < n; j++) { let v = 0; for (let c = 0; c < n; c++, i++) { v += d[i]; h[i] = v * 0.02 + p.meta.base; } }
  let w = null; if (p.w?.length && p.bi?.length) { const c = new Uint8Array(n * n), m = p.bi.length, i = new Int16Array(n * n).fill(-1), s = new Float32Array(m), g = new Float32Array(m); for (let q = 0, k = 0; q < p.w.length; q++) { k += p.w[q]; c[k] = 1; } for (let q = 0, k = 0; q < m; q++) { k += p.bi[q]; i[k] = q; s[q] = p.bs[q] * .05; g[q] = p.bg[q] * .02 + p.meta.base; } w = { c, i, s, g }; }
  return { n, step: size / (n - 1), h, w };
}
/** metres to the wall at u, v (0..1) in the cell with node k at its corner */
export function wallAt(w, n, k, u, v) { const i = w.i, s = w.s, a = s[i[k]], d = s[i[k + n + 1]]; if (u > v) { const b = s[i[k + 1]]; return a + (b - a) * u + (d - b) * v; } const c = s[i[k + n]]; return a + (c - a) * v + (d - c) * u; }
/** fx, fz in cells */
export function between(h, w, n, hh, fx, fz) {
  const mx = n - 1.0001, mz = hh - 1.0001; fx = fx < 0 ? 0 : fx > mx ? mx : fx; fz = fz < 0 ? 0 : fz > mz ? mz : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i, A = (1 - u) * (1 - v), B = u * (1 - v), C = (1 - u) * v, D = u * v;
  if (!w || !w.c[k]) return h[k] * A + h[k + 1] * B + h[k + n] * C + h[k + n + 1] * D;
  const t = wallAt(w, n, k, u, v) / (2 * HALF) + .5, up = t > 0 ? t < 1 ? t : 1 : 0; let y = 0;
  for (let q = 0; q < 3; q++) { const o = q === 0 ? k : q === 2 ? k + n + 1 : u > v ? k + 1 : k + n, e = w.i[o], f = q === 0 ? 1 - Math.max(u, v) : q === 1 ? Math.abs(u - v) : Math.min(u, v), g = w.g[e]; y += f * (w.s[e] > 0 ? h[o] * up + g * (1 - up) : g * up + h[o] * (1 - up)); } return y;
}
