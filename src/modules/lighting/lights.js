/* Thousands of registered local lights -> the best quality.localLights of them, faded in and out over time, packed with a 64 x 64 world grid (12 m cells, 8 lights each)
   into one RGBA32F texture. Fragments read their cell and evaluate at most 8 lights. */
import * as THREE from 'three';
import { U, set } from './shared.js';
export const GRID = 64, CELL = 12, LROWS = 12, TEXH = LROWS + GRID, BUCKET = 64, GAIN = 3; // GAIN: night photography lifts lamps against the compressed night sky
const col = new THREE.Color(), key = (x, z) => (Math.floor(x / BUCKET) + 32768) * 65536 + Math.floor(z / BUCKET) + 32768;
class Light {
  constructor(mgr) { this.m = mgr; this.x = this.y = this.z = 0; this.r = this.g = this.b = 1; this.intensity = 1; this.range = 20; this.dx = 0; this.dy = -1; this.dz = 0; this.cos = -2; this.soft = 1; this.always = false; this.enabled = true; this.w = 0; this.slot = -1; this.bk = null; this.dead = false; this.score = 0; }
  set(p) {
    if (p.x !== undefined) this.x = p.x; if (p.y !== undefined) this.y = p.y; if (p.z !== undefined) this.z = p.z;
    if (p.color !== undefined) { const c = p.color; if (Array.isArray(c)) { this.r = c[0]; this.g = c[1]; this.b = c[2]; } else { col.set(c); this.r = col.r; this.g = col.g; this.b = col.b; } }
    if (p.intensity !== undefined) this.intensity = p.intensity; if (p.range !== undefined) this.range = Math.min(p.range, 90); if (p.enabled !== undefined) this.enabled = p.enabled; if (p.nightOnly !== undefined) this.always = p.nightOnly === false;
    if (p.dir) { const d = p.dir, a = d.x ?? d[0], b = d.y ?? d[1], c = d.z ?? d[2], l = Math.hypot(a, b, c) || 1; this.dx = a / l; this.dy = b / l; this.dz = c / l; if (this.cos < -1) this.cone(p.cone ?? 0.6, p.penumbra); } else if (p.dir === null) this.cos = -2;
    if (p.cone !== undefined && this.cos >= -1) this.cone(p.cone, p.penumbra);
    this.m.place(this); return this;
  }
  cone(a, pen = 0.45) { a = Math.min(a, 1.55); this.cos = Math.cos(a); this.soft = 1 / Math.max(Math.cos(a * (1 - pen)) - this.cos, 1e-3); }
  remove() { this.m.drop(this); }
}
export class LocalLights {
  constructor(ctx) {
    this.ctx = ctx; this.buckets = new Map(); this.keys = new Map(); this.count = 0; this.active = []; this.frame = 0; this.free = []; this.cut = 200;
    this.data = new Float32Array(GRID * TEXH * 4); const t = this.tex = new THREE.DataTexture(this.data, GRID, TEXH, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; U.uTsLights.value = t;
    this.cn = new Uint8Array(GRID * GRID); this.ci = new Uint16Array(GRID * GRID * 8); this.cs = new Float32Array(GRID * GRID * 8); this.at = new Float64Array(5); this.quality(ctx.quality);
  }
  quality(q) { this.max = Math.min(256, q.localLights | 0); for (const l of this.active) l.slot = -1; this.active.length = 0; this.free = Array.from({ length: this.max }, (_, i) => this.max - 1 - i); }
  place(l) { this.moved = true; const k = key(l.x, l.z); if (l.bk === k) return; if (l.bk !== null) this.buckets.get(l.bk)?.delete(l); let b = this.buckets.get(k); if (!b) this.buckets.set(k, b = new Set()); b.add(l); l.bk = k; }
  add(p) { const l = new Light(this); l.set(p); this.count++; return l; }
  drop(l) { if (l.dead) return; l.dead = true; this.count--; const b = this.buckets.get(l.bk); if (b) { b.delete(l); if (!b.size) this.buckets.delete(l.bk); } }
  /** array of light objects, or Float32Array with 8 floats per light: x, y, z, r, g, b (linear, already multiplied by intensity), range, flags (0 = night only omni, 1 = always, 2 = night only downlight) */
  addMany(k, a) {
    this.removeKey(k); const out = []; if (a.length && typeof a[0] === 'number') for (let i = 0; i + 7 < a.length; i += 8) { const m = Math.max(a[i + 3], a[i + 4], a[i + 5], 1e-6); if (a[i + 7] === 2 && a[i + 4] < m * 0.7) { const h = Math.abs(Math.sin(a[i] * 12.99 + a[i + 2] * 78.23) * 43758.5) % 1; if (h < 0.9) { a[i + 4] = m * (0.76 + h * 0.1); a[i + 5] = m * (0.5 + h * 0.2); } } /* most old sodium heads now carry 3000-4000 K LEDs */ out.push(this.add({ x: a[i], y: a[i + 1], z: a[i + 2], color: [a[i + 3] / m, a[i + 4] / m, a[i + 5] / m], intensity: m, range: a[i + 6], nightOnly: a[i + 7] !== 1, ...(a[i + 7] === 2 ? { dir: [0, -1, 0], cone: 1.35 } : {}) })); }
    else for (const p of a) out.push(this.add(p)); this.keys.set(k, out); return out;
  }
  removeKey(k) { const a = this.keys.get(k); if (!a) return; for (const l of a) this.drop(l); this.keys.delete(k); }
  update(dt, camPos, fwd, origin) {
    this.frame++; const on = this.ctx.env.lightsOn, A = this.active, snap = this.snap; if (snap || this.frame % 4 === 1) this.select(camPos, fwd, on);
    const rate = snap ? 1 : 1 - Math.exp(-dt * 7); this.snap = false;
    for (let i = A.length - 1; i >= 0; i--) { const l = A[i], t = l.wanted && !l.dead && l.enabled && (on || l.always) ? 1 : 0; if (l.w !== t) { l.w = Math.abs(t - l.w) < 0.002 ? t : l.w + (t - l.w) * rate; this.moved = true; } if (t === 0 && l.w < 0.01) { this.free.push(l.slot); l.slot = -1; l.w = 0; A[i] = A[A.length - 1]; A.pop(); } }
    if (!A.length) { if (this.wrote) { set(22, 0, 0, 1 / CELL, 0); this.wrote = false; } return; }
    // the table (76 KB for the graphics card) is only made again when a lamp or the camera has moved
    const q = this.at; if (this.moved || !this.wrote || q[3] !== origin.x || q[4] !== origin.z || Math.hypot(camPos.x - q[0], camPos.y - q[1], camPos.z - q[2]) > 0.4 || Math.abs(this.cut - this.cut0) > 1) { this.moved = false; this.cut0 = this.cut; q[0] = camPos.x; q[1] = camPos.y; q[2] = camPos.z; q[3] = origin.x; q[4] = origin.z; this.pack(camPos, origin); }
  }
  select(c, fwd, on) {
    const S = this.cand ||= []; S.length = 0; const R = Math.min(4, Math.ceil(this.cut * 1.25 / BUCKET) + 1), bx = Math.floor(c.x / BUCKET), bz = Math.floor(c.z / BUCKET); for (const l of this.active) l.wanted = false;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const b = this.buckets.get((bx + i + 32768) * 65536 + bz + j + 32768); if (!b) continue; for (const l of b) { if (!l.enabled || !(on || l.always)) continue; const x = l.x - c.x, y = l.y - c.y, z = l.z - c.z, d = Math.hypot(x, y, z); if (d > 330) continue; const ahead = x * fwd.x + y * fwd.y + z * fwd.z; if (ahead < -l.range * 1.1 - 6) continue; l.score = Math.max(0, d - l.range) - Math.min(20, Math.sqrt(l.intensity)); S.push(l); } }
    if (S.length > this.max) { S.sort((a, b) => a.score - b.score); this.cut += (Math.max(40, S[this.max - 1].score) - this.cut) * 0.3; S.length = this.max; } else this.cut += (300 - this.cut) * 0.3;
    for (const l of S) { l.wanted = true; if (l.slot < 0 && this.free.length) { l.slot = this.free.pop(); this.active.push(l); } }
  }
  pack(c, O) {
    const D = this.data, A = this.active, gx = Math.floor(c.x / CELL) - GRID / 2, gz = Math.floor(c.z / CELL) - GRID / 2, x0 = gx * CELL, z0 = gz * CELL, cn = this.cn, ci = this.ci, cs = this.cs; cn.fill(0); const cut = this.cut;
    for (const l of A) {
      const k = ((l.slot % GRID) + Math.floor(l.slot / GRID) * 3 * GRID) * 4, k1 = k + GRID * 4, k2 = k1 + GRID * 4, d = Math.hypot(l.x - c.x, l.y - c.y, l.z - c.z), e = l.w * l.intensity * GAIN * Math.min(1, Math.max(0, (cut * 1.15 + 40 - d) / 60)), spot = l.cos >= -1;
      D[k] = l.x - O.x; D[k + 1] = l.y - O.y; D[k + 2] = l.z - O.z; D[k + 3] = l.range; D[k1] = l.r * e; D[k1 + 1] = l.g * e; D[k1 + 2] = l.b * e; D[k1 + 3] = spot ? l.soft : 0; D[k2] = l.dx; D[k2 + 1] = l.dy; D[k2 + 2] = l.dz; D[k2 + 3] = l.cos; if (e <= 1e-4) continue;
      const r = l.range, ox = spot ? l.dx * r * 0.5 : 0, oz = spot ? l.dz * r * 0.5 : 0, rr = spot && l.cos > 0.6 ? r * 0.62 : r, cx = l.x + (rr < r ? ox : 0), cz = l.z + (rr < r ? oz : 0);
      const a0 = Math.max(0, Math.floor((cx - rr - x0) / CELL)), a1 = Math.min(GRID - 1, Math.floor((cx + rr - x0) / CELL)), b0 = Math.max(0, Math.floor((cz - rr - z0) / CELL)), b1 = Math.min(GRID - 1, Math.floor((cz + rr - z0) / CELL));
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const qx = Math.max(x0 + i * CELL - cx, 0, cx - x0 - (i + 1) * CELL), qz = Math.max(z0 + j * CELL - cz, 0, cz - z0 - (j + 1) * CELL), q = qx * qx + qz * qz; if (q > rr * rr) continue;
        const w = e * (1 - q / (rr * rr)) / (25 + (x0 + (i + 0.5) * CELL - l.x) ** 2 + (z0 + (j + 0.5) * CELL - l.z) ** 2), n = j * GRID + i, m = cn[n], b = n * 8;
        if (m < 8) { ci[b + m] = l.slot + 1; cs[b + m] = w; cn[n]++; } else { let lo = 0; for (let t = 1; t < 8; t++) if (cs[b + t] < cs[b + lo]) lo = t; if (w > cs[b + lo]) { ci[b + lo] = l.slot + 1; cs[b + lo] = w; } }
      }
    }
    for (let n = 0, k = LROWS * GRID * 4; n < GRID * GRID; n++, k += 4) { const m = cn[n], b = n * 8; for (let t = 0; t < 4; t++) D[k + t] = (t * 2 < m ? ci[b + t * 2] : 0) + (t * 2 + 1 < m ? ci[b + t * 2 + 1] : 0) * 512; }
    this.tex.needsUpdate = true; this.wrote = true; set(22, x0 - O.x, z0 - O.z, 1 / CELL, A.length);
  }
}
