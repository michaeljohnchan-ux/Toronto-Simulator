import * as THREE from 'three';
import { TILE, RANGE, clamp } from '../../core/util.js';
import { LakeLevels } from './levels.js';
const NTX = RANGE.tx1 - RANGE.tx0 + 1, NTZ = RANGE.tz1 - RANGE.tz0 + 1, S = 514;
const undelta = (a, w) => { for (let i = 0; i < a.length; i += w) for (let k = i + 1; k < i + w; k++) a[k] += a[k - 1]; return a; };   // u8 wraps by design
const unfetch = (a, w) => { const r = w * 4; for (let i = 0; i < a.length; i += r) for (let k = i + 4; k < i + r; k++) a[k] += a[k - 4]; return a; };
const tex = (d, w, h, f, near) => { const t = new THREE.DataTexture(d, w, h, f); t.minFilter = t.magFilter = near ? THREE.NearestFilter : THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
const bil = (a, w, h, st, fx, fz, o = 0) => { fx = clamp(fx, 0, w - 1.001); fz = clamp(fz, 0, h - 1.001); const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = (j * w + i) * st + o, r = w * st; return (a[k] * (1 - u) + a[k + st] * u) * (1 - v) + (a[k + r] * (1 - u) + a[k + r + st] * u) * v; };

/** Lake masks at three scales (256 m world, 16 m city, 2 m streamed coast tiles) for the shader and the CPU, plus the lookup grid of loaded inland water. */
export class WaterData {
  constructor(ctx) { this.ctx = ctx; this.layers = ctx.quality.name === 'low' ? 26 : 48; this.fine = new Map(); this.free = Array.from({ length: this.layers }, (_, i) => i); this.inland = new Map(); }
  async init() {
    const [m, idx] = await Promise.all([this.ctx.loadPack('data/water/mask.bin'), this.ctx.loadJSON('data/water/index.json')]); this.index = idx || { tiles: {}, fountains: [] }; if (!m) throw new Error('water mask missing');
    const { far, mid, low } = this.meta = m.meta; this.far = undelta(m.far, far.n); this.sdf = undelta(m.sdf, mid.w); this.soft = undelta(m.soft, mid.w); this.fetch = unfetch(m.fetch, low.w);
    this.turb = undelta(m.turb, low.w);
    const rg = new Uint8Array(mid.w * mid.h * 2); for (let i = 0; i < mid.w * mid.h; i++) { rg[i * 2] = this.sdf[i]; rg[i * 2 + 1] = this.soft[i] * 17; }
    const ind = this.ind = new Uint8Array(NTX * NTZ * 4); this.indTex = tex(ind, NTX, NTZ, THREE.RGBAFormat, true);
    const arr = new THREE.DataArrayTexture(new Uint8Array(S * S * this.layers), S, S, this.layers); arr.format = THREE.RedFormat; arr.minFilter = arr.magFilter = THREE.LinearFilter; arr.unpackAlignment = 1; arr.needsUpdate = true; this.arr = arr;
    this.uniforms = { uMFar: { value: tex(this.far, far.n, far.n, THREE.RedFormat) }, uMMid: { value: tex(rg, mid.w, mid.h, THREE.RGFormat) }, uMFetch: { value: tex(this.fetch, low.w, low.h, THREE.RGBAFormat) }, uMTurb: { value: tex(this.turb, low.w, low.h, THREE.RedFormat) }, uMInd: { value: this.indTex }, uMFine: { value: arr },
      uMFarR: { value: new THREE.Vector4(far.x0, far.x0, 1 / (far.n * far.step), far.r) }, uMMidR: { value: new THREE.Vector4(mid.x0, mid.z0, 1 / (mid.w * mid.step), 1 / (mid.h * mid.step)) } };
    this.levels = new LakeLevels(this);
  }
  has(tx, tz, bit) { return (this.index.tiles[tx + '_' + tz] || 0) & bit; }
  setFine(tx, tz, d) {
    const k = tx + '_' + tz; if (this.fine.has(k) || !this.free.length) return false; const l = this.free.pop(); undelta(d, S); this.arr.image.data.set(d, l * S * S); this.arr.addLayerUpdate(l); this.arr.needsUpdate = true; this.fine.set(k, { l, d });
    this.ind[((tz - RANGE.tz0) * NTX + tx - RANGE.tx0) * 4] = l + 1; this.indTex.needsUpdate = true; return true;
  }
  dropFine(tx, tz) { const k = tx + '_' + tz, f = this.fine.get(k); if (!f) return; this.free.push(f.l); this.fine.delete(k); this.ind[((tz - RANGE.tz0) * NTX + tx - RANGE.tx0) * 4] = 0; this.indTex.needsUpdate = true; }
  setMeshLoaded(tx, tz, on) { this.ind[((tz - RANGE.tz0) * NTX + tx - RANGE.tx0) * 4 + 1] = on ? 255 : 0; this.indTex.needsUpdate = true; }
  /** signed distance to the lake shore in metres, + = on the lake (CPU twin of lakeSDF in shader.js) */
  lakeSDF(x, z) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), f = this.fine.get(tx + '_' + tz);
    if (f) { const v = (bil(f.d, S, S, 1, (x - tx * TILE) / 2 + .5, (z - tz * TILE) / 2 + .5) - 128) / 127 * 16; if (Math.abs(v) < 15.5) return v; }
    const { mid: m, far: r } = this.meta, i = (x - m.x0) / m.step - .5, j = (z - m.z0) / m.step - .5;
    if (i > 0 && j > 0 && i < m.w - 1 && j < m.h - 1) { const e = (bil(this.sdf, m.w, m.h, 1, i, j) - 128) / 127; return Math.sign(e) * e * e * m.r; }
    return (bil(this.far, r.n, r.n, 1, (x - r.x0) / r.step - .5, (z - r.x0) / r.step - .5) - 128) / 127 * r.r;
  }
  softAt(x, z) { const m = this.meta.mid; return bil(this.soft, m.w, m.h, 1, (x - m.x0) / m.step - .5, (z - m.z0) / m.step - .5) / 15; }
  /** wind fetch in metres at a lake point */
  fetchAt(x, z, wx, wz) { const m = this.meta.low, i = (x - m.x0) / m.step - .5, j = (z - m.z0) / m.step - .5, l = Math.hypot(wx, wz) || 1, a = wx / l, b = wz / l; const n = b > 0 ? b * b : 0, s = b < 0 ? b * b : 0, w = a > 0 ? a * a : 0, e = a < 0 ? a * a : 0;  // wind blowing south comes from the north
    const g = (o) => bil(this.fetch, m.w, m.h, 4, i, j, o); return 8 * 2 ** ((g(0) * n + g(1) * e + g(2) * s + g(3) * w) / 255 * 12.5); }
  /** inland water (river, pond, pool) under a point: {y, sd, kind, fx, fz} or null. Only where near tiles are loaded. */
  inlandAt(x, z) { const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), t = this.inland.get(tx + '_' + tz); return t ? t.at(x - tx * TILE, z - tz * TILE) : null; }
}
