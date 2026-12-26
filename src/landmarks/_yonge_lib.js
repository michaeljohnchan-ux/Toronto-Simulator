/** Shared kit for the Yonge Street landmarks (dundas-square, eaton-centre, massey-hall, ...). Ignored by the loader.
 *  GRID FRAME: downtown's street grid is turned 18 degrees, so everything here is modelled in (a, y, b): a = grid east, b = grid south, y = world height.
 *  world x = a cos18 + b sin18, z = -a sin18 + b cos18. Footprints and heights were measured from the City of Toronto 3D massing 2026 and the 1 m lidar.
 *
 *  SCREENS SERVICE  ctx.services.get('screens') -> array (grows; event 'screens' fires on every addition) of
 *    { id, corners: [bl, br, tr, tl] world [x,y,z] seen from the front, normal: [x,y,z], w, h (metres), uvAspect: w/h, kind: 'led' | 'board' (static lightbox) | 'ticker',
 *      hide() (removes the built-in fallback picture of this screen), show() }
 *  Put your own quad about 3 cm in front along `normal`, or call hide() and use the corners as they are. */
import * as THREE from 'three';
export const C18 = Math.cos(Math.PI / 10), S18 = Math.sin(Math.PI / 10);
export const W = (a, b) => [a * C18 + b * S18, -a * S18 + b * C18];
export const G = (x, z) => [x * C18 - z * S18, x * S18 + z * C18];
export const Wp = (poly) => poly.map(p => W(p[0], p[1]));
/** polygon grown outwards by d metres (mitred): storefront slots lie on the Overture outline, up to 2.5 m outside the massing outline used here */
export const grow = (P, d = 2.5) => { let A = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }); const s = Math.sign(A) * d, n = P.map((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
  return P.map((p, i) => { const a = n[(i + P.length - 1) % P.length], b = n[i], k = s / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; }); };
export const rect = (a0, a1, b0, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
export const hash = (n) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

/** MeshBuilder working in the grid frame, for a landmark whose origin is (d.x, 0, d.z). d.y must be 0. */
export class Kit {
  constructor(lib, ctx, d) {
    this.lib = lib; this.ctx = ctx; this.d = d; this.screens = []; this.lamps = []; const b = this.b = new lib.MeshBuilder();
    b.push(new THREE.Matrix4().makeTranslation(-d.x, 0, -d.z).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 10)));
  }
  /** axis aligned box, any order of bounds */
  box(k, a0, a1, y0, y1, b0, b1, o) { this.b.box(k, (a0 + a1) / 2, Math.min(y0, y1), (b0 + b1) / 2, Math.abs(a1 - a0), Math.abs(y1 - y0), Math.abs(b1 - b0), 0, o); return this; }
  prism(k, poly, y0, y1, o) { this.b.prism(k, poly, y0, y1, o); return this; }
  /** four corners bl, br, tr, tl of a vertical panel facing dir N/S/E/W at pos, spanning lo..hi (a or b) */
  corners(dir, pos, lo, hi, y0, y1) {
    return dir === 'S' ? [[lo, y0, pos], [hi, y0, pos], [hi, y1, pos], [lo, y1, pos]] : dir === 'N' ? [[hi, y0, pos], [lo, y0, pos], [lo, y1, pos], [hi, y1, pos]]
      : dir === 'E' ? [[pos, y0, hi], [pos, y0, lo], [pos, y1, lo], [pos, y1, hi]] : [[pos, y0, lo], [pos, y0, hi], [pos, y1, hi], [pos, y1, lo]];
  }
  face(k, dir, pos, lo, hi, y0, y1, uvs) { this.b.quad(k, ...this.corners(dir, pos, lo, hi, y0, y1), uvs); return this; }
  /** corners of a panel on the wall p -> q (left -> right seen from the front), pushed out by off; s0..s1 metres along it */
  seg(p, q, y0, y1, off = 0, s0 = 0, s1) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [-t[1] * off, t[0] * off]; s1 ??= L; const P = s => [p[0] + t[0] * s + n[0], p[1] + t[1] * s + n[1]], l = P(s0), r = P(s1);
    return [[l[0], y0, l[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [l[0], y1, l[1]]];
  }
  wall(k, p, q, y0, y1, off, s0, s1) { this.b.quad(k, ...this.seg(p, q, y0, y1, off, s0, s1)); return this; }
  /** picture frame (box beams) around panel corners */
  frame(k, c, t = 0.25, depth = 0.35) { const v = c.map(p => new THREE.Vector3(...p)), n = v[1].clone().sub(v[0]).cross(v[3].clone().sub(v[0])).normalize().multiplyScalar(-depth / 2); v.forEach(p => p.add(n));
    for (let i = 0; i < 4; i++) { const a = v[i], b = v[(i + 1) % 4], e = b.clone().sub(a).normalize().multiplyScalar(t / 2); this.b.beam(k, a.clone().sub(e).toArray(), b.clone().add(e).toArray(), i % 2 ? t : t, depth); } return this; }
  /** LED screen / lightbox: registers it, draws a housing. c = corners */
  screen(id, c, kind = 'led', { frame = 0.3, back = 0.5, housing = 'black' } = {}) {
    const v = c.map(p => new THREE.Vector3(...p)), u = v[1].clone().sub(v[0]), h = v[3].clone().sub(v[0]), n = u.clone().cross(h).normalize();
    if (back) { const k = n.clone().multiplyScalar(-back), e = u.clone().normalize().multiplyScalar(frame), f = h.clone().normalize().multiplyScalar(frame), f0 = n.clone().multiplyScalar(-0.04);
      const o = [v[0].clone().sub(e).sub(f), v[1].clone().add(e).sub(f), v[2].clone().add(e).add(f), v[3].clone().sub(e).add(f)].map(p => p.add(f0)), r = o.map(p => p.clone().add(k)), A = p => p.toArray(), b = this.b;
      b.quad(housing, ...o.map(A)); b.quad(housing, A(r[1]), A(r[0]), A(r[3]), A(r[2])); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; b.quad(housing, A(r[i]), A(r[j]), A(o[j]), A(o[i])); } }
    this.screens.push({ id, c, w: u.length(), h: h.length(), n: n.toArray(), kind }); return this;
  }
  /** lettering from the sign atlas: centred at panel centre, height h metres. dir as in corners() or {p,q} */
  text(atlas, t, dir, pos, centre, y, h, k = 'sign') { const e = atlas.uv[t], w = h * e.asp; return this.b.quad(k, ...this.corners(dir, pos, centre - w / 2, centre + w / 2, y, y + h), e.uv), this; }
  textSeg(atlas, t, p, q, y, h, off = 0.1, k = 'sign') { const e = atlas.uv[t], w = h * e.asp, L = Math.hypot(q[0] - p[0], q[1] - p[1]); this.b.quad(k, ...this.seg(p, q, y, y + h, off, L / 2 - w / 2, L / 2 + w / 2), e.uv); return this; }
  lamp(a, y, b, color, intensity, range, extra) { const [x, z] = W(a, b); this.lamps.push({ x, y, z, color, intensity, range, nightOnly: true, ...extra }); return this; }
  finish(mats, opts) {
    const g = this.b.build(mats, opts); if (this.screens.length) { const m = screenMesh(this.ctx, this.d, this.screens); g.add(m); publish(this.ctx, this.screens, m); }
    if (this.lamps.length) this.ctx.services.when('lighting').then(l => l.addLights?.('lm:' + this.d.id, this.lamps));
    return g;
  }
}

/** clip a polygon to an axis aligned cell (Sutherland-Hodgman) */
export function clipCell(poly, a0, a1, b0, b1) {
  let P = poly; for (const [ax, v, s] of [[0, a0, 1], [0, a1, -1], [1, b0, 1], [1, b1, -1]]) { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = (p[ax] - v) * s, dq = (q[ax] - v) * s; if (dp >= 0) o.push(p); if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } P = o; if (P.length < 3) return null; } return P;
}
/** ground-hugging polygon: cells of `cell` metres, height yAt(a,b) */
export function drape(b, k, poly, cell, yAt) {
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of poly) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); } const g = b._g(k);
  for (let i = Math.floor(a0 / cell); i * cell < a1; i++) for (let j = Math.floor(b0 / cell); j * cell < b1; j++) { const P = clipCell(poly, i * cell, (i + 1) * cell, j * cell, (j + 1) * cell); if (!P) continue;
    const e = 0.3, id = P.map(p => { const sx = (yAt(p[0] + e, p[1]) - yAt(p[0] - e, p[1])) / (2 * e), sz = (yAt(p[0], p[1] + e) - yAt(p[0], p[1] - e)) / (2 * e); return b._v(g, p[0], yAt(p[0], p[1]), p[1], -sx, 1, -sz, p[0], p[1]); });
    let s = 0; for (let m = 0; m < P.length; m++) { const p = P[m], q = P[(m + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } for (let m = 1; m < P.length - 1; m++) s > 0 ? g.i.push(id[0], id[m + 1], id[m]) : g.i.push(id[0], id[m], id[m + 1]); }
}

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
/** plain-type lettering. items: [{t, font?, color?, bg?, pad?}] -> {mat, uv: {t: {uv, asp}}}. Letters are lit from within at night. */
export function signAtlas(ctx, items, { glow = 1.6, day = 0.15 } = {}) {
  const [c, x] = cv(2048, Math.max(256, 2 ** Math.ceil(Math.log2(Math.ceil(items.length / 1) * 8)))); let H = 128; const rows = []; let cx = 0, cy = 0;
  for (const it of items) { x.font = it.font || '700 92px Helvetica, Arial, sans-serif'; x.letterSpacing = (it.track || 0) + 'px'; const w = Math.min(2040, Math.ceil(x.measureText(it.t).width) + 28); if (cx + w > 2048) { cx = 0; cy += H; } rows.push([it, cx, cy, w]); cx += w + 4; }
  c.height = Math.max(128, 2 ** Math.ceil(Math.log2(cy + H))); x.clearRect(0, 0, c.width, c.height); const uv = {};
  for (const [it, rx, ry, w] of rows) { if (it.bg) { x.fillStyle = it.bg; x.fillRect(rx, ry, w, H); } x.font = it.font || '700 92px Helvetica, Arial, sans-serif'; x.letterSpacing = (it.track || 0) + 'px'; x.fillStyle = it.color || '#fff'; x.textBaseline = 'middle'; x.fillText(it.t, rx + 14, ry + H / 2 + 5, w - 20);
    const u0 = rx / 2048, u1 = (rx + w) / 2048, v0 = 1 - (ry + H) / c.height, v1 = 1 - ry / c.height; uv[it.k || it.t] = { uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], asp: w / H }; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, alphaTest: 0.45, roughness: 0.4, side: THREE.DoubleSide }); const U = { uNight: ctx.env.uniforms.uNight };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance*=mix(${day.toFixed(3)},${glow.toFixed(3)},uNight);`); };
  m.customProgramCacheKey = () => 'ysign' + glow + day; ctx.materials.register(m, { wet: false, snow: false }); return { mat: m, uv, tex: t };
}

/** Glazed shopfront with a ray-traced room behind every bay: metric UVs, v = 0 at the pavement. opts: bay, height (cell height), depth, transom, tone (interior tint), lux (indoor brightness), seed, frame colour, closed (0..1 share of dark bays at night) */
const shopCache = new WeakMap();
export function shopfront(ctx, opts = {}) {
  const o = { bay: 4.5, height: 4.4, depth: 6, transom: 3.1, tone: 0xfff0da, lux: 1, seed: 1, frame: 0x23262a, mull: 0.07, panes: 3, dress: 1, ...opts }, key = JSON.stringify(o); let M = shopCache.get(ctx); if (!M) shopCache.set(ctx, M = new Map()); if (M.has(key)) return M.get(key);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.1 }); m.defines = { USE_UV: '' }; m.name = 'shopfront';
  const U = { sA: { value: new THREE.Vector4(o.bay, o.height, o.depth, o.transom) }, sB: { value: new THREE.Vector4(o.mull, o.panes, o.seed, o.lux) }, sTone: { value: new THREE.Color(o.tone) }, sFrame: { value: new THREE.Color(o.frame) }, sDress: { value: o.dress }, uNight: ctx.env.uniforms.uNight };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 sA,sB; uniform vec3 sTone,sFrame; uniform float uNight,sDress; float sGl; vec3 sIn;
float sh(vec2 p){p=fract(p*vec2(.1031,.1030)+.17);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec3 shue(float h){vec3 c=.5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));float k=fract(h*13.7);return mix(vec3(dot(c,vec3(.33)))*mix(vec3(1.,.9,.76),vec3(.78,.86,.95),k),c,step(.8,k)*.55+.06);}
vec3 shopRoom(vec2 uv,vec3 r,vec2 id){ vec3 S=vec3(sA.xy,sA.z),p=vec3(uv,0.); float h=sh(id+sB.z),h2=sh(id*1.7+sB.z+4.); vec3 inv=1./max(abs(r),1e-4),t=(vec3(r.x>0.?S.x-p.x:p.x,r.y>0.?S.y-p.y:p.y,S.z))*inv; float tm=min(t.x,min(t.y,t.z)); vec3 q=p+r*tm,c; vec3 tint=mix(vec3(.94,.92,.88),vec3(.62,.5,.38),step(.62,h)*.6)*mix(1.,.72,step(.85,h2))*sTone;
 float fall=1.-.35*q.z/S.z;
 if(tm==t.z){ vec2 g=vec2(q.x*1.6,q.y*2.1),gi=floor(g),gf=fract(g); float shelf=step(.12,gf.y)*step(.05,gf.x)*step(gi.y,4.); vec3 item=mix(vec3(.75),shue(sh(gi+id*13.)),.55*h2+.1)*(.35+.6*sh(gi+id*7.)); c=mix(tint*.8,item,shelf*step(.3,h)*.9); c=mix(c,tint*1.5,step(S.y*.72,q.y)); }
 else if(tm==t.y){ if(r.y>0.){ vec2 g=abs(fract(vec2(q.x/1.5,q.z/1.5))-.5); c=mix(vec3(.55),vec3(5.),smoothstep(.13,.09,max(g.x,g.y*.35))); } else { vec2 g=fract(q.xz*1.2); c=mix(vec3(.36,.3,.24),vec3(.55),h2)*(.8+.2*step(.03,min(g.x,g.y))); c+=.25*smoothstep(1.2,.0,length(fract(vec2(q.x/1.5,q.z/1.5))-.5)*3.); } }
 else { float sh2=step(.15,fract(q.y*1.9))*step(q.y,2.3); c=mix(tint*.75,mix(vec3(.7),shue(sh(vec2(floor(q.z*2.),floor(q.y*1.9))+id)),.5)*.7,sh2*step(.4,h2)); }
 // window dressing: mannequins / displays on a plane 0.9 m in
 float td=.9*inv.z; if(td<tm&&sDress>0.){ vec2 d=p.xy+r.xy*td; float n=floor(d.x/1.1),k=sh(vec2(n,id.x*3.+id.y)); vec2 f=vec2((fract(d.x/1.1)-.5)*1.1,d.y-.35); if(k>.45){ float body=min(length(f-vec2(0.,1.62))-.11, min(max(abs(f.x)-(.21-.07*smoothstep(1.4,.9,f.y)+.06*smoothstep(.9,.3,f.y)),abs(f.y-.95)-.52), max(abs(abs(f.x)-.09)-.055,abs(f.y-.22)-.24))); if(body<0.) c=mix(vec3(.82,.78,.74),mix(vec3(.08),shue(k*7.),.5)*.8,step(f.y,1.46)*step(.45,f.y)); } if(d.y<.35&&d.y>0.) c=tint*.6; }
 return c*fall; }`)
    .replace('#include <map_fragment>', `{ vec3 P=-vViewPosition,dx=dFdx(P),dy=dFdy(P); vec2 ux=dFdx(vUv),uy=dFdy(vUv); float dt=ux.x*uy.y-ux.y*uy.x; vec3 T=normalize((dx*uy.y-dy*ux.y)*sign(dt)+1e-9),B=normalize((dy*ux.x-dx*uy.x)*sign(dt)+1e-9),Nn=normalize(cross(dx,dy)); Nn*=-sign(dot(Nn,P)); vec3 V=normalize(P);
 vec2 cell=vUv/sA.xy,id=floor(cell),uv=(cell-id)*sA.xy; vec3 r=vec3(dot(V,T),dot(V,B),max(-dot(V,Nn),.02)); vec2 fw=fwidth(vUv)+1e-4;
 float pw=sA.x/sB.y,px=abs(fract(uv.x/pw+.5)-.5)*pw,m=sB.x; float bar=max(max(smoothstep(m*.5+fw.x,m*.5-fw.x,px),smoothstep(m*1.6+fw.x,m*1.6-fw.x,min(uv.x,sA.x-uv.x))),max(smoothstep(m*.6+fw.y,m*.6-fw.y,abs(uv.y-sA.w)),max(smoothstep(.18+fw.y,.18-fw.y,uv.y),smoothstep(.12+fw.y,.12-fw.y,sA.y-uv.y))));
 sGl=1.-bar; float far=clamp(max(fw.x,fw.y)*1.2-.35,0.,1.); vec3 near=shopRoom(uv,r,id); sIn=mix(near,vec3(.8)*sTone,far); diffuseColor.rgb=mix(sFrame,vec3(.02),sGl); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.45,.05,sGl);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.6,.0,sGl);')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=sIn*sGl*sB.w*mix(.34,.85,uNight);'); };
  m.customProgramCacheKey = () => 'yshop3'; ctx.materials.register(m, { snow: false }); M.set(key, m); return m;
}

/** Glowing solid: colour that is dim by day and bright at night */
export function glow(ctx, color, night = 2, day = 0.4) {
  let M = shopCache.get(ctx); if (!M) shopCache.set(ctx, M = new Map()); const key = 'g' + color + night + day; if (M.has(key)) return M.get(key);
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, roughness: 0.5 }), U = { uNight: ctx.env.uniforms.uNight, uG: { value: new THREE.Vector2(day, night) } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform vec2 uG;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=mix(uG.x,uG.y,uNight);'); }; m.customProgramCacheKey = () => 'yglow';
  ctx.materials.register(m, { wet: false, snow: false }); M.set(key, m); return m;
}

/* ---------- LED screens: fallback advertising for made-up brands ---------- */
const ADS = [['NORTHBEAM', 'see further', '#3b1c8c', '#ff5fa2'], ['POLAR FIZZ', 'cold since tuesday', '#0077c8', '#d8fbff'], ['THE GLASS HARBOUR', 'a new musical  ·  now playing', '#12060a', '#e8203a'], ['KODA RUN', 'outpace the streetcar', '#e8ff2a', '#101010'],
  ['SKYLARK', 'toronto to tokyo nonstop', '#ff7a2a', '#fff3d6'], ['MAPLE & RYE', 'smash burgers til 4', '#7a1410', '#ffcf5a'], ['LUMEN', 'light, reinvented', '#05070c', '#8fe9ff'], ['SUNDAY CLUB', 'fall collection', '#e9dfd3', '#1c1a18']];
function drawAd(x, X, Y, w, h, i) {
  const [name, line, c0, c1] = ADS[i], P = h > w, m = Math.min(w, h); x.save(); x.beginPath(); x.rect(X, Y, w, h); x.clip(); x.translate(X, Y);
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, c0); g.addColorStop(1, i === 3 ? '#b8ff00' : i === 7 ? '#cdb9a4' : i === 2 || i === 6 ? '#1b2440' : c1); x.fillStyle = g; x.fillRect(0, 0, w, h); const cx = P ? w / 2 : w * 0.72, cy = P ? h * 0.36 : h / 2;
  const orb = (px, py, r, a, b) => { const q = x.createRadialGradient(px - r * 0.3, py - r * 0.35, r * 0.05, px, py, r); q.addColorStop(0, a); q.addColorStop(1, b); x.fillStyle = q; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); };
  if (i === 0) { orb(cx, cy, m * 0.62, '#ffd1e8', 'rgba(255,95,162,0)'); x.fillStyle = '#0b0714'; x.save(); x.translate(cx, cy); x.rotate(-0.16); x.beginPath(); x.roundRect(-m * 0.19, -m * 0.38, m * 0.38, m * 0.76, m * 0.05); x.fill(); const s = x.createLinearGradient(-m * 0.17, -m * 0.36, m * 0.17, m * 0.36); s.addColorStop(0, '#7df0ff'); s.addColorStop(0.5, '#8a4dff'); s.addColorStop(1, '#ff7ab0'); x.fillStyle = s; x.beginPath(); x.roundRect(-m * 0.17, -m * 0.36, m * 0.34, m * 0.72, m * 0.035); x.fill(); x.restore(); }
  if (i === 1) { for (let k = 0; k < 60; k++) orb(hash(k) * w, hash(k + 90) * h, m * (0.01 + 0.05 * hash(k + 40)), 'rgba(255,255,255,.9)', 'rgba(255,255,255,.05)'); const s = x.createLinearGradient(cx - m * 0.15, 0, cx + m * 0.15, 0); s.addColorStop(0, '#9fb7c6'); s.addColorStop(0.3, '#fff'); s.addColorStop(0.7, '#1a86e0'); s.addColorStop(1, '#083a70'); x.fillStyle = s; x.beginPath(); x.roundRect(cx - m * 0.16, cy - m * 0.36, m * 0.32, m * 0.72, m * 0.05); x.fill(); x.fillStyle = '#e4002b'; x.fillRect(cx - m * 0.16, cy - m * 0.05, m * 0.32, m * 0.16); }
  if (i === 2) { for (let k = 0; k < 9; k++) { x.fillStyle = `rgba(232,${30 + k * 12},58,${0.18 + k * 0.05})`; x.beginPath(); x.moveTo(cx, -h * 0.1); x.lineTo(cx - m * (0.9 - k * 0.09), h); x.lineTo(cx + m * (0.9 - k * 0.09), h); x.fill(); } x.fillStyle = '#0a0406'; x.beginPath(); x.arc(cx, cy + m * 0.02, m * 0.07, 0, 7); x.fill(); x.beginPath(); x.moveTo(cx - m * 0.13, cy + m * 0.5); x.lineTo(cx - m * 0.05, cy + m * 0.1); x.lineTo(cx + m * 0.05, cy + m * 0.1); x.lineTo(cx + m * 0.13, cy + m * 0.5); x.fill(); }
  if (i === 3) { x.fillStyle = '#111'; for (let k = 0; k < 9; k++) { x.save(); x.translate(cx - m * 0.55 + k * m * 0.13, cy); x.rotate(0.45); x.fillRect(0, -m * 0.7, m * (0.012 + k * 0.006), m * 1.4); x.restore(); } orb(cx, cy, m * 0.24, '#ff4d2e', '#c81a00'); }
  if (i === 4) { orb(cx, cy + m * 0.12, m * 0.42, '#fffbe6', '#ff4e2a'); x.fillStyle = 'rgba(255,255,255,.95)'; x.save(); x.translate(cx, cy - m * 0.12); x.rotate(-0.3); x.beginPath(); x.ellipse(0, 0, m * 0.4, m * 0.035, 0, 0, 7); x.fill(); x.beginPath(); x.moveTo(-m * 0.06, 0); x.lineTo(-m * 0.2, m * 0.22); x.lineTo(-m * 0.12, m * 0.22); x.lineTo(m * 0.1, 0); x.fill(); x.beginPath(); x.moveTo(-m * 0.36, 0); x.lineTo(-m * 0.44, -m * 0.12); x.lineTo(-m * 0.38, -m * 0.12); x.lineTo(-m * 0.28, 0); x.fill(); x.restore(); }
  if (i === 5) { const lay = [['#d98b3a', 0.2], ['#5fae3a', 0.05], ['#e33b2a', 0.05], ['#5a2a16', 0.1], ['#ffd046', 0.04], ['#5a2a16', 0.1], ['#d08030', 0.09]]; let yy = cy - m * 0.32; for (const [col, t] of lay) { x.fillStyle = col; x.beginPath(); x.roundRect(cx - m * 0.33, yy, m * 0.66, t * m, t > 0.15 ? [m * 0.2, m * 0.2, 6, 6] : m * 0.03); x.fill(); yy += t * m; } }
  if (i === 6) { for (let k = 0; k < 14; k++) { x.strokeStyle = `hsla(${185 + k * 6},100%,${60 + k * 2}%,${0.9 - k * 0.055})`; x.lineWidth = m * 0.012; x.beginPath(); x.arc(cx, cy, m * (0.08 + k * 0.03), k * 0.5, k * 0.5 + 4.4); x.stroke(); } }
  if (i === 7) { x.fillStyle = '#b5462f'; x.beginPath(); x.arc(cx, cy - m * 0.24, m * 0.09, 0, 7); x.fill(); x.fillStyle = '#26211d'; x.beginPath(); x.moveTo(cx - m * 0.1, cy - m * 0.12); x.lineTo(cx + m * 0.1, cy - m * 0.12); x.lineTo(cx + m * 0.26, cy + m * 0.6); x.lineTo(cx - m * 0.26, cy + m * 0.6); x.fill(); x.fillStyle = '#b5462f'; x.fillRect(cx - m * 0.1, cy + m * 0.1, m * 0.2, m * 0.03); }
  const ink = { 3: '#101010', 7: '#1c1a18' }[i] || '#fff'; x.fillStyle = ink; x.textAlign = P ? 'center' : 'left'; const words = name.length > 10 ? name.split(' ').reduce((a, s) => { if (a.length && (a.at(-1) + s).length < 10) a[a.length - 1] += ' ' + s; else a.push(s); return a; }, []) : [name], tw = P ? w * 0.86 : w * 0.5; let fs = m * 0.3; x.font = `900 ${fs}px Helvetica, Arial, sans-serif`; const mw = Math.max(...words.map(s => x.measureText(s).width)); fs = Math.min(fs, fs * tw / mw); x.font = `900 ${fs}px Helvetica, Arial, sans-serif`;
  const tx = P ? w / 2 : w * 0.05; let ty = P ? h * 0.76 - (words.length - 1) * fs * 0.5 : h * 0.5 - (words.length - 1) * fs * 0.5; for (const s of words) { x.fillText(s, tx, ty); ty += fs * 0.98; } let fl = fs * 0.34; x.font = `500 ${fl}px Helvetica, Arial, sans-serif`; const lw = x.measureText(line).width; if (lw > tw) { fl *= tw / lw; x.font = `500 ${fl}px Helvetica, Arial, sans-serif`; } x.fillText(line, tx, ty - fs * 0.35); x.restore();
}
let adTex = null; const adAtlas = () => { if (adTex) return adTex; adTex = [[1024, 512], [512, 1024]].map(([w, h]) => { const [c, x] = cv(2048, 2048), n = 2048 / w; for (let i = 0; i < 8; i++) drawAd(x, (i % n) * w, Math.floor(i / n) * h, w, h, i); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  const [c, x] = cv(2048, 64); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 64); x.font = '700 44px Helvetica, Arial, sans-serif'; x.textBaseline = 'middle'; let p = 10; for (const [s, col] of [['SANKOFA SQUARE', '#fff'], ['LIVE MUSIC TONIGHT 8 PM', '#ffb000'], ['LINE 1 GOOD SERVICE', '#35e06a'], ['WELCOME TO TORONTO', '#ff4040'], ['LAKE BREEZE BY EVENING', '#5fd0ff']]) { x.fillStyle = col; x.fillText(s, p, 34); p += x.measureText(s).width + 70; } const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; adTex.push(t); return adTex; };
let screenMat = null;
function getScreenMat(ctx) {
  if (screenMat) return screenMat; const [L, P, K] = adAtlas(), m = screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); m.defines = { USE_UV: '' }; m.name = 'screens'; const U = { adL: { value: L }, adP: { value: P }, adK: { value: K }, uTime: ctx.env.uniforms.uTime, uNight: ctx.env.uniforms.uNight };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aScr; flat varying vec4 vScr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvScr=aScr;');
    s.fragmentShader = s.fragmentShader.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>
uniform sampler2D adL,adP,adK; uniform float uTime,uNight; flat varying vec4 vScr;
float ah(float n){return fract(sin(n*91.7+vScr.z*17.3)*43758.5453);}
vec3 ad(vec2 p,float n){ float asp=vScr.x/vScr.y,i=floor(ah(n)*7.999),kb=1.02+.02*sin(uTime*.23+n); p=(p-.5)/kb+.5; vec2 q=p,dx,dy; if(asp>=1.){ float r=asp/2.; q=r>1.?vec2(q.x,(q.y-.5)/r+.5):vec2(q.x*r,q.y); vec2 cell=vec2(mod(i,2.),floor(i/2.)),u=vec2((cell.x+q.x)*.5,1.-(cell.y+1.-q.y)*.25); return textureGrad(adL,u,dFdx(vUv)*vec2(.5,.25),dFdy(vUv)*vec2(.5,.25)).rgb; }
 float r=asp*2.; q=(q-.5)*(r>1.?vec2(1.,1./r):vec2(r,1.))+.5; vec2 cell=vec2(mod(i,4.),floor(i/4.)),u=vec2((cell.x+q.x)*.25,1.-(cell.y+1.-q.y)*.5); return textureGrad(adP,u,dFdx(vUv)*vec2(.25,.5),dFdy(vUv)*vec2(.25,.5)).rgb; }`)
      .replace('#include <map_fragment>', `{ vec2 p=vUv; vec3 c; if(vScr.w>1.5){ c=texture2D(adK,vec2(p.x*vScr.x/vScr.y/32.+uTime*.012,p.y)).rgb*1.4; } else if(vScr.w>.5){ c=ad(p,3.)*(.82+.18*smoothstep(0.,.3,p.y)); }
 else { float D=6.+4.*ah(1.),T=(uTime+vScr.z*3.1)/D,n=floor(T),f=smoothstep(0.,.09,fract(T)),k=ah(n+50.); vec3 A=ad(p,n-1.),B=ad(p,n); float w=k<.35?step(p.x,f):k<.7?step(1.-p.y,f):f; c=mix(A,B,w); c*=1.+.35*exp(-pow((p.x+p.y*.4-fract(T*2.)*2.2+.3)*6.,2.));
  vec2 g=vUv*vScr.xy/.045,fg=fwidth(g); float dv=clamp(1.2-max(fg.x,fg.y)*2.,0.,1.); vec2 l=fract(g)-.5; c*=mix(1.,smoothstep(.55,.2,length(l))*1.9,dv*.8); }
 diffuseColor.rgb=c*(vScr.w>.5&&vScr.w<1.5?mix(.62,1.,uNight):mix(1.15,1.45,uNight)); }`); };
  m.customProgramCacheKey = () => 'yscreen2'; return ctx.materials.register(m, { wet: false, snow: false, lights: false, shadows: false });
}
function screenMesh(ctx, d, list) {
  const p = [], n = [], u = [], s = [], ix = []; list.forEach((q, i) => { q.seed = i * 1.37 + (d.id || '').length; const k = p.length / 3, wn = [q.n[0] * C18 + q.n[2] * S18, q.n[1], -q.n[0] * S18 + q.n[2] * C18]; q.world = q.c.map(c => { const [x, z] = W(c[0], c[2]); return [x, c[1], z]; }); q.wn = wn;
    q.world.forEach((c, j) => { p.push(c[0] - d.x, c[1], c[2] - d.z); n.push(...wn); u.push(j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0); s.push(q.w, q.h, q.seed, q.kind === 'ticker' ? 2 : q.kind === 'board' ? 1 : 0); }); q.first = ix.length; ix.push(k, k + 1, k + 2, k, k + 2, k + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('aScr', new THREE.Float32BufferAttribute(s, 4)); g.setIndex(ix); const m = new THREE.Mesh(g, getScreenMat(ctx)); m.name = 'screens'; return m;
}
const known = new Map();
function publish(ctx, list, mesh) {
  let S = ctx.services.get('screens'); const fresh = !S; S ||= [];
  for (const q of list) { let e = known.get(q.id); if (!e) { e = { id: q.id, corners: q.world, normal: q.wn, w: q.w, h: q.h, uvAspect: q.w / q.h, kind: q.kind, hidden: false, parts: [] }; const set = (v) => { e.hidden = v; for (const [g, f, orig] of e.parts) { const a = g.index.array; for (let i = 0; i < 6; i++) a[f + i] = v ? orig[0] : orig[i]; g.index.needsUpdate = true; } }; e.hide = () => set(true); e.show = () => set(false); known.set(q.id, e); S.push(e); }
    const a = mesh.geometry.index.array; e.parts.push([mesh.geometry, q.first, Array.from(a.slice(q.first, q.first + 6))]); if (e.hidden) e.hide(); }
  if (fresh) ctx.services.provide('screens', S); ctx.events?.emit('screens', S);
}
/** lattice panel between two vertical lines: horizontals every `step`, X bracing */
export function lattice(kit, k, p, q, y0, y1, step, t = 0.22, legs = true) { const b = kit.b; if (legs) for (const v of [p, q]) b.beam(k, [v[0], y0, v[1]], [v[0], y1, v[1]], t * 1.5, t * 1.5, 6); for (let y = y0; y < y1 - 0.5; y += step) { const t1 = Math.min(y1, y + step); b.beam(k, [p[0], t1, p[1]], [q[0], t1, q[1]], t, t, 4); b.beam(k, [p[0], y, p[1]], [q[0], t1, q[1]], t * 0.7, t * 0.7, 4); b.beam(k, [q[0], y, q[1]], [p[0], t1, p[1]], t * 0.7, t * 0.7, 4); } }
