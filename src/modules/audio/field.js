// The city's acoustic map (pipeline/build_audio_map.py): 64 m grid of road level, highway level, canopy, building mass, shoreline, shops ...
const KEYS = ['road', 'hwy', 'canopy', 'mass', 'shore', 'beach', 'brook', 'shops'];
export class Field {
  constructor(p) {
    const m = this.m = p.meta; this.g = {}; for (const k of KEYS) { const d = p[k], o = new Uint8Array(d.length); for (let j = 0, i = 0; j < m.h; j++) { let v = 0; for (let x = 0; x < m.w; x++, i++) { v = (v + d[i]) & 255; o[i] = v; } } this.g[k] = o; }
    this.aps = p.aps; this.junction = this._hash(p.junction, 2, 64); this.rail = p.rail; this.elev = []; let run = null; const e = p.elev;
    for (let i = 0; i < e.length; i += 4) { if (e[i] === 32000) { run = null; continue; } if (run) this.elev.push([run[0], run[1], e[i], e[i + 1], (run[3] + e[i + 3]) / 2]); run = [e[i], e[i + 1], e[i + 2], e[i + 3]]; }
    this.s = { road: 0, hwy: 0, canopy: 0, mass: 0, shore: 1000, beach: 400, brook: 250, shops: 0 };
  }
  _hash(a, n, c) { const h = new Map(); for (let i = 0; i < a.length; i += n) { const k = Math.floor(a[i] / c) * 4096 + Math.floor(a[i + 1] / c); if (!h.has(k)) h.set(k, []); h.get(k).push(a[i], a[i + 1]); } return h; }
  raw(k, x, z) {
    const m = this.m, g = this.g[k]; let fx = (x - m.x0) / m.cell - 0.5, fz = (z - m.z0) / m.cell - 0.5; fx = fx < 0 ? 0 : fx > m.w - 1.001 ? m.w - 1.001 : fx; fz = fz < 0 ? 0 : fz > m.h - 1.001 ? m.h - 1.001 : fz;
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, q = j * m.w + i; return (g[q] * (1 - u) + g[q + 1] * u) * (1 - v) + (g[q + m.w] * (1 - u) + g[q + m.w + 1] * u) * v;
  }
  /** fills and returns this.s : dB, dB, 0..1, metres of roof per m2, metres (+ land, - water), metres to a beach / a stream, shop density */
  at(x, z) { const s = this.s; s.road = this.raw('road', x, z); s.hwy = this.raw('hwy', x, z); s.canopy = this.raw('canopy', x, z) / 40; s.mass = (this.raw('mass', x, z) / 10) ** 2; s.shore = (this.raw('shore', x, z) - 128) * 8; s.beach = this.raw('beach', x, z) * 8; s.brook = this.raw('brook', x, z) * 5; s.shops = Math.exp(this.raw('shops', x, z) / 25) - 1; return s; }
  /** nearest elevated expressway: {d, y(deck)} */
  deck(x, z, o) { o.d = 1e9; o.y = 0; for (const s of this.elev) { const dx = s[2] - s[0], dz = s[3] - s[1]; let t = ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz + 1e-6); t = t < 0 ? 0 : t > 1 ? 1 : t; const d = Math.hypot(x - s[0] - t * dx, z - s[1] - t * dz); if (d < o.d) { o.d = d; o.y = s[4]; } } return o; }
  nearestRail(x, z) { let b = null, bd = 1e18; const r = this.rail; for (let i = 0; i < r.length; i += 2) { const d = (r[i] - x) ** 2 + (r[i + 1] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b === null ? null : { x: r[b], z: r[b + 1], d: Math.sqrt(bd) }; }
  junctionNear(x, z, r) { const c = 64, i0 = Math.floor(x / c), j0 = Math.floor(z / c); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const a = this.junction.get(i * 4096 + j); if (a) for (let k = 0; k < a.length; k += 2) if (Math.abs(a[k] - x) < r && Math.abs(a[k + 1] - z) < r) return a[k] * 65536 + a[k + 1]; } return 0; }
}
