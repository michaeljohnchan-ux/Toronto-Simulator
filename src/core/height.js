/* Heights between the nodes of a terrain tile. The grid has a node every 4 m; where a retaining wall, an abutment or a cutting runs right beside a pavement (cells listed in the tile as "w", pipeline/smooth_roads.py)
   the drop is drawn as a wall about 1 m wide in the middle of the cell instead of a slope over all of it, so that neither the upper nor the lower pavement tilts. Everything that draws or walks on the ground uses this one function. */
const S = (t, d) => { d = Math.abs(d); if (d <= .8) return t; const k = 1 + 3 * Math.min(1, (d - .8) / .6), s = .5 + (t - .5) * k; return s < 0 ? 0 : s > 1 ? 1 : s; };
/** places inside such a cell where the surface bends (fractions of the cell) */
export const WALL = [.375, .625];
/** height data of a tile -> {n, step, h, w: flags of wall cells or null} */
export function decode(p, size) {
  const n = p.meta.n, h = new Float32Array(n * n), d = p.d; for (let j = 0, i = 0; j < n; j++) { let v = 0; for (let c = 0; c < n; c++, i++) { v += d[i]; h[i] = v * 0.02 + p.meta.base; } }
  let w = null; if (p.w?.length) { w = new Uint8Array(n * n); for (let i = 0, k = 0; i < p.w.length; i++) { k += p.w[i]; w[k] = 1; } } return { n, step: size / (n - 1), h, w };
}
/** fx, fz in cells */
export function between(h, w, n, hh, fx, fz) {
  const mx = n - 1.0001, mz = hh - 1.0001; fx = fx < 0 ? 0 : fx > mx ? mx : fx; fz = fz < 0 ? 0 : fz > mz ? mz : fz;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * n + i, a = h[k], b = h[k + 1], c = h[k + n], d = h[k + n + 1], y = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  if (!w || !w[k]) return y;
  // an edge is only bent when the cell on its other side is a wall cell too: no gaps
  const t = j > 0 && w[k - n] ? S(u, b - a) : u, q = w[k + n] ? S(u, d - c) : u, l = i > 0 && w[k - 1] ? S(v, c - a) : v, r = i < n - 2 && w[k + 1] ? S(v, d - b) : v;
  const s = (a + (b - a) * t) * (1 - v) + (c + (d - c) * q) * v + (a + (c - a) * l) * (1 - u) + (b + (d - b) * r) * u - y, lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d); return s < lo ? lo : s > hi ? hi : s;
}
