/* One draw call for many separately culled pieces.
   RangeMesh: a mesh whose index buffer is cut into ranges {start, count, box (world), main, shadow, reach}. Every frame only the ranges that are in the frustum, not hidden behind facades
   (modules/culling) and, in a shadow map, inside that cascade are drawn, all in one WEBGL_multi_draw call (a loop where that is missing).
   Pages: a pool of shared vertex / index buffers for one material; add(geometry, origin, box) copies a finished piece in and returns its range, remove() gives the room back.
     main: drawn for the camera | shadow: drawn into shadow maps | reach: metres from the camera up to which it casts | after: only in cascades that start at least so far out | thin: not drawn when it is smaller than that many screen heights */
import * as THREE from 'three';
export const all = new Set();       // every RangeMesh, for the culling module
let cur = null;                     // the list the next drawElements call has to use
function hook(renderer) {
  const gl = renderer.getContext(); if (gl.tosimRanges) return; gl.tosimRanges = true; const ext = gl.getExtension('WEBGL_multi_draw'), draw = gl.drawElements;
  gl.drawElements = function (mode, count, type, offset) { const q = cur; if (!q) return draw.call(gl, mode, count, type, offset); if (q.n > 1 && ext) ext.multiDrawElementsWEBGL(mode, q.counts, 0, type, q.offs, 0, q.n); else for (let i = 0; i < q.n; i++) draw.call(gl, mode, q.counts[i], type, q.offs[i]); };
}
class List { constructor() { this.n = this.total = 0; this.cap = 16; this.counts = new Int32Array(16); this.offs = new Int32Array(16); }
  clear() { this.n = this.total = 0; }
  push(start, count, bytes) { const o = start * bytes, k = this.n - 1; this.total += count; if (k >= 0 && this.offs[k] + this.counts[k] * bytes === o) { this.counts[k] += count; return; } if (this.n === this.cap) { this.cap *= 2; const a = new Int32Array(this.cap), b = new Int32Array(this.cap); a.set(this.counts); b.set(this.offs); this.counts = a; this.offs = b; } this.counts[this.n] = count; this.offs[this.n++] = o; } }
const ONCE = function () { this.clearUpdateRanges(); };
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), BIG = new THREE.Sphere(new THREE.Vector3(), 1e6);
export class RangeMesh extends THREE.Mesh {
  constructor(ctx, geometry, material) {
    super(geometry, material); hook(ctx.renderer); this.ctx = ctx; this.ranges = []; this.view = new List(); this.shade = new List(); this.other = new List(); this.frustumCulled = false; geometry.boundingSphere = BIG; this.rangeMesh = true; this.dirty = true; all.add(this);
    this.onBeforeRender = (r, scene, camera) => { let q = this.view; if (camera !== ctx.camera || this.turn !== ctx.engine.frame) { /* another camera, or no culling module at work: by the frustum alone */ q = this.other; q.clear(); fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); const c = camera.position, b = this.bytes; for (const a of this.ranges) if (a.main && a.count && (camera === ctx.camera || a.r > 0.012 * Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z)) && fr.intersectsBox(a.box)) q.push(a.start, a.count, b); } cur = q; this.geometry.setDrawRange(0, q.total); };
    this.onBeforeShadow = () => { cur = this.shade; this.geometry.setDrawRange(0, this.shade.total); }; this.onAfterRender = this.onAfterShadow = () => { cur = null; };
  }
  get bytes() { return this.geometry.index.array ? this.geometry.index.array.BYTES_PER_ELEMENT : this.ibytes; }
  range(start, count, box, o) { const c = box.getCenter(new THREE.Vector3()), r = { start, count, box, x: c.x, y: c.y, z: c.z, r: box.getSize(new THREE.Vector3()).length() / 2, main: true, shadow: this.castShadow, reach: 1e9, after: 0, hidden: false, thin: 0, ...o }; this.ranges.push(r); this.dirty = true; return r; }
  /** cells from core/chunk.js, tile corner at ox, oz */
  cells(C, ox, oz, o) { for (let i = 0; i < C.length; i += 8) this.range(C[i], C[i + 1], new THREE.Box3(new THREE.Vector3(C[i + 2] + ox, C[i + 3], C[i + 4] + oz), new THREE.Vector3(C[i + 5] + ox, C[i + 6], C[i + 7] + oz)), o); return this; }
  /** culling module, once a frame */
  prepare(frustum, p, px) {
    const q = this.view, b = this.bytes; this.turn = this.ctx.engine.frame; q.clear(); if (this.visible) for (const a of this.ranges) { if (!a.main || a.hidden || !a.count || !frustum.intersectsBox(a.box)) continue; if (a.thin && a.thin < Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z) * px) continue; q.push(a.start, a.count, b); }
    if (q.n) this.layers.mask |= 1; else this.layers.mask = this.layers.mask & ~1 | 2;
  }
  /** lighting module, before a cascade is drawn: accept(range, reach) -> bool */
  shadows(accept) { const q = this.shade, b = this.bytes; q.clear(); for (const a of this.ranges) if (a.shadow && a.count && accept(a, a.reach, a.after)) q.push(a.start, a.count, b); return q.n > 0; }
  dispose() { all.delete(this); this.geometry.dispose(); }
}
class Space { constructor(n) { this.free = [[0, n]]; }
  take(n) { for (let i = 0; i < this.free.length; i++) { const f = this.free[i]; if (f[1] < n) continue; const a = f[0]; f[0] += n; f[1] -= n; if (!f[1]) this.free.splice(i, 1); return a; } return -1; }
  give(a, n) { const F = this.free; let i = 0; while (i < F.length && F[i][0] < a) i++; F.splice(i, 0, [a, n]); if (i + 1 < F.length && a + n === F[i + 1][0]) { F[i][1] += F[i + 1][1]; F.splice(i + 1, 1); } if (i && F[i - 1][0] + F[i - 1][1] === a) { F[i - 1][1] += F[i][1]; F.splice(i, 1); } } }
export class Pages {
  /** opt: {verts, indices per page, cast, receive, renderOrder, name, size: page origin grid in m} */
  constructor(ctx, parent, material, opt = {}) { this.ctx = ctx; this.parent = parent; this.mat = material; this.opt = { verts: 60000, indices: 110000, cast: false, receive: true, renderOrder: 0, name: material.name || 'pages', ...opt }; this.pages = []; }
  /** attrs: {name: [typed array, item size, normalized]}, index: typed array, origin: where position 0,0,0 is; box: world Box3 */
  add(attrs, index, origin, box, o) {
    const nv = attrs.position[0].length / 3, ni = index.length; let P = null, v = -1, i = -1; for (const q of this.pages) { if (Math.hypot(origin.x - q.ox, origin.z - q.oz) > 6000) continue; v = q.vs.take(nv); if (v < 0) continue; i = q.is.take(ni); if (i < 0) { q.vs.give(v, nv); continue; } P = q; break; }
    if (!P) { const O = this.opt, V = Math.max(O.verts, nv), I = Math.max(O.indices, ni), g = new THREE.BufferGeometry(); for (const k in attrs) { const [a, n, norm] = attrs[k]; const b = new THREE.BufferAttribute(new a.constructor(V * n), n, !!norm); b.onUpload(ONCE); g.setAttribute(k, b); } g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1).onUpload(ONCE));
      const m = new RangeMesh(this.ctx, g, this.mat), ox = Math.round(origin.x / 256) * 256, oz = Math.round(origin.z / 256) * 256; m.position.set(ox, 0, oz); m.updateMatrix(); m.updateMatrixWorld(true); m.matrixAutoUpdate = false; m.castShadow = O.cast; m.receiveShadow = O.receive; m.renderOrder = O.renderOrder; m.name = O.name; if (O.reflect === false) m.userData.reflect = false; this.parent.add(m); P = { m, ox, oz, vs: new Space(V), is: new Space(I), used: 0 }; this.pages.push(P); v = P.vs.take(nv); i = P.is.take(ni); }
    const g = P.m.geometry, dx = origin.x - P.ox, dy = origin.y || 0, dz = origin.z - P.oz; for (const k in attrs) { const [a, n] = attrs[k], b = g.attributes[k]; if (k === 'position') { const d = b.array; for (let j = 0, w = v * 3; j < a.length; j += 3, w += 3) { d[w] = a[j] + dx; d[w + 1] = a[j + 1] + dy; d[w + 2] = a[j + 2] + dz; } } else b.array.set(a, v * n); b.addUpdateRange(v * n, a.length); b.needsUpdate = true; }
    const X = g.index, d = X.array; for (let j = 0; j < ni; j++) d[i + j] = index[j] + v; X.addUpdateRange(i, ni); X.needsUpdate = true; const r = P.m.range(i, ni, box, o); r.P = P; r.v = v; r.nv = nv; r.i0 = i; r.ni = ni; P.used++; return r;
  }
  remove(r) { const P = r.P; if (!P) return; r.P = null; const L = P.m.ranges, k = L.indexOf(r); if (k >= 0) { L[k] = L[L.length - 1]; L.pop(); } P.vs.give(r.v, r.nv); P.is.give(r.i0, r.ni); if (!--P.used) { this.parent.remove(P.m); P.m.dispose(); this.pages.splice(this.pages.indexOf(P), 1); } }
}
