import * as THREE from 'three';
import { TILE } from '../../core/util.js';
/** Rivers, ponds, pools and creeks: exact shoreline meshes, streamed per tile, with one city-wide simplified mesh behind them. */
const GX = 32;
class TileWater {     // point lookup in one tile
  constructor(p, x, y, z, sd, fl, kind, idx) { this.x = x; this.y = y; this.z = z; this.sd = sd; this.fl = fl; this.kind = kind; this.idx = idx; const c = this.c = Array.from({ length: GX * GX }, () => null), s = TILE / GX; for (let t = 0; t < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], d = idx[t + 2], x0 = Math.min(x[a], x[b], x[d]), x1 = Math.max(x[a], x[b], x[d]), z0 = Math.min(z[a], z[b], z[d]), z1 = Math.max(z[a], z[b], z[d]); for (let j = Math.floor(z0 / s); j <= Math.min(GX - 1, Math.floor(z1 / s)); j++) for (let i = Math.floor(x0 / s); i <= Math.min(GX - 1, Math.floor(x1 / s)); i++) (c[j * GX + i] ||= []).push(t); } }
  at(px, pz) {
    const l = this.c[Math.min(GX - 1, Math.floor(pz / TILE * GX)) * GX + Math.min(GX - 1, Math.floor(px / TILE * GX))]; if (!l) return null; const { x, y, z, idx, sd } = this;
    for (const t of l) { const a = idx[t], b = idx[t + 1], c = idx[t + 2], d = (z[b] - z[c]) * (x[a] - x[c]) + (x[c] - x[b]) * (z[a] - z[c]); if (Math.abs(d) < 1e-9) continue; const u = ((z[b] - z[c]) * (px - x[c]) + (x[c] - x[b]) * (pz - z[c])) / d, v = ((z[c] - z[a]) * (px - x[c]) + (x[a] - x[c]) * (pz - z[c])) / d, w = 1 - u - v; if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
      return { y: y[a] * u + y[b] * v + y[c] * w, sd: (sd[a] * u + sd[b] * v + sd[c] * w) / 8, kind: this.kind[a], fx: this.fl[a * 4] / 127 * 2, fz: this.fl[a * 4 + 1] / 127 * 2 }; }
    return null;
  }
}
const geo = (pos, fl, kind, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aFlow', new THREE.BufferAttribute(fl, 4)); g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g; };
const flowArr = (p, n) => { const f = new Float32Array(n * 4); for (let i = 0; i < n; i++) { f[i * 4] = p.fx[i] / 127 * 2; f[i * 4 + 1] = p.fz[i] / 127 * 2; f[i * 4 + 2] = p.foam[i] / 255; f[i * 4 + 3] = p.sd[i] / 8; } return f; };

/** Own streamer: most city tiles hold no water, and empty requests through ctx.tiles would starve the other modules. */
class Stream {
  constructor(bit, radius, load, unload) { Object.assign(this, { bit, radius, load, unload }); this.t = new Map(); this.active = 0; this.wait = 0; }
  update(D, x, z) {
    if (!this.all) this.all = Object.keys(D.index.tiles).filter(k => D.index.tiles[k] & this.bit).map(k => k.split('_').map(Number)); const todo = [];
    for (const [tx, tz] of this.all) { const dx = Math.max(tx * TILE - x, 0, x - (tx + 1) * TILE), dz = Math.max(tz * TILE - z, 0, z - (tz + 1) * TILE), d = Math.hypot(dx, dz), k = tx + '_' + tz, e = this.t.get(k); if (d <= this.radius && !e) todo.push([d, tx, tz, k]); else if (e && d > this.radius * 1.15 + 64) { e.dead = true; if (e.h) this.unload(e.h); this.t.delete(k); } }
    todo.sort((a, b) => a[0] - b[0]); this.wait = todo.length; for (const [, tx, tz, k] of todo) { if (this.active >= 8) break; const e = { h: null }; this.t.set(k, e); this.active++; this.wait--; Promise.resolve(this.load(tx, tz)).catch(x => { console.error('water tile', k, x); return null; }).then(h => { this.active--; if (e.dead) { if (h) this.unload(h); } else e.h = h; }); }
  }
  get busy() { return this.active + this.wait > 0; }
}

export class Inland {
  constructor(ctx, D, mat, matFar) {
    this.ctx = ctx; this.D = D; this.mat = mat; this.group = new THREE.Group(); this.group.name = 'inland-water'; ctx.scene.add(this.group); this.levelsNear = [];
    const mesh = (g, m, x, z) => { const o = new THREE.Mesh(g, m); o.renderOrder = 899; o.position.set(x, 0, z); o.userData.noAO = true; o.castShadow = o.receiveShadow = false; o.name = 'inland-water'; o.onBeforeRender = (r, s, c, gg, mt) => { mt.uniforms.uTile.value.copy(o.position); mt.uniformsNeedUpdate = true; }; o.updateMatrixWorld(); this.group.add(o); return o; };
    ctx.loadPack('data/water/far.bin').then(p => { if (!p) return; const n = p.x.length, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = p.x[i] / 4; pos[i * 3 + 1] = p.y[i] / 50; pos[i * 3 + 2] = p.z[i] / 4; } this.far = mesh(geo(pos, flowArr(p, n), Float32Array.from(p.kind), p.idx), matFar, 0, 0); });
    this.near = new Stream(6, ctx.quality.name === 'low' ? 900 : 1700, async (tx, tz, signal) => {
      if (!D.has(tx, tz, 6)) return null; const p = await this.pack(tx, tz, signal); if (!p) return null; await ctx.terrain.load(tx, tz); const x0 = tx * TILE, z0 = tz * TILE, h = { tx, tz, meshes: [] };
      if (p.idx) { const n = p.x.length, pos = new Float32Array(n * 3), X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n); for (let i = 0; i < n; i++) { pos[i * 3] = X[i] = p.x[i] / 50; pos[i * 3 + 1] = Y[i] = p.y[i] / 200 + p.meta.ybase; pos[i * 3 + 2] = Z[i] = p.z[i] / 50; }
        const fl = flowArr(p, n); let idx = p.idx, drop = null; for (let t = 0; t < idx.length; t += 3) if (p.kind[idx[t]] > 1 && ctx.exclusions.has('water', x0 + X[idx[t]], z0 + Z[idx[t]])) { drop ||= Uint8Array.from({ length: idx.length / 3 }, () => 0); drop[t / 3] = 1; } if (drop) idx = idx.filter((_, i) => !drop[(i / 3) | 0]);
        h.meshes.push(mesh(geo(pos, fl, Float32Array.from(p.kind), idx), mat, x0, z0)); D.inland.set(tx + '_' + tz, new TileWater(p, X, Y, Z, p.sd, Int8Array.from({ length: n * 4 }, (_, i) => i % 4 === 0 ? p.fx[i >> 2] : i % 4 === 1 ? p.fz[i >> 2] : 0), p.kind, p.idx)); }
      if (p.meta.creeks) { const g = this.creeks(p, x0, z0); if (g) h.meshes.push(mesh(g, mat, x0, z0)); }
      if (p.idx) D.setMeshLoaded(tx, tz, true); return h;
    }, (h) => { D.setMeshLoaded(h.tx, h.tz, false); D.inland.delete(h.tx + '_' + h.tz); for (const m of h.meshes) { this.group.remove(m); m.geometry.dispose(); } });
    this.shore = new Stream(1, ctx.quality.name === 'low' ? 2600 : 4200, async (tx, tz, signal) => { if (!D.has(tx, tz, 1)) return null; const p = await this.pack(tx, tz, signal); return p?.sdf && D.setFine(tx, tz, p.sdf.slice()) ? { tx, tz } : null; }, (h) => D.dropFine(h.tx, h.tz)); this.tick = 0;
  }
  update(p) { if (this.tick++ % 6 && !this.busy) return; this.shore.update(this.D, p.x, p.z); this.near.update(this.D, p.x, p.z); }
  get busy() { return this.shore.busy || this.near.busy; }
  pack(tx, tz, signal) { return this.ctx.loadPack(`data/water/t_${tx}_${tz}.bin`, signal); }
  /** ribbons along creek centrelines, resting on whatever terrain is loaded */
  creeks(p, x0, z0) {
    const pos = [], fl = [], kd = [], idx = []; let o = 0; const H = (x, z) => this.ctx.heightAt(x0 + x, z0 + z);
    for (const [n, w, v] of p.meta.creeks) { const X = [], Z = []; for (let i = 0; i < n; i++) { X.push(p.cx[o + i] / 50); Z.push(p.cz[o + i] / 50); } o += n; let yPrev = null; const down = H(X[0], Z[0]) >= H(X[n - 1], Z[n - 1]) ? 1 : -1;
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let tx = X[b] - X[a], tz = Z[b] - Z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const ww = w * (.75 + .5 * Math.sin(i * 1.7 + o) * Math.sin(i * .63)) * (i === 0 || i === n - 1 ? .6 : 1) * .5, y = H(X[i], Z[i]) + .07, s = pos.length / 3;
        for (let k = -1; k <= 1; k++) { pos.push(X[i] - tz * ww * k, y + (k ? 0 : .015), Z[i] + tx * ww * k); fl.push(tx * v, tz * v, Math.max(0, v - .75) * .5, k ? 0 : ww); kd.push(5 * 0); } if (i) idx.push(s - 3, s - 2, s, s - 2, s + 1, s, s - 2, s - 1, s + 1, s - 1, s + 2, s + 1); } }
    return pos.length ? geo(new Float32Array(pos), new Float32Array(fl), new Float32Array(kd), pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)) : null;
  }
}
