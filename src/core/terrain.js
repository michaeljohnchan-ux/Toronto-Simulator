import { TILE, inRange, clamp } from './util.js';
import { loadPack } from './loader.js';
/** Bare-earth heights. heightAt() is synchronous: fine tile when loaded, else the 64 m city-wide grid. */
export class Terrain {
  constructor() { this.tiles = new Map(); this.pending = new Map(); this.coarse = null; }
  async init() { this.coarse = await loadPack('data/terrain/coarse.bin'); if (!this.coarse) console.warn('terrain coarse grid missing'); }
  key(tx, tz) { return tx + '_' + tz; }
  /** Await this before sampling heights to build geometry in a tile. Resolves to {n, step, h:Float32Array(n*n)} or null. */
  load(tx, tz) {
    const k = this.key(tx, tz);
    if (this.tiles.has(k)) return Promise.resolve(this.tiles.get(k));
    if (!inRange(tx, tz)) return Promise.resolve(null);
    if (!this.pending.has(k)) this.pending.set(k, loadPack(`data/terrain/${k}.bin`).catch(() => null).then(p => {
      this.pending.delete(k);
      if (!p) { this.tiles.set(k, null); return null; }
      const n = p.meta.n, h = new Float32Array(n * n), d = p.d;   // row-delta coded, 2 cm
      for (let j = 0, i = 0; j < n; j++) { let v = 0; for (let c = 0; c < n; c++, i++) { v += d[i]; h[i] = v * 0.02 + p.meta.base; } }
      const t = { n, step: TILE / (n - 1), h }; this.tiles.set(k, t); return t;
    }));
    return this.pending.get(k);
  }
  heightAt(x, z) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), t = this.tiles.get(tx + '_' + tz);
    if (t) return bil(t.h, t.n, t.n, (x - tx * TILE) / t.step, (z - tz * TILE) / t.step);
    const c = this.coarse; if (!c) return 0;
    return bil(c.h, c.meta.w, c.meta.hgt, (x - c.meta.x0) / c.meta.step, (z - c.meta.z0) / c.meta.step) * 0.02;
  }
  normalAt(x, z, out, e = 2) {
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z), dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }
}
function bil(h, w, hh, fx, fz) {
  fx = clamp(fx, 0, w - 1.0001); fz = clamp(fz, 0, hh - 1.0001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * w + i;
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + w] * (1 - u) + h[k + w + 1] * u) * v;
}
