/* Cascaded shadow maps for the key light (sun or moon) in one depth atlas.
   Nested, sphere-fitted, texel-snapped cascades: they never shimmer when the camera turns or moves. The far ones are refreshed every few frames.
   three's own WebGLShadowMap draws the casters (so instancing, skinning, morphs, batching, alpha tests, mesh.customDepthMaterial and onBeforeShadow all work),
   but it gets our flat, pre-culled caster list and our atlas viewport instead of walking the scene for every cascade. */
import * as THREE from 'three';
import { U, set, tier } from './shared.js';
/* A mesh may limit itself: userData.reach = metres from the camera up to which it casts; userData.castFor(accept, cascade) -> bool decides alone; accept({x,y,z,r}, reach) is the test of the cascade. */
const V = () => new THREE.Vector3(), ALWAYS = { intersectsSphere: () => true, intersectsObject: () => true, intersectsBox: () => true, intersectsSprite: () => true, containsPoint: () => true };
const EVERY = [1, 2, 4, 8], EVERY_LOW = [1, 4, 6, 8], BACK = 3200, MARGIN = [0.1, 0.3, 0.5, 0.6];      // refresh rate in frames; how far (rad) the view may turn before a cascade is drawn again
/* Simple areas: nothing there moves but the player. The far cascades hold only what stands still and are kept until the sun, the view or the set of things has changed; the near ones run at half rate while the camera rests. A car or any other moving thing about: everything as usual. */
const FIXED = new Set(['blockout', 'structures', 'ground', 'cntower']), BODY = new Set(['people', 'people-items']), FWD = V(), POS = V(), RIGHT = V(), UP = V(), CTR = V(), OFF = V();

export class Cascades {
  constructor(ctx) {
    this.ctx = ctx; this.r = ctx.renderer; this.frame = 0; this.dir = V().set(0, 1, 0); this.want = V().set(0, 1, 0); this.on = false; this.scale = 1; this.count = 0; this.list = []; this.pool = []; this.stats = { casters: 0, drawn: 0 };
    this.slots = []; this.planes = new Float64Array(12); this.far_ = []; this.calm = false; this.sig = 0; this.keeps = !!ctx.area?.simple; this.root = { visible: true, layers: { test: () => false }, children: [], isMesh: false }; this.origin = V();
    const sm = this.r.shadowMap; this.orig = sm.render; sm.render = (lights, scene, camera) => { this.orig.call(sm, lights, scene, camera); if (scene === ctx.scene) this.render(camera); };
    this.build(ctx.quality);
  }
  build(q) {
    const S = this.size = Math.min(q.shadowMap, 4096), n = this.n = Math.max(1, Math.min(4, q.cascades)), cols = n > 1 ? 2 : 1, rows = Math.ceil(n / 2) || 1; this.tier = tier(q); this.map?.depthTexture?.dispose(); this.map?.dispose();
    const W = cols * S, H = rows * S, rev = this.r.state.buffers.depth.getReversed(); this.W = W; this.H = H;
    this.map = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, type: THREE.UnsignedByteType, generateMipmaps: false }); const d = this.map.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    d.format = THREE.DepthFormat; d.compareFunction = rev ? THREE.GreaterEqualCompare : THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = 'sunShadowAtlas'; this.map.scissorTest = true; U.uTsShadow.value = d; this.r.initRenderTarget(this.map); /* must exist with its compare mode even before the first shadow pass */
    this.casc = Array.from({ length: n }, (_, i) => {
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cam.matrixAutoUpdate = false; const vp = new THREE.Vector4(i % 2, i >> 1, 1, 1);
      const sh = { camera: cam, map: this.map, mapPass: null, mapSize: new THREE.Vector2(S, S), autoUpdate: true, needsUpdate: true, matrix: new THREE.Matrix4(), _ext: new THREE.Vector2(cols, rows), getFrameExtents() { return this._ext; }, getViewportCount: () => 1, getViewport: () => vp, getCamera: () => cam, getFrustum: () => ALWAYS, updateMatrices() { }, isPointLightShadow: false };
      return { i, cam, fwd: V(), pos: V(), right: V(), up: V(), L: V(), kept: false, sig: 0, light: { shadow: sh, isPointLight: false, isLight: true }, valid: false, R: 0, c: V(), wrote: -1, rows: new Float32Array(12) };
    });
    this.force = true;
  }
  splits() {                       // far distances; at altitude everything slides outwards, quantised so texels stay put
    const { ctx, n } = this, p = ctx.camera.position, g = Math.max(0, p.y - ctx.heightAt(p.x, p.z)), k = Math.max(1, g / 55); if (k > this.scale * 1.18 || k < this.scale / 1.18) this.scale = k < 1.1 ? 1 : k;
    const s = this.scale, first = (n > 2 ? 13 : 32) * Math.max(1, s * 5 / (n > 2 ? 1 : 2) * (s > 1 ? 1 : 0.2)), far = Math.max(ctx.quality.shadowFar * Math.min(1 + (s - 1) * 0.55, 9), first * 2.2); this.far = far;
    const f = this.far_; for (let i = 0; i < n; i++) f[i] = n === 1 ? far : first * Math.pow(far / first, Math.pow(i / (n - 1), 1.05)); return f;
  }
  render(camera) {
    const main = this.ctx.camera; if (camera !== main || this.last === this.ctx.engine.frame || !this.on) return; this.last = this.ctx.engine.frame; this.frame++;
    const r = this.r, rev = r.state.buffers.depth.getReversed();
    if (this.dir.dot(this.want) < 0.9999985 || this.force) { const jump = this.dir.dot(this.want) < 0.9995; this.dir.copy(this.want); if (jump) this.force = true; }
    const L = this.dir, right = RIGHT.set(L.z, 0, -L.x); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize(); const up = UP.crossVectors(L, right).normalize();
    const mask = main.layers.mask; main.layers.mask |= 2;      // layer 1: hidden from the camera by the culling module, but still casting shadows
    const f = this.splits(), ty = Math.tan(main.fov * Math.PI / 360) / main.zoom, t2 = ty * ty * (1 + main.aspect * main.aspect), fwd = FWD.set(0, 0, -1).transformDirection(main.matrixWorld), pos = POS.setFromMatrixPosition(main.matrixWorld);
    const ev = this.tier ? EVERY : EVERY_LOW, hv = Math.atan(ty), hh = Math.atan(ty * main.aspect), e = main.matrixWorld.elements, low = pos.y - Math.max(6, pos.y - this.ctx.heightAt(pos.x, pos.z)) - 12, held = this.n > 1 ? Math.min(2, this.n - 1) : 9; let collected = false, drawn = 0;
    for (const c of this.casc) {
      const fi = f[c.i], big = t2 >= 1, cd = big ? fi : fi * (1 + t2) / 2, R = Math.ceil((big ? fi * Math.sqrt(t2) : cd) * (c.i ? 1.06 : 1.02) * 4) / 4;
      const turned = fwd.dot(c.fwd), gone = pos.distanceTo(c.pos), keep = this.calm && c.i >= held;
      if (!this.force && c.valid && Math.abs(R - c.R) < 1e-3 && turned > c.turn && keep === c.kept) { if (keep ? (this.frame + c.i) % ev[c.i] || c.sig === this.sig && turned > 0.99995 && gone < R * 0.02 && c.L.dot(L) > 0.99999999 : (this.frame + c.i) % (ev[c.i] * (this.calm && gone < 1e-4 && turned > 0.9999999 ? 2 : 1))) continue; }
      c.fwd.copy(fwd); c.pos.copy(pos); c.turn = Math.cos(MARGIN[c.i] * 0.7); c.kept = keep; this.count++;
      const texel = 2 * R / this.size, ctr = CTR.copy(pos).addScaledVector(fwd, cd), x = Math.floor(ctr.dot(right) / texel) * texel, y = Math.floor(ctr.dot(up) / texel) * texel, z = Math.floor(ctr.dot(L) / 4) * 4;
      const range = BACK + 2 * R + 400, cam = c.cam; c.R = R; c.texel = texel; c.range = range; c.valid = true; c.x = x; c.y = y; c.z = z;
      cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = 0; cam.far = range; cam._reversedDepth = rev; cam.updateProjectionMatrix();
      const top = z + BACK + R, o = OFF.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(L, top); cam.matrixWorld.makeBasis(right, up, L).setPosition(o); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.matrix.copy(cam.matrixWorld); cam.matrixWorldAutoUpdate = false;
      c.right.copy(right); c.up.copy(up); c.L.copy(L); c.top = top;
      if (!collected) { this.collect(); collected = true; } c.sig = this.sig;
      this.ctx.events.emit('shadow:cascade', c);      // shadow-only casters (see slot()) pick what this cascade needs
      const out = this.root.children; out.length = 0; const minR = c.i ? texel * (this.tier ? 1.6 : 2.5) : 0, from = c.i ? f[c.i - 1] : 0;
      // view planes through the camera, opened by the margin: a caster counts only if its shadow can fall into the view
      const pl = this.planes, slack = keep ? R * 0.02 : 0; let np = 0; for (let j = 0; j < 4; j++) { const w = (j < 2 ? hh : hv) + MARGIN[c.i]; if (w > 1.5) continue; const ax = j < 2 ? 0 : 4, k = j & 1 ? -1 : 1, cs = Math.cos(w), sn = Math.sin(w); pl[np++] = k * cs * e[ax] - sn * e[8]; pl[np++] = k * cs * e[ax + 1] - sn * e[9]; pl[np++] = k * cs * e[ax + 2] - sn * e[10]; }
      const ly = Math.max(L.y, 0.08), accept = (q, reach, after = 0) => { if (reach < from || from < after) return false; const er = q.r; if (er < 1e8) { if (er < minR) return false; const px = right.x * q.x + right.y * q.y + right.z * q.z - x, py = up.x * q.x + up.y * q.y + up.z * q.z - y; if (Math.abs(px) > R + er || Math.abs(py) > R + er) return false; const pz = L.x * q.x + L.y * q.y + L.z * q.z; if (pz - er > top || pz + er < top - range) return false;
        const dx = q.x - pos.x, dy = q.y - pos.y, dz = q.z - pos.z; if (reach < 1e8 && dx * dx + dz * dz > (reach + er) * (reach + er)) return false; const s = Math.min(Math.max(q.y + er - low, 0) / ly, 900); for (let i = 0; i < np; i += 3) { const a = pl[i] * dx + pl[i + 1] * dy + pl[i + 2] * dz + slack; if (a < -er && a - s * (pl[i] * L.x + pl[i + 1] * L.y + pl[i + 2] * L.z) < -er) return false; } } return true; }; this.accept = accept;
      for (let i = 0; i < this.list.length; i++) { const q = this.list[i], o = q.o; if (keep && !q.fixed) continue; if (o.rangeMesh ? o.shadows(accept) : o.userData.castFor ? o.userData.castFor(accept, c) : accept(q, o.userData.reach ?? 1e9)) out.push(o); }
      for (const o of this.slots) if (o.userData.cascade === c.i) { o.visible = true; out.push(o); }
      drawn += out.length; const S = this.size; this.map.scissor.set((c.i % 2) * S, (c.i >> 1) * S, S, S);
      this.orig.call(r.shadowMap, [c.light], this.root, main); for (const o of this.slots) o.visible = false;
    }
    main.layers.mask = mask; if (collected) { this.stats.casters = this.list.length; this.stats.drawn = drawn; } this.force = false; this.root.children.length = 0; this.write(pos, rev);
  }
  /** uniforms: light-space rows relative to an origin near the camera, computed in doubles */
  write(pos, rev) {
    const O = this.origin.set(Math.round(pos.x / 16) * 16, Math.round(pos.y / 16) * 16, Math.round(pos.z / 16) * 16), cols = this.W / this.size, rows = this.H / this.size;
    for (const c of this.casc) { const k = 5 + c.i * 4, h = 0.5 / c.R, z = (rev ? 1 : -1) / c.range;
      set(k, c.right.x * h, c.right.y * h, c.right.z * h, (c.right.dot(O) - c.x) * h + 0.5); set(k + 1, c.up.x * h, c.up.y * h, c.up.z * h, (c.up.dot(O) - c.y) * h + 0.5);
      set(k + 2, c.L.x * z, c.L.y * z, c.L.z * z, rev ? 1 - (c.top - c.L.dot(O)) / c.range : (c.top - c.L.dot(O)) / c.range); set(k + 3, (c.i % 2) / cols, (c.i >> 1) / rows, 0, c.texel); }
    set(21, O.x, O.y, O.z, 1 / this.size); set(29, this.n, 0.0075, this.casc[0].range, 0);
  }
  /** o is drawn only into shadow maps, and only into cascade o.userData.cascade (null = not now); set it on the 'shadow:cascade' event */
  slot(o) { o.visible = false; o.castShadow = true; o.frustumCulled = false; o.userData.cascade = null; this.slots.push(o); }
  collect() {
    const L = this.list, P = this.pool; L.length = 0; let k = 0, fixed = false; const c = CTR;
    const add = (o) => { let e = P[k]; if (!e) P[k] = e = { o: null, x: 0, y: 0, z: 0, r: 0 }; k++; e.o = o; e.fixed = fixed; const g = o.geometry;
      let s = null; if (o.frustumCulled !== false) { if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh) { if (o.boundingSphere === null) o.computeBoundingSphere(); s = o.boundingSphere; } else { if (g.boundingSphere === null) g.computeBoundingSphere(); s = g.boundingSphere; } }
      if (s && s.radius >= 0) { c.copy(s.center).applyMatrix4(o.matrixWorld); e.x = c.x; e.y = c.y; e.z = c.z; e.r = s.radius * o.matrixWorld.getMaxScaleOnAxis(); } else e.r = 1e9; L.push(e); };
    const walk = (o) => { if (!o.visible) return; if (o.castShadow && (o.isMesh || o.isLine || o.isPoints) && o.layers.mask & 3 && o.material) { if (!(o.isInstancedMesh && o.count === 0)) { add(o); return; } } const ch = o.children; for (let i = 0; i < ch.length; i++) walk(ch[i]); };
    if (!this.keeps) { walk(this.ctx.scene); return; }
    let calm = true, sig = 0; if (this.ctx.scene.visible) for (const o of this.ctx.scene.children) { const n = L.length; fixed = FIXED.has(o.name); walk(o); if (fixed) for (let i = n; i < L.length; i++) sig = (Math.imul(sig, 31) + L[i].o.id * 64 + (L[i].o.ranges?.length || 0)) | 0; else if (L.length > n && !BODY.has(o.name)) calm = false; } this.calm = calm && !this.slots.length; this.sig = sig;
  }
  dispose() { this.r.shadowMap.render = this.orig; this.map.dispose(); }
}
