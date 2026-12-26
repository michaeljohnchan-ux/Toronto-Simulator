// Shared helpers for the civic landmarks (City Hall, Old City Hall, Osgoode Hall, ...). Ignored by the landmark loader (leading _).
// All civic landmarks use y: 0 (absolute heights above the lake) and a street-grid frame (u right, v toward the south).
import * as THREE from 'three';
import { MeshBuilder } from '../core/meshbuilder.js';

/** street-grid frame: origin (x,z) world, turned by deg. w([u,v]) -> world, uv([x,z]) -> frame */
export class Frame {
  constructor(x, z, deg = 17.5) { this.x = x; this.z = z; this.a = deg * Math.PI / 180; this.c = Math.cos(this.a); this.s = Math.sin(this.a); }
  w([u, v]) { return [this.x + u * this.c + v * this.s, this.z - u * this.s + v * this.c]; }
  uv([x, z]) { const a = x - this.x, b = z - this.z; return [a * this.c - b * this.s, a * this.s + b * this.c]; }
  poly(P) { return P.map(p => this.w(p)); }
  solid(P, y0, y1) { return { poly: this.poly(P), y0, y1 }; }
  /** walkable surface; y number or fn(u,v) */
  floor(P, y) { return typeof y === 'number' ? { poly: this.poly(P), y } : { poly: this.poly(P), yAt: (x, z) => { const q = this.uv([x, z]); return y(q[0], q[1]); } }; }
  /** thin wall solids along a (u,v) polyline */
  line(pts, t, y0, y1) { const o = []; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * t / 2, nz = (b[0] - a[0]) / l * t / 2, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], Y = (y) => typeof y === 'function' ? y(m[0], m[1]) : y;
    o.push(this.solid([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], Y(y0), Y(y1))); } return o; }
}
export const lerpTable = (T) => (t) => { if (t <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (t <= T[i][0]) { const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); } return T.at(-1)[1]; };
export const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
/** resample an open polyline as a Catmull-Rom curve with about `step` metres per segment */
export const smooth = (P, step = 2) => { const c = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal'), n = Math.max(2, Math.round(c.getLength() / step)); return c.getSpacedPoints(n).map(p => [p.x, p.z]); };
/** vertical walls round a closed outline made of runs [{pts, k}] (each run starts where the last one ended). Normals smooth below `crease` degrees. */
export function runs(b, R, y0, y1, { crease = 35, inward = false, skip } = {}) {
  let P = [], K = []; for (const r of R) for (let i = 0; i + 1 < r.pts.length; i++) { P.push(r.pts[i]); K.push(r.k); }
  let s = 0; P.forEach((a, i) => { const c = P[(i + 1) % P.length]; s += a[0] * c[1] - c[0] * a[1]; }); if (s < 0) { P.reverse(); K.reverse(); K.push(K.shift()); }
  const n = P.length, N = P.map((a, i) => { const c = P[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; }), cc = Math.cos(crease * Math.PI / 180), av = (p, q) => p[0] * q[0] + p[1] * q[1] > cc ? [p[0] + q[0], p[1] + q[1]] : p; let u = 0;
  for (let i = 0; i < n; i++) { const a = P[i], c = P[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 1e-3) continue; if (K[i] !== skip && K[i]) { const g = b._g(K[i]), na = av(N[i], N[(i + n - 1) % n]), nc = av(N[i], N[(i + 1) % n]), f = inward ? -1 : 1, q = [b._v(g, c[0], y0, c[1], nc[0] * f, 0, nc[1] * f, u + l, y0), b._v(g, a[0], y0, a[1], na[0] * f, 0, na[1] * f, u, y0), b._v(g, a[0], y1, a[1], na[0] * f, 0, na[1] * f, u, y1), b._v(g, c[0], y1, c[1], nc[0] * f, 0, nc[1] * f, u + l, y1)];
    inward ? g.i.push(q[0], q[2], q[1], q[0], q[3], q[2]) : g.i.push(q[0], q[1], q[2], q[0], q[2], q[3]); } u += l; }
  return P;
}
/** solid parapet / kerb along an open polyline, base height y (number | fn(u,v)), h high, t thick, going `drop` below the base */
export function rail(b, k, pts, y, h, t = 0.15, { drop = 0, step = 8 } = {}) {
  const Y = typeof y === 'function' ? y : () => y;
  for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], c = pts[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.01) continue; const n = typeof y === 'function' ? Math.max(1, Math.round(L / step)) : 1, dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, e = t / 2;
    for (let j = 0; j < n; j++) { const s0 = j / n * L - (j ? 0 : e), s1 = (j + 1) / n * L + (j < n - 1 ? 0 : e), p = (s, o) => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o], A = p(s0, e), B = p(s1, e), C = p(s1, -e), D = p(s0, -e), ya = Y(...p(s0, 0)), yb = Y(...p(s1, 0)), V = (q, yy) => [q[0], yy, q[1]];
      b.quad(k, V(A, ya - drop), V(B, yb - drop), V(B, yb + h), V(A, ya + h)); b.quad(k, V(C, yb - drop), V(D, ya - drop), V(D, ya + h), V(C, yb + h)); b.quad(k, V(A, ya + h), V(B, yb + h), V(C, yb + h), V(D, ya + h));
      if (!j) b.quad(k, V(D, ya - drop), V(A, ya - drop), V(A, ya + h), V(D, ya + h)); if (j === n - 1) b.quad(k, V(B, yb - drop), V(C, yb - drop), V(C, yb + h), V(B, yb + h)); } }
}
/** sloping slab over a (u,v) rectangle split along v; y fn(u,v) = top */
export function slab(b, k, u0, v0, u1, v1, y, t, { top = k, under = k, step = 8 } = {}) {
  const Y = typeof y === 'function' ? y : () => y, n = Math.max(1, Math.round((v1 - v0) / step));
  for (let i = 0; i < n; i++) { const a = v0 + (v1 - v0) * i / n, c = v0 + (v1 - v0) * (i + 1) / n, p = (u, v, d = 0) => [u, Y(u, v) - d, v];
    b.quad(top, p(u0, c), p(u1, c), p(u1, a), p(u0, a), [[u0, c], [u1, c], [u1, a], [u0, a]]); b.quad(under, p(u0, a, t), p(u1, a, t), p(u1, c, t), p(u0, c, t));
    b.quad(k, p(u0, a, t), p(u0, c, t), p(u0, c), p(u0, a)); b.quad(k, p(u1, c, t), p(u1, a, t), p(u1, a), p(u1, c)); if (!i) b.quad(k, p(u1, a, t), p(u0, a, t), p(u0, a), p(u1, a)); if (i === n - 1) b.quad(k, p(u0, c, t), p(u1, c, t), p(u1, c), p(u0, c)); }
}
/** flight of steps between two heights along +dir: from (a) low to high. axis 'u'|'v', lo..hi coordinate at the bottom / top */
export function flight(b, k, axis, lo, hi, s0, s1, y0, y1, base) {
  const n = Math.max(1, Math.round((y1 - y0) / 0.16)), d = (hi - lo) / n, r = (y1 - y0) / n; for (let i = 0; i < n; i++) { const a = lo + d * i, top = y0 + r * (i + 1), c = (a + hi) / 2, w = Math.abs(hi - a), m = (s0 + s1) / 2, l = Math.abs(s1 - s0), bot = i ? top - r : (base ?? y0 - 0.4); axis === 'u' ? b.box(k, c, bot, m, w, top - bot, l) : b.box(k, m, bot, c, l, top - bot, w); }
}

/** surface nets: smooth mesh of sdf(x,y,z) < 0 inside the box; n = cells on the longest side */
export function nets(sdf, lo, hi, n = 40) {
  const s = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / n, D = lo.map((l, i) => Math.ceil((hi[i] - l) / s) + 2), at = (i, j, k) => i + D[0] * (j + D[1] * k), F = new Float32Array(D[0] * D[1] * D[2]), P = [], I = [], ix = new Int32Array(F.length).fill(-1), w = (i, a) => lo[a] + (i - 0.5) * s;
  for (let k = 0; k < D[2]; k++) for (let j = 0; j < D[1]; j++) for (let i = 0; i < D[0]; i++) F[at(i, j, k)] = sdf(w(i, 0), w(j, 1), w(k, 2));
  for (let k = 0; k < D[2] - 1; k++) for (let j = 0; j < D[1] - 1; j++) for (let i = 0; i < D[0] - 1; i++) { let c = 0, x = 0, y = 0, z = 0; for (let e = 0; e < 12; e++) { const ax = e >> 2, o = [0, 0, 0]; o[(ax + 1) % 3] = e & 1; o[(ax + 2) % 3] = (e >> 1) & 1; const q = o.slice(); q[ax] = 1; const f0 = F[at(i + o[0], j + o[1], k + o[2])], f1 = F[at(i + q[0], j + q[1], k + q[2])]; if ((f0 < 0) === (f1 < 0)) continue; const t = f0 / (f0 - f1), r = o.slice(); r[ax] = t; x += r[0]; y += r[1]; z += r[2]; c++; }
    if (c) { ix[at(i, j, k)] = P.length / 3; P.push(w(i + x / c, 0), w(j + y / c, 1), w(k + z / c, 2)); } }
  for (let k = 1; k < D[2] - 1; k++) for (let j = 1; j < D[1] - 1; j++) for (let i = 1; i < D[0] - 1; i++) { const f = F[at(i, j, k)]; for (let ax = 0; ax < 3; ax++) { const d = [0, 0, 0]; d[ax] = 1; const g = F[at(i + d[0], j + d[1], k + d[2])]; if ((f < 0) === (g < 0)) continue; const p = [0, 0, 0], q = [0, 0, 0]; p[(ax + 1) % 3] = 1; q[(ax + 2) % 3] = 1;
    const A = ix[at(i, j, k)], B = ix[at(i - p[0], j - p[1], k - p[2])], C = ix[at(i - p[0] - q[0], j - p[1] - q[1], k - p[2] - q[2])], E = ix[at(i - q[0], j - q[1], k - q[2])]; if (Math.min(A, B, C, E) < 0) continue; f < 0 ? I.push(A, B, C, A, C, E) : I.push(A, C, B, A, E, C); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
export const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.hypot(a, b, d), m = Math.min(...r); return (k - 1) * m; };
export const capsule = (x, y, z, a, b, r) => { const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], pa = [x - a[0], y - a[1], z - a[2]], h = Math.max(0, Math.min(1, (pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2))); return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - r; };

const cache = new WeakMap();
const once = (lib, key, make, reg) => { let m = cache.get(lib.ctx); if (!m) cache.set(lib.ctx, m = new Map()); if (!m.has(key)) m.set(key, lib.ctx.materials.register(make(), reg)); return m.get(key); };
const HASH = `float ch(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float cn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch(i),ch(i+vec2(1,0)),f.x),mix(ch(i+vec2(0,1)),ch(i+vec2(1,1)),f.x),f.y);}`;

/** Precast concrete with vertical ribs and storey joints, all filtered so it never shimmers. {color, pitch, depth 0..1, floor, base, panel (m), up:{color,k,y,h}} ; pitch 0 = smooth board-marked concrete */
export const concrete = (lib, o = {}) => once(lib, 'cc' + JSON.stringify(o), () => {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? 0xc9c4b8, roughness: o.rough ?? 0.86, side: o.double ? THREE.DoubleSide : THREE.FrontSide }); m.defines = { USE_UV: '' }; const up = o.up || {};
  const U = { cA: { value: new THREE.Vector4(o.pitch ?? 0, o.depth ?? 0.6, o.floor ?? 0, o.base ?? 0) }, cB: { value: new THREE.Vector4(o.panel ?? 3, up.y ?? 0, up.h ?? 20, o.dirt ?? 1) }, cUp: { value: new THREE.Color(up.color ?? 0xffffff).multiplyScalar(up.k ?? 0) }, uNight: lib.ctx.env.uniforms.uNight };
  m.userData.up = U.cUp;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 cP;').replace('#include <begin_vertex>', '#include <begin_vertex>\ncP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 cP; uniform vec4 cA,cB; uniform vec3 cUp; uniform float uNight; float cRib;\n${HASH}`)
      .replace('#include <map_fragment>', `vec2 cw=fwidth(vUv)+1e-5; cRib=0.;
{vec2 q=vec2(cP.x*.8+cP.z*.6,cP.y); diffuseColor.rgb*=1.+cB.w*(.16*cn(q*.21)+.10*cn(q*2.3)+.05*cn(q*11.)-.15); diffuseColor.rgb*=1.-cB.w*.13*smoothstep(.5,1.,cn(vec2(q.x*1.7,q.y*.05)));
if(cA.x>0.){float a=clamp(1.6-cw.x/cA.x*2.6,0.,1.), f=fract(vUv.x/cA.x); float g=smoothstep(.30,.44,abs(f-.5)); cRib=a*cA.y; diffuseColor.rgb*=1.-mix(.30*.36,g*.55,a)*cA.y;}
if(cA.z>0.){float r=(vUv.y-cA.w)/cA.z, h=.045/cA.z, w=cw.y/cA.z, d=abs(fract(r+.5)-.5); float l=(1.-smoothstep(h*.5,h*.5+w,d))*clamp(h/w*2.,0.,1.); diffuseColor.rgb*=1.-.5*l; diffuseColor.rgb*=1.+.07*(ch(vec2(floor(r),floor(vUv.x/cB.x)))-.5)*clamp(1.5-w*2.,0.,1.);
 float pj=abs(fract(vUv.x/cB.x+.5)-.5)*cB.x; diffuseColor.rgb*=1.-.35*(1.-smoothstep(.015,.015+cw.x,pj))*clamp(.04/cw.x,0.,1.);}}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if(cRib>0.){vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vUv),s1=dFdy(vUv); vec3 T=q0*s1.y-q1*s0.y; float dt=s0.x*s1.y-s1.x*s0.y; T=normalize(T*sign(dt)+1e-9); float f=fract(vUv.x/cA.x)-.5; float e=smoothstep(.22,.34,abs(f))*(1.-smoothstep(.42,.5,abs(f))); normal=normalize(normal+T*sign(f)*e*1.1*cRib);}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float d=cP.y-cB.y; totalEmissiveRadiance+=diffuseColor.rgb*cUp*uNight*exp(-max(d,0.)/cB.z)*smoothstep(-2.,.3,d);}');
  }; m.customProgramCacheKey = () => 'cvcc'; return m;
});

/** Paved ground: canvas pattern in metric UVs. draw(g, px, metres) */
export const paving = (lib, key, metres, draw, { px = 1024, rough = 0.88, offset = true } = {}) => once(lib, 'pv' + key, () => {
  const c = document.createElement('canvas'); c.width = c.height = px; draw(c.getContext('2d'), px, metres); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / metres); t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: rough, ...(offset ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}) });
});
/** speckle a canvas so flat colours read as aggregate */
export function grain(g, px, a = 10, seed = 5) { const d = g.getImageData(0, 0, px, px), p = d.data; let s = seed; for (let i = 0; i < p.length; i += 4) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const n = ((s >>> 16) / 65536 - 0.5) * 2 * a; p[i] += n; p[i + 1] += n; p[i + 2] += n; } g.putImageData(d, 0, 0); }

/** Water (or ice) sheet with a real planar reflection of the landmark's own meshes. reflect(objects) then call .update(ctx) every frame. */
export class Pool {
  constructor(lib, y) {
    const { ctx } = lib; this.ctx = ctx; this.y = y; this.on = false; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(7); this.rt = null; this.n = 0; const e = ctx.env.uniforms;
    this.U = { tR: { value: null }, mR: { value: new THREE.Matrix4() }, uHas: { value: 0 }, uIce: { value: 0 }, uTime: e.uTime, uWind: e.uWind, uSkyColor: e.uSkyColor, uHorizonColor: e.uHorizonColor, uNight: e.uNight };
    const m = this.mat = new THREE.MeshStandardMaterial({ color: 0x39494b, roughness: 0.08, metalness: 0 });
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 pP; varying vec4 pR; uniform mat4 mR;').replace('#include <project_vertex>', '#include <project_vertex>\npP=(modelMatrix*vec4(transformed,1.)).xyz; pR=mR*vec4(pP,1.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 pP; varying vec4 pR; uniform sampler2D tR; uniform float uHas,uIce,uTime,uNight; uniform vec3 uSkyColor,uHorizonColor; uniform vec2 uWind; vec2 pN;\n${HASH}`)
        .replace('#include <map_fragment>', `{vec2 q=pP.xz; float t=uTime; float e=.05; vec2 a=q*1.6+vec2(t*.5,t*.3), b=q*3.7-vec2(t*.6,-t*.45); float h=cn(a)+.5*cn(b); pN=vec2(cn(a+vec2(e,0.))+.5*cn(b+vec2(e,0.))-h,cn(a+vec2(0.,e))+.5*cn(b+vec2(0.,e))-h)/e*.011*(1.-uIce);
 vec2 g=abs(fract(q/1.2)-.5); diffuseColor.rgb*=1.-.12*step(.485,max(g.x,g.y));
 float sc=0.; for(int i=0;i<4;i++){float an=float(i)*1.7+.4; vec2 r=mat2(cos(an),-sin(an),sin(an),cos(an))*q; r.y+=sin(r.x*.35+float(i))*1.2; sc=max(sc,(1.-smoothstep(.0,.05,abs(fract(r.y*.9+cn(r*.4)*2.)-.5)))*step(.35,cn(r*.8+float(i)*9.)));}
 vec3 ice=mix(vec3(.66,.74,.78),vec3(.86,.89,.9),cn(q*.5)*.6+cn(q*3.)*.3+sc*.45); diffuseColor.rgb=mix(diffuseColor.rgb,ice,uIce);}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.32,uIce);')
        .replace('#include <opaque_fragment>', `{vec3 V=normalize(cameraPosition-pP); float fr=.03+.97*pow(1.-clamp(V.y,0.,1.),4.); vec2 uvR=pR.xy/pR.w+pN*(1.-uIce*.9); vec4 r=texture2D(tR,uvR); r.rgb=max(r.rgb,0.); float k=uHas*step(0.,pR.w)*smoothstep(.0,.02,r.r+r.g+r.b); /* not alpha: lighting keeps its AO share there */ outgoingLight=mix(outgoingLight,r.rgb,k*clamp(fr*1.25+.06,0.,1.)*mix(1.,.35,uIce));}
#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'cvpool'; ctx.materials.register(m, { snow: false, wet: false });
  }
  reflect(o) { o.traverse(m => { if (m.isMesh && m.material !== this.mat) m.layers.enable(7); }); return this; }
  update(center, dist = 260) {
    const { ctx } = this, c = ctx.camera, r = ctx.renderer, winter = ctx.env.season === 'winter'; this.U.uIce.value = winter ? 1 : 0; const go = (ctx.quality.reflections > 0) && !winter && c.position.y > this.y + 0.1 && Math.hypot(c.position.x - center[0], c.position.z - center[1]) < dist && c.position.y < this.y + 120; this.U.uHas.value = go && this.rt ? 1 : 0; if (!go) return;
    if (this.n++ % 2 && this.rt) return;
    if (!this.rt) { this.rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, generateMipmaps: false }); this.U.tR.value = this.rt.texture; }
    if (this.n % 120 === 1) ctx.scene.traverse(o => { if (o.isLight) o.layers.enable(7); });
    const v = this.cam, M = new THREE.Matrix4().makeScale(1, -1, 1); M.elements[13] = 2 * this.y; c.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld), u = new THREE.Vector3(0, 1, 0).transformDirection(c.matrixWorld); p.y = 2 * this.y - p.y; d.y *= -1; u.y *= -1; v.position.copy(p); v.up.copy(u); v.lookAt(p.clone().add(d)); v.near = c.near; v.far = 1500; v.updateMatrixWorld(); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    // oblique near plane so nothing under the water shows up
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.y).applyMatrix4(v.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = v.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); 
    this.U.mR.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(v.matrixWorldInverse);
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    const old = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), bg = ctx.scene.background; this.mat.visible = false; ctx.scene.background = null; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); try { r.render(ctx.scene, v); } finally { r.setRenderTarget(old); r.setClearColor(cc, ca); r.shadowMap.autoUpdate = auto; ctx.scene.background = bg; this.mat.visible = true; } this.U.uHas.value = 1;
  }
}
/** night lights: [[x,y,z (world), range, color, intensity]] */
export const nightLights = (ctx, key, L) => ctx.services.when('lighting').then(s => { try { for (const [x, y, z, range = 14, color = 0xffd2a0, intensity = 1] of L) s.addLight({ x, y, z, range, color, intensity, nightOnly: true }); } catch (e) { console.warn('lights', key, e.message); } });
