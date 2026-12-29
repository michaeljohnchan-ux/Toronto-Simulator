// Shared kit for the midtown landmarks (ROM, Queen's Park, U of T, Casa Loma, ...). Ignored by the landmark loader (leading _).
// Convention used by all of them: the landmark sets y: 0, so every y in here is an ABSOLUTE height above the lake; x,z are relative to the landmark's x,z.
//   const k = new Kit(lib, { lod });  k.wall('stone', a, b, y0, y1, { open: [...] });  return k.done({ stone: stone(lib, {...}), glass: glass(lib, {...}) });
// With lod = 1 the same build code gives a cheap silhouette: openings become flat dark quads, trims and small parts vanish.
import * as THREE from 'three';
import { MeshBuilder } from '../core/meshbuilder.js';

const cache = new WeakMap(), V2 = (p) => new THREE.Vector2(p[0], p[1]), hex = (c) => new THREE.Color(c);
const once = (lib, key, make) => { let m = cache.get(lib.ctx); if (!m) cache.set(lib.ctx, m = new Map()); if (!m.has(key)) m.set(key, lib.ctx.materials.register(make())); return m.get(key); };
const NOISE = `float kh(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float kn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(kh(i),kh(i+vec2(1,0)),f.x),mix(kh(i+vec2(0,1)),kh(i+vec2(1,1)),f.x),f.y);}`;
const varyings = (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKp; varying vec3 vKn; varying vec2 vKu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKp=position; vKn=normal; vKu=uv;');
};

/** Masonry / metal / roof material. {pbr, scale (m per texture tile), color (final average colour, whatever the texture's own hue), rough, metal, detail 0..1,
 *  course: [height, length, joint, toneVariation] (ashlar or panel joints drawn in metres), up: {color, k, y, h, step} (night flood light washing up from height y)} */
export const stone = (lib, o) => once(lib, 'st' + JSON.stringify(o), () => {
  const set = o.pbr ? lib.ctx.assets.pbr(o.pbr) : {}, m = new THREE.MeshStandardMaterial({ roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, ...set, color: 0xffffff, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (o.metal != null) m.metalnessMap = null, m.metalness = o.metal; if (o.rough != null && o.metal > 0.3) m.roughnessMap = null, m.roughness = o.rough;
  if (m.normalScale) m.normalScale.setScalar(o.bump ?? 1);
  const c = o.course || [0, 1, 0, 0], u = o.up || {}, U = { kCol: { value: hex(o.color ?? 0xffffff) }, kCo: { value: new THREE.Vector4(...c) }, kUp: { value: hex(u.color ?? 0xffc98a).multiplyScalar(u.k ?? 0) }, kUq: { value: new THREE.Vector3(u.y ?? 0, u.h ?? 12, u.step ?? 0) }, kD: { value: new THREE.Vector2(o.detail ?? 0.8, o.dirt ?? 1) }, uNight: lib.ctx.env.uniforms.uNight };
  const S = (1 / (o.scale || 2)).toFixed(5);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); varyings(s);
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n${['Map', 'NormalMap', 'RoughnessMap', 'MetalnessMap', 'AoMap'].map(n => `#ifdef USE_${n.toUpperCase()}\nv${n}Uv*=${S};\n#endif`).join('\n')}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vKp; varying vec3 vKn; varying vec2 vKu; uniform vec3 kCol,kUp,kUq; uniform vec4 kCo; uniform vec2 kD; uniform float uNight;\n${NOISE}`)
      .replace('#include <map_fragment>', `diffuseColor.rgb*=kCol;
#ifdef USE_MAP
{vec3 t=texture2D(map,vMapUv).rgb, a=max(textureLod(map,vMapUv,11.).rgb,vec3(.02)); diffuseColor.rgb*=mix(vec3(1.),clamp(t/a,0.,2.2),kD.x);}
#endif
{float vert=1.-smoothstep(.4,.8,abs(vKn.y)); vec2 c=vec2(vKp.x*.8+vKp.z*.6,vKp.y);
 diffuseColor.rgb*=1.+kD.y*(.22*kn(c*.23)+.12*kn(c*1.7)-.17); diffuseColor.rgb*=1.-kD.y*vert*.16*smoothstep(.45,1.,kn(vec2(c.x*1.4,c.y*.07)));
 if(kCo.x>0.){float r=vKu.y/kCo.x, row=floor(r); float q=vKu.x/kCo.y+.5*mod(row,2.)+.18*kh(vec2(row,3.)); vec2 cell=vec2(floor(q),row), f=vec2(fract(q)*kCo.y,fract(r)*kCo.x), w=fwidth(vKu)+1e-4;
  float far=clamp(1.4-max(w.x/kCo.y,w.y/kCo.x)*3.,0.,1.); diffuseColor.rgb*=1.+far*kCo.w*(kh(cell+7.)-.5);
  vec2 e=smoothstep(kCo.zz*.5-w,kCo.zz*.5+w,f)*smoothstep(kCo.zz*.5-w,kCo.zz*.5+w,vec2(kCo.y,kCo.x)-f); diffuseColor.rgb*=1.-far*.42*(1.-e.x*e.y);}}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{float d=vKp.y-kUq.x, g=exp(-max(d,0.)/kUq.y)*smoothstep(-1.5,.2,d); if(kUq.z>0.) g*=mix(1.,.45+.75*pow(.5+.5*cos(vKu.x/kUq.z*6.2832),2.),exp(-max(d,0.)/(kUq.y*.8))); totalEmissiveRadiance+=diffuseColor.rgb*kUp*uNight*g*(1.-.75*smoothstep(.5,1.,vKn.y));}`);
  };
  m.customProgramCacheKey = () => 'mtst' + S; return m;
});

/** Window glass for Kit openings (their uv carries a per-window id). {tint, lit 0..1, litColor, pane:[w,h,bar] glazing bars in metres, bar: hex, glow, blinds 0..1} */
export const glass = (lib, o = {}) => once(lib, 'gl' + JSON.stringify(o), () => {
  const m = new THREE.MeshStandardMaterial({ color: o.tint ?? 0x2b3840, roughness: 0.07, metalness: o.metal ?? 0.45, envMapIntensity: o.env ?? 1.15, side: o.double ? THREE.DoubleSide : THREE.FrontSide }); m.defines = { USE_UV: '' };
  const p = o.pane || [0, 0, 0.05], U = { gP: { value: new THREE.Vector4(p[0], p[1], p[2], o.lit ?? 0.35) }, gB: { value: hex(o.bar ?? 0x2a2723) }, gL: { value: hex(o.litColor ?? 0xffcf8f) }, gQ: { value: new THREE.Vector3(o.glow ?? 1, o.blinds ?? 0.35, o.diamond ? 1 : 0) }, uNight: lib.ctx.env.uniforms.uNight };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); varyings(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vKp; varying vec3 vKn; varying vec2 vKu; uniform vec4 gP; uniform vec3 gB,gL,gQ; uniform float uNight; float gBar;\n${NOISE}`)
      .replace('#include <map_fragment>', `float gid=floor(vKu.x/16.); vec2 gq=vec2(vKu.x-gid*16.-8.,vKu.y); float gr=kh(vec2(gid,1.7)), gr2=kh(vec2(gid,9.1)); gBar=0.;
if(gQ.z>.5) gq=vec2(gq.x+gq.y*.6,gq.x-gq.y*.6);
if(gP.x>0.){vec2 per=gP.xy, f=abs(fract(gq/per+.5)-.5)*per, w=fwidth(gq)+1e-4; vec2 l=1.-smoothstep(gP.zz*.5-w*.5,gP.zz*.5+w,f); float av=clamp(gP.z/per.x+gP.z/per.y,0.,1.); gBar=mix(max(l.x,l.y),av,clamp(max(w.x/per.x,w.y/per.y)*2.5-.5,0.,1.));}
float bl=step(gr2,gQ.y)*smoothstep(.0,.12,vKu.y-(.6+2.2*gr)); diffuseColor.rgb=mix(diffuseColor.rgb*(.75+.5*gr),vec3(.42,.40,.36),bl*.55); diffuseColor.rgb=mix(diffuseColor.rgb,gB,gBar);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness+.05*gr2,.6,gBar);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(metalness*(1.-.6*bl),0.,gBar);')
      .replace('#include <emissivemap_fragment>', '{float on=step(1.-gP.w,kh(vec2(gid,4.3))); vec3 c=mix(gL,vec3(1.,.86,.66),gr*.5); totalEmissiveRadiance+=c*(1.-gBar)*(on*(.45+.75*gr2)*(.55+.45*bl)+.02)*uNight*gQ.x*(.8+.2*smoothstep(0.,2.5,vKu.y));}');
  };
  m.customProgramCacheKey = () => 'mtgl'; return m;
});

/** Metal cladding laid in strips along u. {color, rough, metal, strip (m), panel (m), seam (0..1)} */
export const cladding = (lib, o) => once(lib, 'cl' + JSON.stringify(o), () => {
  const m = new THREE.MeshStandardMaterial({ color: o.color, roughness: o.rough ?? 0.42, metalness: o.metal ?? 0.55, side: THREE.DoubleSide }); m.defines = { USE_UV: '' };
  const U = { cA: { value: new THREE.Vector4(o.strip ?? 0.3, o.panel ?? 5, o.seam ?? 0.55, o.tone ?? 0.12) }, cUp: { value: hex(o.up ?? 0xcfd8ff).multiplyScalar(o.upK ?? 0) }, uNight: lib.ctx.env.uniforms.uNight };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); varyings(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vKp; varying vec3 vKn; varying vec2 vKu; uniform vec4 cA; uniform vec3 cUp; uniform float uNight; float cLn,cSt;\n${NOISE}`)
      .replace('#include <map_fragment>', `{float r=vKu.y/cA.x,row=floor(r),w=fwidth(r)+1e-4,f=fract(r); float near=clamp(1.5-w*2.5,0.,1.); cLn=near*(1.-smoothstep(.10-w,.10+w,f)); float q=vKu.x/cA.y+kh(vec2(row,5.)); float wx=fwidth(q); cLn=max(cLn,near*.7*(1.-smoothstep(.004,.004+wx*1.5,fract(q))));
cSt=kh(vec2(row,floor(q))); diffuseColor.rgb*=(1.+near*cA.w*(cSt-.5)*2.)*(1.-cA.z*cLn)*(1.-(1.-near)*cA.z*.1)*(.93+.14*kn(vKu*.11));}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness+.12*(cSt-.5)+.3*cLn;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*cUp*uNight*exp(-max(vKp.y-39.,0.)/16.);');
  };
  m.customProgramCacheKey = () => 'mtcl'; return m;
});
/** Self-lit lamp / sign material: dim by day, bright by night. */
export const lamp = (lib, color = 0xffd9a0, day = 0.25, night = 2.6) => once(lib, `la${color}${day}${night}`, () => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color }); const U = { uNight: lib.ctx.env.uniforms.uNight };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance*=mix(${day.toFixed(2)},${night.toFixed(2)},uNight);`); };
  m.customProgramCacheKey = () => 'mtla' + day + '_' + night; return m;
});

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], addv = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
/** world/plan rotation: returns f([x,z]) turning building-frame coords (x right, z toward the viewer of the main front) into plan offsets */
export const frame = (ang, ox = 0, oz = 0) => { const c = Math.cos(ang), s = Math.sin(ang); return (x, z) => [ox + x * c + z * s, oz - x * s + z * c]; };
export const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const ngon = (x, z, r, n, a0 = 0) => Array.from({ length: n }, (_, i) => [x + Math.cos(a0 + i / n * Math.PI * 2) * r, z + Math.sin(a0 + i / n * Math.PI * 2) * r]);
/** polygon grown by d (mitred), any winding */
export function grow(poly, d) {
  const P = MeshBuilder.ccw(poly), n = P.length, nor = P.map((a, i) => { const b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  return P.map((p, i) => { const a = nor[(i + n - 1) % n], b = nor[i], k = Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * d / k, p[1] + (a[1] + b[1]) * d / k]; });
}
/** outline of an opening, CCW from bottom left. arch: flat | round | seg (segmental) | point (gothic) | oval (full circle); h = full height */
export function archPts(u, y, w, h, arch = 'flat', seg = 10) {
  const l = u - w / 2, r = u + w / 2; if (arch === 'oval') return Array.from({ length: seg * 2 }, (_, i) => [u + Math.cos(i / seg * Math.PI - Math.PI / 2) * w / 2, y + h / 2 + Math.sin(i / seg * Math.PI - Math.PI / 2) * h / 2]);
  const o = [[l, y], [r, y]], rise = arch === 'round' ? w / 2 : arch === 'seg' ? w * 0.18 : arch === 'point' ? w * 0.8 : 0, sp = y + h - rise;
  if (!rise) return [...o, [r, y + h], [l, y + h]];
  if (arch === 'point') { const R = (rise * rise + w * w / 4) / w, a = Math.asin(rise / R), n = Math.max(2, seg >> 1); for (let i = 0; i <= n; i++) o.push([r - R + Math.cos(a * i / n) * R, sp + Math.sin(a * i / n) * R]); for (let i = n - 1; i >= 0; i--) o.push([l + R - Math.cos(a * i / n) * R, sp + Math.sin(a * i / n) * R]); return o; }
  const R = (rise * rise + w * w / 4) / (2 * rise), a = Math.asin(Math.min(1, w / 2 / R)), cy = y + h - R; for (let i = 0; i <= seg; i++) { const t = a - 2 * a * i / seg; o.push([u + Math.sin(t) * R, cy + Math.cos(t) * R]); } return o;
}
/** n copies of an opening evenly spaced over u0..u1 */
export const row = (n, u0, u1, o) => Array.from({ length: n }, (_, i) => ({ ...o, u: u0 + (u1 - u0) * (i + 0.5) / n }));

export class Kit extends MeshBuilder {
  constructor(lib, { lod = 0, seed = 7 } = {}) { super(); this.lib = lib; this.lod = lod; this.s = seed; this.lights = []; }
  rnd() { this.s = (Math.imul(this.s ^ (this.s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((this.s ^ (this.s >>> 13)) >>> 0) / 4294967296; }
  /** planar face: O origin, U,V unit axes (outside = U x V); outline and holes in (u,v); holes [{pts, depth, fill, rk, lit id}] */
  face(k, O, U, V, outline, holes = [], { vo = 0, uo = 0 } = {}) {
    const N = cross(U, V), P = (u, v, d = 0) => [O[0] + U[0] * u + V[0] * v + N[0] * d, O[1] + U[1] * u + V[1] * v + N[1] * d, O[2] + U[2] * u + V[2] * v + N[2] * d];
    const flat = (key, out, hs, d, uv) => { const c = out.map(V2), h = hs.map(q => q.map(V2)), f = THREE.ShapeUtils.triangulateShape(c, h), all = out.concat(...hs), g = this._g(key), id = all.map(([u, v]) => { const p = P(u, v, d), t = uv(u, v); return this._v(g, p[0], p[1], p[2], N[0], N[1], N[2], t[0], t[1]); });
      for (const [a, b, e] of f) { const A = all[a], B = all[b], E = all[e]; (B[0] - A[0]) * (E[1] - A[1]) - (B[1] - A[1]) * (E[0] - A[0]) > 0 ? g.i.push(id[a], id[b], id[e]) : g.i.push(id[a], id[e], id[b]); } };
    const cut = this.lod ? [] : holes; if (k) flat(k, outline, cut.map(h => h.pts), 0, (u, v) => [u + uo, v + vo]);
    for (const h of holes) {
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [u, v] of h.pts) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (this.lod && (u1 - u0) * (v1 - v0) < (h.min ?? 5)) continue;
      const id = Math.floor((h.id != null ? (h.id * 0.61803) % 1 : this.rnd()) * 255), d = this.lod ? 0.06 : -(h.depth ?? 0.35), cu = (u0 + u1) / 2, uv = h.metric ? (u, v) => [u + uo, v + vo] : (u, v) => [id * 16 + 8 + Math.max(-7.9, Math.min(7.9, u - cu)), v - v0];
      if (h.fill !== false) flat(h.fill || 'glass', h.pts, [], d, uv); if (this.lod) continue;
      if (h.depth !== 0) for (let i = 0, n = h.pts.length; i < n; i++) { const a = h.pts[i], b = h.pts[(i + 1) % n]; this.quad(h.rk || k, P(a[0], a[1]), P(b[0], b[1]), P(b[0], b[1], d), P(a[0], a[1], d)); }
    }
    return this;
  }
  /** raised band along a (u,v) polyline: width w to its outer (right-hand, CCW outline) side, projecting p from the plane */
  strip(k, O, U, V, pts, w, p, closed = false, d0 = 0) {
    if (this.lod) return this; const N = cross(U, V), n = pts.length, P = (q, d) => [O[0] + U[0] * q[0] + V[0] * q[1] + N[0] * d, O[1] + U[1] * q[0] + V[1] * q[1] + N[1] * d, O[2] + U[2] * q[0] + V[2] * q[1] + N[2] * d];
    const nr = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; }, out = pts.map((q, i) => { const a = i || closed ? nr(pts[(i + n - 1) % n], q) : nr(q, pts[1]), b = i < n - 1 || closed ? nr(q, pts[(i + 1) % n]) : a, c = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [q[0] + (a[0] + b[0]) * w / c, q[1] + (a[1] + b[1]) * w / c]; });
    for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], c = out[j], d = out[i]; this.quad(k, P(d, p), P(c, p), P(b, p), P(a, p)); this.quad(k, P(d, d0), P(c, d0), P(c, p), P(d, p)); if (w > 0.5) this.quad(k, P(a, p), P(b, p), P(b, d0), P(a, d0)); }
    if (!closed) for (const [i, s] of [[0, 1], [n - 1, -1]]) { const a = pts[i], d = out[i]; s > 0 ? this.quad(k, P(a, p), P(a, d0), P(d, d0), P(d, p)) : this.quad(k, P(a, d0), P(a, p), P(d, p), P(d, d0)); }
    return this;
  }
  /** vertical wall; a = left end, b = right end as seen from OUTSIDE ([x,z]). opts.open: [{u (m from a), y, w, h, arch, seg, depth, fill, trim:{k,w,p,all}, sill:{k,p,h}, mull:{k,n,w,tr:[heights]}, sub}],
   *  opts.top: [[u,y]...] replaces the straight top (from right to left), e.g. a gable */
  wall(k, a, b, y0, y1, { open = [], top, uo = 0 } = {}) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), U = [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L], V = [0, 1, 0], O = [a[0], 0, a[1]];
    const outline = [[0, y0], [L, y0], ...(top || [[L, y1], [0, y1]])], seg = this.lod ? 4 : undefined;
    const holes = open.map(o => ({ pts: archPts(o.u, o.y, o.w, o.h, o.arch, seg ?? o.seg ?? 8), depth: o.depth, fill: o.fill, rk: o.rk, id: o.id, metric: o.metric, min: o.min })); this.face(k, O, U, V, outline, holes, { uo });
    if (this.lod) return this; const N = cross(U, V);
    open.forEach((o, i) => {
      const pts = holes[i].pts, d = o.depth ?? 0.35;
      if (o.trim) { const t = o.trim, closed = t.all || o.arch === 'oval'; this.strip(t.k || k, O, U, V, closed ? pts : pts.slice(1).concat([pts[0]]), t.w ?? 0.3, t.p ?? 0.1, closed); if (t.inner) this.strip(t.k || k, addv(O, N, 0), U, V, (closed ? pts : pts.slice(1).concat([pts[0]])).map(([u, v]) => [o.u + (u - o.u) * (1 + 2 * t.w / o.w), v < o.y + 0.05 ? v : v + t.w]), t.inner, (t.p ?? 0.1) * 0.5, closed); }
      const at = (u, y, dd) => [a[0] + U[0] * u + N[0] * dd, y, a[1] + U[2] * u + N[2] * dd], ang = Math.atan2(N[0], N[2]);
      if (o.sill) { const q = at(o.u, o.y - (o.sill.h ?? 0.22), 0.02); this.box(o.sill.k || k, ...q, o.w + 0.35, o.sill.h ?? 0.22, (o.sill.p ?? 0.16) * 2, ang); }
      if (o.mull) { const m = o.mull, w = m.w ?? 0.12, spring = o.arch === 'round' ? o.h - o.w / 2 : o.arch === 'point' ? o.h - o.w * 0.8 : o.h; for (let j = 1; j < m.n; j++) { const x = j / m.n - 0.5, hh = o.arch === 'round' ? spring + Math.sqrt(Math.max(0, 0.25 - x * x)) * o.w : o.arch === 'point' ? spring + o.w * 0.8 * (1 - Math.abs(x) * 1.6) : o.h; this.box(m.k || k, ...at(o.u + x * o.w, o.y, -d + w / 2), w, hh, w, ang); } for (const t of m.tr || []) this.box(m.k || k, ...at(o.u, o.y + t - w / 2, -d + w / 2), o.w, w, w, ang); }
    });
    return this;
  }
  /** calls fn(a, b, i, length) for every edge, a/b ordered for wall() */
  loop(poly, fn) { const P = MeshBuilder.ccw(poly).slice().reverse(); P.forEach((a, i) => { const b = P[(i + 1) % P.length]; fn(a, b, i, Math.hypot(b[0] - a[0], b[1] - a[1])); }); return this; }
  /** moulding / string course / cornice: grown copy of the footprint */
  band(k, poly, y, h, p, top) { if (this.lod && h < 0.8) return this; return this.prism(k, grow(poly, p), y, y + h, { floor: true, cap: top || k }); }
  /** row of small blocks under a cornice */
  dentils(k, poly, y, h, w, p, gap) { if (this.lod) return this; return this.loop(poly, (a, b, i, L) => { const n = Math.floor(L / (w + gap) / 1.3), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ang = Math.atan2(-uz, ux); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n * L; this.at(a[0] + ux * t, y, a[1] + uz * t, ang, 1, () => { const W = w / 2; this.quad(k, [-W, 0, p], [W, 0, p], [W, h, p], [-W, h, p]).quad(k, [W, 0, p], [W, 0, 0], [W, h, 0], [W, h, p]).quad(k, [-W, 0, 0], [-W, 0, p], [-W, h, p], [-W, h, 0]).quad(k, [-W, 0, 0], [W, 0, 0], [W, 0, p], [-W, 0, p]); }); } }); }
  /** crenellated parapet standing on a footprint's edge */
  crenel(k, poly, y, { h = 1.6, sill = 0.8, w = 1.1, gap = 0.8, t = 0.4, skip = [] } = {}) {
    return this.loop(poly, (a, b, i, L) => { if (skip.includes(i)) return; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, ang = Math.atan2(-uz, ux), nx = -uz, nz = ux, q = (s) => [a[0] + ux * s - nx * t / 2, a[1] + uz * s - nz * t / 2]; const m = q(L / 2); this.box(k, m[0], y, m[1], L, this.lod ? (sill + h) / 2 : sill, t, ang); if (this.lod) return;
      const n = Math.max(1, Math.round((L - w) / (w + gap))), st = (L - w) / n; for (let j = 0; j <= n; j++) { const c = q(w / 2 + j * st); this.box(k, c[0], y + sill, c[1], w, h - sill, t, ang); } });
  }
  /** hipped or gabled roof over a rectangle in the current frame; ridge along the longer side unless axis given; hip = horizontal run at each end (0 = gable) */
  roof(k, x0, z0, x1, z1, y, h, { hip = 0, eave = 0.4, axis, gk } = {}) {
    const X = (axis || (x1 - x0 >= z1 - z0 ? 'x' : 'z')) === 'x', e = eave, s = h / ((X ? z1 - z0 : x1 - x0) / 2) * e, g = hip ? e : e * 0.4, Y = y - s; const p = (a, yy, c) => X ? [a, yy, c] : [c, yy, a];
    const a0 = (X ? x0 : z0) - g, a1 = (X ? x1 : z1) + g, c0 = (X ? z0 : x0) - e, c1 = (X ? z1 : x1) + e, m = (c0 + c1) / 2, r0 = a0 + hip, r1 = a1 - hip, q = (a, b, c, d) => X ? this.quad(k, a, b, c, d) : this.quad(k, d, c, b, a);
    q(p(a0, Y, c1), p(a1, Y, c1), p(r1, y + h, m), p(r0, y + h, m)); q(p(a1, Y, c0), p(a0, Y, c0), p(r0, y + h, m), p(r1, y + h, m));
    const t = (kk, a, b, c) => X ? this.tri(kk, a, b, c) : this.tri(kk, a, c, b);
    if (hip) { t(k, p(a1, Y, c1), p(a1, Y, c0), p(r1, y + h, m)); t(k, p(a0, Y, c0), p(a0, Y, c1), p(r0, y + h, m)); } else if (gk) { t(gk, p(X ? x1 : z1, y, c1 - e), p(X ? x1 : z1, y, c0 + e), p(X ? x1 : z1, y + h, m)); t(gk, p(X ? x0 : z0, y, c0 + e), p(X ? x0 : z0, y, c1 - e), p(X ? x0 : z0, y + h, m)); }
    if (!this.lod) q(p(a0, Y - 0.02, c0), p(a1, Y - 0.02, c0), p(a1, Y - 0.02, c1), p(a0, Y - 0.02, c1)); return this;
  }
  pyramid(k, poly, y0, apex) { const P = MeshBuilder.ccw(poly); P.forEach((a, i) => { const b = P[(i + 1) % P.length]; this.tri(k, [b[0], y0, b[1]], [a[0], y0, a[1]], apex); }); return this; }
  /** gabled dormer: front centre [x,z], facing angle ang (0 = +z) */
  dormer(k, rk, x, y, z, w, h, depth, ang, o = {}) { return this.at(x, y, z, ang, 1, () => { const g = o.g ?? w * 0.75, W = w / 2; this.wall(k, [-W, 0], [W, 0], 0, h, { top: [[w, h], [W, h + g], [0, h]], open: [{ u: W, y: o.sill ?? 0.4, w: o.ww ?? w * 0.5, h: o.wh ?? h * 0.8, arch: o.arch, depth: 0.2, fill: o.fill }] });
    this.quad(k, [W, 0, 0], [W, 0, -depth], [W, h, -depth], [W, h, 0]); this.quad(k, [-W, 0, -depth], [-W, 0, 0], [-W, h, 0], [-W, h, -depth]); this.roof(rk, -W, -depth - g, W, 0, h, g, { eave: 0.18, axis: 'z' }); }); }
  /** round column with base and capital. order: tuscan | ionic | cushion (Romanesque) */
  column(k, x, y, z, r, h, { order = 'tuscan', seg = 12, taper = 0.86 } = {}) {
    if (this.lod) return this.cyl(k, x, y, z, r, r * taper, h, 5, { cap: false }); const c = order === 'cushion' ? r * 2.2 : r * 1.1, prof = [[r * 1.4, y], [r * 1.4, y + r * 0.35], [r * 1.12, y + r * 0.6], [r, y + r * 0.7], [r * (1 + taper) / 2 * 1.02, y + h * 0.5], [r * taper, y + h - c], [r * taper * 1.05, y + h - c * 0.98], [r * (order === 'cushion' ? 1.45 : 1.25), y + h - c * 0.25]];
    this.lathe(k, x, z, prof, seg); this.box(k, x, y + h - c * 0.28, z, r * 2.7, c * 0.28, r * 2.7);
    if (order === 'ionic') for (const s of [-1, 1]) this.add(k, new THREE.CylinderGeometry(r * 0.42, r * 0.42, r * 2.1, 8), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x + s * r * 0.98, y + h - c * 0.55, z)); return this;
  }
  /** flight of steps rising toward -z from z (front) ; w wide */
  steps(k, x, y, z, w, n, rise = 0.16, run = 0.32) { if (this.lod) return this.box(k, x, y, z - n * run / 2, w, n * rise * 0.6, n * run); for (let i = 0; i < n; i++) this.box(k, x, y + i * rise - (i ? 0 : 0.6), z - (i + (n - i) / 2) * run, w, rise + (i ? 0 : 0.6), (n - i) * run); return this; }
  /** stone balustrade along [x,z] points */
  balustrade(k, pts, y, h = 1, sp = 0.45) { for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (this.lod) { this.box(k, m[0], y, m[1], L, h, 0.25, ang); continue; }
    this.box(k, m[0], y, m[1], L, 0.18, 0.34, ang); this.box(k, m[0], y + h - 0.16, m[1], L, 0.16, 0.38, ang); const n = Math.max(1, Math.round(L / sp)); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; this.cyl(k, a[0] + (b[0] - a[0]) * t, y + 0.18, a[1] + (b[1] - a[1]) * t, 0.1, 0.07, h - 0.34, 5, { cap: false }); }
    const np = Math.max(1, Math.round(L / 6)); for (let j = 0; j <= np; j++) { const t = j / np; this.box(k, a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, 0.5, h + 0.12, 0.5, ang); } } return this; }
  ball(k, x, y, z, rx, ry = rx, rz = rx, ws = 10, hs = 7) { return this.add(k, new THREE.SphereGeometry(1, this.lod ? 5 : ws, this.lod ? 4 : hs), new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(rx, ry, rz))); }
  limb(k, a, b, r0, r1 = r0, seg = 7) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B); return this.add(k, new THREE.CylinderGeometry(r1, r0, L, seg, 1), new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()), new THREE.Vector3(1, 1, 1))); }
  /** standing bronze / stone figure of height h (m), facing ang. pose: robe | coat | point | flag */
  figure(k, x, y, z, h, ang = 0, pose = 'coat') { return this.at(x, y, z, ang, h / 1.8, () => { if (this.lod) return this.cyl(k, 0, 0, 0, 0.25, 0.12, 1.8, 5); const robe = pose === 'robe';
    if (robe) this.lathe(k, 0, 0, [[0.34, 0], [0.31, 0.3], [0.24, 0.9], [0.25, 1.25], [0.2, 1.45], [0.07, 1.52]], 10); else { for (const s of [-1, 1]) { this.limb(k, [s * 0.11, 0.05, s * 0.05], [s * 0.1, 0.9, 0], 0.075, 0.1); this.box(k, s * 0.11, 0, s * 0.05 + 0.05, 0.11, 0.08, 0.28); } this.lathe(k, 0, 0, [[0.27, 0.62], [0.23, 0.95], [0.22, 1.15], [0.24, 1.35], [0.17, 1.48], [0.07, 1.53]], 10); }
    this.ball(k, 0, 1.66, 0.01, 0.095, 0.125, 0.11, 9, 7); this.limb(k, [0, 1.48, 0], [0, 1.58, 0], 0.06, 0.055); for (const s of [-1, 1]) { const up = s > 0 && (pose === 'point' || pose === 'flag'); const e = up ? [s * 0.42, 1.36, 0.16] : [s * 0.3, 1.12, 0.03], hd = up ? [s * 0.55, 1.55, 0.42] : [s * 0.2, 0.93, 0.2]; this.limb(k, [s * 0.21, 1.42, 0], e, 0.065, 0.05); this.limb(k, e, hd, 0.05, 0.035); if (up && pose === 'flag') this.limb(k, [hd[0], 0.3, hd[2]], [hd[0], 2.7, hd[2]], 0.02); } }); }
  /** horse and rider, total height about h */
  equestrian(k, x, y, z, h, ang = 0) { return this.at(x, y, z, ang, h / 3.3, () => { this.ball(k, 0, 1.42, 0, 0.36, 0.4, 0.95, 12, 8); this.ball(k, 0, 1.5, -0.6, 0.38, 0.42, 0.45); this.ball(k, 0, 1.5, 0.62, 0.33, 0.42, 0.4); this.limb(k, [0, 1.6, 0.75], [0, 2.3, 1.2], 0.27, 0.15, 9); this.limb(k, [0, 2.36, 1.12], [0, 2.02, 1.62], 0.15, 0.09, 8); for (const s of [-1, 1]) this.limb(k, [s * 0.07, 2.4, 1.1], [s * 0.08, 2.56, 1.1], 0.04, 0.01, 4);
    const leg = (sx, z0, kn, ft) => { this.limb(k, [sx, 1.25, z0], [sx, kn[1], kn[0]], 0.14, 0.075); this.limb(k, [sx, kn[1], kn[0]], [sx, ft[1], ft[0]], 0.07, 0.05); this.limb(k, [sx, ft[1], ft[0]], [sx, ft[1] - 0.1, ft[0] + 0.03], 0.06, 0.08); }; leg(0.2, 0.62, [0.68, 0.66], [0.62, 0.1]); leg(-0.2, 0.62, [1.0, 0.95], [0.86, 0.5]); leg(0.2, -0.62, [-0.75, 0.66], [-0.68, 0.1]); leg(-0.2, -0.62, [-0.5, 0.66], [-0.55, 0.1]); this.limb(k, [0, 1.7, -0.98], [0, 0.7, -1.18], 0.1, 0.05);
    this.lathe(k, 0, 0.02, [[0.3, 1.72], [0.23, 2.0], [0.26, 2.42], [0.18, 2.58], [0.07, 2.64]], 10); this.ball(k, 0, 2.79, 0.03, 0.1, 0.13, 0.115, 9, 7); this.cyl(k, 0, 2.86, 0.03, 0.16, 0.1, 0.12, 9); for (const s of [-1, 1]) { this.limb(k, [s * 0.2, 1.78, 0.02], [s * 0.42, 1.25, 0.32], 0.13, 0.09); this.limb(k, [s * 0.42, 1.25, 0.32], [s * 0.42, 0.72, 0.18], 0.085, 0.06); this.limb(k, [s * 0.24, 2.45, 0], [s * 0.36, 2.1, 0.15], 0.075, 0.06); this.limb(k, [s * 0.36, 2.1, 0.15], [s * 0.12, 1.98, 0.5], 0.055, 0.04); } }); }
  /** post lantern; also registers a night light */
  lampPost(k, gk, x, y, z, h = 4, r = 0.24, range = 14) { this.cyl(k, x, y, z, 0.16, 0.1, 0.7, 8); this.cyl(k, x, y + 0.7, z, 0.06, 0.045, h - 0.7, 6, { cap: false }); this.ball(gk, x, y + h + r * 0.8, z, r, r * 1.15, r); return this.light(x, y + h + 0.4, z, range); }
  light(x, y, z, range = 14, color = 0xffd2a0, intensity = 1) { const e = this.m.elements; if (!this.lod) this.lights.push({ x: e[0] * x + e[4] * y + e[8] * z + e[12], y: e[1] * x + e[5] * y + e[9] * z + e[13], z: e[2] * x + e[6] * y + e[10] * z + e[14], range, color, intensity }); return this; }
  /** bake; lights go to the lighting service when it exists. origin = landmark [x,z] */
  done(mats, origin, id) {
    const g = this.build(mats); if (this.lights.length && id) { const L = this.lights.map(l => ({ ...l, x: l.x + origin[0], z: l.z + origin[1], nightOnly: true })); g.userData.lights = L; this.lib.ctx.services.when('lighting').then(s => { try { if (s.addLights.length === 1 || !s.addLights) L.forEach(l => s.addLight(l)); else s.addLights('lm:' + id, L); } catch (e) { console.warn('landmark lights', id, e.message); } }); } return g;
  }
}
/** Sutherland-Hodgman: subject clipped by a convex CCW polygon */
export function clip(subj, conv) { let o = subj; for (let i = 0; i < conv.length && o.length; i++) { const a = conv[i], b = conv[(i + 1) % conv.length], s = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), r = []; for (let j = 0; j < o.length; j++) { const p = o[j], q = o[(j + 1) % o.length], sp = s(p), sq = s(q); if (sp >= 0) r.push(p); if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); r.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } o = r; } return o; }
export const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/** shrink a convex CCW (u,v) polygon by d */
export const inset = (p, d) => { let o = p; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * d, ny = (b[0] - a[0]) / l * d, A = [a[0] + nx, a[1] + ny], B = [b[0] + nx, b[1] + ny], ex = [B[0] - A[0], B[1] - A[1]], big = 1e3; o = clip(o, [[A[0] - ex[0] * big, A[1] - ex[1] * big], [B[0] + ex[0] * big, B[1] + ex[1] * big], [B[0] + ex[0] * big + nx / d * 1e4, B[1] + ex[1] * big + ny / d * 1e4], [A[0] - ex[0] * big + nx / d * 1e4, A[1] - ex[1] * big + ny / d * 1e4]]); } return o; };
