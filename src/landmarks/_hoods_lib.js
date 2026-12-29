/* Shared kit for the neighbourhood landmarks (chinatown, kensington, rc-harris, ...). HB = MeshBuilder + vertex colours + real wall openings.
   Local "front frame": x runs along the facade, y up, +z out of the wall. HB.edge() puts you there for any footprint edge. */
import * as THREE from 'three';
import { MeshBuilder } from '../core/meshbuilder.js';
const C = new THREE.Color(), lin = (h) => { C.set(h); return [C.r, C.g, C.b]; };
export const mulberry = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export class HB extends MeshBuilder {
  constructor() { super(); this.c = [1, 1, 1]; this.cell = ''; this.lod = 0; }
  /** with b.lod = cell size, everything drawn inside detail() goes to per-cell meshes that lodUpdate() hides at distance */
  _g(k) { return super._g(k + this.cell); }
  detail(fn) { if (this.lod && !this.cell) { const e = this.m.elements; this.cell = '@' + Math.floor(e[12] / this.lod) + '_' + Math.floor(e[14] / this.lod); fn(); this.cell = ''; } else fn(); }
  /** current vertex colour (sRGB hex), k = brightness */
  col(h, k = 1) { const l = lin(h); this.c = [l[0] * k, l[1] * k, l[2] * k]; return this; }
  _v(g, ...a) { (g.c || (g.c = [])).push(this.c[0], this.c[1], this.c[2]); return super._v(g, ...a); }
  /** frame on footprint edge i (a -> b of a CCW poly): x from b to a, +z outward. fn(length) */
  edge(poly, i, y, fn) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return this.at(b[0], y, b[1], Math.atan2(dz / l, -dx / l), 1, () => fn(l)); }
  /** wall in the z=0 plane. shape [w,h] or outline [[x,y]..]; ops [{x,y,w,h,arch?,kind}] cut real openings with reveals and fill them. o {d reveal depth, reveal colour, frame colour, lit fn} */
  wall(k, shape, ops = [], o = {}) {
    const P = typeof shape[0] === 'number' ? [[0, 0], [shape[0], 0], [shape[0], shape[1]], [0, shape[1]]] : shape, c = P.map(p => new THREE.Vector2(p[0], p[1])), g = this._g(k), d = o.d ?? 0.14;
    const rings = ops.map(q => HB.hole(q)), hs = rings.map(r => r.map(p => new THREE.Vector2(p[0], p[1]))), all = c.concat(...hs), f = THREE.ShapeUtils.triangulateShape(c, hs), id = all.map(p => this._v(g, p.x, p.y, 0, 0, 0, 1, p.x, p.y));
    for (const [a, b, e] of f) { const A = all[a], B = all[b], D = all[e]; (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x) > 0 ? g.i.push(id[a], id[b], id[e]) : g.i.push(id[a], id[e], id[b]); }
    const save = this.c; ops.forEach((q, i) => { const r = rings[i]; if (o.reveal) this.col(o.reveal); for (let j = 0; j < r.length; j++) { const a = r[j], b = r[(j + 1) % r.length]; this.quad(o.rk || 'plain', [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -d], [a[0], a[1], -d]); } this.fill(q, r, -d, o); this.c = save; }); return this;
  }
  static hole(q) { const { x, y, w, h, arch = 0 } = q, r = [[x, y], [x + w, y], [x + w, y + h - arch]]; if (arch) { const n = q.seg || 8; for (let i = 1; i < n; i++) { const t = i / n * Math.PI; r.push([x + w / 2 + Math.cos(t) * w / 2, y + h - arch + Math.sin(t) * arch]); } } r.push([x, y + h - arch]); return r; }
  poly2(k, r, z, u0 = 0, v0 = 0) { const g = this._g(k), v = r.map(p => new THREE.Vector2(p[0], p[1])), f = THREE.ShapeUtils.triangulateShape(v, []), id = r.map(p => this._v(g, p[0], p[1], z, 0, 0, 1, p[0] + u0, p[1] - v0)); for (const [a, b, e] of f) { const A = v[a], B = v[b], D = v[e]; (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x) > 0 ? g.i.push(id[a], id[b], id[e]) : g.i.push(id[a], id[e], id[b]); } return this; }
  /** thin bar standing proud of plane z by t */
  bar(k, x0, y0, x1, y1, z, t = 0.05) { this.quad(k, [x0, y0, z + t], [x1, y0, z + t], [x1, y1, z + t], [x0, y1, z + t]); if (x1 - x0 > y1 - y0) this.quad(k, [x0, y1, z + t], [x1, y1, z + t], [x1, y1, z], [x0, y1, z]).quad(k, [x0, y0, z], [x1, y0, z], [x1, y0, z + t], [x0, y0, z + t]); else this.quad(k, [x1, y0, z + t], [x1, y0, z], [x1, y1, z], [x1, y1, z + t]).quad(k, [x0, y0, z], [x0, y0, z + t], [x0, y1, z + t], [x0, y1, z]); return this; }
  /** glazing / door inside an opening. kind: sash (default) | shop | door | louvre | blank | none ; lit 0..1 warm light at night; goods => stocked window */
  fill(q, ring, z, o = {}) {
    const { x, y, w, h, arch = 0, kind = 'sash' } = q, fr = q.frame ?? o.frame ?? 0xe9e4d8, f = q.fw || 0.06; if (kind === 'none') return;
    const lit = q.lit ?? (o.lit ? o.lit() : 0), pane = (r) => { this.c = [lit, lit * (q.cool ? .92 : .74), lit * (q.cool ? .8 : .44)]; this.poly2('glass', r, z, kind === 'shop' ? 1000 : 0, kind === 'shop' ? y : 0); };
    if (kind === 'blank') { this.col(fr); this.poly2('plain', ring, z); return; }
    if (kind === 'door') { this.col(fr); this.poly2('plain', ring, z); const gy = y + h * (q.glaze ?? .45), gh = h - (gy - y) - .16; if (q.glaze !== 1) { this.c = [lit, lit * .74, lit * .44]; this.quad('glass', [x + .14, gy, z + .02], [x + w - .14, gy, z + .02], [x + w - .14, gy + gh, z + .02], [x + .14, gy + gh, z + .02]); } this.detail(() => { this.col(fr, .7); this.bar('plain', x + .14, y + .16, x + w - .14, gy - .16, z, .025); this.col(0xc9b57a); this.box('plain', x + w - .1, y + h * .46, z + .05, .04, .12, .06); }); return; }
    pane(ring); if (this.lod && !this.cell) { this.detail(() => this.sashBars(q, z, fr, f)); return; } this.sashBars(q, z, fr, f);
  }
  sashBars(q, z, fr, f) { const { x, y, w, h, arch = 0, kind = 'sash' } = q; this.col(fr); const B = (a, b, c, d, t) => this.bar('plain', a, b, c, d, z, t); B(x, y, x + w, y + f * 1.3); B(x, y, x + f, y + h - arch); B(x + w - f, y, x + w, y + h - arch); if (!arch) B(x, y + h - f, x + w, y + h);
    if (kind === 'sash') { B(x, y + (h - arch) * .52, x + w, y + (h - arch) * .52 + f, .07); if (q.mull) for (let i = 1; i <= q.mull; i++) B(x + w * i / (q.mull + 1) - f / 2, y, x + w * i / (q.mull + 1) + f / 2, y + h - arch * .3, .07); }
    if (kind === 'shop' || kind === 'grid') { const n = q.nx ?? Math.max(1, Math.round(w / 1.5)), m = q.ny || 0; for (let i = 1; i < n; i++) B(x + w * i / n - f / 2, y, x + w * i / n + f / 2, y + h - arch * .4); for (let i = 1; i <= m; i++) B(x, y + (h - arch) * i / (m + 1) - f / 2, x + w, y + (h - arch) * i / (m + 1) + f / 2); if (q.transom) B(x, y + h - q.transom, x + w, y + h - q.transom + f); }
    if (kind === 'louvre') for (let i = 1; i < h / .14; i++) B(x, y + i * .14 - .05, x + w, y + i * .14);
  }
  /** gable roof over the local rect x 0..w, z -d..0, ridge along z (front gable) or x. over = overhang */
  gable(k, w, d, y, rise, along = 'z', over = .3, tk = 'plain', tc) {
    const q = (a, b, c, e) => { this.quad(k, a, b, c, e); };
    if (along === 'z') { const m = w / 2, s = rise / m, o = over, e = y - o * s; q([w + o, e, o], [w + o, e, -d - o], [m, y + rise, -d - o], [m, y + rise, o]); q([-o, e, -d - o], [-o, e, o], [m, y + rise, o], [m, y + rise, -d - o]); if (tc != null) { const s0 = this.c; this.col(tc); const T = .22; this.quad(tk, [-o, e - T, o + .02], [m, y + rise - T, o + .02], [m, y + rise, o + .02], [-o, e, o + .02]); this.quad(tk, [m, y + rise - T, o + .02], [w + o, e - T, o + .02], [w + o, e, o + .02], [m, y + rise, o + .02]); this.quad(tk, [m, y + rise - T, o + .02], [-o, e - T, o + .02], [-o, e - T, 0], [m, y + rise - T, 0]); this.quad(tk, [w + o, e - T, o + .02], [m, y + rise - T, o + .02], [m, y + rise - T, 0], [w + o, e - T, 0]); this.c = s0; } }
    else { const m = d / 2, s = rise / m, o = over, e = y - o * s; q([0, e, o], [w, e, o], [w, y + rise, -m], [0, y + rise, -m]); q([w, e, -d - o], [0, e, -d - o], [0, y + rise, -m], [w, y + rise, -m]); if (tc != null) { const s0 = this.c; this.col(tc); this.quad(tk, [0, e - .2, o], [w, e - .2, o], [w, e, o], [0, e, o]); this.quad(tk, [0, e - .2, 0], [w, e - .2, 0], [w, e - .2, o], [0, e - .2, o]); this.c = s0; } } return this;
  }
  /** sloped fabric awning along the facade */
  awning(k, x, y, w, h, out, stripes, c1, c2, val = .22) { const n = stripes ? Math.max(2, Math.round(w / .32)) : 1; for (let i = 0; i < n; i++) { this.col(i & 1 ? c2 : c1); const a = x + w * i / n, b = x + w * (i + 1) / n; this.quad(k, [a, y, out], [b, y, out], [b, y + h, 0], [a, y + h, 0]); this.quad(k, [a, y - val, out], [b, y - val, out], [b, y, out], [a, y, out]); } this.col(c1, .8); this.tri(k, [x, y, 0], [x, y, out], [x, y + h, 0]); this.tri(k, [x + w, y, out], [x + w, y, 0], [x + w, y + h, 0]); return this; }
  /** textured quad on the facade plane: uv = [u0,vTop,u1,vBottom] */
  tex(k, x, y, w, h, z, uv, flip) { const [a, t, b, m] = flip ? [uv[2], uv[1], uv[0], uv[3]] : uv, s = this.c; this.c = [1, 1, 1]; this.quad(k, [x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [[a, m], [b, m], [b, t], [a, t]]); this.c = s; return this; }
  /** double-sided sign blade standing out from the wall (plane perpendicular to it) */
  blade(k, x, y, z0, w, h, uv, t = .12) { const [a, tp, b, m] = uv, s = this.c; this.c = [1, 1, 1]; this.quad(k, [x + t / 2, y, z0 + w], [x + t / 2, y, z0], [x + t / 2, y + h, z0], [x + t / 2, y + h, z0 + w], [[a, m], [b, m], [b, tp], [a, tp]]); this.quad(k, [x - t / 2, y, z0], [x - t / 2, y, z0 + w], [x - t / 2, y + h, z0 + w], [x - t / 2, y + h, z0], [[a, m], [b, m], [b, tp], [a, tp]]); this.c = s; this.quad('plain', [x - t / 2, y, z0 + w], [x + t / 2, y, z0 + w], [x + t / 2, y + h, z0 + w], [x - t / 2, y + h, z0 + w]); this.quad('plain', [x - t / 2, y + h, z0 + w], [x + t / 2, y + h, z0 + w], [x + t / 2, y + h, z0], [x - t / 2, y + h, z0]); this.quad('plain', [x - t / 2, y, z0], [x + t / 2, y, z0], [x + t / 2, y, z0 + w], [x - t / 2, y, z0 + w]); return this; }
  build(mats, o = {}) { const { cast = true, receive = true } = o, G = new THREE.Group(), cells = new Map();
    for (const [key, g] of this.b) { const [k, cell] = key.split('@'); if (!g.i.length) continue; const n = g.p.length / 3, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); const N = new Int8Array(n * 4); for (let i = 0; i < n; i++) { N[i * 4] = Math.round(g.n[i * 3] * 127); N[i * 4 + 1] = Math.round(g.n[i * 3 + 1] * 127); N[i * 4 + 2] = Math.round(g.n[i * 3 + 2] * 127); } geo.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2)); const c = new Uint16Array(n * 4); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) c[i * 4 + j] = Math.min(65535, Math.max(0, g.c[i * 3 + j] * 65535)); c[i * 4 + 3] = 65535; } geo.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
      geo.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(g.i, 1) : new THREE.Uint16BufferAttribute(g.i, 1)); if (!mats[k]) console.warn('HB: no material for', k); const m = new THREE.Mesh(geo, mats[k] || new THREE.MeshStandardMaterial({ color: 0xff00ff })); m.name = k; m.castShadow = cast && k !== 'glass' && k !== 'sign' && k !== 'art'; m.receiveShadow = receive; let H = G; if (cell) { H = cells.get(cell); if (!H) { cells.set(cell, H = new THREE.Group()); H.userData.box = new THREE.Box3(); G.add(H); } geo.computeBoundingBox(); H.userData.box.union(geo.boundingBox); m.castShadow = false; } H.add(m); }
    G.userData.cells = [...cells.values()]; this.b.clear(); return G; }
}

// ---------------------------------------------------------------- materials
let glassM, leafM;
/** window glass: vertex colour = night light; uv.x > 500 = stocked shop window */
export function glass(ctx) {
  if (glassM) return glassM; const m = glassM = new THREE.MeshStandardMaterial({ color: 0x141a1e, roughness: 0.07, metalness: 0.0, vertexColors: true, envMapIntensity: 1.3 }); m.defines = { USE_UV: '' }; m.name = 'hoodGlass'; const uNight = ctx.env.uniforms.uNight;
  m.onBeforeCompile = (s) => { s.uniforms.uNightG = uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uNightG; vec3 hGoods; float hh2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}`).replace('#include <color_fragment>', `hGoods=vec3(0.);
if(vUv.x>500.){ vec2 q=vUv*vec2(4.6,2.6); q.x+=floor(q.y)*.37; vec2 c=floor(q),f=fract(q); float a=hh2(c+7.),b=hh2(c*1.7+3.); vec3 t=.5+.5*cos(6.283*(a+vec3(0.,.33,.67))); t=mix(vec3(dot(t,vec3(.33))),t,.42)*(.25+.75*b*b);
 float e=smoothstep(.02,.12,f.x)*smoothstep(.98,.86,f.x)*smoothstep(.0,.06,f.y)*smoothstep(.55+.4*b,.5+.4*b,f.y); float shelf=smoothstep(.06,.0,f.y); float up=smoothstep(2.4,.9,vUv.y); hGoods=mix(vec3(.09,.075,.06),t,e*up)+shelf*.08*up; diffuseColor.rgb=hGoods*.3; }`)
    .replace('#include <emissivemap_fragment>', `{ vec3 l=vColor.rgb; float n=hh2(floor(vUv*.7)+.5); totalEmissiveRadiance+= (vUv.x>500. ? l*(.25+1.5*hGoods) : l*(.55+.45*n)*smoothstep(-1.,2.,2.+0.*n))*(uNightG*1.25+.02); }`); };
  m.customProgramCacheKey = () => 'hoodGlass'; return ctx.materials.register(m, { snow: false });
}
/** alpha-tested foliage card material (vertex colour tints it) */
export function leaves(ctx) {
  if (leafM) return leafM; const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), R = mulberry(3);
  for (let i = 0; i < 150; i++) { const x = 128 + (R() - .5) * 210 * Math.sqrt(R()), y = 128 + (R() - .5) * 210 * Math.sqrt(R()), a = R() * 6.3, l = 14 + R() * 20, v = 150 + R() * 105 | 0; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, l, l * .38, 0, 0, 7); g.fill(); g.strokeStyle = `rgb(${v * .7 | 0},${v * .7 | 0},${v * .7 | 0})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; leafM = new THREE.MeshStandardMaterial({ map: t, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .75 }); leafM.name = 'hoodLeaves'; return ctx.materials.register(leafM);
}
/** bushy clump of leaf cards */
export function clump(b, x, y, z, r, h, n, cols, R) { for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * r, s = (.35 + R() * .5) * Math.min(1, r * 1.6), Y = y + R() * h, tx = R() * 6.28, c = Math.cos(tx) * s, q = Math.sin(tx) * s, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, lx = (R() - .5) * s, lz = (R() - .5) * s; b.col(cols[Math.floor(R() * cols.length)], .7 + R() * .5); b.quad('leaf', [X - c, Y - s * .5, Z - q], [X + c, Y - s * .5, Z + q], [X + c + lx, Y + s, Z + q + lz], [X - c + lx, Y + s, Z - q + lz], [[0, 0], [1, 0], [1, 1], [0, 1]]); } }
export const paint = (lib) => lib.mat({ pbr: 'brick_painted', scale: 2, vertexColors: true });
export const plain = (lib) => lib.mat({ vertexColors: true, roughness: .62 });
export const fabric = (lib) => lib.mat({ vertexColors: true, roughness: .9, side: THREE.DoubleSide });
export const shingle = (lib) => lib.mat({ pbr: 'roof_shingles', scale: 2, vertexColors: true });
export const pave = (lib) => lib.mat({ pbr: 'sidewalk', scale: 3, vertexColors: true });
export const flatRoof = (lib) => lib.mat({ pbr: 'roof_gravel', scale: 3, vertexColors: true });

// ---------------------------------------------------------------- worker-painted sheets
let W, seq = 0; const wait = new Map();
function work(msg, tr) { if (!W) { W = new Worker(new URL('./_hoods_art.worker.js', import.meta.url), { type: 'module' }); W.onmessage = ({ data }) => { const f = wait.get(data.id); wait.delete(data.id); if (data.err) console.error('hoods art', data.err); f?.(data.bmp || null); }; W.onerror = (e) => { console.error('hoods art worker', e.message); for (const f of wait.values()) f(null); wait.clear(); }; } return new Promise(r => { const id = ++seq; wait.set(id, r); W.postMessage({ id, ...msg }, tr || []); }); }
function sheetTex(ctx, bmp) { const t = new THREE.Texture(bmp || undefined); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = !!bmp; return t; }
let artP;
/** Promise<material> with 32 original murals, painted once by _hoods_art.worker.js {kind:'murals'} and shipped as one sheet; muralUV(i) picks one. Panel = 10 x 5 m. */
export function art(lib) { const { ctx } = lib; return artP || (artP = fetch(ctx.url(`data/landmarks-hoods/murals-${(ctx.quality.textures || 1024) >= 1024 ? 4096 : 2048}.webp`)).then(r => r.blob()).then(createImageBitmap).catch(() => null).then(bmp => { const n = ctx.assets.pbr('brick_painted').normalMap, m = new THREE.MeshStandardMaterial({ map: sheetTex(ctx, bmp), normalMap: n, normalScale: new THREE.Vector2(.55, .55), roughness: .55, vertexColors: true }); m.name = 'hoodArt';
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_NORMALMAP\nvNormalMapUv*=20.;\n#endif'); }; m.customProgramCacheKey = () => 'hoodArt'; return ctx.materials.register(m); })); }
export const NM = 32;
/** uv rect [u0,vTop,u1,vBottom] of mural i; sub = [x0,x1,y0,y1] 0..1 crop (y from the top) */
export function muralUV(i, sub = [0, 1, 0, 1]) { i = ((i % NM) + NM) % NM; const e = .0008, u = (i % 4) / 4, v = Math.floor(i / 4) / 8; return [u + sub[0] / 4 + e, v + sub[2] / 8 + e, u + sub[1] / 4 - e, v + sub[3] / 8 - e]; }
/** Sign sheet: add({t,s,fg,bg,f,st,v,lines}, metresWide, metresHigh) -> uv rect usable at once; mat() -> Promise<material> */
export class Signs {
  constructor(lib, W = 2048, H = 1024, ppm = 110) { Object.assign(this, { lib, W, H, ppm, x: 2, y: 2, row: 0, specs: [], cache: new Map() }); }
  add(s, w, h) { const k = JSON.stringify([s, w.toFixed(1), h.toFixed(1)]); if (this.cache.has(k)) return this.cache.get(k); let pw = Math.min(this.W - 4, Math.round(w * this.ppm)), ph = Math.round(h * this.ppm * Math.min(1, pw / (w * this.ppm))); if (this.x + pw + 2 > this.W) { this.x = 2; this.y += this.row + 3; this.row = 0; } if (this.y + ph > this.H) { const like = this.specs.filter(q => Math.abs(q.w / q.h / (w / h) - 1) < .35 && !q.v === !s.v), old = (like.length ? like : this.specs)[(this.n = (this.n || 0) + 7) % (like.length || this.specs.length || 1)]; if (!this.full) { this.full = true; console.warn('hoods sign sheet full after', this.specs.length); } return old ? old.uv : [0, 0, .01, .01]; }
    const uv = [this.x / this.W, this.y / this.H, (this.x + pw) / this.W, (this.y + ph) / this.H]; this.specs.push({ ...s, x: this.x, y: this.y, w: pw, h: ph, uv }); this.x += pw + 3; this.row = Math.max(this.row, ph); this.cache.set(k, uv); return uv; }
  async mat(o = {}) { const { ctx } = this.lib, bmp = await work({ kind: 'signs', w: this.W, h: this.H, specs: this.specs, fonts: [['Jost', ctx.url('fonts/ui/jost.woff2')], ['Overpass', ctx.url('fonts/ui/overpass.woff2')]] }), t = sheetTex(ctx, bmp), m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: .45, vertexColors: true }), u = ctx.env.uniforms.uNight, k = o.glow ?? .7; m.name = 'hoodSign';
    m.onBeforeCompile = (s) => { s.uniforms.uNightS = u; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNightS;').replace('#include <emissivemap_fragment>', `totalEmissiveRadiance+=texture2D(map,vMapUv).rgb*vColor.rgb*uNightS*${k.toFixed(2)};`); }; m.customProgramCacheKey = () => 'hoodSign' + k; return ctx.materials.register(m); }
}
/** bays of real openings on every edge of a footprint, with piers, base and cornice. o {bay, op(bayW,h,edge)->[openings rel. to bay], pier [w,proud], base h, cornice h, stone key/colour, cap key, skip(i), min} */
export function facade(b, k, poly0, y0, y1, o = {}) {
  const poly = MeshBuilder.ccw(poly0), c0 = b.c, sk = o.sk || 'stone', h = y1 - y0;
  poly.forEach((p, i) => { if (o.skip?.(i, poly)) return; b.edge(poly, i, y0, (w) => { if (w < .05) return; const n = w < (o.min ?? 2.5) ? 0 : Math.max(1, Math.round(w / (o.bay || 5))), s = w / (n || 1), ops = []; for (let j = 0; j < n; j++) for (const q of o.op?.(s, h, i, j, n, w) || []) if (q.w > .2 && q.h > .2) ops.push({ ...q, x: q.x + j * s }); b.c = c0; b.wall(k, [w, h], ops, { d: o.d ?? .3, reveal: o.reveal, frame: o.frame, lit: o.lit });
    if (o.stone != null) { b.col(o.stone); if (o.pier && n) for (let j = 0; j <= n; j++) { const x = Math.min(w - o.pier[0] / 2, Math.max(o.pier[0] / 2, j * s)); b.bar(sk, x - o.pier[0] / 2, o.base || 0, x + o.pier[0] / 2, h - (o.pier[2] ?? 0), 0, o.pier[1]); } if (o.base) b.bar(sk, -.02, 0, w + .02, o.base, 0, (o.pier?.[1] || .1) + .05); if (o.cornice) { const t = (o.pier?.[1] || .1) + .12; b.bar(sk, -t, h - o.cornice, w + t, h, 0, t); } o.extra?.(w, h, i, n, s); } }); });
  b.c = c0; if (o.cap) { if (o.capCol != null) b.col(o.capCol); b.cap(o.cap, poly, y1 - (o.lip ?? .25)); } b.c = c0; return b;
}
/** hipped roof over a 4-corner poly (any order); ridge along the long side */
export function hip(b, k, poly0, y0, y1, over = .5, run) { const P = inset(MeshBuilder.ccw(poly0), over), L = (i) => Math.hypot(P[(i + 1) % 4][0] - P[i][0], P[(i + 1) % 4][1] - P[i][1]), q = L(0) >= L(1) ? P : [P[1], P[2], P[3], P[0]], [A, B, C, D] = q, w = Math.hypot(C[0] - B[0], C[1] - B[1]), l = Math.hypot(B[0] - A[0], B[1] - A[1]), u = [(B[0] - A[0]) / l, (B[1] - A[1]) / l], r = run ?? Math.min(w / 2, l / 2 - .01), m1 = [(A[0] + D[0]) / 2 + u[0] * r, (A[1] + D[1]) / 2 + u[1] * r], m2 = [(B[0] + C[0]) / 2 - u[0] * r, (B[1] + C[1]) / 2 - u[1] * r], v = (p, y) => [p[0], y, p[1]];
  b.quad(k, v(B, y0), v(A, y0), v(m1, y1), v(m2, y1)); b.quad(k, v(D, y0), v(C, y0), v(m2, y1), v(m1, y1)); b.tri(k, v(A, y0), v(D, y0), v(m1, y1)); b.tri(k, v(C, y0), v(B, y0), v(m2, y1)); return b; }
/** proud arch surround in the front frame */
export function archTrim(b, k, x, y, w, h, arch, t = .5, z = .15) { const r = HB.hole({ x, y, w, h, arch, seg: 16 }), cx = x + w / 2, cy = y + h - arch, out = r.map(([a, c]) => c <= cy + .001 ? [a < cx ? a - t : a + t, c] : [cx + (a - cx) * (w / 2 + t) / (w / 2), cy + (c - cy) * (arch + t) / arch]); for (let i = 1; i < r.length; i++) { const j = (i + 1) % r.length; if (i === r.length - 1) { b.quad(k, [out[i][0], out[i][1], z], [out[0][0], out[0][1], z], [r[0][0], r[0][1], z], [r[i][0], r[i][1], z]); b.quad(k, [out[i][0], out[i][1], 0], [out[0][0], out[0][1], 0], [out[0][0], out[0][1], z], [out[i][0], out[i][1], z]); continue; } b.quad(k, [r[i][0], r[i][1], z], [out[i][0], out[i][1], z], [out[j][0], out[j][1], z], [r[j][0], r[j][1], z]); b.quad(k, [out[i][0], out[i][1], z], [out[i][0], out[i][1], 0], [out[j][0], out[j][1], 0], [out[j][0], out[j][1], z]); } }
/** make sure terrain is loaded under a list of points before heightAt() */
export async function terrainFor(ctx, pts) { const s = new Set(pts.map(p => Math.floor(p[0] / 1024) + ',' + Math.floor(p[1] / 1024))); await Promise.all([...s].map(k => ctx.terrain.load(...k.split(',').map(Number)))); }
export const rel = (poly, x, z) => poly.map(p => [p[0] - x, p[1] - z]);
/** rectangle poly from centre, size and heading (x axis direction angle, rad, in x/z) */
export function rect(cx, cz, w, d, a = 0) { const c = Math.cos(a), s = Math.sin(a); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cz + u * s + v * c]); }
/** offset a convex-ish CCW polygon by d (+ = outwards) */
export function inset(poly, d) { const n = poly.length; return poly.map((p, i) => { const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2], k = Math.max(.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * d / k, p[1] + (n1[1] + n2[1]) * d / k]; }); }
export { THREE };
/** far state from [[world poly, y0, y1, sRGB wall, sRGB roof], ...]: one vertex-coloured mesh */
export function farPrisms(lib, X, Z, list) { const b = new HB(); for (const [p, y0, y1, w, r] of list) { b.col(w); b.prism('plain', rel(p, X, Z), y0, y1, { cap: false }); b.col(r); b.cap('plain', rel(p, X, Z), y1); } return b.build({ plain: plain(lib) }); }
const lodP = new THREE.Vector3();
/** show detail cells only within r metres of the camera (call from a landmark's update) */
export function lodUpdate(ctx, obj, r = 60) { const p = lodP.copy(ctx.camera.position).sub(obj.position); for (const c of obj.userData.cells || []) c.visible = c.userData.box.distanceToPoint(p) < (c.visible ? r + 3 : r); }
