import * as THREE from 'three';
import { U as LU } from '../lighting/shared.js';
/** Half-resolution mirrored view of the big silhouettes for the water shader. Only objects tagged on layer 9 are drawn; tagging re-runs every second. */
const NOT = /^building-(shadow|guards)$/, SKIP = /^ground|people|crowd|ped|furniture|traffic|cars|transit|storefront|sign|grass|flower|rain|snow|puddle/i;
const LAYER = 9, V = () => new THREE.Vector3();
export class Reflection {
  constructor(ctx, D, U, lake) {
    this.ctx = ctx; this.D = D; this.U = U; this.lake = lake; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(LAYER); this.cam.matrixAutoUpdate = false; this.age = 9; this.f = 0; this.rt = null; this.rev = ctx.renderer.state.buffers.depth.getReversed();
    this.noSSR = new THREE.DataTexture(new Float32Array([0, 0, 0, 1e5]), 1, 1, THREE.RGBAFormat, THREE.FloatType); this.noSSR.needsUpdate = true; this.pos = V(); this.sph = new THREE.Sphere(); this.pl = new THREE.Vector4(); this.q = new THREE.Vector4(); this.sz = new THREE.Vector2(); this.inv = new THREE.Matrix4(); this.plane = 0;
  }
  tag() {
    const { scene, camera } = this.ctx, c = camera.position, night = this.ctx.env.night > .1; const small = this.ctx.quality.reflections > 1 ? .012 : .03;      // the waves break up anything smaller
    const walk = (o, force) => { if (!o.visible) return; const r = o.userData.reflect; if (r === false || NOT.test(o.name)) { o.layers.disable(LAYER); return; } const f = force || r === true;
      if (o.isLight) o.layers.enable(LAYER); else if (o.isMesh || o.isPoints || o.isSprite || o.isLine) { let on = f || o.name === 'sky' || o.name === 'stars'; const m = o.material;
        if (!on && !m?.userData?.water && !(Array.isArray(m) ? false : m?.isShaderMaterial && !o.isPoints && !o.isInstancedMesh && o.name === '')) { if (o.isPoints || o.isSprite) on = night; else { const g = o.geometry; if (g) { if (!g.boundingSphere) g.computeBoundingSphere(); let R = g.boundingSphere?.radius ?? 0; const s = o.matrixWorld.getMaxScaleOnAxis(); if (o.isInstancedMesh || o.isBatchedMesh) on = R * s > 2.6 && o.count > 0; else { this.sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); const d = Math.max(1, this.sph.center.distanceTo(c) - this.sph.radius); on = o.frustumCulled === false ? R > 20 : this.sph.radius / d > small; } } } }
        on ? o.layers.enable(LAYER) : o.layers.disable(LAYER); }
      for (const k of o.children) walk(k, f); };
    const ctxQ = this.ctx.quality.reflections, off = (o) => o.traverse(c => c.layers.disable(LAYER)); for (const o of scene.children) { if (SKIP.test(o.name) || (ctxQ < 2 && o.name === 'vegetation') || SKIP.test(o.children[0]?.name || '')) { if (!o.userData.mirOff || this.tags % 8 === 0) { o.userData.mirOff = true; off(o); } } else walk(o, false); } this.tags = (this.tags || 0) + 1;
  }
  pickPlane() { const c = this.ctx.camera, e = c.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l; if (this.D.lakeSDF(c.position.x, c.position.z) > -400) { this.plane = 0; return; } for (const d of [4, 12, 25, 50, 90]) { const w = this.D.inlandAt(c.position.x + fx * d, c.position.z + fz * d); if (w && w.kind !== 2 && Math.hypot(w.fx, w.fz) < .35) { this.plane = w.y; return; } } this.plane = 0; }
  /** is there open lake on the screen, not behind buildings? Looks along 15 directions. */
  lakeInView(cam) {
    const e = cam.matrixWorld.elements, C = this.ctx.services.get('culling'), half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) * 1.15 + .1, mid = Math.atan2(-e[10], -e[8]), x = e[12], z = e[14]; if (Math.abs(e[9]) > .8 || this.D.lakeSDF(x, z) > -25) return true;
    for (let i = -7; i <= 7; i++) { const a = mid + half * i / 7, cx = Math.cos(a), cz = Math.sin(a); for (let d = 12; d < 2500; d *= 1.35) if (this.D.lakeSDF(x + cx * d, z + cz * d) > 0) { if (!C?.hidden(x + cx * d, .5, z + cz * d, Math.min(d * .04, 12))) return true; } } return false;
  }
  update(dt) {
    const { ctx, U, cam } = this, R = ctx.renderer, main = ctx.camera, q = ctx.quality.reflections, P = U.uReflP.value; const now = performance.now(); this.age = (now - (this.last ?? -1e6)) / 1000; this.f++;
    const h = main.position.y - this.plane; const agl = Math.max(0, main.position.y - ctx.heightAt(main.position.x, main.position.z));
    // nothing to mirror: no lake within reach of the view, or standing in the streets behind the waterfront
    const dry = this.plane === 0 && (!this.lake.n || this.lake.near > 400 + agl * 5 || (agl < 25 && this.D.lakeSDF(main.position.x, main.position.z) < -250));
    if (!q || h > 1400 || h < .02 || dry) { P.y = 0; if (this.age > 1) { this.last = now; this.pickPlane(); } return; }
    if (this.age > 1 || !this.rt) { this.last = now; this.pickPlane(); this.tag(); }
    if (this.plane === 0 && agl < 40) { if (this.f - (this.looked ?? -99) >= 10) { this.looked = this.f; this.seen = this.lakeInView(main); } if (!this.seen) { P.y = 0; return; } }
    const n = q > 1 ? 2 : agl < 25 && this.lake.near > 60 ? 4 : ctx.quality.name === 'high' ? 2 : 3; if (this.rt && P.y > 0 && this.f - this.drawn < n) return; this.drawn = this.f;      // the shader projects with the matrix the picture was taken with, so an older one stays in place
    R.getDrawingBufferSize(this.sz); const k = q > 1 ? .75 : .5, w = Math.max(16, Math.round(this.sz.x * k)), ht = Math.max(16, Math.round(this.sz.y * k));
    if (!this.rt || this.rt.width !== w || this.rt.height !== ht) { this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, ht, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(w, ht, THREE.FloatType) }); this.rt.texture.name = 'waterMirror'; }
    // mirrored camera (position, view and up reflected in the plane)
    const e = main.matrixWorld.elements, m = cam.matrixWorld.elements, y = this.plane; for (let i = 0; i < 16; i++) m[i] = e[i]; m[1] = -e[1]; m[9] = -e[9]; m[5] = -e[5]; m[13] = 2 * y - e[13];
    // a reflection flips handedness; flipping the camera x axis back keeps triangle winding (the texture matrix takes care of the mirror image)
    m[0] = -m[0]; m[1] = -m[1]; m[2] = -m[2]; cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.position.setFromMatrixPosition(cam.matrixWorld); cam.near = main.near; cam.far = main.far; cam.fov = main.fov; cam.aspect = main.aspect;
    const rev = this.rev = R.state.buffers.depth.getReversed(); cam._reversedDepth = rev; cam.projectionMatrix.copy(main.projectionMatrix); cam.projectionMatrixInverse.copy(main.projectionMatrixInverse); if (rev && !main.reversedDepth) { cam.updateProjectionMatrix(); }
    // oblique near plane at the water surface
    const v = cam.matrixWorldInverse.elements, nx = v[4], ny = v[5], nz = v[6], d = -(nx * (v[13 - 1] + 0) + ny * v[13] + nz * v[14]) - (nx * v[4] + ny * v[5] + nz * v[6]) * (y - .04), pr = cam.projectionMatrix.elements;
    const C = this.pl.set(nx, ny, nz, d), Q = this.q.set((Math.sign(C.x) + pr[8]) / pr[0], (Math.sign(C.y) + pr[9]) / pr[5], -1, 1 / main.far), s = 1 / Math.max(1e-6, C.dot(Q));
    if (rev) { pr[2] = -s * C.x; pr[6] = -s * C.y; pr[10] = -1 - s * C.z; pr[14] = -s * C.w; } else { pr[2] = 2 * s * C.x; pr[6] = 2 * s * C.y; pr[10] = 2 * s * C.z + 1; pr[14] = 2 * s * C.w; }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const old = { rt: R.getRenderTarget(), sh: R.shadowMap.autoUpdate, ssr: LU.uTsPrev.value, near: 0 }; R.shadowMap.autoUpdate = false; LU.uTsPrev.value = this.noSSR; const au = ctx.scene.matrixWorldAutoUpdate;
    try { R.setRenderTarget(this.rt); R.clear(); R.render(ctx.scene, cam); } finally { R.setRenderTarget(old.rt); R.shadowMap.autoUpdate = old.sh; LU.uTsPrev.value = old.ssr; ctx.scene.matrixWorldAutoUpdate = au; }
    const M = U.uReflM.value; M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uReflI.value.copy(M).invert(); M.premultiply(BIAS); U.uRefl.value = this.rt.texture; U.uReflD.value = this.rt.depthTexture; P.set(y, 1, 1 / w, 1 / main.projectionMatrix.elements[5] * 0 + ht * main.projectionMatrix.elements[5] * .5);
  }
}
const BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, 1, 0, 0, 0, 0, 1);
