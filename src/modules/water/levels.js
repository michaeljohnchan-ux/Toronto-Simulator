/** Max-pyramid of the 16 m lake mask: tells the quadtree which squares contain no lake at all. */
export class LakeLevels {
  constructor(D) {
    const { w, h } = D.meta.mid; let a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = D.sdf[i] > 98 ? 1 : 0;   // > -20 m from the shore
    this.D = D; this.L = [{ a, w, h }]; while (Math.max(w, h) >> this.L.length > 0) { const p = this.L.at(-1), W = Math.ceil(p.w / 2), H = Math.ceil(p.h / 2), b = new Uint8Array(W * H); for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) if (p.a[j * p.w + i]) b[(j >> 1) * W + (i >> 1)] = 1; this.L.push({ a: b, w: W, h: H }); }
  }
  any(x, z, s) {
    const m = this.D.meta.mid, x1 = m.x0 + m.w * m.step, z1 = m.z0 + m.h * m.step; if (x < m.x0 || z < m.z0 || x + s > x1 || z + s > z1) { if (x + s <= m.x0 || z + s <= m.z0 || x >= x1 || z >= z1) return this.D.lakeSDF(x + s / 2, z + s / 2) > -s - 300; return true; }
    const l = Math.min(this.L.length - 1, Math.max(0, Math.ceil(Math.log2(s / m.step)))), p = this.L[l], c = m.step * 2 ** l; for (let j = Math.floor((z - m.z0) / c); j <= Math.floor((z + s - .01 - m.z0) / c); j++) for (let i = Math.floor((x - m.x0) / c); i <= Math.floor((x + s - .01 - m.x0) / c); i++) if (p.a[j * p.w + i]) return true; return false;
  }
}
