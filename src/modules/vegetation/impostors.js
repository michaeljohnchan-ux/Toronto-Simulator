import * as THREE from 'three';
import * as G from './glsl.js';
import { MODELS, MI, TAXA } from './species.js';
export const CLUMP = MODELS.length;            // two extra atlas cells: closed forest, scattered yard trees (64 m patches)
const CR = 40, GRID = 5;
/** Bakes every tree model from 36 hemisphere directions into one atlas (albedo detail / id / leaf / coverage + normal / AO), on the user's GPU, a model or two per frame. */
export class Impostors {
  constructor(ctx, uniforms, models) {
    this.r = ctx.renderer; this.u = uniforms; this.models = models; this.queue = []; this.px = Math.round(({ low: 64, medium: 96 })[ctx.quality.name] || 104); this.ss = ctx.quality.name === 'low' ? 2 : 4;
    const S = this.px * G.FR * GRID, o = { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 1 }; this.rt = new THREE.WebGLRenderTarget(S, S, o); this.size = S; this.rt.textures.forEach(t => t.generateMipmaps = false);
    uniforms.uImpA = { value: this.rt.textures[0] }; uniforms.uImpB = { value: this.rt.textures[1] }; uniforms.uGrid = { value: GRID }; uniforms.uFramePx = { value: this.px };
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.BAKE_VERT, fragmentShader: G.BAKE_FRAG, side: THREE.DoubleSide, uniforms: { uTree: { value: new THREE.Vector4() }, uFit: { value: new THREE.Vector4() }, uRev: { value: 0 }, uP: { value: new THREE.Vector4() }, uLeafA: uniforms.uLeafA, uLeafB: uniforms.uLeafB } });
    this.down = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: G.DOWN_FRAG, depthTest: false, depthWrite: false, uniforms: { tA: { value: null }, tB: { value: null }, uTexel: { value: 0 }, uSS: { value: this.ss } } });
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mesh.frustumCulled = false; this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down); this.quad.frustumCulled = false; this.cam = Object.assign(new THREE.Camera(), { updateProjectionMatrix() { } }); this.frames = new THREE.InstancedBufferAttribute(Float32Array.from({ length: G.FR * G.FR }, (_, i) => i), 1); this.done = new Set(); this.geos = new Map();
    const r = (s) => { const x = Math.sin(s * 127.1) * 43758.5; return x - Math.floor(x); };
    this.clumps = [0, 1].map(k => { const a = [], n = k ? 17 : 52; for (let i = 0; a.length < n && i < 900; i++) { const x = (r(i + k * 77) - .5) * 68, z = (r(i * 1.7 + 9 + k * 31) - .5) * 68; if (Math.hypot(x, z) > 36 || a.some(b => Math.hypot(b.x - x, b.z - z) < (k ? 12 : 7.2))) continue; a.push({ x, z, m: (k ? [MI.mapleA, MI.lindenA, MI.mapleY, MI.silverB, MI.spruceB, MI.crab] : [MI.mapleA, MI.oakB, MI.broadB, MI.silverB, MI.poplar, MI.lindenA])[Math.floor(r(i * 3.3) * 6)], s: .72 + .35 * r(i * 5.1), yaw: r(i * 7.7) * 6.28, id: .05 + .9 * r(i * 9.3) }); } return a; });
    uniforms.uMod.value[CLUMP].set(9, CR, 0, 0); uniforms.uMod.value[CLUMP + 1].set(7, CR, 0, 0);
  }
  /** re-bake all models for the current phenology */
  refresh() { this.queue = [...this.models.keys()].filter(i => this.models[i]); this.queue.push(CLUMP, CLUMP + 1); this.fresh = true; }
  add(i) { if (!this.queue.includes(i)) this.queue.push(i); }
  geo(i) { let g = this.geos.get(i); if (!g) { const s = this.models[i].midGeo; g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aMisc']) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index); g.setAttribute('iFrame', this.frames); g.instanceCount = G.FR * G.FR; this.geos.set(i, g); } return g; }
  step(max = 2) {
    let n = 0; while (this.queue.length && n < max) { const k = this.queue.findIndex(i => i < CLUMP ? this.models[i] : this.clumps[i - CLUMP].every(t => this.models[t.m])); if (k < 0) break; this.bake(this.queue.splice(k, 1)[0]); n++; }
    if (n && !this.queue.length || n && this.done.size % 6 === 0) { const gl = this.r.getContext(), p = this.r.properties; for (const t of this.rt.textures) { const w = p.get(t).__webglTexture; if (w) { this.r.state.bindTexture(gl.TEXTURE_2D, w); gl.generateMipmap(gl.TEXTURE_2D); } } this.r.state.unbindTexture(); }
    if (!this.queue.length && this.big && this.done.size >= MODELS.length + 2) { this.big.dispose(); this.big = null; } return n;
  }
  bake(i) {
    const r = this.r, S = this.px * G.FR * this.ss, U = this.mat.uniforms, u = this.u; if (!this.big) { this.big = new THREE.WebGLRenderTarget(S, S, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    const old = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), sm = r.shadowMap.enabled; r.shadowMap.enabled = false; r.setClearColor(0, 0); r.setRenderTarget(this.big); r.clear(); r.autoClear = false; U.uRev.value = r.state.buffers.depth.getReversed() ? 1 : 0;
    const pheno = (m) => { let t = TAXA.findIndex(t => t.models[0] === m && !t.name.includes('crimson')); if (t < 0) t = TAXA.findIndex(t => t.models.includes(m)); U.uP.value.copy(u.uPh.value[t]); }; this.scene.children = [this.mesh]; this.mesh.material = this.mat;
    try { const draw = (m) => { pheno(m); this.mesh.geometry = this.geo(m); r.render(this.scene, this.cam); };
    if (i < CLUMP) { const M = u.uMod.value[i]; U.uTree.value.set(0, 0, 0, 1); U.uFit.value.set(M.x, M.y, 0, 0); U.uFit.value.z = 0; draw(i); }
    else { const M = u.uMod.value[i]; for (const t of this.clumps[i - CLUMP]) { U.uTree.value.set(t.x, 0, t.z, t.s); U.uFit.value.set(M.x, M.y, t.id, t.yaw); draw(t.m); } }
    const D = this.down.uniforms; D.tA.value = this.big.textures[0]; D.tB.value = this.big.textures[1]; D.uTexel.value = 1 / S; this.scene.children = [this.quad]; const c = this.px * G.FR; r.setRenderTarget(this.rt); if (!this.cleared) { r.clear(); this.cleared = true; } this.rt.viewport.set((i % GRID) * c, Math.floor(i / GRID) * c, c, c); r.setRenderTarget(this.rt); r.render(this.scene, this.cam);
    this.done.add(i); } finally { this.rt.viewport.set(0, 0, this.size, this.size); r.setRenderTarget(old); r.setClearColor(cc, ca); r.autoClear = ac; r.shadowMap.enabled = sm; }
  }
}
