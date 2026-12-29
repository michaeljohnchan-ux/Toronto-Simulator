import { TILE, inRange } from './util.js';
import { loadPack } from './loader.js';
import { decode, between } from './height.js';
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
const t = decode(p, TILE); /* row-delta coded, 2 cm */ this.tiles.set(k, t); return t;
    }));
    return this.pending.get(k);
  }
  heightAt(x, z) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), t = this.tiles.get(tx + '_' + tz);
    if (t) return between(t.h, t.w, t.n, t.n, (x - tx * TILE) / t.step, (z - tz * TILE) / t.step);
    const c = this.coarse; if (!c) return 0;
    return between(c.h, null, c.meta.w, c.meta.hgt, (x - c.meta.x0) / c.meta.step, (z - c.meta.z0) / c.meta.step) * 0.02;
  }
  normalAt(x, z, out, e = 2) {
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z), dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return out.set(-dx, 2 * e, -dz).normalize();
  }
}
