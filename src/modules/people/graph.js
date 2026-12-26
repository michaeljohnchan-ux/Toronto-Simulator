// Pedestrian graph tiles (pipeline/build_people.py).
const T = 1024;
export class Graph {
  constructor(ctx) { this.ctx = ctx; this.nodes = new Map(); this.edges = new Set(); this.version = 0; this.tiles = new Map(); }
  async load(tx, tz, signal) {
    const [d] = await Promise.all([this.ctx.loadPack(`data/people/${tx}_${tz}.bin`, signal), this.ctx.terrain.load(tx, tz)]); if (!d) return null;
    const cx = (tx + .5) * T, cz = (tz + .5) * T, E = []; let o = 0;
    for (let i = 0; i < d.ea.length; i++) {
      const n = d.en[i], p = new Float32Array(n * 3), s = new Float32Array(n); let deck = 0; for (let k = 0; k < n; k++) { p[k * 3] = cx + d.pts[(o + k) * 2] / 50; p[k * 3 + 1] = cz + d.pts[(o + k) * 2 + 1] / 50; p[k * 3 + 2] = d.pdy[o + k] / 100; deck = Math.max(deck, Math.abs(p[k * 3 + 2])); if (k) s[k] = s[k - 1] + Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2]); } o += n;
      E.push({ a: d.nid[d.ea[i]], b: d.nid[d.eb[i]], k: d.ek[i], w: d.ew[i] / 10, d: d.ed.subarray(i * 5, i * 5 + 5), sig: d.es[i], arm: d.em[i], p, s, n, L: s[n - 1], deck: deck > .4, mx: p[(n >> 1) * 3], mz: p[(n >> 1) * 3 + 1], crowd: 0 });
    }
    for (const e of E) { for (const [id, k] of [[e.a, 0], [e.b, e.n - 1]]) { let N = this.nodes.get(id); if (!N) this.nodes.set(id, N = { x: e.p[k * 3], z: e.p[k * 3 + 1], e: [] }); N.e.push(e); } this.edges.add(e); }
    const spots = []; for (let i = 0; i < d.sp.length; i += 2) spots.push(cx + d.sp[i] / 50, cz + d.sp[i + 1] / 50);
    const t = { tx, tz, E, spots }; this.tiles.set(tx + '_' + tz, t); this.version++; return t;
  }
  unload(t) { for (const e of t.E) { this.edges.delete(e); e.dead = true; for (const id of [e.a, e.b]) { const N = this.nodes.get(id); if (!N) continue; const i = N.e.indexOf(e); if (i >= 0) N.e.splice(i, 1); if (!N.e.length) this.nodes.delete(id); } } this.tiles.delete(t.tx + '_' + t.tz); this.version++; }
}
/** point at distance s from the start of the walk (dir 1: a->b) -> o = [x, z, dy, dirx, dirz] */
export function along(e, dir, s, o) {
  let u = dir > 0 ? s : e.L - s; const c = Math.min(e.L, Math.max(0, u)); let i = 0; while (i < e.n - 2 && e.s[i + 1] < c) i++; const l = e.s[i + 1] - e.s[i] || 1, t = (c - e.s[i]) / l, p = e.p, k = i * 3, dx = (p[k + 3] - p[k]) / l, dz = (p[k + 4] - p[k + 1]) / l, x = u - c;
  o[0] = p[k] + (p[k + 3] - p[k]) * t + dx * x; o[1] = p[k + 1] + (p[k + 4] - p[k + 1]) * t + dz * x; o[2] = p[k + 2] + (p[k + 5] - p[k + 2]) * t; o[3] = dx * dir; o[4] = dz * dir; return o;
}
/** height of a bridge path at distance s: straight between its points, whatever the ground below does */
export function level(e, dir, s, ctx) {
  if (!e.y || (e.y0 && e.y0 < performance.now())) { let wait = false; e.y = new Float32Array(e.n); for (let k = 0; k < e.n; k++) { const x = e.p[k * 3], z = e.p[k * 3 + 1]; if (!ctx.terrain.tiles.has(Math.floor(x / T) + '_' + Math.floor(z / T))) wait = true; e.y[k] = ctx.heightAt(x, z) + e.p[k * 3 + 2]; } e.y0 = wait ? performance.now() + 2000 : 0; }
  const c = Math.min(e.L, Math.max(0, dir > 0 ? s : e.L - s)); let i = 0; while (i < e.n - 2 && e.s[i + 1] < c) i++; return e.y[i] + (e.y[i + 1] - e.y[i]) * (c - e.s[i]) / (e.s[i + 1] - e.s[i] || 1);
}
