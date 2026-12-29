import * as THREE from 'three';
import { clamp, smoothstep, lerp } from '../../core/util.js';
// Four self-similar copies of one FFT patch, at patch sizes L (m). Each copy carries wavelengths L/5 .. L/40, so together 15 m swell down to 3 cm ripples.
// Time runs as sqrt(L) (deep-water dispersion), every copy has its own heading, and domain offsets are camera relative to keep float precision.
export const LAYERS = [{ L: 77, rot: 0.10 }, { L: 19.7, rot: -0.31 }, { L: 5.1, rot: 0.42 }, { L: 1.37, rot: -0.17 }];
const REF = 19.7, PERIOD = 5.2, G = 9.81;

export class Waves {
  constructor(ctx) {
    const lo = ctx.quality.name === 'low'; this.N = lo ? 128 : 256; this.frames = lo ? 32 : 48; this.ready = false; this.dir = Math.atan2(ctx.env.wind.y, ctx.env.wind.x); this.hold = 1; this.t = 0;
    const e = new Uint8Array([128, 128, 80, 128]); this.tex = new THREE.DataArrayTexture(e, 1, 1, 1);
    this.uniforms = { uWv: { value: this.tex }, uWvN: { value: new THREE.Vector4(this.N, this.frames, 1, 1) }, uWvL: { value: LAYERS.map(l => new THREE.Vector4()) }, uWvO: { value: LAYERS.map(() => new THREE.Vector4()) }, uWvV: { value: new Float32Array(9).fill(1) }, uU10: { value: 4 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
    this.offs = LAYERS.map(() => [0, 0]);
    this.done = new Promise(res => { const w = new Worker(new URL('./waves.worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { const N = this.N, t = new THREE.DataArrayTexture(data.out, N, N, this.frames); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(lo ? 4 : 8, ctx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
      this.aniso = t.anisotropy; this.tex = t; this.hs = data.hs; this.hrms = data.hrms; this.uniforms.uWv.value = t; this.uniforms.uWvV.value = Float32Array.from(data.vu); this.uniforms.uWvN.value.set(N, this.frames, data.hrms, t.anisotropy); this.ready = true; res(); }; w.onerror = (e) => { console.error('wave worker', e.message); res(); }; w.postMessage({ N: this.N, frames: this.frames, L: REF, period: PERIOD }); });
  }
  update(dt, ctx, cam) {
    const w = ctx.env.wind, U = Math.hypot(w.x, w.y), want = Math.atan2(w.y, w.x); let d = want - this.dir; d = Math.atan2(Math.sin(d), Math.cos(d));
    // a big wind shift lets the sea lie down, re-aligns it, then builds it again (rotating the pattern would sweep the far lake)
    if (Math.abs(d) > 0.35) { this.hold = Math.max(0, this.hold - dt * 0.4); if (this.hold === 0) this.dir = want; } else this.hold = Math.min(1, this.hold + dt * 0.2);
    this.U = lerp(this.U ?? U, U, 1 - Math.exp(-dt * 0.3)); const u = this.uniforms; u.uU10.value = this.U * lerp(0.35, 1, this.hold); u.uWindDir.value.set(Math.cos(this.dir), Math.sin(this.dir)); this.t += dt;
    LAYERS.forEach((l, i) => { const a = this.dir + l.rot, c = Math.cos(a) / l.L, s = Math.sin(a) / l.L; u.uWvL.value[i].set(c, s, l.L, 0); const ph = this.t / (PERIOD * Math.sqrt(l.L / REF)) + i * 0.37, f = (ph - Math.floor(ph)) * this.frames, x = cam.x * c + cam.z * s, y = -cam.x * s + cam.z * c; u.uWvO.value[i].set(x - Math.floor(x), y - Math.floor(y), Math.floor(f) % this.frames, f - Math.floor(f)); l.c = c; l.s = s; });
  }
  /** rms slope of each layer for wind U over fetch F (m): the JONSWAP peak decides which layers are switched on (GLSL twin in shader.js) */
  static amp(U, F, i) { const wp = Math.max(22 * Math.cbrt(96.2 / (Math.max(U, .5) * Math.max(F, 4))), 8.4 / Math.max(U, .5)), lp = 61.6 / (wp * wp), x = clamp((Math.log2(lp) - Math.log2(LAYERS[i].L / 40)) / 3); return Math.sqrt((0.003 + 0.00512 * U) / 4) * x * x * (3 - 2 * x); }
  /** height above the mean surface; F = fetch */
  height(x, z, F) {
    if (!this.ready) return 0; const u = this.uniforms, H = this.N / 2, hs = this.hs; let y = 0;
    for (let i = 0; i < 3; i++) { const l = LAYERS[i], a = Waves.amp(u.uU10.value, F, i); if (a < 1e-3) continue; const O = u.uWvO.value[i]; let U = (x * l.c + z * l.s) * H - .5, V = (-x * l.s + z * l.c) * H - .5; const i0 = Math.floor(U), j0 = Math.floor(V), fu = U - i0, fv = V - j0, m = H - 1, a0 = i0 & m, a1 = (i0 + 1) & m, b0 = (j0 & m) * H, b1 = ((j0 + 1) & m) * H; let h = 0;
      for (let k = 0; k < 2; k++) { const o = ((O.z + k) % this.frames) * H * H, w = k ? O.w : 1 - O.w; h += w * ((hs[o + b0 + a0] * (1 - fu) + hs[o + b0 + a1] * fu) * (1 - fv) + (hs[o + b1 + a0] * (1 - fu) + hs[o + b1 + a1] * fu) * fv); }
      y += h / 127.5 * 4 * this.hrms * a * l.L; }
    return y;
  }
}
