/* What makes Spadina and Dundas West read as Chinatown on foot: projecting and stacked shop signs, the business upstairs, fruit and vegetable stands, crates and cartons, wares outside
   the trading shops, barbecue windows, menu boards. Who gets what comes from pipeline/build_chinatown.py (researched shops), everything is painted on one sheet, so it is one material:
   signs in 96 m cells seen from afar, goods in 48 m cells that only exist near you. */
import { mulberry, THREE } from './_hoods_lib.js';
import { design, hash, layout } from '../modules/storefronts/types.js';
import { claims, PROUD } from '../modules/shops/list.js';
const C = new THREE.Color(), lin = (h) => { C.set(h); return [C.r, C.g, C.b]; }, mul = (c, k) => c.map(v => Math.min(1, v * k));
const SIGNS = 420, GOODS = 70;

/** triangles of one cell; a frame puts x along the shop front (to the right for someone facing it), y up, z out to the street */
class Cell {
  constructor(o) { this.o = o; this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.w = [4 / 2048, 4 / 3072, 4 / 2048, 4 / 3072]; }
  frame(x, y, z, nx, nz) { this.f = [x - this.o[0], y - this.o[1], z - this.o[2], nx, nz]; return this; }
  v(P, N, u, v, c, g) { const [x, y, z, a, b] = this.f; this.p.push(x + b * P[0] + a * P[2], y + P[1], z - a * P[0] + b * P[2]); this.n.push((b * N[0] + a * N[2]) * 127, N[1] * 127, (-a * N[0] + b * N[2]) * 127, 0); this.u.push(u * 65535, v * 65535); this.c.push(c[0] * 65535, c[1] * 65535, c[2] * 65535, g * 65535); return this.p.length / 3 - 1; }
  quad(a, b, c, d, col, uv = this.w, g = 0) { const U = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], W = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]], l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; const [s, t, e, m] = uv, k = this.v(a, n, s, m, col, g); this.v(b, n, e, m, col, g); this.v(c, n, e, t, col, g); this.v(d, n, s, t, col, g); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  /** box; front = uv of the +z face, sides = uv of the x faces */
  box(x0, x1, y0, y1, z0, z1, c, front, sides, g = 0, bottom = false) { const W = [1, 1, 1]; this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], front ? W : c, front || this.w, front ? g : 0); this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], sides ? W : c, sides || this.w, sides ? g : 0); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], sides ? W : c, sides || this.w, sides ? g : 0); this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c); if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c); }
  /** heaped tray: a domed patch of the painted fruit */
  heap(x0, x1, y, z0, z1, uv, R, up = .13) { const N = 5, M = 4, id = [], W = [1, 1, 1]; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const a = i / N, b = j / M, e = Math.sin(a * Math.PI) * Math.sin(b * Math.PI), y1 = y + up * Math.sqrt(e) * (.8 + R() * .4); id.push(this.v([x0 + (x1 - x0) * a, y1, z1 + (z0 - z1) * b], norm([(a - .5) * 1.1, 1, (.5 - b) * 1.1]), uv[0] + (uv[2] - uv[0]) * a, uv[3] + (uv[1] - uv[3]) * b, mul(W, .72 + .5 * e), 0)); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; this.i.push(id[k], id[k + 1], id[k + N + 2], id[k], id[k + N + 2], id[k + N + 1]); } }
  ball(x, y, z, rx, ry, rz, c, seg = 8) { const k = this.p.length / 3, H = Math.max(4, seg * .7 | 0); for (let j = 0; j <= H; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, b = j / H * Math.PI, n = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; this.v([x + n[0] * rx, y + n[1] * ry, z + n[2] * rz], norm([n[0] / rx, n[1] / ry, n[2] / rz]), this.w[0], this.w[1], c, 0); } for (let j = 0; j < H; j++) for (let i = 0; i < seg; i++) { const q = k + j * (seg + 1) + i; this.i.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1); } }
  /** open round basket / bucket */
  tub(x, y, z, r0, r1, h, c, inside, seg = 9) { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, P = (t, r, yy) => [x + Math.cos(t) * r, y + yy, z + Math.sin(t) * r]; this.quad(P(b, r0, 0), P(a, r0, 0), P(a, r1, h), P(b, r1, h), mul(c, .8 + .3 * ((i * 7) % 3) / 2)); this.quad(P(b, r1, h * .82), P(a, r1, h * .82), [x, y + h * .9, z], [x, y + h * .9, z], inside); } }
  mesh(mat) { if (!this.i.length) return null; const g = new THREE.BufferGeometry(), n = this.p.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, Math.round), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(this.u, v => Math.max(0, Math.min(65535, v))), 2, true)); g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(this.c, v => Math.max(0, Math.min(65535, v))), 4, true)); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); const m = new THREE.Mesh(g, mat); m.position.fromArray(this.o); m.castShadow = m.receiveShadow = true; return m; }
}
const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
let matP;
function material(ctx) {
  return matP ||= fetch(ctx.url('data/landmarks-hoods/chinatown.webp')).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none' })).then(bmp => {
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; t.onUpdate = () => { bmp.close?.(); t.onUpdate = null; };
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: .62 }), u = ctx.env.uniforms.uNight; m.name = 'chinatown';
    m.onBeforeCompile = (s) => { s.uniforms.uNC = u; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNC;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=texture2D(map,vMapUv).rgb*vColor.a*(uNC*1.05+.02);').replace('#include <opaque_fragment>', 'diffuseColor.a=1.;\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'chinatown'; return ctx.materials.register(m);
  });
}
const PLASTIC = [0x1f4f9c, 0x222428, 0xa8241c, 0x1f7a44, 0xd9d4c4, 0x2b2d31].map(lin), CARD = lin(0xb98d58), STEEL = lin(0x8d9296), DARK = lin(0x26282b), TAN = lin(0xc89a5a), BRIGHT = [0xd9361f, 0xf2b01e, 0x2f8f4f, 0x2d6fb4, 0xe56a9a, 0xf4efe2, 0x7a3a8c, 0x1c1c1f, 0xf08a1d].map(lin), SOFT = [0x2a2624, 0x7a4a2c, 0x8f2a28, 0x26365a, 0xb9a283, 0x4d5638, 0x1f1f22, 0xa9563a, 0x6d2f45, 0xd8cfbc].map(lin), CLOTH = [0x9b1c22, 0x17633a, 0xe9e2d0, 0x1f3f77].map(lin);

export async function dress(ctx, X, Z, extra) {
  const [mat, D] = await Promise.all([material(ctx), ctx.loadJSON('data/landmarks-hoods/chinatown.json'), ctx.terrain.load(-1, -1), ctx.terrain.load(-1, -2), ctx.terrain.load(-2, -2)]);
  const H = ctx.heightAt, uv = D.uv, group = new THREE.Group(), cells = [new Map(), new Map()], solids = [];
  const cell = (k, x, z) => { const s = k ? 48 : 96, a = Math.floor(x / s), b = Math.floor(z / s), q = a + '_' + b; let c = cells[k].get(q); if (!c) cells[k].set(q, c = new Cell([(a + .5) * s - X, H((a + .5) * s, (b + .5) * s), (b + .5) * s - Z])); return c; };
  const at = (k, x, y, z, nx, nz) => cell(k, x, z).frame(x - X, y, z - Z, nx, nz);
  const solid = (x, y, z, nx, nz, x0, x1, z0, z1, h) => solids.push({ poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([a, b]) => [x + nz * a + nx * b, z - nx * a + nz * b]), y0: y - .6, y1: y + h });
  const blade = (b, id, x, y, w, h, z = .2) => { const c = lin(D.bg[id] || '#c3161c'), t = .11; b.box(x - t, x + t, y, y + h, z, z + w, mul(c, .8), null, uv[id], .95, true); for (const v of [.12, .88]) b.box(x - .025, x + .025, y + h * v - .025, y + h * v + .025, -.15, z, DARK); };
  const wall = (b, id, x, y, w, h, d = .24) => { const c = lin(D.bg[id] || '#c3161c'); b.box(x - w / 2, x + w / 2, y, y + h, -.14, d, mul(c, .75), uv[id], null, .95, true); };

  const KIND = Object.keys(uv).filter(k => /^p[a-z]/.test(k));
  function fruit(b, u, a, e, dep, R) {                                      // stepped rows of trays on plastic crates, prices on cardboard
    const rows = dep > 1.15 ? 3 : 2, dz = dep / rows, n = Math.max(1, Math.floor((e - a) / .52)), w = (e - a) / n; let kind = 0, col = PLASTIC[0];
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { const x0 = a + i * w + .015, x1 = x0 + w - .03, z0 = .36 + j * dz, z1 = z0 + dz - .02, y = [.92, .68, .44][j + (3 - rows)]; if (!(i % 2) || j) { kind = (i >> 1) * 5 + j * 3 + (u.seed >>> 3) % 7; col = PLASTIC[(i + j * 2 + (u.seed >>> 5)) % PLASTIC.length]; } const id = KIND[kind % KIND.length], tray = R() < .5 ? CARD : R() < .5 ? PLASTIC[4] : col;
      b.box(x0 + .02, x1 - .02, 0, y - .16, z0 + .01, z1 - .01, mul(col, .8)); for (let q = .12; q < y - .2; q += .13) b.box(x0 + .05, x1 - .05, q, q + .05, z1 - .012, z1 - .006, mul(col, .3)); b.box(x0, x1, y - .16, y, z0, z1, tray); b.heap(x0 + .015, x1 - .015, y - .01, z0 + .015, z1 - .015, uv[id], R);
      if (i % 2 && R() < .8) { const q = uv['c' + 'orange,apple,lemon,lime,mango,greens,bok,egg,dragon,tomato,potato,pear,carrot,garlic'.split(',').indexOf(id.slice(1))], cx = x0, cz = z1 - .1; b.box(cx - .008, cx + .008, y, y + .22, cz - .03, cz - .015, TAN); b.quad([cx - .15, y + .16, cz], [cx + .15, y + .16, cz], [cx + .15, y + .36, cz - .05], [cx - .15, y + .36, cz - .05], [1, 1, 1], q); } }
  }
  const pile = (b, x, z, R, n = 4) => { let y = 0; for (let i = 0; i < n; i++) { const w = .27 + R() * .05, d = .19, h = .25 + R() * .07, o = (R() - .5) * .08, f = uv['box' + (R() * 3 | 0)]; b.box(x - w + o, x + w + o, y, y + h, z, z + d * 2, CARD, f, f); y += h; } };
  function wares(b, u, a, e, dep, R) {                                      // baskets, bins of slippers and toys, bags hung from a rail
    for (let x = a + .3; x < e - .2;) { const q = R(); if (q < .4) { const c = mul(TAN, .7 + R() * .5), n = 2 + (R() * 3 | 0); for (let i = 0; i < n; i++) b.tub(x, i * .13, .7, .2, .27, .24, c, mul(c, .35)); x += .6; } else if (q < .75) { const c = PLASTIC[R() * PLASTIC.length | 0], h = .55 + R() * .2; b.box(x - .27, x + .27, 0, h, .4, .4 + Math.min(.6, dep - .1), c); for (let k = 0; k < 9; k++) { const px = x + (k % 3 - 1) * .16, pz = .5 + (k / 3 | 0) * .16, s = .07 + R() * .025, g = mul((R() < .6 ? SOFT : BRIGHT)[R() * 9 | 0], .9); if (u.seed & 1) b.ball(px, h + .02, pz, s, s * .9, s, g, 6); else b.box(px - s, px + s, h, h + .03 + R() * .06, pz - s, pz + s, g); } x += .62; } else { const c = BRIGHT[R() * BRIGHT.length | 0]; b.tub(x, 0, .72, .17, .21, .38, c, mul(c, .3)); for (let k = 0; k < 5; k++) { const o = (k - 2) * .05; b.box(x + o - .012, x + o + .012, .3, .95 + R() * .25, .7 + o * .4, .72 + o * .4, R() < .5 ? TAN : BRIGHT[R() * 8 | 0]); } x += .52; } }
    b.box(a, e, 2.26, 2.29, .5, .53, STEEL, null, null, 0, true); for (const x of [a + .02, e - .02]) b.box(x - .012, x + .012, 2.26, 2.29, .1, .5, STEEL);
    for (let x = a + .2; x < e - .15; x += .3 + R() * .16) { const w = .1 + R() * .07, h = .2 + R() * .2, c = mul(SOFT[R() * SOFT.length | 0], .7 + R() * .5), y = 2.02 - h, t = w * .72, z0 = .47, z1 = .57; b.quad([x - w, y, z1], [x + w, y, z1], [x + t, y + h, z1 - .02], [x - t, y + h, z1 - .02], c); b.quad([x + w, y, z1], [x + w, y, z0], [x + t, y + h, z0], [x + t, y + h, z1 - .02], mul(c, .7)); b.quad([x - w, y, z0], [x - w, y, z1], [x - t, y + h, z1 - .02], [x - t, y + h, z0], mul(c, .7)); b.quad([x - w * .9, y + h * .52, z1 + .002], [x + w * .9, y + h * .52, z1 + .002], [x + w * .82, y + h * .6, z1 - .004], [x - w * .82, y + h * .6, z1 - .004], mul(c, .45)); for (const k of [-1, 1]) b.quad([x + k * t * .6 - .008, y + h, .53], [x + k * t * .6 + .008, y + h, .53], [x + .008, 2.27, .53], [x - .008, 2.27, .53], mul(c, .5)); }
  }
  for (const u of D.units) {
    if (ctx.exclusions.has('sign', u.x, u.z)) continue;                      // modelled whole in spadina-row.js
    if (ctx.quality.name === 'low' && u.L.length < 2 && u.seed & 1) continue; const { x: x0, z: z0, nx, nz, w } = u, f = (s, o) => H(x0 + nz * s + nx * o, z0 - nx * s + nz * o), y = Math.min(f(-w / 2, .6), f(0, .6), f(w / 2, .6)) + .02, x = x0 + nx * PROUD, z = z0 + nz * PROUD, s = { ...u, lang: 1, sign: u.sign || undefined }, d = design(s), l = layout(s, d), R = mulberry(u.seed), mine = claims(x0, z0);
    const spans = l.dx > 90 ? [[l.x0, l.x1]] : [[l.x0, l.dx - l.dw / 2 - .12], [l.dx + l.dw / 2 + .12, l.x1]], big = spans.reduce((a, b) => b[1] - b[0] > a[1] - a[0] ? b : a), dep = Math.min(1.5, u.walk - 2.25);
    for (const [k, id, a, b, c, e] of u.L) {
      if (k === 'blade' && d.blade && u.h > 6.5 && hash(u.seed, 50) < .7 && id.split('|')[1] === d.sub) continue; if (k === 'blade') blade(at(0, x, y, z, nx, nz), id, a, b, c, e); else if (k === 'wall') wall(at(0, x, y, z, nx, nz), id, a, b, c, e);
      else if (mine) continue;
      else if (k === 'duck') { const W = Math.min(2.5, big[1] - big[0] - .1), h = W * 192 / 448, m = (big[0] + big[1]) / 2, q = at(1, x, y, z, nx, nz); q.box(m - W / 2 - .04, m + W / 2 + .04, 1.0 - .04, 1.0 + h + .04, .2, .235, STEEL); q.quad([m - W / 2, 1, .25], [m + W / 2, 1, .25], [m + W / 2, 1 + h, .25], [m - W / 2, 1 + h, .25], [1, 1, 1], uv.duck, .8); }
      else if (k === 'menu') { const q = at(1, x, y, z, nx, nz), v = uv['menu' + id]; for (const [i, m] of [[0, big[0] + .5], [1, big[1] - .5]]) if (!i || big[1] - big[0] > 2.4) q.quad([m - .36, 1.05, .235], [m + .36, 1.05, .235], [m + .36, 2.06, .235], [m - .36, 2.06, .235], [1, 1, 1], v, .25); }
      else if (dep > .55) for (const [p, e2] of spans) if (e2 - p > .9) {
        const q = at(1, x, y, z, nx, nz); if (k === 'fruit') { const box = e2 - p > 2.6 ? .62 : 0; fruit(q, u, p, e2 - box, dep, R); if (box) pile(q, e2 - .28, .4, R, 3 + (R() * 3 | 0)); } else wares(q, u, p, e2, Math.min(dep, .8), R);
        solid(x, y, z, nx, nz, p, e2, 0, .36 + (k === 'fruit' ? dep : Math.min(dep, .62)), 1.1);
      }
      if (k === 'fruit' && !d.awning && dep > .55) { const q = at(1, x, y, z, nx, nz), c = CLOTH[(u.seed >>> 4) % 4], out = .36 + dep + .35, a0 = -w / 2 + .05, a1 = w / 2 - .05, n = Math.round(w / .4), y1 = l.fb + .05, y2 = Math.max(2.25, y1 - .65); for (let i = 0; i < n; i++) { const g = i & 1 ? [.82, .8, .74] : c, p = a0 + (a1 - a0) * i / n, r = a0 + (a1 - a0) * (i + 1) / n; q.quad([p, y2, out], [r, y2, out], [r, y1, .32], [p, y1, .32], g); q.quad([p, y2 - .2, out], [r, y2 - .2, out], [r, y2, out], [p, y2, out], g); q.quad([p, y1 - .015, .32], [r, y1 - .015, .32], [r, y2 - .015, out], [p, y2 - .015, out], mul(g, .55)); } }
    }
  }
  extra?.({ at, blade, wall, solid, uv, H, D });
  for (const k of [0, 1]) for (const c of cells[k].values()) { const m = c.mesh(mat); if (!m) continue; m.userData.far = k ? GOODS : SIGNS; m.name = k ? 'chinatown-goods' : 'chinatown-signs'; group.add(m); }
  ctx.collision.removeKey('chinatown-street'); ctx.collision.addSolids('chinatown-street', solids); group.userData.street = group.children.slice(); return group;
}
const P = new THREE.Vector3();
/** show each cell only as far as it matters */
export function dressUpdate(ctx, obj) { for (const m of obj.userData.street) { P.copy(ctx.camera.position).sub(obj.position).sub(m.position); const d = m.geometry.boundingBox.distanceToPoint(P); m.visible = d < m.userData.far + (m.visible ? 4 : 0); } }

/** guardian lion in grey granite on a plinth, about 1.7 m; frame z = out */
export function lion(b, x, z, s) {
  const g = lin(0xa9a59b), g2 = mul(g, .82), B = (dx, y, dz, a, c, d, k = g) => b.ball(x + dx, y, z + dz, a, c, d, k, 10); b.box(x - .34, x + .34, -.1, .62, z - .42, z + .42, mul(g, .9)); b.box(x - .39, x + .39, .54, .62, z - .47, z + .47, g);
  B(0, .9, -.18, .25, .3, .28); B(0, 1.12, .04, .22, .36, .22); B(0, 1.5, .12, .27, .27, .24, g2); B(0, 1.5, .25, .18, .18, .17); B(0, 1.42, .38, .13, .09, .1); for (const q of [-1, 1]) { B(q * .15, .84, .24, .07, .24, .08); B(q * .15, .67, .32, .09, .06, .12); B(q * .24, .76, -.16, .1, .16, .22, g2); B(q * .19, 1.7, .08, .07, .07, .05, g2); for (let i = 0; i < 4; i++) B(q * (.22 - i * .02), 1.62 - i * .13, .2 - i * .03, .07, .07, .07, g2); } B(s * .2, .7, .4, .1, .1, .1, g2); B(0, 1.05, -.44, .09, .24, .09, g2);
}
