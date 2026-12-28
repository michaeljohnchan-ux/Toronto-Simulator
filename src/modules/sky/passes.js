import * as THREE from 'three';
import * as G from './glsl.js';

const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
export const fullscreenTriangle = tri;
export const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace, ...o });
export const raw = (fragmentShader, uniforms, defines = {}, vertexShader = G.VERT) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });

/** Draws full-screen passes into (parts of) render targets without disturbing renderer state. */
export class Blit {
  constructor(renderer) { this.r = renderer; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.mesh = new THREE.Mesh(tri); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); }
  begin() { const r = this.r; this.s = [r.getRenderTarget(), r.getActiveCubeFace(), r.getActiveMipmapLevel(), r.autoClear, r.xr.enabled]; r.autoClear = false; r.xr.enabled = false; }
  end() { const r = this.r, s = this.s; r.autoClear = s[3]; r.xr.enabled = s[4]; r.setRenderTarget(s[0], s[1], s[2]); }
  /** rows: [y0,y1) scissor band, or null for all */
  draw(mat, target, rows = null, face = 0, lod = 0) {
    const w = target.width >> lod, h = target.height >> lod; target.viewport.set(0, 0, w, h); target.scissorTest = !!rows; if (rows) target.scissor.set(0, rows[0], w, rows[1] - rows[0]);
    this.r.setRenderTarget(target, face, lod); this.mesh.material = mat; this.r.render(this.scene, this.cam); target.viewport.set(0, 0, target.width, target.height); target.scissorTest = false;
  }
}

/** Transmittance / multi-scattering / sky-view tables. Refreshed only when their inputs move. */
export class Atmosphere {
  constructor(blit) {
    this.blit = blit; this.mie = new THREE.Vector2(0.01, 0.011);
    this.trans = rt(256, 64); this.ms = rt(32, 32); this.view = rt(192, 128); this.view.texture.wrapS = THREE.ClampToEdgeWrapping;
    const uMie = { value: this.mie }, uTrans = { value: this.trans.texture };
    this.mT = raw(G.F_TRANS, { uRes: { value: new THREE.Vector2(256, 64) }, uMie }); this.mM = raw(G.F_MS, { uRes: { value: new THREE.Vector2(32, 32) }, uMie, uTrans, uAlbedo: { value: 0.2 } });
    this.mV = raw(G.F_SKYVIEW, { uRes: { value: new THREE.Vector2(192, 128) }, uMie, uTrans, uMS: { value: this.ms.texture }, uE: { value: new THREE.Vector3() }, uSunMu: { value: 0 }, uCamR: { value: 6360.1 } });
    this.last = { mie: -1, alb: -1, mu: -9, h: -1, e: new THREE.Vector3() };
  }
  /** E = source irradiance above the atmosphere (display units), mu = sin(altitude) of the source */
  update(mieS, albedo, mu, camKm, E) {
    const l = this.last, b = this.blit; let any = false;
    if (Math.abs(mieS - l.mie) > l.mie * 0.01 || Math.abs(albedo - l.alb) > 0.02) { this.mie.set(mieS, mieS * 1.11); this.mM.uniforms.uAlbedo.value = albedo; l.mie = mieS; l.alb = albedo; b.draw(this.mT, this.trans); b.draw(this.mM, this.ms); any = true; }
    if (any || Math.abs(mu - l.mu) > 0.0002 || Math.abs(camKm - l.h) > 0.02 + l.h * 0.03 || Math.abs(E.x - l.e.x) > l.e.x * 0.004) { const u = this.mV.uniforms; u.uSunMu.value = l.mu = mu; u.uCamR.value = 6360.05 + camKm; l.h = camKm; u.uE.value.copy(E); l.e.copy(E); b.draw(this.mV, this.view); any = true; }
    return any;
  }
}
/** CPU twin of the transmittance integral: colour of a source at sin-altitude mu seen from hKm. */
export function transmittance(mu, hKm, mieExt, out) {
  const r = 6360 + hKm, disc = r * r * (mu * mu - 1) + 6460 * 6460, tm = -r * mu + Math.sqrt(disc); let a = 0, m = 0, o = 0, t0 = 0;
  for (let i = 1; i <= 32; i++) { const q = i / 32, t1 = tm * q * q, dt = t1 - t0, t = t0 + dt * 0.5, h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - 6360); a += Math.exp(-h / 8) * dt; m += Math.exp(-h / 1.25) * dt; o += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt; t0 = t1; }
  return out.set(Math.exp(-(5.802e-3 * a + mieExt * m + 0.65e-3 * o)), Math.exp(-(13.558e-3 * a + mieExt * m + 1.881e-3 * o)), Math.exp(-(33.1e-3 * a + mieExt * m + 0.085e-3 * o)));
}

/** Volumetric cloud dome, ray-marched a few rows per frame into the spare of three panoramas; the two finished ones are
    re-projected with the wind and cross-faded, so a full-quality sky costs a fraction of a millisecond per frame. */
export class CloudDome {
  constructor(blit, tex, live, q, calm) {
    this.blit = blit; this.live = live; const [w, h, steps, l, cyc] = [[1024, 320, 36, 4, 2], [2048, 640, 56, 5, 1.2], [3072, 960, 80, 6, 1]][q]; Object.assign(this, { w, h, calm, cycle: calm ? Math.max(cyc, 2.4) : cyc });
    this.slots = [0, 1, 2].map(() => { const t = rt(w, h); t.texture.wrapS = THREE.RepeatWrapping; return { t, P: new THREE.Vector4(), off: new THREE.Vector2(), mid: 1500, valid: 0 }; });
    this.mat = raw(G.F_DOME, { uRes: { value: new THREE.Vector2(w, h) }, uCam: { value: new THREE.Vector3() }, uLightDir: { value: new THREE.Vector3(0, 1, 0) }, uFull: { value: 0 }, uSeed: { value: 0 }, ...frozen(tex) }, { STEPS: steps, LSTEPS: l });
    const s = this.sh = q ? 512 : 256; this.span = q ? 18000 : 20000; this.shSlots = [0, 1].map(() => ({ t: rt(s, s, { type: THREE.UnsignedByteType }), x: 0, z: 0, off: new THREE.Vector2(), dir: new THREE.Vector2() }));
    this.shMat = raw(G.F_CSHADOW, { uRes: { value: new THREE.Vector2(s, s) }, uRect: { value: new THREE.Vector4() }, uLightDir: { value: new THREE.Vector3(0, 1, 0) }, ...frozen(tex) }); this.row = 0; this.shRow = 0; this.count = 0; this.boost = 0;
  }
  freeze(mat, lightDir) { const u = mat.uniforms, l = this.live; u.uLightDir.value.copy(lightDir); for (const k of ['uCl', 'uCl2', 'uCl3', 'uMix', 'uWindOff']) u[k].value.copy(l[k].value); }
  beginDome(cam, dir) {
    const s = this.slots[2], u = this.mat.uniforms, l = this.live; this.freeze(this.mat, dir); const full = cam.y > l.uCl.value.x - 250 ? 1 : 0; u.uCam.value.copy(cam); u.uFull.value = full; u.uSeed.value = this.calm ? 0 : this.count++ % 16;
    s.P.set(cam.x, cam.y, cam.z, full); s.off.set(l.uWindOff.value.x, l.uWindOff.value.y); s.mid = l.uCl.value.x + l.uCl.value.y * 0.25; s.valid = 1; s.dir = (s.dir || new THREE.Vector3()).copy(dir); this.row = 0;
  }
  beginShadow(cam, dir) {
    const s = this.shSlots[1], u = this.shMat.uniforms, l = this.live; this.freeze(this.shMat, dir); const g = this.span / this.sh * 8, k = Math.max(dir.y, 0.03); s.dir.set(dir.x / k, dir.z / k);
    s.x = Math.round((cam.x - cam.y * s.dir.x) / g) * g - this.span / 2; s.z = Math.round((cam.z - cam.y * s.dir.y) / g) * g - this.span / 2; s.off.set(l.uWindOff.value.x, l.uWindOff.value.y); u.uRect.value.set(s.x, s.z, this.span, 0); this.shRow = 0;
  }
  /** everything now (first frame, instant weather change, teleport) */
  flush(cam, dir) {
    const bands = 8; this.beginDome(cam, dir); for (let i = 0; i < bands; i++) this.blit.draw(this.mat, this.slots[2].t, [Math.floor(this.h * i / bands), Math.floor(this.h * (i + 1) / bands)]);
    this.rotate(); this.solo = true; this.boost = 0; this.beginDome(cam, dir); this.beginShadow(cam, dir); this.blit.draw(this.shMat, this.shSlots[1].t); this.shSlots.reverse(); this.beginShadow(cam, dir);
  }
  rotate() { this.slots.push(this.slots.shift()); this.solo = false; }
  update(dt, cam, dir) {
    const cur = this.slots[1]; if (cur.dir && cur.dir.dot(dir) < 0.9998) this.boost = 1; const cyc = this.boost ? 0.25 : this.cycle, d = Math.min(dt, 0.02); /* a slow computer gets a slower sky, not more work per frame, which would make it slower still */
    const n = Math.max(4, Math.ceil(this.h * d / cyc)), r1 = Math.min(this.h, this.row + n); this.blit.draw(this.mat, this.slots[2].t, [this.row, r1]); this.row = r1; if (this.row >= this.h) { this.rotate(); this.boost = 0; this.beginDome(cam, dir); this.done = true; }
    const m = Math.max(2, Math.ceil(this.sh * d / (cyc * 0.8))), q1 = Math.min(this.sh, this.shRow + m); this.blit.draw(this.shMat, this.shSlots[1].t, [this.shRow, q1]); this.shRow = q1; if (q1 >= this.sh) { this.shSlots.reverse(); this.beginShadow(cam, dir); }
  }
  /** after flush() the newest dome is shown alone until the next one completes */
  get mix() { return this.solo ? 1 : this.row / this.h; }
  dispose() { this.slots.forEach(s => s.t.dispose()); this.shSlots.forEach(s => s.t.dispose()); this.mat.dispose(); this.shMat.dispose(); }
}
const frozen = (tex) => ({ uShape: { value: tex.shape }, uDetail: { value: tex.detail }, uWeather: { value: tex.weather }, uCl: { value: new THREE.Vector4() }, uCl2: { value: new THREE.Vector4() }, uCl3: { value: new THREE.Vector4() }, uMix: { value: new THREE.Vector4() }, uWindOff: { value: new THREE.Vector3() } });

// ---- environment cube + GGX prefilter in three's r188 PMREM layout (cube mips, lod = maxLod * r * (2 - r)) ----
const F_DIR = /* glsl */`uniform int uFace; uniform float uSize; vec3 faceDir(){ vec2 p=gl_FragCoord.xy/uSize*2.-1.; // GL cube face axes
 vec3 d=uFace==0?vec3(1.,-p.y,-p.x):uFace==1?vec3(-1.,-p.y,p.x):uFace==2?vec3(p.x,1.,p.y):uFace==3?vec3(p.x,-1.,-p.y):uFace==4?vec3(p.x,-p.y,1.):vec3(-p.x,-p.y,-1.); return normalize(d); }`;
const F_GGX = /* glsl */`precision highp float; precision highp int; out vec4 o; uniform samplerCube uEnv; uniform float uRough,uBias; uniform int uN; ${F_DIR}
void main(){ vec3 N=faceDir(); if(uRough<.001){ o=textureLod(uEnv,N,0.); return; } float a=uRough*uRough,a2=a*a; vec3 up=abs(N.z)<.999?vec3(0.,0.,1.):vec3(1.,0.,0.),T=normalize(cross(up,N)),B=cross(N,T); vec4 s=vec4(0.);
 for(int i=0;i<uN;i++){ float x=(float(i)+.5)/float(uN),iq=1./(1.-x+a2*x),nl=(1.-x-a2*x)*iq; if(nl<=0.) continue; float ph=float(i)*2.39996323,st=2.*a*sqrt(x*(1.-x))*iq; vec3 L=N*nl+(T*cos(ph)+B*sin(ph))*st; s+=vec4(textureLod(uEnv,L,max(log2(a2*iq)+uBias,0.)).rgb*nl,nl); }
 o=vec4(s.rgb/s.w,1.); }`;
const F_INT = /* glsl */`precision highp float; precision highp int; out vec4 o; uniform samplerCube uEnv; uniform float uRough,uLod; uniform int uN; ${F_DIR}
void main(){ vec3 N=faceDir(); float a2=pow(uRough,4.),ts=2./float(uN); vec4 s=vec4(0.); for(int f=0;f<3;f++)for(int y=0;y<uN;y++)for(int x=0;x<uN;x++){ vec2 uv=(vec2(x,y)+.5)*ts-1.; vec3 d=f==0?vec3(1.,uv):f==1?vec3(uv.x,1.,uv.y):vec3(uv,1.); float id=inversesqrt(1.+dot(uv,uv)),nl=dot(N,d); d*=nl<0.?-1.:1.; nl=abs(nl)*id; float k=1.+a2+(a2-1.)*nl,w=nl*id*id*id/(k*k); s+=vec4(textureLod(uEnv,d,uLod).rgb*w,w); } o=vec4(s.rgb/s.w,1.); }`;
export class EnvCapture {
  constructor(blit, skyUniforms, q) {
    this.blit = blit; const size = this.size = q ? 256 : 128; this.max = Math.log2(size) - 3; const base = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.LinearSRGBColorSpace };
    this.src = new THREE.WebGLCubeRenderTarget(size, { ...base, generateMipmaps: true });
    this.out = [0, 1].map(() => { const t = new THREE.WebGLCubeRenderTarget(size, { ...base, generateMipmaps: false }); for (let l = 0; l <= this.max; l++) t.texture.mipmaps.push({ width: size >> l, height: size >> l }); t.texture.name = 'skyPMREM'; t.texture.isPMREMTexture = true; return t; });
    const uFace = this.uFace = { value: 0 }, uSize = this.uSize = { value: size }, uEnv = { value: this.src.texture };
    this.mSky = raw(`${G.F_SKY.replace('precision highp float;', 'precision highp float; out vec4 o;')} ${F_DIR} void main(){ o=vec4(min(sky(faceDir(),0.).rgb,vec3(60.)),1.); }`, { ...skyUniforms, uFace, uSize }, { ENV: 1 });
    this.mG = raw(F_GGX, { uEnv, uFace, uSize, uRough: { value: 0 }, uBias: { value: 0 }, uN: { value: q ? 48 : 24 } }); this.mI = raw(F_INT, { uEnv, uFace, uSize, uRough: { value: 1 }, uLod: { value: 0 }, uN: { value: q ? 16 : 8 } }); this.mI.uniforms.uLod.value = Math.log2(size / this.mI.uniforms.uN.value); this.nInt = q ? 3 : 2;
    this.jobs = []; for (let f = 0; f < 6; f++) this.jobs.push([-1, f, f]); for (let l = 0; l <= this.max; l++) { if (size >> l > 64) for (let f = 0; f < 6; f++) this.jobs.push([l, f, f]); else this.jobs.push([l, 0, 5]); } this.j = -1;
  }
  start() { if (this.j < 0) this.j = 0; }
  get idle() { return this.j < 0; }
  /** one small job per call; returns a finished PMREM texture on the last one */
  step() {
    if (this.j < 0) return null; const [l, f0, f1] = this.jobs[this.j], b = this.blit, dst = this.out[1];
    for (let f = f0; f <= f1; f++) { this.uFace.value = f;
      if (l < 0) { this.uSize.value = this.size; this.src.texture.mipmapsAutoUpdate = f === 5; b.draw(this.mSky, this.src, null, f, 0); }
      else { const r = 1 - Math.sqrt(1 - l / this.max); this.uSize.value = this.size >> l; let m; if (l > this.max - this.nInt) { m = this.mI; m.uniforms.uRough.value = r; } else { m = this.mG; m.uniforms.uRough.value = r; m.uniforms.uBias.value = r > 0 ? Math.log2(this.size) + 0.5 * Math.log2(6 / (m.uniforms.uN.value * r ** 4)) + 0.5 : 0; } b.draw(m, dst, null, f, l); } }
    if (++this.j < this.jobs.length) return null; this.j = -1; this.out.reverse(); return this.out[0].texture;
  }
  all() { this.j = 0; let t = null; while (!t) t = this.step(); return t; }
}
