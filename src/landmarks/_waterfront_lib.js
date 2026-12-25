import * as THREE from 'three';
import { MeshBuilder } from '../core/meshbuilder.js';
import { rng, pointInPoly, TILE } from '../core/util.js';
export { THREE, rng, pointInPoly };
/** Shared kit for the waterfront landmarks. WB = MeshBuilder + colour-coded keys that merge into ONE mesh per finish:
 *  'c:#rrggbb' matte paint, 'g:#rrggbb' gloss/metal, 'n:#rrggbb' glows after dark, 'd:#rrggbb' double-sided fabric. Any other key needs a material. */
export const rel = (poly, o) => poly.map(p => [p[0] - o[0], p[1] - o[1]]);
export const yawOf = (dx, dz) => Math.atan2(-dz, dx);                         // rotY that turns local +x to (dx,dz)
export const place2 = (o, rot) => { const c = Math.cos(rot), s = Math.sin(rot); return (x, z) => [o[0] + x * c + z * s, o[1] - x * s + z * c]; };
export const rect = (x, z, w, d, rot = 0) => { const f = place2([x, z], rot); return [f(-w / 2, -d / 2), f(w / 2, -d / 2), f(w / 2, d / 2), f(-w / 2, d / 2)]; };
export const ring = (x, z, r, n = 24, a0 = 0, a1 = Math.PI * 2) => { const full = a1 - a0 > 6.28, m = full ? n : n + 1; return Array.from({ length: m }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }); };
export const corridor = (pts, w) => { const L = [], R = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2; L.push([p[0] + nx, p[1] + nz]); R.push([p[0] - nx, p[1] - nz]); }); return L.concat(R.reverse()); };
export async function ground(ctx, x0, z0, x1, z1) { const J = []; for (let i = Math.floor(x0 / TILE); i <= Math.floor(x1 / TILE); i++) for (let j = Math.floor(z0 / TILE); j <= Math.floor(z1 / TILE); j++) J.push(ctx.terrain.load(i, j)); await Promise.all(J); return (x, z) => ctx.heightAt(x, z); }
export const nightLights = (ctx, list) => { ctx.services.when('lighting').then(L => { for (const l of list) L.addLight?.({ color: 0xffd8a8, intensity: 60, range: 18, nightOnly: true, ...l }); }); };
/** linear lerp along a polyline of [x,z,y] : height function for sloping floors */
export const rampY = (a, b, ya, yb) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz; return (x, z) => ya + (yb - ya) * Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); };

const cache = new Map();
function colourMat(ctx, kind) {
  if (cache.has(kind)) return cache.get(kind);
  const p = { c: { roughness: 0.78 }, g: { roughness: 0.36, metalness: 0.45 }, d: { roughness: 0.85, side: THREE.DoubleSide }, n: { roughness: 0.4 } }[kind], m = new THREE.MeshStandardMaterial({ vertexColors: true, ...p }); m.name = 'wf-' + kind;
  if (kind === 'n') m.onBeforeCompile = s => { s.uniforms.uNight = ctx.env.uniforms.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor.rgb*(.02+uNight*3.);'); };
  ctx.materials.register(m); cache.set(kind, m); return m;
}
export class WB extends MeshBuilder {
  constructor() { super(); this.signs = []; }
  box(k, x, y, z, w, h, d, r = 0, o = {}) { return super.box(k, x, y, z, w, h, d, r, { bottom: y > 0.2, ...o }); }
  /** cheap open tube between two points, n sides, smooth normals */
  rod(k, a, b, r, n = 5, r1 = r) {
    const g = this._g(k), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    const h = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul; const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], q = [];
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), nx = u[0] * c + w[0] * s, ny = u[1] * c + w[1] * s, nz = u[2] * c + w[2] * s, uu = i / n * 6.28 * r; q.push([this._v(g, a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, uu, 0), this._v(g, b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, uu, l)]); }
    for (let i = 0; i < n; i++) { const A = q[i], B = q[(i + 1) % n]; g.i.push(A[0], B[0], B[1], A[0], B[1], A[1]); } return this;
  }
  path(k, pts, r, n = 5) { for (let i = 1; i < pts.length; i++) this.rod(k, pts[i - 1], pts[i], r, n); return this; }
  /** guard rail along 3D points */
  rail(k, pts, h = 1.07, o = {}) {
    const { step = 2, bars = 2, r = 0.025 } = o; let carry = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.01) continue; for (let j = 0; j <= bars; j++) { const y = h * (1 - j / (bars + 1)); this.rod(k, [a[0], a[1] + y, a[2]], [b[0], b[1] + y, b[2]], j ? r * 0.6 : r, 4); }
      let t = carry; for (; t <= l; t += step) { const f = t / l, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, y = a[1] + (b[1] - a[1]) * f; this.rod(k, [x, y, z], [x, y + h, z], r, 4); } carry = t - l; } return this;
  }
  /** ribbon deck between two edge polylines given as centre pts [x,y,z] and width; optional skirt depth */
  deck(k, pts, w, t = 0.25, kSide = k) {
    const e = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2; return [[p[0] + nx, p[1], p[2] + nz], [p[0] - nx, p[1], p[2] - nz]]; }), D = q => [q[0], q[1] - t, q[2]];
    for (let i = 1; i < e.length; i++) { const [a, b] = e[i - 1], [c, d] = e[i]; this.quad(k, a, c, d, b); this.quad(kSide, D(a), D(c), c, a); this.quad(kSide, D(d), D(b), b, d); this.quad(kSide, D(b), D(d), D(c), D(a)); } return this;
  }
  /** gable roof over a w (x) by d (z) box centred on the local origin, ridge along x */
  gable(kRoof, kWall, w, d, y0, rise, over = 0.4) {
    const a = w / 2 + over, c = d / 2 + over, yo = y0 - over * rise / (d / 2), r = y0 + rise; this.quad(kRoof, [-a, yo, c], [a, yo, c], [a, r, 0], [-a, r, 0]).quad(kRoof, [a, yo, -c], [-a, yo, -c], [-a, r, 0], [a, r, 0]);
    const g = w / 2, h = d / 2; this.tri(kWall, [g, y0, h], [g, y0, -h], [g, r, 0]).tri(kWall, [-g, y0, -h], [-g, y0, h], [-g, r, 0]); return this;
  }
  /** hip roof; ridge along x of length w-d*k */
  hip(k, w, d, y0, rise, over = 0.4, inset = null) {
    const a = w / 2 + over, c = d / 2 + over, r = Math.max(0, w / 2 - (inset ?? d / 2)), y = y0 + rise; this.quad(k, [-a, y0, c], [a, y0, c], [r, y, 0], [-r, y, 0]).quad(k, [a, y0, -c], [-a, y0, -c], [-r, y, 0], [r, y, 0]).tri(k, [a, y0, c], [a, y0, -c], [r, y, 0]).tri(k, [-a, y0, -c], [-a, y0, c], [-r, y, 0]); return this;
  }
  /** classical column: square plinth, tapered shaft, cap */
  column(k, x, y, z, h, r, seg = 12) { const p = r * 0.7; this.box(k, x, y, z, r * 2.7, p, r * 2.7); this.cyl(k, x, y + p, z, r, r * 0.86, h - p * 2, seg, { cap: false }); this.box(k, x, y + h - p, z, r * 2.6, p, r * 2.6); return this; }
  /** upright wall panel in the local XY plane with holes, extruded towards -z by t. outline/holes [[x,y]..]; hole {arch:[cx,y0,w,hSpring]} */
  panel(k, outline, holes, t) {
    const s = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1])));
    for (const h of holes || []) { let p; if (h.arch) { const [cx, y0, w, hs, n = 10] = h.arch; p = new THREE.Path(); p.moveTo(cx - w / 2, y0); p.lineTo(cx + w / 2, y0); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; p.lineTo(cx + Math.cos(a) * w / 2, y0 + hs + Math.sin(a) * w / 2); } p.closePath(); } else p = new THREE.Path(h.map(q => new THREE.Vector2(q[0], q[1]))); s.holes.push(p); }
    return this.add(k, new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 10 }), new THREE.Matrix4().makeTranslation(0, 0, -t));
  }
  sphere(k, x, y, z, r, seg = 10, rings = 6) { return this.add(k, new THREE.SphereGeometry(r, seg, rings), new THREE.Matrix4().makeTranslation(x, y, z)); }
  umbrella(kTop, kPole, x, y, z, r, h, sides = 12, drop = 0.55, valance = 0.22) {
    const P = Array.from({ length: sides }, (_, i) => { const a = i / sides * Math.PI * 2; return [x + Math.cos(a) * r, y + h - drop, z + Math.sin(a) * r]; });
    for (let i = 0; i < sides; i++) { const a = P[i], b = P[(i + 1) % sides]; this.tri(kTop, b, a, [x, y + h, z]); if (valance) this.quad(kTop, [b[0], b[1] - valance, b[2]], [a[0], a[1] - valance, a[2]], a, b); }
    this.rod(kPole, [x, y, z], [x, y + h + 0.12, z], 0.035, 6); return this;
  }
  steps(k, x, y, z, w, n, rise = 0.16, run = 0.32, rotY = 0) { return this.at(x, y, z, rotY, 1, () => { for (let i = 0; i < n; i++) this.box(k, 0, 0, -run * (i + 0.5), w, rise * (i + 1), run); }); }
  /** plain type on a wall: centre (x,y,z), facing local +z after rotY. Letters h metres tall. */
  text(str, x, y, z, rotY, h, o = {}) { this.signs.push({ str, h, o, m: this.m.clone().multiply(new THREE.Matrix4().makeRotationY(rotY).setPosition(x, y, z)) }); return this; }
  _signMesh(ctx) {
    const S = 48, pad = 10, W = 2048, cv = document.createElement('canvas'), c = cv.getContext('2d'), font = o => `${o.weight || 700} ${S}px ${o.font || 'Helvetica, Arial, sans-serif'}`; let x = 0, y = 0; const row = S * 1.5 + pad;
    for (const s of this.signs) { c.font = font(s.o); if (s.o.track) c.letterSpacing = s.o.track * S + 'px'; else c.letterSpacing = '0px'; s.w = Math.min(W - pad * 2, c.measureText(s.str).width + S * 0.6); if (x + s.w > W) { x = 0; y += row; } s.x = x; s.y = y; x += s.w + pad; }
    cv.width = W; cv.height = Math.max(64, 2 ** Math.ceil(Math.log2(y + row))); c.textBaseline = 'middle'; c.textAlign = 'center';
    const p = [], n = [], u = [], ix = [], v = new THREE.Vector3(); for (const s of this.signs) { if (s.o.bg) { c.fillStyle = s.o.bg; c.fillRect(s.x, s.y, s.w, S * 1.5); } c.font = font(s.o); c.letterSpacing = s.o.track ? s.o.track * S + 'px' : '0px'; c.fillStyle = s.o.color || '#ffffff'; c.fillText(s.str, s.x + s.w / 2, s.y + S * 0.78);
      const k = s.h / (S * 0.72), w = s.w * k / 2, h = S * 1.5 * k / 2, b = p.length / 3; for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(a * w, d * h, 0).applyMatrix4(s.m); p.push(v.x, v.y, v.z); v.set(0, 0, 1).transformDirection(s.m); n.push(v.x, v.y, v.z); u.push((s.x + (a + 1) / 2 * s.w) / W, 1 - (s.y + (1 - (d + 1) / 2) * S * 1.5) / cv.height); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix);
    const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, roughness: 0.6 }); m.name = 'wf-sign'; m.onBeforeCompile = s => { s.uniforms.uNight = ctx.env.uniforms.uNight; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*uNight*.8;'); };
    ctx.materials.register(m); const M = new THREE.Mesh(g, m); M.name = 'sign'; return M;
  }
  finish(ctx, mats = {}, opt = {}) {
    const groups = {}; for (const [k, g] of [...this.b]) { const q = /^([cgnd]):(#[0-9a-f]+)$/i.exec(k); if (!q) continue; this.b.delete(k); if (!g.i.length) continue; (groups[q[1]] ||= []).push([new THREE.Color(q[2]), g]); }
    const G = this.build(mats, opt);
    for (const kind in groups) { let nv = 0, ni = 0; for (const [, g] of groups[kind]) { nv += g.p.length / 3; ni += g.i.length; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
      for (const [c, g] of groups[kind]) { P.set(g.p, v * 3); N.set(g.n, v * 3); for (let j = 0, m = g.p.length / 3; j < m; j++) { const o = (v + j) * 3, s = g.s ? g.s[j] : 1; C[o] = c.r * s; C[o + 1] = c.g * s; C[o + 2] = c.b * s; } for (const a of g.i) I[i++] = a + v; v += g.p.length / 3; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1)); const m = new THREE.Mesh(geo, colourMat(ctx, kind)); m.name = 'wf-' + kind; m.castShadow = kind !== 'n' && opt.cast !== false; m.receiveShadow = true; G.add(m); }
    if (this.signs.length) G.add(this._signMesh(ctx)); return G;
  }
}
/** common shared materials so that all waterfront landmarks batch onto few programs */
export const kit = ({ mat, facade }) => ({
  glass: mat({ color: 0x2b3a42, metalness: 0.85, roughness: 0.08 }), white: mat({ pbr: 'metal_panel', scale: 3, color: 0xf2f4f3 }), conc: mat({ pbr: 'concrete', scale: 4, color: 0xd6d2ca }), concDark: mat({ pbr: 'concrete', scale: 4, color: 0x8b8983 }), stone: mat({ pbr: 'limestone', scale: 3 }), stucco: mat({ pbr: 'stucco', scale: 3, color: 0xe9e2d2 }), brick: mat({ pbr: 'brick_red', scale: 2 }), brickBuff: mat({ pbr: 'brick_buff', scale: 2 }), brickBrown: mat({ pbr: 'brick_brown', scale: 2 }), wood: mat({ pbr: 'wood_planks', scale: 2 }), woodDark: mat({ pbr: 'wood_dark', scale: 2 }), roof: mat({ pbr: 'roof_gravel', scale: 3 }), roofTar: mat({ pbr: 'roof_tar', scale: 4 }), shingle: mat({ pbr: 'roof_shingles', scale: 2 }), copper: mat({ pbr: 'roof_copper', scale: 3 }), metal: mat({ pbr: 'metal_panel', scale: 3, color: 0xa9afb3 }), pavers: mat({ pbr: 'pavers', scale: 2 }), asphalt: mat({ pbr: 'asphalt', scale: 3 }), sand: mat({ pbr: 'sand', scale: 3 }), grass: mat({ pbr: 'grass', scale: 3 }), rock: mat({ pbr: 'rock', scale: 4 }), granite: mat({ pbr: 'granite_pavers', scale: 2 }), sandstone: mat({ pbr: 'sandstone', scale: 3 }),
  office: facade({ floor: 4, bay: 1.5, spandrel: 0.2, glass: 0x37525c, wall: 0xdfe3e2, frame: [0.1, 0.1], litRatio: 0.35 }),
});
/** Surveyed massing (see _waterfront_data.js): walls + lidar roof planes. o = local origin [x,z] of the landmark. pick(i,part) -> {wall, roof} keys or null to skip */
export function survey(b, D, o, wall, roof, pick) {
  D.p.forEach(([y0, P, Y], i) => { const s = pick ? pick(i, D.p[i]) : null; if (s === null && pick) return; const kw = s?.wall || wall, kr = s?.roof || roof, n = P.length / 2, dx = D.o[0] - o[0], dz = D.o[1] - o[1];
    let pts = Array.from({ length: n }, (_, j) => [P[j * 2] + dx, P[j * 2 + 1] + dz, Array.isArray(Y) ? Y[j] : Y]); const base = (s?.y0 ?? y0) || D.g - 1.5; let A = 0; for (let j = 0; j < n; j++) { const p = pts[j], q = pts[(j + 1) % n]; A += p[0] * q[1] - q[0] * p[1]; } if (A < 0) pts.reverse(); let u = 0;
    for (let j = 0; j < n; j++) { const p = pts[j], q = pts[(j + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.05) continue; const g = D.g; b.quad(kw, [q[0], base, q[1]], [p[0], base, p[1]], [p[0], p[2], p[1]], [q[0], q[2], q[1]], [[u + l, base - g], [u, base - g], [u, p[2] - g], [u + l, q[2] - g]]); u += l; }
    const f = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p[0], p[1])), []); for (const [a, c, d] of f) { const T = [pts[a], pts[c], pts[d]].map(p => [p[0], p[2], p[1]]), s2 = (T[1][0] - T[0][0]) * (T[2][2] - T[0][2]) - (T[1][2] - T[0][2]) * (T[2][0] - T[0][0]); s2 < 0 ? b.tri(kr, ...T) : b.tri(kr, T[0], T[2], T[1]); } });
}
export const solidsOf = D => D.p.filter(p => !p[0]).map(([, P, Y]) => ({ poly: Array.from({ length: P.length / 2 }, (_, j) => [P[j * 2] + D.o[0], P[j * 2 + 1] + D.o[1]]), y0: D.g - 2, y1: Array.isArray(Y) ? Math.max(...Y) : Y }));
/** mitred outward offset of a polygon (any winding) */
export function offset(poly, d) { const P = MeshBuilder.ccw(poly), n = P.length; return P.map((p, i) => { const a = P[(i + n - 1) % n], c = P[(i + 1) % n], e = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; }, m = e(a, p), q = e(p, c), s = Math.max(0.35, 1 + m[0] * q[0] + m[1] * q[1]); return [p[0] + (m[0] + q[0]) / s * d, p[1] + (m[1] + q[1]) / s * d]; }); }
export const band = (b, k, poly, y0, y1, d) => b.prism(k, offset(poly, d), y0, y1, { cap: k, floor: true });
/** pilasters/fins along the walls of a footprint */
export function pilasters(b, k, poly, y0, y1, step, w, d, minLen = 6) { const P = MeshBuilder.ccw(poly); P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < minLen) return; const n = Math.max(1, Math.round(l / step)), r = yawOf(q[0] - p[0], q[1] - p[1]); for (let j = 0; j <= n; j++) { const t = (w / 2 + (l - w) * j / n) / l; b.box(k, p[0] + (q[0] - p[0]) * t, y0, p[1] + (q[1] - p[1]) * t, w, y1 - y0, d * 2, r); } }); }
/** dome with ribs and lantern: r base radius, h rise */
export function dome(b, k, x, y, z, r, h, o = {}) { const n = 10, pr = Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI / 2; return [Math.max(0.02, Math.cos(a) * r), y + Math.sin(a) * h]; }); b.lathe(k, x, z, pr, o.seg || 28); if (o.rib) for (let j = 0; j < (o.ribs || 12); j++) { const a = j / (o.ribs || 12) * Math.PI * 2; for (let i = 1; i <= n; i++) b.rod(o.rib, [x + Math.cos(a) * pr[i - 1][0], pr[i - 1][1], z + Math.sin(a) * pr[i - 1][0]], [x + Math.cos(a) * pr[i][0], pr[i][1], z + Math.sin(a) * pr[i][0]], o.ribR || 0.12, 4); } }
export function flag(b, x, y, z, h, w, a, c1 = 'd:#c8202c', c2 = 'd:#f4f4f2') { b.rod('g:#d8dada', [x, y, z], [x, y + h, z], 0.06, 5); const u = Math.cos(a), v = Math.sin(a), t = w * 0.5; const p = (s, k) => [x + u * s + Math.sin(s * 3) * 0.12 * v, y + h - 0.15 - k * t - s * 0.08, z + v * s - Math.sin(s * 3) * 0.12 * u], m = [0, 0.25, 0.5, 0.75, 1]; for (let i = 0; i < 4; i++) b.quad(i === 0 || i === 3 ? c1 : c2, p(m[i] * w, 1), p(m[i + 1] * w, 1), p(m[i + 1] * w, 0), p(m[i] * w, 0)); }
/** undulating timber deck. A,B = world ends of the street edge, D = world corner below A; fn(s,t) metres along / across -> y. Returns floor {poly,yAt} */
export function waveFloor(A, B, D, fn) { const L = Math.hypot(B[0] - A[0], B[1] - A[1]), W = Math.hypot(D[0] - A[0], D[1] - A[1]), u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = [(D[0] - A[0]) / W, (D[1] - A[1]) / W]; const at = (s, t) => [A[0] + u[0] * s + v[0] * t, A[1] + u[1] * s + v[1] * t]; return { L, W, u, v, at, fn, poly: [at(0, 0), at(L, 0), at(L, W), at(0, W)], yAt: (x, z) => fn((x - A[0]) * u[0] + (z - A[1]) * u[1], (x - A[0]) * v[0] + (z - A[1]) * v[1]) }; }
export function waveDeck(b, o, F, ds = 0.8, dt = 0.9) {
  const g = b._g('wood'), nx = Math.round(F.L / ds), nz = Math.round(F.W / dt), P = (i, j) => { const s = i / nx * F.L, t = j / nz * F.W, p = F.at(s, t); return [p[0] - o[0], F.fn(s, t), p[1] - o[1], s, t]; }, base = g.p.length / 3, q = (k, a, c, d, e) => b.quad(k, a, c, d, e);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const [x, y, z, s, t] = P(i, j), dsY = (F.fn(s + 0.2, t) - F.fn(s - 0.2, t)) / 0.4, dtY = (F.fn(s, t + 0.2) - F.fn(s, t - 0.2)) / 0.4; b._v(g, x, y, z, -dsY * F.u[0] - dtY * F.v[0], 1, -dsY * F.u[1] - dtY * F.v[1], t, s); }
  const flip = F.u[0] * F.v[1] - F.u[1] * F.v[0] < 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, c = a + 1, d = c + nx + 1, e = a + nx + 1; flip ? g.i.push(a, c, d, a, d, e) : g.i.push(a, d, c, a, e, d); }
  const lo = (p, y) => [p[0], y, p[2]], up = p => p.slice(0, 3); for (let i = 0; i < nx; i++) { const a = P(i, nz), c = P(i + 1, nz); q('woodDark', [a[0], a[1] - 0.45, a[2]], [c[0], c[1] - 0.45, c[2]], up(c), up(a)); q('concDark', lo(a, -2), lo(c, -2), [c[0], c[1] - 0.45, c[2]], [a[0], a[1] - 0.45, a[2]]); const e = P(i, 0), f = P(i + 1, 0); q('woodDark', lo(f, 0.6), lo(e, 0.6), up(e), up(f)); }
  for (const i of [0, nx]) for (let j = 0; j < nz; j++) { const a = P(i, j), c = P(i, j + 1); i ? q('woodDark', lo(c, 0), lo(a, 0), up(a), up(c)) : q('woodDark', lo(a, 0), lo(c, 0), up(c), up(a)); }
}
export function muskoka(b, k, x, y, z, r) { b.at(x, y, z, r, 1, () => { b.quad(k, [-0.3, 0.38, 0.32], [0.3, 0.38, 0.32], [0.27, 0.24, -0.25], [-0.27, 0.24, -0.25]); for (let i = -2; i <= 2; i++) b.quad(k, [i * 0.12 - 0.05, 0.24, -0.24], [i * 0.12 + 0.05, 0.24, -0.24], [i * 0.14 + 0.06, 1 - Math.abs(i) * 0.05, -0.52], [i * 0.14 - 0.06, 1 - Math.abs(i) * 0.05, -0.52]).quad(k, [i * 0.12 + 0.05, 0.24, -0.26], [i * 0.12 - 0.05, 0.24, -0.26], [i * 0.14 - 0.06, 1 - Math.abs(i) * 0.05, -0.54], [i * 0.14 + 0.06, 1 - Math.abs(i) * 0.05, -0.54]); for (const s of [-1, 1]) { b.box(k, s * 0.4, 0.54, -0.02, 0.15, 0.03, 0.72); b.box(k, s * 0.36, 0, 0.3, 0.04, 0.55, 0.1); b.box(k, s * 0.33, 0, -0.3, 0.04, 0.55, 0.1); } }); }
/** boulder; stripes = [colourA, colourB] alternate along its length (Sugar Beach) */
export function boulder(b, cols, x, y, z, L, W, H, rot, seed, n = 16) { const r = rng(seed), m = 9, J = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => 0.86 + r() * 0.24)); b.at(x, y, z, rot, 1, () => { const P = (i, j) => { const u = i / n * 2 - 1, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), 0.5), a = j / m * Math.PI, k = J[i][j] * e; return [u * L / 2, Math.sin(a) * H * k - 0.05, Math.cos(a) * W / 2 * k]; }; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const c = cols[i % cols.length], A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); b.tri(c, A, B, C); b.tri(c, A, C, D); } }); }
/** clock face on local +z */
export function clock(b, x, y, z, rot, r) { b.at(x, y, z, rot, 1, () => { b.add('c:#2f3437', new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.12, 28), new THREE.Matrix4().makeRotationX(Math.PI / 2)); b.add('n:#f3efdf', new THREE.CircleGeometry(r, 28), new THREE.Matrix4().makeTranslation(0, 0, 0.08)); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; b.at(Math.sin(a) * r * 0.85, Math.cos(a) * r * 0.85, 0.1, 0, 1, () => b.add('c:#1d2022', new THREE.PlaneGeometry(r * 0.06, r * 0.18), new THREE.Matrix4().makeRotationZ(-a))); } b.add('c:#1d2022', new THREE.PlaneGeometry(r * 0.09, r * 0.6), new THREE.Matrix4().makeRotationZ(1).setPosition(-r * 0.24, r * 0.16, 0.11)); b.add('c:#1d2022', new THREE.PlaneGeometry(r * 0.06, r * 0.85), new THREE.Matrix4().makeRotationZ(-0.5).setPosition(r * 0.2, r * 0.36, 0.12)); }); }
